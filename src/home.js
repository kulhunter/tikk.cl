import './home.css'
import {draw} from './draw.js'
import {createGame} from './arcade.js'
const $=id=>document.getElementById(id)
const list=[['carrera','Ruta Turbo','Carreras por equipos','Elige un color y escribe TURBO para cruzar la meta.','#ffcd46'],['penales','Al ángulo','Competencia individual','Elige dónde patear y pelea por el primer lugar.','#bcff4c'],['orbita','Órbita 9','Cooperativo','Dispara por carriles y salva la estación con el chat.','#6ef6e5'],['caribe','Operación Caribe','Estrategia por equipos','Captura el radar, el puerto y el faro de Isla Aurora.','#ff9866']]
$('app').innerHTML=`<header><a class="logo" href="./">tikk<span>.</span></a><nav><a href="#juegos">Juegos</a><a href="#emitir">Cómo emitir</a><a href="#cuenta" id="profile">Mi cuenta ↗</a></nav></header>
<main><section class="hero"><div class="pitch"><span class="tag">JUEGOS PARA TIKTOK LIVE</span><h1>Tu chat<br>toma el<br><i>volante.</i></h1><p>Cuatro autos. Una meta. Cada espectador elige su equipo y acelera desde el chat.</p><a class="button" href="?game=carrera&mode=demo">Probar Ruta Turbo <b>↗</b></a></div><div class="poster"><canvas width="960" height="1000" id="race"></canvas><div class="radio"><b>● DEMO</b> RUTA TURBO</div><div class="bubble">@vale.cl &nbsp; TURBO <b>+22 m</b></div></div></section>
<section id="juegos"><h2>Elige tu juego</h2><div class="grid">${list.map(([id,name,genre,desc,col])=>`<article style="--color:${col}"><a href="?game=${id}&mode=demo" aria-label="Probar ${name}">${id==='caribe'?'<img src="./isla.webp" alt="Isla Aurora">':'<canvas id="'+id+'" width="720" height="750"></canvas>'}</a><div><small>${genre}</small><h3>${name}</h3><p>${desc}</p><a class="demo" href="?game=${id}&mode=demo">Probar</a><a class="open" data-game="${id}" href="#cuenta">Emitir ↗</a></div></article>`).join('')}</div></section>
<section class="bottom"><div id="emitir"><h2>Sal al aire</h2><ol><li>Crea tu cuenta y guarda tu clave.</li><li>Elige un juego y pulsa Emitir. Abre la captura vertical en el estudio.</li><li>En LIVE Studio, captura esa ventana en 9:16. Inicia tu LIVE y conecta tu usuario de TikTok en Tikk.</li></ol><p>Conector no oficial en prueba. Informa a tu audiencia que los nombres públicos se mostrarán en pantalla. Los regalos son visuales.</p></div>
<div id="cuenta"><h2>Mi cuenta</h2><div id="form">Consultando disponibilidad…</div><p id="msg" role="status"></p></div></section></main><footer>Tikk.cl &nbsp; / &nbsp; Un proyecto de Dan Tagle</footer>`
const scenes=['race','carrera','penales','orbita'].map(id=>{
 const s=createGame(id==='race'?'carrera':id);s.phase='active';return {s,c:$(id).getContext('2d')}
})
let last=0
function show(t){
 if(t-last>48){last=t;for(const {s,c} of scenes){
 const time=Date.now();s.distance=[310,680,470,210].map((n,i)=>n+80*Math.sin(t/1400+i*2))
 s.fx={lane:s.game==='carrera'?1:2,keeper:0,at:time-(t%2250),save:false}
 s.rocks=[0,1,2].map(lane=>({lane,born:time-((t+lane*2700)%7200)}))
 draw(c,s,time)
 }}
 requestAnimationFrame(show)
}
requestAnimationFrame(show)
const api=async(path,data)=>{
 const r=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 if(!r.headers.get('content-type')?.includes('json'))throw Error('Solo demos disponibles en esta dirección.')
 const v=await r.json();if(!r.ok)throw Error(v.error||'No disponible');return v
}
function action(id,fn){$(id).onclick=async()=>{$('msg').textContent='';$(id).disabled=true;try{await fn()}catch(e){$('msg').textContent=e.message}finally{if($(id))$(id).disabled=false}}}
function loggedOut(){
 $('form').innerHTML='<p>Prueba los juegos sin registrarte. Para emitir, crea un acceso gratuito.</p><button id="signup">Crear cuenta gratis</button><p>¿Ya tienes una clave?</p><input id="key" type="password" placeholder="Clave de acceso" aria-label="Clave de acceso"><button id="login">Ingresar</button>'
 action('signup',async()=>{const v=await api('register',{});await loggedIn(v.key)})
 action('login',async()=>{await api('login',{key:$('key').value.trim()});await loggedIn()})
}
async function loggedIn(key){
 const a=await api('me')
 document.querySelectorAll('.open').forEach(el=>el.href='?game='+el.dataset.game+'&mode=live')
 $('form').innerHTML=(key?'<p>Guarda esta clave en tu gestor de contraseñas. Solo se muestra ahora y permite entrar desde otro equipo. No la compartas en pantalla.</p><input readonly id="saved" aria-label="Clave nueva"><button id="copy">Copiar clave</button>':'')+'<p id="plan"></p><a class="button" href="#juegos">Elegir juego ↑</a> <button id="exit">Salir</button>'
 $('plan').textContent=a.pro?'Pro hasta '+new Date(a.until).toLocaleDateString('es-CL'):a.checkout?'Gratis · Ruta Turbo':'Beta gratuita · 4 juegos'
 if(key){$('saved').value=key;action('copy',async()=>{await navigator.clipboard.writeText(key);$('msg').textContent='Clave copiada'})}
 if(a.checkout&&!a.pro){$('form').insertAdjacentHTML('beforeend','<p>Pro · 4 juegos durante 30 días por $7.990 CLP. Pago único. '+(a.sandbox?'Prueba sandbox.':'')+'</p><input id="email" placeholder="Correo para Flow" type="email"><button id="buy">Continuar a Flow</button>');action('buy',async()=>{location.href=(await api('checkout',{email:$('email').value.trim()})).url})}
 action('exit',async()=>{await api('disconnect',{});await api('logout',{});location.reload()})
}
loggedIn().catch(e=>{if(e.message.includes('Crea tu cuenta'))loggedOut();else $('form').textContent='Las demos están disponibles. El acceso al estudio requiere la versión en Cloudflare.'})
