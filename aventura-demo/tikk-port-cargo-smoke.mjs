import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

const base = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  for (const [mode, suffix, viewport] of [
    ['full', '-lod1.glb', { width: 820, height: 540 }],
    ['lite', '-lod2.glb', { width: 390, height: 780 }],
  ]) {
    const page = await browser.newPage({ viewport, hasTouch: mode === 'lite', isMobile: mode === 'lite' });
    const requests = [], external = [], cargoErrors = [];
    const origin = new URL(base).origin;
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(origin + '/')) {
        if (/\.glb$|basis_transcoder/.test(url)) requests.push(url);
        return route.continue();
      }
      if (!url.startsWith('blob:') && !url.startsWith('data:')) { external.push(url); return route.abort(); }
      return route.continue();
    });
    page.on('pageerror', (e) => cargoErrors.push(e.message));
    page.on('console', (e) => { if (e.text().includes('[tikk-port-cargo]')) cargoErrors.push(e.text()); });
    await page.addInitScript(() => {
      Object.defineProperty(window, '__game', {
        configurable: true,
        set(g) {
          Object.defineProperty(window, '__game', { value: g, configurable: true });
          g.renderer.render = () => {};
        },
      });
    });
    const map = base + '/aventura-demo/leonida/?cargo=' + mode;
    await page.goto(map, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Jugar como Dan/i }).click({ timeout: 60000 });
    assert.equal(requests.some((url) => url.includes('/port-cargo/')), false, 'only load near port');
    await page.evaluate(() => {
      const game = window.__game;
      const mark = game.world.landmarks.byId('store_gellhorn');
      game.player.teleport(mark.door, mark.doorHeading);
      game.time.setHour(15);
    });
    await page.waitForFunction(() => {
      const group = window.__game.worldRoot.getObjectByName('tikk-port-cargo:store_gellhorn');
      return ['tikk-cargo-stack','tikk-cargo-mast','tikk-cargo-pallet'].every((id) => group?.getObjectByName(id));
    }, null, { timeout: 50000 });
    const state = await page.evaluate(() => {
      const game = window.__game;
      const group = game.worldRoot.getObjectByName('tikk-port-cargo:store_gellhorn');
      const cargo = group.children.map((o) => ({
        name: o.name, collides: o.userData.collision,
        height: game.physics.groundHeightAt(o.position.x, o.position.z),
      }));
      let textured = 0;
      group.traverse((m) => { if (m.isMesh && m.material.map) textured++; });
      return { cargo, textured };
    });
    assert.ok(state.textured > 3);
    assert.ok(state.cargo.every((o) => o.collides && o.height > .5));
    assert.ok(requests.some((url) => url.includes('/container-stack-20-ft-three-high' + suffix)));
    assert.ok(requests.some((url) => /basis_transcoder.*\.wasm/.test(url)));
    assert.ok(requests.some((url) => /basis_transcoder.*\.js/.test(url)));
    assert.ok(requests.filter((url) => url.includes('/port-cargo/')).length === 3, 'deduplicate GLBs per kind');
    assert.ok(!external.some((url) => /tevy\.dev|basis_transcoder/.test(url)), 'kit must decode locally');
    assert.deepEqual(cargoErrors, []);

    await page.evaluate(() => {
      const game = window.__game, mark = game.world.landmarks.byId('store_downtown');
      game.player.teleport(mark.door);
    });
    await page.waitForFunction(() => !window.__game.worldRoot.getObjectByName('tikk-port-cargo:store_gellhorn').visible);
    console.log(mode + ' local cargo: ' + state.cargo.map((o) => o.name + ':' + o.height.toFixed(2)).join(', '));
    await page.close();
  }
} finally {
  await browser.close();
}
