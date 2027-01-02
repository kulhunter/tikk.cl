import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const base = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000');
base.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM, headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
const ready = '(window.__GAME_READY__ === true)';
try {
  const phone = await browser.newContext({ ...devices['iPhone 11'], defaultBrowserType: 'chromium' });
  const page = await phone.newPage();
  const fatal = [];
  page.on('pageerror', e => fatal.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', {
      configurable: true,
      set(game) {
        Object.defineProperty(window, '__game', { value: game, configurable: true });
        game.renderer.render = () => {};
      },
    });
  });
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  const view = page.frameLocator('#world');
  await view.getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(ready);
  assert.equal(await frame.evaluate(() => matchMedia('(pointer: coarse)').matches), true);
  await view.locator('.tikk-touch-stick').waitFor();
  const cdp = await phone.newCDPSession(page);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });

  // Use real touch events, including pointer capture and a second simultaneous finger.
  const stick = await view.locator('.tikk-touch-stick').boundingBox();
  const sx = stick.x + stick.width / 2;
  const sy = stick.y + stick.height / 2;
  const initial = await frame.evaluate(() => [window.__game.player.position.x, window.__game.player.position.z, window.__game.camera.yaw]);
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }]);
  const short = { x: sx, y: sy - Math.max(20, stick.width * .36) * .40, id: 1 };
  await touch('touchMove', [short]);
  await frame.waitForFunction(() => {
    const g=window.__game;
    return g.input.isDown('KeyW') && g.input.isDown('AltLeft') && g.systems.get('player').moveInput.walk;
  });
  await touch('touchMove', [{ x: sx, y: sy - 38, id: 1 }]);
  await frame.waitForFunction(() => {
    const g=window.__game;
    return g.input.isDown('KeyW') && !g.input.isDown('AltLeft') && !g.systems.get('player').moveInput.walk;
  });
  await frame.waitForFunction(([x, z]) => Math.hypot(window.__game.player.position.x - x, window.__game.player.position.z - z) > .35, initial);

  const look = await view.locator('.tikk-touch-look').boundingBox();
  const lx = look.x + 40, ly = look.y + 170;
  await touch('touchStart', [{ x: sx, y: sy - 38, id: 1 }, { x: lx, y: ly, id: 2 }]);
  await touch('touchMove', [{ x: sx, y: sy - 38, id: 1 }, { x: lx + 85, y: ly - 16, id: 2 }]);
  await frame.waitForFunction(yaw => Math.abs(window.__game.camera.yaw - yaw) > .05, initial[2]);
  await touch('touchCancel', []);
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyW') && !window.__game.input.isDown('AltLeft'));

  // El Faro explains two unavailable states without presenting a fake action.
  const serviceMenu = view.getByRole('button', { name: 'Acciones', exact: true });
  const serviceStatus = view.locator('.tikk-touch-water-status');
  const serviceButton = view.getByRole('button', { name: 'Pedir agua en El Faro', exact: true });
  await frame.evaluate(() => {
    const g=window.__game, port=g.systems.get('tikk-port');
    const spot=port.spots.find(({data})=>data.id==='waffle_hut');
    const prior={staffed:spot.staffed, check:port.staffCheckLeft, health:g.player.health, armor:g.player.armor};
    const p=g.player.position.clone().set(spot.door.x+1.8*spot.outwardX,spot.door.y,spot.door.z+1.8*spot.outwardZ);
    Object.defineProperty(g.player,'position',{configurable:true,value:p});
    g.player.applyDamage({amount:56,type:'fall'});
    port.staffCheckLeft=30;
    spot.staffed=false;
    window.setWaterStaff=staff=>{spot.staffed=staff;};
    window.restoreWaterFixture=()=>{
      delete g.player.position;
      g.player.heal(Math.max(0,prior.health-g.player.health));
      g.player.addArmor(Math.max(0,prior.armor-g.player.armor));
      port.staffCheckLeft=prior.check;
      spot.staffed=prior.staffed;
      port.waterCooldown=0;
      delete window.setWaterStaff;
      delete window.restoreWaterFixture;
    };
  });
  try {
    await serviceMenu.tap();
    await serviceStatus.filter({hasText:'No hay nadie en el mesón ahora.'}).waitFor();
    assert.equal(await serviceButton.isVisible(),false);
    await frame.evaluate(()=>window.setWaterStaff(null));
    await serviceStatus.filter({hasText:'Turno sin confirmar.'}).waitFor();
    assert.equal(await serviceButton.isVisible(),false);
    await frame.evaluate(()=>window.setWaterStaff(true));
    await serviceButton.waitFor();
    assert.equal(await serviceStatus.isVisible(),false);
    const injured=await frame.evaluate(()=>window.__game.player.health);
    await serviceButton.tap();
    await frame.waitForFunction(value=>window.__game.player.health===value,injured+20);
    // The normal action closes the menu; reopening shows cooldown, not a dead button.
    await serviceMenu.tap();
    await serviceStatus.filter({hasText:'Ya te dieron agua. Vuelve en un momento.'}).waitFor();
    assert.equal(await serviceButton.isVisible(),false);
  } finally {
    await frame.evaluate(()=>window.restoreWaterFixture());
  }
  await serviceStatus.waitFor({state:'hidden'});
  if (await serviceMenu.getAttribute('aria-expanded')==='true') await serviceMenu.tap();

  // Use the real menu after panning: re-center behind Dan without switching view.
  const cameraMenu = view.getByRole('button', { name: 'Acciones', exact: true });
  const centerDan = view.getByRole('button', { name: 'Centrar detrás de Dan', exact: true });
  const orbitOffset = () => frame.evaluate(() => {
    const g = window.__game;
    const delta = g.camera.yaw - g.player.heading - Math.PI;
    return Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
  });
  // Put the native orbit to one side if the heading of the preceding walk matched the pan.
  await frame.evaluate(() => {
    const g = window.__game;
    g.camera.setOrbit(g.player.heading + Math.PI + 1, .35);
  });
  assert.ok(await orbitOffset() > .5);
  await cameraMenu.tap();
  await centerDan.tap();
  await centerDan.waitFor({state:'hidden'});
  assert.ok(await orbitOffset() < .025, 'the camera faces along the current walking heading');
  assert.equal(await frame.evaluate(() => window.__game.camera.mode), 'thirdPerson');
  await frame.waitForFunction(() => window.__TIKK_REALISTIC_CHARACTERS_READY__ === true &&
    window.__game.actorsRoot.getObjectByName('tikk-makehuman:dan')?.visible === true, null, { timeout: 30000 });
  await cameraMenu.tap();
  await view.getByRole('button', {name:'Cambiar vista', exact:true}).tap();
  await frame.waitForFunction(() => window.__game.camera.mode === 'firstPerson' &&
    window.__game.actorsRoot.getObjectByName('tikk-makehuman:dan')?.visible === false);
  const tilted = await frame.evaluate(() => {
    const camera = window.__game.camera;
    camera.setOrbit(camera.yaw + .55, .9);
    return { yaw: camera.yaw, pitch: camera.pitch };
  });
  assert.ok(tilted.pitch > .65);
  await cameraMenu.tap();
  assert.equal(await centerDan.isVisible(), false);
  const levelView = view.getByRole('button', { name: 'Nivelar vista', exact: true });
  await levelView.tap();
  await levelView.waitFor({ state: 'hidden' });
  await frame.waitForFunction(({yaw}) => {
    const camera=window.__game.camera;
    return camera.mode==='firstPerson' && Math.abs(camera.pitch)<.001 &&
      Math.abs(Math.atan2(Math.sin(camera.yaw-yaw),Math.cos(camera.yaw-yaw)))<.001;
  }, tilted);
  await cameraMenu.tap();
  await view.getByRole('button', {name:'Cambiar vista', exact:true}).tap();
  await frame.waitForFunction(() => window.__game.camera.mode === 'thirdPerson' &&
    window.__game.actorsRoot.getObjectByName('tikk-makehuman:dan')?.visible === true);

  // Near centre, small thumb oscillations must not stutter or start unintended motion.
  const radius = Math.max(20, stick.width * .36);
  const moveThumb = fraction => touch('touchMove', [{ x: sx, y: sy - radius * fraction, id: 1 }]);
  const isForward = () => frame.evaluate(() => window.__game.input.isDown('KeyW'));
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }]);
  await moveThumb(.21);
  assert.equal(await isForward(), false, 'initial neutral zone still rejects small thumb movement');
  await moveThumb(.35);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyW'));
  await moveThumb(.21);
  assert.equal(await isForward(), true, 'partial return does not stutter at the engage threshold');
  await moveThumb(.10);
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyW'));
  await touch('touchEnd', []);

  // Wavering at the forward/diagonal boundary must not flicker the strafe key.
  await view.locator('.tikk-touch-stick').evaluate(el => {
    const sample = e => {
      if (e.isTrusted && e.pointerType === 'touch') window.steerSample = [e.clientX, e.clientY];
    };
    el.addEventListener('pointermove', sample);
    window.stopSteerSample = () => el.removeEventListener('pointermove', sample);
  });
  const heading = async dx => {
    const x = sx + dx, y = sy - 55;
    await touch('touchMove', [{ x, y, id: 1 }]);
    // CDP may acknowledge dispatch before a coalesced pointermove reaches the game.
    // Wait for this exact move, not simply for stale keys to match expectations.
    await frame.waitForFunction(([x,y]) => {
      const p = window.steerSample;
      return p && Math.abs(p[0]-x) < 1.5 && Math.abs(p[1]-y) < 1.5;
    }, [x,y]);
    return frame.evaluate(() => {
      const input = window.__game.input;
      return { forward: input.isDown('KeyW'), right: input.isDown('KeyD') };
    });
  };
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }]);
  assert.deepEqual(await heading(24), { forward: true, right: false });
  assert.deepEqual(await heading(34), { forward: true, right: true });
  assert.deepEqual(await heading(24), { forward: true, right: true });
  assert.deepEqual(await heading(12), { forward: true, right: false });
  await frame.evaluate(() => { window.stopSteerSample(); delete window.stopSteerSample; delete window.steerSample; });
  await touch('touchEnd', []);
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyW') && !window.__game.input.isDown('KeyD'));

  // The second finger can hold the native sprint control without moving the joystick hand.
  const sprint = view.getByRole('button', { name: 'Correr', exact: true });
  const run = await sprint.boundingBox();
  assert.ok(run && run.width >= 44 && run.height >= 44 && run.x >= stick.x + stick.width,
    'sprint is a full-size target separate from the joystick');
  const runFinger = { x: run.x + run.width / 2, y: run.y + run.height / 2, id: 3 };
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }, runFinger]);
  await touch('touchMove', [short, runFinger]);
  await frame.waitForFunction(() => {
    const g = window.__game;
    return g.input.isDown('KeyW') && g.input.isDown('ShiftLeft') && g.systems.get('player').moveInput.sprint && !g.systems.get('player').moveInput.walk;
  });
  const jump = await view.getByRole('button', { name: 'Saltar', exact: true }).boundingBox();
  assert.ok(jump, 'the jump button is available while sprinting');
  const jumpFinger = { x: jump.x + jump.width / 2, y: jump.y + jump.height / 2, id: 4 };
  await touch('touchStart', [short, runFinger, jumpFinger]);
  await frame.waitForFunction(() => {
    const g = window.__game, move = g.systems.get('player').moveInput;
    return g.input.isDown('KeyW') && move.sprint && move.jump;
  }, null, { timeout: 3500 });
  await touch('touchCancel', []);
  await frame.waitForFunction(() => {
    const g = window.__game, move = g.systems.get('player').moveInput;
    return !g.input.isDown('KeyW') && !g.input.isDown('ShiftLeft') && !g.input.isDown('Space') && !move.sprint && !move.jump && !move.walk && !g.input.isDown('AltLeft');
  });

  const sprintLock = view.getByRole('button', { name: 'Carrera fija', exact: true });
  await cameraMenu.tap();
  assert.equal(await sprintLock.getAttribute('aria-pressed'),'false');
  await sprintLock.tap();
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }]);
  await touch('touchMove', [short]);
  await frame.waitForFunction(() => {
    const g=window.__game, move=g.systems.get('player').moveInput;
    return g.input.isDown('KeyW') && !g.input.isDown('ShiftLeft') && g.input.isDown('ShiftRight') && move.sprint && !move.walk;
  });
  await touch('touchEnd', []);
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyW') && window.__game.input.isDown('ShiftRight'));
  await cameraMenu.tap();
  assert.equal(await sprintLock.getAttribute('aria-pressed'),'true');
  await sprintLock.tap();
  await frame.waitForFunction(() => !window.__game.input.isDown('ShiftRight'));
  await cameraMenu.tap();
  await sprintLock.tap();
  await view.getByRole('button', { name: 'Mapa', exact: true }).tap();
  await view.locator('.fullmap').waitFor();
  await frame.waitForFunction(() => !window.__game.input.isDown('ShiftRight'));
  const map = await view.locator('.fullmap canvas').boundingBox();
  await page.touchscreen.tap(map.x + map.width * .45, map.y + map.height * .55);
  await frame.waitForFunction(() => Boolean(window.__game.state.waypoint));
  await view.getByRole('button', { name: 'Acercar' }).tap();
  await view.getByRole('button', { name: 'Cerrar mapa' }).tap();
  await view.locator('.fullmap').waitFor({ state: 'hidden' });
  const guide = view.locator('#tikk-coast-run');
  await guide.getByRole('button', { name: 'Marcar el comedor' }).tap();
  const marked = await frame.evaluate(() => {
    const g = window.__game, coast = g.systems.get('tikk-coast');
    return { waypoint: { ...g.navigation.waypoint }, elapsed: coast.time,
      objective: g.state.blips.some(b => b.id === 'tikk-coast-run') };
  });
  assert.ok(Number.isFinite(marked.waypoint.x), 'guide marks the comedor');
  assert.equal(marked.elapsed, 0, 'marking does not start the timer');
  assert.equal(marked.objective, false, 'marking does not accept the job');
  await frame.evaluate(() => {
    const g = window.__game, pin = g.navigation.waypoint;
    g.player.teleport({ x: pin.x + 6, y: pin.y + .15, z: pin.z });
  });
  await guide.getByRole('button', { name: 'Iniciar encargo' }).tap();
  await frame.waitForFunction(() => document.querySelector('#tikk-coast-run')?.textContent.includes('1/3'));

  // Place a distinct destination using the real touch map while the job is active.
  await view.getByRole('button', { name: 'Mapa', exact: true }).tap();
  await view.locator('.fullmap').waitFor();
  const jobMap = await view.locator('.fullmap canvas').boundingBox();
  await page.touchscreen.tap(jobMap.x + jobMap.width * .73, jobMap.y + jobMap.height * .70);
  const detour = await frame.evaluate(() => {
    const { state } = window.__game;
    const stop = state.blips.find(b => b.id === 'tikk-coast-run').position;
    const pin = state.waypoint;
    if (!pin || Math.hypot(pin.x - stop.x, pin.z - stop.z) <= 12) throw Error('The detour must differ from the stop');
    return { ...pin };
  });
  await view.getByRole('button', { name: 'Cerrar mapa' }).tap();
  await view.locator('.fullmap').waitFor({ state: 'hidden' });
  const visitStop = async leg => {
    await frame.evaluate(() => {
      const g = window.__game;
      const stop = g.state.blips.find(b => b.id === 'tikk-coast-run').position;
      g.player.teleport({ ...stop, y: stop.y + .15 });
    });
    await frame.waitForFunction(value => document.querySelector('#tikk-coast-run')?.textContent.includes(value), leg);
  };
  await visitStop('2/3');
  assert.deepEqual(await frame.evaluate(() => ({ ...window.__game.state.waypoint })), detour,
    'a deliberately selected map pin survives advancing the job');
  await view.getByRole('button', { name: 'Acciones' }).tap();
  await view.getByRole('button', { name: 'Retomar GPS del encargo', exact: true }).tap();
  const followsObjective = () => {
    const { blips, waypoint } = window.__game.state;
    const stop = blips.find(b => b.id === 'tikk-coast-run').position;
    return waypoint?.x === stop.x && waypoint?.z === stop.z;
  };
  await frame.waitForFunction(followsObjective);
  await visitStop('3/3');
  await frame.waitForFunction(followsObjective);

  await frame.evaluate(() => {
    const g = window.__game;
    g.vehicles.spawn('sedan', {
      x: g.player.position.x + 2.4, y: g.player.position.y + .1, z: g.player.position.z,
    }, g.player.heading);
  });
  await view.getByRole('button', { name: 'Subir', exact: true }).tap();
  await frame.waitForFunction(() => window.__game.player.isMounted);
  await sprint.waitFor({state:'hidden'});
  const courier = await frame.evaluate(() => {
    const g = window.__game, coast = g.systems.get('tikk-coast');
    const { position } = g.state.blips.find(b => b.id === 'tikk-coast-run');
    const original = Object.getOwnPropertyDescriptor(g.player, 'position');
    const panel = document.getElementById('tikk-coast-run');
    const waypoint = { ...g.navigation.waypoint };
    const cash = g.economy.cash;
    const place = (point) => {
      Object.defineProperty(g.player, 'position', { configurable: true, value: point });
      coast.update();
      return { cue: panel.textContent.includes('Estaciona y baja del auto'),
        active: panel.textContent.includes('3/3'), waypoint: { ...g.navigation.waypoint }, cash: g.economy.cash };
    };
    try {
      return { waypoint, cash, mounted: g.player.isMounted, arrived: place(position),
        above: place({ ...position, y: position.y + 4 }) };
    } finally {
      if (original) Object.defineProperty(g.player, 'position', original);
      else delete g.player.position;
    }
  });
  assert.equal(courier.mounted, true);
  assert.deepEqual(courier.arrived, { cue: true, active: true, waypoint: courier.waypoint, cash: courier.cash });
  assert.deepEqual(courier.above, { cue: false, active: true, waypoint: courier.waypoint, cash: courier.cash });
  await frame.evaluate(() => {
    const g = window.__game;
    window.playerHornEvents = [];
    g.events.on('vehicle:horn', ({ vehicle }) => {
      if (vehicle === g.vehicles.playerVehicle) window.playerHornEvents.push(vehicle.archetypeId);
    });
  });
  const actions = view.getByRole('button', { name:'Acciones', exact:true });
  const horn = view.getByRole('button', { name:'Bocina', exact:true });
  await actions.tap();
  await horn.tap();
  await horn.waitFor({state:'hidden'});
  assert.equal(await frame.evaluate(() => window.playerHornEvents.length), 1, 'one horn event from the mounted car');

  await frame.evaluate(() => {
    const g = window.__game;
    const car = g.vehicles.playerVehicle;
    // The Coast objective is beside a landmark and Dan's heading there is incidental.
    // Keep the real mount at that stop, but test the pedal on the same open avenue
    // used by smoke-touch-drive, where both forward and reverse have room.
    const x = -198.25, z = -773;
    const ground = g.physics.groundHeightAt(x, z);
    if (ground === null || !car) throw Error('starter avenue driving fixture unavailable');
    g.traffic?.setDensity(0);
    car.teleport({ x, y: ground + .05, z }, 0);
    window.__pedalEvents = [];
    for (const type of ['pointerdown', 'pointercancel', 'pointerup', 'lostpointercapture']) {
      addEventListener(type, event => {
        const target = event.target;
        if (window.__pedalEvents.length < 20) window.__pedalEvents.push([type,
          target instanceof Element ? target.getAttribute('class') : null,
          event.pointerType, event.pointerId]);
      }, { capture: true });
    }
  });
  const mounted = await frame.evaluate(() => {
    const p = window.__game.vehicles.playerVehicle.position;
    return [p.x, p.z];
  });
  const wheel = await view.locator('.tikk-touch-stick').boundingBox();
  assert.ok(wheel);
  const cx=wheel.x+wheel.width/2, cy=wheel.y+wheel.height/2, turnRadius=Math.max(20,wheel.width*.36);
  const turn=offset=>({x:cx+offset,y:cy,id:7});
  await touch('touchStart',[turn(0)]);
  await touch('touchMove',[turn(turnRadius*.52)]);
  await frame.waitForFunction(()=>{
    const g=window.__game, c=g.vehicles.playerVehicle.controls;
    return g.input.touchVehicleSteer>.3&&g.input.touchVehicleSteer<.6&&c.steer>.3&&c.steer<.6;
  });
  await touch('touchMove',[turn(turnRadius+7)]);
  await frame.waitForFunction(()=>window.__game.vehicles.playerVehicle.controls.steer>.98);
  await touch('touchMove',[turn(-turnRadius*.52)]);
  await frame.waitForFunction(()=>window.__game.vehicles.playerVehicle.controls.steer<-.3);
  await touch('touchEnd',[]);
  await frame.waitForFunction(()=>{
    const g=window.__game;
    return g.input.touchVehicleSteer===null&&g.vehicles.playerVehicle.controls.steer===0;
  });
  const gasControl = view.getByRole('button', { name: 'Acelerar', exact: true });
  const pedal = await gasControl.boundingBox();
  assert.ok(pedal);
  const brake = await view.getByRole('button', { name: 'Freno / Reversa', exact: true }).boundingBox();
  assert.ok(brake);
  const center = (box, id) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2, id });
  const gasFinger = center(pedal, 1);
  const waitPedals = labels => frame.waitForFunction(expected => {
    const active = [...document.querySelectorAll('#tikk-touch .tikk-touch-pedal.is-engaged')];
    return active.map(button => button.textContent.trim()).sort().join('|') === expected.sort().join('|') &&
      active.every(button => getComputedStyle(button).boxShadow.includes('rgb(255, 240, 174)'));
  }, labels);
  // Reproduce same-frame mixed input: a keyboard-style activation queued just
  // before a real touch reaches the pedal must still give brake priority.
  await gasControl.evaluate(el => {
    window.mixedPedal = null;
    el.addEventListener('pointerdown', e => {
      if (!e.isTrusted || e.pointerType !== 'touch') return;
      [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Freno / Reversa').click();
    }, { capture: true, once: true });
    el.addEventListener('pointerdown', () => {
      const input = window.__game.input;
      window.mixedPedal = { gas: input.isDown('KeyW'), brake: input.isDown('KeyS') };
    }, { once: true });
  });
  await touch('touchStart', [gasFinger]);
  assert.deepEqual(await frame.evaluate(() => window.mixedPedal), { gas: false, brake: true });
  await touch('touchEnd', []);
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyS'));
  // A pending keyboard-style tap of the same pedal must transfer ownership to
  // the finger and survive frame cleanup until that finger releases.
  await gasControl.evaluate(el => el.addEventListener('pointerdown', e => {
    if (e.isTrusted && e.pointerType === 'touch') el.click();
  }, { capture: true, once: true }));
  const hitGas = await gasControl.evaluate(el => {
    const box = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  });
  assert.equal(hitGas, true, 'accelerator center receives pointer events');
  await touch('touchStart', [gasFinger]);
  try {
    await frame.waitForFunction(() => window.__game.input.isDown('KeyW'), null, { timeout: 3500 });
    await frame.waitForFunction(([x, z]) => {
      const p = window.__game.vehicles.playerVehicle?.position;
      return p && Math.hypot(p.x - x, p.z - z) > .35;
    }, mounted);
  } catch (err) {
    const snapshot = await frame.evaluate(() => {
      const g = window.__game, car = g.vehicles.playerVehicle;
      const p = car?.position;
      return {
        events: window.__pedalEvents, blocked: g.input.isBlocked, accelerator: g.input.isDown('KeyW'),
        brake: g.input.isDown('KeyS'), mounted: g.player.isMounted, throttle: car?.controls.throttle,
        vehicleBrake: car?.controls.brake, forwardSpeed: car?.state.forwardSpeed,
        position: p && [p.x, p.y, p.z], heading: car?.heading,
      };
    });
    throw new Error(`Held accelerator failed from ${JSON.stringify(mounted)}: ${JSON.stringify(snapshot)}`, { cause: err });
  }
  await waitPedals(['Acelerar']);
  // A different finger can apply the handbrake without dropping the held accelerator.
  const handbrake = await view.getByRole('button', { name: 'Freno de mano', exact: true }).boundingBox();
  assert.ok(handbrake);
  await touch('touchStart', [gasFinger, center(handbrake, 3)]);
  await frame.waitForFunction(() => {
    const g = window.__game;
    return g.input.isDown('KeyW') && g.input.isDown('Space') && g.vehicles.playerVehicle.controls.handbrake;
  }, null, { timeout: 3500 });
  await waitPedals(['Acelerar', 'Freno de mano']);
  await touch('touchCancel', []);
  await frame.waitForFunction(() => {
    const g = window.__game;
    return !g.input.isDown('KeyW') && !g.input.isDown('Space') && !g.vehicles.playerVehicle.controls.handbrake;
  }, null, { timeout: 3500 });
  await waitPedals([]);
  await touch('touchStart', [gasFinger]);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyW'));
  await waitPedals(['Acelerar']);
  // Seed a small forward roll at the real touch event, then monitor the mounted
  // sedan's real fixed-step handling through brake → stopped dwell → reverse.
  await view.getByRole('button', { name: 'Freno / Reversa', exact: true }).evaluate(control => {
    control.addEventListener('pointerdown', event => {
      if (!event.isTrusted) throw new Error('Expected native brake touch');
      const g=window.__game, car=g.vehicles.playerVehicle, y=car.body.linvel().y;
      car.body.setLinvel({x:1.6*Math.sin(car.heading),y,z:1.6*Math.cos(car.heading)},true);
      const fixed=car.fixedUpdate, samples=[];
      car.fixedUpdate=function(dt) {
        fixed.call(this,dt);
        if (this.controls.brake > 0) samples.push({speed:this.hs.vf, dwell:this.hs.reverseDwell??0});
      };
      window.tikkBrakeSamples=()=>{car.fixedUpdate=fixed;return samples};
    },{capture:true,once:true});
  });
  // The brake must take over even while the accelerator finger remains down.
  await touch('touchStart', [gasFinger, center(brake, 2)]);
  await frame.waitForFunction(() => {
    const g = window.__game;
    return g.input.isDown('KeyS') && !g.input.isDown('KeyW');
  }, null, { timeout: 3500 });
  await waitPedals(['Freno / Reversa']);
  await frame.evaluate(() => {
    const input = window.__game.input;
    const hold = input.hold;
    let gasDuringBrake = false, keyboardClick = false;
    const gas = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Acelerar');
    gas.addEventListener('click', e => { keyboardClick = e.isTrusted && e.detail === 0; }, {capture:true,once:true});
    input.hold = function (code, ...args) {
      if (code === 'KeyW') gasDuringBrake = true;
      return hold.call(this, code, ...args);
    };
    window.inspectBrakePriority = () => {
      input.hold = hold;
      return { keyboardClick, gasDuringBrake, brakeStillDown: input.isDown('KeyS') };
    };
  });
  await gasControl.press('Enter');
  assert.deepEqual(await frame.evaluate(() => window.inspectBrakePriority()), {
    keyboardClick: true, gasDuringBrake: false, brakeStillDown: true,
  }, 'keyboard acceleration cannot override a held touch brake');
  await frame.waitForFunction(() => window.__game.vehicles.playerVehicle.state.forwardSpeed < -.35);
  const transition=await frame.evaluate(()=>window.tikkBrakeSamples());
  const neutral=transition.filter(s=>Math.abs(s.speed)<.025&&s.dwell>0);
  const firstReverse=transition.findIndex(s=>s.speed<-.06);
  assert.ok(transition.some(s=>s.speed>.25) && neutral.length>=6 && firstReverse>transition.indexOf(neutral[0]) &&
    transition[firstReverse].dwell===0,JSON.stringify(transition.slice(0,45)));
  await touch('touchEnd', []);
  await waitPedals([]);
  await frame.waitForFunction(() => {
    const i = window.__game.input;
    return !i.isDown('KeyW') && !i.isDown('KeyS');
  });
  await touch('touchStart', [gasFinger]);
  await frame.waitForFunction(() => window.__game.input.isDown('KeyW'));
  await touch('touchEnd', []);
  await frame.waitForFunction(() => !window.__game.input.isDown('KeyW'));
  const exit = view.getByRole('button', { name: 'Bajar', exact: true });
  const exitHint = view.locator('.tikk-touch-vehicle-hint');
  // Control just the speed input to the UI guard; the final tap dismounts normally.
  await frame.evaluate(() => {
    const state = window.__game.vehicles.playerVehicle.state;
    const descriptor = Object.getOwnPropertyDescriptor(state, 'speedMs');
    window.testExitSpeed = { value: 12, restore: () => Object.defineProperty(state, 'speedMs', descriptor) };
    Object.defineProperty(state, 'speedMs', { configurable: true, get: () => window.testExitSpeed.value, set() {} });
  });
  try {
    await exit.tap();
    await exitHint.filter({ hasText: /^Frena para bajar$/ }).waitFor();
    await frame.evaluate(() => { window.testExitSpeed.value = 0; });
    await exitHint.filter({ hasText: /^Ya puedes bajar · toca Bajar$/ }).waitFor();
    assert.equal(await frame.evaluate(() => window.__game.player.isMounted), true, 'slowing never exits automatically');
  } finally {
    await frame.evaluate(() => {
      window.testExitSpeed.restore();
      delete window.testExitSpeed;
    });
  }
  await exit.tap();
  await frame.waitForFunction(() => !window.__game.player.isMounted &&
    document.querySelector('.tikk-touch-vehicle-hint')?.textContent === '');
  await actions.tap();
  assert.equal(await horn.count(), 0, 'horn is unavailable on foot');
  assert.equal(await frame.evaluate(() => window.playerHornEvents.length), 1);
  await view.getByRole('button', { name: 'Pausa', exact: true }).tap();
  await frame.waitForFunction(() => window.__game.ui.isPaused);
  assert.deepEqual(fatal, []);
  await phone.close();

  const desktop = await browser.newPage();
  await desktop.addInitScript(() => {
    Object.defineProperty(window, '__game', { configurable: true, set(game) {
      Object.defineProperty(window, '__game', { value: game, configurable: true });
      game.renderer.render = () => {};
    } });
  });
  await desktop.goto(new URL('aventura-demo/leonida/?world=offline', base).href, { waitUntil: 'domcontentloaded' });
  await desktop.waitForFunction(ready);
  assert.equal(await desktop.locator('#tikk-touch').isVisible(), false);
  console.log('Touch smoke (iPhone 11 emulation): walk/look multitouch, native sprint + jump and touch cancellation, map/GPS detour retained across coastal checkpoint, enter/drive/exit vehicle, handbrake and accelerator can be held together; service brake overrides accelerator and reaches reverse, pause; desktop overlay stays hidden.');
} finally {
  await browser.close();
}
