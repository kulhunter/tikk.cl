import {findCitizen} from './engine.js';
export const games={
 carrera:{title:'Ruta Turbo',colors:['#ff5263','#36ceff','#ffcf45','#55efaa'],commands:['ROJO','AZUL','ORO','VERDE','TURBO'],hint:'Elige un auto por color y escribe TURBO para acelerar.',goal:'Gana quien llegue a 1.000 m o vaya primero al final.'},
 penales:{title:'Al ángulo',colors:['#caff52'],commands:['IZQ','CENTRO','DER'],hint:'Elige dónde patear. Cada gol suma un punto.',goal:'Gana quien marque más goles en 60 segundos.'},
 orbita:{title:'Órbita 9',colors:['#45f5da'],commands:['1','2','3'],hint:'Escribe el carril para destruir el meteorito más cercano.',goal:'Protejan la estación durante 60 segundos. Tienen 5 vidas.'}
};
export function createGame(game,now=Date.now(),round=1){
 if(!Object.hasOwn(games,game))throw Error('Juego desconocido');
 return {game,round,phase:'waiting',start:now,end:0,citizens:[],seen:[],distance:[0,0,0,0],lives:5,rocks:[],next:0,goals:0,shots:0,shield:0,energy:0,likes:0,gifts:0,fx:null,note:'Espera al primer comentario',result:'',last:now};
}
export function ranking(s){return s.citizens.filter(p=>p.score>0).sort((a,b)=>b.score-a.score).slice(0,3)}
function finish(s,now){
 const lead=ranking(s)[0],top=Math.max(...s.distance);
 s.phase='result';s.end=now+7000;
 s.result=s.game==='carrera'?s.distance.filter(x=>x===top).length>1?'Empate en pista':games.carrera.commands[s.distance.indexOf(top)]+' gana':s.game==='orbita'?s.lives?'¡Estación a salvo!':'Estación perdida':!lead?'Sin goles':s.citizens.filter(p=>p.score===lead.score).length>1?'Empate a '+lead.score:'Gana @'+lead.name;
}
export function tick(s,now=Date.now(),random=Math.random){
 if(s.phase==='result'&&now>=s.end){const seen=s.seen;Object.assign(s,createGame(s.game,now,s.round+1),{seen})}
 if(s.phase!=='active')return;
 const t=Math.min(now,s.end);
 if(s.game==='carrera'){
  for(let i=0;i<4;i++)if(s.citizens.some(p=>p.team===i))s.distance[i]=Math.min(1000,s.distance[i]+(t-s.last)*.011);
 }else if(s.game==='orbita'){
  while(s.next<=t){s.rocks.push({lane:Math.floor(random()*3),born:s.next});s.next+=Math.max(1600,3250-(s.next-s.start)*.03)}
  while(s.rocks.length&&t-s.rocks[0].born>=8000){s.rocks.shift();if(s.shield)s.shield--;else s.lives=Math.max(0,s.lives-1)}
 }
 s.last=t;
 if(now>=s.end||!s.lives||Math.max(...s.distance)>=1000)finish(s,now);
}
export function play(s,e,now=Date.now(),random=Math.random){
 tick(s,now,random);
 if(s.phase==='result'||!e.userId||e.id&&s.seen.includes(e.id))return false;
 const found=findCitizen(s,e);if(found.invalid)return false;
 if(e.id){s.seen.push(e.id);if(s.seen.length>3000)s.seen.shift()}
 const cmd=String(e.comment||'').toUpperCase().trim().replace(/^!/,'');
 const k=games[s.game].commands.indexOf(cmd);
 let p=found.p;
 if(!p){
  if(s.citizens.length>=1000)return false;
  p={id:e.userId,accountId:e.accountId,handle:e.handle,name:String(e.handle||e.name||'Jugador').slice(0,24),score:0,team:-1,action:null,boost:null};s.citizens.push(p)
 }else if(found.upgrade){Object.assign(p,{id:e.userId,name:e.handle,handle:e.handle})}
 const name='@'+p.name;
 if(e.type==='gift'){s.gifts++;s.celebration={name,at:now};return true}
 if(e.type==='follow'||e.type==='join'||e.type==='share'){s.note=name+(e.type==='follow'?' sigue el canal':e.type==='share'?' compartió el LIVE':' entró al LIVE');return true}
 if(e.type==='like'){
  const count=Math.min(100,Math.max(1,Number(e.count)||1));s.likes+=count;
  if(s.phase==='active'&&(p.boost===null||now-p.boost>=2500)){
   p.boost=now;
   if(s.game==='carrera'&&p.team>=0){s.distance[p.team]=Math.min(1000,s.distance[p.team]+Math.min(8,count));tick(s,now)}
   else if(s.game!=='carrera'){s.energy+=Math.min(10,count);if(s.energy>=30){s.energy-=30;s.shield=Math.min(3,s.shield+1)}}
  }return true
 }
 if(e.type!=='chat'||k<0||p.action!==null&&now-p.action<2000)return false;
 if(s.game==='carrera'&&k===4&&p.team<0){s.note=name+' elige un color primero';return true}
 if(s.phase==='waiting'){s.phase='active';s.start=s.last=s.next=now;s.end=now+60000;tick(s,now,random)}
 p.action=now;
 if(s.game==='carrera'){
  if(p.team<0)p.team=k;
  if(k<4&&k!==p.team){s.note=name+' ya eligió '+games.carrera.commands[p.team];return true}
  const gain=k===4?22:6;p.score+=gain;s.distance[p.team]=Math.min(1000,s.distance[p.team]+gain);s.note=name+' · '+games.carrera.commands[p.team]+' +'+gain+' m';s.fx={at:now,lane:p.team};tick(s,now)
 }else if(s.game==='penales'){
  const keeper=Math.floor(random()*3),save=keeper===k&&s.shield===0;
  if(keeper===k&&s.shield)s.shield--;
  s.shots++;if(!save){s.goals++;p.score++}
  s.fx={at:now,lane:k,keeper,save};s.note=name+(save?' · ¡Atajado!':' · ¡GOOOL!')
 }else{
  const i=s.rocks.findIndex(r=>r.lane===k);
  if(i>=0){s.rocks.splice(i,1);p.score++}
  s.fx={at:now,lane:k,hit:i>=0};s.note=name+(i>=0?' · Impacto en '+cmd:' · Carril '+cmd+' vacío')
 }
 return true
}
