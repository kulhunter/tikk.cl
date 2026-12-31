import {games,createGame,tick,play} from '../src/arcade.js';
let arcade=null;
import http from 'node:http';
import {readFile,writeFile,mkdir,rename,copyFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {TikTokLiveConnection} from '@tokioapp/connector';
import {VERSION,newWorld,restore,applyEvent,tickWorld,TEAM_NAMES} from '../src/engine.js';
import {normalize} from './adapter.mjs';
const host='127.0.0.1',port=Number(process.env.PORT)||8787,root=resolve('dist'),dir=resolve('data'),file=resolve(dir,'world.json');
await mkdir(dir,{recursive:true});
let state;
try{
 const old=JSON.parse(await readFile(file,'utf8'));
 if(old.version!==VERSION){
  const backup=resolve(dir,'world-v'+String(old.version||'old').replace(/[^0-9]/g,'')+'-backup-'+Date.now()+'.json');
  await copyFile(file,backup);
  console.log('Partida anterior preservada en '+backup);
  state=newWorld();
 }else state=restore(old);
}catch(e){if(e.code!=='ENOENT')throw new Error('No se pudo preservar/cargar la partida. No se sobrescribió: '+e.message,{cause:e});state=newWorld();}
let status={state:'idle',username:'',message:'Sin conexión a TikTok',viewers:0,received:0,accepted:0,ignored:0,joined:0,lastActor:''},connection=null,clients=new Set(),dirty=true,saving=false,broadcastTimer=null;
async function save(){if(saving||!dirty)return;saving=true;dirty=false;try{await writeFile(file+'.tmp',JSON.stringify(state));await rename(file+'.tmp',file);}catch(err){dirty=true;console.error('Error al guardar:',err.message);}finally{saving=false;}}
const snapshot=()=>arcade?{arcade:{...arcade,seen:undefined,citizens:arcade.citizens.map(({name,team,score})=>({name,team,score}))},status}:{world:state,status};
function broadcast(){const data='data: '+JSON.stringify(snapshot())+'\n\n';for(const res of clients){if(res.writableLength>1_000_000){res.end();clients.delete(res);}else res.write(data);}}
function scheduleBroadcast(){if(!broadcastTimer)broadcastTimer=setTimeout(()=>{broadcastTimer=null;broadcast();},130);}
function change(){dirty=true;scheduleBroadcast();}
function setStatus(patch){status={...status,...patch};scheduleBroadcast();}
async function disconnect(){const c=connection;connection=null;if(c)await c.disconnect().catch(()=>{});setStatus({state:'idle',message:'Sin conexión a TikTok',viewers:0});}
async function connect(username,game){
 if(!/^[A-Za-z0-9._]{2,24}$/.test(username))throw Error('Escribe un usuario válido, sin enlace.');
 if(connection)await disconnect();
 arcade=game==='caribe'?null:createGame(game);
 setStatus({state:'connecting',username,message:'Buscando LIVE…',viewers:0,received:0,accepted:0,ignored:0,joined:0,lastActor:''});
 const c=new TikTokLiveConnection(username,{processInitialData:false,dedupeSize:0});connection=c;
 for(const type of ['member','follow','like','gift','chat','share'])c.on(type,msg=>{
  if(connection!==c)return;
  status.received++;
  const event=normalize(type,msg);
  if(!event){status.ignored++;scheduleBroadcast();return;}
  if(arcade){
   const n=arcade.citizens.length;
   if(play(arcade,event)){status.accepted++;status.lastActor=event.name}else status.ignored++;
   status.joined+=arcade.citizens.length-n;scheduleBroadcast();return;
  }
  const before=state.citizens.length;
  if(applyEvent(state,event)){
   status.accepted++;status.joined+=state.citizens.length-before;status.lastActor=event.name;change();
  }else{status.ignored++;scheduleBroadcast();}
 });
 c.on('roomUser',m=>{if(connection===c)setStatus({viewers:m.total||0});});
 c.on('error',e=>{if(connection===c)setStatus({message:e.message||'Error del conector'});});
 c.on('disconnected',e=>{if(connection===c)setStatus({state:e.willReconnect?'reconnecting':'idle',message:e.willReconnect?'Reconectando…':'LIVE desconectado',viewers:0});});
 c.on('connected',()=>{if(connection===c)setStatus({state:'connected',message:'Eventos de TikTok conectados'});});
 try{await c.connect();if(connection===c)setStatus({state:'connected',message:'Eventos de TikTok conectados'});}
 catch(e){if(connection===c){connection=null;await c.disconnect().catch(()=>{});setStatus({state:'error',message:e.message||'No se encontró un LIVE activo'});}}
}
const json=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
async function body(req){let data='';for await(const chunk of req){data+=chunk;if(data.length>8192)throw Error('Solicitud demasiado grande');}return JSON.parse(data||'{}');}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(req.method==='POST'){
   if(req.headers.origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port,'http://localhost:5173','http://127.0.0.1:5173'].includes(req.headers.origin))return json(res,403,{error:'Origen no permitido'});
   if(url.pathname==='/api/connect'){const b=await body(req);const name=String(b.username||'').replace(/^@/,'').trim();if(!/^[A-Za-z0-9._]{2,24}$/.test(name))return json(res,400,{error:'Usuario inválido'});if(status.state==='connecting')return json(res,409,{error:'Conexión en curso'});if(b.game&& !Object.hasOwn(games,b.game))return json(res,400,{error:'Juego inválido'});void connect(name,b.game||'caribe').catch(e=>setStatus({state:'error',message:e.message}));return json(res,202,{ok:true});}
   if(url.pathname==='/api/disconnect'){await disconnect();return json(res,200,{ok:true});}
   if(url.pathname==='/api/narrate'){
    if(process.env.OLLAMA_MODEL){
     try{const r=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OLLAMA_MODEL,prompt:`Narra en español, como comentarista de un videojuego ficticio de estrategia, en dos frases breves. No inventes hechos ni menciones dinero. Solo estos datos: ronda ${state.round.number}, participantes ${state.citizens.length}, equipo Cobalto ${state.round.score.azul}, equipo Ámbar ${state.round.score.ambar}, sectores ${state.sectors.map(z=>z.id+' '+(z.owner||'neutral')).join(', ')}.`,stream:false}),signal:AbortSignal.timeout(12000)});if(r.ok){const v=await r.json();return json(res,200,{text:String(v.response||state.story).slice(0,280),source:'ollama'});}}catch{}
    }
    return json(res,200,{text:`Ronda ${state.round.number}. Cobalto suma ${state.round.score.azul}, Ámbar suma ${state.round.score.ambar}. ${state.citizens.length} agentes disputan el archipiélago.`,source:'local'});
   }
   return json(res,404,{error:'Ruta desconocida'});
  }
  if(req.method!=='GET')return json(res,405,{error:'Método no permitido'});
  if(url.pathname==='/api/state')return json(res,200,snapshot());
  if(url.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});clients.add(res);res.write('data: '+JSON.stringify(snapshot())+'\n\n');req.on('close',()=>clients.delete(res));return;}
  const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!path.startsWith(root+sep))return json(res,403,{error:'Ruta inválida'});
  try{const data=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(data);}catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Archivo no encontrado. Ejecuta npm run build antes de npm start.');}
 }catch(e){json(res,400,{error:e.message});}
});
setInterval(()=>{if(!arcade){tickWorld(state);change()}void save();},2000);
setInterval(()=>{if(arcade&&arcade.phase!=='waiting'){tick(arcade);scheduleBroadcast()}},250);
setInterval(()=>{for(const res of clients)res.write(': ping\n\n');},15000);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await disconnect();await save();process.exit(0);});
server.listen(port,host,()=>console.log(`NEXO Studio: http://${host}:${port} | OBS: http://${host}:${port}/?obs=1&mode=live`));
