import {product,purchases,fulfill} from './commerce.js'
import carrera from '../private-packages/carrera.zip'
import penales from '../private-packages/penales.zip'
import orbita from '../private-packages/orbita.zip'
import caribe from '../private-packages/caribe.zip'
const packages={carrera,penales,orbita,caribe}
import {DurableObject} from 'cloudflare:workers'
import {createHmac,createHash,randomBytes} from 'node:crypto'
import {TikTokLiveConnection} from '@tokioapp/connector'
import {normalize} from './adapter.mjs'
import {createGame,games,tick,play} from '../src/arcade.js'
import {newWorld,applyEvent,tickWorld} from '../src/engine.js'
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}})
const fail=(error,status=400)=>json({error},status)
const enabled=e=>!!(e.FLOW_API_KEY&&e.FLOW_SECRET_KEY&&['sandbox','production'].includes(e.FLOW_MODE))
const hash=x=>createHash('sha256').update(x).digest('hex')
const cookie=(key,age=2592000)=>({'Set-Cookie':'__Host-tikk='+key+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age})
async function flow(env,path,params){
 const p={apiKey:env.FLOW_API_KEY,...params}
 p.s=createHmac('sha256',env.FLOW_SECRET_KEY).update(Object.keys(p).sort().map(k=>k+p[k]).join('')).digest('hex')
 const url='https://'+(env.FLOW_MODE==='production'?'www':'sandbox')+'.flow.cl/api/payment/'+path
 const form=new URLSearchParams(p),get=path==='getStatus'
 const r=await fetch(url+(get?'?'+form:''),get?{}:{method:'POST',body:form})
 if(!r.ok)throw Error('Flow');return r.json()
}
export default {async fetch(req,env){
 const u=new URL(req.url),path=u.pathname
 if(!path.startsWith('/api/'))return env.ASSETS.fetch(req)
 if(path==='/api/health')return json({app:'tikk',catalogVersion:2,games:4,checkout:enabled(env),sandbox:env.FLOW_MODE==='sandbox'})
 if(path==='/api/return')return Response.redirect(u.origin+'/#cuenta',303)
 if(path==='/api/confirm'&&req.method==='POST'&&enabled(env)){
  try{
   const token=(await req.formData()).get('token')
   if(!token||token.length>200)return fail('Token inválido')
   const v=await flow(env,'getStatus',{token})
   if(!/^[a-f0-9]{64}-[a-f0-9]{16}$/.test(v.commerceOrder))return fail('Orden inválida')
   return env.ROOM.getByName(v.commerceOrder.split('-')[0]).confirm(v,token)
  }catch{return fail('Error de confirmación',502)}
 }
 if(req.method!=='GET'&&(req.method!=='POST'||req.headers.get('origin')!==u.origin||!req.headers.get('content-type')?.startsWith('application/json')))return fail('Origen inválido',403)
 let body={}
 if(req.method==='POST'){try{if(Number(req.headers.get('content-length'))>4096)return fail('Demasiado grande');body=await req.json();if(!body||typeof body!=='object')return fail('Solicitud inválida')}catch{return fail('JSON inválido')}}
 if(path==='/api/logout'&&req.method==='POST')return json({ok:true},200,cookie('',0))
 const signup=path==='/api/register'&&req.method==='POST',login=path==='/api/login'&&req.method==='POST'
 const key=signup?randomBytes(24).toString('hex'):login?String(body.key||''):req.headers.get('cookie')?.match(/(?:^|; *)__Host-tikk=([a-f0-9]{48})(?:;|$)/)?.[1]
 if(!/^[a-f0-9]{48}$/.test(key||''))return fail('Crea tu cuenta en el inicio o ingresa con tu clave.',401)
 const id=hash(key),room=env.ROOM.getByName(id)
 if(signup||login){
  if(!await room.account(signup))return fail('Clave no válida',401)
  return json({ok:true,key:signup?key:undefined},200,cookie(key))
 }
 return room.handle(path,req.method,body,id,u.origin)
}}
const idle=()=>({state:'idle',message:'Listo para conectar',received:0,joined:0,accepted:0,ignored:0,viewers:0})
export class Room extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.clients=new Set();this.status=idle();this.state=newWorld();this.game='caribe';this.store=ctx.storage.kv}
 account(create){if(create)this.store.put('created',Date.now());return !!this.store.get('created')}
 confirm(v,token){
  const valid=this.ctx.storage.transactionSync(()=>fulfill(this.store,this.env.FLOW_MODE,v,token))
  if(!valid)return fail('Orden inválida')
  return json({ok:true})
 }
 async handle(path,method,b,id,origin){
  if(!this.account(false))return fail('Cuenta inválida',401)
  const until=this.store.get('until-'+this.env.FLOW_MODE)||0,pro=until>Date.now()
  if(method==='GET'){
   if(path==='/api/me')return json({pro,until,owned:purchases(this.store,this.env.FLOW_MODE),channel:this.store.get('channel')||'',checkout:enabled(this.env),sandbox:this.env.FLOW_MODE==='sandbox'})
   if(path.startsWith('/api/download/')){
    const game=path.slice('/api/download/'.length)
    if(!Object.hasOwn(packages,game)||!purchases(this.store,this.env.FLOW_MODE).includes(game))return fail('Compra no encontrada',403)
    return new Response(packages[game],{headers:{'Content-Type':'application/zip','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="Tikk-'+game+'.zip"','X-Content-Type-Options':'nosniff'}})
   }
   if(path==='/api/state')return json(this.snapshot())
   if(path==='/api/events'){
    if(this.clients.size>=8)return fail('Demasiadas ventanas',429)
    let client
    const stream=new ReadableStream({start:c=>{client=c;this.clients.add(c)},cancel:()=>this.clients.delete(client)})
    this.pump();this.broadcast()
    return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache'}})
   }
   return fail('Ruta no disponible',404)
  }
  if(path==='/api/checkout'&&enabled(this.env)){
   if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email||'')||b.email.length>160)return fail('Correo inválido')
   const item=product(b.sku)
   if(!item)return fail('Selecciona una opción válida')
   if(purchases(this.store,this.env.FLOW_MODE).includes(item.sku))return fail('Ya tienes este juego. Descárgalo desde tu cuenta.',409)
   const order=id+'-'+randomBytes(8).toString('hex')
   try{
    const r=await flow(this.env,'create',{commerceOrder:order,subject:item.subject,currency:'CLP',amount:item.price,email:b.email,urlConfirmation:origin+'/api/confirm',urlReturn:origin+'/api/return'})
    if(!r.token||!/^https:\/\/(www|sandbox)\.flow\.cl\//.test(r.url))throw Error()
    this.store.put(order,{sku:item.sku,price:item.price,token:r.token,mode:this.env.FLOW_MODE})
    return json({url:r.url+'?token='+encodeURIComponent(r.token)})
   }catch{return fail('No se pudo crear el pago',502)}
  }
  if(path==='/api/disconnect'){this.stop();return json({ok:true})}
  if(path==='/api/narrate')return json({text:this.state.story||this.state.note})
  if(path!=='/api/connect')return fail('No disponible',404)
  const username=String(b.username||'').trim().replace(/^@/,'').toLowerCase(),game=b.game||'caribe'
  if(!/^[a-z0-9._]{2,24}$/.test(username)||game!=='caribe'&&!Object.hasOwn(games,game))return fail('Revisa el usuario y juego')
  if(enabled(this.env)&&!pro)return fail('Para emitir en línea, activa el plan de 30 días. Si compraste el juego, ábrelo en tu computador.',403)
  if(Date.now()-(this.at||0)<15000)return fail('Espera 15 segundos antes de reconectar',429)
  this.at=Date.now();this.stop();this.game=game;this.state=game==='caribe'?newWorld():createGame(game)
  this.status={...idle(),username,state:'connecting',message:'Buscando LIVE…'};this.store.put('channel',username)
  this.pump();this.broadcast()
  const c=this.conn=new TikTokLiveConnection(username,{processInitialData:false,dedupeSize:0,reconnect:false})
  for(const type of ['member','chat','like','gift','share','follow'])c.on(type,m=>{
   if(c!==this.conn)return
   const e=normalize(type,m),s=this.state,t=this.status,n=s.citizens.length;t.received++
   if(e&&(game==='caribe'?applyEvent(s,e):play(s,e))){t.accepted++;t.joined+=s.citizens.length-n;t.lastActor=e.name}else t.ignored++
   this.changed=true
  })
  c.on('roomUser',m=>{if(this.conn===c)this.status.viewers=m.total||0})
  c.on('error',()=>{})
  c.on('disconnected',()=>{if(c===this.conn)this.stop('No se pudo mantener la conexión. Verifica el LIVE y vuelve a conectar.')})
  try{await c.connect();if(c===this.conn){this.status.state='connected';this.status.message='TikTok LIVE conectado';this.broadcast()}}
  catch{if(this.conn===c)this.stop('No se pudo conectar. Verifica que el LIVE sea público y esté activo.')}
  return json({ok:true})
 }
 stop(message){const c=this.conn;this.conn=null;if(c)c.disconnect().catch(()=>{});this.status={...idle(),...(message?{state:'error',message}:{})};this.broadcast()}
 snapshot(){
  const {seen,...data}=this.state
  data.citizens=data.citizens.map(({accountId,handle,...p},i)=>({...p,id:'p'+i}))
  return {status:this.status,[this.game==='caribe'?'world':'arcade']:data}
 }
 broadcast(){
  const out=new TextEncoder().encode('data: '+JSON.stringify(this.snapshot())+'\n\n')
  for(const c of this.clients){try{if(c.desiredSize< -4){c.close();this.clients.delete(c)}else c.enqueue(out)}catch{this.clients.delete(c)}}
 }
 pump(){
  if(this.timer)return
  this.timer=setInterval(()=>{
   if(!this.clients.size){this.stop();clearInterval(this.timer);this.timer=null;return}
   const now=Date.now()
   if(this.conn&&enabled(this.env)&&now>=(this.expires||0)){
    this.expires=this.store.get('until-'+this.env.FLOW_MODE)||0
    if(now>=this.expires)this.stop('Finalizó tu plan online de 30 días.')
   }
   if(this.conn&&this.status.state==='connecting'&&now-this.at>30000)this.stop('Tiempo de conexión agotado')
   const due=now-(this.last||0)>=(this.conn?(this.game==='caribe'?2000:500):12000)
   if(due){this.last=now;if(this.conn)this.game==='caribe'?tickWorld(this.state):tick(this.state)}
   if(due||this.changed){this.changed=false;this.broadcast()}
  },250)
 }
}
