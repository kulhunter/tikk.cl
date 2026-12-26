import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

const base = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const gamePath = '/aventura-demo/leonida/?systems=world,player,camera,navigation,ui,tikk-port,tikk-port-cargo,tikk-port-yard';
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 676, height: 448 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => { if (e.type() === 'error' && e.text().includes('system:tikk-port-yard')) errors.push(e.text()); });
  await page.route(/tikk-assets\/(pbr\/|[^/]+\.glb$)/, (r) => r.abort());
  await page.addInitScript(() => Object.defineProperty(window, '__game', {
    configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.realRender = g.renderer.render.bind(g.renderer);
      g.renderer.render = () => {};
    },
  }));
  await page.goto(base + gamePath, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.__game.worldRoot.getObjectByName('tikk-port-yard').children.length), 0, 'lazy yard away from port');
  await page.evaluate(() => {
    const g = window.__game;
    const l = g.world.landmarks.byId('store_gellhorn');
    g.player.teleport(l.door, l.doorHeading);
    g.time.setHour(14.5);
  });
  await page.waitForFunction(() => window.__game.worldRoot.getObjectByName('yard-apron') != null, null, { timeout: 11000 });
  await page.waitForFunction(
    () => window.__game.physics.groundHeightAt(-612, -507.2) > 5,
    null, { timeout: 10000 },
  ); // Rapier publishes a new collider to its query pipeline after the next physics step.
  const info = await page.evaluate(() => {
    const g = window.__game, yard = g.worldRoot.getObjectByName('tikk-port-yard');
    const z = -507.2;
    const floor = g.physics.groundHeightAt(-612, z, 3, 6);
    const header = g.physics.groundHeightAt(-612, z);
    const clearCorridor = [-612, -614, -616, -618, -620, -622, -624].every((x) => {
      const ground = g.physics.groundHeightAt(x, z, 3, 6);
      return ground !== null && ground < .4;
    });
    return {
      visible: yard.visible, open: floor !== null && floor < .4, clearCorridor, header, count: yard.children.length,
      lights: yard.children.filter(o => o.isLight).length,
      fence: yard.getObjectByName('yard-chainlink')?.geometry.getAttribute('position').count || 0,
    };
  });
  assert.equal(info.visible, true);
  assert.equal(info.open, true, 'low ray verifies clear vehicle/pedestrian entrance');
  assert.ok(info.header > 5, 'high ray verifies solid overhead frame');
  assert.equal(info.lights, 1);
  assert.ok(info.fence > 20);
  console.log('Yard daytime ground, collision and bounded scene:', info);
  await page.waitForFunction(() => window.__game.worldRoot.getObjectByName('tikk-port-cargo:store_gellhorn')?.children.length >= 6, null, { timeout: 30000 });
  await page.waitForFunction(
    () => window.__game.physics.groundHeightAt(-616, -511) > 7,
    null, { timeout: 10000 },
  ); // Prove the neighbouring container is solid before checking the corridor.
  const openBehindGate = await page.evaluate(() => {
    const g = window.__game;
    return [-612, -614, -616, -618, -620, -622, -624].every((x) => {
      const y = g.physics.groundHeightAt(x, -507.2, 3, 6);
      return y !== null && y < .4;
    });
  });
  assert.ok(openBehindGate, 'corridor through yard remains clear after cargo loads');
  await page.evaluate(() => window.__game.time.setHour(21));
  await page.waitForFunction(() => window.__game.worldRoot.getObjectByName('yard-night-light').intensity > 100, null, { timeout: 10000 });
  if (process.env.TIKK_YARD_SCREENSHOT) {
    const jpg = await page.evaluate((hour) => {
      const g = window.__game, camera = g.viewCamera.clone();
      g.time.setHour(hour);
      g.world.dayNight.update(.016, g.player.position);
      g.systems.get('tikk-port-yard').update();
      camera.position.set(-595.8, 3.8, -520.5);
      camera.lookAt(-618.5, 3.4, -508);
      camera.fov = 52; camera.aspect = 676 / 448; camera.updateProjectionMatrix();
      g.renderer.setPixelRatio(1); g.renderer.setSize(676, 448, false);
      g.renderer.shadowMap.enabled = false;
      g.renderer.realRender(g.scene, camera);
      return { error: g.renderer.getContext().getError(), jpeg: g.renderer.domElement.toDataURL('image/jpeg', .94).split(',')[1] };
    }, Number(process.env.TIKK_YARD_HOUR || 19.72));
    assert.equal(jpg.error, 0);
    await writeFile(process.env.TIKK_YARD_SCREENSHOT, Buffer.from(jpg.jpeg, 'base64'));
  }
  await page.evaluate(() => {
    const g = window.__game;
    g.player.teleport(g.world.landmarks.byId('store_downtown').door);
  });
  await page.waitForFunction(() => !window.__game.worldRoot.getObjectByName('tikk-port-yard').visible, null, {timeout:10000});
  for (const mode of ['&yard=off', '&port=classic']) {
    await page.goto(base + gamePath + mode, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__GAME_READY__ === true, null, {timeout:30000});
    assert.equal(await page.evaluate(() => !!window.__game.worldRoot.getObjectByName('tikk-port-yard')), false);
  }
  assert.deepEqual(errors, []);
  console.log('Yard smoke: paving, open collider gate, fence, local models, bounded night light and opt-outs verified.');
} finally {
  await browser.close();
}
