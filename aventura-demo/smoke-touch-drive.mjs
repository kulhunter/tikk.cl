import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
url.searchParams.set('world', 'offline');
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
      g.renderer.actualRender = g.renderer.render.bind(g.renderer);
      g.renderer.render = () => {};
    } });
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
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
  const guide = button('Ahora no');
  if (await guide.isVisible()) await guide.tap();
  // Losing implicit capture outside the button can prevent the original pointerup
  // from reaching it. A new tap must work without relying on a synthesized click.
  const interrupted = button('Subir');
  await interrupted.evaluate(el => el.addEventListener('gotpointercapture', e => {
    window.__captureId = e.pointerId;
  }, { once: true }));
  const bounds = await interrupted.boundingBox();
  const finger = { id: 10, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  await touch('touchStart', [finger]);
  await touch('touchMove', [{ ...finger, x: finger.x + 2 }]);
  await frame.waitForFunction(() => window.__captureId !== undefined);
  await interrupted.evaluate(el => {
    if (!el.hasPointerCapture(window.__captureId)) throw new Error('The interruption did not exercise active capture');
    el.releasePointerCapture(window.__captureId);
  });
  await touch('touchMove', [{ ...finger, y: finger.y - 140 }]);
  await touch('touchEnd', []);
  assert.equal(await frame.evaluate(() => window.__game.player.isMounted), false, 'interrupted tap must not enter');
  await frame.evaluate(() => document.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true }));
  await button('Subir').tap();
  await frame.waitForFunction(() => window.__game.player.isMounted && Boolean(window.__game.vehicles.playerVehicle));
  await button('Bajar').waitFor();
  await frame.evaluate(() => {
    const g = window.__game, v = g.vehicles.playerVehicle;
    // Use the flat starter avenue away from the gate and its crossing.
    const x = -198.25, z = -773;
    const ground = g.physics.groundHeightAt(x, z);
    if (ground === null) throw Error('starter avenue ground missing');
    g.time.setHour(23);
    window.__touchDriveStart = { p: { x, y: ground + .05, z }, heading: 0 };
    v.teleport(window.__touchDriveStart.p, window.__touchDriveStart.heading);
    g.camera.setOrbit(v.heading + Math.PI, .15);
    g.camera.snap();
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

  const reverseLit = expected => frame.waitForFunction(expected => {
    const g = window.__game, wash = g.worldRoot.getObjectByName('tikk-player-reverse-wash');
    if (!wash || wash.visible !== expected) return false;
    if (!expected) return true;
    const car = g.vehicles.playerVehicle, p = car.position;
    const along = (wash.position.x - p.x) * Math.sin(car.heading) + (wash.position.z - p.z) * Math.cos(car.heading);
    return along < -car.length / 2;
  }, expected);
  await layout();
  await reverseLit(false);
  let start = await sample();
  await press('Freno / Reversa', 1);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyS'));
  await frame.waitForFunction(displacement, { start, sign: -1 }, { timeout: 8000 });
  assert.ok((await sample()).time - start.time <= 4.2, 'reverse responds within 4.2 simulated seconds');
  await readoutMatches(true);
  await reverseLit(true);
  const lightProof = await frame.evaluate(() => {
    const g = window.__game, r = g.renderer, car = g.vehicles.playerVehicle;
    const wash = g.worldRoot.getObjectByName('tikk-player-reverse-wash');
    const cam = g.viewCamera.clone(), p = car.position, dx = Math.sin(car.heading), dz = Math.cos(car.heading);
    cam.position.set(p.x - dx * 1.1 + 1, p.y + 4.6, p.z - dz * 1.1);
    cam.lookAt(p.x - dx * 5, p.y + .1, p.z - dz * 5);
    cam.fov = 55; cam.aspect = 320 / 568; cam.updateProjectionMatrix();
    r.setPixelRatio(1); r.setSize(320, 568, false);
    const gl = r.getContext();
    const sample = () => {
      r.info.reset(); r.actualRender(g.scene, cam);
      const bytes = new Uint8Array(320 * 568 * 4);
      gl.readPixels(0, 0, 320, 568, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      return { bytes, draws: r.info.render.calls };
    };
    wash.visible = false;
    const before = sample();
    wash.visible = true;
    const after = sample();
    let changed = 0;
    for (let i = 0; i < after.bytes.length; i += 4) if (after.bytes[i + 2] - before.bytes[i + 2] >= 8) changed++;
    return { changed, draws: after.draws - before.draws, error: gl.getError() };
  });
  assert.equal(lightProof.error, 0);
  assert.equal(lightProof.draws, 1);
  assert.ok(lightProof.changed > 100, JSON.stringify(lightProof));

  const cameraBeforeRotation = await frame.evaluate(() => ({
    began: window.__game.time.elapsed,
  }));
  await frame.waitForFunction(({ began }) => {
    const g = window.__game;
    return g.time.elapsed - began > 1.8 && g.vehicles.playerVehicle.state.forwardSpeed < -1.5;
  }, cameraBeforeRotation, { timeout: 12000 });
  const reverseCamera = await frame.evaluate(() => {
    const g = window.__game, car = g.vehicles.playerVehicle;
    const c = g.viewCamera.position, p = car.position;
    const x = c.x - p.x, z = c.z - p.z;
    return -(x * Math.sin(car.heading) + z * Math.cos(car.heading)) / Math.hypot(x, z);
  });
  assert.ok(reverseCamera > .8, 'chase camera stays behind the car while reversing; alignment ' + reverseCamera);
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
  await reverseLit(true);
  await touch('touchEnd', []);
  await noPedal('KeyS');

  await press('Freno de mano', 3);
  await frame.waitForFunction(() => Math.abs(window.__game.vehicles.playerVehicle.state.forwardSpeed) < .12);
  await touch('touchEnd', []);
  await reverseLit(false);
  start = await sample();
  await press('Acelerar', 4);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyW'));
  await frame.waitForFunction(displacement, { start, sign: 1 });
  await readoutMatches(false);
  await reverseLit(false);
  await touch('touchEnd', []);
  await noPedal('KeyW');

  // Check one-tap exit even when the browser omits its synthetic click.
  await frame.evaluate(() => document.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true }));
  await button('Bajar').tap();
  await frame.waitForFunction(() => !window.__game.player.isMounted);
  await button('Saltar').waitFor();
  await reverseLit(false);
  assert.ok(await button('Acciones').isVisible());
  assert.equal(await button('Freno / Reversa').isVisible(), false);
  assert.equal(await speed.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('Mobile drive smoke: pavement wash follows nighttime reverse only; actual reverse displacement and signed speed in portrait and landscape, rotation releases held pedal, forward throttle, one-tap exit without synthetic click, actual speed, R indicator and reverse camera checked, walking and Acciones restored.');
} finally {
  await browser.close();
}
