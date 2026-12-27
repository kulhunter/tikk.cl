import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({ executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 320, height: 568 } });
  await page.addInitScript(() => Object.defineProperty(window, '__game', { configurable: true, set(g) {
    Object.defineProperty(window, '__game', { value: g, configurable: true });
    // This smoke checks real physics and touch input, not rendering throughput.
    g.renderer.render = () => {};
  } }));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#world');
  await ui.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const enter = ui.getByRole('button', { name: 'Subir', exact: true });
  await enter.waitFor();
  await frame.evaluate(() => {
    const g = window.__game, p = g.player.position.clone();
    g.traffic?.setDensity(0);
    for (const car of [...g.vehicles.all]) {
      if (car.position.distanceToSquared(p) < 100) g.vehicles.despawn(car);
    }
    const y = g.physics.groundHeightAt(p.x, p.z) ?? p.y;
    const coords = (x, dy) => ({ x: p.x + x, y: y + dy, z: p.z });
    const nearer = g.vehicles.spawn('sedan', coords(3.1, .05), 0, { parked: true });
    if (!nearer) throw Error('near fixture unavailable');
    const wall = g.physics.addStaticCuboid(coords(1.4, 1.05), { x: .12, y: 1.05, z: 2.4 });
    window.entryFixture = { coords, nearer, wall, t: g.time.elapsed };
  });
  const settle = () => frame.waitForFunction(() => window.__game.time.elapsed - window.entryFixture.t > .30);
  await settle();
  const candidate = () => frame.evaluate(() => {
    const g = window.__game, r = window.entryFixture;
    const v = g.vehicles.nearestEnterable(g.player.position, 3);
    return v === r.nearer ? 'near' : v && v === r.other ? 'other' : v ? 'unexpected' : 'none';
  });
  assert.equal(await candidate(), 'none', 'the car beyond the wall is not offered');
  await enter.tap();
  await frame.evaluate(() => { window.entryFixture.t = window.__game.time.elapsed; });
  await frame.waitForFunction(() => window.__game.time.elapsed - window.entryFixture.t > .8);
  assert.equal(await frame.evaluate(() => window.__game.player.isMounted), false);
  await frame.evaluate(() => {
    const g = window.__game, r = window.entryFixture;
    r.other = g.vehicles.spawn('sedan', r.coords(-3.75, .05), 0, { parked: true });
    if (!r.other) throw Error('alternate fixture unavailable');
    // A curb on this approach must not count as a wall.
    g.physics.addStaticCuboid(r.coords(-1.7, .075), { x: .12, y: .075, z: 2.4 });
    r.t = g.time.elapsed;
  });
  await settle();
  assert.equal(await candidate(), 'other', 'the farther unobstructed car can be used over a curb');
  await frame.evaluate(() => {
    const g = window.__game, r = window.entryFixture;
    g.physics.removeCollider(r.wall);
    r.t = g.time.elapsed;
  });
  await settle();
  assert.equal(await candidate(), 'near', 'the original nearest-car priority returns without the wall');
  const requested = await frame.evaluate(() => {
    const g = window.__game, r = window.entryFixture;
    if (g.vehicles.enterNearest() !== r.nearer) return false;
    // Model losing entry access during the normal mount delay.
    r.wall = g.physics.addStaticCuboid(r.coords(1.4, 1.05), { x: .12, y: 1.05, z: 2.4 });
    r.t = g.time.elapsed;
    return true;
  });
  assert.ok(requested, 'an unobstructed mount request was pending before the wall appeared');
  await frame.waitForFunction(() => window.__game.time.elapsed - window.entryFixture.t > .8);
  assert.equal(await frame.evaluate(() => window.__game.player.isMounted), false, 'pending mount rechecks the approach');
  await frame.evaluate(() => {
    const g = window.__game, r = window.entryFixture;
    g.physics.removeCollider(r.wall);
    r.t = g.time.elapsed;
  });
  await settle();
  await enter.tap();
  await frame.waitForFunction(() => window.__game.player.isMounted &&
    window.__game.vehicles.playerVehicle === window.entryFixture.nearer);
  assert.deepEqual(errors, []);
  console.log('PASS real entry: touch cannot enter through static wall; selects reachable car over curb; pending mount rechecks access; wall removal restores nearest and mounting.');
} finally { await browser.close(); }
