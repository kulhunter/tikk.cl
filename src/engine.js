export const VERSION=2;
export const ROUND_MS=90000;
export const TEAMS=['azul','ambar'];
export const TEAM_NAMES={azul:'COBALTO',ambar:'ÁMBAR'};
export const TEAM_COLORS={azul:'#38c5ff',ambar:'#ffad42'};
export const SECTORS=[{id:'radar',name:'Estación radar',short:'RADAR',x:0,z:-7},{id:'puerto',name:'Puerto Aurora',short:'PUERTO',x:-3.8,z:0.2},{id:'faro',name:'El faro',short:'FARO',x:3.7,z:6}];
export const DEMO_NAMES=['luna.azul','nico_77','vale.cl','martin','cami.sur','solcito','pablo.g','mari'];
const clean=(s,max=64)=>String(s??'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max);
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const int=(v,a,b)=>clamp(Math.floor(Number(v)||0),a,b);
const hash=s=>[...s].reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,2166136261);
const opposing=t=>t==='azul'?'ambar':'azul';
const startRound=(n,now)=>({number:n,phase:'active',startedAt:now,endAt:now+ROUND_MS,winner:null,resultAt:0,score:{azul:0,ambar:0}});
function territories(){return SECTORS.map(x=>({id:x.id,control:0,owner:null,pulse:0,pulseTeam:null}));}
export function newWorld(now=Date.now()){
 return {version:VERSION,created:now,updated:now,tick:0,day:1,likes:0,gifts:0,shares:0,citizens:[],events:[],seen:[],story:'Esperando a los primeros agentes. Escribe AZUL o ÁMBAR.',effect:null,round:{...startRound(1,now),phase:'waiting',endAt:0},sectors:territories(),wins:{azul:0,ambar:0},draws:0,lastInteraction:0,serial:0};
}
export function restore(value,now=Date.now()){
 if(!value||value.version!==VERSION||!Array.isArray(value.citizens)||!Array.isArray(value.sectors))return newWorld(now);
 return {...newWorld(now),...value,seen:Array.isArray(value.seen)?value.seen:[],events:Array.isArray(value.events)?value.events:[]};
}
function log(s,type,name,detail,now,team=null,sector=null){
 const entry={id:`${now}:${++s.serial}`,type,name,detail,at:now,team,sector};s.events.unshift(entry);s.events=s.events.slice(0,60);s.story=detail;return entry;
}
function balanced(s){
 const count=t=>s.citizens.filter(p=>p.team===t).length;
 return count('azul')<=count('ambar')?'azul':'ambar';
}
function command(v){
 const val=clean(v,120).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/^!+/,'').trim();
 return ({cobalto:'azul',blue:'azul',naranja:'ambar',orange:'ambar',coral:'ambar',colina:'radar',base:'radar',muelle:'puerto',atacar:'avanzar',defender:'reforzar',entrar:'entrar',construir:'reforzar',explorar:'avanzar',pescar:'puerto',plantar:'reforzar'})[val]||val;
}
export function findCitizen(s,e){
 const id=clean(e.userId,120);if(!id)return {invalid:true};
 const direct=s.citizens.find(p=>p.id===id);
 if(direct)return {p:direct,id};
 const accountId=clean(e.accountId,30),handle=clean(e.handle,24);
 const aliases=accountId?s.citizens.filter(p=>p.accountId===accountId):[];
 if(handle){
  // A known, distinct handle is always its own viewer. Only adopt a unique
  // numeric-only record, never a record belonging to a different handle.
  if(aliases.length===1&&!aliases[0].handle)return {p:aliases[0],id,upgrade:true};
  return {id};
 }
 if(accountId&&aliases.length===1)return {p:aliases[0],id};
 if(accountId&&aliases.length>1)return {invalid:true,ambiguous:true};
 return {id};
}
function getCitizen(s,e,now,cmd){
 const found=findCitizen(s,e);if(found.invalid)return null;
 const id=found.id,handle=clean(e.handle,24),accountId=clean(e.accountId,30),name=clean(e.name,36)||handle||'Agente';
 let p=found.p;
 if(!p){
  if(s.citizens.length>=1000)return null;
  const team=TEAMS.includes(cmd)?cmd:balanced(s),seed=hash(id);
  p={id,handle,accountId,name,team,seed,score:0,likes:0,gifts:0,joined:now,lastSeen:now,lastFreeAction:0,lastAction:0,lastTeamRound:TEAMS.includes(cmd)?s.round.number:0,target:SECTORS[seed%3].id,activity:'Llegó al archipiélago',actions:0};
  // Distinct nickname-only viewers retain their stable ID and are never merged.
  if(!p.handle&&s.citizens.some(c=>c.name===p.name))p.name=(p.name.slice(0,24)+' · '+id.slice(-5));
  s.citizens.push(p);p.score=5;p.newArrival=true;return p;
 }
 if(found.upgrade){p.id=id;p.handle=handle;p.name=name;}
 if(handle){p.handle=handle;p.name=handle;}
 if(accountId&&!p.accountId)p.accountId=accountId;
 p.newArrival=false;return p;
}
function begin(s,now){
 s.round=startRound(s.round.number,now);s.sectors=territories();
 log(s,'round','Operación Caribe',`RONDA ${s.round.number}: disputa los tres sectores.`,now);
}
function finishRound(s,now){
 const score=s.round.score;
 if(score.azul===score.ambar){const control=s.sectors.reduce((a,b)=>a+b.control,0);s.round.winner=control===0?'empate':control>0?'azul':'ambar';}
 else s.round.winner=score.azul>score.ambar?'azul':'ambar';
 const w=s.round.winner;if(w==='empate')s.draws++;else s.wins[w]++;
 s.round.phase='result';s.round.resultAt=now;s.round.endAt=now+9000;
 const name=w==='empate'?'Empate':TEAM_NAMES[w];
 log(s,'victory',name,w==='empate'?'¡Ronda empatada!':`${name} domina el archipiélago.`,now,w==='empate'?null:w);
 s.effect={kind:'victory',name,team:w,at:now};
}
function influence(s,p,points,now){
 if(s.round.phase!=='active'||!p)return false;
 const zone=s.sectors.find(x=>x.id===p.target);if(!zone)return false;
 const old=zone.owner,sign=p.team==='azul'?1:-1;
 zone.control=clamp(zone.control+sign*points,-100,100);
 zone.owner=zone.control>=35?'azul':zone.control<=-35?'ambar':null;
 zone.pulse=now;zone.pulseTeam=p.team;
 if(zone.owner&&zone.owner!==old){const label=SECTORS.find(x=>x.id===zone.id).short;
  log(s,'capture',p.name,`${TEAM_NAMES[p.team]} toma ${label}.`,now,p.team,zone.id);s.effect={kind:'capture',name:p.name,team:p.team,sector:zone.id,at:now};
 }
 return true;
}
function advanceClock(s,now){
 if(s.round.phase==='active'&&now>=s.round.endAt)finishRound(s,now);
 if(s.round.phase==='result'&&now>=s.round.endAt){
  s.round={...startRound(s.round.number+1,now),phase:'waiting',endAt:0};s.sectors=territories();
  if(now-s.lastInteraction<100000)begin(s,now);
 }
}
export function applyEvent(s,e,now=Date.now()){
 if(!['follow','join','chat','like','gift','share'].includes(e.type))return false;
 const key=clean(e.id,200);if(key&&s.seen.includes(key))return false;
 const cmd=command(e.comment),existing=findCitizen(s,e);if(existing.invalid)return false;
 // Event ids are already scoped to sender and event kind by the connector.
 if(key){s.seen.push(key);s.seen=s.seen.slice(-6000);}
 const before=existing.p?.lastSeen||0;
 const p=getCitizen(s,e,now,cmd);if(!p)return false;
 const first=p.newArrival;delete p.newArrival;
 p.lastSeen=now;if(e.type!=='gift')p.lastFreeAction=now;s.updated=now;s.lastInteraction=now;
 advanceClock(s,now);
 if(s.round.phase==='waiting')begin(s,now);
 if(first){
  log(s,'join',p.name,`${p.name} se incorpora a ${TEAM_NAMES[p.team]}.`,now,p.team,p.target);
  s.effect={kind:'arrival',name:p.name,team:p.team,sector:p.target,at:now};
 }else if(e.type==='join'&&now-before>20000){
  log(s,'join',p.name,`${p.name} ha regresado a ${TEAM_NAMES[p.team]}.`,now,p.team,p.target);
  s.effect={kind:'arrival',name:p.name,team:p.team,sector:p.target,at:now};
 }
 const count=int(e.count??1,1,1000);
 if(e.type==='join'||e.type==='follow')return true;
 if(e.type==='gift'){
  s.gifts+=count;p.gifts+=count;p.activity='Celebración de la comunidad';log(s,'gift',p.name,`${p.name} ilumina el cielo.`,now,p.team,p.target);s.effect={kind:'festival',name:p.name,team:p.team,sector:p.target,at:now};return true;
 }
 if(e.type==='like'){
  s.likes+=count;p.likes+=count;p.score+=Math.min(10,Math.ceil(count/10));p.activity='Impulsando su escuadrón';
  influence(s,p,Math.min(14,Math.max(1,Math.ceil(count/5))),now);
  if(!first&&(!s.events[0]||s.events[0].type!=='capture'||s.events[0].at!==now))log(s,'like',p.name,`+${count} likes · ${TEAM_NAMES[p.team]} gana impulso.`,now,p.team,p.target);return true;
 }
 if(e.type==='share'){s.shares+=count;p.score+=2;p.activity='Apoyando la expedición';influence(s,p,2,now);log(s,'share',p.name,'Compartió la expedición.',now,p.team,p.target);return true;}
 if(e.type==='chat'){
  if(TEAMS.includes(cmd)){
   if(p.team!==cmd&&p.lastTeamRound!==s.round.number){p.team=cmd;p.lastTeamRound=s.round.number;p.activity='Cambió de equipo';log(s,'team',p.name,`${p.name} eligió ${TEAM_NAMES[p.team]}.`,now,p.team,p.target);s.effect={kind:'arrival',name:p.name,team:p.team,sector:p.target,at:now};}
   else p.lastTeamRound=s.round.number;
   return true;
  }
  if(!SECTORS.some(x=>x.id===cmd)&&!['avanzar','reforzar'].includes(cmd))return true; // Ordinary chat registers presence, never stores free text.
  if(now-p.lastAction<3000&&!first)return true;
  p.lastAction=now;p.actions++;p.score+=3;
  if(SECTORS.some(x=>x.id===cmd))p.target=cmd;
  const label=SECTORS.find(x=>x.id===p.target).short;
  p.activity=cmd==='reforzar'?'Reforzando '+label:'Avanzando a '+label;
  const controlled=s.sectors.find(z=>z.id===p.target)?.owner===p.team;
  const amount=cmd==='reforzar'&&controlled?12:8;
  influence(s,p,amount,now);
  if(!s.events[0]||s.events[0].type!=='capture'||s.events[0].at!==now){log(s,'action',p.name,`${p.name} → ${label} +${amount}`,now,p.team,p.target);s.effect={kind:'action',name:p.name,team:p.team,sector:p.target,at:now};}
  return true;
 }
 return true;
}
export function tickWorld(s,now=Date.now()){
 s.tick++;s.updated=now;s.day=1+Math.floor(s.tick/120);advanceClock(s,now);
 if(s.round.phase==='active'){
  // Persistent territories produce team points each 2-second server tick.
  for(const z of s.sectors)if(z.owner)s.round.score[z.owner]+=1;
  // Active viewers' tiny patrol contribution; dormant accounts never generate points.
  if(s.tick%3===0){
   for(const z of s.sectors){let blue=0,orange=0;for(const p of s.citizens)if(p.target===z.id&&now-(p.lastFreeAction||0)<35000){if(p.team==='azul')blue++;else orange++;}
    const delta=clamp(blue-orange,-2,2);if(delta){z.control=clamp(z.control+delta,-100,100);z.owner=z.control>=35?'azul':z.control<=-35?'ambar':null;}
   }
  }
 }
 return s;
}
export function demoWorld(now=Date.now()){
 const s=newWorld(now);DEMO_NAMES.slice(0,6).forEach((name,i)=>{
  applyEvent(s,{type:'join',name,userId:'demo:'+name,id:'seed:'+i},now+i);
  const p=s.citizens.at(-1);p.target=SECTORS[i%3].id;p.lastTeamRound=0;
 });
 s.sectors[0].control=-43;s.sectors[0].owner='ambar';s.sectors[1].control=48;s.sectors[1].owner='azul';s.sectors[2].control=12;
 s.round.score={azul:12,ambar:9};s.likes=95;s.events=[];log(s,'round','Operación Caribe','¡Ronda abierta! Elige tu bando y controla las tres zonas.',now);
 s.effect=null;return s;
}
export const leaderboard=s=>[...s.citizens].sort((a,b)=>b.score-a.score||a.joined-b.joined).slice(0,8);
export const teamCount=(s,t)=>s.citizens.filter(p=>p.team===t).length;
