import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  for (const [width, height] of [[320, 568], [568, 320]]) {
    const context = await browser.newContext({
      ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width, height },
    });
    const page = await context.newPage();
    const fatal = [];
    page.on('pageerror', e => fatal.push(e.message));
    await page.goto(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' });
    const ui = page.frameLocator('#world');
    await ui.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
    const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
    const map = ui.locator('.fullmap canvas');
    const state = () => frame.evaluate(() => {
      const game = window.__game;
      const { wx, wz, zoom } = game.ui.fullMap.view;
      const { x, z } = game.state.playerPos;
      const pin = game.navigation.waypoint;
      return { wx, wz, zoom, x, z, pin };
    });
    await ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
    await map.waitFor();
    const initial = await state();
    await ui.getByRole('button', { name: 'Acercar', exact: true }).tap();
    const r = await map.boundingBox();
    assert.ok(r.width > 100 && r.height > 120);
    const centerX = r.x + r.width * .38, centerY = r.y + r.height * .5;
    const cdp = await context.newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [{ x: centerX - 25, y: centerY + 45, id: 1 }]);
    await touch('touchEnd', []);
    assert.ok((await state()).pin, 'real map tap sets a waypoint');
    await touch('touchStart', [{ x: centerX, y: centerY, id: 1 }]);
    await touch('touchMove', [{ x: centerX + 80, y: centerY - 20, id: 1 }]);
    await touch('touchEnd', []);
    const panned = await state();
    assert.notEqual(panned.wx, panned.x, 'real drag moved the map away from Dan');
    assert.ok(panned.zoom > initial.zoom, 'zoom button really changed scale');
    const recenter = ui.getByRole('button', { name: 'Volver a Dan', exact: true });
    const box = await recenter.boundingBox({ timeout: 3000 });
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.y >= 0 &&
      box.x + box.width <= width && box.y + box.height <= height);
    await recenter.tap();
    const centered = await state();
    assert.ok(Math.hypot(centered.wx - centered.x, centered.wz - centered.z) < 1e-4, 'map centers within a fraction of a millimeter of Dan');
    assert.equal(centered.zoom, panned.zoom);
    assert.deepEqual(centered.pin, panned.pin);
    assert.ok((await ui.locator('.fullmap-coords').textContent()).startsWith(
      `${Math.round(centered.x)}, ${Math.round(centered.z)}`), 'coordinate label now shows Dan');
    await ui.getByRole('button', { name: 'Cerrar mapa', exact: true }).tap();
    await map.waitFor({ state: 'hidden' });
    assert.equal(await recenter.isVisible(), false);
    await page.setViewportSize({ width: height, height: width });
    await ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
    await map.waitFor();
    const reopened = await state();
    assert.ok(Math.hypot(reopened.wx - reopened.x, reopened.wz - reopened.z) < 1e-4, 'map centers within a fraction of a millimeter of Dan');
    assert.deepEqual(reopened.pin, centered.pin);
    assert.deepEqual(fatal, []);
    console.log(`${width}×${height}: touch pan, waypoint, zoom, Volver a Dan and close confirmed`);
    await context.close();
  }
  const page = await browser.newPage({ viewport: { width: 1000, height: 660 } });
  await page.goto(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#world');
  await ui.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  await ui.locator('#game').press('m');
  await ui.locator('.fullmap canvas').waitFor();
  assert.equal(await ui.getByRole('button', { name: 'Volver a Dan', exact: true }).isVisible(), false);
  await ui.locator('.fullmap canvas').click({ position: { x: 340, y: 290 } });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  assert.ok(await frame.evaluate(() => window.__game.navigation.waypoint), 'desktop mouse still places pin');
  await page.keyboard.press('m');
  await ui.locator('.fullmap canvas').waitFor({ state: 'hidden' });
  console.log('Desktop: keyboard opens/closes map, mouse pin works, no touch-only control');
} finally {
  await browser.close();
}
