import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({ executablePath: process.env.TIKK_CHROMIUM,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ ...devices['iPhone 11'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error' && e.text().includes('WebGLProgram')) errors.push(e.text()); });
  await page.route('**/*', r => new URL(r.request().url()).origin === home.origin ? r.continue() : r.abort());
  await page.addInitScript(() => Object.defineProperty(window, '__game', { configurable: true, set(g) {
    Object.defineProperty(window,'__game',{value:g,configurable:true});
    g.renderer.drawPedestrianSignal=g.renderer.render.bind(g.renderer);
    g.renderer.render=()=>{};
  }}));
  await page.goto(home.href,{waitUntil:'domcontentloaded'});
  await page.frameLocator('#world').getByRole('button',{name:'Jugar como Dan'}).tap({timeout:60000});
  const frame=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
  await frame.waitForFunction(()=>window.__GAME_READY__===true);
  const proof=await frame.evaluate(()=>{
    const g=window.__game, r=g.renderer, lights=g.traffic.lights, graph=g.world.roadGraph;
    const signals=g.worldRoot.getObjectByName('tikk-gate-pedestrian-signals');
    const camera=g.viewCamera.clone();
    const node=graph.nodes.find(n=>n.position.x===-200&&n.position.z===-800);
    const edge=node.edges.map(id=>graph.edges[id]).find(e=>e.kind==='street'&&
      graph.nodes[e.a===node.id?e.b:e.a].position.z>node.position.z);
    g.time.setHour(13);
    const gl=r.getContext(), width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
    camera.aspect=width/height;camera.fov=50;camera.updateProjectionMatrix();
    const face=signals.matrixWorld.clone(), local=signals.matrixWorld.clone();
    signals.updateMatrixWorld(true);
    signals.getMatrixAt(0,local);
    face.copy(signals.matrixWorld).multiply(local);
    const point=g.viewCamera.position.clone().setFromMatrixPosition(face);
    const normal=point.clone().set(0,0,1).transformDirection(face);
    camera.position.copy(point).addScaledVector(normal,3.5);
    camera.lookAt(point);camera.updateMatrixWorld(true);
    const oldTime=lights.time;
    const select=(green,yellow=false)=>{
      for(let t=0;t<60;t+=.1){
        lights.time=t;
        const phase=lights.stateFor(node.id,edge.id,{});
        if(phase.green===green&&phase.yellow===yellow)return t;
      }
      throw Error('Unable to find signal phase');
    };
    const snap=(time)=>{
      lights.time=time;
      r.info.reset();r.drawPedestrianSignal(g.scene,camera);
      const pixels=new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return { pixels, open:signals.userData.crossingOpen, calls:r.info.render.calls,
        texture:signals.material.map.uuid };
    };
    try {
      const waiting=snap(select('ns')), crossing=snap(select('ew')), yellow=snap(select('ew',true)), gap=snap(select(null));
      let changed=0;
      for(let i=0;i<waiting.pixels.length;i+=4){
        if([0,1,2].some(c=>Math.abs(waiting.pixels[i+c]-crossing.pixels[i+c])>=8))changed++;
      }
      return { open:[waiting.open,crossing.open,yellow.open,gap.open], changed, calls:[waiting.calls,crossing.calls],
        two:signals.count===2, restored:waiting.texture===gap.texture&&waiting.texture===yellow.texture, gl:gl.getError() };
    } finally { lights.time=oldTime; }
  });
  assert.deepEqual(proof.open,[false,true,false,false]);
  assert.ok(proof.two&&proof.restored);
  assert.ok(proof.changed>=90,JSON.stringify(proof));
  assert.equal(proof.calls[0],proof.calls[1]);
  assert.equal(proof.gl,0);
  const sample=await frame.evaluate(()=>{
    const g=window.__game, road=g.world.roadGraph, lights=g.traffic.lights;
    const node=road.nodes.find(n=>n.position.x===-200&&n.position.z===-800);
    const stripe=road.crosswalks.find(c=>c.nodeId===node.id&&(()=>{
      const edge=road.edges[c.edgeId];
      return edge.kind==='street'&&road.nodes[edge.a===node.id?edge.b:edge.a].position.z>node.position.z;
    })());
    const unit=stripe.b.clone().sub(stripe.a).normalize();
    const outside=stripe.a.clone().addScaledVector(unit,-.65);
    const target=stripe.b.clone().addScaledVector(unit,.85);
    g.traffic.setDensity(0);
    g.player.teleport(outside.clone().add({x:0,y:0,z:3}));
    const walker=g.peds.spawn('tourist',outside);
    const brain=walker.brain;
    brain.nav.start(road,walker.position,g.peds.rng,null);
    brain.nav.target.copy(target);
    brain.nextPauseIn=100;
    walker.state='wander';
    const findPhase=axis=>{
      for(let t=0;t<60;t+=.2){
        lights.time=t;
        const phase=lights.stateFor(node.id,stripe.edgeId,{});
        if(phase.green===axis&&!phase.yellow)return t;
      }
      throw Error('Missing phase in pedestrian fixture');
    };
    const red=findPhase('ns'), green=findPhase('ew');
    const oldUpdate=lights.update, progress=()=>walker.position.clone().sub(outside).dot(unit);
    lights.update=()=>{};
    lights.time=red;
    window.pedCrossingTest={walker,brain,target,progress,red,green,oldUpdate,outside,stripe};
    return {at:g.time.elapsed, start:progress()};
  });
  await frame.waitForFunction(at=>window.__game.time.elapsed-at>.75,sample.at);
  const waiting=await frame.evaluate(()=>{
    const f=window.pedCrossingTest;
    return { progress:f.progress(), targetSame:f.brain.nav.target.equals(f.target) };
  });
  assert.ok(Math.abs(waiting.progress-sample.start)<.11,JSON.stringify(waiting));
  assert.equal(waiting.targetSame,true);
  await frame.evaluate(()=>{window.__game.traffic.lights.time=window.pedCrossingTest.green;});
  await frame.waitForFunction(()=>window.pedCrossingTest.progress()>1.35,null,{timeout:6500});
  const entered=await frame.evaluate(()=>{
    const f=window.pedCrossingTest;
    window.__game.traffic.lights.time=f.red;
    return f.progress();
  });
  await frame.waitForFunction(n=>window.pedCrossingTest.progress()>n+.45,entered,{timeout:6500});
  const persisted=await frame.evaluate(()=>{
    const f=window.pedCrossingTest;
    window.__game.traffic.lights.update=f.oldUpdate;
    return f.brain.nav.target.equals(f.target);
  });
  assert.equal(persisted,true,'the walker keeps the planned route through both signal changes');
  const phaseStatus=page.frameLocator('#world').locator('.tikk-touch-crossing-status');
  const hud=await frame.evaluate(()=>{
    const g=window.__game,f=window.pedCrossingTest,touch=g.systems.get('tikk-touch');
    const lights=g.traffic.lights,t=lights.time;
    const own=Object.getOwnPropertyDescriptor(g.player,'position');
    const state=document.querySelector('.tikk-touch-crossing-status');
    const at=(pos,time)=>{
      Object.defineProperty(g.player,'position',{value:pos,configurable:true});
      lights.time=time;
      touch.update();
      return state.textContent;
    };
    try{
      return [at(f.outside,f.red), at(f.outside,f.green), at(f.target,f.green),
        at(f.stripe.a.clone().lerp(f.stripe.b,.5),f.green),
        at(f.outside.clone().add({x:0,y:3,z:0}),f.green)];
    }finally{
      if(own) Object.defineProperty(g.player,'position',own);
      else delete g.player.position;
      lights.time=t;
      touch.update();
    }
  });
  assert.deepEqual(hud,['Semáforo peatonal · Rojo','Semáforo peatonal · Verde','Semáforo peatonal · Verde','','']);
  assert.equal(await phaseStatus.getAttribute('role'),'status');
  assert.deepEqual(errors,[]);
  console.log('Pedestrian crossing signals from mobile homepage:',proof);
} finally { await browser.close(); }
