import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

// Run with a built nested Pages route and the repository served at TIKK_TEST_URL.
const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 744 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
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
  const spots = [
    ['waffle_hut', 'mural-cerro-y-puerto'],
    ['store_gellhorn', 'placa-la-darsena'],
    ['gas_station', 'placa-km-13'],
  ];
  for (const [landmark, sign] of spots) {
    await frame.evaluate((id) => {
      const g = window.__game, l = g.world.landmarks.byId(id);
      g.player.teleport(l.door, l.doorHeading);
    }, landmark);
    await frame.waitForFunction(name => window.__game.worldRoot.getObjectByName(name)?.userData.staffed === true, sign);
  }
  const sign = 'placa-la-darsena';
  const paint = () => frame.evaluate(name => {
    const target = window.__game.worldRoot.getObjectByName(name);
    const face = target.getObjectByName('painted-face');
    const texture = face.material.map, canvas = texture.image;
    const ctx = canvas.getContext('2d');
    return {
      version: texture.version,
      chip: Array.from(ctx.getImageData(Math.floor(350 * canvas.width / 768), Math.floor(241 * canvas.height / 288), Math.ceil(210 * canvas.width / 768), 10).data),
      title: Array.from(ctx.getImageData(Math.floor(72 * canvas.width / 768), Math.floor(100 * canvas.height / 288), 30, 20).data),
    };
  }, sign);
  await frame.evaluate(() => {
    const g = window.__game, l = g.world.landmarks.byId('store_gellhorn');
    g.player.teleport(l.door, l.doorHeading);
    g.time.setHour(14);
  });
  await frame.waitForFunction(name => window.__game.worldRoot.getObjectByName(name)?.visible, sign);
  const capture = () => frame.evaluate(name => {
    const g = window.__game, panel = g.worldRoot.getObjectByName(name), camera = g.viewCamera.clone();
    const p = panel.position;
    camera.position.set(p.x + 1, p.y + .3, p.z - 6);
    camera.lookAt(p.x, p.y, p.z);
    camera.fov = 55; camera.aspect = 390 / 744; camera.updateProjectionMatrix();
    g.renderer.setPixelRatio(1);
    g.renderer.setSize(390, 744, false);
    g.renderer.actualRender(g.scene, camera);
    const gl = g.renderer.getContext(), center = new Uint8Array(4);
    gl.readPixels(195, 372, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, center);
    return { glError: gl.getError(), center: [...center], calls: g.renderer.info.render.calls, png: gl.canvas.toDataURL('image/png').split(',')[1] };
  }, sign);
  const staffed = await paint();
  const renderedOnDuty = await capture();
  await page.waitForTimeout(1100);
  assert.equal((await paint()).version, staffed.version, 'unchanged state does not upload texture again');
  await frame.evaluate(() => {
    window.__TIKK_WORLD_STATE__.npcs.find(n => n.id === 'resident-3').goal = 'rest';
  });
  await frame.waitForFunction(name => window.__game.worldRoot.getObjectByName(name)?.userData.staffed === false, sign);
  const offDuty = await paint();
  assert.ok(offDuty.version > staffed.version);
  assert.notDeepEqual(offDuty.chip, staffed.chip, 'staffing legend on the canvas changed');
  assert.deepEqual(offDuty.title, staffed.title, 'venue art and title stay untouched');
  const rendered = await capture();
  await frame.evaluate(() => {
    const g = window.__game;
    const resident = g.peds.all.find(p => p.brain?.residentId === 'resident-3');
    const p = resident.brain.work;
    resident.teleport({ x: p.x + 6, y: p.y, z: p.z });
    window.__TIKK_WORLD_STATE__.npcs.find(n => n.id === 'resident-3').goal = 'work';
  });
  await frame.waitForFunction(name => window.__game.worldRoot.getObjectByName(name)?.userData.staffStatus === 'on-way', sign);
  const route = await frame.evaluate(() => {
    const g = window.__game, resident = g.peds.all.find(p => p.brain?.residentId === 'resident-3');
    // Freeze this observed walking-to-work phase while we tap through the real touch menu.
    resident.brain.update = ped => ped.stop();
    const {door,doorHeading}=g.world.landmarks.byId('store_gellhorn');
    g.player.teleport({x:door.x+Math.sin(doorHeading),y:door.y,z:door.z+Math.cos(doorHeading)});
    const pin={x:door.x+75,y:door.y,z:door.z+55};
    g.navigation.setWaypoint(pin);
    return pin;
  });
  const menu = view.getByRole('button', {name:'Acciones',exact:true});
  await frame.waitForFunction(()=>{
    const keys=window.__game.state.prompts.map(p=>p.key);
    return keys.includes('KeyN')&&keys.includes('KeyU');
  });
  const nearby=view.locator('.tikk-touch-nearby button');
  await nearby.waitFor();
  assert.match(await nearby.textContent(),/^(Abrir despacho|Hablar con .+)$/);
  await menu.tap();
  const shift = view.locator('#tikk-touch-actions').getByRole('button',{name:'Leer turno: Almacén La Dársena',exact:true});
  await shift.tap();
  await view.getByText('Almacén La Dársena · En camino al puesto',{exact:true}).waitFor();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await frame.evaluate(()=>({...window.__game.navigation.waypoint})),route);
  const commuting = await paint();
  assert.ok(commuting.version > offDuty.version);
  assert.notDeepEqual(commuting.chip, offDuty.chip, 'commute changes the actual painted chip from off duty');
  assert.notDeepEqual(commuting.chip, staffed.chip, 'commute does not show the at-work legend');
  assert.deepEqual(commuting.title, staffed.title, 'venue art is stable across all staffing states');
  const renderedCommute = await capture();
  for (const proof of [renderedOnDuty, rendered, renderedCommute]) {
    assert.equal(proof.glError, 0);
    assert.ok(proof.calls > 0 && proof.center.slice(0, 3).some(n => n > 4), 'the plaque scene renders on WebGL');
  }
  if (process.env.TIKK_SCREENSHOT_DIR) {
    for (const [name, proof] of [['staff-present', renderedOnDuty], ['staff-away', rendered]]) {
      await writeFile(join(process.env.TIKK_SCREENSHOT_DIR, name + '.png'), Buffer.from(proof.png, 'base64'));
    }
  }
  assert.deepEqual(faults, []);
  console.log('Homepage mobile: three real staffed signs, change at La Dársena, stable art and texture, WebGL clean.', { drawCalls: rendered.calls, glError: rendered.glError });
} finally {
  await browser.close();
}
