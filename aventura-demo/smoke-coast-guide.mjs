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
  await desk.guide.getByText(/J: mostrar ruta · X: salir/).waitFor();
  const stagedHandoff = await desk.frame().evaluate(() => {
    const g = window.__game, coast = g.systems.get('tikk-coast');
    const p = { ...coast.target };
    const bar = document.querySelector('#tikk-coast-run progress');
    const position = Object.getOwnPropertyDescriptor(g.player, 'position');
    const dt = g.time.realDt;
    const set = (x) => Object.defineProperty(g.player, 'position', { configurable: true, value: { ...p, x: p.x + x } });
    const read = () => ({ stop: coast.stop, value: bar.value, hidden: bar.hidden });
    try {
      g.time.realDt = .25;
      set(0); coast.update();
      const hit = read();
      set(7); coast.update();
      const left = read();
      set(0);
      for (let i = 0; i < 4; i++) coast.update();
      return { hit, left, confirmed: read() };
    } finally {
      if (position) Object.defineProperty(g.player, 'position', position);
      else delete g.player.position;
      g.time.realDt = dt;
    }
  });
  assert.deepEqual(stagedHandoff, {
    hit: { stop: 0, value: .25, hidden: false },
    left: { stop: 0, value: 0, hidden: true },
    confirmed: { stop: 1, value: 0, hidden: true },
  });
  const deskCash = await desk.frame().evaluate(() => window.__game.economy.cash);
  await pulse('KeyX');
  await desk.guide.getByText(/Saliste del encargo/).waitFor();
  assert.deepEqual(await desk.frame().evaluate(() => {
    const g = window.__game;
    return { waypoint: g.navigation.waypoint, objective: g.state.blips.some(b => b.id === 'tikk-coast-run'),
      marker: g.worldRoot.getObjectByName('tikk-coast-run').visible, cash: g.economy.cash };
  }), { waypoint: null, objective: false, marker: false, cash: deskCash });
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
  const recoveryPhone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 320, height: 568 } });
  const recovery = await setup(recoveryPhone, true);
  await recovery.guide.getByRole('button', { name: 'Marcar el comedor' }).tap();
  const original = await recovery.frame().evaluate(() => ({ ...window.__game.navigation.waypoint }));
  const restore = recovery.guide.getByRole('button', { name: 'Volver a marcar el comedor' });
  const detour = await recovery.frame().evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    const other = { x: p.x + 45, y: p.y, z: p.z + 38 };
    g.navigation.setWaypoint(other);
    return other;
  });
  assert.equal(await restore.count(), 0, 'a personal route is not replaced');
  assert.deepEqual(await recovery.frame().evaluate(() => window.__game.navigation.waypoint), detour);
  await recovery.ui.getByRole('button', { name: 'Mapa', exact: true }).tap();
  await recovery.ui.getByRole('button', { name: 'Quitar ruta GPS', exact: true }).tap();
  await recovery.ui.getByRole('button', { name: 'Cerrar mapa', exact: true }).tap();
  await restore.tap();
  const restored = await recovery.frame().evaluate(() => {
    const g = window.__game;
    const saved = JSON.parse(localStorage.getItem('leonida.save.main')).systems;
    return { waypoint: saved.navigation.waypoint, elapsed: g.systems.get('tikk-coast').time,
      objective: g.state.blips.some(b => b.id === 'tikk-coast-run') };
  });
  assert.deepEqual(restored, { waypoint: original, elapsed: 0, objective: false });
  await restore.waitFor({ state: 'hidden' });
  const recoveryActions = recovery.ui.getByRole('button', { name: 'Acciones', exact: true });
  await recoveryActions.tap();
  await recovery.ui.getByRole('button', { name: 'Encargo de la Costa', exact: true }).tap();
  await recovery.guide.getByText(/Acciones: retomar GPS/).waitFor();
  const handoff = await recovery.frame().evaluate(() => {
    const g=window.__game, coast=g.systems.get('tikk-coast'), marker=g.worldRoot.getObjectByName('tikk-coast-run');
    const gem=marker.children[1], base=coast.target, player=g.player;
    const oldPosition=Object.getOwnPropertyDescriptor(player,'position');
    const oldMounted=Object.getOwnPropertyDescriptor(player,'isMounted');
    const read=()=>({tint:gem.material.color.getHex(),shape:gem.scale.toArray(),stop:coast.stop,
      exit:document.getElementById('tikk-coast-run').textContent.includes('Estaciona y baja del auto')});
    try {
      Object.defineProperty(player,'isMounted',{configurable:true,value:true});
      Object.defineProperty(player,'position',{configurable:true,value:{...base,x:base.x+8}});
      coast.update();
      const onWay=read();
      Object.defineProperty(player,'position',{configurable:true,value:base});
      coast.update();
      const reached=read();
      Object.defineProperty(player,'position',{configurable:true,value:{...base,x:base.x+8}});
      coast.update();
      return {onWay,reached,left:read()};
    } finally {
      if(oldPosition)Object.defineProperty(player,'position',oldPosition);else delete player.position;
      if(oldMounted)Object.defineProperty(player,'isMounted',oldMounted);else delete player.isMounted;
    }
  });
  const normalCue={tint:0x7effdb,shape:[1,1,1],stop:0,exit:false};
  assert.deepEqual(handoff,{onWay:normalCue,reached:{tint:0xffce86,shape:[1.35,.52,1.35],stop:0,exit:true},left:normalCue});
  const courierMotion = () => recovery.frame().evaluate(async () => {
    for (let i=0; i<5; i++) await new Promise(requestAnimationFrame);
    const g=window.__game, marker=g.worldRoot.getObjectByName('tikk-coast-run'), gem=marker.children[1];
    return { visible:marker.visible, y:gem.position.y, yaw:gem.rotation.y, time:g.systems.get('tikk-coast').time };
  });
  await recovery.page.emulateMedia({ reducedMotion: 'reduce' });
  const frozen = await courierMotion(), held = await courierMotion();
  assert.equal(frozen.visible, true);
  assert.deepEqual([held.y,held.yaw],[frozen.y,frozen.yaw]);
  assert.ok(held.time>frozen.time,'the courier clock is not an animation');
  await recovery.page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.ok((await courierMotion()).yaw>held.yaw);
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await recovery.page.setViewportSize(viewport);
    const manual = await recovery.frame().evaluate(() => {
      const g = window.__game, p = g.player.position;
      const point = { x: p.x + 48, y: p.y, z: p.z + 33 };
      g.navigation.setWaypoint(point);
      return point;
    });
    await recoveryActions.tap();
    const retake = recovery.ui.getByRole('button', { name: 'Retomar GPS del encargo', exact: true });
    await retake.waitFor();
    assert.deepEqual(await recovery.frame().evaluate(() => window.__game.navigation.waypoint), manual);
    await retake.tap();
    await recovery.frame().waitForFunction(() => {
      const g = window.__game;
      const objective = g.state.blips.find(b => b.id === 'tikk-coast-run');
      return objective && g.navigation.waypoint?.x === objective.position.x &&
        g.navigation.waypoint.z === objective.position.z;
    });
    await recovery.guide.getByText(/Acciones: retomar GPS/).waitFor();
  }
  const manualExitPin = await recovery.frame().evaluate(() => {
    const g = window.__game, p = g.player.position;
    const waypoint = { x: p.x + 62, y: p.y, z: p.z + 36 };
    g.navigation.setWaypoint(waypoint);
    g.systems.get('tikk-coast').time = 44;
    return { waypoint, cash: g.economy.cash };
  });
  await recoveryActions.tap();
  await recovery.ui.getByRole('button', { name: 'Salir del encargo', exact: true }).tap();
  await recovery.guide.getByText(/Saliste del encargo/).waitFor();
  assert.deepEqual(await recovery.frame().evaluate(() => {
    const g = window.__game;
    return { waypoint: g.navigation.waypoint, cash: g.economy.cash,
      active: g.state.blips.some(b => b.id === 'tikk-coast-run') };
  }), { ...manualExitPin, active: false });
  await recoveryActions.tap();
  assert.equal(await recovery.ui.getByRole('button', { name: 'Salir del encargo', exact: true }).count(), 0);
  await recovery.ui.getByRole('button', { name: 'Encargo de la Costa', exact: true }).tap();
  await recovery.frame().waitForFunction(() => {
    const g = window.__game, coast = g.systems.get('tikk-coast');
    return coast.stop === 0 && coast.time < 10 && g.state.blips.some(b => b.id === 'tikk-coast-run');
  });
  await recoveryPhone.close();
  // Keep the raw CDP gestures in their own fresh context: mobile Chromium can
  // suppress a synthesized click immediately after an emulated drag.
  await phone.close();
  const swipePhone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 320, height: 568 } });
  const swipe = await setup(swipePhone, true);
  const touchSession = await swipePhone.newCDPSession(swipe.page);
  const swipeThroughGuide = async () => {
    const skip = swipe.guide.getByRole('button', { name: 'Ahora no' });
    await skip.waitFor({ state: 'visible' });
    const frame = swipe.frame();
    await frame.waitForFunction(() => window.__GAME_READY__ && !window.__game.input.isBlocked && !document.querySelector('.tikk-touch-play').hidden);
    const label = await swipe.guide.locator(':scope > :first-child').boundingBox();
    assert.ok(label && label.width > 0 && label.height > 0, 'the guide label is visible');
    const x = Math.round(label.x + label.width / 2), y = Math.round(label.y + label.height / 2);
    const yaw = await frame.evaluate(() => window.__game.camera.yaw);
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x, y }] });
    try {
      await frame.waitForFunction(() => document.querySelector('.tikk-touch-look').classList.contains('is-active'), null, { timeout: 5000 });
      await touchSession.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: x + 52, y }] });
      await frame.waitForFunction(before => {
        const delta = window.__game.camera.yaw - before;
        return Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) > .07;
      }, yaw, { timeout: 5000 });
    } finally {
      await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await frame.waitForFunction(() => !document.querySelector('.tikk-touch-look').classList.contains('is-active'));
    await skip.waitFor({ state: 'visible' });
  };
  await swipeThroughGuide();
  await swipe.page.setViewportSize({ width: 568, height: 320 });
  await swipe.frame().waitForFunction(() => innerWidth > innerHeight);
  await swipeThroughGuide();
  assert.deepEqual(faults, []);
  console.log('PASS mobile: 320×568 and 568×320 camera drags through guide text, minimap/Actions separate, route recovery without starting, dismissal persists');
} finally {
  await browser.close();
}
