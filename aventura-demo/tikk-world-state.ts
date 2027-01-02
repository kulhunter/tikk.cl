import { Vector3 } from 'three';
import type { Game } from './core/Game';
import type { IPed, IVehicle, PedBrain, PedContext, V3 } from './core/entities';
import { Random } from './core/Random';
import { PRIORITY, type GameSystem, type SystemModule } from './core/System';
import type { DialogueLine } from './core/peers';
import { SidewalkNav } from './systems/peds/brains/SidewalkNav';
import { Groups, type RaycastHit } from './physics/Physics';

const SNAPSHOT_URL = 'https://raw.githubusercontent.com/kulhunter/tikk.cl/main/world-server/state/world.json';
const WORKER_URL = 'https://tikk-world.dan-tagle.workers.dev';
const LOCAL_SNAPSHOT = new URL('tikk-assets/world-snapshot.json', window.location.href).href;
type Resident = {
 id:string;name:string;job?:string;personality?:string;activity?:string;goal?:string;
 x?:number;z?:number;homeX?:number;homeZ?:number;workX?:number;workZ?:number;
 llmDecision?:{action?:string;reason?:string;expiresAtMinute?:number};
 llmDialogue?:{text?:string;decidedAtMinute?:number;expiresAtMinute?:number};
 lastDecision?:{reason?:string};
 memory?:Array<{day?:number;minute?:number;kind?:string;text?:string}>;
 relationshipDetails?:Record<string,{trust?:number;kind?:string;stage?:string}>;
};
type WorldState = { day:number;minute:number;npcs:Resident[];events?:Array<{text?:string}>;stats?:{llmDecisionsLastRun?:number;llmLastRunAt?:number} };
type WorldMapping = {anchorX:number;anchorY:number;anchorZ:number;centerX:number;centerZ:number;scale:number};
type ResidentPedRecord = {ped:IPed;brain:ResidentBrain;resident:Resident};
let activeGame:Game|null=null;
let activeState:WorldState|null=null;
let mapping:WorldMapping|null=null;
const TALK_KEY='KeyY';
const PORT_POSTS=new Map<string,{landmark:string;venue:string;tip:string}>([
 ['resident-6',{landmark:'waffle_hut',venue:'Comedor El Faro',tip:'Para recorrer el barrio a pie, fíjate en los marcadores del puerto.'}],
 ['resident-3',{landmark:'store_gellhorn',venue:'Almacén La Dársena',tip:'El Faro y la estación Marea también tienen su propio punto en el mapa.'}],
 ['resident-5',{landmark:'gas_station',venue:'Estación Marea',tip:'Si vienes en auto, baja antes de acercarte a los puntos del recorrido.'}],
]);
let promptedResident:string|null=null;
let talkingTo:string|null=null;
const metResidents=new Set<string>();
const residentPeds=new Map<string,ResidentPedRecord>();

/** Actual simulation state, not opening hours or an estimated arrival. */
export function portStaffStatus(game: Game, landmark: string): 'at-post' | 'on-way' | 'away' | null {
 if (activeGame !== game || !activeState) return null;
 for (const [id, post] of PORT_POSTS) {
  if (post.landmark !== landmark) continue;
  const record = residentPeds.get(id);
  if (!record?.ped.isAlive || record.ped.brain !== record.brain) return null;
  const work = portWorkPoint(game, id);
  if (!work || currentGoal(record.resident, activeState.minute) !== 'work') return 'away';
  if (record.brain.shiftPhase === 'walking-to-work') return 'on-way';
  return record.brain.shiftPhase === 'working' && Math.hypot(record.ped.position.x - work.x, record.ped.position.z - work.z) <= 1.3
   ? 'at-post' : 'away';
 }
 return null;
}

/** Window lights and physical signage still only signal someone actually at their post. */
export function portStaffAtPost(game: Game, landmark: string): boolean | null {
 const status = portStaffStatus(game, landmark);
 return status === null ? null : status === 'at-post';
}

function clock(minute:number):string { const m=((minute%1440)+1440)%1440; return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); }
function panel():HTMLDivElement {
 let el=document.getElementById('tikk-autonomous-world') as HTMLDivElement|null;
 if(el)return el;
 el=document.createElement('div'); el.id='tikk-autonomous-world';
 Object.assign(el.style,{position:'fixed',top:'14px',left:'14px',zIndex:'99999',maxWidth:'min(310px, calc(100vw - 28px))',padding:'11px 14px',border:'1px solid rgba(224,194,135,.55)',borderRadius:'10px',background:'rgba(8,13,18,.84)',color:'#f3ead8',font:'700 11px/1.5 Inter,system-ui,sans-serif',letterSpacing:'.04em',boxShadow:'0 8px 30px rgba(0,0,0,.3)',pointerEvents:'none',backdropFilter:'blur(10px)'});
 el.innerHTML='<div style="color:#e8c98d;letter-spacing:.14em">DAN · MUNDO AUTÓNOMO</div><div data-meta>Conectando con la memoria del mundo…</div><div data-event style="opacity:.72;font-weight:500;margin-top:3px"></div>';
 document.body.appendChild(el); return el;
}
function residentType(job:string|undefined):string {
 const value=(job||'').toLowerCase();
 if(/carpinter|constru|mec[aá]nic|agric|obrer|herrero|recolect|repar/.test(value))return 'worker';
 if(/comerc|vended|empres|gerent|administr/.test(value))return 'business';
 if(/jubil|ancian|pension/.test(value))return 'elderly';
 if(/m[uú]sic|artis|bail|fiesta/.test(value))return 'clubber';
 return 'tourist';
}
function mapPoint(game:Game,x:number|undefined,z:number|undefined,rng:Random,jitter=false):V3 {
 const graph=game.world.roadGraph,m=mapping!;
 const point:V3={
  x:m.anchorX+((x??m.centerX)-m.centerX)*m.scale,
  y:m.anchorY,
  z:m.anchorZ+((z??m.centerZ)-m.centerZ)*m.scale
 };
 if(jitter){point.x+=rng.range(-1.6,1.6);point.z+=rng.range(-1.6,1.6);}
 const nearby=graph.randomSidewalkPointNear(point,0,jitter?3.5:1.5,rng);
 const nearest=nearby||graph.nearestSidewalkPoint(point);
 if(nearest)return {x:nearest.point.x,y:nearest.point.y,z:nearest.point.z};
 const fallback=graph.randomSidewalkPointNear(game.player.position,8,48,rng);
 return fallback?.point||point;
}
function ensureMapping(game:Game,state:WorldState):void {
 if(mapping)return;
 const residents=state.npcs;
 const homes=residents.filter(n=>Number.isFinite(n.homeX)&&Number.isFinite(n.homeZ));
 const centerX=homes.length?homes.reduce((sum,n)=>sum+(n.homeX||0),0)/homes.length:0;
 const centerZ=homes.length?homes.reduce((sum,n)=>sum+(n.homeZ||0),0)/homes.length:0;
 // Tie the simulation to a stable neighbourhood, not wherever the player happened to spawn.
 const anchor=game.world.landmarks.byId('waffle_hut')?.door ?? game.player.position;
 mapping={anchorX:anchor.x,anchorY:anchor.y,anchorZ:anchor.z,centerX,centerZ,scale:.92};
}
function portWorkPoint(game:Game,id:string):V3|undefined {
 const post=PORT_POSTS.get(id);
 const l=post&&game.world.landmarks.byId(post.landmark);
 if(!l)return undefined;
 const nx=Math.sin(l.doorHeading),nz=Math.cos(l.doorHeading);
 // Position on the facade-side of the sidewalk, away from the door trigger.
 const lateral=Math.sign((l.position.x-l.door.x)*nz-(l.position.z-l.door.z)*nx)||1;
 return {x:l.door.x+nx*.55+nz*lateral*5.2,y:l.door.y,z:l.door.z+nz*.55-nx*lateral*5.2};
}
function relatedResidentPed(resident:Resident,ped:IPed):IPed|null {
 let best:IPed|null=null,bestScore=-Infinity;
 for(const [otherId,record] of residentPeds){
  if(otherId===resident.id||!record.ped.isAlive||record.ped.brain!==record.brain)continue;
  const d=ped.position.distanceToSquared(record.ped.position);
  if(d>20*20)continue;
  const relation=resident.relationshipDetails?.[otherId];
  const trust=typeof relation?.trust==='number'&&Number.isFinite(relation.trust)
    ? Math.max(-1,Math.min(1,relation.trust)):0;
  // Existing local bonds get priority without pulling NPCs across the map.
  const score=trust*12+(relation?.kind==='family'?5:0)-Math.sqrt(d);
  if(score>bestScore){bestScore=score;best=record.ped;}
 }
 return best;
}
function currentGoal(resident:Resident,minute:number):string{
 const llm=resident.llmDecision;
 return typeof llm?.expiresAtMinute==='number'&&llm.expiresAtMinute>=minute
  ? llm.action||resident.goal||'wander':resident.goal||'wander';
}
/** Check the next walking segment against a stopped car's oriented footprint. */
function blocksNextSteps(car:IVehicle,pos:V3,nx:number,nz:number,range:number):boolean {
 if(!Number.isFinite(car.heading)||!Number.isFinite(car.length))return false;
 const dx=pos.x-car.position.x,dz=pos.z-car.position.z;
 // Cars well off the path need no heading transform.
 if(dx*dx+dz*dz>(range+car.length/2+1.5)**2)return false;
 const s=Math.sin(car.heading),c=Math.cos(car.heading);
 const candidateWidth=(car as IVehicle&{width?:number}).width;
 const halfWidth=(typeof candidateWidth==='number'&&candidateWidth>0&&Number.isFinite(candidateWidth)?candidateWidth:1.9)/2+.28;
 const halfLength=car.length/2+.28;
 const x=dx*c-dz*s,z=dx*s+dz*c;
 // If already touching a vehicle, allow walking away instead of pinning the pedestrian.
 if(Math.abs(x)<=halfWidth&&Math.abs(z)<=halfLength&&dx*nx+dz*nz>=0)return false;
 const vx=(nx*c-nz*s)*range/2,vz=(nx*s+nz*c)*range/2;
 const mx=x+vx,mz=z+vz;
 return Math.abs(mx)<=halfWidth+Math.abs(vx)&&Math.abs(mz)<=halfLength+Math.abs(vz)
  &&Math.abs(mx*vz-mz*vx)<=halfWidth*Math.abs(vz)+halfLength*Math.abs(vx);
}
class ResidentBrain implements PedBrain {
 private resident:Resident;
 get residentId():string{return this.resident.id;}
 private readonly rng:Random;
 private readonly nav=new SidewalkNav();
 private current:V3;
 private home:V3;
 private work:V3;
 private lastGoal='';
 private phase:'standby'|'walking-to-work'|'working'|'going-home'='standby';
 get shiftPhase():string{return this.phase;}
 private lastTarget:V3;
 private replan=true;
 private readonly nearbyTraffic:IVehicle[]=[];
 private trafficHold=0;
 private yieldingToDan=false;
 get needsDanToMove():boolean{return this.yieldingToDan;}
 private noticeRemaining=0;
 private noticeReadyAt=0;
 private hornUntil=0;
 private hornReadyAt=0;
 private readonly hornPoint=new Vector3();
 hearHorn(source:V3,now:number):void {
  if(now<this.hornReadyAt)return;
  this.hornPoint.set(source.x,source.y,source.z);
  this.hornUntil=now+.55;this.hornReadyAt=now+5;
 }
 noticePlayer(now:number):void {
  if(now<this.noticeReadyAt)return;
  this.noticeRemaining=.85;
  this.noticeReadyAt=now+10;
 }
 constructor(resident:Resident,rng:Random,current:V3,home:V3,work:V3){
  this.resident=resident;this.rng=rng;this.current=current;this.home=home;this.work=work;this.lastTarget=current;
 }
 updateResident(resident:Resident,current:V3,home:V3,work:V3):void {
  const goal=currentGoal(resident,activeState?.minute??0);
  const changed=goal!==this.lastGoal;
  this.resident=resident;this.current=current;this.home=home;this.work=work;
  // Actual movement is assessed against the chosen target in update(). A TV-style
  // snapshot position changing doesn't send a stationary clerk out of their shop.
  if(changed)this.replan=true;
 }
 update(ped:IPed,ctx:PedContext,_dt:number):void {
  this.yieldingToDan=false;
  const minute=activeState?.minute||0;
  const noticing=this.noticeRemaining>0;
  this.noticeRemaining=Math.max(0,this.noticeRemaining-_dt);
  if(talkingTo===this.resident.id&&ctx.game.ui?.dialogue.active){
   ped.stop();ped.face(ctx.playerPosition);return;
  }
  const goal=currentGoal(this.resident,minute);
  let target:V3=goal==='work'?this.work:(goal==='return_home'||goal==='family_time'||goal==='rest')?this.home:this.current;
  if(goal==='socialize'){
   const friend=relatedResidentPed(this.resident,ped);
   if(friend)target=friend.position;
  }
  const dx=target.x-ped.position.x,dz=target.z-ped.position.z,distance=Math.hypot(dx,dz);
  const stopDistance=goal==='socialize'?2.15:1.1;
  this.phase=goal==='work'?(distance<=stopDistance?'working':'walking-to-work')
   :goal==='return_home'&&distance>stopDistance?'going-home':'standby';
  if(Math.hypot(target.x-this.lastTarget.x,target.z-this.lastTarget.z)>4){this.replan=true;this.lastTarget={x:target.x,y:target.y,z:target.z};}
  // A nearby Dan gets a brief turn of the shoulders before the resident
  // resumes the same path. A confirmed prompt already checks walls/height.
  if(noticing&&promptedResident===this.resident.id&&!ctx.game.player.isMounted
    &&ctx.playerDistance<3.1&&!ctx.game.ui?.isModal&&!ctx.game.ui?.dialogue.active
    &&this.trafficHold<=0&&distance>stopDistance){
   const sidewalk=ctx.game.world.roadGraph.nearestSidewalkPoint(ped.position);
   if(sidewalk&&Math.hypot(sidewalk.point.x-ped.position.x,sidewalk.point.z-ped.position.z)<1.1){
    ped.stop();ped.face(ctx.playerPosition);return;
   }
  }
  // A brief glance is safe on the curb; never divert or stop in the road.
  if(ctx.game.time.realElapsed<this.hornUntil&&!ctx.game.ui?.isModal&&!ctx.game.ui?.dialogue.active
    &&!ctx.game.state.interior&&this.trafficHold<=0){
   const sidewalk=ctx.game.world.roadGraph.nearestSidewalkPoint(ped.position);
   if(sidewalk&&Math.hypot(sidewalk.point.x-ped.position.x,sidewalk.point.z-ped.position.z)<1.1){
    ped.stop();ped.face(this.hornPoint);return;
   }
  }
  if(distance<=stopDistance){
   ped.stop();
   // The existing tall-wall / same-level interaction check owns acknowledgement.
   // Do not turn a clerk towards Dan through a wall or while he sits in a car.
   if((goal==='work'||goal==='socialize')&&promptedResident===this.resident.id&&ctx.playerDistance<3.1
    &&!ctx.game.player.isMounted&&!ctx.game.ui?.isModal&&!ctx.game.input.isBlocked)ped.face(ctx.playerPosition);
   else if(distance>.25&&goal==='socialize')ped.face(target);
   this.lastGoal=goal;this.nav.reset();this.replan=false;return;
  }
  if(goal!==this.lastGoal)this.replan=true;
  const graph=ctx.game.world.roadGraph;
  const speed=goal==='explore'?1.45:goal==='socialize'?1.15:goal==='gather_wood'||goal==='collect_tools'?1.05:1.25;
  // Last-metre approach: otherwise SidewalkNav walks past the storefront to an intersection.
  if(distance<8){
   const from=graph.nearestSidewalkPoint(ped.position),to=graph.nearestSidewalkPoint(target);
   if(distance<3.2||(from&&to&&from.sidewalk.id===to.sidewalk.id)){
    this.lastGoal=goal;this.nav.reset();this.replan=false;this.moveUntilClear(ped,ctx,target,speed,_dt);return;
   }
  }
  // SidewalkNav maximizes distance from a supplied point. Mirror the destination
  // on the first segment, but do not reuse the real target as an avoid point at corners.
  const directionScale=1200/Math.max(distance,1);
  const awayFrom={x:ped.position.x-dx*directionScale,y:ped.position.y,z:ped.position.z-dz*directionScale};
  if(this.replan||!this.nav.sidewalk){
   this.nav.reset();this.nav.start(graph,ped.position,this.rng,awayFrom);
   this.replan=false;this.lastGoal=goal;
  }
  if(this.nav.reached(ped.position))this.nav.advance(graph,this.rng,awayFrom);
  if(this.nav.sidewalk)this.moveUntilClear(ped,ctx,this.nav.target,speed,_dt);else ped.stop();
 }
 // Only visible named residents check local traffic; stationary workers and
 // dialogue keep the existing behaviour. No vehicle prediction changes the route.
 private moveUntilClear(ped:IPed,ctx:PedContext,target:V3,speed:number,dt:number):void {
  const pos=ped.position, dx=target.x-pos.x,dz=target.z-pos.z;
  const distance=Math.hypot(dx,dz);
  if(distance<.15){
   this.trafficHold=0;ped.moveToward(target,speed);return;
  }
  const nx=dx/distance,nz=dz/distance;
  if(ctx.playerDistance<1.45&&ctx.game.player.isAlive&&!ctx.game.player.isMounted&&ctx.game.state.interior===null){
   const p=ctx.playerPosition, rx=p.x-pos.x,rz=p.z-pos.z;
   const ahead=rx*nx+rz*nz, lateral=Math.abs(rx*nz-rz*nx);
   // Let the walker continue when Dan steps aside; no waypoint or shift changes.
   if(Math.abs(p.y-pos.y)<.65&&ahead>0&&ahead<Math.min(1.18,distance+.24)&&lateral<.48){
    this.yieldingToDan=true;
    ped.stop();ped.face(p);return;
   }
  }
  if(ctx.playerDistance>26||!ctx.game.vehicles){
   this.trafficHold=0;ped.moveToward(target,speed);return;
  }
  const horizon=Math.min(1.35,distance/speed);
  const cars=ctx.game.vehicles.query(pos,22,this.nearbyTraffic);
  let closest:IVehicle|undefined,time=horizon;
  for(const car of cars){
   if(!car.isAlive||Math.abs(car.position.y-pos.y)>1.5)continue;
   const vx=car.velocity.x,vz=car.velocity.z,vehicleSpeed=Math.hypot(vx,vz);
   if(vehicleSpeed<1.8){
    if(blocksNextSteps(car,pos,nx,nz,Math.min(1.55,distance))){closest=car;break;}
    continue;
   }
   const alignment=(nx*vx+nz*vz)/vehicleSpeed;
   // A faster vehicle can also approach from behind along the same path.
   // Time to closest approach rejects cars pulling away or unable to catch up.
   const rx=car.position.x-pos.x,rz=car.position.z-pos.z;
   if(rx*vx+rz*vz>=0)continue;
   const relX=vx-nx*speed,relZ=vz-nz*speed;
   const t=-(rx*relX+rz*relZ)/Math.max(.01,relX*relX+relZ*relZ);
   if(t<=0||t>time)continue;
   const width=(car as IVehicle&{width?:number}).width;
   const halfWidth=typeof width==='number'&&Number.isFinite(width)&&width>0?width/2:.95;
   const clearance=Math.abs(alignment)>.83?Math.min(2.2,halfWidth+.48):Math.min(2.2,1.05+car.length*.12);
   if((rx+relX*t)**2+(rz+relZ*t)**2<clearance**2){closest=car;time=t;}
  }
  // Avoid visible start/stop flicker between adjacent physics updates.
  if(closest){this.trafficHold=.25;ped.stop();ped.face(closest.position);return;}
  this.trafficHold=Math.max(0,this.trafficHold-dt);
  if(this.trafficHold>0){ped.stop();return;}
  // Brisk walking is cosmetic pacing for commuters on an empty sidewalk.
  // Use the normal pace whenever a car is in the local traffic query, so
  // crossing predictions and vehicle clearance keep their existing values.
  if(!cars.length&&PORT_POSTS.has(this.resident.id)&&
    (this.phase==='walking-to-work'||this.phase==='going-home')){
   const weather=ctx.game.systems.get<GameSystem & { exposedToDrizzle(point:V3):boolean }>('tikk-port-atmosphere');
   if(weather?.exposedToDrizzle(pos)){
    const sidewalk=ctx.game.world.roadGraph.nearestSidewalkPoint(pos);
    if(sidewalk&&Math.hypot(sidewalk.point.x-pos.x,sidewalk.point.z-pos.z)<.9&&
      Math.abs(sidewalk.point.y-pos.y)<.55)speed*=1.16;
   }
  }
  ped.moveToward(target,speed);
 }

}
export function getTikkResidentId(ped:{brain?:unknown}):string|null {
 return ped.brain instanceof ResidentBrain?ped.brain.residentId:null;
}
function syncResidents(game:Game,state:WorldState):void {
 if(!game.systems.has('world')||!game.systems.has('player')||!game.systems.has('peds'))return;
 const peds=game.peds;if(!peds)return;
 ensureMapping(game,state);
 const graph=game.world.roadGraph;
 const liveIds=new Set(state.npcs.map(resident=>resident.id));
 for(const [id,record] of residentPeds){
  if(liveIds.has(id))continue;
  if(record.ped.brain===record.brain&&peds.all.includes(record.ped))peds.despawn(record.ped);
  residentPeds.delete(id);
 }
 for(const resident of state.npcs){
  const rng=Random.fromString('DAN-resident:'+resident.id);
  const portWork=portWorkPoint(game,resident.id);
  const onShift=Boolean(portWork&&currentGoal(resident,state.minute)==='work');
  const current=onShift&&portWork?portWork:mapPoint(game,resident.x,resident.z,rng,true);
  const home=mapPoint(game,resident.homeX,resident.homeZ,rng,false);
  const work=portWork??mapPoint(game,resident.workX,resident.workZ,rng,false);
  let record=residentPeds.get(resident.id);
  if(record&&(!peds.all.includes(record.ped)||record.ped.brain!==record.brain)){
   residentPeds.delete(resident.id);record=undefined;
  }
  if(record&&!record.ped.isAlive){
   peds.despawn(record.ped);residentPeds.delete(resident.id);record=undefined;
  }
  if(!record){
   const spawnHit=graph.nearestSidewalkPoint(current);
   const heading=spawnHit?Math.atan2(spawnHit.direction.x,spawnHit.direction.z):rng.range(0,Math.PI*2);
   const brain=new ResidentBrain(resident,rng,current,home,work);
   const ped=peds.spawn(residentType(resident.job),current,{brain,heading});
   ped.state='scripted';
   if(ped.object3d)ped.object3d.userData.tikkResidentId=resident.id;
   record={ped,brain,resident};residentPeds.set(resident.id,record);
  }else{
   record.resident=resident;record.brain.updateResident(resident,current,home,work);
   if(record.ped.object3d)record.ped.object3d.userData.tikkResidentId=resident.id;
   record.ped.state='scripted';
  }
 }
}
function spoken(value:unknown):string|null{
 return typeof value==='string'
  ? value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,220)||null
  :null;
}
export function residentLine(resident:Resident,state:Pick<WorldState,'day'|'minute'>):string{
 const line=resident.llmDialogue;
 if(typeof line?.decidedAtMinute==='number'&&Number.isFinite(line.decidedAtMinute)&&line.decidedAtMinute<=state.minute
  &&typeof line.expiresAtMinute==='number'&&Number.isFinite(line.expiresAtMinute)&&line.expiresAtMinute>=state.minute){
  const speech=spoken(line.text);if(speech&&!/mi mente local|\b(?:IA|inteligencia artificial|modelo de lenguaje|prompt|candidato|decisi[oó]n|razonamiento)\b/i.test(speech))return speech;
 }
 const memory=Array.isArray(resident.memory)?resident.memory.slice(-24).reverse().find(item=>
  item?.kind==='social'&&item.day===state.day&&typeof item.minute==='number'
  &&item.minute<=state.minute&&state.minute-item.minute<=120&&spoken(item.text)):undefined;
 if(memory){const text=spoken(memory.text);if(text)return text;}
 const post=PORT_POSTS.get(resident.id);
 if(post&&currentGoal(resident,state.minute)==='work')return 'Estoy de turno en '+post.venue+'.';
 const activity=spoken(resident.activity);
 return activity?'Por ahora ando '+activity.toLocaleLowerCase('es-CL')+'.':'Estoy siguiendo con mi día.';
}
type Visit = {day:number;atWork:boolean};
const visits=new Map<string,Visit>();
const VISIT_SLOT='tikk-resident-visits';
export function lastVisitLine(last:Visit|undefined,day:number,venue:string|undefined):string{
 if(!last||last.day>day)return 'Qué bueno verte de nuevo, Dan.';
 const place=last.atWork&&venue?' en '+venue:'';
 if(last.day===day)return 'Ya nos vimos hoy'+place+', Dan.';
 if(last.day===day-1)return 'Me acuerdo de que conversamos ayer'+place+', Dan.';
 return 'Hace días que no te veía, Dan.';
}
export function statusForPort(phase:string,goal:string):string{
 if(phase==='walking-to-work')return 'Camino al trabajo';
 if(phase==='working')return 'De turno';
 if(phase==='going-home')return 'De vuelta a casa';
 if(goal==='socialize')return 'Buscando compañía';
 if(goal==='rest'||goal==='family_time')return 'Fuera de turno';
 return 'Por el barrio';
}
type NamePlate={element:HTMLDivElement;title:HTMLElement;status:HTMLElement;nextCheck:number;blocked:boolean};
class PortNames{
 private readonly records=new Map<string,NamePlate>();
 private readonly point=new Vector3();
 private readonly ray=new Vector3();
 private readonly forward=new Vector3();
 private layer:HTMLDivElement|null=null;
 constructor(private game:Game){}
 private show(id:string):NamePlate{
  const existing=this.records.get(id);if(existing)return existing;
  if(!this.layer){
   const layer=document.createElement('div');layer.id='tikk-port-names';layer.setAttribute('aria-hidden','true');
   layer.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2;overflow:hidden;';
   document.body.append(layer);this.layer=layer;
  }
  const element=document.createElement('div');
  element.style.cssText='position:absolute;top:0;left:0;will-change:transform;white-space:nowrap;text-align:center;padding:3px 8px 4px;background:#14262bea;border:1px solid #e8cd9a80;border-radius:4px;color:#fff3d8;font:700 11px/1.2 system-ui,sans-serif;text-shadow:0 1px 2px #000;';
  const title=document.createElement('strong'),status=document.createElement('small');
  status.style.cssText='display:block;margin-top:2px;color:#c5ded4;font-size:9px;font-weight:650;';
  element.append(title,status);
  this.layer.append(element);
  const plate={element,title,status,nextCheck:0,blocked:false};
  this.records.set(id,plate);return plate;
 }
 private hide(id:string):void{
  const plate=this.records.get(id);
  if(plate){plate.element.hidden=true;plate.nextCheck=0;}
 }
 update():void{
  const g=this.game,ui=g.ui;
  if(!g.systems.has('player')||!g.systems.has('camera')||!ui||ui.isModal||ui.dialogue.active||
    g.state.interior!==null||g.player.isMounted||!g.player.isAlive||g.input.isBlocked||g.missions?.active){
   for(const id of this.records.keys())this.hide(id);
   return;
  }
  const cam=g.viewCamera,w=window.innerWidth,h=window.innerHeight,now=g.time.realElapsed;
  cam.updateMatrixWorld();
  cam.getWorldDirection(this.forward);
  for(const id of PORT_POSTS.keys()){
   const record=residentPeds.get(id);
   if(!record?.ped.isAlive||record.ped.brain!==record.brain||record.ped.position.distanceToSquared(g.player.position)>17*17){
    this.hide(id);continue;
   }
   this.point.copy(record.ped.position);this.point.y+=1.96;
   this.ray.copy(this.point).sub(cam.position);
   if(this.ray.dot(this.forward)<=0){this.hide(id);continue;}
   const length=this.ray.length();this.point.project(cam);
   if(this.point.z<-1||this.point.z>1||Math.abs(this.point.x)>.88||Math.abs(this.point.y)>.88){
    this.hide(id);continue;
   }
   const plate=this.show(id);
   if(now>=plate.nextCheck){
    // Three possible plates only; retain short occlusion results instead of casting every frame.
    plate.nextCheck=now+.16;
    plate.blocked=Boolean(g.physics.raycast(cam.position,this.ray.divideScalar(length),Math.max(0,length-.1),{
     groups:Groups.STATIC|Groups.VEHICLE,
    }));
   }
   if(plate.blocked){plate.element.hidden=true;continue;}
   const tag=metResidents.has(id)?'Vecino conocido':'Vecino del puerto';
   const title=record.resident.name;
   const status=record.brain.needsDanToMove?'Necesita pasar · Hazte a un lado'
    :statusForPort(record.brain.shiftPhase,currentGoal(record.resident,activeState?.minute??0))+' · '+tag;
   if(plate.title.textContent!==title)plate.title.textContent=title;
   if(plate.status.textContent!==status)plate.status.textContent=status;
   plate.element.style.transform=`translate3d(${((this.point.x*.5+.5)*w).toFixed(1)}px,${((.5-this.point.y*.5)*h).toFixed(1)}px,0) translate(-50%,-100%)`;
   plate.element.hidden=false;
  }
 }
 dispose():void{this.layer?.remove();this.layer=null;this.records.clear();}
}
const TALK_WALLS = { groups:Groups.STATIC };
class TalkAccess {
 private readonly origin=new Vector3();
 private readonly direction=new Vector3();
 private readonly hit:RaycastHit={entity:null,point:new Vector3(),normal:new Vector3(),toi:0,collider:null as unknown as RaycastHit['collider']};
 allows(game:Game,from:V3,to:V3):boolean {
  // Talk across a curb, but not through a wall or to a different level.
  if(Math.abs(from.y-to.y)>1.25)return false;
  this.origin.set(from.x,from.y+1.15,from.z);
  this.direction.set(to.x-from.x,to.y-from.y,to.z-from.z);
  const length=this.direction.length();
  return length<.02 || !game.physics.raycastInto(this.hit,this.origin,this.direction.multiplyScalar(1/length),length-.01,TALK_WALLS);
 }
}
function updateInteraction(game:Game,access:TalkAccess):void {
 if(!game.systems.has('player')||!game.systems.has('peds')||!game.systems.has('ui'))return;
 const ui=game.ui;if(!ui)return;
 if(ui.dialogue.active && talkingTo){
  const record=residentPeds.get(talkingTo);
  // A manually advanced conversation cannot outlive a departed resident or Dan.
  if(!record?.ped.isAlive || record.ped.brain!==record.brain || !game.player.isAlive
   || game.player.isMounted || game.state.interior!==null
   || record.ped.position.distanceToSquared(game.player.position)>4.5*4.5
   || !access.allows(game,game.player.position,record.ped.position))ui.dialogue.hide();
 }
 if(!ui.dialogue.active)talkingTo=null;
 if(ui.isModal||ui.dialogue.active||game.state.interior!==null||game.player.isMounted
   ||!game.player.isAlive||game.input.isBlocked||game.missions?.active){
  ui.clearPrompt(TALK_KEY);promptedResident=null;return;
 }
 const player=game.player.position;
 let nearest:ResidentPedRecord|null=null,best=3.1*3.1;
 for(const record of residentPeds.values()){
  if(!record.ped.isAlive||record.ped.brain!==record.brain)continue;
  const d=record.ped.position.distanceToSquared(player);
  if(d<best&&access.allows(game,player,record.ped.position)){best=d;nearest=record;}
 }
 if(!nearest){
  if(promptedResident){ui.clearPrompt(TALK_KEY);promptedResident=null;}
  return;
 }
 // Keep the reachable name stable while neighbors jostle across a near tie.
 // A real obstruction, disappearance or large change still switches immediately.
 const current=promptedResident ? residentPeds.get(promptedResident) : undefined;
 if(current&&current!==nearest&&current.ped.isAlive&&current.ped.brain===current.brain){
  const pos=current.ped.position, distance=pos.distanceTo(player);
  if(distance<3.1&&distance<=Math.sqrt(best)+.35&&access.allows(game,player,pos))nearest=current;
 }
 if(promptedResident!==nearest.resident.id){
  promptedResident=nearest.resident.id;
  ui.prompt(TALK_KEY,'Hablar con '+nearest.resident.name);
  if(PORT_POSTS.has(nearest.resident.id))nearest.brain.noticePlayer(game.time.realElapsed);
 }
 if(!game.input.wasPressed(TALK_KEY))return;
 game.input.consume(TALK_KEY);
 ui.clearPrompt(TALK_KEY);
 promptedResident=null;
 const resident=nearest.resident,first=!metResidents.has(resident.id);
 const post=PORT_POSTS.get(resident.id);
 const lines:DialogueLine[]=[];
 const day=game.time.day,previous=visits.get(resident.id);
 if(!first)lines.push({speaker:resident.name,text:lastVisitLine(previous,day,post?.venue)});
 const phase=nearest.brain.shiftPhase;
 const shiftHint=post&&phase==='walking-to-work'?'Voy camino a '+post.venue+'.'
  :post&&phase==='going-home'?'Voy de vuelta a casa; ya salí del turno.':null;
 if(shiftHint)lines.push({speaker:resident.name,text:shiftHint});
 else lines.push({speaker:resident.name,text:residentLine(resident,activeState??{day:1,minute:0})});
 if(post){
  const tour=game.systems.get<GameSystem & { readonly tourRemaining: number|null; readonly nextTourVenue: string|null }>('tikk-port');
  const remaining=tour?.tourRemaining, next=tour?.nextTourVenue;
  const tip=remaining===0
   ? 'Ya pasaste por los tres locales. Gracias por recorrer el barrio, Dan.'
   : remaining===1
    ? (next ? 'Te queda un local por conocer: '+next+'. Puedes marcarlo en Lugares del puerto.' : 'Te queda un local por conocer.')
    : remaining===2
     ? (next ? 'Te quedan dos locales por conocer. El más cercano es '+next+'. Puedes marcarlo en Lugares del puerto.' : 'Te quedan dos locales por conocer.')
     : first ? post.tip : null;
  if(tip)lines.push({speaker:resident.name,text:tip});
 }
 talkingTo=resident.id;
 void ui.dialogue.show(lines.map(line=>({...line,seconds:Infinity})));
 window.dispatchEvent(new CustomEvent('tikk-resident-talk',{detail:{id:resident.id}}));
 if(first)metResidents.add(resident.id);
 const atWork=phase==='working';
 // Keep the most specific encounter of the day, even if the first was in the street.
 const improvedVenue=post&&atWork&&previous?.atWork===false;
 if(first || (post&&previous?.day!==day) || improvedVenue){
  if(post)visits.set(resident.id,{day,atWork});
  game.save.save();
  if(first&&post){
   const visited=[...PORT_POSTS.keys()].filter(id=>metResidents.has(id)).length;
   ui.notify(visited===PORT_POSTS.size?'Ya conoces a los tres vecinos del puerto.'
    :`Vecinos del puerto: ${visited}/${PORT_POSTS.size}`);
  }
 }
}
export const residentInteractionModule = {
 id:'tikk-residents',priority:PRIORITY.ui+3,
 create:(game)=>{
  const names=new PortNames(game);
  const access=new TalkAccess();
  let offHorn:(()=>void)|undefined;
  return {
  init(){
   metResidents.clear();visits.clear();
   offHorn=game.events.on('vehicle:horn',({vehicle})=>{
    if(vehicle!==game.vehicles?.playerVehicle||game.state.interior!==null||game.ui?.isModal||game.ui?.dialogue.active)return;
    const p=vehicle.position,now=game.time.realElapsed;
    for(const id of PORT_POSTS.keys()){
     const record=residentPeds.get(id);
     if(!record?.ped.isAlive||record.ped.brain!==record.brain)continue;
     const q=record.ped.position;
     if((q.x-p.x)**2+(q.z-p.z)**2<=144&&access.allows(game,p,q))record.brain.hearHorn(p,now);
    }
   });
   game.save.register(VISIT_SLOT,{
    serialize:()=>[...visits.entries()],
    deserialize(data:unknown){
     visits.clear();
     if(!Array.isArray(data))return;
     for(const item of data){
      if(!Array.isArray(item)||item.length!==2)continue;
      const [id,visit]=item;
      if(typeof id==='string'&&PORT_POSTS.has(id)&&visit&&Number.isSafeInteger(visit.day)&&visit.day>=1)
       visits.set(id,{day:visit.day,atWork:visit.atWork===true});
     }
    },
   });
  },
  update(){updateInteraction(game,access);names.update();},
  serialize(){return [...metResidents];},
  deserialize(data:unknown){
   metResidents.clear();
   if(Array.isArray(data))for(const id of data){
    if(typeof id==='string'&&/^resident-\d{1,4}$/.test(id))metResidents.add(id);
   }
  },
  dispose(){
   offHorn?.();
   game.ui?.clearPrompt(TALK_KEY);
   promptedResident=null;talkingTo=null;
   game.save.unregister(VISIT_SLOT);
   names.dispose();
   metResidents.clear();visits.clear();
  }
 };
 },
} satisfies SystemModule;
function render(state:WorldState,source:string):void {
 const el=panel(); const meta=el.querySelector('[data-meta]'); const event=el.querySelector('[data-event]');
 const active=state.npcs.filter(n=>/trabaj|constru|recolect|cultiv/i.test(n.activity||'')).length;
 const llmFresh=typeof state.stats?.llmLastRunAt==='number'&&Date.now()-state.stats.llmLastRunAt<30*60*1000,llmCount=llmFresh?(state.stats?.llmDecisionsLastRun||0):0;
 if(meta)meta.textContent=source+' · DÍA '+state.day+' · '+clock(state.minute)+' · '+state.npcs.length+' HABITANTES · '+active+' ACTIVOS · LLM '+llmCount+'/'+state.npcs.length;
 if(event)event.textContent=state.events?.[state.events.length-1]?.text||'La comunidad continúa con su vida.';
 activeState=state;
 (window as unknown as {__TIKK_WORLD_STATE__?:WorldState}).__TIKK_WORLD_STATE__=state;
 window.dispatchEvent(new CustomEvent('tikk-world-state',{detail:state}));
 if(activeGame)syncResidents(activeGame,state);
}
async function fetchState(url:string,source:string):Promise<boolean>{
 const controller=new AbortController();
 const local=source==='COPIA LOCAL';
 const timer=window.setTimeout(()=>controller.abort(),local?22000:4500);
 try{
  // Same-origin archive is versioned with the build; remote state must not use stale cache.
  const endpoint=local?url:url+(url.includes('?')?'&':'?')+'t='+Date.now();
  const response=await fetch(endpoint,{cache:local?'default':'no-store',signal:controller.signal});
  if(!response.ok)return false;
  const state=await response.json() as WorldState;
  if(!Array.isArray(state.npcs)||!Number.isFinite(state.day)||!Number.isFinite(state.minute))return false;
  state.npcs=state.npcs.filter(npc=>npc&&typeof npc.id==='string'&&typeof npc.name==='string');
  if(!state.npcs.length)return false;
  // A cached Worker response must never rewind residents after a newer snapshot.
  if(activeState && (state.day<activeState.day || (state.day===activeState.day&&state.minute<activeState.minute)))return false;
  render(state,source);
  return true;
 }catch(error){console.warn('[DAN world] snapshot unavailable:',error);return false;}
 finally{window.clearTimeout(timer);}
}
export async function installTikkWorldState(game:Game):Promise<void>{
 activeGame=game;panel();
 // Populate the city even where GitHub/raw or the Worker cannot be reached.
 await fetchState(LOCAL_SNAPSHOT,'COPIA LOCAL');
 if(game.params.get('world')==='offline')return;
 let refreshing=false;
 const refresh=async()=>{
  if(refreshing||document.hidden)return;
  refreshing=true;
  try{if(!await fetchState(SNAPSHOT_URL,'GITHUB'))await fetchState(WORKER_URL+'/api/world','WORKER');}
  finally{refreshing=false;}
 };
 void refresh();
 window.setInterval(()=>{void refresh();},30000);
 console.info('[DAN world] bundled resident state and autonomous dialogue bridge ready');
}
