import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({ executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 320, height: 568 } });
  const faults = [];
  page.on('pageerror', error => faults.push(error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === home.origin ? route.continue() : route.abort());
  await page.addInitScript(() => Object.defineProperty(window, '__game', { configurable: true, set(g) {
    Object.defineProperty(window, '__game', { value: g, configurable: true });
    g.renderer.render = () => {};
  } }));
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#world');
  await ui.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(() => window.__GAME_READY__ && window.__game.peds?.all.some(p => p.brain?.residentId === 'resident-3'));
  await frame.evaluate(() => {
    const g = window.__game, resident = g.peds.all.find(p => p.brain?.residentId === 'resident-3');
    const sidewalk = g.world.roadGraph.nearestSidewalkPoint(g.world.landmarks.byId('store_gellhorn').door);
    const position = (meters) => {
      const v = sidewalk.point.clone().addScaledVector(sidewalk.direction, meters);
      v.y = g.physics.groundHeightAt(v.x, v.z) ?? v.y;
      return v;
    };
    g.traffic.setDensity(0);
    for (const p of g.peds.all) if (p !== resident && p.brain?.residentId) {
      p.teleport(position(-40)); p.brain.update = () => p.stop();
    }
    const heading = Math.atan2(sidewalk.direction.x, sidewalk.direction.z);
    const record = window.__TIKK_WORLD_STATE__.npcs.find(n => n.id === 'resident-3');
    delete record.llmDecision;
    record.goal = 'work';
    resident.brain.work = position(7); // same sidewalk; true movement/brain stay in use
    resident.teleport(position(0), heading);
    g.player.teleport(position(-2.4), heading);
    const f = { resident, g, position, heading, faces: 0, moves: 0, faceFrames: [] };
    const originalFace = resident.face.bind(resident), originalMove = resident.moveToward.bind(resident);
    resident.face = target => {
      f.faces++;
      f.faceFrames.push({ moves: f.moves, turn: Math.abs(Math.atan2(Math.sin(resident.heading-heading), Math.cos(resident.heading-heading))) });
      return originalFace(target);
    };
    resident.moveToward = (target, speed) => { f.moves++; return originalMove(target, speed); };
    window.fixture = f;
  });
  await frame.waitForFunction(() => window.fixture.faceFrames.some(f => f.turn > .35));
  const faced = await frame.evaluate(() => window.fixture.faceFrames);
  assert.ok(faced.length > 2);
  assert.equal(new Set(faced.map(f => f.moves)).size, 1, 'resident stands still while turning toward Dan');
  await frame.waitForFunction(moves => window.fixture.moves > moves + 3, faced[0].moves);
  assert.equal(await frame.evaluate(() => window.__game.ui.dialogue.active), false, 'greeting is not a conversation');
  const count = await frame.evaluate(() => {
    const f = window.fixture;
    f.g.player.teleport(f.position(-10), f.heading);
    return f.faces;
  });
  await frame.waitForFunction(() => !window.__game.state.prompts.some(p => p.key === 'KeyY'));
  await frame.evaluate(() => {
    const f = window.fixture;
    f.g.player.teleport(f.resident.position.clone().sub(f.position(2.0).sub(f.position(0))), f.heading);
  });
  await frame.waitForFunction(() => window.__game.state.prompts.some(p => p.key === 'KeyY'));
  // Returning immediately is not another sustained pause.
  const before = await frame.evaluate(() => window.fixture.moves);
  await frame.waitForFunction(n => window.fixture.moves > n + 2, before);
  assert.equal(await frame.evaluate(() => window.fixture.faces), count);
  const path = await frame.evaluate(() => {
    const f = window.fixture, p = f.resident.position;
    f.g.player.teleport({ x: p.x + .85 * Math.sin(f.heading), y: p.y, z: p.z + .85 * Math.cos(f.heading) });
    // Frame the live nameplate without changing pedestrian movement, input, or occlusion.
    const camera = f.g.viewCamera.clone();
    camera.position.set(p.x - 3 * Math.sin(f.heading), p.y + 2.2, p.z - 3 * Math.cos(f.heading));
    camera.lookAt(p.x, p.y + 1.96, p.z);
    camera.updateMatrixWorld(true);
    Object.defineProperty(f.g, 'viewCamera', { configurable: true, value: camera });
    return { faces: f.faces, work: { ...f.resident.brain.work } };
  });
  await frame.waitForFunction(faces => window.fixture.faces > faces + 2, path.faces, { timeout: 6500 });
  const yielded = await frame.evaluate(async () => {
    const f = window.fixture, before = f.moves;
    for (let i = 0; i < 7; i++) await new Promise(requestAnimationFrame);
    return { steps: f.moves - before, phase: f.resident.brain.shiftPhase, work: { ...f.resident.brain.work } };
  });
  assert.deepEqual(yielded, { steps: 0, phase: 'walking-to-work', work: path.work },
    'the live walker yields to Dan without changing their shift or work target');
  const clearanceCue = ui.getByText('Necesita pasar · Hazte a un lado', { exact: true });
  await clearanceCue.waitFor({ state: 'visible', timeout: 6500 });
  const movesBeforeSideStep = await frame.evaluate(() => {
    const f = window.fixture, p = f.resident.position;
    f.g.player.teleport({ x: p.x + 1.9 * Math.cos(f.heading), y: p.y, z: p.z - 1.9 * Math.sin(f.heading) });
    return f.moves;
  });
  await frame.waitForFunction(n => window.fixture.moves > n + 2, movesBeforeSideStep, { timeout: 6500 });
  await clearanceCue.waitFor({ state: 'hidden', timeout: 6500 });
  await ui.getByText('Camino al trabajo · Vecino del puerto', { exact: true }).waitFor({ state: 'visible', timeout: 6500 });
  assert.deepEqual(faults, []);
  console.log('Actual mobile homepage: resident turns toward Dan, resumes the same walk and does not pause again during cooldown; yields for a blocked sidewalk and resumes when Dan steps aside.');
} finally {
  await browser.close();
}
