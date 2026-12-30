import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL ?? 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({ executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage', '--disable-audio-output'] });
try {
  const page = await browser.newPage({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 320, height: 568 } });
  const errors = [];
  let releaseSnapshot;
  const snapshotGate = new Promise(resolve => { releaseSnapshot = resolve; });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== home.origin) return route.abort();
    if (!url.pathname.endsWith('/tikk-assets/world-snapshot.json')) return route.continue();
    await snapshotGate;
    const state = await (await route.fetch()).json();
    const merchant = state.npcs.find(n => n.id === 'resident-3');
    assert.ok(merchant);
    merchant.goal = 'work';
    delete merchant.llmDecision;
    await route.fulfill({ json: state });
  });
  await page.addInitScript(() => Object.defineProperty(window, '__game', {
    configurable: true,
    set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.render = () => {};
    },
  }));
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#world');
  await ui.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  assert.ok(frame);
  await frame.waitForFunction(() => window.__GAME_READY__);
  const list = ui.locator('.tikk-port-map-places');
  const summary = list.getByRole('button', { name: 'Lugares del puerto', exact: true });
  const merchant = list.getByRole('button', { name: 'Almacén La Dársena', exact: true });
  const staff = merchant.locator('.tikk-port-map-staff');
  const visit = merchant.locator('.tikk-port-map-visit');
  const waypoint = () => frame.evaluate(() => window.__game.navigation.waypoint);
  const pin = await waypoint();
  const open = async () => {
    await ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
    await summary.tap();
  };
  const close = () => ui.getByRole('button', { name: 'Cerrar mapa', exact: true }).tap();

  await open();
  assert.equal(await staff.innerText(), 'Turno sin confirmar');
  assert.equal(await visit.innerText(), 'Por descubrir');
  assert.deepEqual(await waypoint(), pin);
  await close();
  releaseSnapshot();
  await frame.waitForFunction(() => window.__TIKK_WORLD_STATE__);
  await frame.evaluate(() => {
    const game = window.__game, site = game.world.landmarks.byId('store_gellhorn');
    game.player.teleport(site.door, site.doorHeading);
  });
  await frame.waitForFunction(() => window.__game.worldRoot.getObjectByName('placa-la-darsena')?.userData.staffed === true);
  await open();
  assert.equal(await staff.innerText(), 'Hay alguien de turno');
  assert.equal(await visit.innerText(), '✓ Visitado');
  assert.match(await merchant.getAttribute('aria-describedby'), /tikk-port-visit-store_gellhorn tikk-port-staff-store_gellhorn/);
  assert.deepEqual(await waypoint(), pin);

  // Put the real actor farther down the sidewalk. Their brain must enter the
  // work commute; the map must not call the shop staffed until they get there.
  await close();
  await frame.evaluate(() => {
    const game = window.__game, site = game.world.landmarks.byId('store_gellhorn');
    const actor = game.peds.all.find(p => p.brain?.residentId === 'resident-3');
    if (!actor) throw Error('Live La Dársena resident not found');
    actor.teleport({ x: site.door.x + 12 * Math.cos(site.doorHeading), y: site.door.y,
      z: site.door.z - 12 * Math.sin(site.doorHeading) });
  });
  await frame.waitForFunction(() => window.__game.peds.all.some(p =>
    p.brain?.residentId === 'resident-3' && p.brain.shiftPhase === 'walking-to-work'));
  await open();
  assert.equal(await staff.innerText(), 'En camino al local');
  assert.equal(await staff.evaluate(el => el.classList.contains('is-staffed')), false);
  assert.deepEqual(await waypoint(), pin);

  // Game time can pause with the full map. Refresh the status when reopened.
  await close();
  await frame.evaluate(() => { window.__TIKK_WORLD_STATE__.npcs.find(n => n.id === 'resident-3').goal = 'rest'; });
  await frame.waitForFunction(() => window.__game.worldRoot.getObjectByName('placa-la-darsena')?.userData.staffed === false);
  // Avoid normal GPS auto-arrival at the entrance while checking route retention.
  await frame.evaluate(() => {
    const game = window.__game, p = game.player.position;
    game.player.teleport({ x: p.x + 28, y: p.y, z: p.z + 22 });
  });
  await page.setViewportSize({ width: 568, height: 320 });
  await open();
  assert.equal(await staff.innerText(), 'Sin encargado en el local');
  assert.equal(await visit.innerText(), '✓ Visitado');
  assert.deepEqual(await waypoint(), pin);
  // The venue can sit below the fold of the scrollable option list in landscape.
  await merchant.scrollIntoViewIfNeeded();
  const option = await merchant.boundingBox();
  const toggle = await summary.boundingBox();
  assert.ok(option && toggle && option.height >= 44 && option.y >= 0 && option.x >= 0 &&
    option.x + option.width <= 568 && option.y + option.height <= 320);
  await merchant.tap();
  const expected = await frame.evaluate(() => window.__game.state.blips.find(b => b.id === 'tikk-port:store_gellhorn').position);
  assert.deepEqual(await waypoint(), expected);
  await close();
  assert.deepEqual(await waypoint(), expected);
  assert.deepEqual(errors, []);
  console.log('Port map from the real homepage: unknown, on duty, on the way, and away; GPS unchanged until tapped. Portrait and landscape.');
} finally {
  await browser.close();
}
