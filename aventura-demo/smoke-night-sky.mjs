import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 });
  const faults = [], external = [];
  page.on('pageerror', error => faults.push(error.message));
  page.on('console', event => { if (event.type() === 'error' && event.text().includes('WebGLProgram')) faults.push(event.text()); });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === home.origin) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.actualRender = g.renderer.render.bind(g.renderer);
      g.renderer.render = () => {};
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  assert.ok(frame);
  await frame.waitForFunction(() => window.__GAME_READY__ && window.__TIKK_PBR_READY__ === true);
  for (const [name, hour] of [['day', 13], ['night', 23], ['dusk', 18.8], ['dawn', 6.45]]) {
    const photo = await frame.evaluate(async hour => {
      const g = window.__game, r = g.renderer;
      g.time.clockRunning = false;
      g.time.setHour(hour);
      g.traffic?.setDensity(0);
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      const cam = g.viewCamera.clone();
      cam.position.set(-198, 3.5, -787);
      cam.lookAt(-198, 3.9, -739);
      cam.fov = 56; cam.aspect = 390 / 630; cam.updateProjectionMatrix();
      r.setPixelRatio(1); r.setSize(390, 630, false);
      r.info.reset();
      r.actualRender(g.scene, cam);
      const gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixel = (x, y) => {
        const p = new Uint8Array(4);
        gl.readPixels(Math.round(x * w), Math.round(y * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
        return [...p].slice(0, 3);
      };
      return { sky: [pixel(.42, .89), pixel(.50, .82), pixel(.56, .75)], night: g.world.night01,
        draws: r.info.render.calls, glError: gl.getError(), png: r.domElement.toDataURL('image/png').split(',')[1] };
    }, hour);
    const { png, ...metrics } = photo;
    console.log(name, metrics);
    if (process.env.TIKK_SKY_SHOT) await writeFile(process.env.TIKK_SKY_SHOT + '-' + name + '.png', Buffer.from(png, 'base64'));
    assert.equal(photo.glError, 0);
    assert.ok(photo.draws > 1);
    if (name === 'day') assert.ok(photo.night < .05 && photo.sky.every(rgb => rgb[2] > 150));
    if (name === 'night') assert.ok(photo.night > .95 && photo.sky.every(rgb => rgb[2] < 145 && rgb[2] > rgb[0] && rgb[2] > 15), 'night must have a dim blue sky');
    if (name === 'dusk' || name === 'dawn') assert.ok(photo.sky.every(rgb => Math.max(...rgb) > 60), 'twilight remains visible');
  }
  assert.deepEqual(faults, []);
  assert.deepEqual(external, []);
} finally {
  await browser.close();
}
