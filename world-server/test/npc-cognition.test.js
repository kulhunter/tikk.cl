import test from "node:test";
import assert from "node:assert/strict";
import {buildCognitiveContext,cognitionStatus,initializeNPCIdentity,reflectOnLife,retrieveMemories} from "../src/npc-cognition.js";
function resident(){return {id:"npc-1",name:"Amalia",job:"CARPINTERO",needs:{food:20,thirst:15,belonging:70,curiosity:40,safety:10},
 memory:[{day:1,minute:100,kind:"work",text:"Practiqué carpintería y mejoré mi oficio.",importance:.7},
 {day:1,minute:200,kind:"social",text:"Compartí un momento con Diego y fortalecí nuestro vínculo.",importance:.6},
 {day:1,minute:300,kind:"work",text:"Trabajé en el taller y fabriqué una mesa.",importance:.7},
 {day:1,minute:400,kind:"social",text:"Ayudé a una vecina y cooperé con la comunidad.",importance:.8},
 {day:1,minute:450,kind:"help",text:"Cooperé con Diego para reparar el refugio.",importance:.82}],
 longTermMemories:[],longTermGoals:["mantenerme sano"],beliefs:{},cognition:{}};}
test("memory retrieval ranks relevant experiences",()=>{const npc=resident();const recalled=retrieveMemories(npc,"carpintería oficio",500,3);assert.ok(recalled.length>0);assert.ok(recalled.some(memory=>/carpintería|oficio/i.test(memory.text)));});
test("offline reflection updates beliefs and personal goals",()=>{const npc=resident();const reflection=reflectOnLife(npc,2,600);assert.ok(reflection.text.length>0);assert.equal(npc.beliefs.community,"La cooperación puede mejorar la vida de todos.");assert.ok(npc.longTermGoals.some(goal=>goal.includes("fortalecer una relación")));assert.equal(cognitionStatus(npc).llmCalls,0);assert.equal(cognitionStatus(npc).externalDependencies,0);});
test("each decision builds a private memory context",()=>{const npc=resident();const context=buildCognitiveContext(npc,{goal:"socialize",reason:"necesito compañía"},500);assert.ok(context.memories.length>0);assert.equal(npc.cognition.lastRecall.items.length,context.memories.length);});

test("each NPC receives a persistent individual identity and origin memory",()=>{
 const npc=resident();const first=initializeNPCIdentity(npc);const again=initializeNPCIdentity(npc);
 assert.equal(first,again);assert.ok(first.values.length>=3);assert.ok(first.knowledge.length>=4);
 assert.equal(typeof npc.memory[0],"object");assert.equal(npc.memory[0].kind,"work");
});

test("cognition status reports the active local LLM runtime and decisions",()=>{
 const status=cognitionStatus({memory:[],longTermMemories:[],cognition:{llmCalls:4,llmDecisions:3,llmModel:"Qwen2.5-1.5B-Instruct-Q4_K_M"}});
 assert.equal(status.mode,"local-llm-hybrid");
 assert.equal(status.llmCalls,4);
 assert.equal(status.llmDecisions,3);
 assert.equal(status.llmModel,"Qwen2.5-1.5B-Instruct-Q4_K_M");
});
