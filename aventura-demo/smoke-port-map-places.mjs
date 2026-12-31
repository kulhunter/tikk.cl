import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({ executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage', '--disable-audio-output'] });
async function launch(options, { touch = false, classic = false } = {}) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = new URL(home);
  if (classic) url.searchParams.set('port', 'classic');
  await page.addInitScript(() => Object.defineProperty(window, '__game', {
    configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    },
  }));
  await page.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#world');
  const play = ui.getByRole('button', { name: 'Jugar como Dan' });
  if (touch) await play.tap({ timeout: 60000 }); else await play.click({ timeout: 60000 });
  return { page, ui, frame: page.frames().find(f => f.url().includes('/aventura-demo/leonida/')), errors };
}
try {
  const phone = { ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 320, height: 568 } };
  const { page, ui, frame, errors } = await launch(phone, { touch: true });
  const list = ui.locator('.tikk-port-map-places');
  const summary = list.getByRole('button', { name: 'Lugares del puerto', exact: true });
  const waypoint = () => frame.evaluate(() => window.__game.navigation.waypoint);
  async function checkOrientation(viewport, name, id) {
    await page.setViewportSize(viewport);
    await ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
    await summary.waitFor();
    assert.match(await list.locator('.tikk-port-map-progress').innerText(), /^0\/3 visitados$/);
    const box = await summary.boundingBox();
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.y >= 0 && box.y + box.height <= viewport.height);
    const before = await waypoint();
    await summary.tap();
    assert.deepEqual(await waypoint(), before, 'browsing places must not move a waypoint');
    assert.match(await list.locator('.tikk-port-map-visit').first().innerText(), /Por descubrir/);
    const metres = await frame.evaluate(key => {
      const g = window.__game, p = g.player.position, { door } = g.world.landmarks.byId(key);
      return Math.round(Math.hypot(p.x - door.x, p.z - door.z));
    }, id);
    assert.equal((await list.locator('#tikk-port-distance-' + id).textContent()).trim(), '· ' + metres + ' m');
    const choice = list.getByRole('button', { name, exact: true });
    await choice.tap();
    const expected = await frame.evaluate(key =>
      window.__game.state.blips.find(b => b.id === 'tikk-port:' + key)?.position, id);
    assert.ok(expected);
    assert.deepEqual(await waypoint(), expected, 'selection uses the true landmark entrance pin');
    assert.match(await list.getByRole('status').innerText(), new RegExp('GPS: ' + name));
    assert.equal(await choice.isVisible(), false);
    await ui.getByRole('button', { name: 'Cerrar mapa', exact: true }).tap();
    await list.waitFor({ state: 'hidden' });
    assert.deepEqual(await waypoint(), expected, 'pin remains after leaving the map');
    await ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
    await list.getByRole('status').getByText('GPS: ' + name, { exact: true }).waitFor();
    await ui.getByRole('button', { name: 'Cerrar mapa', exact: true }).tap();
    await list.waitFor({ state: 'hidden' });
    console.log('PASS ' + viewport.width + '×' + viewport.height + ' exact destination: ' + name);
  }
  await checkOrientation({ width: 320, height: 568 }, 'Comedor El Faro', 'waffle_hut');
  await checkOrientation({ width: 568, height: 320 }, 'Estación Marea', 'gas_station');
  const clearRoute = ui.getByRole('button', { name: 'Quitar ruta GPS', exact: true });
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(viewport);
    await ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
    const close = ui.getByRole('button', { name: 'Cerrar mapa', exact: true });
    await clearRoute.waitFor();
    const box = await clearRoute.boundingBox();
    const closeBox = await close.boundingBox();
    assert.ok(box && closeBox && box.height >= 44 && box.x >= 0 && box.x + box.width <= viewport.width);
    assert.ok(box.y >= closeBox.y + closeBox.height && box.y + box.height <= viewport.height);
    await clearRoute.tap();
    await clearRoute.waitFor({ state: 'hidden' });
    assert.equal(await waypoint(), null);
    await frame.waitForFunction(() => document.querySelector('.tikk-port-map-feedback')?.textContent === '');
    assert.equal(await frame.evaluate(() => window.__game.state.route.length), 0);
    assert.equal(await close.isVisible(), true);
    const canvas = ui.locator('.fullmap canvas');
    await canvas.tap({ position: { x: 80, y: 125 } });
    await clearRoute.waitFor();
    assert.ok(await waypoint(), 'a new manual destination remains available after clearing');
    await close.tap();
    await clearRoute.waitFor({ state: 'hidden' });
    assert.ok(await waypoint());
    console.log('PASS ' + viewport.width + '×' + viewport.height + ' clear GPS without closing map');
  }
  assert.deepEqual(errors, []);
  await page.close();
  const desktop = await launch({ viewport: { width: 1100, height: 700 } });
  await desktop.ui.locator('#game').press('m');
  const desktopList = desktop.ui.locator('.tikk-port-map-places');
  await desktopList.getByRole('button', { name: 'Lugares del puerto', exact: true }).press('Enter');
  await desktopList.getByRole('button', { name: 'Almacén La Dársena' }).press('Enter');
  assert.equal(await desktop.frame.evaluate(() => document.activeElement.className), 'tikk-port-map-toggle');
  assert.deepEqual(await desktop.frame.evaluate(() => window.__game.navigation.waypoint),
    await desktop.frame.evaluate(() => window.__game.state.blips.find(b => b.id === 'tikk-port:store_gellhorn').position));
  assert.deepEqual(desktop.errors, []);
  await desktop.page.close();
  const classic = await launch(phone, { touch: true, classic: true });
  await classic.ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
  await classic.ui.locator('.fullmap canvas').waitFor();
  assert.equal(await classic.ui.locator('.tikk-port-map-places').count(), 0);
  assert.deepEqual(classic.errors, []);
  console.log('PASS desktop keyboard + focus return and classic map has no port list');
} finally {
  await browser.close();
}
