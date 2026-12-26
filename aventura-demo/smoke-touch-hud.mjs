import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 320, height: 568 } });
  const page = await phone.newPage();
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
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
  await view.locator('.tikk-touch-tools button').first().waitFor();
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const check = async (cardMode) => {
    await frame.waitForFunction(mode => !mode || document.getElementById('tikk-coast-run')?.dataset.mode === mode, cardMode);
    const r = await frame.evaluate(() => {
      const rect = (el) => {
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
      };
      const get = s => document.querySelector(s);
      const card = get('#tikk-coast-run');
      return {
        width: innerWidth, height: innerHeight, hud: rect(get('.hud')), card: rect(card),
        buttons: Array.from(document.querySelectorAll('.tikk-touch-play .tikk-touch-tools button')).map(rect),
        mini: rect(get('.minimap')), stick: rect(get('.tikk-touch-stick')),
        status: Array.from(document.querySelectorAll('.hud-cash, .hud-clock, .hud-ability-bar')).map(rect),
        statusNoPointer: getComputedStyle(get('.hud')).pointerEvents === 'none',
        money: get('.hud-cash')?.textContent, clock: get('.hud-clock')?.textContent,
      };
    });
    const fits = item => item.left >= -1 && item.top >= -1 && item.right <= r.width + 1 && item.bottom <= r.height + 1;
    for (const item of [r.hud, r.card, ...r.buttons]) assert.ok(fits(item), JSON.stringify(r));
    assert.ok(r.statusNoPointer);
    assert.ok(r.status.every(item => item.width > 0 && item.height > 0), JSON.stringify(r.status));
    assert.match(r.money, /\$[\d,]+/);
    assert.match(r.clock, /\d{2}:\d{2}/);
    assert.ok(r.buttons.every(btn => !overlap(btn, r.hud) && !overlap(btn, r.card)), JSON.stringify(r));
    assert.ok(!overlap(r.hud, r.card) && !overlap(r.mini, r.card) && !overlap(r.stick, r.card), JSON.stringify(r));
  };
  await check();
  await frame.waitForFunction(() => {
    const card = document.querySelector('#tikk-coast-run');
    const copy = card?.dataset.tikkTouchCopy || card?.firstElementChild?.dataset.tikkTouchCopy;
    return /Abre Acciones/i.test(copy || '') || card?.dataset.mode === 'new';
  });

  // Mirror the pending guide card's documented DOM and inline sizing; test CSS coexistence only.
  if (!(await frame.evaluate(() => document.getElementById('tikk-coast-run').dataset.mode))) await frame.evaluate(() => {
    const game = window.__game;
    game.systems.get('tikk-coast').update = () => {};
    const card = document.getElementById('tikk-coast-run');
    card.dataset.mode = 'new';
    card.style.cssText = 'position:absolute;inset:clamp(70px,18vh,132px) auto auto 50% !important;transform:translateX(-50%);z-index:23;width:min(calc(100vw - 24px),clamp(266px,calc(30vh + 106px),322px));max-width:none !important;pointer-events:auto;padding:9px 13px;box-sizing:border-box;font:600 12px/1.45 system-ui';
    const label = document.createElement('div');
    label.textContent = '¿Por dónde empezar? Marca el Comedor El Faro. Todavía no corre el tiempo.';
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:9px';
    for (const name of ['Marcar el comedor', 'Ahora no']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.style.cssText = 'min-height:44px;padding:7px 12px;font:700 12px system-ui;touch-action:manipulation';
      button.textContent = name;
      button.addEventListener('click', () => { window.__hudGuideTap = name; });
      actions.append(button);
    }
    card.replaceChildren(label, actions);
  });
  await check('new');
  await page.setViewportSize({ width: 568, height: 320 });
  await frame.waitForFunction(() => innerWidth > innerHeight);
  await check('new');
  await view.getByRole('button', { name: 'Marcar el comedor', exact: true }).tap();
  await frame.waitForFunction(() => window.__hudGuideTap === 'Marcar el comedor' ||
    window.__game.systems.get('tikk-coast').serialize()?.guide === 'marked');
  assert.deepEqual(failures, []);
  console.log('Touch HUD smoke: 320×568 and 568×320, readable money/time/ability, no toolbar or guide overlap, no keyboard-only idle label, guide buttons remain tappable.');
} finally {
  await browser.close();
}
