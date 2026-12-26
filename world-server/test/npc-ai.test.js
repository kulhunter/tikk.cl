import test from "node:test";
import assert from "node:assert/strict";
import { think, tickNPC } from "../src/npc-ai.js";

function resident(overrides={}) {
  return {id:"r1",name:"Amalia",job:"AGRICULTOR",x:0,z:0,homeX:0,homeZ:0,workX:10,workZ:10,
    energy:70,hunger:20,mood:65,personality:"curioso",skills:{agriculture:.2},relationships:{},...overrides};
}
test("delibera entre necesidades y explica la intención elegida",()=>{
  const npc=resident({hunger:96,energy:80});
  const result=think(npc,10,0);
  assert.equal(result.chosen.id,"eat");
  assert.match(result.reason,/hambre/);
  assert.equal(result.alternatives.length,3);
});
test("mantiene un plan si las alternativas apenas cambian",()=>{
  const npc=resident({cognition:{decisions:1,plan:{goal:"work"}}});
  const result=think(npc,10,0);
  assert.equal(result.chosen.id,"work");
});
test("prioriza descansar durante la noche cuando la energía es crítica",()=>{
  const npc=resident({energy:8});
  const result=think(npc,23,0);
  assert.equal(result.chosen.id,"rest");
});
test("guarda decisiones como recuerdos episódicos persistentes",()=>{
  const npc=resident({hunger:98});
  const state={minute:600,day:1,seed:42,npcs:[npc]};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,"gather_food");
  assert.equal(npc.cognition.decisions,1);
  assert.equal(npc.memory.at(-1).kind,"decision");
  assert.match(npc.lastDecision.reason,/alimentos/);
});
test("el trabajo mejora una habilidad y produce un plan explícito",()=>{
  const npc=resident({personality:"trabajador"});
  const state={minute:9*60,day:1,seed:42,npcs:[npc]};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,"work");
  assert.equal(npc.cognition.plan.activity,"Trabajando");
  assert.ok(npc.skills.agriculture>.2);
});


import {recordMemory,formRelationship,consolidateMemory,evolveNeeds} from "../src/npc-society.js";

test("la sociedad conserva recuerdos y compacta experiencias antiguas",()=>{
  const npc=resident();
  for(let i=0;i<55;i++)recordMemory(npc,{minute:i,day:1,kind:i%2?"work":"social",text:"Experiencia "+i,importance:.5});
  assert.ok(npc.memory.length<=48);
  assert.ok(npc.longTermMemories.length>0);
  assert.ok(npc.memories.length<=12);
});
test("las relaciones son recíprocas y registran interacciones",()=>{
  const a=resident({id:"a"}),b=resident({id:"b",name:"Benjamín"});
  const trust=formRelationship(a,b,"help",90);
  assert.equal(trust,.018);
  assert.equal(b.relationships.a,.018);
  assert.equal(a.relationshipDetails.b.interactions,1);
});

test("un encuentro social se registra una sola vez por pareja y respeta el enfriamiento",()=>{
  const a=resident({id:"resident-1",x:0,z:0,relationships:{"resident-2":-.5}});
  const b=resident({id:"resident-2",name:"Benjamín",x:1,z:1,relationships:{"resident-1":-.5}});
  const state={minute:630,day:1,seed:42,npcs:[a,b],events:[]};
  tickNPC(a,0,state);tickNPC(b,1,state);
  assert.equal(a.relationshipDetails["resident-2"].interactions,1);
  assert.equal(b.relationshipDetails["resident-1"].interactions,1);
  assert.equal(a.lifeHistory.socialEncounters,1);
  assert.equal(b.lifeHistory.socialEncounters,1);
  assert.equal(state.events.length,1);
  state.minute+=30;tickNPC(a,0,state);tickNPC(b,1,state);
  assert.equal(a.relationshipDetails["resident-2"].interactions,1);
});

test("las necesidades de sed y hambre evolucionan con el tiempo",()=>{
  const npc=resident();
  npc.needs={food:30,thirst:40,rest:20};
  evolveNeeds(npc);
  assert.ok(npc.needs.food>30);
  assert.ok(npc.needs.thirst>40);
  assert.equal(npc.hunger,npc.needs.food);
});
test("la reflexión consolida patrones de trabajo",()=>{
  const npc=resident();
  npc.memory=[{kind:"work"},{kind:"work"},{kind:"work"}];
  consolidateMemory(npc,2);
  assert.ok(npc.longTermMemories.some(m=>m.text.includes("oficio")));
});


test("la sed crítica puede interrumpir otros planes",()=>{
  const npc=resident({hunger:10,energy:80});
  npc.needs={food:10,thirst:98,rest:20,belonging:20,curiosity:20};
  const state={minute:600,day:1,seed:42,npcs:[npc]};
  const result=think(npc,10,0,state);
  assert.equal(result.chosen.id,"fetch_water");
});

import {ensureWorldLocations,perceiveWorld,worldActionOptions,resolveWorldAction} from "../src/npc-world.js";
test("los NPC perciben solo lugares dentro de su radio",()=>{
  const npc=resident({x:0,z:0}),state={minute:100,npcs:[npc]};
  const seen=perceiveWorld(npc,state,10);
  assert.ok(seen.locations.some(x=>x.kind==="well"));
  assert.ok(!seen.locations.some(x=>x.kind==="forest"));
});
test("un NPC sediento elige un pozo que realmente tiene agua",()=>{
  const npc=resident({x:0,z:0});
  npc.needs={food:10,thirst:90,rest:20,belonging:20,curiosity:20};
  const state={minute:100,seed:42,npcs:[npc]};
  const choice=worldActionOptions(npc,state).find(x=>x.id==="fetch_water");
  assert.ok(choice);
  assert.equal(choice.locationId,"well-central");
});
test("las acciones consumen recursos y cambian el estado del mundo",()=>{
  const npc=resident({x:0,z:0}),state={minute:100,npcs:[npc]};
  npc.job="CARPINTERO";const woodAction=worldActionOptions(npc,state).find(x=>x.id==="gather_wood");
  assert.ok(woodAction);
  npc.x=24;npc.z=12;
  const before=state.locations.find(x=>x.id==="forest-east").stock.wood;
  const result=resolveWorldAction(npc,state,woodAction);
  assert.ok(result);
  assert.equal(state.locations.find(x=>x.id==="forest-east").stock.wood,before-8);
  assert.equal(npc.inventory.wood,8);
});
test("el NPC se desplaza hacia un recurso percibido antes de usarlo",()=>{
  const npc=resident({x:0,z:0,job:"CARPINTERO",energy:100,hunger:10}),state={minute:23*60,day:1,seed:42,npcs:[npc]};
  npc.needs={food:10,thirst:10,rest:0,belonging:20,curiosity:20};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,"gather_wood");
  assert.ok(npc.x>0&&npc.z>0);
});

test("un NPC hambriento busca alimento real si no tiene comida en inventario",()=>{
  const npc=resident({hunger:98,energy:80,x:0,z:0});
  const state={minute:600,day:1,seed:42,npcs:[npc]};
  const result=think(npc,10,0,state);
  assert.equal(result.chosen.id,"gather_food");
});

test("el refugio comunitario solo se completa al reunir todos sus materiales",()=>{
  const npc=resident({x:8,z:8});
  npc.inventory={food:0,water:0,wood:48,tools:16};
  const state={minute:100,day:1,npcs:[npc],events:[]};
  const project=ensureWorldLocations(state).find(x=>x.id==="community-shelter");
  for(let i=0;i<24;i++)resolveWorldAction(npc,state,{locationId:project.id,resource:"project_wood"});
  assert.equal(project.stock.wood,48);
  assert.equal(project.completed,false);
  for(let i=0;i<16;i++)resolveWorldAction(npc,state,{locationId:project.id,resource:"project_tools"});
  assert.equal(project.completed,true);
  assert.equal(project.stock.tools,16);
  assert.equal(state.events.length,1);
});

test("un NPC sediento busca agua real si no tiene agua en inventario",()=>{
  const npc=resident({hunger:10,energy:80,x:0,z:0});
  npc.needs={food:10,thirst:98,rest:20,belonging:20,curiosity:20};
  const state={minute:600,day:1,seed:42,npcs:[npc]};
  const result=think(npc,10,0,state);
  assert.equal(result.chosen.id,"fetch_water");
});

test("una decisión LLM individual prevalece sobre la política neuronal mientras no expire",()=>{
  const npc=resident({personality:"trabajador"});
  const state={minute:600,day:1,seed:42,npcs:[npc],locations:[]};
  const baseline=think(npc,10,0,state);
  const alternative=baseline.ranked.find(action=>action.id!==baseline.chosen.id);
  assert.ok(alternative);
  npc.llmDecision={action:alternative.id,reason:"Quiero hacerlo por una razón personal.",expiresAtMinute:615,counted:false};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,alternative.id);
  assert.equal(npc.cognition.llmDecisions,1);
  assert.ok(npc.memory.some(memory=>memory.text.includes("mente local")));
});

test("una decisión LLM caducada vuelve al cerebro neuronal individual",()=>{
  const npc=resident({personality:"trabajador"});
  const state={minute:600,day:1,seed:42,npcs:[npc],locations:[]};
  const baseline=think(npc,10,0,state);
  const expired=baseline.ranked.find(action=>action.id!==baseline.chosen.id);
  npc.llmDecision={action:expired.id,reason:"Decisión antigua.",expiresAtMinute:599,counted:false};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,baseline.chosen.id);
  assert.equal(npc.cognition.llmDecisions||0,0);
});
