import { strict as assert } from 'node:assert';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';
const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 580 } });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const frame = page.frameLocator('#world');
  await frame.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  const inner = () => page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await inner().waitForFunction(() => window.__GAME_READY__ === true);
  const state = () => inner().evaluate(() => window.__game.systems.get('tikk-dispatch').serialize());
  const pulse = (code) => inner().evaluate((code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  }, code);
  await pulse('KeyN');
  const board = frame.locator('#tikk-dispatch');
  assert.equal(await board.isVisible(), false, 'not open outside the port');
  await inner().evaluate(() => {
    const g = window.__game;
    const p = g.worldRoot.getObjectByName('tikk-dispatch').position;
    g.player.teleport({ x: p.x, y: .2, z: p.z });
  });
  await inner().waitForFunction(() => window.__game.state.prompts.some(p => p.key === 'KeyN'));
  await pulse('KeyN');
  await board.waitFor({ state: 'visible' });
  assert.match(await board.textContent(), /Pedido 1 de 3/);
  await pulse('Digit2'); // wrong; water is for the third order.
  await inner().waitForFunction(() => document.getElementById('tikk-dispatch').textContent.includes('no coincide'));
  assert.equal((await state()).sorted, 0);
  await pulse('Digit3');
  await inner().waitForFunction(() => document.getElementById('tikk-dispatch').textContent.includes('Pedido 2 de 3'));
  const saved = await inner().evaluate(() => JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-dispatch']);
  assert.equal(saved.sorted, 1, 'partial progress saves');
  await pulse('Digit1');
  await inner().waitForFunction(() => document.getElementById('tikk-dispatch').textContent.includes('Pedido 3 de 3'));
  await pulse('Digit2');
  console.log(await inner().evaluate(() => { const g=window.__game; return { panel: document.getElementById('tikk-dispatch').textContent, save:g.systems.get('tikk-dispatch').serialize(), modal:g.ui.isModal, dialogue:g.ui.dialogue.active, interior:g.state.interior, blips:g.state.blips.map(b=>b.id).filter(i=>i.startsWith('tikk-')), alive:g.player.isAlive, blocked:g.input.isBlocked, pos:g.player.position.toArray(), dock:g.worldRoot.getObjectByName('tikk-dispatch').position.toArray() }; }));
  await inner().waitForFunction(() => document.getElementById('tikk-dispatch').textContent.includes('Pedidos listos'));
  assert.deepEqual(await state(), { sorted: 3, completed: true });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await frame.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  assert.deepEqual(await state(), { sorted: 3, completed: true });
  console.log('Dispatch smoke passed: proximity, wrong answer, three correct objectives, partial save and completion after reload.');
} finally { await browser.close(); }
