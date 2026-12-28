import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ ...devices['iPhone SE'], defaultBrowserType: 'chromium' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.render = () => {};
    } });
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  const button = name => view.getByRole('button', { name, exact: true });
  await button('Jugar como Dan').tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await button('Subir').waitFor();
  await frame.evaluate(() => {
    const game = window.__game, p = game.player.position;
    game.traffic.setDensity(0);
    game.vehicles.spawn('sedan', { x: p.x + 2.4, y: p.y + .12, z: p.z }, game.player.heading);
    game.audio.setBusVolume('master', .72);
    game.audio.setBusVolume('engine', .61);
    game.audio.setBusVolume('ambient', .37);
    game.audio.setBusVolume('ui', .43);
  });
  await button('Subir').tap();
  const sound = () => frame.evaluate(() => {
    const { audio, ui } = window.__game;
    const gain = bus => audio.graph.buses[bus].gain.value;
    const loops = [...audio.loopVoices.values()].filter(v => v.handle.sound === 'vehicle.engine.loop');
    return { master: gain('master'), engine: gain('engine'), ambient: gain('ambient'), ui: gain('ui'),
      context: audio.graph.ctx.state, handles: loops.map(v => v.handle.id), paused: ui.isPaused,
      preference: audio.getBusVolume('engine') };
  });
  await frame.waitForFunction(() => {
    const { audio } = window.__game;
    return audio.graph?.ctx.state === 'running' && [...audio.loopVoices.values()].some(v => v.handle.sound === 'vehicle.engine.loop');
  });
  await page.waitForTimeout(350);
  const before = await sound();
  assert.ok(before.engine > .59 && before.ambient > .35 && before.ui > .41);
  assert.equal(before.handles.length, 1);
  await button('Pausa').tap();
  await frame.waitForFunction(() => window.__game.ui.isPaused);
  await page.waitForTimeout(350);
  const paused = await sound();
  assert.ok(paused.engine < .005 && paused.ambient < .005, 'pause must mute gameplay loops: ' + JSON.stringify(paused));
  assert.ok(paused.ui > .41 && paused.context === 'running');
  assert.deepEqual(paused.handles, before.handles);
  await frame.evaluate(() => window.__game.audio.setBusVolume('engine', .28));
  await page.waitForTimeout(250);
  const adjusted = await sound();
  assert.equal(adjusted.preference, .28);
  assert.ok(adjusted.engine < .005 && adjusted.ui > .41, 'volume edits cannot unmute the paused engine');
  // Exercise both lifecycle signals against actual Web Audio without relying on headless tab focus.
  const visibility = hidden => frame.evaluate(hidden => {
    if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await visibility(true);
  await frame.waitForFunction(() => window.__game.audio.graph.master.gain.value < .005);
  await frame.evaluate(() => window.__game.audio.setBusVolume('master', .49));
  await frame.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await visibility(false);
  assert.ok((await sound()).master < .005, 'still silent until the page returns');
  await frame.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
  await frame.waitForFunction(() => Math.abs(window.__game.audio.graph.master.gain.value - .49) < .01);
  const foreground = await sound();
  assert.ok(foreground.engine < .005 && foreground.ambient < .005 && foreground.ui > .41 && foreground.paused);
  await button('Resume').tap();
  await frame.waitForFunction(() => !window.__game.ui.isPaused);
  await page.waitForTimeout(350);
  const resumed = await sound();
  assert.ok(Math.abs(resumed.engine - .28) < .015 && Math.abs(resumed.ambient - .37) < .015);
  assert.deepEqual(resumed.handles, before.handles);
  assert.deepEqual(errors, []);
  console.log('Real Web Audio: driving loop, pause gain zero, UI untouched while paused, hidden master muted, edited volumes restored without restarting loop.', { before, paused, adjusted, resumed });
} finally {
  await browser.close();
}
