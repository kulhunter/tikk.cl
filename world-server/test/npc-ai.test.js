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
  assert.equal(npc.goal,"eat");
  assert.equal(npc.cognition.decisions,1);
  assert.equal(npc.memory.at(-1).kind,"decision");
  assert.match(npc.lastDecision.reason,/hambre/);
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
  assert.equal(trust,.012);
  assert.equal(b.relationships.a,.012);
  assert.equal(a.relationshipDetails.b.interactions,1);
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
\n
test("la sed crítica puede interrumpir otros planes",()=>{
  const npc=resident({hunger:10,energy:80});
  npc.needs={food:10,thirst:98,rest:20,belonging:20,curiosity:20};
  const result=think(npc,10,0);
  assert.equal(result.chosen.id,"drink");
});
