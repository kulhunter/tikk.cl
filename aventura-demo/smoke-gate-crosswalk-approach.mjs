import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  for (const platform of ['desktop', 'phone']) {
    const phone = platform === 'phone';
    const page = await browser.newPage(phone ? {
      ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1,
    } : { viewport: { width: 1024, height: 620 } });
    try {
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        Object.defineProperty(window, '__game', { configurable: true, set(g) {
          Object.defineProperty(window, '__game', { value: g, configurable: true });
          const draw = g.renderer.render.bind(g.renderer);
          g.renderer.render = (scene, camera) => {
            if (scene !== g.scene || window.__drawTikkTest) return draw(scene, camera);
          };
        } });
      });
      await page.goto(home.href, { waitUntil: 'domcontentloaded' });
      const start = page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' });
      if (phone) await start.tap({ timeout: 60000 });
      else await start.click({ timeout: 60000 });
      const frame = page.frames().find(item => item.url().includes('/aventura-demo/leonida/'));
      await frame.waitForFunction(() => window.__GAME_READY__ && window.__TIKK_PBR_READY__);
      const result = await frame.evaluate(() => {
        const g = window.__game;
        const hardware = g.worldRoot.getObjectByName('tikk-gate-street-hardware');
        const geom = hardware.geometry, points = geom.getAttribute('position');
        const bars = [];
        // The approach strips are the six final quads in the existing street-detail batch.
        for (let i = points.count - 24; i < points.count; i += 4) {
          const x = [], y = [], z = [];
          for (let j = i; j < i + 4; j++) { x.push(points.getX(j)); y.push(points.getY(j)); z.push(points.getZ(j)); }
          bars.push({
            x: (Math.min(...x) + Math.max(...x)) / 2, z: (Math.min(...z) + Math.max(...z)) / 2,
            width: Math.max(...x) - Math.min(...x), depth: Math.max(...z) - Math.min(...z),
            y: y[0], ground: g.physics.groundHeightAt((Math.min(...x) + Math.max(...x)) / 2, (Math.min(...z) + Math.max(...z)) / 2),
          });
        }
        const near = bars.find(bar => Math.abs(bar.z + 816.75) < .03);
        if (!near) return { bars };
        g.time.setHour(13);
        const camera = g.viewCamera.clone();
        camera.position.set(near.x, 3.4, near.z - 5);
        camera.lookAt(near.x, 0, near.z + 2);
        camera.updateMatrixWorld();
        const gl = g.renderer.getContext(), size = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const capture = () => {
          const buf = new Uint8Array(size[0] * size[1] * 4);
          g.renderer.info.reset();
          g.renderer.render(g.scene, camera);
          gl.readPixels(0, 0, size[0], size[1], gl.RGBA, gl.UNSIGNED_BYTE, buf);
          return { buf, calls: g.renderer.info.render.calls, triangles: g.renderer.info.render.triangles };
        };
        window.__drawTikkTest = true;
        const indices = geom.index.count;
        try {
          geom.setDrawRange(0, indices - 36);
          const before = capture();
          geom.setDrawRange(0, indices);
          const after = capture();
          let changed = 0;
          for (let i = 0; i < after.buf.length; i += 4) {
            if (after.buf[i] - before.buf[i] > 18 && after.buf[i + 1] - before.buf[i + 1] > 18) changed++;
          }
          return { bars, changed, calls: [before.calls, after.calls], triangles: after.triangles - before.triangles, glError: gl.getError() };
        } finally {
          geom.setDrawRange(0, Infinity);
          window.__drawTikkTest = false;
        }
      });
      const bars = result.bars.sort((a, b) => a.z - b.z);
      assert.equal(bars.length, 6);
      assert.deepEqual(bars.map(bar => Math.round(bar.z * 4) / 4), [-818, -816.75, -815.5, -784.5, -783.25, -782]);
      assert.ok(bars.slice(0, 3).every(bar => Math.abs(bar.x + 201.75) < .1), 'north strips lie on incoming lane');
      assert.ok(bars.slice(3).every(bar => Math.abs(bar.x + 198.25) < .1), 'south strips lie on incoming lane');
      for (const bar of bars) {
        assert.ok(bar.width > 2.6 && bar.width < 3.5 && bar.depth > .17 && bar.depth < .23);
        assert.ok(bar.ground !== null && Math.abs(bar.ground) < .022 && bar.y >= bar.ground && bar.y - bar.ground < .05, 'paint follows the flat roadway');
      }
      assert.ok(result.changed > 45, JSON.stringify(result));
      assert.equal(result.calls[0], result.calls[1]);
      assert.equal(result.triangles, 12);
      assert.equal(result.glError, 0);
      assert.deepEqual(errors, []);
      console.log(platform, result);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
