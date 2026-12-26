import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

// Build the nested LEONIDA output, serve the repository root using Python's
// http.server, then run this script. TIKK_TEST_URL/TIKK_CHROMIUM are optional.
const startUrl = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
startUrl.searchParams.set('world', 'offline');
startUrl.searchParams.set('quality', 'medium');
const browser = await chromium.launch({
  headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 585 } });
  const faults = [], externalRequests = [];
  page.on('pageerror', error => faults.push(error.message));
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === startUrl.origin) return route.continue();
    externalRequests.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      const render = g.renderer.render.bind(g.renderer);
      g.renderer.setPixelRatio(.45);
      g.renderer.setSize(innerWidth, innerHeight, false);
      let frames = 0;
      // Up to three real frames, then keep game logic running without saturating SwiftShader.
      g.renderer.render = (scene, camera) => {
        if (scene !== g.scene) return render(scene, camera);
        if (window.__MINUTE_RENDERED__ || !window.__GAME_READY__ || g.camera.mode !== 'thirdPerson' ||
            window.__TIKK_REALISTIC_CHARACTERS_READY__ !== true || window.__TIKK_PBR_READY__ !== true) return;
        render(scene, camera);
        const gl = g.renderer.getContext();
        const pixels = [];
        for (let y=1; y<=3; y++) for (let x=1; x<=3; x++) {
          const pixel = new Uint8Array(4);
          gl.readPixels(Math.floor(gl.drawingBufferWidth * x / 4), Math.floor(gl.drawingBufferHeight * y / 4),
            1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          pixels.push([...pixel]);
        }
        const signal = pixels.some(pixel => pixel.slice(0, 3).some(component => component > 0));
        if (!signal && ++frames < 3) return;
        const avatar = g.actorsRoot.children.find(actor => actor.userData.characterId === 'dan');
        window.__MINUTE_RENDERED__ = { pixels, avatar: avatar?.visible === true, error: gl.getError() };
      };
    } });
  });
  const ui = page.frameLocator('#world');
  const frame = () => page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const pulse = code => frame().evaluate(key => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: key, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: key, bubbles: true }));
  }, code);
  const mode = name => frame().waitForFunction(value => window.__game.camera.mode === value, name, { timeout: 25000 });

  await page.goto(startUrl.href, { waitUntil: 'domcontentloaded' });
  await ui.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  await mode('thirdPerson');
  await frame().waitForFunction(() => window.__MINUTE_RENDERED__ && window.__TIKK_WORLD_STATE__?.npcs?.length > 0,
    null, { timeout: 60000 });
  const frameProof = await frame().evaluate(() => window.__MINUTE_RENDERED__);
  assert.equal(frameProof.error, 0);
  assert.equal(frameProof.avatar, true);
  assert.ok(frameProof.pixels.some(pixel => pixel.slice(0, 3).some(component => component > 0)), 'game frame is not blank');
  console.log('PASS home → Dan: avatar, actual WebGL frame, bundled residents');

  await pulse('KeyV'); await mode('firstPerson');
  console.log('PASS shortcut V: first person');
  const view = await frame().evaluate(() => {
    const g = window.__game;
    return { head: g.viewCamera.position.y - g.player.position.y, fov: g.viewCamera.fov };
  });
  assert.ok(Math.abs(view.head - 1.62) < .2 && view.fov >= 68, 'Dan has a first-person camera at eye height');

  // Place the fixture near the activity and drive on an accessible lane. This
  // avoids simulating a long walk and isolates the first-minute control edges.
  await frame().evaluate(() => {
    const g = window.__game, marker = g.worldRoot.getObjectByName('tikk-dispatch').position;
    g.player.teleport({ x: marker.x - 1.35, y: .2, z: marker.z });
  });
  await frame().waitForFunction(() => window.__game.state.prompts.some(p => p.key === 'KeyN'));
  await pulse('KeyN');
  const dispatch = ui.locator('#tikk-dispatch');
  // Actual hit-testing: the dispatch board must release the gameplay pointer lock.
  await frame().waitForFunction(() => document.pointerLockElement === null, null, { timeout: 5000 });
  await dispatch.getByRole('button', { name: /Hielo/ }).click({ timeout: 10000 });
  await frame().waitForFunction(() => document.getElementById('tikk-dispatch').textContent.includes('Pedido 2 de 3'));
  await pulse('KeyN');
  await dispatch.waitFor({ state: 'hidden' });
  console.log('PASS interaction: N opens dispatch, choosing Hielo advances and autosaves');

  const laneStart = await frame().evaluate(() => {
    const g = window.__game, p = g.player.position;
    const lane = g.world.roadGraph.nearestLanePoint(p);
    assertLane(lane);
    const { x, z } = lane.point;
    const y = g.physics.groundHeightAt(x,z) ?? lane.point.y;
    const heading = Math.atan2(lane.direction.x,lane.direction.z);
    const car = g.vehicles.spawn('sedan', { x, y: y + .65, z }, heading);
    const beside = { x: x - lane.direction.z * 2.4, y: y + .15, z: z + lane.direction.x * 2.4 };
    g.player.teleport(beside);
    if (car.enter(g.player.entity, 0) !== 0) throw new Error('Could not enter fixture car');
    g.player.mount(car, 0);
    return { x,z };
    function assertLane(lane) { if (!lane) throw new Error('No fixture lane for driving'); }
  });
  await mode('vehicle');
  const gFrame = frame();
  await gFrame.evaluate(() => window.__game.input.hold('KeyW'));
  try {
    await gFrame.waitForFunction(start => {
      const { state, player } = window.__game;
      return state.vehicle?.speedKmh > 8 && Math.hypot(player.position.x - start.x, player.position.z - start.z) > 2;
    }, laneStart, { timeout: 15000 });
  } finally {
    await gFrame.evaluate(() => window.__game.input.release('KeyW'));
  }
  await gFrame.evaluate(() => window.__game.vehicles.exitCurrent());
  await mode('firstPerson');
  console.log('PASS driving: throttle moves the physics actor, leaving restores the first-person view');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await ui.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  await frame().waitForFunction(() => window.__game.systems.get('tikk-dispatch')?.serialize().sorted === 1,
    null, { timeout: 10000 });
  assert.deepEqual(externalRequests, []);
  assert.deepEqual(faults, []);
  console.log('PASS persistence: Continue restores the dispatch progress; no remote requests or page errors');
} finally {
  await browser.close();
}
