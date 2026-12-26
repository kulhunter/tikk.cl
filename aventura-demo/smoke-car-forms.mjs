import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';
const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
url.searchParams.set('quality', 'medium');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const mobile = await browser.newContext({ ...devices['iPhone SE'], defaultBrowserType: 'chromium',
    viewport: { width: 568, height: 320 } });
  const page = await mobile.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().url().startsWith(url.origin + '/') ? route.continue() : route.abort());
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.captureRender = g.renderer.render.bind(g.renderer);
      g.renderer.render = () => {};
    } });
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#world');
  await ui.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(() => window.__GAME_READY__ && window.__game.vehicles?.all.some(v => v.isAlive && !v.driver), null, { timeout: 20000 });
  const proof = await frame.evaluate(() => {
    const g = window.__game;
    const v = g.vehicles.all.filter(v => v.isAlive && !v.driver).reduce((best, curr) =>
      !best || curr.position.distanceToSquared(g.player.position) < best.position.distanceToSquared(g.player.position) ? curr : best, null);
    const distance = v.position.distanceTo(g.player.position);
    const oldPerSedan = 11 * 1452 + 4 * 56; // legacy RoundedBoxGeometry and CylinderGeometry primitive counts
    const all = [];
    g.worldRoot.traverse(obj => { if (obj.isInstancedMesh && obj.name.startsWith('vehicles:')) all.push(obj); });
    const partGeometry = (name) => all.find(m => m.name === 'vehicles:' + name).geometry;
    const count = kind => {
      const geo = partGeometry(kind);
      return (geo.index?.count ?? geo.attributes.position.count) / 3;
    };
    const newPerSedan = ['body','roof','glass','hood','trunk','bumper','bumper','wheel','wheel','wheel','wheel',
      'headlight','headlight','taillight','taillight'].reduce((sum, id) => sum + count(id), 0);
    const batch = all.find(m => m.name === 'vehicles:wheel');
    const lightness = batch.instanceColor?.getX(0);
    const rim = partGeometry('wheel').attributes.color;
    const glass = partGeometry('glass');
    const body = partGeometry('body');
    g.stop();
    // Photograph the nearest actual parked car beside spawn, not a separate demo asset.
    const heading = v.heading;
    let dx = Math.cos(heading) * 3.5 + Math.sin(heading) * 5;
    let dz = -Math.sin(heading) * 3.5 + Math.cos(heading) * 5;
    const cam = g.viewCamera;
    cam.position.set(v.position.x + dx, v.position.y + 2.4, v.position.z + dz);
    cam.lookAt(v.position.x, v.position.y + .70, v.position.z);
    cam.fov = 46;
    cam.updateProjectionMatrix();
    g.time.setHour(16.5);
    g.world.update(0);
    g.systems.get('vehicles').update(0, 1);
    document.getElementById('ui').style.visibility = 'hidden';
    document.getElementById('tikk-autonomous-world')?.remove();
    g.renderer.shadowMap.enabled = false;
    // Keep enough frames for screenshot compositing without benchmark noise.
    let remaining = 4;
    const render = () => {
      g.renderer.captureRender(g.scene, cam);
      if (--remaining) requestAnimationFrame(render);
    };
    render();
    const gl = g.renderer.getContext();
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.floor(gl.drawingBufferWidth * .5), Math.floor(gl.drawingBufferHeight * .45),
      1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const rgb = [...pixel].slice(0,3);
    return { distance, name: v.archetypeId, batches: all.length, submitted: all.find(m=>m.name==='vehicles:body').count,
      body: body.name, glass: glass.name, rim: Math.max(...rim.array) - Math.min(...rim.array),
      lightness, newPerSedan, oldPerSedan, glError: gl.getError(), rgb };
  });
  assert.ok(proof.distance < 350, 'a real parked car is near the starting area');
  assert.equal(proof.batches, 11, 'no draw-call families added');
  assert.ok(proof.submitted > 0);
  assert.equal(proof.body, 'tikk:sculpted-shell');
  assert.equal(proof.glass, 'tikk:raked-glass');
  assert.ok(proof.lightness > .9, 'instance color does not black out varied wheel colors');
  assert.ok(proof.rim > .2, 'rim material has a separate baked vertex palette');
  assert.ok(proof.newPerSedan < proof.oldPerSedan * .25, 'triangle budget is at least 75% lower');
  assert.equal(proof.glError, 0);
  assert.ok(proof.rgb.some(p=>p > 0), 'port crop has non-black output');
  assert.deepEqual(errors, []);
  if (process.env.TIKK_CAR_SCREENSHOT) await page.screenshot({ path: process.env.TIKK_CAR_SCREENSHOT, timeout: 20000 });
  console.log('PASS home → nearest real vehicle, mobile WebGL crop, original shell/rim, same instancing, lower triangle budget', proof);
} finally { await browser.close(); }
