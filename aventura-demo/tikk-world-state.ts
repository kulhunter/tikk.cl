import type { Game } from './core/Game';
import type { IPed, PedBrain, PedContext, V3 } from './core/entities';
import { Random } from './core/Random';
import { SidewalkNav } from './systems/peds/brains/SidewalkNav';

const SNAPSHOT_URL = 'https://raw.githubusercontent.com/kulhunter/tikk.cl/main/world-server/state/world.json';
const WORKER_URL = 'https://tikk-world.dan-tagle.workers.dev';
type Resident = {
 id:string;name:string;job?:string;personality?:string;activity?:string;goal?:string;
 x?:number;z?:number;homeX?:number;homeZ?:number;workX?:number;workZ?:number;
 llmDecision?:{action?:string;reason?:string;expiresAtMinute?:number};
 llmDialogue?:{text?:string;expiresAtMinute?:number};
 lastDecision?:{reason?:string};
};
type WorldState = { day:number;minute:number;npcs:Resident[];events?:Array<{text?:string}>;stats?:{llmDecisionsLastRun?:number;llmLastRunAt?:number} };
type WorldMapping = {anchorX:number;anchorY:number;anchorZ:number;centerX:number;centerZ:number;scale:number};
type ResidentPedRecord = {ped:IPed;brain:ResidentBrain;resident:Resident};
let activeGame:Game|null=null;
let activeState:WorldState|null=null;
let mapping:WorldMapping|null=null;
let talkHeld=false;
let promptedResident:string|null=null;
const residentPeds=new Map<string,ResidentPedRecord>();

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
 mapping={anchorX:game.player.position.x,anchorY:game.player.position.y,anchorZ:game.player.position.z,centerX,centerZ,scale:.92};
}
function nearestResidentPed(id:string,ped:IPed):IPed|null {
 let best:IPed|null=null,bestD=20*20;
 for(const [otherId,record] of residentPeds){
  if(otherId===id||!record.ped.isAlive)continue;
  const d=ped.position.distanceToSquared(record.ped.position);
  if(d<bestD){bestD=d;best=record.ped;}
 }
 return best;
}
class ResidentBrain implements PedBrain {
 private resident:Resident;
 private readonly rng:Random;
 private readonly nav=new SidewalkNav();
 private current:V3;
 private home:V3;
 private work:V3;
 private lastGoal='';
 private lastTarget:V3;
 private replan=true;
 constructor(resident:Resident,rng:Random,current:V3,home:V3,work:V3){
  this.resident=resident;this.rng=rng;this.current=current;this.home=home;this.work=work;this.lastTarget=current;
 }
 updateResident(resident:Resident,current:V3,home:V3,work:V3):void {
  const goal=resident.llmDecision?.action||resident.goal||'wander';
  const moved=Math.hypot(current.x-this.current.x,current.z-this.current.z)>3.2;
  const changed=goal!==this.lastGoal;
  this.resident=resident;this.current=current;this.home=home;this.work=work;
  if(moved||changed){this.replan=true;this.lastTarget={x:current.x,y:current.y,z:current.z};}
 }
 update(ped:IPed,ctx:PedContext,_dt:number):void {
  const minute=activeState?.minute||0;
  const llm=this.resident.llmDecision;
  const goal=llm?.expiresAtMinute!==undefined&&llm.expiresAtMinute>=minute?llm.action||this.resident.goal||'wander':this.resident.goal||'wander';
  let target:V3=goal==='work'?this.work:(goal==='return_home'||goal==='family_time'||goal==='rest')?this.home:this.current;
  if(goal==='socialize'){
   const friend=nearestResidentPed(this.resident.id,ped);
   if(friend)target=friend.position;
  }
  const dx=target.x-ped.position.x,dz=target.z-ped.position.z,distance=Math.hypot(dx,dz);
  if(Math.hypot(target.x-this.lastTarget.x,target.z-this.lastTarget.z)>4){this.replan=true;this.lastTarget={x:target.x,y:target.y,z:target.z};}
  if(distance<2.3){
   ped.stop();ped.face(target);this.lastGoal=goal;this.nav.reset();this.replan=false;return;
  }
  if(goal!==this.lastGoal)this.replan=true;
  if(this.replan||!this.nav.sidewalk){
   const awayFrom={x:ped.position.x-dx,y:ped.position.y,z:ped.position.z-dz};
   this.nav.reset();
   this.nav.start(ctx.game.world.roadGraph,ped.position,this.rng,awayFrom);
   this.replan=false;this.lastGoal=goal;
  }
  const awayFrom={x:ped.position.x+dx,y:ped.position.y,z:ped.position.z+dz};
  if(this.nav.reached(ped.position))this.nav.advance(ctx.game.world.roadGraph,this.rng,awayFrom);
  const speed=goal==='explore'?1.45:goal==='socialize'?1.15:goal==='gather_wood'||goal==='collect_tools'?1.05:1.25;
  if(this.nav.sidewalk)ped.moveToward(this.nav.target,speed);else ped.moveToward(target,speed);
 }
}
function syncResidents(game:Game,state:WorldState):void {
 if(!game.systems.has('world')||!game.systems.has('player')||!game.systems.has('peds'))return;
 const peds=game.peds;if(!peds)return;
 ensureMapping(game,state);
 const graph=game.world.roadGraph;
 for(const resident of state.npcs){
  const rng=Random.fromString('DAN-resident:'+resident.id);
  const current=mapPoint(game,resident.x,resident.z,rng,true);
  const home=mapPoint(game,resident.homeX,resident.homeZ,rng,false);
  const work=mapPoint(game,resident.workX,resident.workZ,rng,false);
  let record=residentPeds.get(resident.id);
  if(record&&!peds.all.includes(record.ped))record=undefined;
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
function residentFallbackSpeech(resident:Resident):string {
 const action=resident.llmDecision?.action||resident.goal||'';
 const job=resident.job||'mi oficio';
 if(action==='work')return 'Estoy trabajando en '+job+'. ¿Cómo va tu día?';
 if(action==='socialize')return 'Me vendría bien conversar un rato. ¿Cómo estás?';
 if(action==='explore')return 'Estoy recorriendo el barrio. ¿Conoces algún lugar interesante?';
 if(action==='rest')return 'Estoy descansando un poco para recuperar fuerzas.';
 if(action==='maintain')return 'Estoy poniendo en orden mis cosas. ¿Cómo va todo?';
 if(action==='gather_wood')return 'Estoy reuniendo materiales para mi trabajo.';
 if(action==='collect_tools')return 'Estoy buscando herramientas para terminar una tarea.';
 return 'Sigo con mis tareas de hoy. ¿Cómo estás?';
}
function updateInteraction(game:Game):void {
 if(!game.systems.has('player')||!game.systems.has('peds')||!game.systems.has('ui'))return;
 const ui=game.ui;if(!ui)return;
 if(!game.input.isDown('KeyY'))talkHeld=false;
 if(ui.isModal||ui.dialogue.active){ui.clearPrompt('KeyY');promptedResident=null;return;}
 const player=game.player.position;
 let nearest:ResidentPedRecord|null=null,best=3.1*3.1;
 for(const record of residentPeds.values()){
  if(!record.ped.isAlive)continue;
  const d=record.ped.position.distanceToSquared(player);
  if(d<best){best=d;nearest=record;}
 }
 if(!nearest){
  if(promptedResident){ui.clearPrompt('dan-resident');promptedResident=null;}
  return;
 }
 if(promptedResident!==nearest.resident.id){
  promptedResident=nearest.resident.id;
  ui.prompt('KeyY','Y · HABLAR CON '+nearest.resident.name.toUpperCase());
 }
 if(game.input.isDown('KeyE')&&!talkHeld){
  talkHeld=true;
  const resident=nearest.resident,minute=activeState?.minute||0;
  const fresh=resident.llmDialogue?.expiresAtMinute!==undefined&&resident.llmDialogue.expiresAtMinute>=minute;
  const rawLine=resident.llmDialogue?.text||'';const safeLine=!/mi mente local|\b(?:IA|inteligencia artificial|modelo|prompt|candidato|decisi[oó]n|razonamiento)\b/i.test(rawLine);const line=fresh&&rawLine&&safeLine?rawLine:residentFallbackSpeech(resident);
  void ui.dialogue.show([{speaker:resident.name,text:line,seconds:5}]);
  window.dispatchEvent(new CustomEvent('tikk-resident-talk',{detail:{id:resident.id}}));
 }
}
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
 try{const response=await fetch(url+(url.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'});if(!response.ok)return false;const state=await response.json() as WorldState;if(!Array.isArray(state.npcs)||typeof state.minute!=='number')return false;render(state,source);return true;}catch(error){console.warn('[DAN world] snapshot unavailable:',error);return false;}
}
export async function installTikkWorldState(game:Game):Promise<void>{
 activeGame=game;panel();
 const refresh=async()=>{if(await fetchState(SNAPSHOT_URL,'GITHUB'))return;await fetchState(WORKER_URL+'/api/world','WORKER');};
 await refresh(); window.setInterval(()=>{void refresh();},30000);
 window.setInterval(()=>updateInteraction(game),50);
 console.info('[DAN world] autonomous residents and local LLM dialogue bridge ready');
}
