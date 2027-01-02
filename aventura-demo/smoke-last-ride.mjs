import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
home.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({...devices['iPhone SE'],defaultBrowserType:'chromium',deviceScaleFactor:1,viewport:{width:320,height:568}});
 const faults=[];
 page.setDefaultTimeout(18000);
 page.on('pageerror',e=>faults.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
  Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
 }}));
 await page.goto(home.href,{waitUntil:'domcontentloaded'});
 const ui=page.frameLocator('#world');
 const b=name=>ui.getByRole('button',{name,exact:true});
 const focusCar=b('Ver último auto');
 const gpsCar=ui.locator('.tikk-touch-map-last-route');
 const lastRideWaypoint=()=>f.evaluate(()=>({...window.__game.navigation.waypoint}));
 const legend=ui.locator('.fullmap-legend-row').filter({hasText:'Último auto'});
 await b('Jugar como Dan').tap({timeout:60000});
 const f=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await b('Subir').waitFor();
 const marker=()=>f.evaluate(()=>window.__game.state.blips.find(b=>b.id==='tikk-last-ride')||null);
 const expectBeacon=visible=>f.waitForFunction(visible=>{
   const g=window.__game, mesh=g.worldRoot.getObjectByName('tikk-last-ride-beacon');
   if (mesh?.visible!==visible) return false;
   if (!visible) return true;
   const car=window.parkedTest.position, p=mesh.position;
   return Math.hypot(car.x-p.x,car.z-p.z)<.05 && p.y>car.y+1.6 && mesh.material.depthTest;
 },visible);
 const noMarker=()=>f.waitForFunction(()=>!window.__game.state.blips.some(b=>b.id==='tikk-last-ride'));
 const mapCanvas=ui.locator('.fullmap canvas');
 const initial=await f.evaluate(()=>{
  const g=window.__game,p=g.player.position;
  g.traffic?.setDensity(0);
  for(const v of [...g.vehicles.all])if(v.position.distanceToSquared(p)<90)g.vehicles.despawn(v);
  window.parkedTest=g.vehicles.spawn('sedan',{x:p.x+2.3,y:p.y+.12,z:p.z},g.player.heading,{parked:true});
  g.navigation.setWaypoint(g.world.landmarks.byId('waffle_hut').door);
  return {...g.navigation.waypoint};
 });
 assert.equal(await marker(),null);
 await b('Mapa').tap();
 await mapCanvas.waitFor();
 assert.equal(await legend.count(),0);
 assert.equal(await focusCar.count(),0);
 await b('Cerrar mapa').tap();
 await b('Subir').tap();await b('Bajar').waitFor();
 assert.equal(await marker(),null);
 const quickLights=b('Faros');
 await f.evaluate(()=>Object.defineProperty(window.__game.world,'night01',{configurable:true,value:0}));
 await quickLights.waitFor({state:'hidden'});
 await f.evaluate(()=>Object.defineProperty(window.__game.world,'night01',{configurable:true,value:1}));
 await quickLights.waitFor();
 const lights=()=>f.evaluate(()=>window.__game.vehicles.playerVehicle.state.lightsOn);
 const beforeLights=await lights();
 for(const width of [320,568]){
   await page.setViewportSize({width,height:width===320?568:320});
   const geometry=await quickLights.evaluate(button=>{
     const r=button.getBoundingClientRect(),hud=document.querySelector('#ui > .hud');
     const overlap=el=>{
       const o=el.getBoundingClientRect();
       return r.left<o.right&&r.right>o.left&&r.top<o.bottom&&r.bottom>o.top;
     };
     const targets=['#ui > .minimap','.tikk-touch-tools','.tikk-touch-stick','.tikk-touch-controls'];
     const obscuresMeter=Array.from(hud?.children??[]).some(el=>el!==button&&overlap(el));
     const blocked=targets.filter(selector=>Array.from(document.querySelectorAll(selector)).some(overlap));
     return {mounted:button.parentElement===hud,width:r.width,height:r.height,
       inView:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
       hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===button,
       obscuresMeter,blocked,viewport:[innerWidth,innerHeight]};
   });
   assert.ok(geometry.mounted&&geometry.width>=44&&geometry.height>=44&&geometry.inView&&geometry.hit&&
     !geometry.obscuresMeter&&geometry.blocked.length===0,JSON.stringify(geometry));
   const wanted=!(await lights());
   await quickLights.tap();
   await f.waitForFunction(on=>window.__game.vehicles.playerVehicle.state.lightsOn===on&&
     document.querySelector('.tikk-touch-quick-lights')?.getAttribute('aria-pressed')===String(on),wanted);
 }
 assert.equal(await lights(),beforeLights);
 await page.setViewportSize({width:320,height:568});
 await b('Mapa').tap();
 await quickLights.waitFor({state:'hidden'});
 await b('Cerrar mapa').tap();
 await quickLights.waitFor();
 assert.equal(await lights(),beforeLights);
 await b('Bajar').tap();await b('Subir').waitFor();
 await quickLights.waitFor({state:'hidden'});
 await f.evaluate(()=>delete window.__game.world.night01);
 await f.waitForFunction(()=>window.__game.state.blips.some(b=>b.id==='tikk-last-ride'));
 const mark=await marker();
 assert.equal(mark.kind,'lastRide');
 await expectBeacon(false);
 assert.deepEqual(await f.evaluate(()=>({...window.__game.navigation.waypoint})),initial);
 const distance=await f.evaluate(()=>{
   const p=window.parkedTest.position, q=window.__game.state.blips.find(b=>b.id==='tikk-last-ride').position;
   return Math.hypot(p.x-q.x,p.z-q.z);
 });
 assert.ok(distance<.35);
 await f.evaluate(()=>{const g=window.__game,p=g.player.position.clone();window.lastWalkBack=p;g.player.teleport({x:p.x,y:p.y,z:p.z+30});});
 for(const viewport of [{width:320,height:568},{width:568,height:320}]){
  await page.setViewportSize(viewport);
  await b('Mapa').tap();
  await mapCanvas.waitFor();
  await focusCar.waitFor();
  await f.waitForFunction(()=>{
    const g=window.__game,p=g.player.position;
    const car=g.state.blips.find(b=>b.kind==='lastRide')?.position;
    if(!car)return false;
    const expected=Math.round(Math.hypot(p.x-car.x,p.z-car.z));
    return expected>20 && document.querySelector('#tikk-last-ride-distance')?.textContent===`${expected} m en línea recta`;
  });
  assert.equal(await focusCar.getAttribute('aria-describedby'),'tikk-last-ride-distance');
  const box=await focusCar.boundingBox();
  assert.ok(box&&box.height>=44&&box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width&&box.y+box.height<=viewport.height);
  await b('Acercar').tap();
  const zoom=await f.evaluate(()=>window.__game.ui.fullMap.view.zoom);
  await focusCar.tap();
  const view=await f.evaluate(()=>{
    const g=window.__game,{wx,wz,zoom}=g.ui.fullMap.view;
    const {x,z}=g.state.blips.find(b=>b.kind==='lastRide').position;
    return {wx,wz,zoom,x,z,waypoint:{...g.navigation.waypoint}};
  });
  assert.equal(view.wx,view.x);
  assert.equal(view.wz,view.z);
  assert.equal(view.zoom,zoom);
  assert.deepEqual(view.waypoint,initial);
  // Check actual map canvas paint, not just the model or a marker hidden under the overlay.
  await f.waitForFunction(()=>{
    const c=document.querySelector('.fullmap canvas'),ctx=c?.getContext('2d');
    if(!ctx||!c.width||!c.height)return false;
    const a=ctx.getImageData(0,0,c.width,c.height).data;let hits=0;
    for(let i=0;i<a.length;i+=4)if(a[i]===130&&a[i+1]===223&&a[i+2]===234&&++hits>=10)return true;
    return false;
  });
  assert.equal(await legend.count(),1);
  if(viewport.width===320){
    const swap=await f.evaluate(()=>{
      const g=window.__game, blips=g.state.blips;
      const idx=blips.findIndex(b=>b.id==='tikk-last-ride');
      const marker=blips[idx];
      const hasRow=label=>[...document.querySelectorAll('.fullmap-legend-row')]
        .some(row=>row.textContent.includes(label));
      try{
        // Contacts are listed by their custom label, so don't retain the old car's label.
        blips[idx]={...marker,kind:'contact',label:'Punto de prueba'};
        g.ui.fullMap.update(g.state);
        return {oldCar:hasRow('Último auto'),other:hasRow('Punto de prueba')};
      }finally{
        blips[idx]=marker;
        g.ui.fullMap.update(g.state);
      }
    });
    assert.deepEqual(swap,{oldCar:false,other:true},'same-count replacement refreshes the open map legend');
    assert.equal(await legend.count(),1,'restoring the marker refreshes the legend again');
  }
  const gpsBox=await gpsCar.boundingBox();
  assert.ok(gpsBox&&gpsBox.height>=44&&gpsBox.x>=0&&gpsBox.y>=0&&gpsBox.x+gpsBox.width<=viewport.width&&gpsBox.y+gpsBox.height<=viewport.height);
  assert.equal(await gpsCar.getAttribute('aria-pressed'),'false');
  await gpsCar.tap();
  await f.waitForFunction(()=>document.querySelector('.tikk-touch-map-last-route')?.getAttribute('aria-pressed')==='true');
  const pin=await lastRideWaypoint();
  const current=await marker();
  assert.deepEqual({x:pin.x,z:pin.z},{x:current.position.x,z:current.position.z});
  const restore=b('Volver al GPS anterior');
  await restore.waitFor();
  const restoreBox=await restore.boundingBox();
  assert.ok(restoreBox&&restoreBox.height>=44&&restoreBox.x>=0&&restoreBox.y>=0&&
    restoreBox.x+restoreBox.width<=viewport.width&&restoreBox.y+restoreBox.height<=viewport.height);
  await restore.tap();
  await f.waitForFunction(()=>document.querySelector('.tikk-touch-map-last-route')?.getAttribute('aria-pressed')==='false');
  assert.deepEqual(await lastRideWaypoint(),initial,'turning off the car detour restores the prior destination');
  assert.ok(await mapCanvas.isVisible(),'toggling a car destination does not close the map');
  await gpsCar.tap();
  await f.waitForFunction(()=>document.querySelector('.tikk-touch-map-last-route')?.getAttribute('aria-pressed')==='true');
  assert.deepEqual(await lastRideWaypoint(),pin,'the destination is available again after toggling it off');
  await b('Cerrar mapa').tap();
  await mapCanvas.waitFor({state:'hidden'});
  assert.deepEqual(await lastRideWaypoint(),pin);
  await expectBeacon(true);
  await f.evaluate(point=>window.__game.navigation.setWaypoint(point),initial);
  await expectBeacon(false);
 }
 // A manual destination after a detour replaces, rather than resurrects, the older backup.
 await b('Mapa').tap();
 await mapCanvas.waitFor();
 const replacement=await f.evaluate(()=>{
   const g=window.__game, point=g.world.landmarks.byId('gas_station').door;
   return {...point};
 });
 await gpsCar.tap();
 await b('Volver al GPS anterior').waitFor();
 await f.evaluate(point=>window.__game.navigation.setWaypoint(point),replacement);
 await b('GPS al último auto').waitFor();
 await gpsCar.tap();
 await b('Volver al GPS anterior').tap();
 assert.deepEqual(await lastRideWaypoint(),replacement);
 await b('Quitar ruta GPS').tap();
 await f.waitForFunction(()=>!window.__game.navigation.waypoint);
 await gpsCar.tap();
 await f.waitForFunction(()=>document.querySelector('.tikk-touch-map-last-route')?.getAttribute('aria-pressed')==='true');
 assert.equal(await b('Volver al GPS anterior').count(),0,'there is no backup when the detour started without a route');
 await gpsCar.tap();
 await f.waitForFunction(()=>!window.__game.navigation.waypoint);
 await b('Cerrar mapa').tap();
 await f.evaluate(point=>window.__game.navigation.setWaypoint(point),initial);
 await f.evaluate(()=>window.__game.player.teleport(window.lastWalkBack));
 await b('Subir').tap();await b('Bajar').waitFor();await noMarker();
 await b('Bajar').tap();await b('Subir').waitFor();
 await f.waitForFunction(()=>window.__game.state.blips.some(b=>b.id==='tikk-last-ride'));
 await f.evaluate(()=>{
  const g=window.__game,p=window.parkedTest.position.clone();
  g.vehicles.despawn(window.parkedTest);
  g.vehicles.spawn('sedan',{x:p.x,y:p.y,z:p.z+6},0,{parked:true});
 });
 await noMarker();
 await expectBeacon(false);
 // Reopening via the real touch button must not expose one stale frame.
 await b('Mapa').evaluate(button=>button.addEventListener('click',()=>{
   const map=document.querySelector('.fullmap');
   window.legendAfterOpening={
     visible:!map.hidden,
     oldCar:[...map.querySelectorAll('.fullmap-legend-row')].some(row=>row.textContent.includes('Último auto')),
   };
 },{once:true}));
 await b('Mapa').tap();await mapCanvas.waitFor();
 assert.deepEqual(await f.evaluate(()=>window.legendAfterOpening),{visible:true,oldCar:false});
 assert.equal(await legend.count(),0);
 assert.equal(await focusCar.count(),0);
 assert.equal(await gpsCar.isVisible(),false,'the GPS action is not shown when the parked car is gone');
 assert.deepEqual(await f.evaluate(()=>({...window.__game.navigation.waypoint})),initial);
 assert.deepEqual(faults,[]);
 console.log('Home iPhone SE: physical mount and exit, map glyph and focus portrait/landscape, zoom preserved; explicit GPS to parked car, depth-tested beacon only on its active route, no stale marker on pool reuse.');
}finally{await browser.close();}
