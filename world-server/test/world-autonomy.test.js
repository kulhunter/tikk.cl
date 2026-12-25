import test from "node:test";
import assert from "node:assert/strict";
import {advance,createWorld} from "../src/index.js";
test("el mundo avanza por reloj propio aunque no haya visitas",()=>{
  const start=1_800_000_000_000,world=createWorld(start);
  const initialMinute=world.minute,initialVisits=world.stats.playerVisits||0;
  advance(world,start+5*60_000);
  assert.equal(world.minute,initialMinute+5);
  assert.equal(world.stats.simulatedMinutes,5);
  assert.equal(world.stats.playerVisits||0,initialVisits);
});
test("un retraso se recupera en ciclos acotados sin requerir jugadores",()=>{
  const start=1_800_000_000_000,world=createWorld(start);
  advance(world,start+180*60_000);
  assert.equal(world.stats.simulatedMinutes,60);
  advance(world,start+180*60_000);
  assert.equal(world.stats.simulatedMinutes,120);
});
