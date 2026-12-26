const STORE_KEY="tikk-world-local-v1";
const API_KEY="tikk-world-api";
const DEFAULT_API="https://tikk-world.dan-tagle.workers.dev";
const GITHUB_STATE_URL="https://raw.githubusercontent.com/kulhunter/tikk.cl/main/world-server/state/world.json";
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function seeded(n){let x=Math.imul(n|0,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967295;}
function localWorld(now){
  const names=["Amalia","Benjamín","Camila","Diego","Elena","Felipe","Gabriela","Hugo","Isidora","Joaquín","Karen","Lucas"];
  return {schema:1,day:1,minute:420,updatedAt:now,version:1,npcs:names.map((name,i)=>({id:"local-"+i,name,job:["AGRICULTOR","CARPINTERO","COMERCIANTE","GUARDABOSQUES"][i%4],activity:"Comenzando el día",skills:{agriculture:.2,craft:.2,trade:.2,nature:.2},memories:["Llegó al valle."]})),events:[{day:1,minute:420,text:"La comunidad comienza un nuevo día."}],stats:{simulatedMinutes:0}};
}
function localAdvance(state,now){
  const mins=Math.min(10080,Math.floor((now-state.updatedAt)/60000));
  for(let m=0;m<mins;m++){
    state.minute++;state.day=Math.floor(state.minute/1440)+1;
    const hour=Math.floor((state.minute%1440)/60);
    state.npcs.forEach((n,i)=>{
      n.activity=hour>=22||hour<6?"Durmiendo":hour>=8&&hour<18?"Trabajando":hour>=18?"Socializando":"Paseando";
      if(n.activity==="Trabajando"){const k=Object.keys(n.skills)[i%4];n.skills[k]=clamp(n.skills[k]+.0001,0,1);}
    });
    if(state.minute%1440===0)state.events.push({day:state.day,minute:0,text:"Amanece en el valle. Los habitantes conservan sus recuerdos y experiencia."});
  }
  state.updatedAt+=mins*60000;state.stats.simulatedMinutes+=mins;return state;
}
function getLocal(){
  try{return JSON.parse(localStorage.getItem(STORE_KEY))||localWorld(Date.now());}catch{return localWorld(Date.now());}
}
function saveLocal(s){try{localStorage.setItem(STORE_KEY,JSON.stringify(s));}catch{}}
function formatTime(minute){const m=minute%1440;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
function render(state,source){
  if(!$("world-count"))return;
  $("world-count").textContent=state.npcs.length;
  $("world-day").textContent="DÍA "+state.day+" · "+formatTime(state.minute);
  $("world-mode").textContent=source==="github"?"GITHUB · MUNDO PERSISTENTE":source==="worker"?"SERVIDOR PERSISTENTE":"SIMULACIÓN LOCAL";
  $("world-mode").dataset.online=source==="local"?"false":"true";
  const count=goal=>state.npcs.filter(n=>n.goal===goal).length;
  const stocks=(state.locations||[]).reduce((sum,place)=>{for(const [key,value] of Object.entries(place.stock||{}))sum[key]=(sum[key]||0)+value;return sum;},{});
  const llmFresh=Number.isFinite(state.stats?.llmLastRunAt)&&Date.now()-state.stats.llmLastRunAt<30*60*1000,llmCount=llmFresh?(state.stats?.llmDecisionsLastRun||0):0;
  $("world-activity").textContent=state.npcs.filter(n=>n.goal==="work"||n.activity==="Trabajando").length+" trabajando · "+count("fetch_water")+" buscando agua · "+count("gather_food")+" consiguiendo comida · "+count("gather_wood")+" recolectando madera · "+count("socialize")+" socializando · "+count("rest")+" descansando · "+"Reservas: "+(stocks.water||0)+" agua / "+(stocks.food||0)+" comida / "+(stocks.wood||0)+" madera · LLM local: "+llmCount+"/"+state.npcs.length+" residentes";
  const events=(state.events||[]).slice(-4).reverse();
  $("world-events").innerHTML=events.map(e=>"<li><b>D"+e.day+" "+formatTime(e.minute)+"</b> "+String(e.text).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))+"</li>").join("");
}
export async function bootPersistentWorld(){
  const toggle=$("world-toggle"),panel=$("world-panel"),connect=$("world-connect");
  if(!toggle||!panel)return;
  toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;});
  const queryApi=new URLSearchParams(location.search).get("worldApi");
  if(queryApi){localStorage.setItem(API_KEY,queryApi.replace(/\/$/,""));}
  connect?.addEventListener("click",()=>{
    const current=localStorage.getItem(API_KEY)||DEFAULT_API;
    const value=prompt("Pega la URL base de tu Tikk World Worker (ej. https://tikk-world.usuario.workers.dev)",current);
    if(value===null)return;
    if(value.trim()){localStorage.setItem(API_KEY,value.trim().replace(/\/$/,""));refresh();}
    else{localStorage.removeItem(API_KEY);refresh();}
  });
  let local=getLocal();
  async function refresh(){
    try{
      const response=await fetch(GITHUB_STATE_URL+"?t="+Date.now(),{cache:"no-store"});
      if(!response.ok)throw new Error("GitHub snapshot HTTP "+response.status);
      const state=await response.json();
      window.dispatchEvent(new CustomEvent("tikk-world-state",{detail:state}));
      render(state,"github");
      return;
    }catch(error){console.warn("Snapshot de GitHub no disponible:",error);}
    const base=localStorage.getItem(API_KEY)||DEFAULT_API;
    if(base){
      try{
        const response=await fetch(base+"/api/world",{cache:"no-store"});
        if(!response.ok)throw new Error("HTTP "+response.status);
        const state=await response.json();window.dispatchEvent(new CustomEvent("tikk-world-state",{detail:state}));render(state,"worker");return;
      }catch(error){console.warn("Tikk World API no disponible:",error);}
    }
    local=localAdvance(local,Date.now());saveLocal(local);render(local,"local");
  }
  await refresh();
  setInterval(refresh,30000);
}