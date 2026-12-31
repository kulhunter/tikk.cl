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
        if (!window.__TIKK_SLAB_CAPTURE__ || window.__TIKK_SLAB_PROOF__) return;
        const road = game.worldRoot.getObjectByName('roads:street');
        const upgraded = [];
        game.worldRoot.traverse(mesh => {
          if (mesh.isMesh && mesh.material.customProgramCacheKey?.() === 'tikk-street-v2-concrete') upgraded.push(mesh);
        });
        if (!upgraded.length) throw Error('no concrete batches');
        const variants = new Map(upgraded.map(mesh => [mesh.material, null]));
        for (const shader of variants.keys()) {
          const baseline = shader.clone();
          baseline.customProgramCacheKey = () => 'test-original-concrete';
          baseline.onBeforeCompile = (program, renderer) => {
            shader.onBeforeCompile(program, renderer);
            if (!program.fragmentShader.includes('TIKK_SLAB_WEATHER_BEGIN')) throw Error('missing fixture boundaries');
            program.fragmentShader = program.fragmentShader.replace(/[/][/] TIKK_SLAB_WEATHER_BEGIN[\s\S]*?[/][/] TIKK_SLAB_WEATHER_END/, '');
          };
          variants.set(shader, baseline);
        }
        const sources = upgraded.map(mesh => mesh.material);
        const gl = game.renderer.getContext();
        camera.position.set(-208.3, 2.55, -779.2);
        camera.lookAt(-207.5, .10, -765);
        camera.updateMatrixWorld(true);
        const sample = original => {
          upgraded.forEach((mesh, i) => { mesh.material = original ? variants.get(sources[i]) : sources[i]; });
          game.renderer.info.reset();
          render(scene, camera);
          const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
          const rgba = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
          return { rgba, w, h, draws: game.renderer.info.render.calls, image: gl.canvas.toDataURL('image/png') };
        };
        let before, after;
        try {
          before = sample(true);
          after = sample(false);
        } finally {
          upgraded.forEach((mesh, i) => { mesh.material = sources[i]; });
          for (const baseline of variants.values()) baseline.dispose();
        }
        let changed = 0, asphaltChanged = 0;
        for (let i = 0; i < before.rgba.length; i += 4) {
          const maxDelta = Math.max(...[0, 1, 2].map(channel => Math.abs(before.rgba[i + channel] - after.rgba[i + channel])));
          if (maxDelta >= 4) changed++;
          const x = (i / 4) % after.w, y = Math.floor(i / 4 / after.w);
          // This crop is inside the road, clear of both curbs and the HUD.
          if (x > after.w * .025 && x < after.w * .15 &&
              y > after.h * .49 && y < after.h * .55 && maxDelta) asphaltChanged++;
        }
        window.__TIKK_SLAB_PROOF__ = {
          width: after.w, height: after.h, changed, asphaltChanged, draws: [before.draws, after.draws], glError: gl.getError(),
          concreteBatches: upgraded.length, roadVariant: road.material.customProgramCacheKey(),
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
  await frame.evaluate(() => { window.__TIKK_SLAB_CAPTURE__ = true; });
  await frame.waitForFunction(() => window.__TIKK_SLAB_PROOF__, null, { timeout: 60000 });
  const { imageBefore, imageAfter, ...proof } = await frame.evaluate(() => window.__TIKK_SLAB_PROOF__);
  assert.ok(proof.concreteBatches > 0);
  assert.match(proof.roadVariant, /^tikk-street-v[0-9]+-road$/);
  assert.ok(proof.height > proof.width && proof.changed > 1000, JSON.stringify(proof));
  assert.ok(proof.changed < proof.width * proof.height * .65, 'only local visible surfaces should change');
  assert.equal(proof.asphaltChanged, 0);
  assert.equal(proof.draws[0], proof.draws[1]);
  assert.equal(proof.glError, 0);
  assert.deepEqual(errors, []);
  if (process.env.TIKK_SCREENSHOT_DIR) {
    for (const [name, image] of [['sidewalk-before', imageBefore], ['sidewalk-after', imageAfter]]) {
      writeFileSync(resolve(process.env.TIKK_SCREENSHOT_DIR, name + '.png'), Buffer.from(image.split(',')[1], 'base64'));
    }
  }
  console.log('Sidewalk patina / mobile WebGL:', proof);
} finally {
  await browser.close();
}
