import './home.css'
import {draw} from './draw.js'
import {createGame} from './arcade.js'
const $=id=>document.getElementById(id)
const list=[['carrera','Ruta Turbo','Carreras por equipos','Elige un color y escribe TURBO para cruzar la meta.','#ffcd46'],['penales','Al ángulo','Competencia individual','Elige dónde patear y pelea por el primer lugar.','#bcff4c'],['orbita','Órbita 9','Cooperativo','Dispara por carriles y salva la estación con el chat.','#6ef6e5'],['caribe','Operación Caribe','Estrategia por equipos','Captura el radar, el puerto y el faro de Isla Aurora.','#ff9866']]
$('app').innerHTML=`<header><a class="logo" href="./">tikk<span>.</span></a><nav><a href="#juegos">Juegos</a><a href="#planes">Precios</a><a href="#cuenta" id="profile">Mi cuenta</a></nav></header>
<main><section class="hero"><div class="pitch"><span class="tag">JUEGOS PARA TIKTOK LIVE</span><h1>Tu chat<br>toma el<br><i>volante.</i></h1><p>Cuatro autos. Una meta. Cada espectador elige su equipo y acelera desde el chat.</p><a class="button" href="?game=carrera&mode=demo">Probar Ruta Turbo </a></div><div class="poster"><canvas width="960" height="1000" id="race"></canvas><div class="radio"><b>● DEMO</b> RUTA TURBO</div><div class="bubble">@vale.cl &nbsp; TURBO <b>+22 m</b></div></div></section>
<section id="juegos"><h2>Elige tu juego</h2><div class="grid">${list.map(([id,name,genre,desc,col])=>`<article style="--color:${col}"><a href="?game=${id}&mode=demo" aria-label="Probar ${name}">${id==='caribe'?'<img src="./isla.webp" alt="Isla Aurora">':'<canvas id="'+id+'" width="720" height="750"></canvas>'}</a><div><small>${genre}</small><h3>${name}</h3><p>${desc}</p><a class="demo" href="?game=${id}&mode=demo">Probar</a><a class="open" data-game="${id}" href="#cuenta">Emitir</a><a href="#planes" class="choose" data-id="${id}">Comprar este juego →</a></div></article>`).join('')}</div></section>
<section id="planes"><h2>¿Cómo quieres jugar?</h2>
<div class="offers"><div><small>COMPRA ÚNICA</small><h3>Juego descargable</h3><p class="amount">$9.990 <span>CLP por juego</span></p>
<p>Elige un juego completo y guárdalo en tu computador. Puedes usar esa versión sin fecha de vencimiento.</p>
<ul><li>ZIP para Mac y Windows. Requiere Node.js 24 o superior.</li><li>Tú te encargas de la instalación y el mantenimiento.</li><li>Sin mensualidad. Necesitas internet para el LIVE.</li></ul>
<label for="choice">Juego incluido</label><select id="choice">${list.map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')}</select>
<button id="once">Elegir descarga</button></div>
<div><small>SUSCRIPCIÓN ONLINE</small><h3>Todos los juegos</h3><p class="amount">$7.990 <span>CLP cada 30 días</span></p>
<p>Transmite desde el navegador y cambia de juego entre directos. El estudio se ejecuta en la nube.</p>
<ul><li>Acceso a los cuatro juegos y al estudio web.</li><li>Sin instalación del juego. Usa LIVE Studio u OBS para emitir.</li><li>Renovación manual. Sin cargos automáticos ni descarga permanente.</li></ul>
<button id="monthly">Elegir plan online</button></div></div>
<p id="sales">Precios de referencia. Consultando disponibilidad…</p></section>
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
let account=null,selection=''
const nameOf=id=>list.find(row=>row[0]===id)?.[1]||''
function review(sku){
 selection=sku
 const online=sku==='online',owned=account?.owned?.includes(sku)
 $('summary').textContent=online?'Plan online · 4 juegos · $7.990 CLP por 30 días':nameOf(sku)+' · ZIP · $9.990 CLP por única vez'
 $('summary').hidden=false
 $('checkout').innerHTML=''
 if(owned){$('checkout').innerHTML='<a class="button" href="/api/download/'+sku+'">Descargar ZIP</a>';return}
 if(!account?.checkout){$('checkout').textContent='Ventas en preparación. Mientras tanto puedes probar los juegos gratis.';return}
 if(!account.signed){$('checkout').textContent='Ingresa o crea tu cuenta para continuar.';return}
 $('checkout').innerHTML='<label for="email">Correo para Flow</label><input type="email" id="email" required><button id="buy">Continuar a Flow</button>'
 action('buy',async()=>{if(!$('email').reportValidity())return;const r=await api('checkout',{email:$('email').value.trim(),sku});location.assign(r.url)})
}
$('form').insertAdjacentHTML('beforebegin','<p id="summary" hidden></p><p id="checkout"></p>')
document.querySelectorAll('.choose').forEach(link=>link.onclick=()=>{$('choice').value=link.dataset.id;$('choice').focus({preventScroll:true})})
$('choice').onchange=()=>{if(selection&&selection!=='online')review($('choice').value)}
function choose(sku){review(sku);location.hash='cuenta';$('cuenta').scrollIntoView()}
$('once').onclick=()=>choose($('choice').value)
$('monthly').onclick=()=>choose('online')
function paint(a){
 account=a
 $('sales').textContent=a.checkout?(a.sandbox?'Entorno de prueba de Flow. Sin cargos reales.':'Precios en pesos chilenos. Los productos se activan al confirmar el pago.'):'Beta gratuita. Precios de referencia. Las ventas aún no están habilitadas.'
 if(selection)review(selection)
}
function loggedOut(){
 api('health').then(a=>{if(!account?.signed)paint(a)}).catch(()=>paint({checkout:false}))
 $('form').innerHTML='<p>Prueba los juegos sin registrarte. Para emitir, crea un acceso gratuito.</p><button id="signup">Crear cuenta gratis</button><p>¿Ya tienes una clave?</p><input id="key" type="password" placeholder="Clave de acceso" aria-label="Clave de acceso"><button id="login">Ingresar</button>'
 action('signup',async()=>{const v=await api('register',{});await loggedIn(v.key)})
 action('login',async()=>{await api('login',{key:$('key').value.trim()});await loggedIn()})
}
async function loggedIn(key){
 const a=await api('me');paint({...a,signed:true})
 document.querySelectorAll('.open').forEach(el=>el.href=a.checkout&&!a.pro?'#planes':'?game='+el.dataset.game+'&mode=live')
 $('form').innerHTML=(key?'<p>Guarda esta clave en tu gestor de contraseñas. Solo se muestra ahora y permite entrar desde otro equipo. No la compartas en pantalla.</p><input readonly id="saved" aria-label="Clave nueva"><button id="copy">Copiar clave</button>':'')+'<p id="plan"></p><a class="button" href="#juegos">Elegir juego ↑</a> <button id="exit">Salir</button>'
 $('plan').textContent=a.pro?'Pro hasta '+new Date(a.until).toLocaleDateString('es-CL'):a.checkout?'Sin suscripción online activa':'Beta gratuita · 4 juegos'
 if(key){$('saved').value=key;action('copy',async()=>{await navigator.clipboard.writeText(key);$('msg').textContent='Clave copiada'})}
 for(const id of a.owned||[]){if(nameOf(id))$('form').insertAdjacentHTML('beforeend','<p><a class="button" href="/api/download/'+id+'">Descargar '+nameOf(id)+'</a></p>')}
 if(a.pro)$('monthly').textContent='Renovar por 30 días'
 action('exit',async()=>{await api('disconnect',{});await api('logout',{});location.reload()})
}
loggedIn().catch(e=>{if(e.message.includes('Crea tu cuenta'))loggedOut();else {paint({checkout:false});$('form').textContent='Las demos están disponibles. El acceso al estudio requiere la versión en Cloudflare.'}})
