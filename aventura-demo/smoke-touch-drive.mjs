import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 320, height: 568 } });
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
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  await view.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const cdp = await phone.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const button = name => view.getByRole('button', { name, exact: true });
  const speed = view.locator('.tikk-touch-speed');
  const readoutMatches = (reverse) => frame.waitForFunction(reverse => {
    const car = window.__game.vehicles.playerVehicle;
    const el = document.querySelector('.tikk-touch-speed');
    if (!car || !el || el.hidden) return false;
    const kmh = Math.round(car.state.speedMs * 3.6);
    return kmh >= 2 && el.textContent === (reverse ? 'R ' : '') + kmh + ' km/h';
  }, reverse);

  await button('Subir').waitFor();
  assert.equal(await button('Acelerar').isVisible(), false);
  assert.equal(await speed.isVisible(), false);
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
    const lane = g.world.roadGraph.nearestLanePoint(g.player.position);
    if (!lane) throw new Error('Spawn lacks a road lane');
    const { x, z } = lane.point;
    window.__touchDriveStart = {
      p: { x, y: (g.physics.groundHeightAt(x, z) ?? lane.point.y) + .05, z },
      heading: Math.atan2(lane.direction.x, lane.direction.z),
    };
    v.teleport(window.__touchDriveStart.p, window.__touchDriveStart.heading);
  });

  const layout = async () => {
    await speed.waitFor();
    const gauge = await speed.evaluate(el => {
      const r = el.getBoundingClientRect(), stick = el.parentElement;
      const holder = stick.getBoundingClientRect();
      const thumb = stick.querySelector('.tikk-touch-thumb').getBoundingClientRect();
      return r.left >= holder.left && r.right <= holder.right && r.top >= holder.top && r.bottom <= thumb.top &&
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === stick;
    });
    assert.ok(gauge, 'speed stays inside the wheel, clear of its thumb, without intercepting touch');
    for (const name of ['Bajar', 'Freno de mano', 'Acelerar', 'Freno / Reversa']) {
      const c = button(name);
      await c.waitFor();
      const shape = await c.evaluate(el => {
        const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { w: r.width, h: r.height, fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
          touchable: hit === el || el.contains(hit) };
      });
      assert.ok(shape.w >= 44 && shape.h >= 44 && shape.fits && shape.touchable, JSON.stringify({ name, shape }));
    }
  };
  const press = async (name, id) => {
    const r = await button(name).boundingBox();
    await touch('touchStart', [{ id, x: r.x + r.width / 2, y: r.y + r.height / 2 }]);
  };
  const sample = () => frame.evaluate(() => {
    const v = window.__game.vehicles.playerVehicle;
    return { x: v.position.x, z: v.position.z, yaw: v.heading, time: window.__game.time.elapsed };
  });
  const displacement = ({ start, sign }) => {
    const v = window.__game.vehicles.playerVehicle;
    const dz = (v.position.x - start.x) * Math.sin(start.yaw) + (v.position.z - start.z) * Math.cos(start.yaw);
    return sign * dz >= (sign < 0 ? 1.5 : .35) && sign * v.state.forwardSpeed >= (sign < 0 ? .8 : .35);
  };
  const noPedal = code => frame.waitForFunction(code => !window.__game.input.isDown(code), code);

  await layout();
  let start = await sample();
  await press('Freno / Reversa', 1);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyS'));
  await frame.waitForFunction(displacement, { start, sign: -1 }, { timeout: 8000 });
  assert.ok((await sample()).time - start.time <= 4.2, 'reverse responds within 4.2 simulated seconds');
  await readoutMatches(true);
  await page.setViewportSize({ width: 568, height: 320 });
  await noPedal('KeyS'); // rotation must release the held reverse before touchcancel
  await touch('touchCancel', []);
  await frame.waitForFunction(() => innerWidth > innerHeight);
  await layout();
  // Independently test the same level road from rest in each orientation.
  await frame.evaluate(() => {
    const { p, heading } = window.__touchDriveStart;
    window.__game.vehicles.playerVehicle.teleport(p, heading);
  });
  start = await sample();
  await press('Freno / Reversa', 2);
  await frame.waitForFunction(displacement, { start, sign: -1 }, { timeout: 8000 });
  assert.ok((await sample()).time - start.time <= 4.2, 'reverse responds within 4.2 simulated seconds');
  await readoutMatches(true);
  await touch('touchEnd', []);
  await noPedal('KeyS');

  await press('Freno de mano', 3);
  await frame.waitForFunction(() => Math.abs(window.__game.vehicles.playerVehicle.state.forwardSpeed) < .12);
  await touch('touchEnd', []);
  start = await sample();
  await press('Acelerar', 4);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyW'));
  await frame.waitForFunction(displacement, { start, sign: 1 });
  await readoutMatches(false);
  await touch('touchEnd', []);
  await noPedal('KeyW');

  // Check one-tap exit even when the browser omits its synthetic click.
  await frame.evaluate(() => document.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true }));
  await button('Bajar').tap();
  await frame.waitForFunction(() => !window.__game.player.isMounted);
  await button('Saltar').waitFor();
  assert.ok(await button('Acciones').isVisible());
  assert.equal(await button('Freno / Reversa').isVisible(), false);
  assert.equal(await speed.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('Mobile drive smoke: actual reverse displacement and signed speed in portrait and landscape, rotation releases held pedal, forward throttle, one-tap exit without synthetic click, actual speed and R indicator checked, walking and Acciones restored.');
} finally {
  await browser.close();
}
