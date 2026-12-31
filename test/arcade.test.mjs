import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,play,tick} from '../src/arcade.js';
const chat=(comment,userId='ana')=>({type:'chat',userId,name:userId,comment});
test('team lock, individual cooldown, deduplication, finish and restart',()=>{
 const s=createGame('carrera',0);
 play(s,chat('rojo'),0);assert.equal(play(s,chat('TURBO'),100),false);
 play(s,chat('azul','dan'),100);play(s,chat('azul'),2010);assert.equal(s.citizens[0].team,0);
 const e={...chat('turbo'),id:'ana:1'};play(s,e,4100);assert.equal(play(s,e,6300),false);
 assert.ok(s.distance[0]>s.distance[1]);tick(s,60000);assert.equal(s.result,'ROJO gana');tick(s,67000);assert.equal(s.round,2);assert.equal(s.citizens.length,0)
});
test('penalties, saves and community bonus',()=>{
 const s=createGame('penales',0);play(s,chat('IZQ'),0,()=>0);assert.equal(s.goals,0);
 for(let i=1;i<=3;i++)play(s,{type:'like',count:10,userId:'ana'},3000*i);
 play(s,chat('IZQ'),10000,()=>0);assert.equal(s.goals,1);assert.equal(s.shield,0)
});
test('defense targets, impacts and defeat',()=>{
 const s=createGame('orbita',0);play(s,chat('1'),0,()=>0);assert.equal(s.citizens[0].score,1);tick(s,45000);assert.equal(s.lives,0);assert.equal(s.result,'Estación perdida')
});
test('gifts and follows do not start or score a match',()=>{
 for(const g of ['penales','orbita','carrera']){
 const s=createGame(g,0);for(const type of ['gift','follow'])play(s,{userId:'a',type},0);
 assert.equal(s.phase,'waiting');assert.equal(s.gifts,1);assert.equal(s.citizens[0].score,0)}
});
