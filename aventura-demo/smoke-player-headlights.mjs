import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({ executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1,
    viewport: process.env.TIKK_LANDSCAPE === '1' ? { width: 568, height: 320 } : { width: 320, height: 568 } });
  const faults = [];
  page.on('pageerror', e => faults.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && m.text().includes('WebGLProgram')) faults.push(m.text()); });
  await page.route('**/*', r => new URL(r.request().url()).origin === home.origin ? r.continue() : r.abort());
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.actualRender = game.renderer.render.bind(game.renderer);
      game.renderer.render = () => {};
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  const button = name => view.getByRole('button', { name, exact: true });
  await button('Jugar como Dan').tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await button('Subir').waitFor();
  const skipGuide = button('Ahora no');
  if (await skipGuide.isVisible()) await skipGuide.tap();
  await button('Acciones').tap();
  assert.equal(await button('Luces').isVisible(), false);
  await button('Acciones').tap();
  const washVisible = () => window.__game.worldRoot.getObjectByName('tikk-player-headlights')?.visible === true;
  assert.equal(await frame.evaluate(washVisible), false);
  await frame.evaluate(() => {
    const g = window.__game, p = g.player.position;
    g.time.setHour(23);
    g.traffic?.setDensity(0);
    g.vehicles.spawn('sedan', { x: p.x + 2.4, y: p.y + .12, z: p.z }, g.player.heading);
  });
  await button('Subir').tap();
  await frame.waitForFunction(() => window.__game.player.isMounted && window.__game.vehicles.playerVehicle);
  await frame.evaluate(() => {
    const g = window.__game, car = g.vehicles.playerVehicle;
    car.teleport({ x: -198.25, y: .05, z: -780 }, 0);
  });
  await frame.waitForFunction(washVisible, null, { timeout: 10000 });
  const proof = await frame.evaluate(() => {
    const g = window.__game, r = g.renderer, car = g.vehicles.playerVehicle;
    const wash = g.worldRoot.getObjectByName('tikk-player-headlights');
    const cam = g.viewCamera.clone(), p = car.position;
    cam.position.set(p.x + 1.4, p.y + 4.8, p.z - 3.2);
    cam.lookAt(p.x, p.y + .35, p.z + 9);
    cam.fov = 55; cam.aspect = 390 / 630; cam.updateProjectionMatrix();
    r.setPixelRatio(1); r.setSize(390, 630, false);
    const gl = r.getContext();
    function sample() {
      r.info.reset(); r.actualRender(g.scene, cam);
      const pixels = new Uint8Array(390 * 630 * 4);
      gl.readPixels(0, 0, 390, 630, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return { pixels, draws: r.info.render.calls, png: r.domElement.toDataURL('image/png').split(',')[1] };
    }
    wash.visible = false;
    const before = sample();
    wash.visible = true;
    const after = sample();
    let changed = 0;
    for (let i = 0; i < after.pixels.length; i += 4) if (after.pixels[i] - before.pixels[i] >= 8) changed++;
    const sky = new Uint8Array(4);
    gl.readPixels(195, 585, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sky);
    return { changed, sky: [...sky].slice(0, 3), draws: [before.draws, after.draws], glError: gl.getError(), pngs: [before.png, after.png],
      ahead: (wash.position.x - p.x) * Math.sin(car.heading) + (wash.position.z - p.z) * Math.cos(car.heading),
      washes: g.worldRoot.children.filter(o => o.name === wash.name).length };
  });
  assert.ok(proof.changed > 500, JSON.stringify({ changed: proof.changed, draws: proof.draws }));
  assert.deepEqual(proof.draws, [proof.draws[0], proof.draws[0] + 1]);
  assert.equal(proof.glError, 0);
  assert.ok(proof.sky[2] < 100 && proof.sky[2] > proof.sky[0], 'road glow and dark blue sky render together');
  assert.ok(proof.ahead > 7 && proof.ahead < 12);
  assert.equal(proof.washes, 1);
  if (process.env.TIKK_HEADLIGHT_SHOT) {
    for (const [i, state] of ['before', 'after'].entries())
      writeFileSync(process.env.TIKK_HEADLIGHT_SHOT + '-' + state + '.png', Buffer.from(proof.pngs[i], 'base64'));
  }
  await frame.evaluate(() => {
    const vehicles = window.__game.vehicles, toggle = vehicles.togglePlayerLights.bind(vehicles);
    window.__lightTapSpeeds = [];
    vehicles.togglePlayerLights = () => {
      window.__lightTapSpeeds.push(vehicles.playerVehicle.state.speedMs);
      return toggle();
    };
  });
  await button('Acciones').tap();
  const light = pressed => view.getByRole('button', { name: 'Luces', exact: true, pressed });
  await light(true).waitFor();
  const cdp = await page.context().newCDPSession(page);
  const pedal = await button('Acelerar').boundingBox();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
    { x: Math.round(pedal.x + pedal.width / 2), y: Math.round(pedal.y + pedal.height / 2), id: 1 },
  ] });
  await frame.waitForFunction(() => window.__game.vehicles.playerVehicle.state.speedMs > 2);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await light(true).tap();
  await light(false).waitFor();
  await frame.waitForFunction(() => !window.__game.worldRoot.getObjectByName('tikk-player-headlights').visible);
  assert.ok(await frame.evaluate(() => window.__lightTapSpeeds[0] > .25), 'the first light tap was made while moving');
  await light(false).tap();
  await light(true).waitFor();
  await frame.waitForFunction(washVisible);
  await button('Acciones').tap();
  await frame.evaluate(() => window.__game.vehicles.playerVehicle.teleport({ x: -198.25, y: .05, z: -780 }, 0));
  await frame.evaluate(() => { window.__game.time.setHour(12); });
  await frame.waitForFunction(() => !window.__game.worldRoot.getObjectByName('tikk-player-headlights').visible);
  await frame.evaluate(() => { window.__game.time.setHour(23); });
  await frame.waitForFunction(washVisible);
  await button('Bajar').tap();
  await frame.waitForFunction(() => !window.__game.player.isMounted);
  await button('Subir').waitFor();
  assert.equal(await frame.evaluate(washVisible), false);
  await button('Acciones').tap();
  assert.equal(await button('Luces').isVisible(), false);
  assert.deepEqual(faults, []);
  delete proof.pngs;
  console.log('Mobile homepage headlight wash: pavement pixels brighten in one draw, off/day/exit hide it.', proof);
} finally {
  await browser.close();
}
