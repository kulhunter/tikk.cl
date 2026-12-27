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
  await button('Bajar').tap();
  await frame.waitForFunction(() => !window.__game.player.isMounted);
  await button('Subir').waitFor();
  assert.deepEqual(errors, []);
  console.log('Mobile exit: Bajar at speed is refused with a bounded silent hint; braking never auto-exits; fresh tap at rest exits.');
} finally {
  await browser.close();
}
