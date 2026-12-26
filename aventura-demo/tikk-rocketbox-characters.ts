import type {Game} from './core/Game';
import type {IPed} from './core/entities';
import {Avatar,atlasCrowdBodies} from './rocketbox/entities/avatar.js';
type Resident={id:string;name:string;llmDecision?:{action?:string}};
type PedLike=IPed&{tikkSkinned?:boolean;tikkHighRes?:boolean;tikkRocketboxSkinned?:boolean};
type ActorRecord={ped:PedLike;avatar:Avatar;type:string;sex:'m'|'f';residentId?:string;lastGestureAt:number};
type WorldState={npcs:Resident[]};
const TYPES=["female-adult-01","wood-male-01","business-female-01","construction-male-01","female-adult-02","construction-male-02","medical-female-01","security-male-01","female-adult-03","male-adult-01","business-female-02","business-male-01","medical-female-02","delivery-male-01","chef-female-01","police-male-01","female-adult-04","construction-male-03","female-adult-05","male-adult-02","female-adult-06","male-adult-03","female-adult-07","male-adult-04"];
const RESIDENT_MODELS:Record<string,string>={amalia:'female-adult-01',benjamin:'wood-male-01',camila:'business-female-01',diego:'construction-male-01',elena:'female-adult-02',felipe:'construction-male-02',gabriela:'medical-female-01',hugo:'security-male-01',isidora:'female-adult-03',joaquin:'male-adult-01',karen:'business-female-02',lucas:'business-male-01',martina:'medical-female-02',nicolas:'delivery-male-01',olivia:'chef-female-01',pedro:'police-male-01',renata:'female-adult-04',samuel:'construction-male-03',trinidad:'female-adult-05',vicente:'male-adult-02',antonia:'female-adult-06',bruno:'male-adult-03',catalina:'female-adult-07',tomas:'male-adult-04'};
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function hash(value:string|number):number{const s=String(value);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}
function residentOf(ped:PedLike):Resident|undefined{const id=ped.object3d?.userData?.tikkResidentId;const state=(window as unknown as {__TIKK_WORLD_STATE__?:WorldState}).__TIKK_WORLD_STATE__;return typeof id==='string'?state?.npcs?.find(n=>n.id===id):undefined;}
function modelFor(ped:PedLike):string{const resident=residentOf(ped);return(resident?.name&&RESIDENT_MODELS[normalize(resident.name)])||TYPES[hash(resident?.id||ped.id)%TYPES.length];}
function sexOf(type:string):'m'|'f'{return type.includes('female')?'f':'m';}
function idleFor(sex:'m'|'f',id:number):string{return sex==='f'?(hash(id)%3===0?'f-idle-look-around-01':'f-idle-neutral-01'):(hash(id)%3===0?'m-idle-look-around-01':'m-idle-neutral-01');}
function talkFor(sex:'m'|'f'):string{return sex==='f'?'f-gestic-talk-neutral-01':'m-gestic-talk-neutral-01';}
function listenFor(sex:'m'|'f'):string{return sex==='f'?'f-gestic-listen-neutral-01':'m-gestic-listen-neutral-01';}
function speedMps(ped:PedLike):number{return Math.min(6.8,ped.velocity.length());}
export function installTikkRocketboxCharacters(game:Game):void{
 const win=window as unknown as {__TIKK_ROCKETBOX_READY__?:boolean|'loading'};win.__TIKK_ROCKETBOX_READY__='loading';
 const actors=new Map<number,ActorRecord>(),pending=new Set<number>(),queue:PedLike[]=[];let prepared=false,activeCreations=0,last=performance.now();
 function removeActor(id:number):void{const r=actors.get(id);if(!r)return;game.actorsRoot.remove(r.avatar.root);r.avatar.dispose();actors.delete(id);r.ped.tikkRocketboxSkinned=false;if(!r.ped.tikkHighRes)r.ped.tikkSkinned=false;}
 async function createActor(ped:PedLike):Promise<void>{
  const type=modelFor(ped),sex=sexOf(type),resident=residentOf(ped),avatar=await Avatar.create(type,{crowd:true,castShadow:false});
  await avatar.setIdle(idleFor(sex,ped.id));
  const peer=game.peds;if(!ped.isAlive||ped.vehicle||ped.state==='knockedDown'||ped.tikkHighRes||!peer||!peer.all.includes(ped)){avatar.dispose();return;}
  game.actorsRoot.add(avatar.root);ped.tikkRocketboxSkinned=true;ped.tikkSkinned=true;
  actors.set(ped.id,{ped,avatar,type,sex,residentId:resident?.id,lastGestureAt:0});
 }
 function pump():void{while(activeCreations<3&&queue.length){const ped=queue.shift()!;activeCreations++;void createActor(ped).catch(error=>console.warn('[DAN Rocketbox] avatar failed',ped.id,error)).finally(()=>{activeCreations--;pending.delete(ped.id);pump();});}}
 function schedule(ped:PedLike):void{if(ped.tikkHighRes||actors.has(ped.id)||pending.has(ped.id))return;pending.add(ped.id);queue.push(ped);pump();}
 function nearResident(ped:PedLike,peds:readonly IPed[]):boolean{for(const other of peds as readonly PedLike[]){if(other===ped||!other.isAlive||!other.object3d?.userData?.tikkResidentId)continue;if(other.position.distanceToSquared(ped.position)<3.4*3.4)return true;}return false;}
 async function prepare():Promise<void>{
  const highRes=window as unknown as {__TIKK_REALISTIC_CHARACTERS_READY__?:boolean|'loading'};
  console.info('[DAN Rocketbox] waiting for nearby high-detail residents before crowd preload');
  const deadline=performance.now()+180000;
  while(highRes.__TIKK_REALISTIC_CHARACTERS_READY__!==true&&performance.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(highRes.__TIKK_REALISTIC_CHARACTERS_READY__!==true)throw new Error('MakeHuman high-detail characters were not ready');
  console.info('[DAN Rocketbox] high-detail characters ready; preloading shared crowd rig');
  const types=[...TYPES];let cursor=0;
  await Promise.all(Array.from({length:4},async()=>{while(cursor<types.length){const type=types[cursor++];await Avatar.preload(type);}}));
  await atlasCrowdBodies(types);prepared=true;
  console.info('[DAN Rocketbox] '+types.length+' rigged bodies, shared PBR atlas and animation retargeting ready');
 }
 void prepare().catch(error=>{win.__TIKK_ROCKETBOX_READY__=false;console.error('[DAN Rocketbox] crowd assets failed',error);});
 window.addEventListener('tikk-resident-talk',(event:Event)=>{const id=(event as CustomEvent<{id:string}>).detail?.id;const r=[...actors.values()].find(a=>a.residentId===id);if(r){void r.avatar.emote(talkFor(r.sex),4);r.lastGestureAt=performance.now();}});
 function update(now:number):void{
  const dt=Math.min(.05,Math.max(.001,(now-last)/1000));last=now;const peer=game.peds;
  if(prepared&&peer){
   const peds=peer.all as readonly PedLike[],seen=new Set<number>();
   for(const ped of peds){if(!ped.isAlive||ped.vehicle||ped.state==='knockedDown'){removeActor(ped.id);continue;}if(ped.tikkHighRes){removeActor(ped.id);continue;}seen.add(ped.id);schedule(ped);}
   for(const [id,r] of actors){if(!seen.has(id)){removeActor(id);continue;}const ped=r.ped,distance=game.player.position.distanceTo(ped.position);
    r.avatar.root.position.copy(ped.position);r.avatar.root.rotation.y=ped.heading;r.avatar.root.visible=distance<100;r.avatar.setFar(distance>24);
    r.avatar.tickGesture(dt);r.avatar.updateLoco(speedMps(ped),dt);
    const resident=residentOf(ped);if(resident?.llmDecision?.action==='socialize'&&now-r.lastGestureAt>10000&&nearResident(ped,peds)){void r.avatar.emote(hash(id)%2?talkFor(r.sex):listenFor(r.sex),3.5);r.lastGestureAt=now;}
   }
   if(actors.size>=8)win.__TIKK_ROCKETBOX_READY__=true;
  }
  requestAnimationFrame(update);
 }
 requestAnimationFrame(update);
}
