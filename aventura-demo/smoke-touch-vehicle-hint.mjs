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
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      // Keep real physics and UI; avoid software WebGL slowing the timed hint in CI.
      Object.defineProperty(window, '__game', { configurable: true, set(game) {
        Object.defineProperty(window, '__game', { value: game, configurable: true });
        game.renderer.render = () => {};
      } });
    });
    await page.goto(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' });
    const ui = page.frameLocator('#world');
    const button = name => ui.getByRole('button', { name, exact: true });
    await button('Jugar como Dan').tap({ timeout: 60000 });
    const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
    await button('Subir').waitFor();
    await frame.evaluate(() => window.__game.traffic?.setDensity(0));

    await button('Subir').tap();
    const hint = ui.getByRole('status').filter({ hasText: 'Acércate a un auto para subir.' });
    await hint.waitFor({ timeout: 2500 });
    assert.equal(await frame.evaluate(() => window.__game.player.isMounted), false);
    const box = await hint.boundingBox();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
    assert.equal(await hint.evaluate(el => getComputedStyle(el).pointerEvents), 'none');

    await button('Mapa').tap();
    await ui.locator('.fullmap canvas').waitFor();
    await hint.waitFor({ state: 'hidden' });
    await button('Cerrar mapa').tap();
    await button('Subir').tap();
    await hint.waitFor({ timeout: 2500 });
    await hint.waitFor({ state: 'hidden', timeout: 5000 });
    await button('Subir').tap();
    await hint.waitFor({ timeout: 2500 });
    await frame.evaluate(() => {
      const g = window.__game, p = g.player.position;
      g.vehicles.spawn('sedan', { x: p.x + 2.4, y: p.y + .12, z: p.z }, g.player.heading);
    });
    await button('Subir').tap();
    await button('Bajar').waitFor();
    assert.equal(await frame.evaluate(() => window.__game.player.isMounted), true);
    await hint.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    console.log(`${width}×${height}: failed tap explains how to enter; open map and expiry clear it; valid tap mounts Dan`);
    await context.close();
  }
} finally {
  await browser.close();
}
