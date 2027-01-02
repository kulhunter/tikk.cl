import { strict as assert } from 'node:assert';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

// Serve the built repository root. TIKK_TEST_URL and TIKK_CHROMIUM are optional overrides.
const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
url.searchParams.set('world', 'offline');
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
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const frame = page.frameLocator('#world');
  const inner = () => page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await frame.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  await inner().waitForFunction(() => window.__GAME_READY__ === true);
  const proof = await inner().evaluate(() => {
    const g = window.__game;
    const dispatch = g.systems.get('tikk-dispatch');
    const board = document.getElementById('tikk-dispatch');
    const pin = () => g.state.blips.find((b) => b.id === 'tikk-dispatch-pin')?.label;
    const mounted = g.player.isMounted;
    const cash = g.state.cash;
    // Use the real DOM and Input edge handlers, but step Dispatch itself while
    // the render loop is stopped to avoid timing/focus and host refresh races.
    g.stop();
    const pulse = (code) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
      dispatch.update();
      g.input.endFrame();
    };
    const voice = () => board.querySelector('[data-dispatch-voice]')?.textContent || '';
    Object.defineProperty(g.world, 'night01', { configurable: true, value: .1 });
    const initialPin = pin();
    pulse('KeyN');
    const unavailable = board.hidden;
    const shelf = g.worldRoot.getObjectByName('tikk-dispatch');
    const point = shelf.position;
    const crates = () => shelf.children.filter(m => m.name.startsWith('tikk-dispatch-crate:')).map(m => ({ y:m.position.y, visible:m.visible }));
    const shelfInitial = crates();
    const activeCrate = () => shelf.children.filter(m => m.name.startsWith('tikk-dispatch-crate:'))
      .findIndex(m => m.material.emissiveIntensity > .2);
    const activeSlot = () => board.querySelector('li[aria-current="step"]')?.textContent ?? null;
    const shop = g.world.landmarks.byId('store_gellhorn');
    const nx = Math.sin(shop.doorHeading), nz = Math.cos(shop.doorHeading);
    const behind = { x: point.x - nx * 1.5, y: point.y, z: point.z - nz * 1.5 };
    Object.defineProperty(g.player, 'position', { configurable: true, value: behind });
    pulse('KeyN');
    const facadeBlocked = board.hidden && !g.state.prompts.some(p => p.key === 'KeyN');
    Object.defineProperty(g.player, 'position', { configurable: true, value: point });
    pulse('KeyN');
    const opened = !board.hidden;
    const currentAtStart = [activeSlot(), activeCrate()];
    const dayVoice = /Elena.*Revisa a quién/.test(voice());
    Object.defineProperty(g.world, 'night01', { configurable: true, value: .9 });
    dispatch.update();
    const nightVoice = /Elena.*Ya oscureció/.test(voice());
    pulse('Digit2');
    const wrongFeedback = board.textContent.includes('no coincide');
    pulse('Digit2');
    const coached = board.textContent.includes('Pista: Piensa en cómo mantener fría la pesca sin electricidad.') &&
      dispatch.serialize().sorted === 0 && g.state.cash === cash;
    const shelfAfterWrong = crates();
    const currentAfterWrong = [activeSlot(), activeCrate()];
    const buttons = [...board.querySelectorAll('button')];
    buttons[3].click();
    const tapClosed = board.hidden;
    pulse('KeyN');
    pulse('Digit1');
    const resetOnClose = board.textContent.includes('no coincide') && !board.textContent.includes('Pista:');
    buttons[2].click();
    const partial = JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-dispatch'];
    const freshTransfer = crates()[0].y === .86 && shelf.getObjectByName('tikk-dispatch-crate:0').position.z === 0;
    const oldDt = g.time.realDt;
    g.time.realDt = .19;
    dispatch.update();
    const moving = shelf.getObjectByName('tikk-dispatch-crate:0').position;
    const clearDuringTransfer = moving.z >= .60 && moving.y >= .26 && moving.y < .86;
    for (let i=0;i<3;i++) dispatch.update();
    const shelfAfterFirst = crates();
    const tuckedAfterTransfer = shelf.getObjectByName('tikk-dispatch-crate:0').position.z === 0;
    const currentAfterFirst = [activeSlot(), activeCrate()];
    pulse('Digit2');
    const resetOnNext = board.textContent.includes('no coincide') && !board.textContent.includes('Pista:');
    pulse('Digit1');
    pulse('Digit2');
    const final = dispatch.serialize();
    for (let i=0;i<3;i++) dispatch.update();
    g.time.realDt = oldDt;
    const shelfAfterFinal = crates();
    const currentAfterFinal = [activeSlot(), activeCrate()];
    const finished = board.textContent.includes('Pedidos listos');
    const completedVoice = /Elena.*Quedó todo listo/.test(voice());
    delete g.world.night01;
    const finalPin = pin();
    const rewarded = g.state.cash === cash + 120;
    pulse('Digit2');
    const rewardOnce = g.state.cash === cash + 120;
    return { mounted, initialPin, unavailable, facadeBlocked, opened, wrongFeedback, coached, resetOnClose, resetOnNext, tapClosed, partial, final,
      dayVoice, nightVoice, completedVoice, finished, finalPin, rewarded, rewardOnce,
      shelfInitial, shelfAfterWrong, shelfAfterFirst, shelfAfterFinal, currentAtStart, currentAfterWrong, currentAfterFirst, currentAfterFinal,
      freshTransfer, clearDuringTransfer, tuckedAfterTransfer };
  });
  const pending={ y:.86, visible:true }, outbound={ y:.26, visible:true };
  assert.deepEqual(proof, {
    mounted: false, initialPin: 'Mesa de despacho · Almacén La Dársena', unavailable: true, facadeBlocked: true, opened: true,
    wrongFeedback: true, coached: true, resetOnClose: true, resetOnNext: true, tapClosed: true, partial: { sorted: 1, completed: false }, final: { sorted: 3, completed: true },
    dayVoice: true, nightVoice: true, completedVoice: true, finished: true, finalPin: 'Mesa de despacho · Completada', rewarded: true, rewardOnce: true,
    shelfInitial: [pending,pending,pending], shelfAfterWrong: [pending,pending,pending],
    shelfAfterFirst: [outbound,pending,pending], shelfAfterFinal: [outbound,outbound,outbound],
    currentAtStart:['1 · En mesa',0], currentAfterWrong:['1 · En mesa',0],
    currentAfterFirst:['2 · En mesa',1], currentAfterFinal:[null,-1],
    freshTransfer:true, clearDuringTransfer:true, tuckedAfterTransfer:true,
  });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await frame.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  const restored = await inner().evaluate(() => window.__game.systems.get('tikk-dispatch').serialize());
  assert.deepEqual(restored, { sorted: 3, completed: true });
  const restoredCrates = await inner().evaluate(() => window.__game.worldRoot.getObjectByName('tikk-dispatch')
    .children.filter(m => m.name.startsWith('tikk-dispatch-crate:')).map(m => ({ y:m.position.y, visible:m.visible })));
  assert.deepEqual(restoredCrates, [outbound,outbound,outbound], 'Continue restores the three loaded crates');
  assert.deepEqual(errors, []);
  await page.close();
  const phone = await browser.newPage({
    ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 320, height: 568 },
  });
  await phone.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
  await phone.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  phone.on('pageerror', e => errors.push(e.message));
  await phone.goto(url.href, { waitUntil: 'domcontentloaded' });
  const mobile = phone.frameLocator('#world');
  await mobile.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const mf = phone.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await mf.waitForFunction(() => window.__GAME_READY__ === true);
  const board = mobile.locator('#tikk-dispatch');
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await phone.setViewportSize(viewport);
    await mf.evaluate(() => {
      const g = window.__game, point = g.worldRoot.getObjectByName('tikk-dispatch').position;
      const { doorHeading } = g.world.landmarks.byId('store_gellhorn');
      Object.defineProperty(g.player, 'position', { configurable: true, value:
        { x: point.x + Math.sin(doorHeading), y: point.y, z: point.z + Math.cos(doorHeading) } });
    });
    await mobile.getByRole('button', { name: 'Abrir despacho', exact: true }).tap();
    await board.waitFor();
    if (viewport.width === 320) {
      const wrong = board.getByRole('button', { name: '2 · Agua' });
      await wrong.tap();
      await board.getByText(/no coincide/).waitFor();
      await wrong.tap();
      await board.getByText(/Pista: Piensa en cómo mantener fría la pesca/).waitFor();
      await board.getByRole('button', { name: '3 · Hielo' }).tap();
    }
    else {
      await phone.emulateMedia({reducedMotion:'reduce'});
      await mf.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
      await board.getByRole('button', { name: '1 · Herramientas' }).tap();
      assert.deepEqual(await mf.evaluate(()=>{
        const g=window.__game, crate=g.worldRoot.getObjectByName('tikk-dispatch-crate:1');
        return [crate.position.y,crate.position.z,g.systems.get('tikk-dispatch').transferLeft[1]];
      }),[.26,0,0],'Reduced Motion settles the crate without a slide');
    }
    await board.getByText(viewport.width === 320 ? /Pedido 2 de 3/ : /Pedido 3 de 3/).waitFor();
    await mf.waitForFunction(index=>{
      const p=window.__game.worldRoot.getObjectByName('tikk-dispatch-crate:'+index).position;
      return p.y===.26 && p.z===0;
    },viewport.width === 320 ? 0 : 1);
    const remaining = await mf.evaluate(() => window.__game.worldRoot.getObjectByName('tikk-dispatch')
      .children.filter(m => m.name.startsWith('tikk-dispatch-crate:') && m.visible && m.position.y > .62).length);
    assert.equal(remaining, viewport.width === 320 ? 2 : 1);
    const activeSlot = board.locator('li[aria-current="step"]');
    assert.equal(await activeSlot.textContent(), viewport.width === 320 ? '2 · En mesa' : '3 · En mesa');
    const bounds = await activeSlot.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 &&
      bounds.x + bounds.width <= viewport.width && bounds.y + bounds.height <= viewport.height,
      'active inbound slot stays in view in both phone orientations');
    await mobile.getByRole('button', { name: 'Cerrar despacho', exact: true }).tap();
    await board.waitFor({ state: 'hidden' });
  }
  assert.deepEqual(errors, []);
  console.log('Dispatch smoke passed: actual home/title, map pin, location gate, keyboard and touch buttons, wrong choice, three orders, one reward, partial save and Continue reload.');
} finally { await browser.close(); }
