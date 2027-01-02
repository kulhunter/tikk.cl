import assert from 'node:assert/strict';
import {chromium,devices} from './leonida-engine/node_modules/playwright/index.mjs';

const home=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
home.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({...devices['iPhone SE'],defaultBrowserType:'chromium',viewport:{width:320,height:568},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
  Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
 }}));
 await page.goto(home.href,{waitUntil:'domcontentloaded'});
 const ui=page.frameLocator('#world'),b=name=>ui.getByRole('button',{name,exact:true});
 await b('Jugar como Dan').tap({timeout:60000});
 const f=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await f.waitForFunction(()=>window.__GAME_READY__);
 const setup=await f.evaluate(()=>{
  const g=window.__game, nav=g.systems.get('navigation'),graph=g.world.roadGraph;
  const origin=g.player.position.clone();
  let remote=null,distance=0;
  for(let x=-960;x<300;x+=65)for(let z=-870;z<=865;z+=60){
   const candidate={x,y:.08,z},lane=graph.nearestLanePoint(candidate);
   if(!lane||g.world.isInWater(candidate))continue;
   const d=Math.hypot(lane.point.x-x,lane.point.z-z);
   if(d>distance){remote=candidate;distance=d;}
  }
  if(!remote||distance<75)throw Error('No off-road fixture using actual map graph');
  g.player.teleport(remote);
  let calls=0;
  const replan=nav.replan.bind(nav);
  nav.replan=()=>{calls++;return replan();};
  window.gpsFixture={origin,remote,nav,calls:()=>calls};
  return {remote,distance};
 });
 assert.ok(setup.distance>75);
  const read=()=>f.evaluate(()=>{
   const g=window.__game,r=window.gpsFixture,nav=r.nav;
   return {enabled:g.systems.has('navigation'),calls:r.calls(),distance:nav.distanceToWaypoint,route:g.state.route.length,
    pin:nav.waypoint?{...nav.waypoint}:null};
  });
  await b('Mapa').tap();
  const canvas=ui.locator('.fullmap canvas');
  const cdp=await page.context().newCDPSession(page);
  const testPinch=async()=>{
   const box=await canvas.boundingBox();
   assert.ok(box&&box.width>=120&&box.height>=100);
   const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height*.47);
   const fingers=half=>[{id:1,x:x-half,y},{id:2,x:x+half,y}];
   const zoom=()=>f.evaluate(()=>window.__game.ui.fullMap.view.zoom);
   const original=(await read()).pin;
   const before=await zoom();
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:fingers(18)});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(40)});
   const enlarged=await zoom();
   assert.ok(enlarged>before*1.15,JSON.stringify({before,enlarged}));
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(24)});
   assert.ok((await zoom())<enlarged*.9);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   assert.deepEqual((await read()).pin,original,'pinch must not place or clear a GPS pin');
  };
  await testPinch();
  await canvas.tap({position:{x:90,y:155}});
  const closeButton=b('Cerrar mapa');
  // Reproduce a rotation interrupt before the next game frame, after the real click handler.
  await closeButton.evaluate(button=>button.addEventListener('click',()=>window.dispatchEvent(new Event('resize')),{once:true}));
  await closeButton.tap();
  await canvas.waitFor({state:'hidden',timeout:5000});
  await f.waitForFunction(()=>!window.__game.input.isBlocked);
  const first=await read();
  assert.ok(first.pin&&first.enabled&&first.route>1&&first.distance>40,JSON.stringify({setup,first}));
  assert.equal(first.calls,1);
  // Advance the same production route check repeatedly with an unchanged location.
  await f.evaluate(()=>{
   const r=window.gpsFixture;
   for(let k=0;k<5;k++){r.nav.strayTimer=0;r.nav.update();}
  });
  const stationary=await read();assert.deepEqual(stationary.pin,first.pin);
  assert.equal(stationary.calls,1);
  // Moving far enough from that planned origin is allowed to recalculate once.
  await f.evaluate(()=>{
   const g=window.__game,r=window.gpsFixture;
   g.player.teleport({x:r.remote.x+28,y:r.remote.y,z:r.remote.z});
   r.nav.strayTimer=0;r.nav.update();
  });
  const returned=await read();
  assert.equal(returned.calls,2);assert.ok(returned.enabled&&returned.distance>0);
  assert.deepEqual(returned.pin,first.pin);
  await page.setViewportSize({width:568,height:320});
  await f.waitForFunction(()=>innerWidth>innerHeight);
  await b('Mapa').tap();
  await canvas.waitFor();
  assert.ok(await f.evaluate(()=>window.__game.input.isBlocked));
  await testPinch();
  await closeButton.tap();
  await canvas.waitFor({state:'hidden',timeout:5000});
  await f.waitForFunction(()=>!window.__game.input.isBlocked);
  assert.deepEqual((await read()).pin,first.pin);
  const floors=await f.evaluate(manual=>{
    const g=window.__game, nav=g.navigation, player=g.player;
    const point=g.state.blips.find(b=>b.id==='tikk-port:waffle_hut')?.position;
    if(!point)throw Error('Real port entrance map pin not found');
    const original=Object.getOwnPropertyDescriptor(player,'position');
    const move=(p)=>{
      Object.defineProperty(player,'position',{configurable:true,value:p});
      nav.strayTimer=0;
      nav.update();
      return nav.waypoint?{...nav.waypoint}:null;
    };
    try{
      nav.setWaypoint(point);
      const above=move({...point,y:point.y+7});
      const below=move({...point,y:point.y-7});
      const atDoor=move(point);
      nav.setWaypoint(manual);
      const freehand=move({...manual,y:manual.y+11});
      return {point:{...point},above,below,atDoor,freehand};
    }finally{
      if(original)Object.defineProperty(player,'position',original);else delete player.position;
    }
  },first.pin);
  assert.deepEqual(floors.above,floors.point);
  assert.deepEqual(floors.below,floors.point);
  assert.equal(floors.atDoor,null,'arriving on the correct floor clears the physical destination');
  assert.equal(floors.freehand,null,'freehand map pins still clear without a reliable altitude');
  assert.deepEqual(errors,[]);
  console.log('Real home and mobile map: one initial plan, stationary rechecks bounded, route replans after moving, no lost waypoint.',{before:first.distance,after:returned.distance});
}finally{await browser.close();}
