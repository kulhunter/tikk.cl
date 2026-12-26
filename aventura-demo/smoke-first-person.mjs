import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM, headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
const bindRenderProbe = () => {
  Object.defineProperty(window, '__game', {
    configurable: true,
    set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.render = () => {
        if (!window.__GAME_READY__ || !game.systems.has('player')) return;
        const dan = game.actorsRoot.children.find(actor => actor.userData.characterId === 'dan');
        window.__TIKK_CAMERA_RENDER_PROBE__ = {
          fallbackVisible: game.player.entity.object3d.visible, danVisible: dan?.visible ?? null,
        };
      };
    },
  });
};
try {
  const page = await browser.newPage();
  const fatal = [];
  page.on('pageerror', e => fatal.push(e.message));
  await page.addInitScript(bindRenderProbe);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  const start = view.getByRole('button', { name: 'Jugar como Dan' });
  await start.waitFor({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const tapV=()=>frame.evaluate(()=>{
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyV',bubbles:true}));
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyV',bubbles:true}));
  });
  const mode = (value) => frame.waitForFunction(mode => window.__game?.camera.mode === mode, value, { timeout: 11000 });
  await mode('cinematic');
  await start.click();
  await mode('thirdPerson');
  // Feed the normal keyboard-derived edge (no direct mode override).
  await frame.waitForFunction(() => typeof window.__TIKK_PBR_READY__==='boolean', null, {timeout:45000});
  await tapV();
  await mode('firstPerson');
  await frame.waitForFunction(() => window.__TIKK_CAMERA_RENDER_PROBE__?.fallbackVisible === false);
  await frame.waitForFunction(() => window.__TIKK_REALISTIC_CHARACTERS_READY__ === true, null, { timeout: 25000 });
  const visual = await frame.evaluate(() => {
    const game = window.__game;
    return {
      headHeight: game.viewCamera.position.y - game.player.position.y,
      fov: game.viewCamera.fov,
      avatarRemovedOnlyForRender: window.__TIKK_CAMERA_RENDER_PROBE__.danVisible === false &&
        game.actorsRoot.children.some(actor => actor.userData.characterId === 'dan' && actor.visible),
    };
  });
  assert.ok(Math.abs(visual.headHeight - 1.62) < .12);
  assert.ok(visual.fov >= 68);
  assert.ok(visual.avatarRemovedOnlyForRender);

  const originalYaw = await frame.evaluate(() => window.__game.camera.yaw);
  await frame.evaluate(() => window.__game.input.look(42, -18));
  await frame.waitForFunction(yaw => Math.abs(window.__game.camera.yaw - yaw) > .02, originalYaw);
  await frame.evaluate(() => {
    const g = window.__game, p = g.player.position;
    g.vehicles.spawn('sedan', { x: p.x + 2.4, y: p.y + .15, z: p.z }, g.player.heading);
    g.vehicles.enterNearest();
  });
  await mode('vehicle');
  await frame.evaluate(() => window.__game.vehicles.exitCurrent());
  await mode('firstPerson');
  await tapV();
  await mode('thirdPerson');
  await frame.waitForFunction(() => window.__TIKK_CAMERA_RENDER_PROBE__?.danVisible === true);
  assert.deepEqual(fatal, []);
  await page.close();

  const phone = await browser.newContext({ ...devices['iPhone 11'], defaultBrowserType: 'chromium' });
  const mobile = await phone.newPage();
  await mobile.addInitScript(bindRenderProbe);
  await mobile.goto(url, { waitUntil: 'domcontentloaded' });
  const touch = mobile.frameLocator('#world');
  await touch.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  await touch.getByRole('button', { name: 'Acciones' }).tap();
  await touch.getByRole('button', { name: 'Cambiar vista' }).tap();
  const touchFrame = mobile.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await touchFrame.waitForFunction(() => window.__game.camera.mode === 'firstPerson');
  await phone.close();
  console.log('First-person smoke: title cinematic and third-person default, V and touch toggle, eye position, render-only avatar hiding, look, drive/exit restore.');
} finally {
  await browser.close();
}
