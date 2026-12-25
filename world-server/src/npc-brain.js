// Token-free NPC cognition: a tiny online-trained neural policy.
// Runs on the Worker CPU. No model API, API key, or inference billing.
// It learns action preferences from each resident's own outcomes.
const ACTIONS=["rest","eat","drink","work","socialize","explore","maintain","fetch_water","gather_food","gather_wood","collect_tools"];
const INPUTS=10, HIDDEN=12, RATE=.018;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function seed(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function randomFactory(value){let s=value||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967295;};}
function ensure(npc){
  npc.cognition=npc.cognition||{};
  let brain=npc.cognition.brain;
  if(!brain||brain.version!==1||!Array.isArray(brain.w1)||!Array.isArray(brain.w2)){
    const rnd=randomFactory(seed(npc.id||npc.name||"resident"));
    brain={version:1,w1:Array.from({length:INPUTS*HIDDEN},()=>((rnd()*2)-1)*.11),
      b1:Array(HIDDEN).fill(0),w2:Array.from({length:HIDDEN*ACTIONS.length},()=>((rnd()*2)-1)*.08),
      b2:Array(ACTIONS.length).fill(0),baseline:0,experiences:0,updates:0,pending:null};
    npc.cognition.brain=brain;
  }
  return brain;
}
export function brainFeatures(npc,hour,nearby,state){
  const n=npc.needs||{};
  const skill=npc.skills?.[({AGRICULTOR:"agriculture",CARPINTERO:"craft",COMERCIANTE:"trade",GUARDABOSQUES:"nature",MECÁNICA:"engineering",COCINERO:"cooking"})[npc.job]]||0;
  const day=hour>=6&&hour<21?1:0;
  const resources=state?.locations?.length?1:0;
  return [
    clamp((n.food??npc.hunger??20)/100,0,1),
    clamp((n.thirst??20)/100,0,1),
    clamp((100-(npc.energy??70))/100,0,1),
    clamp((n.belonging??35)/100,0,1),
    clamp((n.curiosity??35)/100,0,1),
    clamp((n.safety??15)/100,0,1),
    day,
    clamp(nearby/6,0,1),
    clamp(skill,0,1),
    resources
  ];
}
function forward(brain,features){
  const hidden=Array.from({length:HIDDEN},(_,h)=>{
    let sum=brain.b1[h]||0;
    for(let i=0;i<INPUTS;i++)sum+=features[i]*(brain.w1[i*HIDDEN+h]||0);
    return Math.tanh(sum);
  });
  const logits=ACTIONS.map((_,a)=>{
    let sum=brain.b2[a]||0;
    for(let h=0;h<HIDDEN;h++)sum+=hidden[h]*(brain.w2[h*ACTIONS.length+a]||0);
    return sum;
  });
  return {hidden,logits};
}
export function neuralActionScores(npc,features){
  const brain=ensure(npc),{logits}=forward(brain,features);
  const mean=logits.reduce((a,b)=>a+b,0)/logits.length;
  return Object.fromEntries(ACTIONS.map((action,i)=>[action,clamp((logits[i]-mean)*8,-4,4)]));
}
export function learnFromOutcome(npc){
  const brain=ensure(npc),pending=brain.pending;
  if(!pending)return 0;
  const n=npc.needs||{};
  const before=pending.needs||{};
  const reward=clamp(
    ((before.food??0)-(n.food??npc.hunger??0))*.012+
    ((before.thirst??0)-(n.thirst??0))*.012+
    ((npc.energy??0)-(pending.energy??0))*.009+
    ((npc.mood??50)-(pending.mood??50))*.006+
    ((npc.skills?.[pending.skill]??0)-(pending.skillValue??0))*180,
    -1,1
  );
  const actionIndex=ACTIONS.indexOf(pending.action);
  if(actionIndex>=0){
    const advantage=clamp(reward-brain.baseline,-1,1);
    for(let h=0;h<HIDDEN;h++){
      const at=h*ACTIONS.length+actionIndex;
      brain.w2[at]=clamp(brain.w2[at]+RATE*advantage*pending.hidden[h],-2,2);
    }
    brain.b2[actionIndex]=clamp(brain.b2[actionIndex]+RATE*advantage,-2,2);
    brain.baseline=brain.baseline*.96+reward*.04;
    brain.updates++;
  }
  brain.experiences++;
  brain.pending=null;
  return reward;
}
export function rememberBrainChoice(npc,features,action){
  const brain=ensure(npc),{hidden}=forward(brain,features);
  const skill=({AGRICULTOR:"agriculture",CARPINTERO:"craft",COMERCIANTE:"trade",GUARDABOSQUES:"nature",MECÁNICA:"engineering",COCINERO:"cooking"})[npc.job];
  brain.pending={action,hidden,needs:{...(npc.needs||{}),food:npc.needs?.food??npc.hunger??0},
    energy:npc.energy??0,mood:npc.mood??50,skill,skillValue:npc.skills?.[skill]??0};
}
export function brainStatus(npc){
  const b=ensure(npc);
  return {type:"local-neural-policy",experiences:b.experiences,updates:b.updates,baseline:Number(b.baseline.toFixed(3)),tokenCalls:0};
}
