import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: process.env.TIKK_LANDSCAPE === '1' ? { width: 568, height: 320 } : { width: 320, height: 568 } });
  const page = await phone.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  await view.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const cdp = await phone.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const button = name => view.getByRole('button', { name, exact: true });

  await button('Subir').waitFor();
  assert.equal(await button('Acelerar').isVisible(), false);
  await frame.evaluate(() => {
    const g = window.__game, p = g.player.position;
    g.traffic?.setDensity(0);
    g.vehicles.spawn('sedan', { x: p.x + 2.4, y: p.y + .12, z: p.z }, g.player.heading);
  });
  await button('Subir').tap();
  await frame.waitForFunction(() => window.__game.player.isMounted && Boolean(window.__game.vehicles.playerVehicle));
  await button('Bajar').waitFor();
  await frame.evaluate(() => {
    const g = window.__game, v = g.vehicles.playerVehicle;
    const lane = g.world.roadGraph.nearestLanePoint({ x: -198, y: 0, z: -758 });
    if (!lane) throw new Error('Spawn lacks a road lane');
    const { x, z } = lane.point;
    v.teleport({ x, y: (g.physics.groundHeightAt(x, z) ?? lane.point.y) + .05, z },
      Math.atan2(lane.direction.x, lane.direction.z));
    // Start from a real Rapier velocity on a quiet straight road. The car otherwise
    // needs a long approach to reach this speed, with traffic and junctions.
    v.body.setLinvel({ x: lane.direction.x * 14, y: 0, z: lane.direction.z * 14 }, true);
  });

  const press = async name => {
    const r = await button(name).boundingBox();
    await touch('touchStart', [{ id: 1, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }]);
  };
  await frame.waitForFunction(() => window.__game.vehicles.playerVehicle.state.speedMs > 9.5);
  await button('Bajar').tap();
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyF'));
  const attempted = await frame.evaluate(() => ({
    mounted: window.__game.player.isMounted,
    speed: window.__game.vehicles.playerVehicle?.state.speedMs,
  }));
  assert.ok(attempted.mounted, 'the Bajar touch must not eject Dan while the car moves fast');
  const hint = view.getByRole('status').filter({ hasText: 'Frena para bajar' });
  await hint.waitFor({ timeout: 2500 });
  assert.ok(attempted.speed > 8, JSON.stringify(attempted));
  assert.equal(await frame.evaluate(() => window.__game.input.isDown('KeyF')), false, 'refused tap does not enqueue an exit');

  await press('Freno de mano');
  await frame.waitForFunction(() => Math.abs(window.__game.vehicles.playerVehicle.state.speedMs) < .12);
  await touch('touchEnd', []);
  await hint.waitFor({ state: 'hidden', timeout: 4500 });
  assert.equal(await frame.evaluate(() => window.__game.player.isMounted), true, 'braking does not replay a previous tap');
  await frame.evaluate(() => {
    const g=window.__game, car=g.vehicles.playerVehicle, x=-198.25, z=-773;
    const ground=g.physics.groundHeightAt(x,z);
    if (ground===null) throw Error('Expected a street fixture under the parked car');
    car.teleport({x,y:ground+.05,z},0);
    const door=car.seatDoorPosition(0,car.position.clone());
    window.driverExitSide=Math.sign(door.x-x);
    window.exitSideBlocks=[-1,1].map(side=>g.physics.addStaticCuboid(
      {x:x+side*1.57,y:ground+1.1,z}, {x:.21,y:1.1,z:2.9}));
  });
  await frame.waitForFunction(()=>window.__game.vehicles.playerVehicle?.state.speedMs < .12);
  await button('Bajar').tap();
  const noSpace = view.getByRole('status').filter({ hasText: 'Sin espacio para bajar' });
  await noSpace.waitFor({ timeout: 2500 });
  assert.equal(await frame.evaluate(()=>window.__game.player.isMounted),true);
  const duplicate = view.locator('.prompt[data-input-code="F"]');
  assert.equal(await duplicate.count(),1,'the engine provided the blocked exit reason');
  assert.equal(await duplicate.isVisible(),false,'the foreground touch status does not repeat the desktop prompt');
  await frame.evaluate(() => {
    const g=window.__game;
    g.physics.removeCollider(window.exitSideBlocks[window.driverExitSide < 0 ? 1 : 0]);
  });
  await frame.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await frame.evaluate(()=>window.__game.player.isMounted),true,'clearing the obstruction does not replay the tap');
  await frame.evaluate(()=>{window.parkedExitCar=window.__game.vehicles.playerVehicle;});
  await button('Bajar').tap();
  await frame.waitForFunction(() => !window.__game.player.isMounted);
  await button('Subir').waitFor();
  await noSpace.waitFor({state:'hidden'});
  await view.getByText('Bajaste por la puerta del otro lado.', {exact:true}).waitFor();
  assert.ok(await frame.evaluate(()=>{
    const g=window.__game, car=window.parkedExitCar;
    return (g.player.position.x-car.position.x)*window.driverExitSide < -.7;
  }), 'Dan physically emerges on the opposite side of the car');
  await frame.evaluate(()=>window.__game.physics.removeCollider(window.exitSideBlocks[window.driverExitSide < 0 ? 0 : 1]));
  const parked=await frame.evaluate(()=>{
    const g=window.__game,v=window.parkedExitCar;
    return { time:g.time.elapsed,x:v.position.x,z:v.position.z,brake:v.controls.brake };
  });
  assert.equal(parked.brake,1,'a successful slow exit parks the actual car');
  await frame.waitForFunction(t=>window.__game.time.elapsed-t>.45,parked.time);
  assert.ok(await frame.evaluate(({x,z})=>{
    const v=window.parkedExitCar;
    return v.controls.brake===1&&Math.hypot(v.position.x-x,v.position.z-z)<.2;
  },parked),'the parked car remains in place');
  await button('Subir').tap();
  await frame.waitForFunction(()=>window.__game.vehicles.playerVehicle===window.parkedExitCar);
  await press('Acelerar');
  await frame.waitForFunction(()=>{
    const v=window.parkedExitCar;
    return v.controls.brake===0&&v.controls.throttle>0&&v.state.speedMs>.5;
  });
  await touch('touchEnd',[]);
  const desktop = await browser.newPage({viewport:{width:850,height:580}});
  desktop.on('pageerror', error => errors.push(error.message));
  await desktop.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable:true, set(g) {
      Object.defineProperty(window,'__game',{value:g,configurable:true});
      g.renderer.render=()=>{};
    } });
  });
  await desktop.goto(url.href,{waitUntil:'domcontentloaded'});
  const desktopView=desktop.frameLocator('#world');
  await desktopView.getByRole('button',{name:'Jugar como Dan'}).click({timeout:60000});
  const df=desktop.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
  await df.waitForFunction(()=>window.__GAME_READY__===true);
  await df.evaluate(()=>{
    const g=window.__game,x=-198.25,z=-773;
    const ground=g.physics.groundHeightAt(x,z);
    if(ground===null)throw Error('Expected a street under the desktop mount fixture');
    g.traffic?.setDensity(0);
    g.player.teleport({x:x-2.4,y:ground+.10,z},undefined,false);
    const sedan=g.vehicles.spawn('sedan',{x,y:ground+.12,z},0);
    if(!sedan)throw Error('Desktop exit fixture sedan unavailable');
    window.desktopExitSedan=sedan;
    // This test exercises native F on exit, not on setup. Select the exact
    // car through the normal timed entry API instead of a second key race.
    const selected=g.vehicles.enterNearest();
    if(selected!==sedan)throw Error('Desktop mount fixture selected the wrong car: '+JSON.stringify({
      selected:selected?.archetype.name, blocked:g.input.isBlocked, interior:g.state.interior,
      playerAlive:g.player.isAlive, focus:document.hasFocus(), x:g.player.position.x,z:g.player.position.z,
    }));
  });
  await df.waitForFunction(()=>window.__game.vehicles.playerVehicle===window.desktopExitSedan,null,{timeout:5000})
    .catch(async err=>{throw Error('Desktop exit fixture did not mount: '+JSON.stringify(await df.evaluate(()=>{
      const g=window.__game, car=window.desktopExitSedan;
      return {pending:g.vehicles.entryPending,blocked:g.input.isBlocked,focus:document.hasFocus(),
        carAlive:car?.isAlive,carDriven:car?.playerDriven,groundHeight:g.physics.groundHeightAt(car.position.x,car.position.z),
        car:[car.position.x,car.position.y,car.position.z],player:[g.player.position.x,g.player.position.y,g.player.position.z]};
    })),{cause:err});});
  const ordinary=await df.evaluate(()=>{
    const g=window.__game,car=g.vehicles.playerVehicle,x=-198.25,z=-773;
    const ground=g.physics.groundHeightAt(x,z);
    if(ground===null)throw Error('Expected a street under the desktop exit fixture');
    car.teleport({x,y:ground+.05,z},0);
    const door=car.seatDoorPosition(0,car.position.clone());
    const side=Math.sign(door.x-x);
    g.physics.addStaticCuboid({x:x-side*1.57,y:ground+1.1,z},{x:.21,y:1.1,z:2.9});
    return {x,side};
  });
  await df.waitForFunction(()=>window.__game.vehicles.playerVehicle.state.speedMs<.12);
  await df.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await desktopView.locator('#game').press('f');
  await df.waitForFunction(()=>!window.__game.player.isMounted);
  assert.ok(await df.evaluate(({x,side})=>(window.__game.player.position.x-x)*side>.7,ordinary));
  assert.equal(await desktopView.getByText('Bajaste por la puerta del otro lado.',{exact:true}).count(),0,
    'an ordinary driver-side exit does not show the alternate-side notice');
  assert.deepEqual(errors, []);
  console.log('Mobile exit: Bajar at speed is refused with a bounded silent hint; braking never auto-exits; fresh tap at rest exits.');
} finally {
  await browser.close();
}
