import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({ headless:true, executablePath:process.env.TIKK_CHROMIUM,
 args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'] });
const ID = 'tikk-yard-inspection';
try {
 const page = await browser.newPage({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
   viewport: { width: 320, height: 568 } });
 const faults = [];
 page.on('pageerror', e => faults.push(e.message));
 await page.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
 await page.addInitScript(() => Object.defineProperty(window,'__game',{configurable:true,set(g){
   Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
 }}));
 const frame=page.frameLocator('#world');
 const inner=()=>page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await frame.getByRole('button',{name:'Jugar como Dan'}).tap({timeout:60000});
 await inner().waitForFunction(()=>window.__GAME_READY__);
 const state=()=>inner().evaluate(id=>{
   const g=window.__game;
   return { checked:g.systems.get(id).serialize().inspected, cash:g.state.cash,
     pin:g.state.blips.find(b=>b.id===id)?.label??null };
 },ID);
 const caps=()=>inner().evaluate(id=>window.__game.worldRoot.getObjectByName(id).children.map(marker=>{
   const cap=marker.getObjectByName('yard-checkpoint-cap');
   return { visible:marker.visible, shape:cap.scale.toArray(), count:marker.children.length };
 }),ID);
 const trails=()=>inner().evaluate(()=> {
   const mesh=window.__game.worldRoot.getObjectByName('tikk-yard-footpath');
   return [...mesh.children].filter(c=>c.visible).map(c=>c.name);
 });
 const plate=()=>inner().evaluate(()=>{
   const m=window.__game.worldRoot.getObjectByName('yard-entrance-plate').material.map;
   const ctx=m.image.getContext('2d');
   return {version:m.version,title:[...ctx.getImageData(91,25,145,25).data],
     stamp:[...ctx.getImageData(391,55,103,26).data]};
 });
 const initial=await state();
 assert.deepEqual(await trails(), []);
 assert.deepEqual({checked:initial.checked,pin:initial.pin},{checked:0,pin:'Ronda del patio · 1/3 · Portón'});
 const activeCap={visible:true,shape:[.27,.51,.27],count:3};
 const checkedCap={visible:true,shape:[.43,.10,.36],count:3};
 const waitingCap={...activeCap,visible:false};
 assert.deepEqual(await caps(),[activeCap,waitingCap,waitingCap]);
 const place=i=>inner().evaluate(({id,i})=>{
   const g=window.__game, marker=g.worldRoot.getObjectByName(id).children[i];
   // Isolate the existing access radius from incidental yard collider movement.
   Object.defineProperty(g.player,'position',{configurable:true,value:marker.position.clone()});
 },{id:ID,i});
 const nearby=frame.locator('.tikk-touch-nearby');
 const returnFromStand=await inner().evaluate(()=>{
   const g=window.__game, p=g.player.position, previous={x:p.x,y:p.y,z:p.z};
   g.player.teleport({x:-613.25,y:.04,z:-504.35},-Math.PI/2);
   g.camera.setOrbit(Math.PI/2,.15);
   g.camera.snap();
   return previous;
 });
 await inner().waitForFunction(()=>window.__game.worldRoot.getObjectByName('yard-loading-step:1'));
 const pathHeights=await inner().evaluate(()=>{
   const g=window.__game;
   const height=(x,z)=>g.physics.groundHeightAt(x,z,1,2);
   return {lower:height(-614.75,-504.35),top:height(-615.8,-504.35),lane:height(-616,-507.2)};
 });
 assert.ok(Math.abs(pathHeights.lower-.21)<.02 && Math.abs(pathHeights.top-.42)<.02 && pathHeights.lane<.18,JSON.stringify(pathHeights));
 await inner().evaluate(()=>window.__game.input.hold('KeyW'));
 try {
   await inner().waitForFunction(()=>{
     const p=window.__game.player.position;
     return p.x<-615.45&&p.y>.32&&Math.abs(p.z+504.35)<.42;
   },null,{timeout:7000});
 } finally {
   await inner().evaluate(previous=>{
     const g=window.__game;
     g.input.release('KeyW');
     g.player.teleport(previous);
   },returnFromStand);
 }
 assert.deepEqual(await state(),initial,'the loading stand does not advance the inspection');
 await place(1);
 await inner().waitForFunction(()=>window.__game.worldRoot.getObjectByName('yard-entrance-plate')?.material.map);
 const beforePlate=await plate();
 await inner().waitForFunction(()=>window.__game.player.position.x < -615);
 assert.equal(await nearby.getByRole('button',{name:/Revisar|Confirmar salida/}).count(),0);
 await inner().evaluate(()=>{
   window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyK',bubbles:true}));
   window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyK',bubbles:true}));
   // Let the live engine consume this edge before relocating to the eligible station.
   return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
 assert.deepEqual(await state(),initial,'out-of-order checkpoint does not advance');
 // The active post is horizontally close from the upper level but out of reach there.
 const activeName='1/3 · Revisar portón';
 const activeButton=nearby.getByRole('button',{name:activeName,exact:true});
 const settle=()=>inner().evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const useInspectionKey=async()=>{
   await inner().evaluate(()=>{
     window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyK',bubbles:true}));
     window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyK',bubbles:true}));
   });
   await settle();
 };
 await place(0);
 await activeButton.waitFor();
 await inner().evaluate(()=>{
   const g=window.__game, p=g.player.position.clone();
   p.y+=1.65;
   Object.defineProperty(g.player,'position',{configurable:true,value:p});
 });
 await activeButton.waitFor({state:'hidden'});
 await useInspectionKey();
 assert.deepEqual(await state(),initial,'the active post cannot be checked from the upper level');
 const accessHint=frame.locator('#tikk-yard-approach-hint');
 assert.equal(await accessHint.textContent(),'');
 // Keep Dan and the post in radius but put a real fixed Rapier wall between them.
 await place(0);
 await inner().evaluate(()=>{
   const g=window.__game, p=g.player.position.clone();
   p.x+=1.6;
   Object.defineProperty(g.player,'position',{configurable:true,value:p});
   window.__yardTestWall=g.physics.addStaticCuboid(
     {x:p.x-.8,y:1,z:p.z},{x:.09,y:1,z:.34});
 });
 try {
   await settle();
   await activeButton.waitFor({state:'hidden'});
   await inner().waitForFunction(()=>document.querySelector('#tikk-yard-approach-hint')?.textContent.includes('Rodea el obstáculo'));
   assert.equal(await accessHint.getAttribute('role'),'status');
   const bounds=await accessHint.boundingBox(), viewport=page.viewportSize();
   assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x+bounds.width <= viewport.width &&
     bounds.y+bounds.height <= viewport.height,'blocked approach hint is readable in the mobile viewport');
   await useInspectionKey();
   assert.deepEqual(await state(),initial,'a solid wall prevents checking the post');
 } finally {
   await inner().evaluate(()=>{
     const g=window.__game;
     g.physics.removeCollider(window.__yardTestWall);
     delete window.__yardTestWall;
   });
 }
 await activeButton.waitFor();
 assert.equal(await accessHint.textContent(),'','the explanation disappears once the pedestrian line is clear');
 const actions=['1/3 · Revisar portón','2/3 · Revisar carril','3/3 · Confirmar salida despejada'];
 const pins=['Ronda del patio · 2/3 · Carril de carga','Ronda del patio · 3/3 · Salida interior',null];
 for (const [i,label] of actions.entries()) {
   if (i===1) await page.setViewportSize({width:568,height:320});
   if (i===2) await page.setViewportSize({width:320,height:568});
   await place(i);
   const button=nearby.getByRole('button',{name:label,exact:true});
   if (i===1) {
     await button.waitFor();
     const menu=frame.getByRole('button',{name:'Acciones',exact:true});
     await menu.tap();
     await frame.getByRole('button',{name:'Encargo de la Costa',exact:true}).tap();
     await inner().waitForFunction(id=>{
       const g=window.__game;
       return g.state.blips.some(b=>b.id==='tikk-coast-run') &&
         !g.worldRoot.getObjectByName('tikk-yard-footpath').visible &&
         !g.worldRoot.getObjectByName(id).children[1].visible;
     },ID);
     await button.waitFor({state:'hidden'});
     assert.equal((await state()).checked,1);
     assert.deepEqual(await caps(),[checkedCap,waitingCap,waitingCap]);
     await menu.tap();
     await frame.getByRole('button',{name:'Salir del encargo',exact:true}).tap();
     await button.waitFor();
     assert.equal((await state()).checked,1);
     assert.deepEqual(await caps(),[checkedCap,activeCap,waitingCap]);
     assert.equal(await inner().evaluate(()=>window.__game.worldRoot.getObjectByName('tikk-yard-footpath').visible),true);
   }
   try {
     await button.waitFor({ timeout: 7000 });
   } catch (err) {
     const snapshot=await inner().evaluate(id=>{
       const g=window.__game, yard=g.systems.get(id);
       return { pos:g.player.position.toArray(), markers:yard.markers.map(m=>m.position.toArray()),
         stage:yard.serialize(), prompts:g.state.prompts, blocked:g.input.isBlocked, alive:g.player.isAlive,
         mounted:g.player.isMounted, interior:g.state.interior, modal:g.ui.isModal, dialogue:g.ui.dialogue.active,
         blips:g.state.blips.map(b=>b.id), nearby:document.querySelector('.tikk-touch-nearby')?.outerHTML };
     },ID);
     throw new Error('Yard action missing: '+JSON.stringify(snapshot),{cause:err});
   }
   const box=await button.boundingBox(), view=page.viewportSize();
   assert.ok(box&&box.height>=44&&box.x>=0&&box.y>=0&&box.x+box.width<=view.width&&box.y+box.height<=view.height);
   await button.tap();
   await inner().waitForFunction(({id,target})=>window.__game.systems.get(id).serialize().inspected===target,{id:ID,target:i+1});
   assert.deepEqual(await state(),{checked:i+1,cash:initial.cash+(i===2?90:0),pin:pins[i]});
   assert.deepEqual(await trails(), i < 2 ? ['tikk-yard-leg-'+(i+1)] : [],
     'only the next walkable leg is indicated');
   assert.deepEqual(await caps(),Array.from({length:3},(_,j)=>
     j<=i ? checkedCap : j===i+1 ? activeCap : waitingCap));
 }
 assert.equal(await nearby.getByRole('button',{name:/Revisar|Confirmar salida/}).count(),0);
 await inner().waitForFunction(version=>window.__game.worldRoot.getObjectByName('yard-entrance-plate').material.map.version>version,beforePlate.version);
 const finishedPlate=await plate();
 assert.equal(finishedPlate.version,beforePlate.version+1,'only completion repaints the entrance plate');
 assert.notDeepEqual(finishedPlate.stamp,beforePlate.stamp);
 assert.deepEqual(finishedPlate.title,beforePlate.title);
 await page.reload({waitUntil:'domcontentloaded'});
 await frame.getByRole('button',{name:'Continuar'}).tap({timeout:60000});
 await inner().waitForFunction(()=>window.__GAME_READY__);
 assert.deepEqual(await inner().evaluate(id=>window.__game.systems.get(id).serialize(),ID),{inspected:3});
 assert.deepEqual(await caps(),[checkedCap,checkedCap,checkedCap]);
 assert.deepEqual(await trails(), [], 'completed save does not revive the trail');
 await place(2);
 await inner().waitForFunction(()=>window.__game.worldRoot.getObjectByName('yard-entrance-plate')?.material.map?.version>1);
 const restoredStamp=(await plate()).stamp;
 assert.equal(restoredStamp.length,finishedPlate.stamp.length);
 const maxDelta=restoredStamp.reduce((max,value,i)=>Math.max(max,Math.abs(value-finishedPlate.stamp[i])),0);
 assert.ok(maxDelta<=1,'completed save restores the same stamp within a single anti-aliasing level; delta '+maxDelta);
 assert.deepEqual(faults,[]);
 console.log('PASS iPhone emulation: home, in-world checkpoints in order, one reward, Continue.');
} finally { await browser.close() }
