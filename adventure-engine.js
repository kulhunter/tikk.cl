/* Tikk Aventura — original 8-bit open-world engine.
   Large continuous world, camera follow, biome regions, NPCs and collectibles.
   No third-party game code or art assets are bundled. */
(() => {
  const WORLD = { w: 1024, h: 1024, viewW: 24, viewH: 12 };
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
  let canvas, ctx, host, player = { x: 12, y: 12, face: 'down', moving: false }, keys = {}, last = 0, frame = 0, mounted = false, bubbleTimer = 0;
  const state = () => window.tikkGameState || { room: 0, items: [], done: {} };
  const canVisit = i => i < 4 || (i === 4 && state().items.length >= 3) || (i === 5 && state().items.length >= 3 && !!state().done.guardian && !!state().surpriseSeen);
  const hash = (x,y) => (x*374761393 + y*668265263) ^ ((x+y)*1274126177);
  const rand = (x,y) => (Math.abs(hash(x,y)) % 1000) / 1000;
  const lakes = [{x:360,y:280,rx:34,ry:22},{x:120,y:420,rx:24,ry:38},{x:720,y:330,rx:42,ry:27},{x:850,y:800,rx:30,ry:35},{x:510,y:720,rx:22,ry:18}];
  const inWater = (x,y) => lakes.some(l=>((x-l.x)/l.rx)**2+((y-l.y)/l.ry)**2<1) || (x>440&&x<448&&y>160&&y<780);
  const isTree = (x,y) => {
    if (x<1 || y<1 || x>=WORLD.w-1 || y>=WORLD.h-1) return false;
    if (rooms.some(r=>Math.abs(r.x-x)<2 && Math.abs(r.y-y)<2) || npcs.some(n=>Math.abs(n.x-x)<1 && Math.abs(n.y-y)<1)) return false;
    return rand(x,y) > .89 && !inWater(x,y) && !isSettlement(x,y);
  };
  const isSettlement = (x,y) => rooms.some(r=>Math.abs(r.x-x)<7&&Math.abs(r.y-y)<7);
  const blocked = (x,y) => {
    if (x<0 || y<0 || x>=WORLD.w || y>=WORLD.h || inWater(x,y)) return true;
    if (isTree(Math.floor(x),Math.floor(y))) return true;
    return false;
  };
  function mount() {
    host = document.getElementById('gameWorld');
    if (!host || mounted) return;
    mounted = true;
    const wrap = document.createElement('section');
    wrap.className = 'tikk-live-world';
    wrap.innerHTML = '<div class="tikk-live-top"><span>🗺️ MUNDO ABIERTO · 1024 × 1024</span><span id="tikkLiveHint">Explora libremente · A / E para interactuar</span></div><div class="tikk-world-frame"><canvas class="tikk-live-canvas" id="tikkLiveCanvas" aria-label="Mundo abierto en 8 bits. Usa flechas o WASD para explorar."></canvas><div class="tikk-world-bubble" id="tikkWorldBubble" hidden></div></div><div class="tikk-touch-pad" aria-label="Controles táctiles"><button data-dir="up" aria-label="Arriba">▲</button><div><button data-dir="left" aria-label="Izquierda">◀</button><button data-act="interact" aria-label="Interactuar">A</button><button data-dir="right" aria-label="Derecha">▶</button></div><button data-dir="down" aria-label="Abajo">▼</button></div><p class="tikk-live-help">Flechas / WASD para caminar · E o A para hablar, descubrir y recoger · Recorre el mundo sin rutas obligatorias</p>';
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
    const npc=npcs.map((n,i)=>({n,i,d:Math.hypot(player.x-n.x,player.y-n.y)})).sort((a,b)=>a.d-b.d)[0];
    if(npc && npc.d<1.55){const line=npc.n.lines[Math.floor(frame/5)%npc.n.lines.length];say(npc.n.name,line);if(hint)hint.textContent='Has encontrado a '+npc.n.name;return;}
    const collectible=collectibles.find(c=>!c.found&&Math.hypot(player.x-c.x,player.y-c.y)<1.25);
    if(collectible){collectible.found=true;window.tikkGameState&&(window.tikkGameState.score=(window.tikkGameState.score||0)+25);say('Objeto encontrado','Encontraste '+collectible.name+'. ¡Una pequeña recompensa para tu aventura!');if(hint)hint.textContent='Objeto recogido · +25 puntos';return;}
    const nearest=rooms.map((r,i)=>({r,i,d:Math.hypot(player.x-r.x,player.y-r.y)})).sort((a,b)=>a.d-b.d)[0];
    if(!nearest||nearest.d>2){if(hint)hint.textContent='No hay nada cerca. Sigue explorando, hay caminos por descubrir.';return;}
    if(!canVisit(nearest.i)){if(hint)hint.textContent='Este lugar guarda un secreto. Primero recupera los recuerdos y supera sus desafíos.';return;}
    window.selectTikkRoom?.(nearest.i);window.interactTikkGame?.();
    if(hint)hint.textContent='Lugar descubierto · '+nearest.r.name;
  }
  const collectibles = Array.from({length:320},(_,i)=>{ const x=18+((i*7919+Math.floor(i/7)*137)%980), y=20+((i*3571+Math.floor(i/5)*251)%980); return {x,y,name:['estrella antigua','gema verde','flor luminosa','moneda pixel','fragmento de mapa','cristal azul'][i%6],found:false}; });
  function biomeAt(x,y) {
    if(y<115 && x>470) return 'snow';
    if(x>500 && y<440) return 'desert';
    if(x<280 && y<360) return 'forest';
    if(x<300 && y>600) return 'autumn';
    if(x>720 && y>650) return 'mystic';
    if(x>250 && x<520 && y>570) return 'swamp';
    return 'meadow';
  }
  function drawTile(x,y) {
    const biome=biomeAt(x,y), water=inWater(x,y);
    const palette={forest:'#5e9b59',desert:'#c9a66d',snow:'#c4d8d8',autumn:'#a8784f',mystic:'#557e78',swamp:'#648b69',meadow:'#83bd70'};
    ctx.fillStyle=water?'#4fadd0':palette[biome];ctx.fillRect(x,y,1,1);
    const r=rand(x,y);
    if(water){ctx.fillStyle='#80d3e4';if(r>.55)ctx.fillRect(x+.18,y+.25,.45,.08);if(r>.82)ctx.fillRect(x+.55,y+.65,.25,.08);}
    else if(r>.72){ctx.fillStyle=biome==='desert'?'#d8bd83':biome==='snow'?'#eef6ed':'#a1d185';ctx.fillRect(x+.2,y+.22,.12,.12);}
    else if(r<.08){ctx.fillStyle=biome==='desert'?'#aa8b59':biome==='snow'?'#8baeb4':'#4f9254';ctx.fillRect(x+.68,y+.68,.12,.12);}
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
    const camX=Math.max(0,Math.min(WORLD.w-WORLD.viewW,player.x-WORLD.viewW/2));
    const camY=Math.max(0,Math.min(WORLD.h-WORLD.viewH,player.y-WORLD.viewH/2));
    ctx.clearRect(0,0,WORLD.viewW,WORLD.viewH);
    ctx.save();ctx.translate(-Math.floor(camX),-Math.floor(camY));
    const x0=Math.floor(camX),y0=Math.floor(camY);
    for(let y=y0;y<y0+WORLD.viewH+1;y++)for(let x=x0;x<x0+WORLD.viewW+1;x++)drawTile(x,y);
    // A winding trail crosses biomes and links discoveries without fencing exploration.
    ctx.fillStyle='#d7bd86';
    for(let x=x0;x<x0+WORLD.viewW+1;x++){const y=Math.round(20-Math.sin(x*.018)*45+Math.sin(x*.007)*25);if(Math.abs(y-player.y)<WORLD.viewH+3)ctx.fillRect(x-.22,y-.18,.52,.38);}
    // Shoreline and stepping stones.
    ctx.fillStyle='#d9c28c';[[25,25],[25,26],[26,27],[34,27],[34,28],[33,29]].forEach(([x,y])=>ctx.fillRect(x,y,.8,.55));
    for(let y=y0;y<y0+WORLD.viewH+1;y++)for(let x=x0;x<x0+WORLD.viewW+1;x++)if(isTree(x,y))drawTree(x,y);
    // Ruined columns in the eastern desert.
    [[43,7],[46,7],[43,11],[46,11],[45,9]].forEach(([x,y])=>{ctx.fillStyle='#8b755b';ctx.fillRect(x,y,.8,1);ctx.fillStyle='#e2c99a';ctx.fillRect(x-.08,y,.96,.18);});
    rooms.forEach((r,i)=>{ctx.fillStyle=r.color;ctx.fillRect(r.x-.42,r.y-.42,.84,.84);ctx.strokeStyle='#30243a';ctx.lineWidth=.09;ctx.strokeRect(r.x-.42,r.y-.42,.84,.84);ctx.fillStyle='#21172b';ctx.font='.58px monospace';ctx.textAlign='center';ctx.fillText(r.icon,r.x,r.y+.18);});
    npcs.forEach(n=>{ctx.fillStyle='#f3d98b';ctx.fillRect(n.x-.18,n.y-.88,.36,.22);drawCharacter(n.x-.5,n.y-.5,'#70c5e9','#fff1a4',0);});
    collectibles.forEach(c=>{if(!c.found){ctx.fillStyle='#fff1a4';ctx.fillRect(c.x-.12,c.y-.22,.24,.24);ctx.fillStyle='#ffdf54';ctx.fillRect(c.x-.2,c.y-.12,.4,.4);}});
    drawCharacter(player.x-.5,player.y-.5,'#ff4b78','#ffd34e',Math.floor(frame*9));
    ctx.restore();
    // Minimal pixel minimap, showing explored scale and player position.
    ctx.fillStyle='rgba(20,24,35,.8)';ctx.fillRect(.35,.35,4.1,1.2);
    ctx.fillStyle='#8ac879';ctx.fillRect(.48,.48,3.84,.94);
    ctx.fillStyle='#ffd34e';ctx.fillRect(.48+(player.x/WORLD.w)*3.84,.48+(player.y/WORLD.h)*.94,.12,.12);
    ctx.fillStyle='#fff';ctx.font='.22px monospace';ctx.textAlign='left';ctx.fillText('1.048.576 CASILLAS',.58,1.48);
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
  window.TikkAdventureEngine={mount,setDestination(i){const r=rooms[i];if(r&&canVisit(i)){player.x=r.x;player.y=r.y;draw();}}};
})();