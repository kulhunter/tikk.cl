import { strict as assert } from 'node:assert';

// Usage: serve the compiled repo via python3 -m http.server, then:
// TIKK_TEST_URL=http://127.0.0.1:8000 node smoke-driving.mjs
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';
const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({ headless: true, executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
const OBJECTIVE = 'tikk-driving-run';
try {
  const page = await browser.newPage({ viewport: { width: 880, height: 600 } });
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(g) {
      Object.defineProperty(window, '__game', { value: g, configurable: true });
      g.renderer.render = () => {};
    } });
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const fv = page.frameLocator('#world');
  await fv.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  const game = page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await game.waitForFunction(() => window.__GAME_READY__ === true);
  const pulse = async (code) => game.evaluate((code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  }, code);
  const aim = () => game.evaluate(id => window.__game.state.blips.find(b => b.id === id)?.label, OBJECTIVE);
  const target = (label) => game.waitForFunction(({ id, label }) => {
    return window.__game.state.blips.find(b => b.id === id)?.label?.includes(label);
  }, { id: OBJECTIVE, label }, { timeout: 10000 });
  const noTarget = () => game.waitForFunction(id => !window.__game.state.blips.some(b => b.id === id), OBJECTIVE);
  await pulse('KeyB');
  assert.equal(await aim(), undefined, 'No start on foot');
  await game.evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    const v = g.vehicles.spawn('sedan', { x: p.x + 1.8, y: p.y, z: p.z }, 0);
    if (v.enter(g.player.entity, 0) !== 0) throw new Error('Could not enter test sedan');
    g.player.mount(v, 0);
  });
  await game.waitForFunction(() => window.__game.state.vehicle !== null);
  const preDrive = await game.evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    // Test actual throttle and Rapier translation, not just moving a fixture into rings.
    const lane = g.world.roadGraph.nearestLanePoint(p);
    const v = g.vehicles.playerVehicle;
    v.body.setTranslation({ x: lane.point.x, y: (g.physics.groundHeightAt(lane.point.x, lane.point.z) ?? lane.point.y) + .65, z: lane.point.z }, true);
    g.input.hold('KeyW');
    return { x: lane.point.x, z: lane.point.z };
  });
  try {
    await game.waitForFunction((p) => {
      const { state, player } = window.__game;
      return state.vehicle?.speedKmh > 8 && Math.hypot(player.position.x - p.x, player.position.z - p.z) > 2;
    }, preDrive, { timeout: 10000 });
  } finally {
    await game.evaluate(() => window.__game.input.release('KeyW'));
  }
  await pulse('KeyB'); await target('Estación');
  await game.evaluate(() => {
    const g = window.__game;
    g.vehicles.exitCurrent();
  });
  await noTarget();
  assert.equal(await fv.getByText(/Último intento/).isVisible(),false,'a canceled run does not make a results entry');
  await game.evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    const v = g.vehicles.spawn('sedan', { x: p.x - 2.2, y: p.y, z: p.z }, 0);
    if (v.enter(g.player.entity, 0) !== 0) throw new Error('Could not enter replacement sedan');
    g.player.mount(v, 0);
  });
  await game.waitForFunction(() => window.__game.state.vehicle !== null);
  await pulse('KeyB'); await target('Estación');
  const drivingMotion=()=>game.evaluate(async id=>{
    for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
    const marker=window.__game.worldRoot.getObjectByName(id);
    return {visible:marker.visible,yaw:marker.children[1].rotation.y};
  },OBJECTIVE);
  await page.emulateMedia({reducedMotion:'reduce'});
  const frozen=await drivingMotion();
  assert.equal(frozen.visible,true);
  assert.deepEqual(await drivingMotion(),frozen);
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.ok((await drivingMotion()).yaw>frozen.yaw);
  const feedback = await game.evaluate((id) => {
    const g = window.__game;
    const drive = g.systems.get('tikk-driving');
    const point = g.state.blips.find((b) => b.id === id).position;
    const panel = document.getElementById(id);
    const progress = panel.querySelector('progress');
    const marker = g.worldRoot.getObjectByName(id);
    const inner = marker.getObjectByName('tikk-driving-precision-ring');
    const precisionRing = () => ({ width: +(inner.geometry.parameters.outerRadius - inner.geometry.parameters.innerRadius).toFixed(2),
      color: inner.material.color.getHex() });
    const feedback = () => panel.querySelector('div').textContent.split(' · ');
    const cue = () => feedback()[0];
    const originalPosition = Object.getOwnPropertyDescriptor(g.player, 'position');
    const speed = g.state.vehicle.speedKmh;
    const driverCar = g.vehicles.playerVehicle;
    const grounded = driverCar.state.grounded;
    const dt = g.time.realDt;
    try {
      Object.defineProperty(g.player, 'position', { configurable: true, value: point });
      g.time.realDt = .25;
      driverCar.state.grounded = false;
      g.state.vehicle.speedKmh = 0;
      for (let n = 0; n < 8; n++) drive.update();
      const airborne = {cue:cue(), progress:progress.value, step:drive.next, precision:drive.precisionHold};
      driverCar.state.grounded = true;
      g.state.vehicle.speedKmh = 22;
      drive.update();
      const brake = { phase: panel.dataset.phase, visible: !progress.hidden, color: marker.children[0].material.color.getHex() };
      g.state.vehicle.speedKmh = 0;
      drive.update();
      const hold = { phase: panel.dataset.phase, visible: !progress.hidden, value: progress.value, color: marker.children[0].material.color.getHex() };
      const acquiring = cue();
      const acquiringRing = precisionRing();
      g.state.vehicle.speedKmh = 2.4;
      drive.update();
      const slow = cue();
      Object.defineProperty(g.player, 'position', { configurable: true, value: { ...point, x: point.x + 4 } });
      g.state.vehicle.speedKmh = 0;
      drive.update();
      const outside = cue();
      g.state.vehicle.speedKmh = 22;
      drive.update();
      const reset = progress.value;
      Object.defineProperty(g.player, 'position', { configurable: true, value: point });
      g.state.vehicle.speedKmh = 0;
      for (let i = 0; i < 4; i++) drive.update();
      const ready = cue(), readyRing = precisionRing();
      g.state.vehicle.speedKmh = 22;
      drive.update();
      const resetRing = precisionRing();
      const wrongLevel = (offset) => {
        Object.defineProperty(g.player, 'position', { configurable: true, value: { ...point, y: point.y + offset } });
        g.state.vehicle.speedKmh = 0;
        for (let i = 0; i < 8; i++) drive.update();
        const [message, metres] = feedback();
        return { message, metres, phase: panel.dataset.phase, progress: progress.value, stop: drive.next };
      };
      return { airborne, brake, hold, reset, acquiring, acquiringRing, slow, outside, ready, readyRing, resetRing, above: wrongLevel(6), below: wrongLevel(-8) };
    } finally {
      if (originalPosition) Object.defineProperty(g.player, 'position', originalPosition);
      else delete g.player.position;
      g.state.vehicle.speedKmh = speed;
      driverCar.state.grounded = grounded;
      g.time.realDt = dt;
    }
  }, OBJECTIVE);
  assert.deepEqual(feedback, {
    airborne: {cue:'Deja que el auto toque el suelo', progress:0, step:0, precision:0},
    brake: { phase: 'brake', visible: false, color: 0xff8555 },
    hold: { phase: 'holding', visible: true, value: .25, color: 0x75f7c5 },
    reset: 0,
    acquiring: 'Mantén el auto detenido para precisión',
    slow: 'Precisión: frena un poco más',
    outside: 'Precisión: centra el auto en el círculo azul',
    ready: 'Precisión lista: mantén la parada',
    acquiringRing: { width: .12, color: 0x79ddff },
    readyRing: { width: .38, color: 0xffdf91 },
    resetRing: { width: .12, color: 0x79ddff },
    above: { message: 'El círculo está a otro nivel', metres: '6 m más abajo', phase: 'ahead', progress: 0, stop: 0 },
    below: { message: 'El círculo está a otro nivel', metres: '8 m más arriba', phase: 'ahead', progress: 0, stop: 0 },
  });
  const completeStop = async () => game.evaluate((id) => {
    const g = window.__game;
    const p = g.state.blips.find((b) => b.id === id).position;
    const v = g.vehicles.playerVehicle;
    v.body.setTranslation({ x: p.x, y: (g.physics.groundHeightAt(p.x, p.z) ?? p.y) + .6, z: p.z }, true);
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }, OBJECTIVE);
  await completeStop(); await target('Comedor');
  // Restart away from the first ring so it cannot legitimately start holding again.
  const parking = await game.evaluate(() => {
    const g = window.__game, x = -198.25, z = -773;
    const v = g.vehicles.playerVehicle, y = g.physics.groundHeightAt(x, z);
    const d = g.systems.get('tikk-driving');
    if (!Number.isFinite(y) || d.stops.some(({position:p}) => Math.hypot(x-p.x,z-p.z) < 25)) throw Error('Parking overlaps a stop');
    v.body.setTranslation({x,y:y+.6,z},true);
    v.body.setLinvel({x:0,y:0,z:0},true);
    v.body.setAngvel({x:0,y:0,z:0},true);
    return {x,z,cash:g.state.cash,record:d.serialize()};
  });
  await game.waitForFunction(({x,z}) => {
    const p = window.__game.player.position;
    return Math.hypot(p.x-x,p.z-z) < 1;
  },parking);
  const panel = fv.locator('#tikk-driving-run');
  assert.ok((await panel.innerText()).includes('Mayús+B: reiniciar'));
  await pulse('KeyB');
  await target('Comedor');
  await page.keyboard.down('Shift');
  try {
    await game.waitForFunction(() => window.__game.input.isDown('ShiftLeft') || window.__game.input.isDown('ShiftRight'));
    await page.keyboard.press('b');
    await target('Estación');
  } finally {
    await page.keyboard.up('Shift');
  }
  const restarted = await game.evaluate(({x,z}) => {
    const g = window.__game, d = g.systems.get('tikk-driving'), p = g.player.position;
    return {cash:g.state.cash,record:d.serialize(),elapsed:d.elapsed,precision:d.precision,
      mounted:g.player.isMounted,stillParked:Math.hypot(p.x-x,p.z-z)<2};
  },parking);
  assert.deepEqual(restarted,{cash:parking.cash,record:parking.record,elapsed:0,precision:0,mounted:true,stillParked:true});
  await completeStop(); await target('Comedor');
  await completeStop(); await target('Almacén');
  await completeStop(); await noTarget();
  await panel.getByText(/Último intento \d+:\d{2} · 3\/3 centradas/).waitFor();
  const score = await game.evaluate(() => JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-driving']);
  assert.equal(typeof score.best, 'number');
  assert.ok(score.best > 0 && score.best < 160);
  assert.ok(score.bestSplit > 0 && score.bestSplit < score.best, 'the record stores its own intermediate split');
  assert.equal(score.precisionClaimed, true, 'three centered stops unlock the precision bonus');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await fv.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  const reloaded = page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await reloaded.waitForFunction(() => window.__GAME_READY__ === true);
  assert.deepEqual(await reloaded.evaluate(() => window.__game.systems.get('tikk-driving').serialize()), score);
  const extra = await reloaded.evaluate(() => {
    const g = window.__game;
    const drive = g.systems.get('tikk-driving');
    const saved = drive.serialize();
    // A restored save can open on foot. Use a real mounted fixture before
    // the deterministic reward calculations exercise the contact gate.
    let scoringCar = g.vehicles.playerVehicle;
    if (!scoringCar) {
      const p = g.player.position;
      const v = g.vehicles.spawn('sedan', {x:p.x+2.2,y:p.y,z:p.z}, 0);
      if (v.enter(g.player.entity, 0) !== 0) throw new Error('Could not mount scoring fixture');
      g.player.mount(v, 0);
      scoringCar = v;
    }
    const vehicleGetter = Object.getOwnPropertyDescriptor(g.vehicles, 'playerVehicle');
    // The public slot normally syncs on the next game tick. Pin the real
    // fixture only for this synchronous deterministic scoring exercise.
    Object.defineProperty(g.vehicles, 'playerVehicle', {configurable:true, value:scoringCar});
    const notifications = [], rewards = [];
    const original = { add: g.economy.add, notify: g.ui.notify, save: g.save.save, elapsed: g.time.realDt };
    try {
      g.economy.add = amount => rewards.push(amount);
      g.ui.notify = text => notifications.push(text);
      g.save.save = () => {};
      drive.deserialize(54);
      const legacy = drive.serialize();
      let pace = '', lastReadout = '', lastTime = '';
      const play = (offset) => {
        drive.next = 0;
        drive.elapsed = 80; // Do not set a new record, even on the third run.
        drive.precision = 0;
        drive.stopped = 0;
        drive.precisionHold = 0;
        const position = Object.getOwnPropertyDescriptor(g.player, 'position');
        const mounted = Object.getOwnPropertyDescriptor(g.player, 'isMounted');
        const vehicle = g.state.vehicle;
        const currentCar = scoringCar;
        const wasGrounded = currentCar.state.grounded;
        try {
          Object.defineProperty(g.player, 'isMounted', { configurable: true, value: true });
          g.state.vehicle = { speedKmh: 0 };
          currentCar.state.grounded = true;
          g.time.realDt = .25;
          for (const [i, stop] of drive.stops.entries()) {
            Object.defineProperty(g.player, 'position', { configurable: true, value: { ...stop.position, x: stop.position.x + (i === 0 ? offset : 0) } });
            for(let f = 0; f < 6; f++) drive.update();
            if (i === 1) pace = document.querySelector('#tikk-driving-run div').textContent;
          }
          drive.update();
          lastReadout = document.querySelector('#tikk-driving-run div').textContent;
          const seconds = Math.ceil(drive.elapsed);
          lastTime = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
        } finally {
          if (position) Object.defineProperty(g.player, 'position', position);
          else delete g.player.position;
          if (mounted) Object.defineProperty(g.player, 'isMounted', mounted);
          else delete g.player.isMounted;
          g.state.vehicle = vehicle;
          currentCar.state.grounded = wasGrounded;
        }
        return { next: drive.next, ...drive.serialize() };
      };
      const wide = play(5);
      const showsWide = lastReadout.includes('Último intento '+lastTime+' · 2/3 centradas') && lastReadout.includes('Récord 0:54');
      const perfect = play(0);
      const showsPerfect = lastReadout.includes('Último intento '+lastTime+' · 3/3 centradas') && lastReadout.includes('Récord 0:54');
      const again = play(0);
      drive.deserialize({ best: 54, bestSplit: 40, precisionClaimed: true });
      const slower = play(0);
      const showsSlower = pace.includes('Parcial 42 s más lento');
      drive.deserialize({ best: 54, bestSplit: 70 });
      const invalid = drive.serialize();
      return { legacy, wide, perfect, showsWide, showsPerfect, again, slower, showsSlower, invalid, rewards, count: notifications.filter(n => n.includes('Precisión +$75')).length };
    } finally {
      g.economy.add = original.add;
      g.ui.notify = original.notify;
      g.save.save = original.save;
      g.time.realDt = original.elapsed;
      if (vehicleGetter) Object.defineProperty(g.vehicles, 'playerVehicle', vehicleGetter);
      else delete g.vehicles.playerVehicle;
      drive.deserialize(saved);
    }
  });
  assert.deepEqual(extra, {
    legacy: { best: 54, precisionClaimed: false },
    wide: { next: -1, best: 54, precisionClaimed: false },
    perfect: { next: -1, best: 54, precisionClaimed: true }, showsWide: true, showsPerfect: true,
    again: { next: -1, best: 54, precisionClaimed: true },
    slower: { next: -1, best: 54, bestSplit: 40, precisionClaimed: true }, showsSlower: true,
    invalid: { best: 54, precisionClaimed: false },
    rewards: [75], count: 1,
  });
  assert.deepEqual(errors, []);
  console.log('Driving smoke passed: foot gate, GPS, mount, throttle translation, exit cancel, braking cues and hold reset, three precision stops, persisted record.');
} finally { await browser.close(); }
