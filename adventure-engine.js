/* Tikk Adventure Engine — original lightweight top-down runtime.
   Inspired by open RPG patterns; no third-party game code or assets are bundled. */
(() => {
  const rooms = [
    { x: 3, y: 8, color: '#d6b36b', icon: '🏕️' },
    { x: 7, y: 3, color: '#75b96d', icon: '🌲' },
    { x: 12, y: 8, color: '#68b9d2', icon: '🌊' },
    { x: 16, y: 3, color: '#c5a477', icon: '🏛️' },
    { x: 19, y: 8, color: '#a88be0', icon: '🐉' },
    { x: 21, y: 5, color: '#f2d66b', icon: '🚪' }
  ];
  const tile = 24, cols = 24, rows = 12;
  const roomIds = ['plaza','forest','lake','ruins','guardian','portal'];
  let canvas, ctx, player = { x: 3, y: 8 }, keys = {}, last = 0, frame = 0, mounted = false;
  const blocked = (x, y) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return true;
    // Trees, rocks, water banks and ruins create readable paths without trapping the player.
    const obstacles = [[5,1],[5,2],[9,1],[10,1],[14,1],[15,1],[2,4],[3,4],[10,5],[10,6],[14,6],[15,6],[17,10],[18,10],[22,1],[22,2]];
    return obstacles.some(([ox,oy]) => ox === x && oy === y);
  };
  const state = () => window.tikkGameState || { room: 0, items: [], done: {} };
  const canVisit = i => i < 4 || (i === 4 && state().items.length >= 3) || (i === 5 && state().items.length >= 3 && !!state().done.guardian && !!state().surpriseSeen);
  function mount() {
    const host = document.getElementById('gameWorld');
    if (!host || mounted) return;
    mounted = true;
    const wrap = document.createElement('section');
    wrap.className = 'tikk-live-world';
    wrap.innerHTML = '<div class="tikk-live-top"><span>🌿 MUNDO EXPLORABLE</span><span id="tikkLiveHint">Muévete hasta un lugar y pulsa A / E</span></div><canvas class="tikk-live-canvas" id="tikkLiveCanvas" aria-label="Mapa explorable. Usa las flechas o WASD para moverte."></canvas><div class="tikk-touch-pad" aria-label="Controles táctiles"><button data-dir="up" aria-label="Arriba">▲</button><div><button data-dir="left" aria-label="Izquierda">◀</button><button data-act="interact" aria-label="Interactuar">A</button><button data-dir="right" aria-label="Derecha">▶</button></div><button data-dir="down" aria-label="Abajo">▼</button></div><p class="tikk-live-help">Flechas / WASD para caminar · E o A para interactuar · Explora los lugares del mapa</p>';
    const map = document.getElementById('gameMap');
    host.insertBefore(wrap, map);
    canvas = document.getElementById('tikkLiveCanvas');
    ctx = canvas.getContext('2d');
    wrap.querySelectorAll('[data-dir]').forEach(btn => {
      const dir = btn.dataset.dir;
      const down = e => { e.preventDefault(); keys[dir] = true; };
      const up = e => { e.preventDefault(); keys[dir] = false; };
      btn.addEventListener('pointerdown', down);
      ['pointerup','pointerleave','pointercancel'].forEach(ev => btn.addEventListener(ev, up));
    });
    wrap.querySelector('[data-act]').addEventListener('click', interact);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(loop);
  }
  function resize() {
    if (!canvas) return;
    const w = Math.max(280, canvas.clientWidth || 640), h = Math.round(w * .48);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(canvas.width / (cols * tile), 0, 0, canvas.height / (rows * tile), 0, 0);
  }
  function onKey(e) {
    const map = { ArrowUp:'up', w:'up', W:'up', ArrowDown:'down', s:'down', S:'down', ArrowLeft:'left', a:'left', A:'left', ArrowRight:'right', d:'right', D:'right' };
    if (map[e.key]) { keys[map[e.key]] = true; e.preventDefault(); }
    if (e.key === 'e' || e.key === 'E' || e.key === 'Enter' || e.key === ' ') { if (canvas && !document.getElementById('gameWorld')?.hidden) { e.preventDefault(); interact(); } }
  }
  function onKeyUp(e) {
    const map = { ArrowUp:'up', w:'up', W:'up', ArrowDown:'down', s:'down', S:'down', ArrowLeft:'left', a:'left', A:'left', ArrowRight:'right', d:'right', D:'right' };
    if (map[e.key]) keys[map[e.key]] = false;
  }
  function interact() {
    const nearest = rooms.map((r,i)=>({i,d:Math.hypot(player.x-r.x,player.y-r.y)})).sort((a,b)=>a.d-b.d)[0];
    const hint = document.getElementById('tikkLiveHint');
    if (!nearest || nearest.d > 1.65) { if (hint) hint.textContent = 'Acércate a un lugar para interactuar'; return; }
    if (!canVisit(nearest.i)) { if (hint) hint.textContent = 'Aún necesitas recuperar los tres recuerdos'; return; }
    window.selectTikkRoom?.(nearest.i);
    window.interactTikkGame?.();
    if (hint) hint.textContent = 'Lugar descubierto · ' + (window.TIKK_GAME_ROOMS?.[nearest.i]?.name || 'Exploración');
  }
  function loop(now) {
    if (!canvas || !canvas.isConnected) { mounted = false; return; }
    const dt = Math.min(.05, (now-last)/1000 || 0); last = now;
    frame += dt;
    let dx = (keys.right?1:0) - (keys.left?1:0), dy = (keys.down?1:0) - (keys.up?1:0);
    if (dx || dy) {
      const speed = 3.8 * dt, nx = player.x + dx * speed, ny = player.y + dy * speed;
      if (!blocked(Math.round(nx), Math.round(player.y))) player.x = Math.max(.5,Math.min(cols-.5,nx));
      if (!blocked(Math.round(player.x), Math.round(ny))) player.y = Math.max(.5,Math.min(rows-.5,ny));
    }
    draw();
    requestAnimationFrame(loop);
  }
  function draw() {
    ctx.clearRect(0,0,cols,rows);
    ctx.fillStyle = '#8ac879'; ctx.fillRect(0,0,cols,rows);
    // Pixel terrain pattern
    for(let y=0;y<rows;y++) for(let x=0;x<cols;x++){
      ctx.fillStyle = ((x*7+y*11)%5===0) ? '#80bd70' : '#8ac879';
      ctx.fillRect(x,y,1,1);
    }
    // Meandering stone path
    ctx.fillStyle = '#d7bd86';
    [[3,8],[4,7],[5,6],[6,5],[7,4],[8,4],[9,5],[10,6],[11,7],[12,8],[13,7],[14,6],[15,5],[16,4],[17,5],[18,6],[19,7],[20,7],[21,6]].forEach(([x,y])=>ctx.fillRect(x-.45,y-.35,.9,.7));
    // Water and ruins accents
    ctx.fillStyle='#59b7d2'; ctx.fillRect(10.8,8.8,3.8,1.6); ctx.fillStyle='#a7e5e8'; ctx.fillRect(11.2,9.1,2.8,.12);
    ctx.fillStyle='#b99b73'; [[14,2],[15,2],[14,3],[15,3],[16,3]].forEach(([x,y])=>ctx.fillRect(x,y,.8,.8));
    // Trees / obstacles
    [[2,2],[3,2],[8,1],[9,1],[18,1],[19,1],[2,5],[9,9],[10,9],[16,9],[17,9],[22,2]].forEach(([x,y])=>{
      ctx.fillStyle='#76523d';ctx.fillRect(x+.38,y+.55,.22,.48);ctx.fillStyle='#286b49';ctx.fillRect(x,y,.95,.72);ctx.fillStyle='#3c8d58';ctx.fillRect(x+.18,y+.08,.56,.38);
    });
    // Area markers
    rooms.forEach((r,i)=>{
      const locked = !canVisit(i), active = state().room===i;
      ctx.globalAlpha = locked ? .45 : 1;
      ctx.fillStyle = active?'#fff1a4':r.color; ctx.fillRect(r.x-.58,r.y-.58,1.16,1.16);
      ctx.strokeStyle='#30243a';ctx.lineWidth=.09;ctx.strokeRect(r.x-.58,r.y-.58,1.16,1.16);
      ctx.font='0.72px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#21172b';ctx.fillText(['⌂','✦','≈','▦','♜','◇'][i],r.x,r.y);
      if(state().done?.[roomIds[i]]){ctx.fillStyle='#fff';ctx.fillRect(r.x+.34,r.y-.7,.34,.34);ctx.fillStyle='#1c5938';ctx.font='.28px sans-serif';ctx.fillText('✓',r.x+.51,r.y-.53);}
      ctx.globalAlpha=1;
    });
    // Player shadow + sprite
    ctx.fillStyle='rgba(28,25,40,.25)';ctx.fillRect(player.x-.28,player.y+.25,.56,.16);
    ctx.fillStyle='#2c2340';ctx.fillRect(player.x-.25,player.y-.34,.5,.68);
    ctx.fillStyle='#ffd3a1';ctx.fillRect(player.x-.19,player.y-.55,.38,.32);
    ctx.fillStyle='#ff4b78';ctx.fillRect(player.x-.25,player.y-.16,.5,.3);
    ctx.fillStyle='#fff';ctx.fillRect(player.x-.12,player.y-.43,.07,.07);ctx.fillRect(player.x+.06,player.y-.43,.07,.07);
  }
  window.TikkAdventureEngine = { mount, setDestination(i) { const r=rooms[i]; if(r && canVisit(i)) { player.x=r.x; player.y=r.y; draw(); } } };
})();