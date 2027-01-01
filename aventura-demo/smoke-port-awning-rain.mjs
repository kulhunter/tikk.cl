import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({
  executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 });
  const faults = [];
  page.on('pageerror', error => faults.push(error.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === home.origin ? r.continue() : r.abort());
  await page.addInitScript(() => Object.defineProperty(window, '__game', { configurable: true, set(g) {
    Object.defineProperty(window, '__game', { value:g, configurable:true });
    g.renderer.testDraw = g.renderer.render.bind(g.renderer);
    g.renderer.render = () => {};
  } }));
  await page.goto(home.href, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('#world').getByRole('button', { name: 'Jugar como Dan' }).tap({ timeout: 60000 });
  const frame = page.frames().find(f => f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(() => window.__GAME_READY__);
  await frame.evaluate(() => {
    const g = window.__game;
    g.player.teleport(g.world.landmarks.byId('waffle_hut').door);
    g.time.setHour(7.8);
  });
  await frame.waitForFunction(() => {
    const rain = window.__game.worldRoot.getObjectByName('tikk-port-drizzle');
    return rain?.parent.visible && rain.visible && rain.geometry.drawRange.count > 0;
  });
  const shelterStatus = await frame.evaluate(() => {
    const game = window.__game, port = game.systems.get('tikk-port-atmosphere');
    const roof = port.roofs[0];
    const el = document.getElementById('tikk-port-shelter');
    const own = Object.getOwnPropertyDescriptor(game.player, 'position');
    const updateAt = (x, y, z) => {
      Object.defineProperty(game.player, 'position', {configurable:true,value:{x,y,z}});
      port.update(0);
      return el.textContent;
    };
    try {
      const inside = updateAt(roof.x, roof.lipY - 2.5, roof.z);
      const outside = updateAt(roof.x + roof.spanX, roof.lipY - 2.5, roof.z + roof.spanZ);
      const above = updateAt(roof.x, roof.lipY + .1, roof.z);
      game.time.setHour(13);
      const dry = updateAt(roof.x, roof.lipY - 2.5, roof.z);
      return {inside,outside,above,dry,role:el.getAttribute('role')};
    } finally {
      if (own) Object.defineProperty(game.player, 'position', own);
      else delete game.player.position;
      game.time.setHour(7.8);
    }
  });
  assert.deepEqual(shelterStatus,{inside:'Bajo techo · A salvo de la llovizna',outside:'',above:'',dry:'',role:'status'});
  const result = await frame.evaluate(() => {
    const g = window.__game, r = g.renderer;
    const system = g.systems.get('tikk-port-atmosphere');
    const rain = g.worldRoot.getObjectByName('tikk-port-drizzle');
    const roofIds = ['waffle_hut','store_gellhorn','gas_station'];
    const v = g.viewCamera.position.clone();
    const camera = g.viewCamera.clone();
    const spans = roofIds.map(id => {
      const mesh = g.worldRoot.getObjectByName('tikk-port-awning:' + id);
      const top = mesh.getWorldPosition(v.clone()).y + mesh.scale.y / 2;
      const middle = mesh.getWorldPosition(v.clone());
      const outside = mesh.localToWorld(v.clone().set(0, 0, 1));
      const cameraPosition = mesh.localToWorld(v.clone().set(0, 0, .8));
      cameraPosition.y = top - .85;
      const originalCamera = g.viewCamera.position.clone();
      g.viewCamera.position.copy(cameraPosition);
      const requested = [
        [middle.x, top - .65, middle.z], // completely sheltered
        [outside.x, top - .65, outside.z], // same height, outside
        [middle.x, top - .15, middle.z], // intersects roof: keep only above
        [middle.x, top + .5, middle.z], // entirely above roof
      ];
      const sample = () => {
        system.rainOriginX = cameraPosition.x;
        system.rainOriginY = cameraPosition.y;
        system.rainOriginZ = cameraPosition.z;
        for (const [i,[x,y,z]] of requested.entries()) {
          system.dropData.set([(x-cameraPosition.x)/15+.5,(y-cameraPosition.y+1.1)/7,(z-cameraPosition.z)/15+.5],i*3);
        }
        system.moveRain(0, 4 / 160);
        return Array.from(rain.geometry.attributes.position.array.slice(0, rain.geometry.drawRange.count * 3));
      };
      const actual = sample();
      const roofs = system.roofs.splice(0);
      const unshielded = sample();
      system.roofs.push(...roofs);
      g.viewCamera.position.copy(originalCamera);
      return { id, actual, unshielded, top };
    });
    const shelter = g.worldRoot.getObjectByName('tikk-port-awning:waffle_hut');
    camera.position.copy(shelter.localToWorld(v.clone().set(0, -6, .39)));
    camera.lookAt(shelter.localToWorld(v.clone().set(0, -10, 12)));
    camera.updateMatrixWorld(true);
    function draws() { r.info.reset(); r.testDraw(g.scene,camera); return r.info.render.calls; }
    system.update(0);
    const shielded = draws();
    const roofs = system.roofs.splice(0);
    system.update(0);
    const unshielded = draws();
    system.roofs.push(...roofs);
    return { spans, shielded, unshielded, gl: r.getContext().getError() };
  });
  for (const {id, actual, unshielded, top} of result.spans) {
    assert.equal(unshielded.length, 24, id);
    assert.equal(actual.length, 18, id);
    assert.deepEqual(actual.slice(0, 6), unshielded.slice(6, 12), id + ': exposed rain unchanged');
    assert.ok(Math.abs(actual[7] - top) < .00005, id + ': line clipped at roof height');
    assert.deepEqual(actual.slice(9), unshielded.slice(15), id + ': precipitation above the roof remains');
  }
  const vertical = await frame.evaluate(() => {
    const g = window.__game, system = g.systems.get('tikk-port-atmosphere');
    const rain = g.worldRoot.getObjectByName('tikk-port-drizzle');
    const c = g.viewCamera.position;
    const saved = c.clone();
    const roof = system.roofs[0];
    try {
      // Near the port but well outside any roof. Min/max y are one rain streak.
      c.set(roof.x + 30, 3, roof.z + 30);
      system.rainOriginX = c.x;
      system.rainOriginY = c.y;
      system.rainOriginZ = c.z;
      system.dropData.fill(.5);
      const sample = () => {
        system.moveRain(0, 1 / 160);
        return [...rain.geometry.attributes.position.array.slice(0, 6)];
      };
      const before = sample();
      c.y += .8;
      const raised = sample();
      c.y -= 1.55;
      const lowered = sample();
      c.y += 26;
      const cut = sample();
      return { before, raised, lowered, cut, cutCameraY: c.y };
    } finally { c.copy(saved); }
  });
  for (const moved of [vertical.raised, vertical.lowered]) {
    assert.ok(moved.every((value, i) => Math.abs(value - vertical.before[i]) < .00001),
      JSON.stringify(vertical));
  }
  assert.ok(vertical.cut[1] > vertical.cutCameraY && vertical.cut[1] < vertical.cutCameraY + 7,
    'a large camera cut re-centers the drizzle envelope');

  // Sample actual runoff vertices throughout a cycle at the real roof lip.
  const runoff = await frame.evaluate(() => {
    const g = window.__game, system = g.systems.get('tikk-port-atmosphere');
    const rain = g.worldRoot.getObjectByName('tikk-port-drizzle');
    const roof = system.roofs[0], camera = g.viewCamera.position;
    const saved = camera.clone(), original=Object.getOwnPropertyDescriptor(g.time,'realElapsed');
    const roofs=system.roofs.splice(0);
    system.roofs.push(roof);
    const segments=[];
    try {
      camera.set(roof.lipX, roof.lipY - 1, roof.lipZ + 3);
      system.rainOriginX = camera.x;
      system.rainOriginY = camera.y;
      system.rainOriginZ = camera.z;
      system.dropData.fill(.5);
      for(let sample=0;sample<40;sample++){
        Object.defineProperty(g.time,'realElapsed',{configurable:true,value:sample/40});
        system.moveRain(0, .8);
        const end=rain.geometry.drawRange.count*3;
        const array=rain.geometry.attributes.position.array;
        for(let j=end-42;j<end;j+=6){
          const [x,y,z,x2,y2,z2] = array.slice(j,j+6);
          segments.push({ along: (x-roof.lipX)*roof.ux+(z-roof.lipZ)*roof.uz,
            outward: (x-roof.x)*roof.vx+(z-roof.z)*roof.vz,
            endOutward: (x2-roof.x)*roof.vx+(z2-roof.z)*roof.vz, low:y, high:y2,
            splash:Math.hypot(x2-x,z2-z)>.03 });
        }
      }
      return { segments, ground:g.physics.groundHeightAt(roof.lipX,roof.lipZ,roof.lipY-.12,8), lip:roof.lipY };
    } finally {
      if(original)Object.defineProperty(g.time,'realElapsed',original);else delete g.time.realElapsed;
      system.roofs.splice(0,system.roofs.length,...roofs);
      camera.copy(saved);
    }
  });
  assert.ok(Number.isFinite(runoff.ground)&&runoff.segments.length===280);
  assert.ok(runoff.segments.every(p=>Math.abs(p.along)<.46&&p.outward>.55&&
    p.low>=runoff.ground&&p.high<=runoff.lip+.001&&p.high>=p.low-.001));
  const splashes=runoff.segments.filter(p=>p.splash);
  assert.ok(splashes.length>0&&runoff.segments.some(p=>!p.splash&&p.high>runoff.ground+1));
  assert.ok(splashes.every(p=>p.endOutward>p.outward&&
    Math.abs(p.low-runoff.ground-.018)<.001&&Math.abs(p.high-p.low)<.001),'small splashes land at ground on the exposed side');
  const contact=await frame.evaluate(()=>{
    const g=window.__game, s=g.systems.get('tikk-port-atmosphere');
    const spot=s.puddleGround[0], player=g.player, velocity=player.velocity, saved=velocity.clone();
    const original=Object.getOwnPropertyDescriptor(player,'position');
    const rain=g.worldRoot.getObjectByName('tikk-port-drizzle');
    const at=(pos)=>Object.defineProperty(player,'position',{configurable:true,value:pos});
    try{
      s.ripple=null;
      at({...spot,y:spot.y+3});
      velocity.set(1,0,0);
      s.stepRipple(0);
      const elevated=s.ripple===null;
      at(spot);
      velocity.set(0,0,0);
      s.stepRipple(0);
      const standing=s.ripple===null;
      s.moveRain(0,.12);
      const baseline=rain.geometry.drawRange.count;
      velocity.set(1,0,0);
      s.stepRipple(0);
      const started=s.ripple!==null;
      s.moveRain(0,.12);
      const extra=rain.geometry.drawRange.count-baseline;
      const radius=()=>rain.geometry.attributes.position.array[rain.geometry.drawRange.count*3-48]-spot.x;
      const first=radius();
      velocity.set(0,0,0);
      s.stepRipple(.15);
      s.moveRain(0,.12);
      const grown=radius()>first+.04;
      s.stepRipple(.24);
      return {elevated,standing,started,extra,grown,expired:s.ripple===null};
    }finally{
      s.ripple=null;
      velocity.copy(saved);
      if(original)Object.defineProperty(player,'position',original);else delete player.position;
    }
  });
  assert.deepEqual(contact,{elevated:true,standing:true,started:true,extra:16,grown:true,expired:true});
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frame.waitForFunction(() => window.__game.worldRoot.getObjectByName('tikk-port-drizzle')?.visible === false);
  const reduced = await frame.evaluate(() => {
    const g = window.__game, system = g.systems.get('tikk-port-atmosphere');
    const rain = g.worldRoot.getObjectByName('tikk-port-drizzle');
    const puddles = g.worldRoot.getObjectByName('tikk-port-puddles');
    const position = rain.geometry.attributes.position;
    const version = position.version;
    for (let i = 0; i < 6; i++) system.update(.016);
    return { visible: rain.visible, uploads: position.version - version,
      wet: puddles.parent.visible && puddles.count > 0 && puddles.material.opacity > 0,
      fog: g.scene.fog === system.coastFog, version };
  });
  const { version: reducedVersion, ...reducedState } = reduced;
  assert.deepEqual(reducedState, { visible: false, uploads: 0, wet: true, fog: true },
    'reduced motion hides running rain and leaves static weather active');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await frame.waitForFunction(version => {
    const rain = window.__game.worldRoot.getObjectByName('tikk-port-drizzle');
    return rain?.visible && rain.geometry.attributes.position.version > version;
  }, reducedVersion);
  assert.equal(result.shielded, result.unshielded);
  assert.equal(result.gl, 0);
  assert.deepEqual(faults, []);
  console.log('Mobile home, all three awnings: outside unchanged, drops clipped at the roof, Reduced Motion pauses all rain uploads and keeps puddles/fog; draw calls:', result.shielded);
} finally { await browser.close(); }
