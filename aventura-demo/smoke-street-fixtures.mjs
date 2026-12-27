import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

// Run from the production build, served at the real homepage.
const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 });
  const faults = [], external = [];
  page.on('pageerror', error => faults.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('WebGLProgram')) faults.push(msg.text());
  });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === home.origin) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      const render = game.renderer.render.bind(game.renderer);
      game.renderer.render = (scene, camera) => {
        if (scene !== game.scene) return render(scene, camera);
        if (!window.__TIKK_TEST_FIXTURES__ || window.__TIKK_FIXTURE_PROOF__) return;
        const batch = game.worldRoot.getObjectByName('tikk-gate-street-hardware');
        const { geometry } = batch;
        const added = 2 * 13 * 36; // 13 boxes per cluster, 36 indices per box.
        const fullCount = geometry.index.count;
        const pos = geometry.getAttribute('position');
        const tall = [];
        for (let i = 0; i < pos.count; i++) {
          if (pos.getY(i) > .45) tall.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
        }
        const clearance = tall.reduce((min, [x, y, z]) => {
          const near = game.world.roadGraph.nearestSidewalkPoint({ x, y, z });
          return near ? Math.min(min, Math.hypot(x - near.point.x, z - near.point.z)) : min;
        }, 100);
        const gl = game.renderer.getContext();
        camera.position.set(-204.1, 2.2, -776.1);
        camera.lookAt(-211.65, .75, -768.3);
        camera.updateMatrixWorld(true);
        const capture = (start, count) => {
          geometry.setDrawRange(start, count);
          game.renderer.info.reset();
          render(scene, camera);
          const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return { pixels, w, h, draws: game.renderer.info.render.calls, image: gl.canvas.toDataURL('image/png') };
        };
        // Same frame, camera and lighting; omit only the first fixture boxes.
        const old = capture(added, fullCount - added), next = capture(0, fullCount);
        geometry.setDrawRange(0, Infinity);
        let changed = 0;
        for (let i = 0; i < old.pixels.length; i += 4) {
          if ([0, 1, 2].some(c => Math.abs(old.pixels[i + c] - next.pixels[i + c]) >= 8)) changed++;
        }
        window.__TIKK_FIXTURE_PROOF__ = {
          width: next.w, height: next.h, changed, oldDraws: old.draws, nextDraws: next.draws,
          oldImage: old.image, nextImage: next.image, glError: gl.getError(),
          tall, clearance, worldRootBatches: game.worldRoot.children.filter(o => o.name === batch.name).length,
        };
      };
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 80000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  assert.ok(frame);
  await frame.waitForFunction(() => window.__GAME_READY__ && window.__TIKK_PBR_READY__ === true);
  await frame.evaluate(() => { window.__TIKK_TEST_FIXTURES__ = true; });
  await frame.waitForFunction(() => window.__TIKK_FIXTURE_PROOF__, null, { timeout: 90000 });
  const { oldImage, nextImage, tall, ...proof } = await frame.evaluate(() => window.__TIKK_FIXTURE_PROOF__);
  assert.ok(tall.some(([x, y]) => x < -211 && y > 1.1) && tall.some(([x, y]) => x > -189 && y > 1.1), 'both clusters placed');
  assert.ok(tall.every(([x, , z]) => Math.abs(x + 200) > 11 && Math.abs(z + 800) > 20), 'all raised geometry outside sidewalks');
  assert.ok(proof.clearance > 2 && proof.clearance < 20, 'all fixture columns clear the nearest sidewalk width');
  assert.ok(proof.height > proof.width && proof.changed >= 80, 'the fixtures visibly alter the mobile frame');
  assert.equal(proof.oldDraws, proof.nextDraws);
  assert.equal(proof.worldRootBatches, 1);
  assert.equal(proof.glError, 0);
  assert.deepEqual(faults, []);
  assert.deepEqual(external, []);
  if (process.env.TIKK_SCREENSHOT_DIR) {
    for (const [name, image] of [['fixtures-before', oldImage], ['fixtures-after', nextImage]]) {
      writeFileSync(resolve(process.env.TIKK_SCREENSHOT_DIR, name + '.png'), Buffer.from(image.split(',')[1], 'base64'));
    }
  }
  console.log('Gate Road hardware / mobile WebGL:', proof);
} finally {
  await browser.close();
}
