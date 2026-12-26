import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';
const url=new URL(process.env.TIKK_TEST_URL);
url.searchParams.set('world','offline'); url.searchParams.set('quality','medium');
const browser=await chromium.launch({headless:true,executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({...devices['iPhone SE'],viewport:{width:320,height:568}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
   const sort=Array.prototype.sort;window.__candidateSorts=0;window.__candidateObjects=0;
   Array.prototype.sort=function(...args){if(this[0]?.ped?.id>=90000&&'d2' in this[0]){window.__candidateSorts++;window.__candidateObjects+=this.length}return sort.apply(this,args)};
   Object.defineProperty(window,'__game',{configurable:true,set(g){Object.defineProperty(window,'__game',{configurable:true,value:g});g.renderer.render=()=>{}}});
 });
 await page.goto(url.href);
 await page.frameLocator('#world').getByRole('button',{name:'Jugar como Dan'}).tap({timeout:60000});
 const f=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await f.waitForFunction(()=>window.__GAME_READY__&&window.__TIKK_REALISTIC_CHARACTERS_READY__===true&&window.__TIKK_CROWD_STATUS__?.owner==='makehuman',{},{timeout:35000});
 const z=await f.evaluate(async()=>{
   const g=window.__game;g.stop();
   const base=g.player.entity.object3d.position.clone();
   const realResident=g.peds.all.find(p=>p.brain?.residentId)?.brain;
   const fixture=[8,3,5,3,19,29,35,36,39,-36].map((x,i)=>{
     const pos=base.clone().set(g.player.position.x+x,g.player.position.y,g.player.position.z);
     return {id:90000+i,position:pos,active:i!==4,isAlive:true,vehicle:i===5?{}:null,ragdolled:i===6,speed01:.45,heading:0,brain:i===7?realResident:null};
   });
   Object.defineProperty(g.peds,'all',{configurable:true,value:fixture});
   const expected=fixture.filter(p=>p.active&&p.isAlive&&!p.vehicle&&!p.ragdolled)
     .map(p=>({id:p.id,resident:!!p.brain,d2:p.position.distanceToSquared(g.player.position)}))
     .filter(p=>p.d2<=g.quality.pedRadius**2).sort((a,b)=>Number(b.resident)-Number(a.resident)||a.d2-b.d2)
     .slice(0,g.quality.skinnedPeds).map(p=>p.id).sort();
   const epoch=window.__candidateSorts, objs=window.__candidateObjects;
   await new Promise(resolve=>{let x=0;const step=()=>++x>=22?resolve():requestAnimationFrame(step);requestAnimationFrame(step)});
   const got=g.actorsRoot.children.filter(o=>o.name.startsWith('tikk-makehuman:')).map(o=>o.userData.tikkPedId).sort();
   return {got,expected,sorts:window.__candidateSorts-epoch,candidates:window.__candidateObjects-objs,cap:g.quality.skinnedPeds,
     dan:!!g.actorsRoot.getObjectByName('Dan'),owner:window.__TIKK_CROWD_STATUS__?.owner};
 });
 assert.deepEqual(z.got,z.expected);
 assert.equal(z.cap,3);assert.ok(z.dan&&z.got.length===3);assert.deepEqual(errors,[]);
 if(process.env.CANDIDATE==='before')assert.ok(z.sorts>=20);
 else { assert.equal(z.sorts,0); assert.equal(z.candidates,0); }
 console.log(JSON.stringify(z));
}finally{await browser.close()}
