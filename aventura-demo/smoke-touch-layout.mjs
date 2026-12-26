import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
  viewport: { width: 320, height: 568 } });
try {
  const page = await phone.newPage();
  page.setDefaultTimeout(8500);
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
  const action = async (name) => {
    await view.getByRole('button', { name: 'Acciones', exact: true }).tap();
    await view.getByRole('button', { name, exact: true }).tap();
  };
  const bounds = async (selector) => {
    const result = await frame.evaluate(selector => {
      return [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length).map(el => {
        const r = el.getBoundingClientRect();
        return { name: el.textContent.trim(), w: r.width, h: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
          width: innerWidth, height: innerHeight };
      });
    }, selector);
    assert.ok(result.length > 0, 'layout has visible controls');
    for (const r of result) assert.ok(r.left >= -1 && r.top >= -1 && r.right <= r.width + 1 && r.bottom <= r.height + 1, JSON.stringify(r));
    return result;
  };
  await view.locator('.tikk-touch-stick').waitFor();
  await bounds('.tikk-touch-tools button, .tikk-touch-controls button, .tikk-touch-stick');
  await view.getByRole('button', { name: 'Acciones', exact: true }).tap();
  assert.equal((await bounds('#tikk-touch-actions button')).length, 6);
  await view.getByRole('button', { name: 'Cambiar vista' }).tap();
  await frame.waitForFunction(() => window.__game.camera.mode === 'firstPerson');
  console.log('320×568 portrait: toolbar, 6 actions and first person');

  const cdp = await phone.newCDPSession(page);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const holdForward = async () => {
    const r = await view.locator('.tikk-touch-stick').boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    await touch('touchStart', [{ id: 1, x, y }]);
    await touch('touchMove', [{ id: 1, x, y: y - 36 }]);
    await frame.waitForFunction(() => window.__game.input.isDown('KeyW'));
  };
  const releaseCheck = () => frame.waitForFunction(() =>
    !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some(code => window.__game.input.isDown(code)), null, { timeout: 3000 });
  await holdForward();
  await page.setViewportSize({ width: 568, height: 320 });
  await releaseCheck(); // No touchend/cancel dispatched before this check.
  await touch('touchCancel', []);
  await frame.waitForFunction(() => innerWidth > innerHeight);
  await bounds('.tikk-touch-tools button, .tikk-touch-controls button, .tikk-touch-stick');
  await view.getByRole('button', { name: 'Acciones', exact: true }).tap();
  assert.equal((await bounds('#tikk-touch-actions button')).length, 6);
  await view.getByRole('button', { name: 'Cambiar vista' }).tap();
  await frame.waitForFunction(() => window.__game.camera.mode === 'thirdPerson');
  await action('Cambiar vista');
  await frame.waitForFunction(() => window.__game.camera.mode === 'firstPerson');
  console.log('568×320 landscape: movement reset, all 6 actions reachable, camera toggles both ways');

  await frame.evaluate(() => {
    const g = window.__game, station = g.worldRoot.getObjectByName('tikk-dispatch').position;
    g.player.teleport({ x: station.x - 1.35, y: .2, z: station.z });
  });
  console.log(await frame.evaluate(() => { const g = window.__game; return [g.player.position.toArray(), g.worldRoot.getObjectByName('tikk-dispatch').position.toArray(), g.input.isBlocked, g.state.interior, g.state.blips.filter(b => b.id.startsWith('tikk-')), g.ui.isModal, g.missions?.active]; }));
  await frame.waitForFunction(() => window.__game.state.prompts.some(p => p.key === 'KeyN'));
  await action('Mesa de despacho');
  const board = view.locator('#tikk-dispatch');
  await board.waitFor();
  await bounds('#tikk-dispatch, #tikk-dispatch button');
  await board.getByRole('button', { name: /Hielo/ }).tap();
  await frame.waitForFunction(() => document.getElementById('tikk-dispatch').textContent.includes('Pedido 2 de 3'));
  await view.getByRole('button', { name: 'Cerrar despacho' }).tap();
  await board.waitFor({ state: 'hidden' });
  console.log('Landscape dispatch: actual cargo tap accepted, dedicated close returns controls');

  await holdForward();
  await page.setViewportSize({ width: 320, height: 568 });
  await releaseCheck();
  await touch('touchCancel', []);
  await frame.waitForFunction(() => innerHeight > innerWidth && window.__game.camera.mode === 'firstPerson');
  await holdForward();
  await touch('touchCancel', []);
  await releaseCheck();
  assert.deepEqual(fatal, []);
  console.log('Orientation regression passed with real Chromium touches in both directions; cancel still releases after rotation.');
} finally {
  await browser.close();
}
