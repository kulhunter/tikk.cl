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
 await inner.waitForFunction(()=>window.__GAME_READY__&&window.__game.peds?.all.some(p=>p.brain?.residentId==='resident-6'));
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
  vehicle.position.x=from.x+6;vehicle.position.z=from.z;vehicle.heading=-Math.PI/2;
  vehicle.velocity.x=-6;vehicle.velocity.z=0;look=false;
  const oncoming=step(),looksAtOncoming=look;
  vehicle.position.z=from.z+2.6;const adjacent=step(.3);
  vehicle.position.z=from.z;vehicle.velocity.x=6;const drivingAway=step();
  vehicle.position.x=from.x-5;look=false;const overtaking=step(),looksBehind=look;
  vehicle.position.z=from.z+2.6;const overtakingInAdjacentLane=step(.3);
  vehicle.position.z=from.z;vehicle.position.x=from.x-4;vehicle.velocity.x=1.9;
  const distantOvertake=step(.3);
  ctx.playerDistance=40;const n=queries;const farFromDan=step();
  return {approaching,turned,held,resumes,parked,distant,elevated,blocked,looksAtStoppedCar,creeping,beside,movingAwayFromOverlap,oncoming,looksAtOncoming,adjacent,drivingAway,overtaking,looksBehind,overtakingInAdjacentLane,distantOvertake,farFromDan,skipped:queries===n};
 });
 assert.deepEqual(result,{approaching:'wait',turned:true,held:'wait',resumes:'walk',
  parked:'walk',distant:'walk',elevated:'walk',blocked:'wait',looksAtStoppedCar:true,creeping:'wait',beside:'walk',movingAwayFromOverlap:'walk',oncoming:'wait',looksAtOncoming:true,adjacent:'walk',drivingAway:'walk',overtaking:'wait',looksBehind:true,overtakingInAdjacentLane:'walk',distantOvertake:'walk',farFromDan:'walk',skipped:true});
 const horn=await inner.evaluate(()=>{
  const g=window.__game;
  const ped=g.peds.all.find(p=>p.brain?.residentId==='resident-6');
  const brain=ped.brain, p=ped.position;
  const ghost={position:{x:p.x+4,y:p.y,z:p.z}};
  const property=Object.getOwnPropertyDescriptor(g.vehicles,'playerVehicle');
  const savedRay=g.physics.raycastInto;
  const savedNear=g.world.roadGraph.nearestSidewalkPoint;
  const blockedResult={};
  const now=g.time.realElapsed;
  const emit=()=>g.events.emit('vehicle:horn',{vehicle:ghost});
  Object.defineProperty(g.vehicles,'playerVehicle',{configurable:true,value:ghost});
  try{
   g.physics.raycastInto=()=>true; emit();
   blockedResult.wall=brain.hornUntil===0;
   g.physics.raycastInto=()=>false;
   ghost.position.y+=3;emit();ghost.position.y-=3;
   blockedResult.floor=brain.hornUntil===0;
   ghost.position.x+=20;emit();ghost.position.x-=20;
   blockedResult.distance=brain.hornUntil===0;
   g.events.emit('vehicle:horn',{vehicle:{position:ghost.position}});
   blockedResult.otherCar=brain.hornUntil===0;
   emit();const deadline=brain.hornUntil;
   let stopped=false, look=false;
   g.world.roadGraph.nearestSidewalkPoint=()=>({point:p});
   brain.update({position:p,stop(){stopped=true},face(v){look=v.x===ghost.position.x&&v.z===ghost.position.z}},
    {game:g,playerDistance:7},.016);
   ghost.position.z+=1;emit();
   return {...blockedResult, reacted:deadline>now, stopped, look, cooldown:brain.hornUntil===deadline&&brain.hornPoint.z!==ghost.position.z};
  }finally{
   if(property)Object.defineProperty(g.vehicles,'playerVehicle',property);
   else delete g.vehicles.playerVehicle;
   g.physics.raycastInto=savedRay;
   g.world.roadGraph.nearestSidewalkPoint=savedNear;
  }
 });
 assert.deepEqual(horn,{wall:true,floor:true,distance:true,otherCar:true,reacted:true,stopped:true,look:true,cooldown:true});
 const commute=await inner.evaluate(()=>{
  const g=window.__game, brain=g.peds.all.find(p=>p.brain?.residentId==='resident-6').brain;
  const rain=g.systems.get('tikk-port-atmosphere'), roof=rain.roofs[0];
  const outside={x:roof.x+roof.spanX*.8,y:roof.lipY-2.1,z:roof.z+roof.spanZ*.8};
  const covered={x:roof.x,y:roof.lipY-2.1,z:roof.z};
  const graph=g.world.roadGraph, savedNear=graph.nearestSidewalkPoint, savedQuery=g.vehicles.query;
  const phase=brain.phase, hold=brain.trafficHold, hour=g.time.hour;
  let hasTraffic=false;
  try{
   g.vehicles.query=(_p,_r,out)=>{out.length=0;if(hasTraffic)out.push({isAlive:false});return out};
   const pace=(p,sidewalk=true)=>{
    graph.nearestSidewalkPoint=()=>({point:{...p,x:p.x+(sidewalk?0:2)}});
    let pace=null;
    brain.moveUntilClear({position:p,moveToward(_target,speed){pace=speed},stop(){},face(){}},
      {game:g,playerDistance:7}, {x:p.x+4,y:p.y,z:p.z},1.25,.3);
    return pace;
   };
   brain.trafficHold=0;
   brain.phase='walking-to-work';
   g.time.setHour(13);
   const dry=pace(outside), exposedDry=rain.exposedToDrizzle(outside);
   g.time.setHour(7);
   const wet=pace(outside), under=pace(covered), onRoad=pace(outside,false);
   const exposedWet=rain.exposedToDrizzle(outside), exposedUnder=rain.exposedToDrizzle(covered);
   hasTraffic=true;const withTraffic=pace(outside);hasTraffic=false;
   brain.phase='going-home';const homebound=pace(outside);
   brain.phase='working';const atWork=pace(outside);
   return {dry,wet,under,onRoad,withTraffic,homebound,atWork,exposedDry,exposedWet,exposedUnder};
  } finally {
   graph.nearestSidewalkPoint=savedNear;g.vehicles.query=savedQuery;
   brain.phase=phase;brain.trafficHold=hold;g.time.setHour(hour);
  }
 });
 assert.deepEqual(commute,{dry:1.25,wet:1.25*1.16,under:1.25,onRoad:1.25,withTraffic:1.25,homebound:1.25*1.16,atWork:1.25,exposedDry:false,exposedWet:true,exposedUnder:false});
 assert.deepEqual(faults,[]);
 console.log('PASS real entry and resident runtime: yields, looks, resumes; waits for blocked crossings at low speed, then resumes; yields to head-on traffic and faster cars approaching from behind without stopping for adjacent traffic or cars pulling away; and reacts once to a nearby visible player horn.');
}finally{await browser.close()}
