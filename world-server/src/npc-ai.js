const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const SKILL_BY_JOB={AGRICULTOR:"agriculture",CARPINTERO:"craft",COMERCIANTE:"trade",GUARDABOSQUES:"nature",MECÁNICA:"engineering",COCINERO:"cooking"};
const distance=(a,b)=>Math.hypot((a.x||0)-(b.x||0),(a.z||0)-(b.z||0));
function scoreActions(npc,hour,nearby){
  const night=hour>=22||hour<6,workHours=(hour>=8&&hour<12)||(hour>=13&&hour<18),socialWindow=hour>=17&&hour<22;
  return [
    {id:"sleep",score:(night?72:0)+Math.max(0,28-npc.energy)*2.1,activity:"Durmiendo",target:"home"},
    {id:"eat",score:Math.max(0,npc.hunger-48)*1.65+(hour===7||hour===12||hour===19?12:0),activity:"Comiendo",target:"home"},
    {id:"work",score:(workHours?48:0)+Math.max(0,70-npc.energy)*-.35+(npc.skills[SKILL_BY_JOB[npc.job]]||0)*8,activity:"Trabajando",target:"work"},
    {id:"socialize",score:(socialWindow?31:0)+Math.min(nearby,3)*8+(npc.personality==="sociable"?12:0)+(npc.mood<25?-12:0),activity:"Socializando",target:"social"},
    {id:"explore",score:hour>=6&&hour<19?18+(npc.personality==="curioso"?17:0):3,activity:"Explorando",target:"wander"}
  ].sort((a,b)=>b.score-a.score);
}
export function tickNPC(npc,index,state){
  const minute=state.minute,hour=Math.floor((minute%1440)/60),others=state.npcs.filter(other=>other.id!==npc.id&&distance(npc,other)<24);
  const ranked=scoreActions(npc,hour,others.length),chosen=ranked[0],old=npc.activity;
  npc.goal=chosen.id;npc.activity=chosen.activity;npc.hunger=clamp((npc.hunger||0)+.035,0,100);
  const r=(((state.seed+minute*97+index*7919)*1664525+1013904223)>>>0)/4294967296;
  let tx=npc.x||0,tz=npc.z||0;
  if(chosen.target==="home"){tx=npc.homeX;tz=npc.homeZ;npc.energy=clamp((npc.energy||0)+.17,0,100);if(npc.hunger>76)npc.hunger=clamp(npc.hunger-.9,0,100);}
  else if(chosen.target==="work"){tx=npc.workX;tz=npc.workZ;npc.energy=clamp((npc.energy||0)-.055,0,100);npc.hunger=clamp(npc.hunger+.025,0,100);const skill=SKILL_BY_JOB[npc.job];if(skill)npc.skills[skill]=clamp((npc.skills[skill]||0)+.00015,0,1);}
  else if(chosen.target==="social"){const friend=others[0];tx=friend?friend.x:npc.homeX+(r-.5)*12;tz=friend?friend.z:npc.homeZ+(r-.5)*12;npc.energy=clamp((npc.energy||0)-.018,0,100);npc.mood=clamp((npc.mood||50)+.035,0,100);}
  else{tx=npc.homeX+(r-.5)*36;tz=npc.homeZ+(r-.5)*36;npc.energy=clamp((npc.energy||0)-.025,0,100);}
  const factor=chosen.target==="social"?.018:chosen.target==="wander"?.012:.035;
  npc.x+=(tx-npc.x)*factor;npc.z+=(tz-npc.z)*factor;
  npc.mood=clamp((npc.mood||50)+(npc.hunger>82?-.09:.012)+(npc.energy<12?-.07:0),0,100);
  if(others.length&&minute%30===0){const friend=others[0];npc.relationships=npc.relationships||{};npc.relationships[friend.id]=clamp((npc.relationships[friend.id]||0)+.004,0,1);}
  if(old!==npc.activity){npc.memories=npc.memories||[];npc.memories.push("Decidí "+chosen.activity.toLowerCase()+" porque era mi mejor opción.");if(npc.memories.length>12)npc.memories.shift();npc.lastDecision={minute,goal:chosen.id,reason:ranked.slice(0,3).map(a=>({goal:a.id,score:Math.round(a.score*100)/100}))};}
}
