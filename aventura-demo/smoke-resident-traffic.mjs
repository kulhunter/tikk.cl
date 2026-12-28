import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

const url=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
url.searchParams.set('world','offline');
url.searchParams.set('quality','medium');
const browser=await chromium.launch({headless:true,executablePath:process.env.TIKK_CHROMIUM,
 args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try {
 const page=await browser.newPage({viewport:{width:850,height:580}});
 const faults=[];
 page.on('pageerror',e=>faults.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
  Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
 }}));
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.frameLocator('#world').getByRole('button',{name:'Jugar como Dan'}).click({timeout:60000});
 const inner=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await inner.waitForFunction(()=>window.__GAME_READY__&&window.__game.peds?.all.some(p=>p.brain?.residentId));
 const result=await inner.evaluate(()=>{
  const g=window.__game;
  const ped=g.peds.all.find(p=>p.brain?.residentId);
  g.stop();
  const from=ped.position;
  const target={x:from.x+8,y:from.y,z:from.z};
  const vehicle={isAlive:true,length:4.2,width:1.8,heading:0,position:{x:from.x+1,y:from.y,z:from.z+5},velocity:{x:0,z:-6}};
  let choice='',look=false,queries=0;
  const fixture={position:from,stop(){choice='wait'},moveToward(){choice='walk'},face(pos){look=pos===vehicle.position}};
  const ctx={playerDistance:6,game:{vehicles:{query(pos,r,out){queries++;out.length=0;out.push(vehicle);return out}}}};
  const step=(dt=.1)=>{ped.brain.moveUntilClear(fixture,ctx,target,1.25,dt);return choice};
  const approaching=step(),turned=look;
  vehicle.velocity.z=6;const held=step(),resumes=step(.3);
  vehicle.velocity.z=0;const parked=step();
  vehicle.velocity.z=-6;vehicle.position.x=from.x+7;const distant=step();
  vehicle.position.x=from.x+1;vehicle.position.y=from.y+3;const elevated=step();
  vehicle.position.y=from.y;vehicle.velocity.z=0;vehicle.position.x=from.x+2.4;vehicle.position.z=from.z;
  look=false;const blocked=step(),looksAtStoppedCar=look;
  vehicle.velocity.z=.3;const creeping=step();
  vehicle.velocity.z=0;vehicle.heading=Math.PI/2;vehicle.position.z=from.z+2;const beside=step(.3);
  vehicle.position.z=from.z;vehicle.position.x=from.x-2;const movingAwayFromOverlap=step(.3);
  ctx.playerDistance=40;const n=queries;const farFromDan=step();
  return {approaching,turned,held,resumes,parked,distant,elevated,blocked,looksAtStoppedCar,creeping,beside,movingAwayFromOverlap,farFromDan,skipped:queries===n};
 });
 assert.deepEqual(result,{approaching:'wait',turned:true,held:'wait',resumes:'walk',
  parked:'walk',distant:'walk',elevated:'walk',blocked:'wait',looksAtStoppedCar:true,creeping:'wait',beside:'walk',movingAwayFromOverlap:'walk',farFromDan:'walk',skipped:true});
 assert.deepEqual(faults,[]);
 console.log('PASS real entry and resident runtime: yields, looks, resumes; waits for blocked crossings at low speed, then resumes; ignores roadside cars and permits clearing overlap.');
}finally{await browser.close()}
