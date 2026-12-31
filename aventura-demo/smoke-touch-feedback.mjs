import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 320, height: 568 } });
  const page = await phone.newPage();
  page.setDefaultTimeout(9000);
  const fatal = [];
  page.on('pageerror', e => fatal.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  await view.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const cdp = await phone.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const look = view.locator('.tikk-touch-look');
  const hint = view.locator('.tikk-touch-look-hint');
  const stick = view.locator('.tikk-touch-stick');

  await frame.waitForFunction(() => window.__GAME_READY__ && !window.__game.input.isBlocked);
  // This smoke exercises the basic touch layer; the guide has its own
  // smoke covering swipes through the text and its two controls.
  await view.getByRole('button', { name: 'Ahora no', exact: true }).tap();
  await hint.waitFor();
  async function swipeAndMeasure() {
    await look.waitFor();
    const box = await look.boundingBox();
    const x = Math.round(box.x + 42), y = Math.round(box.y + 85);
    const yaw = await frame.evaluate(() => window.__game.camera.yaw);
    await touch('touchStart', [{ id: 1, x, y }]);
    await frame.waitForFunction(() => document.querySelector('.tikk-touch-look').classList.contains('is-active'));
    await touch('touchMove', [{ id: 1, x: x + 52, y }]);
    await frame.waitForFunction(y => Math.abs(window.__game.camera.yaw - y) > .07, yaw);
    const delta = await frame.evaluate(y => Math.abs(window.__game.camera.yaw - y), yaw);
    await touch('touchEnd', []);
    await frame.waitForFunction(() => !document.querySelector('.tikk-touch-look').classList.contains('is-active'));
    return delta;
  }
  const portrait = await swipeAndMeasure();
  await hint.waitFor({ state: 'hidden' });
  assert.ok(portrait > .2);
  const wheel = await stick.boundingBox();
  const center = { id: 1, x: wheel.x + wheel.width / 2, y: wheel.y + wheel.height / 2 };
  await touch('touchStart', [center]);
  await touch('touchMove', [{ ...center, y: center.y - 36 }]);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyW') &&
    document.querySelector('.tikk-touch-stick').classList.contains('is-active'));
  await page.setViewportSize({ width: 568, height: 320 });
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyW') &&
    !document.querySelector('.tikk-touch-stick').classList.contains('is-active'));
  await touch('touchCancel', []);
  const landscape = await swipeAndMeasure();
  assert.ok(Math.abs(landscape - portrait) < .03, `52px drag rotated ${portrait} rad portrait and ${landscape} landscape`);

  // Fixture the existing engine prompt, then verify that a real touch feeds one distinct key to Input.
  await frame.evaluate(() => {
    const g = window.__game;
    const hold = g.input.hold.bind(g.input);
    window.__nearbyPresses = [];
    g.input.hold = (code) => { window.__nearbyPresses.push(code); hold(code); };
    const ui = g.ui;
    const clear = ui.clearPrompt.bind(ui);
    ui.clearPrompt = (code) => { if (code !== 'KeyY') clear(code); };
    ui.prompt('KeyY', 'Hablar con un vecino');
  });
  const nearby = view.locator('.tikk-touch-nearby');
  const talk = nearby.getByRole('button', { name: 'Hablar con un vecino', exact: true });
  await talk.waitFor();
  await talk.tap();
  await frame.waitForFunction(() => window.__nearbyPresses.includes('KeyY'));
  assert.deepEqual(await frame.evaluate(() => window.__nearbyPresses), ['KeyY']);
  await talk.evaluate(el => el.addEventListener('gotpointercapture', e => {
    window.__nearbyCapture = e.pointerId;
  }, { once: true }));
  const bounds = await talk.boundingBox();
  const finger = { id: 20, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  await touch('touchStart', [finger]);
  await touch('touchMove', [{ ...finger, x: finger.x + 2 }]);
  await frame.waitForFunction(() => window.__nearbyCapture !== undefined);
  await talk.evaluate(el => {
    if (!el.hasPointerCapture(window.__nearbyCapture)) throw new Error('Expected implicit capture');
    el.releasePointerCapture(window.__nearbyCapture);
  });
  await touch('touchMove', [{ ...finger, y: finger.y - 90 }]);
  await touch('touchEnd', []);
  assert.deepEqual(await frame.evaluate(() => window.__nearbyPresses), ['KeyY'], 'interrupted touch is not an action');
  // The next pointerup must work even if the browser emits no click.
  await frame.evaluate(() => {
    window.__nearbyPresses = [];
    document.addEventListener('click', event => {
      if (!(event.target instanceof Element) || !event.target.closest('.tikk-touch-nearby')) return;
      event.stopImmediatePropagation();
    }, { capture: true, once: true });
  });
  await talk.tap();
  await frame.waitForFunction(() => window.__nearbyPresses.includes('KeyY'));
  assert.deepEqual(await frame.evaluate(() => window.__nearbyPresses), ['KeyY']);
  await view.getByRole('button', { name: 'Acciones', exact: true }).tap();
  await nearby.waitFor({ state: 'hidden' });
  assert.deepEqual(fatal, []);
  console.log('Touch feedback smoke: camera/joystick feedback, drag hint dismissal, rotation cleanup, matched camera sensitivity, one contextual touch input.');
} finally {
  await browser.close();
}
