import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize} from '../server/adapter.mjs';
import {newWorld,applyEvent,tickWorld,restore,ROUND_MS,leaderboard,demoWorld} from '../src/engine.js';
const raw=(handle,id='10000000000000001',nick='Dan',msg='123')=>({user:{displayId:handle,userId:id,nickname:nick},common:{msgId:msg},actionId:1});
const ev=(type,user,extra={})=>({type,userId:'demo:'+user,name:user,...extra});
test('member JOINED creates an independent participant; leaves/moderator events ignored',()=>{
 const s=newWorld(),n=Date.now();for(const handle of ['nico.cl','luna.cl','pablo.cl'])assert.ok(applyEvent(s,normalize('member',raw(handle)),n));
 assert.deepEqual(s.citizens.map(x=>x.name),['nico.cl','luna.cl','pablo.cl']);
 assert.equal(s.citizens.length,3);assert.equal(normalize('member',{...raw('other'),actionId:2}),null);
});
test('same display nickname or even same upstream numeric ID cannot merge different handles',()=>{
 const s=newWorld(),n=Date.now();
 const a=normalize('like',{...raw('first'),count:10}),b=normalize('like',{...raw('second'),count:25});
 applyEvent(s,a,n);applyEvent(s,b,n);assert.equal(s.citizens.length,2);assert.deepEqual(s.citizens.map(p=>p.likes),[10,25]);assert.equal(s.likes,35);
 assert.equal(applyEvent(s,a,n+5),false);assert.equal(normalize('member',raw('', '0')),null);
 const ambiguous=normalize('like',{...raw(''),count:20});assert.equal(applyEvent(s,ambiguous,n+100),false);
});
test('numeric-only member later obtains a handle without creating duplicate',()=>{
 const s=newWorld(),n=Date.now();applyEvent(s,normalize('member',raw('')),n);
 applyEvent(s,normalize('chat',{...raw('real.viewer'),content:'hola!'}),n+2);
 assert.equal(s.citizens.length,1);assert.equal(s.citizens[0].name,'real.viewer');
 applyEvent(s,normalize('like',{...raw('', '10000000000000001','Dan','124'),count:8}),n+3);assert.equal(s.citizens[0].likes,8);
});
test('unsafe numeric identifiers and missing identity are ignored, not merged',()=>{
 assert.equal(normalize('member',{user:{nickname:'Dan',userId:9007199254740996},actionId:1}),null);
 assert.equal(normalize('chat',{user:{nickname:'Dan'},content:'hola'}),null);
});
test('any first comment joins; free commands choose team and territory',()=>{
 const s=newWorld(),n=10000;applyEvent(s,ev('chat','a',{comment:'Hola mundo'}),n);assert.equal(s.citizens.length,1);assert.equal(s.round.phase,'active');
 applyEvent(s,ev('chat','a',{comment:'ÁMBAR'}),n+10);assert.equal(s.citizens[0].team,'ambar');
 applyEvent(s,ev('chat','a',{comment:'RADAR'}),n+4000);assert.equal(s.citizens[0].target,'radar');assert.equal(s.sectors[0].control,-8);
 applyEvent(s,ev('chat','a',{comment:'AVANZAR'}),n+4100);assert.equal(s.sectors[0].control,-8);
});
test('gift streak only at end; gift gives no advantage',()=>{
 const msg={...raw('a'),gift:{name:'Rose',type:1},repeatCount:4,repeatEnd:false};
 assert.equal(normalize('gift',msg),null);const s=newWorld();const n=Date.now();
 applyEvent(s,normalize('member',raw('a')),n);const p=s.citizens[0],score=p.score;
 applyEvent(s,normalize('gift',{...msg,repeatEnd:true}),n+1);assert.equal(s.gifts,4);assert.equal(p.score,score);assert.equal(s.effect.kind,'festival');assert.ok(s.sectors.every(z=>z.control===0));
});
test('contest captures a territory, scores only owned sectors and resolves timed rounds',()=>{
 const s=newWorld(),n=100000;applyEvent(s,ev('chat','a',{comment:'azul'}),n);
 for(let i=1;i<=5;i++)applyEvent(s,ev('chat','a',{comment:'RADAR'}),n+4000*i);
 assert.equal(s.sectors[0].owner,'azul');tickWorld(s,n+22000);assert.equal(s.round.score.azul,1);
 tickWorld(s,n+ROUND_MS+1);assert.equal(s.round.phase,'result');assert.equal(s.round.winner,'azul');assert.equal(s.wins.azul,1);
 tickWorld(s,n+ROUND_MS+10000);assert.equal(s.round.number,2);assert.ok(s.sectors.every(z=>z.control===0));
});
test('team and score persist while distinct users stay distinguishable',()=>{
 const s=demoWorld(50000);assert.equal(s.citizens.length,6);assert.equal(new Set(s.citizens.map(p=>p.id)).size,6);assert.equal(leaderboard(s).length,6);
 const t=restore(JSON.parse(JSON.stringify(s)));assert.deepEqual(t.citizens,s.citizens);assert.deepEqual(t.sectors,s.sectors);
});
