import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({
    ...devices['iPhone 11'], defaultBrowserType: 'chromium', reducedMotion: 'no-preference',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  const gameUI = page.frameLocator('#world');
  await gameUI.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(() => window.__game?.camera.mode === 'thirdPerson');
  const fire = () => frame.evaluate(() => {
    const game = window.__game;
    game.camera.shake(.4, 6);
    game.camera.fovKick(12);
  });
  const followingFrame = () => frame.evaluate(() => new Promise(ok => {
    requestAnimationFrame(() => requestAnimationFrame(ok));
  }));
  const sample = () => frame.evaluate(() => {
    const { camera, viewCamera } = window.__game;
    return { offset: camera.position.distanceTo(viewCamera.position),
      kick: Math.abs(viewCamera.fov - camera.fov) };
  });
  const normal = async () => {
    await fire();
    await followingFrame();
    const state = await sample();
    assert.ok(state.offset > .03 && state.kick > 2, JSON.stringify(state));
  };
  const calm = async () => {
    await followingFrame();
    const state = await sample();
    assert.ok(state.offset < .001 && state.kick < .03, JSON.stringify(state));
  };
  await normal();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frame.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await calm(); // System setting clears an existing effect without a page reload.
  await fire();
  await calm();

  const yaw = await frame.evaluate(() => window.__game.camera.yaw);
  await frame.evaluate(() => window.__game.input.look(48, -12));
  await frame.waitForFunction(prev => Math.abs(window.__game.camera.yaw - prev) > .035, yaw);
  await gameUI.getByRole('button', { name: 'Acciones', exact: true }).tap();
  await gameUI.getByRole('button', { name: 'Cambiar vista', exact: true }).tap();
  await frame.waitForFunction(() => window.__game.camera.mode === 'firstPerson');
  await calm();

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await frame.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  await calm(); // Old impulses must not resume.
  await normal(); // New impulses still work when allowed.
  assert.deepEqual(errors, []);
  console.log('Home → Dan: platform reduced motion removes live/new motion effects, preserves camera input and perspective, and restores only new effects when switched off.');
} finally {
  await browser.close();
}
