import test from "node:test";
import assert from "node:assert/strict";
import {tickNPC} from "../src/npc-ai.js";
import {brainStatus} from "../src/npc-brain.js";
const makeNPC=()=>({id:"learning-resident",name:"Amalia",job:"AGRICULTOR",x:0,z:0,homeX:0,homeZ:0,workX:8,workZ:8,
  energy:70,hunger:20,mood:60,personality:"trabajador",skills:{agriculture:.2},relationships:{}});
test("cada NPC obtiene un cerebro neuronal local sin llamadas a servicios externos",()=>{
  const npc=makeNPC(),state={minute:8*60,day:1,seed:7,npcs:[npc]};
  tickNPC(npc,0,state);
  const status=brainStatus(npc);
  assert.equal(status.type,"local-neural-policy");
  assert.equal(status.tokenCalls,0);
  assert.equal(status.experiences,0);
});
test("el cerebro aprende de la consecuencia de una decisión en el siguiente ciclo",()=>{
  const npc=makeNPC(),state={minute:8*60,day:1,seed:7,npcs:[npc]};
  tickNPC(npc,0,state);
  state.minute++;
  tickNPC(npc,0,state);
  const status=brainStatus(npc);
  assert.ok(status.experiences>=1);
  assert.ok(status.updates>=1);
});
test("la política neuronal conserva sus parámetros al serializar el mundo",()=>{
  const npc=makeNPC(),state={minute:8*60,day:1,seed:7,npcs:[npc]};
  tickNPC(npc,0,state);
  const restored=JSON.parse(JSON.stringify(npc));
  assert.equal(restored.cognition.brain.version,1);
  assert.equal(restored.cognition.brain.w2.length,12*11);
});
