import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

// Build and serve the actual repository root, as with smoke-street-detail.mjs.
const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('WebGLProgram')) errors.push(msg.text());
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === home.origin ? route.continue() : route.abort());
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      const render = game.renderer.render.bind(game.renderer);
      game.renderer.render = (scene, camera) => {
        if (scene !== game.scene) return render(scene, camera);
        if (!window.__TIKK_TURF_CAPTURE__ || window.__TIKK_TURF_PROOF__) return;
        const mainland = game.worldRoot.getObjectByName('ground:mainland');
        const island = game.worldRoot.getObjectByName('ground:island');
        const swamp = game.worldRoot.getObjectByName('ground:swamp');
        const shader = mainland.material;
        const baseline = shader.clone(); // Material.clone preserves maps, not compile hooks.
        const gl = game.renderer.getContext();
        camera.position.set(-205.5, 3.45, -782);
        camera.lookAt(-218.8, .25, -756);
        camera.updateMatrixWorld(true);
        const sample = material => {
          mainland.material = material;
          game.renderer.info.reset();
          render(scene, camera);
          const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
          const rgba = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
          return { rgba, w, h, draws: game.renderer.info.render.calls, image: gl.canvas.toDataURL('image/png') };
        };
        let before, after;
        try {
          before = sample(baseline);
          after = sample(shader);
        } finally {
          mainland.material = shader;
          baseline.dispose();
        }
        let changed = 0, sidewalkChanged = 0;
        for (let i = 0; i < before.rgba.length; i += 4) {
          const maxDelta = Math.max(absDelta(i), absDelta(i + 1), absDelta(i + 2));
          if (maxDelta < 5) continue;
          changed++;
          // Bottom-left tile is sidewalk in this fixture angle; keep it unaltered.
          const x = (i / 4) % after.w, y = Math.floor(i / 4 / after.w);
          if (x < after.w * .15 && y < after.h * .25) sidewalkChanged++;
        }
        function absDelta(i) {
          return Math.abs(before.rgba[i] - after.rgba[i]);
        }
        window.__TIKK_TURF_PROOF__ = {
          width: after.w, height: after.h, changed, sidewalkChanged, draws: [before.draws, after.draws], glError: gl.getError(),
          variants: [mainland, island, swamp].map(mesh => mesh.material.customProgramCacheKey().includes('tikk-mainland-turf')),
          imageBefore: before.image, imageAfter: after.image,
        };
      };
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  assert.ok(frame);
  await frame.waitForFunction(() => window.__GAME_READY__ && window.__TIKK_PBR_READY__ === true);
  await frame.evaluate(() => { window.__TIKK_TURF_CAPTURE__ = true; });
  await frame.waitForFunction(() => window.__TIKK_TURF_PROOF__, null, { timeout: 60000 });
  const { imageBefore, imageAfter, ...proof } = await frame.evaluate(() => window.__TIKK_TURF_PROOF__);
  assert.deepEqual(proof.variants, [true, false, false], 'only mainland gets the turf variant');
  assert.ok(proof.height > proof.width && proof.changed > 1000, JSON.stringify(proof));
  assert.equal(proof.sidewalkChanged, 0);
  assert.equal(proof.draws[0], proof.draws[1]);
  assert.equal(proof.glError, 0);
  assert.deepEqual(errors, []);
  if (process.env.TIKK_SCREENSHOT_DIR) {
    for (const [name, image] of [['mainland-before', imageBefore], ['mainland-after', imageAfter]]) {
      writeFileSync(resolve(process.env.TIKK_SCREENSHOT_DIR, name + '.png'), Buffer.from(image.split(',')[1], 'base64'));
    }
  }
  console.log('Mainland turf / mobile WebGL:', proof);
} finally {
  await browser.close();
}
