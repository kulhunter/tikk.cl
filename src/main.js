import './style.css';
import {WorldView} from './world3d.js';
import {newWorld,demoWorld,restore,applyEvent,tickWorld,leaderboard,teamCount,SECTORS,TEAM_COLORS,TEAM_NAMES,DEMO_NAMES} from './engine.js';
const $=s=>document.querySelector(s);
const params=new URLSearchParams(location.search);
const obs=params.get('obs')==='1',local= ['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='8787';
let mode=params.get('mode')==='live'||(!params.has('mode')&&local&&!obs)?'live':'demo';
const storeKey='nexo-caribe-demo-v2';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>new Intl.NumberFormat('es-CL',{notation:n>99999?'compact':'standard'}).format(n||0);
const teamName=t=>TEAM_NAMES[t]||'NEUTRAL';
const kinds={join:'INCORPORACIÓN',like:'IMPULSO',gift:'CELEBRACIÓN',share:'APOYO',round:'NUEVA RONDA',victory:'RESULTADO',capture:'CONTROL DE SECTOR',action:'MOVIMIENTO',team:'CAMBIO DE BANDO'};
const glyph={join:'✦',like:'♥',gift:'✧',share:'↗',round:'◉',capture:'◆',action:'⌁',team:'↔',victory:'★'};
let demo;try{demo=restore(JSON.parse(localStorage.getItem(storeKey)));if(!demo.citizens.length)demo=demoWorld();}catch{demo=demoWorld();}
let state=mode==='live'?newWorld():demo,status={state:'idle',message:'Sin conexión',viewers:0,received:0,accepted:0,ignored:0,joined:0},available=false,es=null,auto=false,sound=false,lastNarrate=0,lastEvent='',simCounter=0,requesting=false;
document.body.classList.toggle('obs',obs);
const stage=`<div class="stage" id="stage">
 <div class="broadcast-top"><div class="broadcast-brand"><span class="brand-sigil">◈</span><div><small>TIKK.CL</small><h1>OPERACIÓN CARIBE</h1></div><div class="live-state" id="stream-mode"><i></i><span>SIMULACIÓN</span></div></div>
 <div class="match-board"><div class="team-score blue"><div><span>COBALTO</span><small id="team-a-pop">0 agentes</small></div><strong id="score-a">00</strong><div class="win-counter"><i></i><span id="wins-a">0 victorias</span></div></div>
 <div class="round-clock"><small id="round-label">RONDA 01</small><b id="clock">01:30</b><span id="round-state">EN DISPUTA</span></div>
 <div class="team-score orange"><div><span>ÁMBAR</span><small id="team-b-pop">0 agentes</small></div><strong id="score-b">00</strong><div class="win-counter"><i></i><span id="wins-b">0 victorias</span></div></div></div>
 <div class="control-status" id="sector-bars"></div></div>
 <div class="arena"><div class="world" id="world"></div><div class="labels" id="labels"></div>
 <div class="map-head"><span><i></i> ISLA AURORA</span><span id="viewer-count">0 AGENTES</span></div>
 <div class="map-legend"><span><i class="blue-dot"></i> COBALTO</span><span><i class="orange-dot"></i> ÁMBAR</span><span><i class="neutral-dot"></i> NEUTRAL</span></div>
 <div class="event-banner" id="event-banner" hidden><div id="banner-icon">◆</div><small id="banner-type"></small><strong id="banner-name"></strong><span id="banner-sub"></span></div></div>
 <div class="broadcast-bottom"><div class="live-feed"><span class="feed-emblem" id="story-icon">◉</span><div><small id="story-type">OPERACIÓN</small><b id="story-text">Elige tu facción y disputa el archipiélago.</b></div></div>
 <div class="join-guide"><div class="join-title"><span>ESCRIBE EN EL CHAT</span><span>PARTICIPACIÓN GRATIS</span></div><div class="guide-row"><span class="chat-chip blue">AZUL</span><span class="chat-chip orange">ÁMBAR</span><span class="guide-detail">Elige tu bando</span></div><div class="guide-row"><span class="chat-chip">RADAR</span><span class="chat-chip">PUERTO</span><span class="chat-chip">FARO</span><span class="guide-detail">Toma un sector</span></div><div class="guide-row"><span class="chat-chip">♥ LIKE</span><span class="chat-chip">AVANZAR</span><span class="guide-detail">Apoya a tu equipo</span></div></div>
 <div class="broadcast-footer"><span id="mvp-label">ELIGE UN BANDO</span><span id="likes-label">0 LIKES</span></div>
 </div></div>`;
const controls=`<aside class="panel controls"><div class="panel-heading"><div><div class="eyebrow">CENTRO DE MANDO</div><h2>Transmisión</h2></div><span class="panel-badge" id="connection-badge">Demo</span></div>
 <div class="mode-switch"><button id="demo-mode">Simulación</button><button id="live-mode">TikTok LIVE</button></div>
 <div id="demo-controls"><p class="muted">Eventos ficticios, separados de la partida real.</p><label for="sim-name">Espectador</label><div class="field"><span>@</span><input id="sim-name" value="nuevo.agente" maxlength="30" autocomplete="off"></div>
 <div class="event-grid"><button class="event-button" data-event="join"><span>✦</span><b>Entró al LIVE</b><small>Nuevo agente</small></button><button class="event-button" data-event="follow"><span>＋</span><b>Seguidor</b><small>Reclutamiento</small></button><button class="event-button" data-event="like"><span>♥</span><b>50 likes</b><small>Impulso</small></button><button class="event-button" data-event="gift"><span>✧</span><b>Regalo</b><small>Celebración</small></button></div>
 <label>Comando de chat</label><div class="command"><select id="sim-command"><option>AZUL</option><option>ÁMBAR</option><option>RADAR</option><option>PUERTO</option><option>FARO</option><option>AVANZAR</option><option>REFORZAR</option><option>Hola!</option></select><button class="primary" id="send-chat">Enviar</button></div>
 <div class="setting"><div><b>Audiencia de prueba</b><small>Eventos de ejemplo automáticos</small></div><button class="toggle" id="auto-toggle" role="switch" aria-checked="false" aria-label="Audiencia simulada"></button></div><button class="link-button" id="reset-demo">Reiniciar simulación</button></div>
 <div id="live-controls" hidden><p class="muted">Inicia tu TikTok LIVE y conecta el canal. No ingreses claves ni contraseñas.</p><label for="username">Usuario de TikTok</label><div class="field"><span>@</span><input id="username" placeholder="tu_usuario" maxlength="24" autocomplete="off"></div><button id="connect" class="primary full">Conectar a LIVE</button><button id="disconnect" class="secondary full">Desconectar</button><p class="muted" id="connect-result" aria-live="polite"></p>
 <div class="diagnostics"><div><span>Eventos recibidos</span><b id="diag-received">0</b></div><div><span>Procesados</span><b id="diag-accepted">0</b></div><div><span>Identidades nuevas</span><b id="diag-joined">0</b></div><div><span>Otros / descartados</span><b id="diag-ignored">0</b></div><small id="last-actor">Esperando interacciones</small></div></div>
 <div class="divider"></div><div class="setting"><div><b>Locución</b><small>Comentarista en español</small></div><button class="toggle" id="voice-toggle" role="switch" aria-checked="false" aria-label="Activar voz"></button></div><button class="secondary full" id="narrate">Escuchar narración</button>
 <div class="divider"></div><div class="note"><b>Configuración de captura</b><p>Abre una ventana vertical independiente y elígela como fuente en TikTok LIVE Studio. Usa el formato 9:16 y ajusta al lienzo.</p><button class="secondary full" id="open-capture">Abrir ventana vertical ↗</button></div>
 </aside>`;
const telemetry=`<aside class="telemetry"><section class="panel"><div class="panel-heading"><div><div class="eyebrow">SITUACIÓN TÁCTICA</div><h2>Sectores</h2></div><span class="panel-badge" id="round-pill">Ronda 1</span></div><div id="sector-panel"></div><div class="stats-grid"><div><span>Agentes</span><b id="stat-pop">0</b></div><div><span>Likes</span><b id="stat-likes">0</b></div><div><span>Regalos</span><b id="stat-gifts">0</b></div><div><span>Compartidos</span><b id="stat-shares">0</b></div></div></section>
 <section class="panel"><div class="panel-heading"><div><div class="eyebrow">CONTRIBUCIÓN</div><h2>Ranking</h2></div><span class="small-note">PTS</span></div><div id="ranking"></div></section>
 <section class="panel feed-panel"><div class="panel-heading"><div><div class="eyebrow">RADIO DE CAMPO</div><h2>Actividad</h2></div></div><div id="activity-feed" class="activity-feed"></div></section></aside>`;
$('#app').innerHTML=obs?stage:`<header class="topbar"><a href="./" class="brand"><span>◈</span><div>TIKK<span class="brand-point">.</span><small>LIVE CONTROL</small></div></a><a href="?game=carrera" style="color:#cfff65;font-weight:700">Más juegos ↗</a><div class="top-actions"><span id="studio-status" class="status-badge">Simulación</span><button id="obs-link" class="primary">Abrir captura ↗</button></div></header>
 <main class="layout"><section class="intro"><div><p class="eyebrow">JUEGO INTERACTIVO · ARCHIPIÉLAGO FICTICIO</p><h1>Una isla. Dos fuerzas.</h1><p>La audiencia disputa el territorio en tiempo real.</p></div><span class="intro-badge">RONDA DE 90 S · 3 SECTORES</span></section>
 <div class="studio-grid">${controls}<section class="preview-column"><div class="preview-header"><div><span class="eyebrow">PREVISUALIZACIÓN</span><b>Formato LIVE 9:16</b></div><div class="preview-tools"><button id="rotate" title="Girar mapa">↻</button><button id="zoom" title="Acercar mapa">＋</button><button id="copy-link" title="Copiar URL de captura">↗</button></div></div><div class="stage-wrap">${stage}</div><div class="preview-footer"><span>1080 × 1920 · Captura vertical</span><span>WEBGL</span></div></section>${telemetry}</div></main>`;
let scene=null;try{scene=new WorldView($('#world'),$('#labels'));}catch(e){console.warn(e);$('#world').innerHTML='<div class="webgl-message">La escena necesita WebGL.<br>Abre Chrome con aceleración gráfica.</div>';}
function persist(){try{localStorage.setItem(storeKey,JSON.stringify(demo));}catch{}}
function set(id,t){const e=$('#'+id);if(e)e.textContent=t;}
function displayClock(){
 const r=state.round,ms=r.phase==='waiting'?90000:Math.max(0,r.endAt-Date.now()),seconds=Math.ceil(ms/1000);set('clock',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));
 $('#clock').classList.toggle('urgent',r.phase==='active'&&seconds<15);
 set('round-state',r.phase==='waiting'?'ESPERANDO':r.phase==='result'?'RESULTADO':'EN DISPUTA');
}
function render(){
 const s=state,r=s.round,live=mode==='live'&&status.state==='connected';scene?.update(s);
 const stream=$('#stream-mode');stream.querySelector('span').textContent=mode==='demo'?'SIMULACIÓN':live?'EN DIRECTO':'SIN CONEXIÓN';stream.classList.toggle('active',live);
 set('round-label','RONDA '+String(r.number).padStart(2,'0'));displayClock();
 set('score-a',String(r.score.azul).padStart(2,'0'));set('score-b',String(r.score.ambar).padStart(2,'0'));set('team-a-pop',fmt(teamCount(s,'azul'))+' agentes');set('team-b-pop',fmt(teamCount(s,'ambar'))+' agentes');
 set('wins-a',fmt(s.wins.azul)+' victorias');set('wins-b',fmt(s.wins.ambar)+' victorias');
 set('viewer-count',fmt(s.citizens.length)+' AGENTES'+(live?' · '+fmt(status.viewers)+' VIENDO':''));
 set('likes-label',fmt(s.likes)+' LIKES');const mvp=leaderboard(s)[0];set('mvp-label',mvp?'MVP @'+mvp.name+' · '+fmt(mvp.score)+' PTS':'ELIGE UN BANDO');
 const zones=s.sectors.map(z=>({z,name:SECTORS.find(p=>p.id===z.id).short}));
 $('#sector-bars').innerHTML=zones.map(({z,name})=>`<div class="sector-small ${z.owner||'neutral'}"><span>${name}</span><div class="sector-track"><i style="width:${Math.abs(z.control)/2}%;${z.control>=0?'left:50%;background:#39c5ff':'right:50%;background:#ffae48'}"></i><em></em></div><small>${z.owner?teamName(z.owner):'EN DISPUTA'}</small></div>`).join('');
 const event=s.events[0];set('story-icon',glyph[event?.type]||'◉');set('story-type',kinds[event?.type]||'OPERACIÓN');set('story-text',s.story);
 const effect=s.effect,banner=$('#event-banner'),age=effect?Date.now()-effect.at:999999,show=effect&&age<({victory:9000,capture:3500,arrival:2200,festival:4300}[effect.kind]||0);
 banner.hidden=!show;
 if(show){
  banner.dataset.team=effect.team||'neutral';set('banner-icon',effect.kind==='victory'?'★':effect.kind==='festival'?'✧':effect.kind==='capture'?'◆':'✦');
  const label={arrival:'NUEVO AGENTE',capture:'SECTOR CAPTURADO',festival:'CELEBRACIÓN',victory:'FIN DE RONDA'};set('banner-type',label[effect.kind]);
  set('banner-name',effect.kind==='victory'?effect.name:'@'+effect.name);set('banner-sub',effect.kind==='victory'?'RONDA '+r.number:teamName(effect.team));
 }
 if(obs)return;
 $('#demo-mode').classList.toggle('active',mode==='demo');$('#live-mode').classList.toggle('active',mode==='live');$('#demo-controls').hidden=mode!=='demo';$('#live-controls').hidden=mode!=='live';
 set('studio-status',mode==='demo'?'Simulación':live?'TikTok conectado':'Sin conexión');set('connection-badge',mode==='demo'?'DEMO':live?'LIVE':'OFFLINE');$('#connection-badge').classList.toggle('connected',live);
 set('round-pill','RONDA '+r.number);set('stat-pop',fmt(s.citizens.length));set('stat-likes',fmt(s.likes));set('stat-gifts',fmt(s.gifts));set('stat-shares',fmt(s.shares));
 $('#sector-panel').innerHTML=zones.map(({z,name})=>`<div class="sector-row"><div><b>${name}</b><span class="team-label ${z.owner||'neutral'}">${z.owner?teamName(z.owner):'NEUTRAL'}</span></div><div class="control-track"><i style="width:${Math.abs(z.control)/2}%;${z.control>=0?'left:50%;background:#38c5ff':'right:50%;background:#ffae42'}"></i><em></em></div></div>`).join('');
 $('#ranking').innerHTML=leaderboard(s).map((p,i)=>`<div class="rank-row"><span class="rank-number">${i+1}</span><span class="avatar ${p.team}">${escape(p.name.slice(0,2).toUpperCase())}</span><div><b>@${escape(p.name)}</b><small>${teamName(p.team)} · ${escape(p.activity)}</small></div><strong>${fmt(p.score)}</strong></div>`).join('')||'<p class="empty">Esperando agentes.</p>';
 $('#activity-feed').innerHTML=s.events.slice(0,10).map(e=>`<div class="feed-row"><span class="feed-symbol ${e.team||'neutral'}">${glyph[e.type]||'◉'}</span><div><b>${escape(e.name)}</b><p>${escape(e.detail)}</p></div><time>${new Date(e.at).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})}</time></div>`).join('')||'<p class="empty">Aún no hay eventos.</p>';
 if(mode==='live'){
  set('connect-result',status.message);$('#connect').disabled=!available||requesting||['connecting','connected','reconnecting'].includes(status.state);$('#disconnect').disabled=!available||['idle','error'].includes(status.state);
  set('diag-received',fmt(status.received));set('diag-accepted',fmt(status.accepted));set('diag-joined',fmt(status.joined));set('diag-ignored',fmt(status.ignored));set('last-actor',status.lastActor?'Último: @'+status.lastActor:'Esperando interacciones');
 }
 if(event&&event.id!==lastEvent){lastEvent=event.id;if(sound&&Date.now()-lastNarrate>8000&&['join','capture','victory','round','gift','team'].includes(event.type))speak(event.detail);}
}
function setMode(next){if(next===mode&&next==='demo')return;mode=next;state=mode==='demo'?demo:newWorld();es?.close();es=null;render();if(mode==='live')void openEvents();}
async function openEvents(){
 try{const res=await fetch('/api/state',{cache:'no-store'});if(res.status===401){set('connect-result','Ingresa desde la página de inicio de Tikk para conectar tu canal.');return}if(!res.ok)throw Error();const v=await res.json();if(v.arcade){v.world=newWorld();v.status={...v.status,state:"idle",message:"Otro juego activo. Conectar cambiará a Operación Caribe."}}if(!v.world?.round||!v.status)throw Error('Actualiza el servidor a esta versión.');available=true;if(mode!=='live')return;state=v.world;status=v.status;render();es?.close();es=new EventSource('/api/events');es.onmessage=e=>{if(mode!=='live')return;try{const v=JSON.parse(e.data);if(!v.world?.round){status={...status,state:"idle",message:"Otro juego activo"};render();return;}state=v.world;status=v.status;render();}catch{}};es.onerror=()=>{status={...status,state:'reconnecting',message:'Servidor desconectado. Reintentando…'};render();};}
 catch(e){available=false;status={state:'error',message:'Estudio no disponible. Vuelve a ingresar desde Tikk.',viewers:0,received:0,accepted:0,joined:0,ignored:0};render();}
}
function simulate(type,name,comment,count){if(mode!=='demo')return;name=name?.trim()||'nuevo.agente';applyEvent(demo,{id:'sim:'+Date.now()+':'+(++simCounter),type,userId:'demo:'+name.toLowerCase(),name,count:count||1,comment});persist();render();}
function speak(text){if(!('speechSynthesis'in window))return false;const u=new SpeechSynthesisUtterance(text);u.lang='es-CL';u.rate=1.04;const voices=speechSynthesis.getVoices();u.voice=voices.find(v=>v.lang==='es-CL')||voices.find(v=>v.lang.startsWith('es'))||null;speechSynthesis.cancel();speechSynthesis.speak(u);lastNarrate=Date.now();return true;}
function captureURL(){const u=new URL(location.href);u.search='';u.searchParams.set('game','caribe');u.hash='';u.searchParams.set('obs','1');u.searchParams.set('mode',mode);return u.href;}
function openCapture(){window.open(captureURL(),'CaribeCapture','popup,width=450,height=800,menubar=no,toolbar=no,location=no,resizable=yes,scrollbars=no');}
async function post(path,body){const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});const r=await res.json();if(!res.ok)throw Error(r.error||'Error');return r;}
if(!obs){
 $('#demo-mode').onclick=()=>setMode('demo');$('#live-mode').onclick=()=>setMode('live');$('#obs-link').onclick=openCapture;$('#open-capture').onclick=openCapture;
 document.querySelectorAll('[data-event]').forEach(b=>b.onclick=()=>simulate(b.dataset.event,$('#sim-name').value,null,b.dataset.event==='like'?50:1));
 $('#send-chat').onclick=()=>simulate('chat',$('#sim-name').value,$('#sim-command').value);
 $('#auto-toggle').onclick=()=>{auto=!auto;$('#auto-toggle').setAttribute('aria-checked',String(auto));};
 $('#reset-demo').onclick=()=>{if(confirm('¿Reiniciar solamente la partida de prueba?')){demo=demoWorld();state=demo;persist();render();}};
 try{$('#username').value=localStorage.getItem('nexo-last-username')||'';}catch{}
 $('#connect').onclick=async()=>{if(requesting)return;requesting=true;render();try{const username=$('#username').value;try{localStorage.setItem('nexo-last-username',username);}catch{}await post('/api/connect',{username});}catch(e){set('connect-result',e.message);}finally{requesting=false;$('#connect').disabled=false;}};
 $('#disconnect').onclick=async()=>{try{await post('/api/disconnect');}catch(e){set('connect-result',e.message);}};
 $('#voice-toggle').onclick=()=>{sound=!sound;$('#voice-toggle').setAttribute('aria-checked',String(sound));if(sound)speak('Operación Caribe. Dos fuerzas, tres territorios. Elige tu equipo.');else window.speechSynthesis?.cancel();};
 $('#narrate').onclick=async()=>{let text=state.story;if(mode==='live'&&available){try{text=(await post('/api/narrate')).text;}catch{}}if(!speak(text))alert('Este navegador no dispone de voz.');};
 $('#copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(captureURL());$('#copy-link').textContent='✓';setTimeout(()=>$('#copy-link').textContent='↗',1500);}catch{prompt('URL de captura',captureURL());}};
 $('#rotate').onclick=()=>scene?.rotate();$('#zoom').onclick=()=>scene?.setZoom(scene.zoom>1?1:1.12);
 if(mode==='demo'){auto=true;$('#auto-toggle').setAttribute('aria-checked','true');}
}
if(mode==='live')void openEvents();else if(!obs)persist();
window.addEventListener('storage',e=>{if(e.key===storeKey&&mode==='demo'){try{demo=restore(JSON.parse(e.newValue));state=demo;render();}catch{}}});
setInterval(()=>{if(!obs&&mode==='demo'){tickWorld(demo);persist();render();}},2000);
setInterval(()=>{displayClock();const e=$('#event-banner'),fx=state.effect;if(!e.hidden&&fx&&Date.now()-fx.at>({victory:9000,capture:3500,arrival:2200,festival:4300}[fx.kind]||0))e.hidden=true;},250);
setInterval(()=>{if(auto&&mode==='demo'&&!obs){let name=DEMO_NAMES[Math.floor(Math.random()*DEMO_NAMES.length)];if(Math.random()<.10)name='agente.'+Math.floor(Math.random()*999);const type=['chat','chat','like','like','join','gift','share'][Math.floor(Math.random()*7)];const cmd=['radar','puerto','faro','avanzar','reforzar'][Math.floor(Math.random()*5)];simulate(type,name,cmd,type==='like'?20+Math.floor(Math.random()*45):1);}},2600);
if(obs){document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='f')$('#stage').requestFullscreen?.();});}
render();
