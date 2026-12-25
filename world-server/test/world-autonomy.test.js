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

test("agua, cultivos y bosque recuperan existencias durante el tiempo simulado",()=>{
  const start=1_800_000_000_000,world=createWorld(start);
  world.npcs=[];
  const well=world.locations.find(x=>x.kind==="well");
  const farm=world.locations.find(x=>x.kind==="farm");
  const forest=world.locations.find(x=>x.kind==="forest");
  well.stock.water=100;farm.stock.food=100;forest.stock.wood=100;
  advance(world,start+60*60_000);
  assert.ok(well.stock.water>100);
  assert.ok(farm.stock.food>100);
  assert.ok(forest.stock.wood>100);
});
