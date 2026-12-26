// Society simulation adapted from ideas in gddickinson/autonomous_world.
// Original project: https://github.com/gddickinson/autonomous_world
// Tikk implementation is an independent JavaScript adaptation; see THIRD_PARTY_NOTICES.md.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

export function initializeSociety(npc){
  npc.needs=npc.needs||{};
  Object.assign(npc.needs,{
    food:npc.needs.food??npc.hunger??20,
    thirst:npc.needs.thirst??20,
    rest:npc.needs.rest??(100-(npc.energy??70)),
    belonging:npc.needs.belonging??35,
    curiosity:npc.needs.curiosity??35,
    safety:npc.needs.safety??15
  });
  npc.relationshipDetails=npc.relationshipDetails||{};
  npc.longTermMemories=npc.longTermMemories||[];
  npc.memory=npc.memory||[];
  npc.lifeHistory=npc.lifeHistory||{days:0,workSessions:0,socialEncounters:0,reflections:0};
  return npc;
}

export function recordMemory(npc,entry){
  initializeSociety(npc);
  const item={minute:entry.minute??0,day:entry.day??1,kind:entry.kind||"experience",
    text:String(entry.text||""),importance:clamp(entry.importance??.4,0,1)};
  if(!item.text)return;
  const last=npc.memory[npc.memory.length-1];
  if(last&&last.text===item.text&&last.kind===item.kind)return;
  npc.memory.push(item);
  if(npc.memory.length>48){
    const old=npc.memory.splice(0,npc.memory.length-32);
    const groups={};
    for(const m of old){
      const key=m.kind==="decision"?"decisions":m.kind==="social"?"relationships":m.kind==="work"?"work":"experiences";
      groups[key]=(groups[key]||0)+1;
    }
    const summary=Object.entries(groups).map(([k,n])=>n+" "+k).join(", ");
    if(summary)npc.longTermMemories.push({day:item.day,text:"Resumen de experiencias: "+summary,importance:.72});
    if(npc.longTermMemories.length>32)npc.longTermMemories.shift();
  }
  npc.memories=npc.memory.slice(-12).map(m=>m.text);
}

export function evolveNeeds(npc){
  initializeSociety(npc);
  npc.needs.food=clamp(npc.needs.food+.035,0,100);
  npc.needs.thirst=clamp(npc.needs.thirst+.025,0,100);
  npc.needs.rest=clamp(100-(npc.energy??0),0,100);
  if(npc.needs.food>72||npc.needs.thirst>75)npc.mood=clamp((npc.mood??50)-.025,0,100);
  npc.hunger=npc.needs.food;
}

function relationshipStage(value){
  if(value>=.82)return "amistad profunda";
  if(value>=.62)return "amistad";
  if(value>=.38)return "confianza";
  if(value>=.18)return "conocidos";
  if(value<=-.35)return "enemistad";
  if(value<0)return "desconfianza";
  return "desconocidos";
}
export function formRelationship(a,b,kind="conversation",minute=0){
  initializeSociety(a);initializeSociety(b);
  const gain=kind==="help"?.018:kind==="family"?.012:kind==="trade"?.009:kind==="conflict"?-.035:kind==="betrayal"?-.12:.006;
  const oldA=a.relationships[b.id]??0,oldB=b.relationships[a.id]??0;
  const nextA=clamp(oldA+gain, -1, 1),nextB=clamp(oldB+gain, -1, 1);
  a.relationships[b.id]=nextA;b.relationships[a.id]=nextB;
  for(const [owner,other,previous,next] of [[a,b,oldA,nextA],[b,a,oldB,nextB]]){
    const key=other.id,detail=owner.relationshipDetails[key]||{trust:previous,interactions:0,lastInteraction:0,kind};
    detail.trust=next;detail.interactions++;detail.lastInteraction=minute;detail.kind=kind;
    detail.stage=relationshipStage(next);owner.relationshipDetails[key]=detail;
    owner.lifeHistory.socialEncounters++;
    const before=relationshipStage(previous),after=relationshipStage(next);
    if(before!==after)recordMemory(owner,{minute,kind:"relationship",importance:.78,text:"Mi vínculo con "+other.name+" cambió: ahora somos "+after+"."});
  }
  return nextA;
}

export function consolidateMemory(npc,day=1){
  initializeSociety(npc);
  const recent=npc.memory.slice(-12);
  const work=recent.filter(m=>m.kind==="work").length;
  const social=recent.filter(m=>m.kind==="social").length;
  if(work>=3)npc.longTermMemories.push({day,text:"He desarrollado experiencia y constancia en mi oficio.",importance:.7});
  if(social>=3)npc.longTermMemories.push({day,text:"He fortalecido mis vínculos con otras personas de la comunidad.",importance:.7});
  npc.longTermMemories=npc.longTermMemories.slice(-32);
  npc.lifeHistory.reflections++;
  return npc.longTermMemories;
}

export function preferredSocialPartner(npc,nearby){
  if(!nearby.length)return null;
  return [...nearby].sort((a,b)=>{
    const score=other=>{
      const trust=npc.relationships[other.id]??0;
      const detail=npc.relationshipDetails?.[other.id];
      const familiarity=Math.min(1,(detail?.interactions||0)/12);
      const recent=detail?.lastInteraction?Math.max(0,1-(Math.abs((npc.lastKnownMinute||0)-detail.lastInteraction)/1440)):0;
      const distance=Math.hypot((npc.x||0)-(other.x||0),(npc.z||0)-(other.z||0));
      const family=(npc.familyMembers||[]).includes(other.id)?1.15:0;
      return family+trust*2+familiarity*.22+recent*.12-distance*.006;
    };
    return score(b)-score(a);
  })[0];
}
