import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

const base = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const chrome = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
const spots = [
  ['waffle_hut', 'mural-cerro-y-puerto'],
  ['store_gellhorn', 'placa-la-darsena'],
  ['gas_station', 'placa-km-13'],
];
try {
  const page = await chrome.newPage({ viewport: { width: 760, height: 500 } });
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (e) => {
    if (e.type() === 'error' && e.text().includes('system:tikk-port-signage')) failures.push(e.text());
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', {
      configurable: true,
      set(game) {
        Object.defineProperty(window, '__game', { value: game, configurable: true });
        game.renderer.actualRender = game.renderer.render.bind(game.renderer);
        game.renderer.render = () => {};
      },
    });
  });
  await page.goto(base + '/aventura-demo/leonida/?cargo=off', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Jugar como Dan/i }).click({ timeout: 55000 });
  assert.deepEqual(await page.evaluate(() => window.__game.worldRoot.getObjectByName('tikk-port-signage').children.map((o) => o.name)), spots.map((s) => s[1]));
  for (const [id, name] of spots) {
    await page.evaluate((id) => {
      const g = window.__game, place = g.world.landmarks.byId(id);
      g.player.teleport(place.door, place.doorHeading);
      g.time.setHour(14);
    }, id);
    await page.waitForFunction((name) => {
      const o = window.__game.worldRoot.getObjectByName(name);
      return o?.visible && o.getObjectByName('painted-face')?.material.emissiveIntensity > .04;
    }, name);
    const dimensions = await page.evaluate((name) => {
      const sign = window.__game.worldRoot.getObjectByName(name).getObjectByName('painted-face');
      const canvas = sign.material.map.image;
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 128) colors.add(pixels[i] + ',' + pixels[i + 1] + ',' + pixels[i + 2]);
      return { width: canvas.width, height: canvas.height, colors: colors.size };
    }, name);
    assert.equal(dimensions.width, 768);
    assert.equal(dimensions.height, 288);
    assert.ok(dimensions.colors > 20, 'not a blank or broken texture');
  }
  await page.evaluate(() => window.__game.time.setHour(23));
  await page.waitForFunction(() => window.__game.worldRoot.getObjectByName('placa-km-13').getObjectByName('painted-face').material.emissiveIntensity > .3);

  if (process.env.TIKK_SIGNAGE_SCREENSHOT) {
    await page.evaluate(() => {
      const g = window.__game;
      g.time.setHour(14.2);
      const l = g.world.landmarks.byId('waffle_hut');
      g.player.teleport(l.door, l.doorHeading);
    });
    await page.waitForFunction(() => window.__game.worldRoot.getObjectByName('mural-cerro-y-puerto').visible);
    const frame = await page.evaluate(() => {
      const g = window.__game, camera = g.viewCamera.clone();
      const target = g.worldRoot.getObjectByName('mural-cerro-y-puerto').position;
      camera.position.set(target.x + 10, 2.65, target.z + 4.3);
      camera.lookAt(target.x, target.y, target.z);
      camera.fov = 58; camera.aspect = 1.52; camera.updateProjectionMatrix();
      g.renderer.setPixelRatio(1);
      g.renderer.setSize(608, 400, false);
      g.renderer.shadowMap.enabled = false;
      g.renderer.actualRender(g.scene, camera);
      return { error: g.renderer.getContext().getError(), png: g.renderer.domElement.toDataURL('image/png').split(',')[1] };
    });
    assert.equal(frame.error, 0);
    await writeFile(process.env.TIKK_SIGNAGE_SCREENSHOT, Buffer.from(frame.png, 'base64'));
  }
  await page.evaluate(() => {
    const g = window.__game;
    g.player.teleport(g.world.landmarks.byId('store_downtown').door);
  });
  await page.waitForFunction(() => window.__game.worldRoot.getObjectByName('tikk-port-signage').children.every((x) => !x.visible));
  for (const mode of ['?port=classic', '?signage=off']) {
    await page.goto(base + '/aventura-demo/leonida/' + mode, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.__GAME_READY__ === true);
    assert.equal(await page.evaluate(() => !!window.__game.worldRoot.getObjectByName('tikk-port-signage')), false);
  }
  assert.deepEqual(failures, []);
  console.log('Signage smoke: 3 names, original textures, nighttime readability, range culling and classic/off passed.');
} finally {
  await chrome.close();
}
