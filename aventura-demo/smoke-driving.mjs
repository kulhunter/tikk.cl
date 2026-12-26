import { strict as assert } from 'node:assert';

// Usage: serve the compiled repo via python3 -m http.server, then:
// TIKK_TEST_URL=http://127.0.0.1:8000 node smoke-driving.mjs
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';
const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
const OBJECTIVE = 'tikk-driving-run';
try {
  const page = await browser.newPage({ viewport: { width: 880, height: 600 } });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  page.on("console", m => { if(m.type()==="error") console.log(m.text()); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const fv = page.frameLocator('#world');
  await fv.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  const game = page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await game.waitForFunction(() => window.__GAME_READY__ === true);
  console.log("engine ready");
  const pulse = async (code) => game.evaluate((code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  }, code);
  const aim = () => game.evaluate(id => window.__game.state.blips.find(b => b.id === id)?.label, OBJECTIVE);
  const target = (label) => game.waitForFunction(({ id, label }) => {
    return window.__game.state.blips.find(b => b.id === id)?.label?.includes(label);
  }, { id: OBJECTIVE, label }, { timeout: 10000 });
  const noTarget = () => game.waitForFunction(id => !window.__game.state.blips.some(b => b.id === id), OBJECTIVE);
  console.log("pulsing B");
  await pulse('KeyB');
  assert.equal(await aim(), undefined, 'No start on foot');
  await game.evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    const v = g.vehicles.spawn('sedan', { x: p.x + 1.8, y: p.y, z: p.z }, 0);
    if (v.enter(g.player.entity, 0) !== 0) throw new Error('Could not enter test sedan');
    g.player.mount(v, 0);
  });
  await game.waitForFunction(() => window.__game.state.vehicle !== null);
  console.log("vehicle mounted");
  console.log("pulsing B");
  await pulse('KeyB'); await target('Estación');
  await game.evaluate(() => {
    const g = window.__game;
    g.vehicles.exitCurrent();
  });
  await noTarget();
  await game.evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    const v = g.vehicles.spawn('sedan', { x: p.x - 2.2, y: p.y, z: p.z }, 0);
    if (v.enter(g.player.entity, 0) !== 0) throw new Error('Could not enter replacement sedan');
    g.player.mount(v, 0);
  });
  await game.waitForFunction(() => window.__game.state.vehicle !== null);
  console.log("vehicle mounted");
  console.log("pulsing B");
  await pulse('KeyB'); await target('Estación');
  const completeStop = async () => game.evaluate((id) => {
    const g = window.__game;
    const p = g.state.blips.find((b) => b.id === id).position;
    const v = g.vehicles.playerVehicle;
    v.body.setTranslation({ x: p.x, y: (g.physics.groundHeightAt(p.x, p.z) ?? p.y) + .6, z: p.z }, true);
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }, OBJECTIVE);
  await completeStop(); await target('Comedor');
  await completeStop(); await target('Almacén');
  await completeStop(); await noTarget();
  const score = await game.evaluate(() => JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-driving']);
  assert.equal(typeof score, 'number');
  assert.ok(score > 0 && score < 160);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await fv.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  const reloaded = page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await reloaded.waitForFunction(() => window.__GAME_READY__ === true);
  assert.equal(await reloaded.evaluate(() => window.__game.systems.get('tikk-driving').serialize()), score);
  console.log('Driving smoke passed: foot gate, GPS, mount, vehicle exit cancel, three precision stops, persisted record.');
} finally { await browser.close(); }
