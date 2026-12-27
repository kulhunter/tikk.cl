import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ ...devices['iPhone SE'], defaultBrowserType:'chromium', deviceScaleFactor:1, viewport:{ width:320, height:568 } });
  const faults = [];
  page.on('pageerror', error => faults.push(error.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === home.origin ? r.continue() : r.abort());
  await page.addInitScript(() => Object.defineProperty(window,'__game',{configurable:true,set(g){
    Object.defineProperty(window,'__game',{value:g,configurable:true});
    g.renderer.render = () => {};
  }}));
  await page.goto(home.href,{waitUntil:'domcontentloaded'});
  const ui = page.frameLocator('#world');
  const button = name => ui.getByRole('button',{name,exact:true});
  await button('Jugar como Dan').tap({timeout:60000});
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(() => window.__GAME_READY__);
  await button('Acciones').tap();
  assert.equal(await button('Desafío de manejo').isVisible(), false);
  assert.equal(await button('Salir de la prueba').isVisible(), false);
  await button('Acciones').tap();
  await frame.evaluate(() => {
    const g = window.__game,p = g.player.position;
    g.traffic?.setDensity(0);
    g.vehicles.spawn('sedan',{x:p.x+2.4,y:p.y+.12,z:p.z},g.player.heading);
  });
  await button('Subir').tap();
  await button('Bajar').waitFor();
  const mark = id => frame.evaluate(id => {
    const g = window.__game;
    const p = g.world.landmarks.byId(id).door;
    g.navigation.setWaypoint(p);
    return {...p};
  },id);
  const read = () => frame.evaluate(() => {
    const g = window.__game;
    return {pin:g.navigation.waypoint, record:g.systems.get('tikk-driving').serialize(),
      mounted:g.player.isMounted, balance:g.state.cash,
      visible:g.worldRoot.getObjectByName('tikk-driving-run').visible};
  });
  const start = async () => {
    await button('Acciones').tap();
    assert.equal(await button('Salir de la prueba').isVisible(),false);
    await button('Desafío de manejo').tap();
    await frame.waitForFunction(() => window.__game.state.blips.some(b => b.id === 'tikk-driving-run'));
  };
  const done = () => frame.waitForFunction(() => !window.__game.state.blips.some(b => b.id === 'tikk-driving-run'));
  const original = await mark('waffle_hut');
  const baseline = await read();
  await start();
  assert.notDeepEqual((await read()).pin, original);
  await button('Acciones').tap();
  await button('Retomar GPS de la prueba').waitFor();
  await button('Salir de la prueba').tap();
  await done();
  assert.deepEqual(await read(), {...baseline, pin:original, mounted:true, visible:false});
  await page.setViewportSize({width:568,height:320});
  await start();
  const alternate = await mark('store_gellhorn');
  await button('Acciones').tap();
  await button('Salir de la prueba').tap();
  await done();
  assert.deepEqual(await read(), {...baseline, pin:alternate, mounted:true, visible:false});

  await start();
  await frame.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyX',bubbles:true})));
  await done();
  await frame.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyX',bubbles:true})));
  assert.deepEqual(await read(), {...baseline, pin:alternate, mounted:true, visible:false});
  await button('Acelerar').waitFor();
  assert.deepEqual(faults,[]);
  console.log('Home: cancel on foot hidden; portrait/landscape tap and X leave the driver mounted, preserve map pins, clear the objective and award nothing.');
} finally { await browser.close(); }
