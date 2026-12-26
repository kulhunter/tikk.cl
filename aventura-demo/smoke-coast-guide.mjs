import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
url.searchParams.set('world', 'offline');
url.searchParams.set('quality', 'medium');
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
const faults = [];
async function setup(context, touch) {
  const page = await context.newPage();
  page.on('pageerror', e => faults.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  const ui = page.frameLocator('#world');
  const frame = () => page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const play = ui.getByRole('button', { name: 'Jugar como Dan' });
  if (touch) await play.tap({ timeout: 60000 }); else await play.click({ timeout: 60000 });
  await frame().waitForFunction(() => window.__GAME_READY__ === true);
  const guide = ui.locator('#tikk-coast-run');
  await guide.getByRole('button', { name: 'Marcar el comedor' }).waitFor();
  return { page, ui, frame, guide };
}

try {
  const ctx = await browser.newContext({ viewport: { width: 850, height: 585 } });
  const desk = await setup(ctx, false);
  const pulse = code => desk.frame().evaluate(code => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  }, code);
  assert.ok(await desk.frame().evaluate(() => document.pointerLockElement === null), 'welcome buttons are clickable on desktop');
  await pulse('KeyV');
  await desk.frame().waitForFunction(() => window.__game.camera.mode === 'firstPerson');
  await desk.frame().evaluate(() => {
    const g = window.__game, p = g.worldRoot.getObjectByName('tikk-dispatch').position;
    g.player.teleport({ x: p.x - 1.35, y: .2, z: p.z });
  });
  await desk.frame().waitForFunction(() => window.__game.state.prompts.some(p => p.key === 'KeyN'));
  await pulse('KeyN');
  const dispatch = desk.ui.locator('#tikk-dispatch');
  await dispatch.getByRole('button', { name: /Hielo/ }).click({ timeout: 10000 });
  await desk.frame().waitForFunction(() => window.__game.systems.get('tikk-dispatch')?.serialize().sorted === 1);
  await pulse('KeyN');
  await desk.guide.getByRole('button', { name: 'Marcar el comedor' }).click();
  const marked = await desk.frame().evaluate(() => {
    const g = window.__game;
    const saved = JSON.parse(localStorage.getItem('leonida.save.main')).systems;
    const coast = g.systems.get('tikk-coast');
    return { guide: saved['tikk-coast'].guide, waypoint: saved.navigation.waypoint, elapsed: coast.time,
      objective: g.state.blips.some(b => b.id === 'tikk-coast-run') };
  });
  assert.equal(marked.guide, 'marked');
  assert.ok(marked.waypoint && Number.isFinite(marked.waypoint.x));
  assert.equal(marked.elapsed, 0);
  assert.equal(marked.objective, false);
  await desk.page.reload({ waitUntil: 'domcontentloaded' });
  await desk.ui.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  await desk.frame().waitForFunction(() => window.__game.systems.get('tikk-coast')?.serialize().guide === 'marked');
  assert.deepEqual(await desk.frame().evaluate(() => window.__game.navigation.waypoint), marked.waypoint);
  assert.equal(await desk.guide.getByRole('button', { name: 'Marcar el comedor' }).isVisible(), false);
  await pulse('KeyJ');
  await desk.frame().waitForFunction(() => window.__game.state.blips.some(b => b.id === 'tikk-coast-run'));
  await ctx.close();
  console.log('PASS desktop: real title and clicks, V→N and dispatch, GPS without timer, Continue restores progress, J still starts mission');

  const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 320, height: 568 } });
  const mob = await setup(phone, true);
  const checkLayout = async () => {
    await mob.guide.waitFor({ state: 'visible' });
    const r = await mob.frame().evaluate(() => {
      const shape = (selector) => {
        const e = document.querySelector(selector);
        const { left, top, right, bottom } = e.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      return { guide: shape('#tikk-coast-run'), mini: shape('.minimap'),
        actions: shape('[aria-controls="tikk-touch-actions"]'), width: innerWidth, height: innerHeight };
    });
    const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    assert.ok(r.guide.left >= 0 && r.guide.right <= r.width && r.guide.top >= 0 && r.guide.bottom <= r.height);
    assert.ok(!overlaps(r.guide, r.mini), JSON.stringify(r));
    assert.ok(!overlaps(r.guide, r.actions));
  };
  await checkLayout();
  const actions = mob.ui.getByRole('button', { name: 'Acciones', exact: true });
  await actions.tap();
  await mob.guide.waitFor({ state: 'hidden' });
  await actions.tap();
  await mob.page.setViewportSize({ width: 568, height: 320 });
  await mob.frame().waitForFunction(() => innerWidth > innerHeight);
  await checkLayout();
  await mob.guide.getByRole('button', { name: 'Ahora no' }).tap();
  await mob.frame().waitForFunction(() => window.__game.systems.get('tikk-coast')?.serialize().guide === 'seen');
  await mob.page.reload({ waitUntil: 'domcontentloaded' });
  await mob.ui.getByRole('button', { name: 'Continuar' }).tap({ timeout: 60000 });
  await mob.frame().waitForFunction(() => window.__game.systems.get('tikk-coast')?.serialize().guide === 'seen');
  assert.equal(await mob.guide.getByRole('button', { name: 'Marcar el comedor' }).isVisible(), false);
  assert.deepEqual(faults, []);
  console.log('PASS mobile: 320×568 and 568×320 minimap/Actions unoccluded, dismissal persists');
} finally {
  await browser.close();
}
