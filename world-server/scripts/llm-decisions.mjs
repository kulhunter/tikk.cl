import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {think} from "../src/npc-ai.js";
import {initializeNPCIdentity} from "../src/npc-cognition.js";

const statePath=resolve("world-server/state/world.json");
const endpoint=(process.env.DAN_LLM_URL||"http://127.0.0.1:8080").replace(/\/$/,"");
const model=process.env.DAN_LLM_MODEL||"Qwen2.5-1.5B-Instruct-Q4_K_M";
const timeoutMs=25_000;

let state;
try{
  state=JSON.parse(await readFile(statePath,"utf8"));
}catch(error){
  console.error("Cannot load persistent world for LLM decisions:",error.message);
  process.exit(1);
}
if(!Array.isArray(state.npcs)||!state.npcs.length){
  console.log("No residents available for local LLM inference.");
  process.exit(0);
}
for(const npc of state.npcs)initializeNPCIdentity(npc);

const hour=Math.floor(((state.minute||0)%1440)/60);
const decisions=[];
let failures=0;
const clampText=(value,max=180)=>String(value||"").replace(/\s+/g," ").trim().slice(0,max);

function parseDecision(content){
  const cleaned=String(content||"").replace(/```(?:json)?/gi,"").trim();
  const match=cleaned.match(/\{[\s\S]*\}/);
  if(!match)throw new Error("Model returned no JSON object");
  return JSON.parse(match[0]);
}

async function askMind(npc,index){
  const nearby=state.npcs.filter(other=>other.id!==npc.id&&Math.hypot((other.x||0)-(npc.x||0),(other.z||0)-(npc.z||0))<24).slice(0,5);
  const decision=think(npc,hour,nearby.length,state);
  const candidates=decision.ranked.slice(0,8).map(action=>({
    id:action.id,activity:action.activity,reason:action.reason,
    target:action.target,score:Number(action.score.toFixed(1))
  }));
  const allowed=new Set(candidates.map(action=>action.id));
  const relationships=Object.entries(npc.relationships||{}).sort((a,b)=>Number(b[1]||0)-Number(a[1]||0)).slice(0,6).map(([id,trust])=>({
    id,name:state.npcs.find(person=>person.id===id)?.name||id,
    trust:Number(Number(trust||0).toFixed(2)),
    kind:npc.relationshipDetails?.[id]?.kind||"conocido",
    detail:npc.relationshipDetails?.[id]?.stage||"sin definir"
  }));
  const context={
    identity:{name:npc.name,job:npc.job,personality:npc.personality,values:npc.identity?.values||[],background:npc.identity?.background||""},
    mood:npc.mood,energy:npc.energy,hunger:npc.hunger,needs:npc.needs||{},
    inventory:npc.inventory||{},beliefs:npc.beliefs||{},
    longTermGoals:(npc.longTermGoals||[]).slice(0,4),
    household:{id:npc.householdId||null,family:(npc.familyMembers||[]).map(id=>state.npcs.find(person=>person.id===id)?.name||id)},
    lifeHistory:npc.lifeHistory||{},
    memories:(npc.memory||npc.memories||[]).slice(-5).map(item=>typeof item==="string"?item:clampText(item.text,120)),
    longTermMemories:(npc.longTermMemories||[]).slice(-3).map(item=>clampText(item.text,120)),
    reflection:clampText(npc.cognition?.lastReflection||npc.cognition?.reflection?.text,150),
    relationships,nearby:nearby.map(person=>({name:person.name,activity:person.activity,relationship:npc.relationshipDetails?.[person.id]?.stage||"vecino"})),
    worldLocations:(state.locations||[]).slice(0,8).map(location=>({name:location.name,kind:location.kind,stock:location.stock||{}})),
    recentWorldEvents:(state.events||[]).slice(-4).map(event=>clampText(event.text,120)),
    currentPlan:npc.cognition?.plan||null,
    candidates
  };
  const messages=[
    {role:"system",content:"Eres la mente autónoma de una persona concreta que vive en un mundo persistente. No eres un asistente del jugador. Tienes identidad, necesidades, historia, relaciones y objetivos propios. Decide una acción coherente para tu vida. Elige SOLO un id incluido en candidates. No inventes acciones, recursos ni personas. Considera primero necesidades urgentes, luego obligaciones, relaciones, personalidad y memoria. Devuelve exclusivamente JSON válido con las claves action y reason. reason debe ser una frase breve en español en primera persona."},
    {role:"user",content:"Decide qué haré ahora. Este es mi contexto personal y el mundo que percibo:\n"+JSON.stringify(context)+"\nResponde {\"action\":\"id exacto\",\"reason\":\"motivo breve en primera persona\"}."}
  ];
  const response=await fetch(endpoint+"/v1/chat/completions",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({model,messages,temperature:.25,top_p:.85,max_tokens:84,response_format:{type:"json_object"}}),
    signal:AbortSignal.timeout(timeoutMs)
  });
  if(!response.ok)throw new Error("LLM HTTP "+response.status+" "+(await response.text()).slice(0,240));
  const payload=await response.json();
  const parsed=parseDecision(payload.choices?.[0]?.message?.content);
  if(!allowed.has(parsed.action))throw new Error("Model selected an unavailable action: "+parsed.action);
  const chosen=candidates.find(action=>action.id===parsed.action);
  npc.llmDecision={
    action:parsed.action,reason:clampText(parsed.reason,180)||chosen.reason,
    decidedAtMinute:state.minute||0,expiresAtMinute:(state.minute||0)+15,
    model,counted:false
  };
  npc.cognition=npc.cognition||{};
  npc.cognition.llmModel=model;
  npc.cognition.llmCalls=(npc.cognition.llmCalls||0)+1;
  decisions.push({id:npc.id,name:npc.name,action:parsed.action,reason:npc.llmDecision.reason});
  console.log("LLM",index+1+"/"+state.npcs.length,npc.name,"=>",parsed.action);
}

for(let index=0;index<state.npcs.length;index++){
  try{await askMind(state.npcs[index],index);}
  catch(error){
    failures++;
    console.warn("LLM fallback for",state.npcs[index].name+":",error.message);
  }
}

state.stats=state.stats||{};
state.stats.llmModel=model;
state.stats.llmInferenceProvider="llama.cpp local CPU on GitHub Actions";
state.stats.llmDecisionsLastRun=decisions.length;
state.stats.llmErrorsLastRun=failures;
state.stats.llmLastRunAt=Date.now();
state.stats.llmTotalDecisions=(state.stats.llmTotalDecisions||0)+decisions.length;
await writeFile(statePath,JSON.stringify(state,null,2)+"\n","utf8");
console.log(JSON.stringify({
  model,residents:state.npcs.length,decisions:decisions.length,
  fallbacks:failures,minute:state.minute,expiresAtMinute:(state.minute||0)+15
},null,2));
