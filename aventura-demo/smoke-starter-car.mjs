import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 585 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.render = () => {};
    } });
  });
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  const vehicle = await frame.evaluate(() => {
    const game = window.__game, start = game.player.position;
    const distance = p => Math.hypot(start.x - p.x, start.z - p.z);
    const car = [...game.vehicles.all].filter(v => v.isAlive && !v.hasController && v.archetypeId === 'sedan')
      .sort((a, b) => distance(a.position) - distance(b.position))[0];
    const spot = game.world.roadGraph.parkingSpots.find(s => s.kind === 'curb' &&
      Math.hypot(s.position.x - car.position.x, s.position.z - car.position.z) < .2);
    const maxDistance = 50;
    return { distance: distance(car.position), maxDistance, legalCurb: !!spot,
      actualTotal: game.vehicles.all.filter(v => !v.hasController).length };
  });
  assert.ok(vehicle.distance < vehicle.maxDistance, 'a usable parked sedan is near Dan at spawn');
  assert.equal(vehicle.legalCurb, true, 'the car is in an existing curb spot, not the traffic lane');
  assert.ok(vehicle.actualTotal <= 120, 'starter stays inside existing parked-car cap');
  assert.deepEqual(errors, []);
  console.log('PASS title → nearby parked sedan at existing curb', vehicle);
} finally {
  await browser.close();
}
