// Offline generative-agent foundations inspired by Smallville's memory-stream architecture.
// Deterministic: no API calls, network requests, model downloads or external inference.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const words=value=>String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").match(/[a-z0-9]{3,}/g)||[];

export function retrieveMemories(npc,query,minute=0,limit=5){
  const queryWords=new Set(words(query));
  const memories=[...(npc.longTermMemories||[]),...(npc.memory||[])];
  return memories.map((memory,index)=>{
    const tokens=words(memory.text),overlap=tokens.filter(token=>queryWords.has(token)).length;
    const age=Math.max(0,minute-(memory.minute??((memory.day??1)-1)*1440));
    const recency=1/(1+age/1440),importance=clamp(memory.importance??.4,0,1);
    return {memory,score:importance*.55+recency*.25+Math.min(.2,overlap*.05)+(index/Math.max(1,memories.length))*.001,overlap};
  }).filter(item=>!queryWords.size||item.overlap>0||item.memory.importance>=.8)
    .sort((a,b)=>b.score-a.score).slice(0,limit).map(item=>item.memory);
}
function summarizePattern(memories){
  const counts={work:0,social:0,conflict:0,help:0,exploration:0};
  for(const memory of memories){
    const text=String(memory.text||"").toLowerCase();
    if(memory.kind==="work"||/oficio|trabaj|practiqu/.test(text))counts.work++;
    if(memory.kind==="social"||/amistad|vinculo|comparti|encuentro/.test(text))counts.social++;
    if(/discusion|desacuerdo|conflicto/.test(text))counts.conflict++;
    if(/ayude|ayudo|cooper|aporte/.test(text))counts.help++;
    if(/explor|descubri|conoci/.test(text))counts.exploration++;
  }
  return counts;
}
export function reflectOnLife(npc,day=1,minute=0){
  npc.cognition=npc.cognition||{};
  const patterns=summarizePattern((npc.memory||[]).slice(-24)),reflections=[];
  if(patterns.work>=3)reflections.push("La práctica constante está fortaleciendo mi oficio.");
  if(patterns.social>=3)reflections.push("Mis vínculos crecen cuando dedico tiempo a otras personas.");
  if(patterns.conflict>=2)reflections.push("Debo ser más cuidadoso con los desacuerdos y sus consecuencias.");
  if(patterns.help>=2)reflections.push("Cooperar con la comunidad también mejora mi propia vida.");
  if(patterns.exploration>=2)reflections.push("Conocer nuevos lugares me ayuda a encontrar oportunidades.");
  if((npc.needs?.safety??0)>70)reflections.push("Necesito priorizar un entorno donde me sienta seguro.");
  if(!reflections.length)reflections.push("Estoy aprendiendo de mis experiencias y observando cómo cambia mi comunidad.");
  const reflection=reflections[0];
  npc.cognition.reflection={day,minute,text:reflection,patterns};
  npc.cognition.reflections=(npc.cognition.reflections||0)+1;
  npc.beliefs=npc.beliefs||{};
  if(patterns.help>=2)npc.beliefs.community="La cooperación puede mejorar la vida de todos.";
  if(patterns.conflict>=2)npc.beliefs.conflict="Los desacuerdos pueden dañar relaciones importantes.";
  if(patterns.work>=3)npc.beliefs.work="La práctica y la constancia mejoran mi oficio.";
  const goals=[];
  if((npc.needs?.food??0)>55)goals.push("conseguir alimentos y mantener reservas");
  if((npc.needs?.thirst??0)>55)goals.push("asegurar agua para los próximos días");
  if((npc.needs?.belonging??0)>55)goals.push("fortalecer una relación significativa");
  if((npc.needs?.curiosity??0)>55)goals.push("explorar un lugar que todavía no conozco");
  if(npc.job)goals.push("mejorar mi habilidad en "+String(npc.job).toLowerCase());
  if(patterns.help>=2)goals.push("contribuir a un proyecto de la comunidad");
  npc.longTermGoals=[...new Set([...goals,...(npc.longTermGoals||[])])].slice(0,8);
  npc.longTermMemories=npc.longTermMemories||[];
  npc.longTermMemories.push({day,minute,kind:"reflection",text:reflection,importance:.76});
  npc.longTermMemories=npc.longTermMemories.slice(-32);
  return npc.cognition.reflection;
}
export function buildCognitiveContext(npc,decision,minute=0){
  const needs=Object.entries(npc.needs||{}).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const query=[decision?.goal,decision?.reason,...needs.map(([key])=>key),npc.job].join(" ");
  const recalled=retrieveMemories(npc,query,minute,4);
  npc.cognition=npc.cognition||{};
  npc.cognition.lastRecall={minute,items:recalled.map(item=>({kind:item.kind,text:item.text,importance:item.importance}))};
  return {needs:needs.map(([need,value])=>({need,value:Math.round(value)})),memories:recalled,beliefs:npc.beliefs||{},goals:npc.longTermGoals||[],plan:npc.cognition.plan||null};
}
export function cognitionStatus(npc){
  const cognition=npc.cognition||{};
  return {mode:"offline-autonomous",memoryItems:(npc.memory||[]).length,longTermMemories:(npc.longTermMemories||[]).length,
    reflections:cognition.reflections||0,lastReflection:cognition.reflection?.text||null,
    recalled:(cognition.lastRecall?.items||[]).length,llmCalls:0,externalDependencies:0};
}
