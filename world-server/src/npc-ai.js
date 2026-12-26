import {initializeSociety,recordMemory,evolveNeeds,formRelationship,consolidateMemory,preferredSocialPartner} from "./npc-society.js";
import {brainFeatures,neuralActionScores,learnFromOutcome,rememberBrainChoice} from "./npc-brain.js";
import {ensureWorldLocations,perceiveWorld,worldActionOptions,resolveWorldAction} from "./npc-world.js";
import {buildCognitiveContext,reflectOnLife} from "./npc-cognition.js";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const SKILL_BY_JOB={AGRICULTOR:"agriculture",CARPINTERO:"craft",COMERCIANTE:"trade",GUARDABOSQUES:"nature",MECÁNICA:"engineering",COCINERO:"cooking"};
const distance=(a,b)=>Math.hypot((a.x||0)-(b.x||0),(a.z||0)-(b.z||0));
const PERSONALITY={curioso:{exploration:1.35,social:.9,risk:1.1},prudente:{exploration:.65,social:.9,risk:.55},sociable:{exploration:.85,social:1.45,risk:.9},trabajador:{exploration:.8,social:.8,risk:.8}};
function ensureMind(npc){
  npc.needs=npc.needs||{food:npc.hunger??20,rest:100-(npc.energy??70),belonging:35,curiosity:35,safety:15};
  npc.beliefs=npc.beliefs||{home:"Un lugar seguro al que puedo volver.",community:"Hay otras personas con quienes puedo cooperar."};
  npc.longTermGoals=npc.longTermGoals||["mantenerme sano","mejorar en mi oficio","construir vínculos con la comunidad"];
  npc.memory=npc.memory||[];npc.cognition=npc.cognition||{decisions:0,plan:null,lastReflection:null};
  npc.relationships=npc.relationships||{};npc.inventory=npc.inventory||{food:0,water:0,wood:0};
  initializeSociety(npc);return npc;
}
function scoreActions(npc,hour,nearby,state){
  const p=PERSONALITY[npc.personality]||PERSONALITY.prudente,workHours=(hour>=8&&hour<12)||(hour>=13&&hour<18),night=hour>=22||hour<6;
  const hunger=clamp(npc.hunger||0,0,100),thirst=clamp(npc.needs.thirst||0,0,100),fatigue=100-clamp(npc.energy||0,0,100);
  const socialNeed=clamp(npc.needs.belonging||0,0,100),curiosity=clamp(npc.needs.curiosity||0,0,100),workSkill=npc.skills?.[SKILL_BY_JOB[npc.job]]||0;
  const candidates=[
    {id:"rest",score:(night?32:0)+fatigue*1.15+(npc.energy<25?28:0),activity:"Descansando",target:"home",reason:"necesito recuperar energía"},
    ...(!state||npc.inventory?.food>0?[{id:"eat",score:hunger*1.12+(hunger>70?24:0),activity:"Comiendo",target:"home",reason:"tengo hambre"}]:[]),
    ...(!state||npc.inventory?.water>0?[{id:"drink",score:thirst*1.16+(thirst>70?24:0),activity:"Bebiendo",target:"home",reason:"tengo sed"}]:[]),
    {id:"work",score:(workHours?37:8)+workSkill*12+(npc.job?8:0)-(fatigue>75?25:0),activity:"Trabajando",target:"work",reason:"quiero cumplir con mi oficio"},
    {id:"socialize",score:socialNeed*.72+Math.min(nearby,3)*9*p.social+(npc.mood<25?-12:0),activity:"Socializando",target:"social",reason:"necesito compañía"},
    {id:"explore",score:curiosity*.68+(hour>=6&&hour<20?14:0)*p.exploration,activity:"Explorando",target:"wander",reason:"quiero conocer algo nuevo"},
    {id:"maintain",score:Math.max(0,40-(npc.mood||50))*.45+(npc.personality==="prudente"?7:0),activity:"Organizando mis cosas",target:"home",reason:"quiero ordenar mi entorno"}
  ];
  if(state){
    const perception=perceiveWorld(npc,state);
    candidates.push(...worldActionOptions(npc,state,perception));
  }
  return candidates.sort((a,b)=>b.score-a.score);
}
/** Deliberation compares motives, nearby affordances and the current plan. */
export function think(npc,hour,nearby=0,state=null){
  ensureMind(npc);learnFromOutcome(npc);const features=brainFeatures(npc,hour,nearby,state);const neural=neuralActionScores(npc,features);const ranked=scoreActions(npc,hour,nearby,state);for(const action of ranked)action.score+=neural[action.id]||0;const current=npc.cognition.plan;
  const currentScore=ranked.find(a=>a.id===current?.goal)?.score??-Infinity,best=ranked[0];
  const chosen=current&&currentScore>=best.score-8?ranked.find(a=>a.id===current.goal):best;
  const alternatives=ranked.slice(0,3).map(a=>({goal:a.id,score:Math.round(a.score*100)/100}));
  const context=buildCognitiveContext(npc,{goal:chosen.id,reason:chosen.reason},npc.lastKnownMinute||0);
  return {chosen,ranked,features,context,reason:chosen.reason,alternatives};
}
function remember(npc,entry){recordMemory(npc,entry);}
export function tickNPC(npc,index,state){
  ensureMind(npc);ensureWorldLocations(state);
  const minute=state.minute,hour=Math.floor((minute%1440)/60),others=state.npcs.filter(other=>other.id!==npc.id&&distance(npc,other)<24);
  const decision=think(npc,hour,others.length,state),llm=npc.llmDecision&&npc.llmDecision.expiresAtMinute>=minute?npc.llmDecision:null,llmChoice=llm?decision.ranked.find(action=>action.id===llm.action):null,chosen=llmChoice?{...llmChoice,reason:llm.reason||llmChoice.reason}:decision.chosen,old=npc.activity;
  if(llmChoice){
    decision.reason=chosen.reason;
    if(!llm.counted){
      llm.counted=true;npc.cognition.llmDecisions=(npc.cognition.llmDecisions||0)+1;
      remember(npc,{minute,day:state.day,kind:"decision",importance:.72,text:"Mi mente local decidió "+chosen.activity.toLowerCase()+" porque "+chosen.reason+"."});
    }
  }
  rememberBrainChoice(npc,decision.features,chosen.id);
  npc.goal=chosen.id;npc.activity=chosen.activity;evolveNeeds(npc);
  const r=(((state.seed+minute*97+index*7919)*1664525+1013904223)>>>0)/4294967296;
  let tx=npc.x||0,tz=npc.z||0;
  if(chosen.target==="home"){
    tx=npc.homeX;tz=npc.homeZ;
    if(chosen.id==="rest"){npc.energy=clamp((npc.energy||0)+.22,0,100);npc.needs.rest=clamp(npc.needs.rest-.22,0,100);}
    if(chosen.id==="eat"){npc.hunger=clamp(npc.hunger-.8,0,100);npc.needs.food=npc.hunger;}
    if(chosen.id==="drink"){npc.needs.thirst=clamp(npc.needs.thirst-.8,0,100);}
  }else if(chosen.target==="work"){
    tx=npc.workX;tz=npc.workZ;npc.energy=clamp((npc.energy||0)-.055,0,100);
    const skill=SKILL_BY_JOB[npc.job];if(skill)npc.skills[skill]=clamp((npc.skills[skill]||0)+.00015,0,1);
  }else if(chosen.target==="location"){
    const location=state.locations?.find(item=>item.id===chosen.locationId);
    if(location){tx=location.x;tz=location.z;if(distance(npc,location)<3.5&&minute-(npc.lastWorldActionMinute??-100)>=10){
      const result=resolveWorldAction(npc,state,chosen);
      if(result){npc.lastWorldActionMinute=minute;remember(npc,{minute,day:state.day,kind:chosen.id.startsWith("deliver_project")?"community-project":"world-action",importance:.78,text:result.memory});}
    }}
  }else if(chosen.target==="social"){
    const friend=preferredSocialPartner(npc,others);tx=friend?friend.x:npc.homeX+(r-.5)*12;tz=friend?friend.z:npc.homeZ+(r-.5)*12;
    npc.energy=clamp((npc.energy||0)-.018,0,100);npc.mood=clamp((npc.mood||50)+.035,0,100);npc.needs.belonging=clamp(npc.needs.belonging-.08,0,100);
  }else{
    tx=npc.homeX+(r-.5)*36;tz=npc.homeZ+(r-.5)*36;npc.energy=clamp((npc.energy||0)-.025,0,100);npc.needs.curiosity=clamp(npc.needs.curiosity-.045,0,100);
  }
  const factor=chosen.target==="social"?.018:chosen.target==="wander"?.012:chosen.target==="location"?.12:.035;
  npc.x+=(tx-npc.x)*factor;npc.z+=(tz-npc.z)*factor;
  npc.mood=clamp((npc.mood||50)+(npc.hunger>82?-.09:.012)+(npc.energy<12?-.07:0),0,100);
  if(others.length&&minute%30===0){
    // A pair cannot generate two encounters in the same tick or repeat endlessly.
    // The reciprocal timestamp is written to both minds by formRelationship.
    const eligible=others.filter(person=>minute-(npc.relationshipDetails?.[person.id]?.lastInteraction??-180)>=180);
    const friend=preferredSocialPartner(npc,eligible);
    if(friend){
      const trust=npc.relationships[friend.id]??0;
      // A strained relationship may still produce a normal conversation; conflict is not automatic.
      const isFamily=(npc.familyMembers||[]).includes(friend.id),encounterKind=trust<-.25&&r<.18?"conflict":isFamily?"family":"conversation";
      formRelationship(npc,friend,encounterKind,minute);
      npc.needs.belonging=clamp(npc.needs.belonging-.08,0,100);
      friend.needs=friend.needs||{};
      friend.needs.belonging=clamp((friend.needs.belonging??35)-.04,0,100);
      remember(npc,{minute,day:state.day,kind:"social",importance:.58,text:encounterKind==="conflict"?"Tuve una discusión con "+friend.name+".":encounterKind==="family"?"Pasé tiempo con mi familia, junto a "+friend.name+".":"Compartí un momento con "+friend.name+"; nuestro vínculo es "+(npc.relationshipDetails[friend.id]?.stage||"nuevo")+"."});
      remember(friend,{minute,day:state.day,kind:"social",importance:.52,text:"Me encontré con "+npc.name+" en el valle."});
      if(Array.isArray(state.events)){
        const text=encounterKind==="conflict"?npc.name+" y "+friend.name+" tuvieron un desacuerdo.":encounterKind==="family"?npc.name+" pasó tiempo con su familiar "+friend.name+".":npc.name+" y "+friend.name+" compartieron un encuentro.";
        state.events.push({minute,day:state.day,text});
        if(state.events.length>40)state.events.shift();
      }
      npc.lastKnownMinute=minute;friend.lastKnownMinute=minute;
    }
  }
  const changed=old!==npc.activity||npc.cognition.plan?.goal!==chosen.id;
  if(changed){npc.cognition.plan={goal:chosen.id,activity:chosen.activity,startedAt:minute,reason:decision.reason};npc.cognition.decisions++;npc.lastDecision={minute,goal:chosen.id,reason:decision.reason,alternatives:decision.alternatives};remember(npc,{minute,day:state.day,kind:"decision",importance:.65,text:"Decidí "+chosen.activity.toLowerCase()+" porque "+decision.reason+"."});}
  if(minute%360===0){consolidateMemory(npc,state.day);const reflection=reflectOnLife(npc,state.day,minute);npc.cognition.lastReflection=reflection.text;const skill=SKILL_BY_JOB[npc.job];if(skill&&chosen.id==="work"){npc.skills[skill]=clamp((npc.skills[skill]||0)+.002,0,1);npc.cognition.lastReflection="Mi oficio mejora con la práctica.";remember(npc,{minute,day:state.day,kind:"reflection",importance:.55,text:"Hoy practiqué "+npc.job.toLowerCase()+" y siento que estoy mejorando."});}}
}
