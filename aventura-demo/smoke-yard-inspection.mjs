import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({ headless:true, executablePath:process.env.TIKK_CHROMIUM,
 args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'] });
const ID = 'tikk-yard-inspection';
try {
 const page = await browser.newPage({ ...devices['iPhone 11'] });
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
 const result=await inner().evaluate(id=>{
   const g=window.__game,s=g.systems.get(id), group=g.worldRoot.getObjectByName(id), original=g.player.position, cash=g.state.cash;
   g.stop();
   const pin=()=>g.state.blips.find(b=>b.id===id)?.label;
   const press=()=>{
     window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyK',bubbles:true}));
     window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyK',bubbles:true}));
     s.update();g.input.endFrame();
   };
   const pos=i=>Object.defineProperty(g.player,'position',{configurable:true,value:i<0?original:group.children[i].position});
   const states=[pin()];
   press(); states.push(s.serialize().inspected);
   pos(1); press(); states.push(s.serialize().inspected); // Out of order.
   pos(0); press(); states.push(pin());
   pos(1); press(); states.push(pin());
   pos(2); press(); states.push(pin() ?? null);
   press();states.push(g.state.cash-cash);
   return states;
 },ID);
 assert.deepEqual(result,['Ronda del patio · 1/3 · Portón',0,0,'Ronda del patio · 2/3 · Carril de carga','Ronda del patio · 3/3 · Salida interior',null,90]);
 await page.reload({waitUntil:'domcontentloaded'});
 await frame.getByRole('button',{name:'Continuar'}).tap({timeout:60000});
 await inner().waitForFunction(()=>window.__GAME_READY__);
 assert.deepEqual(await inner().evaluate(id=>window.__game.systems.get(id).serialize(),ID),{inspected:3});
 assert.deepEqual(faults,[]);
 console.log('PASS iPhone emulation: home, in-world checkpoints in order, one reward, Continue.');
} finally { await browser.close() }
