import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

// Run with a built nested Pages route and the repository served at TIKK_TEST_URL.
const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const faults = [];
  page.on('pageerror', error => faults.push(error.message));
  await page.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.origin !== url.origin) return route.abort();
    if (!target.pathname.endsWith('/tikk-assets/world-snapshot.json')) return route.continue();
    return route.fetch().then(async response => {
      const state = await response.json();
      for (const id of ['resident-6','resident-3','resident-5']) {
        const resident = state.npcs.find(n => n.id === id);
        assert.ok(resident);
        resident.goal = 'work';
        delete resident.llmDecision;
      }
      return route.fulfill({ json: state });
    });
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', {
      configurable: true,
      set(game) {
        Object.defineProperty(window, '__game', { value: game, configurable: true });
        game.renderer.actualRender = game.renderer.render.bind(game.renderer);
        game.renderer.render = () => {};
      },
    });
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  await view.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  assert.ok(frame);
  await frame.waitForFunction(() => window.__GAME_READY__ && window.__TIKK_WORLD_STATE__);
  const profiles = await frame.evaluate(() => {
    const world = window.__game.worldRoot;
    return ['waffle_hut', 'store_gellhorn', 'gas_station'].map(id => {
      const pane = world.getObjectByName('tikk-port-facade:' + id)?.getObjectByName('tikk-port-window');
      const tex = pane?.material.map;
      return { shared: !!tex && tex === pane.material.emissiveMap, label: tex?.name, image: tex?.image.toDataURL() };
    });
  });
  assert.ok(profiles.every(p => p.shared), 'reuse the same print for glass and emission per shop');
  assert.equal(new Set(profiles.map(p => p.label)).size, 3);
  assert.equal(new Set(profiles.map(p => p.image)).size, 3);
  const landmark = 'store_gellhorn';
  await frame.evaluate(id => {
    const g = window.__game, l = g.world.landmarks.byId(id);
    g.player.teleport(l.door, l.doorHeading);
    g.time.setHour(23);
  }, landmark);
  const intensityBetween = ([id, low, high]) => {
    const value = window.__game.worldRoot.getObjectByName('tikk-port-facade:' + id)
      ?.getObjectByName('tikk-port-window')?.material.emissiveIntensity;
    return Number.isFinite(value) && value >= low && value <= high;
  };
  await frame.waitForFunction(intensityBetween, [landmark, 1.2, 2]);
  const renderWindow = () => frame.evaluate(id => {
    const g = window.__game, facade = g.worldRoot.getObjectByName('tikk-port-facade:' + id);
    const pane = facade.getObjectByName('tikk-port-window');
    const camera = g.viewCamera.clone(), target = pane.position.clone();
    target.x += .34; target.y += .20;
    const view = target.clone(); view.z += 5;
    camera.position.copy(facade.localToWorld(view));
    camera.lookAt(facade.localToWorld(target));
    camera.updateMatrixWorld(true);
    camera.fov = 55; camera.aspect = 320 / 568; camera.updateProjectionMatrix();
    g.renderer.setPixelRatio(1);
    g.renderer.setSize(320, 568, false);
    const gl = g.renderer.getContext();
    const read = () => {
      g.renderer.info.reset();
      g.renderer.actualRender(g.scene, camera);
      const center = new Uint8Array(4);
      gl.readPixels(160, 284, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, center);
      const ink = new Uint8Array(64 * 48 * 4);
      gl.readPixels(94, 230, 64, 48, gl.RGBA, gl.UNSIGNED_BYTE, ink);
      return { ink, rgb: [...center].slice(0, 3), error: gl.getError(), calls: g.renderer.info.render.calls };
    };
    // Compare identical scene/camera/tick; pedestrians and LOD can otherwise move between states.
    const original = pane.material.emissiveIntensity, visible = read();
    pane.material.emissiveIntensity = .16;
    const dimmed = read();
    pane.material.emissiveIntensity = original;
    const print = pane.material.map;
    pane.material.map = pane.material.emissiveMap = null;
    pane.material.needsUpdate = true;
    try {
      const plain = read();
      let changed = 0;
      for (let i = 0; i < visible.ink.length; i += 4)
        if (Math.abs(visible.ink[i] - plain.ink[i]) > 16) changed++;
      delete visible.ink; delete dimmed.ink; delete plain.ink;
      return { visible, dimmed, plain, changed };
    } finally {
      pane.material.map = pane.material.emissiveMap = print;
      pane.material.needsUpdate = true;
    }
  }, landmark);
  const { visible, dimmed, plain, changed } = await renderWindow();
  assert.equal(visible.error, 0);
  assert.equal(dimmed.error, 0);
  assert.ok(visible.calls > 0);
  assert.equal(plain.error, 0);
  assert.ok(changed > 80, 'pattern visible from the sidewalk: ' + changed);
  assert.equal(plain.calls, visible.calls, 'pattern uses existing glass draw');
  assert.equal(visible.calls, dimmed.calls, 'no extra draw calls at the same scene tick');
  assert.ok(visible.rgb[0] > dimmed.rgb[0] + 25, 'staffed storefront visibly brighter at the same camera point: ' + JSON.stringify({visible, dimmed}));
  await frame.evaluate(() => {
    window.__TIKK_WORLD_STATE__.npcs.find(n => n.id === 'resident-3').goal = 'rest';
  });
  await frame.waitForFunction(intensityBetween, [landmark, .02, .21]);
  await frame.evaluate(() => {
    window.__game.time.setHour(14);
    window.__TIKK_WORLD_STATE__.npcs.find(n => n.id === 'resident-3').goal = 'work';
  });
  await frame.waitForFunction(() => window.__game.worldRoot
    .getObjectByName('placa-la-darsena')?.userData.staffed === true);
  await frame.waitForFunction(intensityBetween, [landmark, .02, .035]);
  assert.deepEqual(faults, []);
  console.log('Homepage mobile: La Dársena window lights follow a real work shift, unstaffed darkness and daytime fallback.', { visible, dimmed, changed });
} finally {
  await browser.close();
}
