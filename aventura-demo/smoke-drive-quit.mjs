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
  assert.equal(await button('Reiniciar prueba').isVisible(), false);
  await button('Acciones').tap();
  await frame.evaluate(() => {
    const g = window.__game,p = g.player.position;
    g.traffic?.setDensity(0);
    g.vehicles.spawn('sedan',{x:p.x+2.4,y:p.y+.12,z:p.z},g.player.heading);
  });
  await button('Subir').evaluate(control=>{
    let prior;
    control.addEventListener('pointerup',()=>{
      const velocity=window.__game.player.velocity;
      prior=velocity.y;
      velocity.y=3.8;
    },{capture:true,once:true});
    control.addEventListener('pointerup',()=>{
      const g=window.__game;
      // Native dispatch can run a microtask checkpoint between capture and the
      // game's receiver. Restore only after the already-registered game listener.
      window.airborneEntryTap={velocity:g.player.velocity.y,
        hint:document.querySelector('.tikk-touch-vehicle-hint')?.textContent,
        mounted:g.player.isMounted,pending:g.vehicles.entryPending};
      g.player.velocity.y=prior;
    },{once:true});
  });
  await button('Subir').tap();
  assert.deepEqual(await frame.evaluate(()=>window.airborneEntryTap),
    {velocity:3.8,hint:'Pisa suelo firme para subir.',mounted:false,pending:false});
  await ui.getByRole('status').filter({hasText:'Pisa suelo firme para subir.'}).waitFor({timeout:2500});
  assert.equal(await frame.evaluate(()=>window.__game.vehicles.entryPending||window.__game.player.isMounted),false);
  const entryOrigin = await button('Subir').evaluate(control => {
    const g = window.__game, p = g.player.position;
    const origin = {x:p.x, y:p.y, z:p.z};
    control.click();
    if (!g.vehicles.entryPending) throw Error('Entry did not start');
    // Put Dan outside the engine's cancellation radius before the entry can finish.
    g.player.teleport({...origin, z:origin.z + 12});
    return origin;
  });
  await frame.waitForFunction(() => !window.__game.vehicles.entryPending &&
    !document.querySelector('.tikk-touch-vehicle-hint').textContent);
  assert.equal(await frame.evaluate(() => window.__game.player.isMounted), false);
  await frame.evaluate(p => window.__game.player.teleport(p), entryOrigin);
  await button('Subir').evaluate(control => {
    const g = window.__game;
    const play = g.audio.play.bind(g.audio);
    let doorStarts = 0;
    g.audio.play = (...args) => {
      if (args[0] === 'vehicle.door.open') doorStarts++;
      return play(...args);
    };
    control.addEventListener('pointerup', () => {
      // Keep this inside the original real tap's event, before the entry timer can advance.
      control.click();
      control.click();
      const hint = document.querySelector('.tikk-touch-vehicle-hint');
      window.entryTapResult = {doorStarts, hint:hint?.textContent, mounted:g.player.isMounted};
      g.audio.play = play;
    }, {once:true});
  });
  await button('Subir').tap();
  assert.deepEqual(await frame.evaluate(() => window.entryTapResult),
    {doorStarts:1, hint:'Subiendo al auto…', mounted:false});
  await button('Bajar').waitFor();
  assert.equal(await ui.locator('.tikk-touch-vehicle-hint').textContent(), '');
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
  // A pin directly above the route marker is a distinct map destination.
  await start();
  const otherLevel = await frame.evaluate(() => {
    const g = window.__game;
    const { position } = g.state.blips.find(b => b.id === 'tikk-driving-run');
    const pin = { ...position, y: position.y + 9 };
    g.navigation.setWaypoint(pin);
    return pin;
  });
  await frame.waitForFunction(() => document.querySelector('#tikk-driving-run')?.textContent.includes('GPS manual'));
  assert.deepEqual((await read()).pin, otherLevel);
  await button('Acciones').tap();
  await button('Retomar GPS de la prueba').tap();
  await frame.waitForFunction(pin => window.__game.navigation.waypoint?.y === pin.y - 9, otherLevel);
  await button('Acciones').tap();
  await button('Salir de la prueba').tap();
  await done();
  assert.deepEqual(await read(), {...baseline, pin:otherLevel, mounted:true, visible:false});
  const holdArc = () => frame.evaluate(() => {
    const arc = window.__game.worldRoot.getObjectByName('tikk-driving-hold-arc');
    return {visible:arc.visible, count:arc.geometry.drawRange.count};
  });
  // A player-set pin survives an actual checkpoint, but the touch action can retarget.
  await start();
  await button('Mapa').tap();
  await button('Lugares del puerto').tap();
  await button('Almacén La Dársena').tap();
  const playerPin = (await read()).pin;
  const namedPlace = await frame.evaluate(() => window.__game.state.blips.find(b => b.id === 'tikk-port:store_gellhorn').position);
  assert.deepEqual(playerPin, namedPlace);
  await button('Cerrar mapa').tap();
  const board=ui.locator('#tikk-driving-run');
  // Navigation is already updated, but the driving banner follows the next game tick.
  await frame.waitForFunction(() => document.querySelector('#tikk-driving-run')?.textContent.includes('GPS manual · Acciones: GPS o salir'));
  assert.doesNotMatch(await board.innerText(), /B: GPS/);
  assert.deepEqual(await holdArc(), {visible:false,count:0});
  const firstObjective = await frame.evaluate(() => {
    const g = window.__game;
    const p = g.state.blips.find(b => b.id === 'tikk-driving-run').position;
    const v = g.vehicles.playerVehicle;
    v.body.setTranslation({ x:p.x, y:(g.physics.groundHeightAt(p.x,p.z) ?? p.y)+.6, z:p.z },true);
    v.body.setLinvel({x:0,y:0,z:0},true);
    return {...p};
  });
  await frame.waitForFunction(() => {
    const arc = window.__game.worldRoot.getObjectByName('tikk-driving-hold-arc');
    const bar = document.querySelector('#tikk-driving-run progress');
    const count = arc.geometry.drawRange.count;
    return arc.visible && count > 24 && count < 250 && !bar.hidden &&
      count === Math.floor(bar.value / bar.max * 48) * 6;
  });
  await frame.waitForFunction(() => window.__game.state.blips.some(b => b.id === 'tikk-driving-run' && b.label.includes('Comedor')));
  assert.deepEqual(await holdArc(), {visible:false,count:0});
  assert.deepEqual((await read()).pin,playerPin);
  await button('Acciones').tap();
  await button('Retomar GPS de la prueba').tap();
  const objective = await frame.evaluate(() => window.__game.state.blips.find(b => b.id === 'tikk-driving-run').position);
  // Navigation immediately clears a guided pin if Dan is already there; the next stop is distant.
  await frame.waitForFunction(p => { const w=window.__game.navigation.waypoint; return w?.x===p.x && w?.z===p.z; },objective);
  assert.deepEqual((await read()).pin,objective);
  // After demonstrating the real hold at Marea, park on the flat starter avenue.
  // If the car stays at Marea it can legitimately start holding again on restart.
  const parked = await frame.evaluate(() => {
    const g = window.__game, x = -198.25, z = -773;
    const v = g.vehicles.playerVehicle;
    const y = g.physics.groundHeightAt(x,z);
    if (!Number.isFinite(y) || g.systems.get('tikk-driving').stops.some(
      ({position:p}) => Math.hypot(x-p.x,z-p.z) < 25)) throw Error('Restart fixture is not clear of checkpoints');
    v.body.setTranslation({x,y:y+.6,z},true);
    v.body.setLinvel({x:0,y:0,z:0},true);
    v.body.setAngvel({x:0,y:0,z:0},true);
    return {x,z};
  });
  await frame.waitForFunction(({x,z}) => {
    const p = window.__game.vehicles.playerVehicle.position;
    return Math.hypot(x-p.x,z-p.z) < 1;
  },parked);
  await button('Acciones').tap();
  await button('Reiniciar prueba').tap();
  await frame.waitForFunction(() => {
    const board = document.querySelector('#tikk-driving-run');
    return board?.textContent.includes('1/3 · Estación Marea') &&
      board.textContent.includes('Inicio sin tiempo') && board.textContent.includes('Centradas 0/3');
  });
  assert.deepEqual(await read(), {...baseline,pin:firstObjective,mounted:true,visible:true});
  assert.ok(await frame.evaluate(({x,z}) => {
    const p = window.__game.vehicles.playerVehicle.position;
    return Math.hypot(x-p.x,z-p.z) < 2;
  },parked),'restart does not teleport the mounted car');
  assert.deepEqual(await holdArc(), {visible:false,count:0});
  await button('Acciones').tap();
  await button('Salir de la prueba').tap();
  await done();
  assert.deepEqual(await read(), {...baseline,pin:playerPin,mounted:true,visible:false});
  await button('Acelerar').waitFor();
  assert.deepEqual(faults,[]);
  console.log('Home: cancel on foot hidden; portrait/landscape tap and X leave the driver mounted, preserve map pins through checkpoint, retarget on tap, clear the objective and award nothing.');
} finally { await browser.close(); }
