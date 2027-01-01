import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      // Suppress costly software frames; Rapier, light clock and driver are real.
      g.renderer.render = () => {};
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  for (const side of ['south', 'north']) {
    await frame.evaluate(side => {
      const g = window.__game;
      const traffic = g.traffic, graph = g.world.roadGraph;
      traffic.rng = new traffic.rng.constructor(73);
      const node = graph.nodes.find(n => n.position.x === -200 && n.position.z === -800);
      const edge = node.edges.map(i => graph.edges[i]).find(e => {
        const other = graph.nodes[e.a === node.id ? e.b : e.a];
        return e.kind === 'street' && (side === 'south' ? other.position.z > node.position.z : other.position.z < node.position.z);
      });
      const walk = graph.crosswalks.find(c => c.nodeId === node.id && c.edgeId === edge.id);
      if (!walk) throw new Error('Fixture requires the actual rendered zebra approach');
      const lane = edge.lanes.map(i => graph.lanes[i]).find(l => l.to === node.id);
      const first = lane.points[0], end = lane.points.at(-1);
      const direction = end.clone().sub(first).normalize();
      const point = end.clone().addScaledVector(direction, -Math.min(28, first.distanceTo(end) - 1.5));

      traffic.setDensity(0);
      for (const v of [...g.vehicles.all]) g.vehicles.despawn(v);
      g.player.teleport({ x: -210, y: .2, z: -817 });
      const { lights, frustum } = traffic;
      const origPoint = graph.randomLanePointNear, origFrustum = frustum.containsPoint;
      const update = window.__tikkSignalClockUpdate ??= lights.update.bind(lights);
      const phase = (axes) => axes === node.lightPhase ? 2 : 16;
      // N–S is phase zero. Hold one real signal setting until assertions are complete.
      lights.time = phase(1);
      update(0);
      lights.update = () => {};
      if (lights.isGreen(node.id, edge.id)) throw new Error('Fixture failed to set red');
      graph.randomLanePointNear = () => ({ point, direction, lane, edge, segment: 0, t: 0 });
      frustum.containsPoint = () => false;
      const spawn = g.vehicles.spawn;
      g.vehicles.spawn = function (_model, ...args) { return spawn.call(this, 'sedan', ...args); };
      try { if (!traffic.trySpawn(g.player.position)) throw new Error('Fixture failed to stage one traffic car'); }
      finally { graph.randomLanePointNear = origPoint; frustum.containsPoint = origFrustum; g.vehicles.spawn = spawn; }
      const car = traffic.cars.at(-1);
      const stripeZ = (walk.a.z + walk.b.z) / 2 - direction.z * 1.3;
      window.__tikkCrosswalk = { car, node, edge, walk, end, direction, stripeZ, update, greenTime: phase(0) };
    }, side);

    const sample = () => frame.evaluate(() => {
      const f = window.__tikkCrosswalk, car = f.car;
      const bumper = car.position.z + Math.cos(car.heading) * (car.length / 2);
      return { speed: car.state.speedMs, signed: car.state.forwardSpeed, z: car.position.z,
        clear: (f.stripeZ - bumper) * f.direction.z, light: car.driver?.stoppedForLight, x: car.position.x, throttle: car.controls.throttle, brake: car.controls.brake };
    });
    await frame.waitForFunction(() => {
      const car = window.__tikkCrosswalk.car;
      return car.driver?.stoppedForLight && car.state.speedMs < .53;
    }, null, { timeout: 12000 });
    const stopped = await sample();
    assert.ok(stopped.clear > .18, `${side}: bumper on painted crossing: ${JSON.stringify(stopped)}`);
    // Wait for real simulation time, not a sleep dependent on software rendering.
    await frame.evaluate(() => { window.__tikkStartStopTime = window.__game.time.elapsed; });
    await frame.waitForFunction(() => window.__game.time.elapsed - window.__tikkStartStopTime > 1.25);
    const held = await sample();
    assert.ok(held.clear > .18 && Math.abs(held.z - stopped.z) < .35, JSON.stringify({ stopped, held }));
    await frame.evaluate(side => {
      const g=window.__game, f=window.__tikkCrosswalk, lights=g.traffic.lights;
      if (side==='south') {
        const middle=f.walk.a.clone().lerp(f.walk.b,.5);
        f.walker=g.peds.spawn('tourist',middle,{brain:{update(ped){ped.stop();}}});
      }
      lights.time = f.greenTime;
      f.update(0);
      if (!lights.isGreen(f.node.id, f.edge.id)) throw new Error('Fixture failed to set green');
      f.greenStarted=g.time.elapsed;
    },side);
    if (side==='south') {
      await frame.waitForFunction(()=>window.__game.time.elapsed-window.__tikkCrosswalk.greenStarted>.8);
      const greenHeld=await sample();
      assert.ok(greenHeld.light && greenHeld.clear>.18 && Math.abs(greenHeld.z-held.z)<.35,
        'yields on green to a real pedestrian on the zebra: '+JSON.stringify(greenHeld));
      await frame.evaluate(()=>{
        const g=window.__game, f=window.__tikkCrosswalk;
        const {a,b}=f.walk;
        const fartherA=Math.abs(a.x-f.car.position.x)>Math.abs(b.x-f.car.position.x);
        const far=fartherA?a:b, near=fartherA?b:a;
        const inward=near.clone().sub(far).normalize();
        const painted=far.clone().addScaledVector(inward,1);
        const curb=far.clone().addScaledVector(inward,-1.75);
        f.walker.teleport(curb);
        f.danCurb=curb;
        // Isolate crosswalk priority from ordinary braking for Dan in this car's lane.
        if (Math.abs(painted.x-f.car.position.x)<3) throw Error('Dan fixture is still in the driver lane');
        g.player.teleport(painted);
        g.traffic.lights.time=f.greenTime;
        f.update(0);
        if (!g.traffic.lights.isGreen(f.node.id,f.edge.id) || !g.traffic.gateZebraOccupied(f.node.id,f.edge.id))
          throw Error('Dan must occupy the actual green-light zebra before observing the physical hold');
        f.danStarted=g.time.elapsed;
      });
      await frame.waitForFunction(()=>window.__game.time.elapsed-window.__tikkCrosswalk.danStarted>.8);
      const heldForDan=await sample();
      assert.ok(heldForDan.light && heldForDan.throttle===0 && heldForDan.speed<.1 &&
        heldForDan.clear>.18 && Math.abs(heldForDan.z-held.z)<.35,
        'green-light traffic waits when Dan occupies the painted crossing: '+JSON.stringify(heldForDan));
      await frame.evaluate(()=>{
        const g=window.__game,f=window.__tikkCrosswalk;
        g.player.teleport(f.danCurb);
      });
    }
    await frame.waitForFunction(() => {
      const f = window.__tikkCrosswalk;
      return (f.car.position.z - f.stripeZ) * f.direction.z > 1.5 && f.car.state.speedMs > 1;
    }, null, { timeout: 10000 }).catch(async e => { throw new Error(JSON.stringify({ side, stopped, held, latest: await sample() }), { cause: e }); });
    console.log(side, { stopped, held, released: await sample() });
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
