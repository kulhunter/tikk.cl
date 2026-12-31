import './studio.css';
import {games,createGame,play,tick,ranking} from './arcade.js';
import {draw} from './draw.js';
const q=new URLSearchParams(location.search),game=q.get('game'),g=games[game],obs=q.has('obs'),local=location.protocol==="https:"||location.port==="8787"||location.port==="8788"||['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='8787';
const $=id=>document.getElementById(id),key='nexo-'+game;
let live=local&&q.get('mode')==='live',s=createGame(game),sim=s,status={},channel='',last=0;
document.title=g.title+' · Tikk';
document.body.className=obs?'obs':'';
document.body.style.setProperty('--accent',game==='carrera'?'#ffcf45':g.colors[0]);
$('app').innerHTML=`
<header><a href="./">← Tikk</a><nav>${Object.entries(games).map(([id,v])=>'<a class="'+(game===id?'selected':'')+'" href="?game='+id+'">'+v.title+'</a>').join('')}<a href="?game=caribe">Operación Caribe</a></nav></header>
<main><aside><small>ESTUDIO PARA CREADORES</small><h1>${g.title}</h1><p>${g.hint} ${g.goal}</p>
<div class="buttons"><button id="demo">Simulación</button><button id="real">TikTok LIVE</button></div>
<section id="sandbox"><label>Espectador de prueba<input id="actor" maxlength="24" value="piloto.01"></label>
<div id="cmd" class="buttons">${g.commands.map(x=>'<button>'+x+'</button>').join('')}</div>
<div class="buttons"><button id="like">♥ 30 likes</button><button id="gift">Regalo</button><button id="reset">Reiniciar</button></div>
<label><input type="checkbox" id="auto" checked> Público simulado</label></section>
<section id="online" hidden><label>Usuario de TikTok<input id="username" placeholder="@tu_canal" maxlength="25"></label><div class="buttons"><button id="connect">Conectar</button><button id="off">Desconectar</button></div><p id="status"></p><p id="metrics"></p></section>
<label>Nombre en pantalla<input id="brand" maxlength="22" placeholder="Tu canal"></label>
<button id="capture">Abrir captura vertical ↗</button>
<p>En LIVE Studio, captura la ventana vertical y ajusta al lienzo 9:16.</p>
<details><summary>Cómo funciona</summary><p>Un comando cada 2 segundos. ${game==='carrera'?'Cada piloto mantiene su color durante la ronda. Los likes de pilotos dan velocidad.':game==='orbita'?'Cada meteorito tarda 8 segundos en caer. Los likes cargan un escudo.':'El arquero elige al azar. Los likes cargan una segunda oportunidad que convierte una atajada en gol.'} Los regalos lanzan confeti. El ranking se renueva en cada ronda.</p></details></aside>
<article><div class="top"><b id="logo"></b><span id="mode"></span></div><div class="score"><h2>${g.title}</h2><b id="time"></b></div><div id="stats"></div>
<div class="board"><canvas width="960" height="1000"></canvas><b id="winner" hidden></b></div>
<div id="note"></div><strong id="call"></strong><div id="rank"></div><footer id="foot"></footer></article></main>`;
const ctx=document.querySelector('canvas').getContext('2d');
const prompt=game==='carrera'?'Escribe ROJO, AZUL, ORO o VERDE. Luego TURBO.':game==='penales'?'Patea con IZQ, CENTRO o DER':'Dispara con 1, 2 o 3';
$('call').textContent=prompt;
$('brand').value=localStorage.getItem('nexo-brand')||'';
$('username').value=localStorage.getItem('nexo-last-username')||'';
$('brand').oninput=()=>localStorage.setItem('nexo-brand',$('brand').value);
function render(){
 const now=Date.now(),online=live&&status.state==='connected'&&status.game===game;
 $('logo').textContent=$('brand').value.trim()||(online?'@'+status.username:'TIKK.CL');
 $('mode').textContent=live?online?'● EN VIVO':'SIN CONEXIÓN':'SIMULACIÓN';
 $('time').textContent=String(s.phase==='waiting'?60:Math.max(0,Math.ceil((s.end-now)/1000))).padStart(2,'0')+'s';
 $('stats').textContent='R'+s.round+'  /  '+(game==='carrera'?'META 1.000 M  ·  '+s.citizens.filter(p=>p.team>=0).length+' PILOTOS':game==='penales'?s.goals+' GOLES  ·  '+s.shots+' TIROS  ·  '+s.shield+' BONUS':s.lives+' VIDAS  ·  '+s.shield+' ESCUDOS  ·  '+s.rocks.length+' EN ÓRBITA');
 $('note').textContent=now-s.celebration?.at<2200?'✦ Gracias '+s.celebration.name:s.note;
 $('winner').hidden=s.phase!=='result';$('winner').textContent=s.result;
 $('rank').textContent=ranking(s).map((p,i)=>(i+1)+'  @'+p.name.slice(0,12)+' · '+p.score).join('     ')||g.goal;
 $('foot').textContent='♥ '+s.likes+'   /   '+s.gifts+' REGALOS   /   '+s.citizens.length+' PARTICIPANTES';
 $('metrics').textContent=(status.received||0)+' eventos · '+(status.joined||0)+' identidades nuevas';
}
function update(){
 $('online').hidden=!live;$('sandbox').hidden=live;
 $('demo').classList.toggle('selected',!live);$('real').classList.toggle('selected',live);
 s=live?channel||createGame(game):sim;render()
}
function sync(){if(!obs&&!live)localStorage.setItem(key,JSON.stringify(sim))}
function send(type,comment='',name=$('actor').value.trim().replace(/^@/,'')||'piloto'){
 if(live)return;play(sim,{type,comment,name,userId:'demo:'+name.toLowerCase(),count:30});sync();render()
}
$('cmd').onclick=e=>{if(e.target.tagName==='BUTTON')send('chat',e.target.textContent)};
$('gift').onclick=()=>send('gift');$('like').onclick=()=>send('like');
$('reset').onclick=()=>{s=sim=createGame(game);sync();render()};
$('demo').onclick=()=>{live=false;$('capture').disabled=false;update();sync()};
$('real').onclick=()=>{live=true;update();if(!local){$('capture').disabled=true;$('status').textContent='Esta demo web funciona sin TikTok. Para emitir, inicia el estudio en tu computador y abre 127.0.0.1:8787.';$('connect').disabled=$('off').disabled=true}};
async function post(path){
 const username=$('username').value.trim();localStorage.setItem('nexo-last-username',username);
 try{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,game})});if(!r.ok)throw Error((await r.json()).error)}catch(e){$('status').textContent=e.message}
}
$('connect').onclick=()=>post('connect');$('off').onclick=()=>post('disconnect');
$('capture').onclick=()=>{sync();window.open('?game='+game+'&mode='+(live?'live':'demo')+'&obs=1','nexoArcade','popup,width=450,height=800')};
if(local){
 fetch('/api/me').then(async r=>{if(r.status===401){$('status').innerHTML='<a href="./#cuenta">Ingresar en Tikk</a>';$('connect').disabled=$('off').disabled=true;return}
 if(r.ok){const a=await r.json();if(a.channel)$('username').value=a.channel}
 
 const source=new EventSource('/api/events');
 source.onmessage=e=>{
  const v=JSON.parse(e.data);status={...v.status,game:v.arcade?.game||'caribe'};
  channel=status.game===game?v.arcade:null;
  if(live)s=channel||createGame(game);
  const active=['connecting','connected','reconnecting'].includes(status.state);
  $('status').textContent=active&&!channel?'Hay otro juego activo. Conectar inicia una sesión nueva.':status.message;
  $('connect').disabled=active&&!!channel;$('off').disabled=!active||!channel;
 };
 source.onerror=()=>{status.state='error';$('status').textContent='Servidor desconectado. Reintentando…'}
 }).catch(()=>{$('status').textContent='Estudio no disponible'})
}
if(obs){
 if(!live)sim=JSON.parse(localStorage.getItem(key)||'null')||sim;
 window.onstorage=e=>{if(e.key===key&&!live&&e.newValue)s=sim=JSON.parse(e.newValue);if(e.key==='nexo-brand')$('brand').value=e.newValue||''}
}else{
 let seq=0;
 function bot(){
  if(live||!$('auto').checked)return;
  const names=['luna','tavo','isa','dani','sol','leo','mati','cata'],i=seq++%8;
  const cmd=game==='carrera'?sim.citizens.some(p=>p.name===names[i])?'TURBO':g.commands[i%4]:game==='orbita'?String(1+(sim.rocks.length>1?sim.rocks[0].lane:((sim.rocks[0]?.lane??0)+1)%3)):g.commands[seq%3];
  send('chat',cmd,names[i])
 }
 if(!live){if(game==='carrera')for(let i=0;i<4;i++)bot();else bot()}
 setInterval(bot,game==='orbita'?2600:950);
 setInterval(()=>{if(!live){tick(sim);sync()}},250)
}
update();setInterval(render,125);
function frame(t){if(t-last>=32){draw(ctx,s,Date.now());last=t}requestAnimationFrame(frame)}
requestAnimationFrame(frame);
