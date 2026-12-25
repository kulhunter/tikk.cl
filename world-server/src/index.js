const WORLD_KEY = "tikk-main-world";
const DAY = 1440;
const MINUTE_MS = 60_000;
const MAX_CATCHUP_MINUTES = 10_080;
const NAMES = ["Amalia","Benjamín","Camila","Diego","Elena","Felipe","Gabriela","Hugo","Isidora","Joaquín","Karen","Lucas","Martina","Nicolás","Olivia","Pedro","Renata","Samuel","Trinidad","Vicente","Antonia","Bruno","Catalina","Tomás"];
const JOBS = ["AGRICULTOR","CARPINTERO","COMERCIANTE","GUARDABOSQUES","MECÁNICA","COCINERO"];
const SKILLS = {AGRICULTOR:"agriculture",CARPINTERO:"craft",COMERCIANTE:"trade",GUARDABOSQUES:"nature",MECÁNICA:"engineering",COCINERO:"cooking"};
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
function random(seed){let t=seed|0;t=Math.imul(t^(t>>>16),0x45d9f3b);t=Math.imul(t^(t>>>16),0x45d9f3b);t^=t>>>16;return (t>>>0)/4294967295;}
function createWorld(now){
  const npcs=NAMES.map((name,i)=>{
    const job=JOBS[i%JOBS.length],x=(random(i*97+11)-.5)*110,z=(random(i*131+7)-.5)*110;
    return {id:"resident-"+(i+1),name,job,x,z,homeX:x,homeZ:z,workX:x+(random(i+4)-.5)*18,workZ:z+(random(i+9)-.5)*18,
      energy:65+random(i+20)*30,hunger:10+random(i+21)*20,mood:55+random(i+22)*35,
      skills:{agriculture:.12+random(i+31)*.3,craft:.12+random(i+32)*.3,trade:.12+random(i+33)*.3,nature:.12+random(i+34)*.3,engineering:.12+random(i+35)*.3,cooking:.12+random(i+36)*.3},
      relationships:{},memories:["Llegó al valle para comenzar una nueva vida."],activity:"Descansando",lastActionMinute:0,personality:["curioso","prudente","sociable","trabajador"][i%4]};
  });
  return {schema:1,world:"valle-tikk",seed:240612,minute:7*60,updatedAt:now,day:1,npcs,events:[{minute:420,day:1,text:"Los primeros habitantes comienzan su jornada en el valle."}],stats:{ticks:0,simulatedMinutes:0},version:1};
}
function addEvent(state,text){
  state.events.push({minute:state.minute,day:state.day,text});
  if(state.events.length>40)state.events.splice(0,state.events.length-40);
}
function stepMinute(state){
  state.minute++;
  state.day=Math.floor(state.minute/DAY)+1;
  const minuteOfDay=state.minute%DAY,hour=Math.floor(minuteOfDay/60);
  for(let i=0;i<state.npcs.length;i++){
    const n=state.npcs[i],r=random(state.seed+state.minute*97+i*7919);
    n.hunger=clamp(n.hunger+.035,0,100);
    if(hour>=22||hour<6){n.activity="Durmiendo";n.energy=clamp(n.energy+.16,0,100);n.mood=clamp(n.mood+.015,0,100);n.x+=(n.homeX-n.x)*.035;n.z+=(n.homeZ-n.z)*.035;}
    else if(hour===7||hour===12||hour===19){n.activity="Comiendo";n.hunger=clamp(n.hunger-1.5,0,100);n.energy=clamp(n.energy+.035,0,100);}
    else if((hour>=8&&hour<12)||(hour>=13&&hour<18)){
      n.activity="Trabajando";n.energy=clamp(n.energy-.045,0,100);
      const skill=SKILLS[n.job];n.skills[skill]=clamp(n.skills[skill]+.00012,0,1);
      n.x+=(n.workX-n.x)*.025;n.z+=(n.workZ-n.z)*.025;
    }else{
      n.activity=hour>=18?"Socializando":"Paseando";n.energy=clamp(n.energy-.018,0,100);
      n.x+=(n.homeX+(r-.5)*8-n.x)*.018;n.z+=(n.homeZ+(random(state.seed+state.minute*101+i)-.5)*8-n.z)*.018;
    }
    n.mood=clamp(n.mood+(n.hunger>80?-.08:.008)+(n.energy<15?-.06:0),0,100);
    if(state.minute-n.lastActionMinute>=360&&n.activity==="Trabajando"){
      n.lastActionMinute=state.minute;
      n.memories.push("Mejoré mis habilidades de "+n.job.toLowerCase()+".");
      if(n.memories.length>12)n.memories.shift();
    }
  }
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
  const elapsed=Math.max(0,Math.floor((now-state.updatedAt)/MINUTE_MS));
  if(!elapsed)return state;
  const steps=Math.min(elapsed,MAX_CATCHUP_MINUTES);
  for(let i=0;i<steps;i++)stepMinute(state);
  state.updatedAt+=elapsed*MINUTE_MS;
  if(elapsed>steps)addEvent(state,"El mundo recuperó el tiempo transcurrido mientras el servidor estuvo inactivo.");
  state.version++;
  return state;
}
const headers=origin=>({
  "Access-Control-Allow-Origin":origin,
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
    const state=this.load();
    const world=advance(await state,Date.now());
    await this.ctx.storage.put("world",world);
    await this.ctx.storage.setAlarm(Date.now()+MINUTE_MS);
    const url=new URL(request.url);
    const body=url.pathname.endsWith("/events")?{day:world.day,minute:world.minute,events:world.events.slice(-20)}:world;
    return Response.json(body,{headers:headers(request.headers.get("Origin")||"https://tikk.cl")});
  }
  async alarm(){
    const world=advance(await this.load(),Date.now());
    await this.ctx.storage.put("world",world);
    await this.ctx.storage.setAlarm(Date.now()+MINUTE_MS);
  }
}
export {WorldDurableObject};
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const origin=request.headers.get("Origin")||"https://tikk.cl";
    if(request.method==="OPTIONS")return new Response(null,{headers:headers(origin)});
    if(!url.pathname.startsWith("/api/world"))return new Response("Tikk World API",{status:200,headers:headers(origin)});
    if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:headers(origin)});
    const id=env.WORLD.idFromName(WORLD_KEY);
    return env.WORLD.get(id).fetch(request);
  }
};