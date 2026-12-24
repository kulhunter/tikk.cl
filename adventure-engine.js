/* Tikk Aventura — original 8-bit open-world engine.
   Large continuous world, camera follow, biome regions, NPCs and collectibles.
   No third-party game code or art assets are bundled. */
(() => {
  const WORLD = { viewW: 24, viewH: 12, chunkSize: 32 };
  const rooms = [
    { x: 12, y: 12, icon: '⌂', name: 'Campamento', color: '#e9c77d' },
    { x: 180, y: 140, icon: '✦', name: 'Bosque susurrante', color: '#75b96d' },
    { x: 360, y: 280, icon: '≈', name: 'Lago espejo', color: '#68b9d2' },
    { x: 590, y: 150, icon: '▦', name: 'Ruinas antiguas', color: '#c5a477' },
    { x: 820, y: 540, icon: '♜', name: 'Guardián', color: '#a88be0' },
    { x: 970, y: 930, icon: '◇', name: 'Portal de los recuerdos', color: '#f2d66b' }
  ];
  const roomIds = ['plaza','forest','lake','ruins','guardian','portal'];
  const npcs = [
    { x: 18, y: 15, name: 'Ludi, guía del camino', lines: ['¡Hola, aventurero! Este mundo es mucho más grande de lo que parece.', 'Explora sin apuro. Los senderos esconden recuerdos y pequeñas sorpresas.', 'Acércate a los lugares brillantes y pulsa A para descubrir qué guardan.'] },
    { x: 190, y: 145, name: 'Guardabosques', lines: ['El bosque cambia de color cuando alguien recuerda algo importante.', 'Busca destellos entre los árboles. Algunos objetos solo esperan que alguien los encuentre.'] },
    { x: 370, y: 275, name: 'Pescador del lago', lines: ['El agua refleja lo que llevas en el corazón.', 'Dicen que hay una ruta escondida al otro lado de la orilla.'] },
    { x: 600, y: 155, name: 'Exploradora de ruinas', lines: ['Estas piedras son más antiguas que cualquier mapa.', 'No todo se abre con fuerza. A veces hay que elegir con cuidado.'] }
  ];
  const tile = 16;
  const collectedWorldItems=new Set();
  let canvas, ctx, host, player = { x: 12, y: 12, face: 'down', moving: false }, keys = {}, last = 0, frame = 0, mounted = false, bubbleTimer = 0;
  const state = () => window.tikkGameState || { room: 0, items: [], done: {} };
  const canVisit = i => i < 4 || (i === 4 && state().items.length >= 3) || (i === 5 && state().items.length >= 3 && !!state().done.guardian && !!state().surpriseSeen);
  const hash = (x,y) => { let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263);h=Math.imul(h^(h>>>13),1274126177);return (h^(h>>>16))>>>0; };
  const rand = (x,y,s=0) => hash(x+s*1013,y-s*7919)/4294967295;
  const chunkSeed=(cx,cy)=>hash(cx,cy);
  const regionAt=(x,y)=>{const cx=Math.floor(x/128),cy=Math.floor(y/128),v=chunkSeed(cx,cy)%100;return v<23?'city':v<39?'forest':v<52?'desert':v<64?'waterlands':v<76?'industrial':v<88?'suburbs':'countryside';};
  const roadAt=(x,y)=>{const cx=Math.floor(x/64),cy=Math.floor(y/64),lx=((x%64)+64)%64,ly=((y%64)+64)%64,seed=chunkSeed(cx,cy);return lx===8+(seed%8)||ly===8+((seed>>>8)%8)||((regionAt(x,y)==='city')&&(lx%16<2||ly%16<2));};
  const buildingAt=(x,y)=>{const region=regionAt(x,y);if(!['city','industrial','suburbs'].includes(region)||roadAt(x,y))return false;const lx=((x%64)+64)%64,ly=((y%64)+64)%64;const bx=lx%16,by=ly%16;return bx>=3&&bx<=12&&by>=3&&by<=12&&rand(Math.floor(x/4),Math.floor(y/4),17)>.18;};
  const inWater=(x,y)=>regionAt(x,y)==='waterlands'&&rand(Math.floor(x/3),Math.floor(y/3),4)>.35;
  
  const isTree = (x,y) => {
    if (rooms.some(r=>Math.abs(r.x-x)<2 && Math.abs(r.y-y)<2) || npcs.some(n=>Math.abs(n.x-x)<1 && Math.abs(n.y-y)<1)) return false;
    return ['forest','countryside'].includes(regionAt(x,y)) && rand(x,y) > .91 && !inWater(x,y) && !roadAt(x,y) && !buildingAt(x,y);
  };
  const isSettlement = (x,y) => rooms.some(r=>Math.abs(r.x-x)<7&&Math.abs(r.y-y)<7);
  const blocked = (x,y) => {
    if (inWater(x,y) || buildingAt(Math.floor(x),Math.floor(y))) return true;
    if (isTree(Math.floor(x),Math.floor(y))) return true;
    return false;
  };
  function mount() {
    host = document.getElementById('gameWorld');
    if (!host || mounted) return;
    mounted = true;
    const wrap = document.createElement('section');
    wrap.className = 'tikk-live-world';
    wrap.innerHTML = '<div class="tikk-live-top"><span>🗺️ MUNDO ABIERTO · GENERACIÓN INFINITA</span><span id="tikkLiveHint">Explora libremente · A / E para interactuar</span></div><div class="tikk-world-frame"><canvas class="tikk-live-canvas" id="tikkLiveCanvas" aria-label="Mundo abierto en 8 bits. Usa flechas o WASD para explorar."></canvas><div class="tikk-world-bubble" id="tikkWorldBubble" hidden></div></div><div class="tikk-touch-pad" aria-label="Controles táctiles"><button data-dir="up" aria-label="Arriba">▲</button><div><button data-dir="left" aria-label="Izquierda">◀</button><button data-act="interact" aria-label="Interactuar">A</button><button data-dir="right" aria-label="Derecha">▶</button></div><button data-dir="down" aria-label="Abajo">▼</button></div><p class="tikk-live-help">Flechas / WASD para caminar · E o A para hablar, descubrir y recoger · Recorre el mundo sin rutas obligatorias</p>';
    const map = document.getElementById('gameMap');
    host.insertBefore(wrap, map);
    canvas = wrap.querySelector('canvas'); ctx = canvas.getContext('2d');
    wrap.querySelectorAll('[data-dir]').forEach(btn => {
      const dir = btn.dataset.dir;
      const down = e => { e.preventDefault(); keys[dir] = true; };
      const up = e => { e.preventDefault(); keys[dir] = false; };
      btn.addEventListener('pointerdown', down);
      ['pointerup','pointerleave','pointercancel'].forEach(ev => btn.addEventListener(ev, up));
    });
    wrap.querySelector('[data-act]').addEventListener('click', interact);
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKeyUp);
    resize(); window.addEventListener('resize', resize); requestAnimationFrame(loop);
  }
  function resize() {
    if (!canvas) return;
    const w = Math.max(280, canvas.clientWidth || 720), h = Math.round(w/2);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w*dpr; canvas.height = h*dpr;
    ctx.imageSmoothingEnabled = false;
  }
  function onKey(e) {
    const map={ArrowUp:'up',w:'up',W:'up',ArrowDown:'down',s:'down',S:'down',ArrowLeft:'left',a:'left',A:'left',ArrowRight:'right',d:'right',D:'right'};
    if(map[e.key]){keys[map[e.key]]=true;e.preventDefault();}
    if(e.key==='e'||e.key==='E'||e.key==='Enter'||e.key===' '){if(canvas&&!document.getElementById('gameWorld')?.hidden){e.preventDefault();interact();}}
  }
  function onKeyUp(e) {
    const map={ArrowUp:'up',w:'up',W:'up',ArrowDown:'down',s:'down',S:'down',ArrowLeft:'left',a:'left',A:'left',ArrowRight:'right',d:'right',D:'right'};
    if(map[e.key]) keys[map[e.key]]=false;
  }
  function say(name,message) {
    const bubble=document.getElementById('tikkWorldBubble');
    if(!bubble)return;
    bubble.innerHTML='<strong>'+name.replace(/[&<>"]/g,'')+'</strong><span>'+message.replace(/[&<>"]/g,'')+'</span><small>Presiona A / E para seguir explorando</small>';
    bubble.hidden=false; bubbleTimer=5.5;
  }
  function interact() {
    const hint=document.getElementById('tikkLiveHint');
    const nearbyNpcs=[...npcs,...generatedNpcsNear(player.x,player.y)];
    const npc=nearbyNpcs.map((n,i)=>({n,i,d:Math.hypot(player.x-n.x,player.y-n.y)})).sort((a,b)=>a.d-b.d)[0];
    if(npc && npc.d<1.55){const line=npc.n.lines[Math.floor(frame/5)%npc.n.lines.length];say(npc.n.name,line);if(hint)hint.textContent='Has encontrado a '+npc.n.name;return;}
    const collectible=collectibles.find(c=>!c.found&&Math.hypot(player.x-c.x,player.y-c.y)<1.25) || nearbyCollectible(player.x,player.y);
    if(collectible){collectible.found=true;collectedWorldItems.add(collectible.x+','+collectible.y);window.tikkGameState&&(window.tikkGameState.score=(window.tikkGameState.score||0)+25);say('Objeto encontrado','Encontraste '+collectible.name+'. ¡Una pequeña recompensa para tu aventura!');if(hint)hint.textContent='Objeto recogido · +25 puntos';return;}
    const nearest=rooms.map((r,i)=>({r,i,d:Math.hypot(player.x-r.x,player.y-r.y)})).sort((a,b)=>a.d-b.d)[0];
    if(!nearest||nearest.d>2){if(hint)hint.textContent='No hay nada cerca. Sigue explorando, hay caminos por descubrir.';return;}
    if(!canVisit(nearest.i)){if(hint)hint.textContent='Este lugar guarda un secreto. Primero recupera los recuerdos y supera sus desafíos.';return;}
    window.selectTikkRoom?.(nearest.i);window.interactTikkGame?.();
    if(hint)hint.textContent='Lugar descubierto · '+nearest.r.name;
  }
  const collectibles = [];
  const collectibleAt=(x,y)=>rand(x,y,31)>.9985&&!roadAt(x,y)&&!buildingAt(x,y)&&!inWater(x,y);
  const nearbyCollectible=(x,y)=>{for(let yy=Math.floor(y)-1;yy<=Math.floor(y)+1;yy++)for(let xx=Math.floor(x)-1;xx<=Math.floor(x)+1;xx++)if(collectibleAt(xx,yy)&&!collectedWorldItems.has(xx+','+yy))return {x:xx,y:yy,name:'objeto encontrado',found:false};return null;};
  function generatedNpcsNear(x,y){
    const out=[],cx=Math.floor(x/32),cy=Math.floor(y/32);
    for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
      const gx=cx+ox,gy=cy+oy,seed=chunkSeed(gx,gy);
      if(seed%3===0){const nx=gx*32+4+(seed%22),ny=gy*32+5+((seed>>>8)%20);if(!buildingAt(nx,ny)&&!inWater(nx,ny))out.push({x:nx,y:ny,name:['Vecina','Repartidor','Mecánico','Viajera','Músico callejero'][seed%5],lines:['¡Qué bueno verte por aquí!','Este barrio siempre tiene algo nuevo.','Sigue la calle principal, nunca sabes qué vas a encontrar.']});}
    }
    return out;
  }
  function biomeAt(x,y) { return regionAt(x,y); }
  function drawTile(x,y) {
    const biome=biomeAt(x,y),water=inWater(x,y),road=roadAt(x,y),building=buildingAt(x,y);
    const palette={forest:'#5e9b59',desert:'#c9a66d',waterlands:'#5a9dba',industrial:'#777b82',suburbs:'#79a96c',countryside:'#83bd70',city:'#7d9a70'};
    ctx.fillStyle=water?'#397fa8':road?'#77716b':building?'#8b7770':palette[biome]||'#83bd70';ctx.fillRect(x,y,1,1);
    const r=rand(x,y,9);
    if(road){ctx.fillStyle='#c6bda1';if(Math.abs((x%16+16)%16-8)<.12||Math.abs((y%16+16)%16-8)<.12)ctx.fillRect(x+.45,y+.45,.12,.12);}
    else if(building){ctx.fillStyle='#b49a82';ctx.fillRect(x+.08,y+.08,.84,.84);ctx.fillStyle='#4c5969';ctx.fillRect(x+.22,y+.22,.18,.2);ctx.fillRect(x+.6,y+.22,.18,.2);ctx.fillStyle='#463a36';ctx.fillRect(x+.42,y+.58,.18,.34);}
    else if(water){ctx.fillStyle='#78c4dc';if(r>.4)ctx.fillRect(x+.18,y+.25,.45,.08);}
    else if(r>.82){ctx.fillStyle=biome==='desert'?'#d8bd83':'#a1d185';ctx.fillRect(x+.2,y+.22,.12,.12);}
  }
  function drawTree(x,y) {
    ctx.fillStyle='#68462f';ctx.fillRect(x+.39,y+.53,.23,.43);
    ctx.fillStyle='#245b3e';ctx.fillRect(x+.08,y+.12,.84,.55);
    ctx.fillStyle='#347c4d';ctx.fillRect(x+.18,y+.02,.58,.45);
    ctx.fillStyle='#55a45c';ctx.fillRect(x+.28,y+.12,.25,.18);
  }
  function drawCharacter(x,y,color,accent,step) {
    const bob=player.moving&&step%2?-.08:0;
    ctx.fillStyle='rgba(20,25,30,.28)';ctx.fillRect(x+.18,y+.78,.64,.15);
    ctx.fillStyle='#35253a';ctx.fillRect(x+.25,y+.28+bob,.5,.55);
    ctx.fillStyle=color;ctx.fillRect(x+.19,y+.18+bob,.62,.5);
    ctx.fillStyle=accent;ctx.fillRect(x+.23,y+.05+bob,.54,.2);
    ctx.fillStyle='#f4c99b';ctx.fillRect(x+.28,y+.22+bob,.44,.25);
    ctx.fillStyle='#252039';ctx.fillRect(x+.36,y+.31+bob,.07,.07);ctx.fillRect(x+.58,y+.31+bob,.07,.07);
    ctx.fillStyle='#282039';ctx.fillRect(x+.27,y+.76,.18,.13);ctx.fillRect(x+.56,y+.76,.18,.13);
  }
  function draw() {
    const sx=canvas.width/(WORLD.viewW*tile), sy=canvas.height/(WORLD.viewH*tile);
    ctx.setTransform(sx,0,0,sy,0,0);
    const camX=player.x-WORLD.viewW/2;
    const camY=player.y-WORLD.viewH/2;
    ctx.clearRect(0,0,WORLD.viewW,WORLD.viewH);
    ctx.save();ctx.translate(-Math.floor(camX),-Math.floor(camY));
    const x0=Math.floor(camX),y0=Math.floor(camY);
    for(let y=y0;y<y0+WORLD.viewH+1;y++)for(let x=x0;x<x0+WORLD.viewW+1;x++)drawTile(x,y);
    // A winding trail crosses biomes and links discoveries without fencing exploration.
    ctx.fillStyle='#d7bd86';
    for(let x=x0;x<x0+WORLD.viewW+1;x++){const y=Math.round(20-Math.sin(x*.018)*45+Math.sin(x*.007)*25);if(Math.abs(y-player.y)<WORLD.viewH+3)ctx.fillRect(x-.22,y-.18,.52,.38);}
    // Shoreline and stepping stones.
    
    for(let y=y0;y<y0+WORLD.viewH+1;y++)for(let x=x0;x<x0+WORLD.viewW+1;x++)if(isTree(x,y))drawTree(x,y);
    // Ruined columns in the eastern desert.
    
    rooms.forEach((r,i)=>{if(Math.hypot(r.x-player.x,r.y-player.y)<18){ctx.fillStyle=r.color;ctx.fillRect(r.x-.42,r.y-.42,.84,.84);ctx.strokeStyle='#30243a';ctx.lineWidth=.09;ctx.strokeRect(r.x-.42,r.y-.42,.84,.84);ctx.fillStyle='#21172b';ctx.font='.58px monospace';ctx.textAlign='center';ctx.fillText(r.icon,r.x,r.y+.18);}});
    [...npcs,...generatedNpcsNear(player.x,player.y)].forEach(n=>{if(Math.hypot(n.x-player.x,n.y-player.y)<18){ctx.fillStyle='#f3d98b';ctx.fillRect(n.x-.18,n.y-.88,.36,.22);drawCharacter(n.x-.5,n.y-.5,'#70c5e9','#fff1a4',0);}});
    // Traffic is generated per nearby chunk and only rendered inside the camera.
    const cx0=Math.floor(x0/32),cy0=Math.floor(y0/32);
    for(let cy=cy0-1;cy<=cy0+1;cy++)for(let cx=cx0-1;cx<=cx0+1;cx++){
      const seed=chunkSeed(cx,cy),vx=cx*32+((seed>>>4)%28)+2,vy=cy*32+((seed>>>12)%28)+2;
      if(roadAt(vx,vy)){ctx.fillStyle=['#d94e54','#e9c84c','#4c86c9','#e8e8df'][seed%4];ctx.fillRect(vx-.35,vy-.55,.7,1.1);ctx.fillStyle='#202a38';ctx.fillRect(vx-.22,vy-.3,.44,.3);}
    }
    for(let y=y0;y<y0+WORLD.viewH+1;y++)for(let x=x0;x<x0+WORLD.viewW+1;x++)if(collectibleAt(x,y)&&!collectedWorldItems.has(x+','+y)){ctx.fillStyle='#ffdf54';ctx.fillRect(x+.3,y+.3,.35,.35);}
    drawCharacter(player.x-.5,player.y-.5,'#ff4b78','#ffd34e',Math.floor(frame*9));
    ctx.restore();
    // Minimal pixel minimap, showing explored scale and player position.
    ctx.fillStyle='rgba(20,24,35,.8)';ctx.fillRect(.35,.35,4.1,1.2);
    ctx.fillStyle='#8ac879';ctx.fillRect(.48,.48,3.84,.94);
    ctx.fillStyle='#ffd34e';ctx.fillRect(2.35, .88, .12,.12);
    ctx.fillStyle='#fff';ctx.font='.22px monospace';ctx.textAlign='left';ctx.fillText('MUNDO PROCEDURAL · INFINITO',.58,1.48);
  }
  function loop(now) {
    if(!canvas||!canvas.isConnected){mounted=false;return;}
    const dt=Math.min(.05,(now-last)/1000||0);last=now;frame+=dt;
    let dx=(keys.right?1:0)-(keys.left?1:0),dy=(keys.down?1:0)-(keys.up?1:0);
    player.moving=!!(dx||dy);
    if(player.moving){if(Math.abs(dx)>Math.abs(dy))player.face=dx>0?'right':'left';else player.face=dy>0?'down':'up';const norm=dx&&dy?.7071:1,speed=5.2*dt;const nx=player.x+dx*speed*norm,ny=player.y+dy*speed*norm;if(!blocked(nx,player.y))player.x=nx;if(!blocked(player.x,ny))player.y=ny;}
    if(bubbleTimer>0){bubbleTimer-=dt;if(bubbleTimer<=0){const b=document.getElementById('tikkWorldBubble');if(b)b.hidden=true;}}
    const hint=document.getElementById('tikkLiveHint');
    if(hint&&player.moving)hint.textContent='Explorando · '+Math.floor(player.x)+', '+Math.floor(player.y);
    draw();requestAnimationFrame(loop);
  }
  window.TikkAdventureEngine={mount,setDestination(i){const r=rooms[i];if(r&&canVisit(i)){player.x=r.x;player.y=r.y;draw();}},getPosition(){return {x:Math.floor(player.x),y:Math.floor(player.y),region:regionAt(player.x,player.y)}}};
})();