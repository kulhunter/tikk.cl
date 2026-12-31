import {EventEmitter} from 'node:events';
export class WebSocket extends EventEmitter {
 static OPEN=1;
 constructor(url,{headers}){
  super();this.readyState=0;
  queueMicrotask(async()=>{
   try{
    const target=new URL(url);
    if(target.protocol!=='wss:')throw Error('TLS requerido');
    target.protocol='https:';
    const res=await fetch(target,{headers:{...headers,Upgrade:'websocket'},redirect:'manual'});
    const w=res.webSocket;if(!w)throw Error('Respuesta LIVE '+res.status);
    this.socket=w;w.binaryType='arraybuffer';w.accept();
    if(this.readyState===3){w.close();return}
    w.addEventListener('message',e=>this.emit('message',e.data));
    w.addEventListener('close',e=>{this.readyState=3;this.emit('close',e.code,Buffer.from(e.reason||''))});
    w.addEventListener('error',()=>this.emit('error',Error('LIVE desconectado')));
    this.readyState=1;this.emit('open')
   }catch(e){this.emit('error',e)}
  })
 }
 send(bytes){this.socket.send(bytes)}
 close(){this.readyState=3;this.socket?.close()}
 terminate(){this.close()}
}
