import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const phone = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 320, height: 568 } });
  const page = await phone.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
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
  const cdp = await phone.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const button = name => view.getByRole('button', { name, exact: true });
  await button('Subir').waitFor();
  const skip = button('Ahora no');
  if (await skip.isVisible()) await skip.tap();
  await frame.evaluate(() => {
    const g = window.__game, p = g.player.position;
    g.traffic?.setDensity(0);
    g.vehicles.spawn('sedan', {x:p.x+2.4,y:p.y+.12,z:p.z},g.player.heading);
  });
  await button('Subir').tap();
  await button('Bajar').waitFor();
  await frame.evaluate(() => {
    const g=window.__game,v=g.vehicles.playerVehicle;
    v.teleport({x:-198.25,y:.05,z:-773},0);
    g.camera.setOrbit(v.heading + Math.PI,.15);
    g.camera.snap();
  });
  const recenter = async () => {
    const delta = () => {
      const g = window.__game, h = g.vehicles.playerVehicle.heading + Math.PI;
      return Math.acos(Math.cos(g.camera.yaw - h));
    };
    const zone = await view.locator('.tikk-touch-look').boundingBox();
    const width = page.viewportSize().width;
    const p = { id: 22, x: Math.min(zone.x + zone.width - 76, width - 124), y: zone.y + 75 };
    await touch('touchStart', [p]);
    await touch('touchMove', [{ ...p, x: p.x + 102 }]);
    await frame.waitForFunction(() => {
      const g = window.__game, h = g.vehicles.playerVehicle.heading + Math.PI;
      return Math.acos(Math.cos(g.camera.yaw - h)) > .32;
    });
    await touch('touchEnd', []);
    await frame.waitForFunction(() => !document.querySelector('.tikk-touch-look').classList.contains('is-active'));
    await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await frame.evaluate(delta) > .32, 'stopped car retained the manually rotated view');
    await button('Acciones').tap();
    await button('Centrar cámara').tap({ timeout: 2500 });
    await frame.waitForFunction(() => {
      const g = window.__game, car = g.vehicles.playerVehicle;
      return g.camera.mode === 'vehicle' && Math.acos(Math.cos(g.camera.yaw - car.heading - Math.PI)) < .08;
    });
    assert.equal(await frame.evaluate(() => window.__game.player.isMounted), true);
  };

  await recenter();
  await page.setViewportSize({width:568,height:320});
  await frame.waitForFunction(() => innerWidth > innerHeight);
  await recenter();
  await button('Bajar').tap();
  await button('Subir').waitFor();
  await button('Acciones').tap();
  await button('Cambiar vista').tap();
  await frame.waitForFunction(() => window.__game.camera.mode === 'firstPerson');
  assert.deepEqual(errors, []);
  console.log('PASS: stopped car recenters after a real camera drag in portrait and landscape; after exiting, Cambiar vista still enters first person.');
} finally {
  await browser.close();
}
