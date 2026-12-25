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
