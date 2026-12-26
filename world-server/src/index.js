import {getOpenMap} from "./open-map.js";
import {tickNPC} from "./npc-ai.js";
import {ensureWorldLocations,regenerateWorldResources} from "./npc-world.js";
import {formRelationship,recordMemory} from "./npc-society.js";
const WORLD_KEY = "tikk-main-world";
const DAY = 1440;
const MINUTE_MS = 60_000;
const MAX_CATCHUP_MINUTES = 60;
const NAMES = ["Amalia","Benjamín","Camila","Diego","Elena","Felipe","Gabriela","Hugo","Isidora","Joaquín","Karen","Lucas","Martina","Nicolás","Olivia","Pedro","Renata","Samuel","Trinidad","Vicente","Antonia","Bruno","Catalina","Tomás"];
const JOBS = ["AGRICULTOR","CARPINTERO","COMERCIANTE","GUARDABOSQUES","MECÁNICA","COCINERO"];
const SKILLS = {AGRICULTOR:"agriculture",CARPINTERO:"craft",COMERCIANTE:"trade",GUARDABOSQUES:"nature",MECÁNICA:"engineering",COCINERO:"cooking"};
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));

export function ensureHouseholds(state){
  if(!Array.isArray(state.households)||!state.households.length){
    const residents=state.npcs||[],groups=[];
    for(let i=0;i<residents.length;i+=3){
      const members=residents.slice(i,i+3);if(!members.length)continue;
      const homeX=members.reduce((sum,n)=>sum+(n.homeX??n.x??0),0)/members.length;
      const homeZ=members.reduce((sum,n)=>sum+(n.homeZ??n.z??0),0)/members.length;
      const household={id:"household-"+String(groups.length+1).padStart(2,"0"),members:members.map(n=>n.id),homeX,homeZ,createdDay:state.day||1};
      groups.push(household);
      members.forEach((npc,index)=>{
        npc.householdId=household.id;
        npc.familyMembers=members.filter(other=>other.id!==npc.id).map(other=>other.id);
        npc.homeX=homeX+(index-(members.length-1)/2)*1.8;
        npc.homeZ=homeZ+(index%2?1.1:-1.1);
        npc.relationships=npc.relationships||{};
        npc.relationshipDetails=npc.relationshipDetails||{};
        for(const other of members){
          if(other.id===npc.id)continue;
          npc.relationships[other.id]=Math.max(npc.relationships[other.id]??0,.46);
          npc.relationshipDetails[other.id]={trust:npc.relationships[other.id],interactions:Math.max(1,npc.relationshipDetails[other.id]?.interactions||0),lastInteraction:state.minute||0,kind:"family",stage:"familia"};
        }
      });
    }
    state.households=groups;
  }
  return state.households;
}

function random(seed){let t=seed|0;t=Math.imul(t^(t>>>16),0x45d9f3b);t=Math.imul(t^(t>>>16),0x45d9f3b);t^=t>>>16;return (t>>>0)/4294967295;}
function createWorld(now){
  const npcs=NAMES.map((name,i)=>{
    const job=JOBS[i%JOBS.length],x=(random(i*97+11)-.5)*110,z=(random(i*131+7)-.5)*110;
    return {id:"resident-"+(i+1),name,job,x,z,homeX:x,homeZ:z,workX:x+(random(i+4)-.5)*18,workZ:z+(random(i+9)-.5)*18,
      energy:65+random(i+20)*30,hunger:10+random(i+21)*20,mood:55+random(i+22)*35,
      skills:{agriculture:.12+random(i+31)*.3,craft:.12+random(i+32)*.3,trade:.12+random(i+33)*.3,nature:.12+random(i+34)*.3,engineering:.12+random(i+35)*.3,cooking:.12+random(i+36)*.3},
      relationships:{},memories:["Llegó al valle para comenzar una nueva vida."],activity:"Descansando",lastActionMinute:0,personality:["curioso","prudente","sociable","trabajador"][i%4]};
  });
  const world={schema:1,world:"valle-tikk",seed:240612,minute:7*60,updatedAt:now,day:1,npcs,events:[{minute:420,day:1,text:"Los primeros habitantes comienzan su jornada en el valle."}],stats:{ticks:0,simulatedMinutes:0},version:1};
  ensureWorldLocations(world);
  ensureHouseholds(world);
  return world;
}
function addEvent(state,text){
  state.events.push({minute:state.minute,day:state.day,text});
  if(state.events.length>40)state.events.splice(0,state.events.length-40);
}

export function tickHouseholds(state){
  const minuteOfDay=state.minute%DAY,hour=Math.floor(minuteOfDay/60);
  if(hour<18||hour>=22)return;
  let gatherings=0;
  for(const household of ensureHouseholds(state)){
    const members=(household.members||[]).map(id=>state.npcs.find(npc=>npc.id===id)).filter(Boolean);
    if(!members.length)continue;
    const targets=members.map((npc,index)=>({
      npc,
      x:household.homeX+(index-(members.length-1)/2)*1.8,
      z:household.homeZ+(index%2?1.1:-1.1)
    }));
    for(const target of targets){
      const dx=target.x-target.npc.x,dz=target.z-target.npc.z,distance=Math.hypot(dx,dz);
      if(distance>1.6){
        target.npc.x+=dx*.08;target.npc.z+=dz*.08;
        target.npc.activity="Volviendo a casa";target.npc.goal="return_home";
      }else{
        target.npc.x=target.x;target.npc.z=target.z;
        target.npc.activity="En casa con la familia";target.npc.goal="family_time";
      }
    }
    if(minuteOfDay===20*60&&household.lastGatheringDay!==state.day&&targets.every(t=>Math.hypot(t.npc.x-t.x,t.npc.z-t.z)<4)){
      for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++)formRelationship(members[i],members[j],"family",state.minute);
      for(const npc of members){
        recordMemory(npc,{minute:state.minute,day:state.day,kind:"family",importance:.72,text:"Compartí tiempo en casa con mi familia. Hablamos de nuestro día y nos apoyamos."});
        npc.needs=npc.needs||{};npc.needs.belonging=clamp((npc.needs.belonging??35)-1.8,0,100);
        npc.mood=clamp((npc.mood??50)+1,0,100);
      }
      household.lastGatheringDay=state.day;gatherings++;
    }
  }
  if(gatherings){
    state.events=state.events||[];state.events.push({minute:state.minute,day:state.day,text:gatherings+" hogares compartieron tiempo en familia al terminar la jornada."});
    if(state.events.length>40)state.events.shift();
  }
}

function stepMinute(state){
  state.minute++;
  state.day=Math.floor(state.minute/DAY)+1;
  const minuteOfDay=state.minute%DAY,hour=Math.floor(minuteOfDay/60);
  for(let i=0;i<state.npcs.length;i++)tickNPC(state.npcs[i],i,state);
  tickHouseholds(state);
  if(state.minute%60===0)regenerateWorldResources(state);
  if(minuteOfDay===8*60)addEvent(state,"El pueblo despierta: comienzan los oficios y el comercio.");
  if(minuteOfDay===12*60)addEvent(state,"La comunidad se reúne para compartir el almuerzo.");
  if(minuteOfDay===18*60)addEvent(state,"Termina la jornada. Los habitantes vuelven a sus hogares.");
  if(minuteOfDay===21*60)addEvent(state,"El valle se calma y sus habitantes descansan.");
  if(minuteOfDay===0)addEvent(state,"Comienza un nuevo día en el valle. Las experiencias anteriores permanecen en la memoria.");
  if(state.minute%180===0){
    const a=state.npcs[Math.floor(random(state.seed+state.minute)*state.npcs.length)];
    const skill=SKILLS[a.job];
    addEvent(state,a.name+" ha ganado experiencia en "+a.job.toLowerCase()+".");
  }
  if(state.minute%60===0){
    for(let i=0;i<state.npcs.length;i++){
      const a=state.npcs[i],b=state.npcs[(i+1)%state.npcs.length];
      if(Math.hypot(a.x-b.x,a.z-b.z)<28){
        a.relationships[b.id]=clamp((a.relationships[b.id]||0)+.003,0,1);
        b.relationships[a.id]=clamp((b.relationships[a.id]||0)+.003,0,1);
      }
    }
  }
  state.stats.ticks++;state.stats.simulatedMinutes++;
}
function advance(state,now){
  ensureHouseholds(state);
  const elapsed=Math.max(0,Math.floor((now-state.updatedAt)/MINUTE_MS));
  if(!elapsed)return state;
  const steps=Math.min(elapsed,MAX_CATCHUP_MINUTES);
  for(let i=0;i<steps;i++)stepMinute(state);
  state.updatedAt+=steps*MINUTE_MS;
  if(elapsed>steps)addEvent(state,"El mundo está recuperando el tiempo pendiente de simulación.");
  state.version++;
  return state;
}
const PHOTOGRAMMETRY_ASSETS=new Set(["rock_09","rock_face_01","rock_face_02","boulder_01","tree_stump_01","root_cluster_01"]);
function findModelFile(node,depth=0){
  if(!node||depth>8)return null;
  if(Array.isArray(node)){for(const item of node){const found=findModelFile(item,depth+1);if(found)return found;}return null;}
  if(typeof node!=="object")return null;
  if(typeof node.url==="string"&&(node.url.toLowerCase().endsWith(".glb")||node.url.toLowerCase().endsWith(".gltf")))return node;
  const preferred=["gltf","1k","2k","glb","gltf2"];
  for(const key of preferred){if(node[key]){const found=findModelFile(node[key],depth+1);if(found)return found;}}
  for(const [key,value] of Object.entries(node)){if(!preferred.includes(key)){const found=findModelFile(value,depth+1);if(found)return found;}}
  return null;
}
async function polyHavenModel(slug,origin){
  if(!PHOTOGRAMMETRY_ASSETS.has(slug))return Response.json({error:"Asset not allowed"},{status:404});
  const upstream=await fetch("https://api.polyhaven.com/files/"+slug,{headers:{"User-Agent":"Tikk Aventura/1.0 (https://tikk.cl/aventura-demo/; CC0 photogrammetry assets)"},cf:{cacheTtl:86400,cacheEverything:true}});
  if(!upstream.ok)return Response.json({error:"Poly Haven API unavailable"},{status:502});
  const tree=await upstream.json(),model=findModelFile(tree.gltf||tree);
  if(!model)return Response.json({error:"No glTF model variant found"},{status:404});
  return Response.json({asset:slug,url:model.url,include:model.include||{},size:model.size||null,license:"CC0",source:"Poly Haven"},{headers:{...headers(origin),"Cache-Control":"public, max-age=86400"}});
}
const ALLOWED_ORIGINS=new Set(["https://tikk.cl","https://www.tikk.cl","https://kulhunter.github.io","http://localhost:5173","http://127.0.0.1:5173"]);
const safeOrigin=origin=>ALLOWED_ORIGINS.has(origin)?origin:"https://tikk.cl";
const headers=origin=>({
  "Access-Control-Allow-Origin":safeOrigin(origin),
  "Vary":"Origin",
  "Access-Control-Allow-Methods":"GET,OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type",
  "Cache-Control":"no-store",
  "Content-Type":"application/json; charset=utf-8",
});
class WorldDurableObject{
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async load(){
    let state=await this.ctx.storage.get("world");
    if(!state){state=createWorld(Date.now());await this.ctx.storage.put("world",state);}
    return state;
  }
  async fetch(request){
    const url=new URL(request.url);
    const world=await this.load();
    if(request.method==="POST"&&url.pathname==="/internal/tick"){
      const before=world.stats.simulatedMinutes||0;
      advance(world,Date.now());
      const elapsed=(world.stats.simulatedMinutes||0)-before;
      world.stats.autonomousRuns=(world.stats.autonomousRuns||0)+1;
      world.stats.autonomousMinutes=(world.stats.autonomousMinutes||0)+elapsed;
      world.stats.lastAutonomousTickAt=Date.now();
      await this.ctx.storage.put("world",world);
      return Response.json({ok:true,day:world.day,minute:world.minute,simulatedMinutes:elapsed,autonomousRuns:world.stats.autonomousRuns});
    }
    if(request.method!=="GET")return new Response("Method not allowed",{status:405});
    // Player requests are strictly read-only; visits never mutate or advance the world.
    const body=url.pathname.endsWith("/events")?{day:world.day,minute:world.minute,events:world.events.slice(-20)}:world;
    return Response.json(body,{headers:headers(request.headers.get("Origin")||"https://tikk.cl")});
  }
  async alarm(){
    const world=advance(await this.load(),Date.now());
    await this.ctx.storage.put("world",world);
    await this.ctx.storage.setAlarm(Date.now()+MINUTE_MS);
  }
}
export {WorldDurableObject,advance,createWorld};
export default {
  async scheduled(controller,env,ctx){
    const id=env.WORLD.idFromName(WORLD_KEY);
    ctx.waitUntil(env.WORLD.get(id).fetch("https://world.internal/internal/tick",{method:"POST"}));
  },
  async fetch(request,env){
    const url=new URL(request.url);
    const origin=request.headers.get("Origin")||"https://tikk.cl";
    if(request.method==="OPTIONS")return new Response(null,{headers:headers(origin)});
    if(url.pathname.startsWith("/api/assets/")&&request.method==="GET")return polyHavenModel(url.pathname.split("/").pop(),origin);
    if(url.pathname==="/api/map"&&request.method==="GET")return getOpenMap(request,safeOrigin(origin),headers);
    if(!url.pathname.startsWith("/api/world"))return new Response("Tikk World API",{status:200,headers:headers(origin)});
    if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:headers(origin)});
    const id=env.WORLD.idFromName(WORLD_KEY);
    return env.WORLD.get(id).fetch(request);
  }
};