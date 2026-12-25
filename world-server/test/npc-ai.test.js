import test from "node:test";
import assert from "node:assert/strict";
import {tickNPC} from "../src/npc-ai.js";
function resident(overrides={}) {
  return {id:"a",name:"Amalia",job:"AGRICULTOR",x:0,z:0,homeX:0,homeZ:0,workX:10,workZ:10,energy:90,hunger:10,mood:70,skills:{agriculture:.2,craft:.2,trade:.2,nature:.2,engineering:.2,cooking:.2},relationships:{},memories:[],activity:"Paseando",personality:"trabajador",...overrides};
}
test("elige trabajar durante la jornada cuando las necesidades están cubiertas",()=>{
  const npc=resident(),state={minute:9*60,seed:42,npcs:[npc]};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,"work");
  assert.equal(npc.activity,"Trabajando");
  assert.ok(npc.skills.agriculture>.2);
  assert.ok(Number.isFinite(npc.x)&&Number.isFinite(npc.z));
});
test("prioriza dormir por la noche cuando la energía está baja",()=>{
  const npc=resident({energy:8}),state={minute:23*60,seed:42,npcs:[npc]};
  tickNPC(npc,0,state);
  assert.equal(npc.goal,"sleep");
  assert.ok(npc.energy>8);
});
test("registra decisiones y memoria cuando cambia de actividad",()=>{
  const npc=resident(),state={minute:9*60,seed:42,npcs:[npc]};
  tickNPC(npc,0,state);
  assert.equal(npc.lastDecision.goal,"work");
  assert.match(npc.memories[0],/Decidí trabajando/);
});
