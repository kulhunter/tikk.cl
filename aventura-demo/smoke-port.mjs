import assert from 'node:assert/strict';
import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';

// Serve the built repo root with python -m http.server. Override the origin or
// Chromium binary when running in a container.
const url = process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
const ids = ['waffle_hut', 'store_gellhorn', 'gas_station'];
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 540 } });
  // Keep simulation at full speed on headless CI without rasterizing the whole city on CPU.
  await page.addInitScript(() => {
    Object.defineProperty(window, '__game', {
      configurable: true,
      set(g) {
        Object.defineProperty(window, '__game', { value: g, configurable: true });
        g.renderer.actualRender = g.renderer.render;
        g.renderer.render = () => {};
      },
    });
  });
  const fatal = [];
  page.on('pageerror', (error) => fatal.push(error.message));
  page.on('console', (event) => {
    if (/\[system:tikk-port\]/.test(event.text()) && event.type() === 'error') fatal.push(event.text());
  });
  const frameView = page.frameLocator('#world');
  const frame = () => page.frames().find((f) => f.url().includes('/aventura-demo/leonida/'));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await frameView.getByRole('button', { name: 'Jugar como Dan' }).click({ timeout: 60000 });
  const gFrame = frame();
  await gFrame.waitForFunction(() => window.__GAME_READY__ === true);
  const state = await gFrame.evaluate((ids) => {
    const g = window.__game;
    const root = g.worldRoot.getObjectByName('tikk-port-fronts');
    const nav = g.world.roadGraph;
    const nodes = ids.map(id => nav.nearestNode(g.world.landmarks.byId(id).door).id);
    return {
      fronts: root?.children.length,
      coatings: ids.map(id => {
        const facade = root.getObjectByName('tikk-port-facade:' + id);
        const faces = facade.children.filter(mesh => mesh.name === 'tikk-port-coating');
        const texture = faces[0].material.map;
        const canvas = texture.image;
        const pixels = canvas.getContext('2d').getImageData(0, 40, canvas.width, 36).data;
        const tones = new Set();
        for (let i = 0; i < pixels.length; i += 4) tones.add(pixels[i]);
        return { width: canvas.width, height: canvas.height, tones: tones.size,
          shared: faces.every(mesh => mesh.material.map === texture) };
      }),
      signs: ids.map(id => {
        const sign = root.getObjectByName('tikk-port-sign:' + id);
        const {map, emissiveMap} = sign.material;
        const {width, height} = map.image;
        const {data} = map.image.getContext('2d').getImageData(40, 42, 118, 108);
        let ink = 0;
        const rows = [];
        for (let y = 0; y < 108; y++) {
          let row = 0;
          for (let x = 0; x < 118; x++) if (data[(y * 118 + x) * 4] > 160) row++;
          ink += row;
          rows.push(row);
        }
        return {width,height,shared:map === emissiveMap,ink,rows:rows.join(',')};
      }),
      roads: nodes.slice(1).every((to, i) => nav.astar(nodes[i], to)?.length > 0),
      labels: g.state.blips.filter((b) => ids.some((id) => b.id === 'tikk-port:' + id)).map((b) => b.label),
    };
  }, ids);
  assert.equal(state.fronts, 3);
  assert.ok(state.coatings.every(c => c.width === 512 && c.height === 128 && c.shared && c.tones > 12),
    'facade weathering is baked into each shared original-size texture');
  // Render one isolated facade from the real game with identical materials and
  // transforms, first as batches and then as separate meshes (the old path).
  const trimProof = await gFrame.evaluate(() => {
    const g = window.__game, renderer = g.renderer;
    const source = g.worldRoot.getObjectByName('tikk-port-facade:waffle_hut');
    const scene = new g.scene.constructor();
    const facade = source.clone();
    facade.position.set(0, 0, 0);
    facade.rotation.set(0, 0, 0);
    facade.visible = true;
    // Count the whole facade, not changes in per-piece culling.
    facade.traverse(object => { object.frustumCulled = false; });
    scene.add(facade);
    const camera = g.viewCamera.clone();
    camera.position.set(0, 2, 55);
    camera.lookAt(0, 2, 0);
    camera.updateMatrixWorld(true);
    const draw = () => {
      renderer.info.reset();
      renderer.actualRender.call(renderer, scene, camera);
      const {calls, triangles} = renderer.info.render;
      return { calls, triangles };
    };
    const batches = facade.children.filter(m => m.name === 'tikk-port-trim-batch');
    const batched = draw();
    const matrix = new facade.matrix.constructor();
    const Mesh = facade.getObjectByName('tikk-port-coating').constructor;
    let saved = 0;
    for (const batch of batches) {
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, matrix);
        const mesh = new Mesh(batch.geometry, batch.material);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(matrix);
        facade.add(mesh);
      }
      saved += batch.count - 1;
      facade.remove(batch);
      batch.dispose();
    }
    const separate = draw();
    return { batched, separate, saved, gl: renderer.getContext().getError() };
  });
  assert.ok(trimProof.saved >= 6 && trimProof.batched.calls > 0, 'facade renders multiple shared trim parts');
  assert.equal(trimProof.separate.calls - trimProof.batched.calls, trimProof.saved);
  assert.equal(trimProof.separate.triangles, trimProof.batched.triangles);
  assert.equal(trimProof.gl, 0);
  console.log('PASS facade draw calls (separate → batched):', trimProof.separate.calls, '→', trimProof.batched.calls);
  assert.ok(state.signs.every(s => s.width === 768 && s.height === 192 && s.shared && s.ink > 180),
    'pictograms use the original diffuse/emissive texture');
  assert.equal(new Set(state.signs.map(s => s.rows)).size, 3, 'each port emblem has a different silhouette');
  assert.ok(state.roads, 'all three places are linked by the road graph');
  assert.ok(state.labels.every((l) => l.includes('Por descubrir')));
  assert.equal(state.labels.length, 3, 'each location has exactly one map pin');
  const liveStatus = frameView.locator('#tikk-port-discovery-status');
  assert.equal(await liveStatus.textContent(), '');
  assert.deepEqual(await liveStatus.evaluate(el => {
    window.portAnnouncements = [];
    new MutationObserver(() => window.portAnnouncements.push(el.textContent))
      .observe(el, { childList: true, characterData: true, subtree: true });
    return [el.getAttribute('role'), el.getAttribute('aria-live'), el.getAttribute('aria-atomic'),
      el.closest('[hidden], [aria-hidden="true"]') === null, getComputedStyle(el).visibility];
  }), ['status', 'polite', 'true', true, 'visible']);
  const behind = await gFrame.evaluate(ids => {
    const g = window.__game;
    const port = g.systems.get('tikk-port');
    const ownPosition = Object.getOwnPropertyDescriptor(g.player, 'position');
    const banner = document.getElementById('tikk-port-discoveries');
    const hint = [];
    try {
      for (const id of ids) {
        const { door, doorHeading } = g.world.landmarks.byId(id);
        // Use the real entrance geometry, but avoid Rapier pushing Dan out of the wall.
        const p = { x: door.x - 2 * Math.sin(doorHeading), y: door.y, z: door.z - 2 * Math.cos(doorHeading) };
        Object.defineProperty(g.player, 'position', { value: p, configurable: true });
        port.update();
        hint.push(banner.hidden ? null : banner.textContent);
        if (g.state.prompts.some(p=>p.key==='KeyU')) throw Error('Shift action is not available behind the frontage');
        Object.defineProperty(g.player, 'position', { value: {...p, y:p.y+12}, configurable:true });
        port.update();
        if (!banner.hidden) throw Error('Entrance hint must disappear at a different level');
      }
      return {
        hint,
        readAvailable: g.state.prompts.some(p => p.key === 'KeyU'),
        status: document.getElementById('tikk-port-discovery-status').textContent,
        visited: port.serialize(),
        blocked: g.input.isBlocked,
        playing: g.player.isAlive && !g.player.isMounted && !g.ui.isModal && !g.state.interior,
      };
    } finally {
      if (ownPosition) Object.defineProperty(g.player, 'position', ownPosition);
      else delete g.player.position;
    }
  }, ids);
  assert.deepEqual(behind, {
    hint: ids.map(() => 'La entrada está del lado de la calle.'), readAvailable:false, status: '',
    visited: [], blocked: false, playing: true,
  },
    'standing behind a facade does not count as visiting the entrance from the street');
  const parked = await gFrame.evaluate(() => {
    const g = window.__game, port = g.systems.get('tikk-port'), player = g.player;
    const original = player.position.clone();
    const existingVehicle = g.state.vehicle;
    const own = Object.getOwnPropertyDescriptor(player, 'position');
    const root = document.documentElement;
    const touch = root.classList.contains('tikk-touch-mode');
    const {door, doorHeading} = g.world.landmarks.byId('waffle_hut');
    const banner = document.getElementById('tikk-port-discoveries');
    const car = g.vehicles.spawn('sedan', {x:original.x + 4, y:original.y + .1, z:original.z}, 0);
    if (!car) throw Error('Missing mounted hint fixture');
    const check = (offset, speed, elevation=0) => {
      const position = {x:door.x + offset * Math.sin(doorHeading), y:door.y + elevation,
        z:door.z + offset * Math.cos(doorHeading)};
      Object.defineProperty(player, 'position', {value:position, configurable:true});
      g.state.vehicle = {speedKmh:speed};
      port.update();
      return banner.hidden ? null : banner.textContent;
    };
    try {
      player.mount(car, 0);
      if (!player.isMounted) throw Error('Mount required to test the visit hint');
      root.classList.remove('tikk-touch-mode');
      const desktop = check(3, 0);
      root.classList.add('tikk-touch-mode');
      const phone = check(3, 0);
      return {desktop, phone, reverse:check(3, -8), moving:check(3, 8),
        behind:check(-3, 0), above:check(3, 0, 8), visited:port.serialize(),
        announcement:document.getElementById('tikk-port-discovery-status').textContent};
    } finally {
      root.classList.toggle('tikk-touch-mode', touch);
      if (own) Object.defineProperty(player, 'position', own);
      else delete player.position;
      player.dismount(original);
      g.vehicles.despawn(car);
      g.state.vehicle = existingVehicle;
    }
  });
  assert.deepEqual(parked, {
    desktop:'Pulsa F para bajar y acércate a la entrada para registrar la visita.',
    phone:'Pulsa Bajar y acércate a la entrada para registrar la visita.',
    reverse:null, moving:null, behind:null, above:null, visited:[], announcement:'',
  }, 'only a stationary approach on the storefront side gives the exit hint, not a visit');
  const portList = frameView.locator('.tikk-port-map-places');
  const nextPlace = portList.getByRole('button', {name:'Marcar próximo lugar', exact:true});
  const currentPin = () => gFrame.evaluate(() => ({...window.__game.navigation.waypoint}));
  const cash = () => frame().evaluate(() => window.__game.economy.cash);
  const initialCash = await cash();
  for (const [index, id] of ids.entries()) {
    // Arrival at the previous entrance can legitimately clear its GPS pin on the next frame.
    // Use a deliberately distant manual destination for each non-interference assertion.
    const before = await gFrame.evaluate(() => {
      const g = window.__game;
      const p = g.player.position;
      const pin = {x:p.x + 45, y:p.y, z:p.z + 38};
      g.navigation.setWaypoint(pin);
      return pin;
    });
    assert.deepEqual(await currentPin(), before);
    const expected = await gFrame.evaluate(remaining => {
      const g = window.__game, p = g.player.position;
      const doors = remaining.map(id => g.world.landmarks.byId(id).door);
      const distances = doors.map(d => Math.hypot(p.x - d.x, p.z - d.z));
      const nearest = remaining[distances.indexOf(Math.min(...distances))];
      return g.state.blips.find(b => b.id === 'tikk-port:' + nearest).position;
    }, ids.slice(index));
    await frameView.locator('#game').press('m');
    const summary = portList.getByRole('button', {name:'Lugares del puerto', exact:true});
    await summary.press('Enter');
    await nextPlace.waitFor();
    assert.deepEqual(await currentPin(), before, 'opening suggestions must not replace the current pin');
    await nextPlace.press('Enter');
    assert.deepEqual(await currentPin(), expected, 'select the closest entrance not yet visited');
    assert.equal(await summary.getAttribute('aria-expanded'), 'false');
    await frameView.locator('#game').press('m');
    await frameView.locator('.fullmap').waitFor({state:'hidden'});
    const arrival = await gFrame.evaluate(({id, remaining}) => {
      const g = window.__game;
      const {door, doorHeading} = g.world.landmarks.byId(id);
      const x = door.x + Math.sin(doorHeading) * 2;
      const z = door.z + Math.cos(doorHeading) * 2;
      // The previous marker can expire on arrival; this deliberately different one cannot.
      const manualPin = {x:x+60, y:door.y, z:z+43};
      g.navigation.setWaypoint(manualPin);
      g.player.teleport({x, y:door.y, z});
      g.time.setHour(id === 'waffle_hut' ? 13 : 22);
      const distances = remaining.map(next => {
        const d = g.world.landmarks.byId(next).door;
        return Math.hypot(x-d.x, z-d.z);
      });
      return {manualPin, nearest:remaining[distances.indexOf(Math.min(...distances))] ?? null};
    }, {id, remaining:ids.slice(index+1)});
    await gFrame.waitForFunction((n) => (
      document.querySelector('#tikk-port-discoveries')?.textContent.includes(n + '/3')
    ), index + 1, { timeout: 10000 });
    const names = {waffle_hut:'Comedor El Faro', store_gellhorn:'Almacén La Dársena', gas_station:'Estación Marea'};
    const notice = await liveStatus.textContent();
    assert.deepEqual(await currentPin(), arrival.manualPin, 'discovering an entrance must not reroute a manual destination');
    if (arrival.nearest) assert.ok(notice.endsWith('Siguiente sugerido: ' + names[arrival.nearest] + '. Márcalo en el mapa.'));
    else assert.ok(!notice.includes('Siguiente sugerido:'), 'no next entrance is suggested after the third visit');
    if(index===0){
      await gFrame.waitForFunction(()=>window.__game.state.prompts.some(p=>p.key==='KeyU'&&p.text==='Leer turno: Comedor El Faro'));
      await frameView.locator('#game').press('u');
      await frameView.getByText(/^Comedor El Faro · (En su puesto|En camino al puesto|Fuera del puesto|Turno sin confirmar)$/).waitFor();
    }
    assert.equal(await cash(), initialCash + (index === ids.length - 1 ? 60 : 0),
      'the reward is credited only on the final new entrance');
  }
  const banner = frameView.locator('#tikk-port-discoveries');
  assert.match(await banner.textContent(), /Recorrido completo · Bono del puerto \+\$60/);
  assert.equal(await banner.getAttribute('aria-hidden'), 'true');
  assert.equal(await liveStatus.textContent(), await banner.textContent());
  const announcements = await gFrame.evaluate(() => window.portAnnouncements);
  assert.equal(announcements.length, 3, 'one announcement per real discovery');
  for (let i = 0; i < announcements.length; i++) assert.match(announcements[i], new RegExp(`${i + 1}/3`));

  const saved = await gFrame.evaluate(() => JSON.parse(localStorage.getItem('leonida.save.main')));
  assert.deepEqual(saved.systems['tikk-port'], ids);
  const repainted = await gFrame.evaluate(() => {
    const root = window.__game.worldRoot.getObjectByName('tikk-port-fronts');
    return Math.max(...root.children.flatMap((front) => front.children
      .map((item) => item.material?.emissiveIntensity ?? 0)));
  });
  assert.ok(repainted > 2, 'facade lamps brighten after dark');

  if (process.env.TIKK_PORT_SCREENSHOT) {
    await gFrame.evaluate(() => {
      const g = window.__game;
      const place = g.world.landmarks.byId('waffle_hut');
      const point = place.door;
      g.player.teleport(point);
      g.time.setHour(18.75);
      g.viewCamera.position.set(place.position.x + 3, 2.3, point.z + 10);
      g.viewCamera.lookAt(place.position.x, 2.0, point.z);
      g.viewCamera.fov = 59;
      g.viewCamera.updateProjectionMatrix();
      g.renderer.shadowMap.enabled = false;
      document.getElementById('ui').style.visibility = 'hidden';
      document.getElementById('tikk-autonomous-world')?.remove();
      // Decouple the render camera for the screenshot from the game camera simulation.
      const cam = g.viewCamera.clone();
      g.renderer.render = () => g.renderer.actualRender(g.scene, cam);
    });
    await page.screenshot({ path: process.env.TIKK_PORT_SCREENSHOT, timeout: 20000 });
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await frameView.getByRole('button', { name: 'Continuar' }).click({ timeout: 60000 });
  await frame().waitForFunction((ids) => {
    const g = window.__game;
    return g?.state.blips.filter((b) => ids.some((id) => b.id === 'tikk-port:' + id) && b.label.endsWith('✓')).length === 3;
  }, ids, { timeout: 10000 });

  assert.equal(await liveStatus.textContent(), '', 'saved visits are not announced again');
  assert.equal(await cash(), initialCash + 60, 'the previously earned bonus survives reload');
  const repeatedCash = await frame().evaluate(ids => {
    const g = window.__game, port = g.systems.get('tikk-port');
    const own = Object.getOwnPropertyDescriptor(g.player, 'position');
    try {
      for (const id of ids) {
        const {door, doorHeading} = g.world.landmarks.byId(id);
        const p = {x:door.x + 2*Math.sin(doorHeading), y:door.y, z:door.z + 2*Math.cos(doorHeading)};
        Object.defineProperty(g.player, 'position', {value:p, configurable:true});
        port.update();
      }
      return g.economy.cash;
    } finally {
      if (own) Object.defineProperty(g.player, 'position', own);
      else delete g.player.position;
    }
  }, ids);
  assert.equal(repeatedCash, initialCash + 60, 'revisiting the entrances cannot earn the bonus again');
  assert.equal(await liveStatus.textContent(), '', 'revisits do not produce another completion notice');
  await frameView.locator('#game').press('m');
  const list = frameView.locator('.tikk-port-map-places');
  await list.locator('.tikk-port-map-progress').getByText('3/3 visitados', { exact: true }).waitFor();
  await list.getByRole('button', { name: 'Lugares del puerto', exact: true }).press('Enter');
  assert.equal(await list.getByRole('button', {name:'Marcar próximo lugar', exact:true}).count(), 0,
    'completed route does not offer another unvisited place');
  assert.deepEqual(await list.locator('.tikk-port-map-visit').allTextContents(), ['✓ Visitado','✓ Visitado','✓ Visitado']);

  await frameView.locator('#game').press('m');
  await frameView.locator('.fullmap').waitFor({state:'hidden'});
  const door = await frame().evaluate(() => {
    const g = window.__game, {door, doorHeading} = g.world.landmarks.byId('waffle_hut');
    const p = {x:door.x + 8*Math.sin(doorHeading), y:door.y, z:door.z + 8*Math.cos(doorHeading)};
    g.player.teleport(p);
    return p;
  });
  const cloth = () => frame().evaluate(() => {
    const mesh = window.__game.worldRoot.getObjectByName('tikk-port-pennant:waffle_hut');
    return {visible:mesh.visible,x:mesh.rotation.x,z:mesh.rotation.z};
  });
  await frame().waitForFunction(() => window.__game.worldRoot.getObjectByName('tikk-port-pennant:waffle_hut')?.visible);
  const initialSway = await cloth();
  await frame().waitForFunction((x) => Math.abs(window.__game.worldRoot.getObjectByName('tikk-port-pennant:waffle_hut').rotation.x-x)>.025, initialSway.x);
  const fan = () => frame().evaluate(() => {
    const mesh = window.__game.worldRoot.getObjectByName('tikk-port-fan:waffle_hut');
    const spot = window.__game.systems.get('tikk-port').spots.find(s => s.data.id === 'waffle_hut');
    return {visible:mesh.visible, rotation:mesh.rotation.z, speed:spot.fanSpeed};
  });
  await frame().evaluate(() => {
    const port = window.__game.systems.get('tikk-port');
    const spot = port.spots.find(s => s.data.id === 'waffle_hut');
    window.restoreFanStaff = () => { spot.staffed = null; port.staffCheckLeft = 0; delete window.restoreFanStaff; };
    port.staffCheckLeft = 30;
    spot.staffed = true;
  });
  try {
    const initial = await fan();
    assert.equal(initial.visible,true);
    await frame().waitForFunction(angle => Math.abs(window.__game.worldRoot.getObjectByName('tikk-port-fan:waffle_hut').rotation.z - angle) > .2, initial.rotation);
    await frame().waitForFunction(() => window.__game.systems.get('tikk-port').spots.find(s => s.data.id === 'waffle_hut').fanSpeed === 8);
    const leaving = await frame().evaluate(() => {
      const g = window.__game, port = g.systems.get('tikk-port');
      const spot = port.spots.find(s => s.data.id === 'waffle_hut');
      spot.staffed = false;
      return spot.fan.rotation.z;
    });
    await frame().waitForFunction(() => window.__game.systems.get('tikk-port').spots.find(s => s.data.id === 'waffle_hut').fanSpeed === 0);
    const coasted = await fan();
    assert.ok(Math.abs(coasted.rotation - leaving) > .2, 'the blades visibly coast after the cook leaves');
    assert.deepEqual(await fan(), coasted, 'the extractor remains stopped after coasting');
    await frame().evaluate(() => { window.__game.systems.get('tikk-port').spots.find(s => s.data.id === 'waffle_hut').staffed = true; });
    await frame().waitForFunction(() => window.__game.systems.get('tikk-port').spots.find(s => s.data.id === 'waffle_hut').fanSpeed > 0);
    await page.emulateMedia({reducedMotion:'reduce'});
    await frame().waitForFunction(() => window.__game.worldRoot.getObjectByName('tikk-port-fan:waffle_hut').rotation.z === 0);
    assert.deepEqual(await fan(), {visible:true,rotation:0,speed:0}, 'Reduced Motion keeps the extractor visible and static');
  } finally {
    await frame().evaluate(() => window.restoreFanStaff());
  }
  await frame().waitForFunction(() => window.__game.worldRoot.getObjectByName('tikk-port-pennant:waffle_hut').rotation.x===-.08);
  assert.deepEqual(await cloth(), {visible:true,x:-.08,z:0}, 'Reduced Motion leaves the pennant present and still');
  const shutter = await frame().evaluate(() => {
    const g = window.__game, port = g.systems.get('tikk-port');
    const spot = port.spots.find(spot => spot.data.id === 'waffle_hut');
    const saved = { check: port.staffCheckLeft, staffed: spot.staffed, amount: spot.shutterAmount };
    const mesh = spot.shutter;
    const read = () => ({visible:mesh.visible, height:mesh.scale.y, top:mesh.position.y+mesh.scale.y/2});
    // Force only the staffing sample, leaving geometry updates in the real scene.
    // Reduced Motion was enabled above: the shutter should use the settled pose.
    try {
      port.staffCheckLeft = 20;
      spot.staffed = false;
      port.update();
      const closed = read();
      spot.staffed = true;
      port.update();
      const open = read();
      spot.staffed = null;
      port.update();
      const unknown = read();
      return {closed,open,unknown};
    } finally {
      spot.staffed = saved.staffed;
      spot.shutterAmount = saved.amount;
      port.staffCheckLeft = saved.check;
      port.update();
    }
  });
  assert.equal(shutter.closed.visible, true, 'unattended service window is covered');
  assert.ok(Math.abs(shutter.closed.height-1.33)<1e-5 && Math.abs(shutter.closed.top-1.945)<1e-5);
  assert.equal(shutter.open.visible, false, 'staffed service window is uncovered');
  assert.equal(shutter.unknown.visible, false, 'unavailable staffing data does not close a window');
  const mareaWorkLens = await frame().evaluate(() => {
    const g = window.__game, port = g.systems.get('tikk-port');
    const spot = port.spots.find(s=>s.data.id === 'gas_station');
    const lens = spot.root.getObjectByName('tikk-marea-work-lens');
    const shell = Object.getOwnPropertyDescriptor(g.player, 'position');
    const night = Object.getOwnPropertyDescriptor(g.world, 'night01');
    const original = {staffed:spot.staffed, check:port.staffCheckLeft};
    const check = (staffed, darkness, distant=false) => {
      spot.staffed = staffed;
      port.staffCheckLeft = 20;
      Object.defineProperty(g.world, 'night01', {configurable:true,value:darkness});
      const p = {x:spot.door.x+(distant?400:11),y:spot.door.y,z:spot.door.z};
      Object.defineProperty(g.player, 'position', {configurable:true,value:p});
      port.update();
      return lens.material.emissiveIntensity;
    };
    try {
      return [check(true,.9),check(false,.9),check(null,.9),check(true,.1),check(true,.9,true)];
    } finally {
      if (shell) Object.defineProperty(g.player,'position',shell); else delete g.player.position;
      if (night) Object.defineProperty(g.world,'night01',night); else delete g.world.night01;
      spot.staffed = original.staffed;
      port.staffCheckLeft = original.check;
      port.update();
    }
  });
  assert.deepEqual(mareaWorkLens, [2.8,0,0,0,0], 'Marea work lens needs a known attendant and darkness nearby');
  const water = () => frame().evaluate(() => {
    const g=window.__game, port=g.systems.get('tikk-port');
    return { health:g.player.health, cooldown:port.waterCooldown, offer:g.state.prompts.find(p=>p.key==='KeyO')?.text ?? null };
  });
  const { fullHealth, startingArmor }=await frame().evaluate(()=>{
    const player=window.__game.player;
    player.heal(1000);
    return {fullHealth:player.health,startingArmor:player.armor};
  });
  const refreshService=({staffed, side, injured})=>frame().evaluate(({staffed, side, injured, fullHealth})=>{
    const g=window.__game, port=g.systems.get('tikk-port');
    const spot=port.spots.find(({data})=>data.id==='waffle_hut');
    port.staffCheckLeft=20;
    spot.staffed=staffed;
    g.player.teleport({x:spot.door.x + side*spot.outwardX,y:spot.door.y,z:spot.door.z + side*spot.outwardZ},undefined,false);
    g.player.heal(fullHealth);
    // Stock Dan starts with full armor and absorbs half of every hit, even fall
    // damage. A 56-point hit leaves at least 28 missing health at any armor level.
    if (injured) g.player.applyDamage({amount:56,type:'fall'});
    port.update();
    return g.state.prompts.find(p=>p.key==='KeyO')?.text ?? null;
  },{staffed,side,injured,fullHealth});
  assert.equal(await refreshService({staffed:true,side:1.8,injured:false}),null,'no water shortcut at full health');
  assert.equal(await refreshService({staffed:false,side:1.8,injured:true}),null,'closed service is unavailable');
  assert.equal(await refreshService({staffed:true,side:-1.05,injured:true}),null,'service is unavailable from behind the counter');
  assert.equal(await refreshService({staffed:true,side:1.8,injured:true}),'Pedir agua en El Faro');
  // Keep the player at the eligible sampled stance. An unrelated solid curb,
  // resident, or door collider must not shove the fixture out before the key arrives.
  await frame().evaluate(()=>{
    const g=window.__game, player=g.player, stance=player.position.clone();
    Object.defineProperty(player,'position',{configurable:true,value:stance});
    window.addEventListener('keydown',e=>{
      window.portWaterKey={code:e.code,trusted:e.isTrusted,edge:g.input.wasPressed('KeyO')};
    },{once:true});
  });
  try {
    const injured=(await water()).health;
    assert.ok(fullHealth-injured>=20,JSON.stringify({fullHealth,injured,startingArmor}));
    await frameView.locator('#game').press('o');
    assert.deepEqual(await frame().evaluate(()=>window.portWaterKey),{code:'KeyO',trusted:true,edge:true});
    await frame().waitForFunction(()=>window.__game.systems.get('tikk-port').waterCooldown>0,null,{timeout:3500})
      .catch(async err=>{throw new Error('El Faro rejected native water request: '+JSON.stringify(await water()),{cause:err});});
    const recovered=await water();
    assert.equal(recovered.health,injured+20,'the accepted request recovers exactly 20 health');
    assert.ok(recovered.cooldown>55 && recovered.offer===null,JSON.stringify(recovered));
    await frameView.locator('#game').press('o');
    await frame().evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal((await water()).health,recovered.health,'repeated requests during cooldown do not heal again');
    const retry = await frame().evaluate(() => {
      const g=window.__game, port=g.systems.get('tikk-port');
      const read = () => ({ status:port.waterStatus, offer:g.state.prompts.find(p=>p.key==='KeyO')?.text ?? null });
      const initial = read();
      port.waterCooldown = 28;
      port.update();
      const waiting = read();
      port.waterCooldown = 0;
      port.update();
      return { initial, waiting, ready:read() };
    });
    assert.deepEqual(retry, {
      initial:{status:'El Faro · Vuelve por agua en 60 s o menos.',offer:null},
      waiting:{status:'El Faro · Vuelve por agua en 30 s o menos.',offer:null},
      ready:{status:null,offer:'Pedir agua en El Faro'},
    });
  } finally {
    await frame().evaluate(()=>{delete window.__game.player.position;delete window.portWaterKey;});
  }
  await frame().evaluate(({fullHealth,startingArmor})=>{
    const g=window.__game, port=g.systems.get('tikk-port');
    g.player.heal(fullHealth);
    g.player.addArmor(Math.max(0,startingArmor-g.player.armor));
    port.staffCheckLeft=0;
  },{fullHealth,startingArmor});
  await frame().evaluate(p => window.__game.player.teleport({...p,x:p.x + 84}), door);
  await frame().waitForFunction(() => !window.__game.worldRoot.getObjectByName('tikk-port-pennant:waffle_hut').visible);
  assert.equal((await fan()).visible, false, 'extractor blades are culled at a distance');

  await page.goto(new URL('/aventura-demo/leonida/?port=classic', url).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GAME_READY__ === true);
  assert.equal(await page.evaluate(() => Boolean(window.__game.worldRoot.getObjectByName('tikk-port-fronts'))), false);
  assert.deepEqual(fatal, []);
  console.log('Port smoke: three facades and map pins, roads, street-side discoveries, night lighting, nearby breeze and reduced motion, save reload and classic-mode toggle passed.');
} finally {
  await browser.close();
}
