import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

// Run after building /aventura-demo/leonida/. Serve the repo root locally.
const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  for (const mode of ['gate', 'street', 'street-classic']) {
    const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 });
    const external = [];
    const faults = [];
    try {
      await page.route('**/*', route => {
        if (new URL(route.request().url()).origin === home.origin) return route.continue();
        external.push(route.request().url());
        return route.abort();
      });
      page.on('pageerror', error => faults.push(error.message));
      page.on('console', entry => {
        if (entry.type() === 'error' && entry.text().includes('WebGLProgram')) faults.push(entry.text());
      });
      await page.addInitScript(() => {
        Object.defineProperty(window, '__game', { configurable: true, set(game) {
          Object.defineProperty(window, '__game', { configurable: true, value: game });
          const render = game.renderer.render.bind(game.renderer);
          let frames = 0;
          game.renderer.render = (scene, camera) => {
            if (scene !== game.scene) return render(scene, camera);
            if (!window.__TIKK_STREET_CAPTURE__ || window.__TIKK_STREET_PROOF__) return;
            render(scene, camera);
            if (++frames < 2) return;
            const gl = game.renderer.getContext();
            const pixel = new Uint8Array(4);
            gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            window.__TIKK_STREET_PROOF__ = {
              frame: gl.canvas.toDataURL('image/jpeg', .92), pixel: [...pixel], glError: gl.getError(),
              viewport: [gl.drawingBufferWidth, gl.drawingBufferHeight], draws: game.renderer.info.render.calls,
              quality: game.quality.name, aspect: camera.aspect,
              albedo: game.worldRoot.getObjectByName('roads:street').material.customProgramCacheKey().startsWith('tikk-street'),
              trees: game.worldRoot.getObjectByName('tikk-gate-street-canopy')?.count ?? 0,
              ring: game.scene.getObjectByName('mission-marker-m1')?.geometry.type,
              x: game.player.position.x, z: game.player.position.z,
            };
          };
        } });
      });
      const classic = mode === 'street-classic';
      const url = classic ? new URL('aventura-demo/leonida/?world=offline&street=classic', home) : home;
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      const ui = classic ? page : page.frameLocator('#world');
      await ui.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 80000 });
      const frame = page.frames().find(item => item.url().includes('/aventura-demo/leonida/'));
      assert.ok(frame);
      await frame.waitForFunction(() => window.__GAME_READY__ && window.__TIKK_PBR_READY__ === true);
      await frame.evaluate(mode => {
        const g = window.__game;
        if (mode !== 'gate') {
          g.player.teleport({ x: -200.4, y: .06, z: -777 });
          g.camera.setOrbit(Math.PI, .18);
          g.camera.snap();
        }
        window.__TIKK_STREET_CAPTURE__ = true;
      }, mode);
      await frame.waitForFunction(() => window.__TIKK_STREET_PROOF__, null, { timeout: 90000 });
      const { frame: jpeg, ...proof } = await frame.evaluate(() => window.__TIKK_STREET_PROOF__);
      assert.equal(proof.glError, 0);
      assert.ok(proof.viewport[1] > proof.viewport[0] && proof.aspect < 1);
      assert.equal(proof.quality, 'balanced');
      assert.ok(proof.pixel.some((channel, i) => i < 3 && channel > 0), 'not a blank frame');
      assert.equal(proof.albedo, !classic);
      if (mode === 'gate') {
        assert.equal(proof.ring, 'RingGeometry');
        assert.ok(Math.abs(proof.x + 200) < 1 && Math.abs(proof.z + 822) < 1, 'starting location did not move');
      }
      if (classic) assert.equal(proof.trees, 0); else assert.equal(proof.trees, 24);
      assert.deepEqual(external, []);
      assert.deepEqual(faults, []);
      if (process.env.TIKK_SCREENSHOT_DIR) {
        writeFileSync(resolve(process.env.TIKK_SCREENSHOT_DIR, mode + '.jpg'), Buffer.from(jpeg.split(',')[1], 'base64'));
      }
      console.log(mode, proof);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
