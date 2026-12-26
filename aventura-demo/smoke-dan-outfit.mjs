import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
url.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({
    ...devices['iPhone SE'], defaultBrowserType: 'chromium', viewport: { width: 390, height: 664 },
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.realRender = game.renderer.render.bind(game.renderer);
      game.renderer.render = (scene, camera) => {
        if (scene !== game.scene) game.renderer.realRender(scene, camera);
      };
    } });
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  await view.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(() => window.__TIKK_REALISTIC_CHARACTERS_READY__ === true && window.__TIKK_PBR_READY__ === true,
    null, { timeout: 45000 });
  const check = await frame.evaluate(() => {
    const game = window.__game;
    const dan = game.actorsRoot.getObjectByName('Dan');
    const cloth = [];
    let covered = 0, skinFaces = 0;
    dan.traverse(obj => {
      if (obj.userData.tikkCoveredTriangles) {
        covered = obj.userData.tikkCoveredTriangles;
        skinFaces = obj.geometry.index.count / 3;
      }
      if (/^cloth_/i.test(obj.material?.name ?? '') || /^cloth_/i.test(obj.name ?? '')) {
        const map = obj.material.map;
        const pixel = map?.image?.getContext('2d')?.getImageData(64, 64, 1, 1).data;
        cloth.push({ name: obj.material.name, size: map?.image?.width,
          grayscale: !!pixel && pixel[0] === pixel[1] && pixel[1] === pixel[2] });
      }
    });
    game.time.setHour(13.2);
    game.world.dayNight.update(.016, game.player.position);
    const x = dan.position.x, y = dan.position.y, z = dan.position.z, heading = dan.rotation.y + .23;
    const camera = game.viewCamera.clone();
    camera.position.set(x + 3.6 * Math.sin(heading), y + 1.42, z + 3.6 * Math.cos(heading));
    camera.lookAt(x, y + .91, z);
    camera.aspect = 390 / 664;
    camera.fov = 38;
    camera.updateProjectionMatrix();
    game.renderer.setPixelRatio(1);
    game.renderer.setSize(390, 664, false);
    game.renderer.realRender(game.scene, camera);
    const error = game.renderer.getContext().getError();
    return { covered, skinFaces, cloth, visible: dan.visible, error, shot: game.renderer.domElement.toDataURL('image/png') };
  });
  if (process.env.TIKK_OUTFIT_SCREENSHOT) {
    await writeFile(process.env.TIKK_OUTFIT_SCREENSHOT, Buffer.from(check.shot.split(',')[1], 'base64'));
  }
  delete check.shot;
  assert.equal(check.visible, true);
  assert.equal(check.error, 0);
  assert.ok(check.covered > 1000 && check.skinFaces > 1000, 'keep skin on face/hands, avoid drawing it behind clothes');
  assert.equal(check.cloth.length, 3);
  assert.ok(check.cloth.every(item => item.size === 256 && item.grayscale));
  assert.deepEqual(errors, []);
  console.log('PASS Dan outfit, real WebGL, iPhone viewport', check);
} finally {
  await browser.close();
}
