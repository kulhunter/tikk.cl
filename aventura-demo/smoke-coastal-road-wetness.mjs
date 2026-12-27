import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
home.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
const mobile={...devices['iPhone 11'],defaultBrowserType:'chromium',deviceScaleFactor:1};
const errors=[];
async function boot(url) {
  const page=await browser.newPage(mobile);
  await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&m.text().includes('WebGLProgram'))errors.push(m.text());});
  await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
    Object.defineProperty(window,'__game',{value:g,configurable:true});
    g.renderer.drawTest=g.renderer.render.bind(g.renderer);
    g.renderer.render=()=>{};
  }}));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const wrapped=url.pathname==='/';
  const ui=wrapped?page.frameLocator('#world'):page;
  await ui.getByRole('button',{name:'Jugar como Dan'}).tap({timeout:60000});
  const frame=wrapped?page.frames().find(f=>f.url().includes('/aventura-demo/leonida/')):page.mainFrame();
  await frame.waitForFunction(()=>window.__GAME_READY__&&window.__TIKK_PBR_READY__===true);
  await frame.evaluate(()=>{
    const g=window.__game;
    const spot=g.world.landmarks.byId('waffle_hut').door;
    const lane=g.world.roadGraph.nearestLanePoint(spot);
    if(!lane||lane.edge.kind==='dirt')throw Error('coastal paved lane unavailable');
    const {x,y,z}=lane.point, dx=lane.direction.x, dz=lane.direction.z;
    g.player.teleport({x,y:y+.12,z});
    g.time.setHour(7.8);
    const camera=g.viewCamera.clone();
    camera.position.set(x-dx*2,y+2.6,z-dz*2);
    camera.lookAt(x+dx*13,y+.12,z+dz*13);
    camera.updateMatrixWorld();
    const road=g.worldRoot.getObjectByName('roads:'+lane.edge.kind);
    if(!road)throw Error('coastal road material unavailable');
    const before=road.material.onBeforeCompile.bind(road.material);
    road.material.onBeforeCompile=(shader,r)=>{before(shader,r);window.testWet=shader.uniforms.tikkWetness;};
    g.renderer.drawTest(g.scene,camera);
    window.testWetCamera=camera;
  });
  return {frame,page};
}
try{
  const active=await boot(home);
  await active.frame.waitForFunction(()=>window.testWet?.value>.62);
  const result=await active.frame.evaluate(()=>{
    const g=window.__game,r=g.renderer, gl=r.getContext(), w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const camera=window.testWetCamera, state=window.testWet;
    const wet=state.value;
    function sample(value){
      state.value=value;r.info.reset();r.drawTest(g.scene,camera);
      const rgba=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      return {rgba,draws:r.info.render.calls,image:r.domElement.toDataURL('image/png')};
    }
    let dry, moist;
    try { dry=sample(0);moist=sample(wet); }
    finally{state.value=wet;}
    let changed=0, foreground=0, sky=0;
    for(let i=0;i<dry.rgba.length;i+=4){
      const delta=Math.max(...[0,1,2].map(j=>Math.abs(dry.rgba[i+j]-moist.rgba[i+j])));
      if(delta<4)continue;
      changed++;
      const y=Math.floor(i/4/w);
      if(y<h*.29)foreground++;
      if(y>h*.9)sky++;
    }
    return {wet,changed,foreground,sky,draws:[dry.draws,moist.draws],gl:gl.getError(),
      image0:dry.image,image1:moist.image,puddles:g.worldRoot.getObjectByName('tikk-port-puddles')?.material.opacity};
  });
  const {image0,image1,...proof}=result;
  assert.ok(proof.foreground>1000,JSON.stringify(proof));
  assert.equal(proof.sky,0);
  assert.equal(proof.draws[0],proof.draws[1]);
  assert.equal(proof.gl,0);
  assert.ok(Math.abs(proof.puddles/.52-proof.wet)<.02,'existing puddles and asphalt stay synchronized');
  if(process.env.TIKK_RAIN_SHOT)for(const [label,img] of [['dry',image0],['wet',image1]])
    writeFileSync(process.env.TIKK_RAIN_SHOT+'-'+label+'.png',Buffer.from(img.split(',')[1],'base64'));
  await active.frame.evaluate(()=>window.__game.time.setHour(13));
  await active.frame.waitForFunction(()=>window.testWet?.value===0);
  await active.page.close();

  const off=await boot(new URL('aventura-demo/leonida/?world=offline&weather=off',home));
  assert.equal(await off.frame.evaluate(()=>window.testWet?.value),0);
  assert.equal(await off.frame.evaluate(()=>!!window.__game.worldRoot.getObjectByName('tikk-port-atmosphere')),false);
  assert.deepEqual(errors,[]);
  console.log('Coastal asphalt, actual mobile WebGL: wet/dry, midday reset and weather=off:',proof);
}finally{await browser.close();}
