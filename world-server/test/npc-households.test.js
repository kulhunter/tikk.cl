import test from "node:test";
import assert from "node:assert/strict";
import {createWorld,ensureHouseholds,tickHouseholds} from "../src/index.js";
import {preferredSocialPartner} from "../src/npc-society.js";

test("new worlds organize residents into persistent households",()=>{
  const world=createWorld(1);
  assert.equal(world.households.length,8);
  assert.equal(world.households.reduce((sum,household)=>sum+household.members.length,0),world.npcs.length);
  for(const household of world.households){
    assert.equal(household.members.length,3);
    for(const id of household.members){
      const npc=world.npcs.find(person=>person.id===id);
      assert.ok(npc);
      assert.equal(npc.householdId,household.id);
      assert.equal(npc.familyMembers.length,2);
      for(const relativeId of npc.familyMembers){
        assert.ok(npc.relationships[relativeId]>=.46);
        assert.equal(npc.relationshipDetails[relativeId].kind,"family");
      }
    }
  }
});

test("legacy worlds migrate to households exactly once",()=>{
  const world={day:4,minute:500,npcs:[
    {id:"a",x:0,z:0,homeX:0,homeZ:0,relationships:{}},
    {id:"b",x:8,z:4,homeX:8,homeZ:4,relationships:{}},
    {id:"c",x:12,z:8,homeX:12,homeZ:8,relationships:{}},
    {id:"d",x:30,z:20,homeX:30,homeZ:20,relationships:{}}
  ]};
  const first=ensureHouseholds(world);
  const snapshot=JSON.stringify(first);
  const second=ensureHouseholds(world);
  assert.equal(second.length,2);
  assert.equal(JSON.stringify(second),snapshot);
  assert.equal(world.npcs[0].familyMembers.length,2);
});

test("residents prefer a family member for social contact when available",()=>{
  const npc={id:"resident-a",x:0,z:0,familyMembers:["resident-family"],relationships:{"resident-family":.46,"resident-stranger":.9},relationshipDetails:{}};
  const family={id:"resident-family",x:18,z:0};
  const stranger={id:"resident-stranger",x:1,z:0};
  assert.equal(preferredSocialPartner(npc,[stranger,family]).id,family.id);
});

test("families return home and record an evening gathering once per day",()=>{
  const world=createWorld(1),household=world.households[0];
  const members=household.members.map(id=>world.npcs.find(npc=>npc.id===id));
  world.day=1;world.minute=18*60;
  members.forEach(npc=>{npc.x=household.homeX+80;npc.z=household.homeZ+40;});
  for(let i=0;i<120;i++){world.minute++;tickHouseholds(world);}
  assert.equal(household.lastGatheringDay,1);
  assert.ok(members.every(npc=>npc.activity==="En casa con la familia"));
  assert.ok(members.every(npc=>npc.memory.some(memory=>memory.kind==="family")));
  assert.ok(members[0].relationshipDetails[members[1].id].interactions>0);
  const memoryCount=members[0].memory.filter(memory=>memory.kind==="family").length;
  world.minute++;
  tickHouseholds(world);
  assert.equal(members[0].memory.filter(memory=>memory.kind==="family").length,memoryCount);
});
