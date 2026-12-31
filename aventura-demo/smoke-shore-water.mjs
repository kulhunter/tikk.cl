import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';

const home=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
home.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({...devices['iPhone 11'],defaultBrowserType:'chromium',deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',e=>{if(e.type()==='error'&&e.text().includes('WebGLProgram'))errors.push(e.text());});
 await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
  Object.defineProperty(window,'__game',{value:g,configurable:true});
  g.renderer.drawShore=g.renderer.render.bind(g.renderer);g.renderer.render=()=>{};
 }}));
 await page.goto(home.href,{waitUntil:'domcontentloaded'});
 await page.frameLocator('#world').getByRole('button',{name:'Jugar como Dan'}).tap({timeout:60000});
 const frame=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await frame.waitForFunction(()=>window.__GAME_READY__&&window.__TIKK_PBR_READY__===true);
 const result=await frame.evaluate(async()=>{
  const g=window.__game,r=g.renderer,gl=r.getContext();
  const ocean=g.worldRoot.getObjectByName('ocean'),water=g.worldRoot.getObjectByName('water');
  const uniforms=ocean.material.uniforms;
  const p=g.viewCamera.position.clone();
  const swamps=water.children.filter(x=>x!==ocean);
  const camera=g.viewCamera.clone();
  // Look down across the actual interior side of the bay, not a primitive test mesh.
  camera.position.set(366,75,-540);
  camera.up.set(0,0,-1);
  camera.lookAt(366,0,-540);
  camera.aspect=390/630;camera.fov=57;camera.updateProjectionMatrix();camera.updateMatrixWorld();
  g.time.clockRunning=false;
  g.traffic?.setDensity(0);
  r.setPixelRatio(1);r.setSize(390,630,false);
  const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
  function stripe(x){
   p.set(x,-.35,-540).project(camera);
   return Math.round((.5+.5*p.x)*width);
  }
  const stripes={foam:stripe(351.4),near:stripe(354),far:stripe(375),land:stripe(347)};
  function capture(value,seconds){
   uniforms.uShoreStrength.value=value;uniforms.uTime.value=seconds;
   r.info.reset();r.drawShore(g.scene,camera);
   const a=new Uint8Array(width*height*4);
   gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,a);
   return {a,draws:r.info.render.calls,png:r.domElement.toDataURL('image/png')};
  }
  function values(base,alt){
   const d={};
   for(const [key,x] of Object.entries(stripes)){
    let total=0,count=0;
    for(let y=55;y<height-55;y++)for(let dx=-1;dx<=1;dx++){
     const i=4*(y*width+x+dx);
     for(let c=0;c<3;c++){total+=Math.abs(base.a[i+c]-alt.a[i+c]);count++;}
    }
    d[key]=total/count;
   }
   return d;
  }
  const next=()=>new Promise(requestAnimationFrame);
  g.time.setHour(13);for(let i=0;i<3;i++)await next();
  const stock=capture(0,8),color=capture(1,8);
  const noon=values(stock,color);
  const moved=values(capture(0,9.35),capture(1,9.35));
  g.time.setHour(23);for(let i=0;i<3;i++)await next();
  const night=values(capture(0,8),capture(1,8));
  return {noon,moved,night,draws:[stock.draws,color.draws],gl:gl.getError(),
    water:g.world.isInWater({x:354,y:-.35,z:-540}),land:g.world.isInWater({x:347,y:-.35,z:-540}),
    allPoolsUnchanged:swamps.length>0&&swamps.every(x=>!('TIKK_SHORE' in x.material.defines)),
    stock:stock.png,show:color.png};
 });
 const {stock,show,...proof}=result;
 console.log('Shore water from real mobile entry:',proof);
 assert.ok(proof.noon.near>5&&proof.noon.foam>6);
 assert.ok(Math.abs(proof.moved.foam-proof.noon.foam)>.1);
 assert.equal(proof.noon.far,0);
 assert.equal(proof.noon.land,0);
 assert.ok(proof.night.foam<proof.noon.foam*.80);
 assert.deepEqual([proof.water,proof.land,proof.allPoolsUnchanged],[true,false,true]);
 assert.equal(proof.draws[0],proof.draws[1]);
 assert.equal(proof.gl,0);
 // Observe the live world update after the controlled pixel comparisons above.
 const phases=()=>frame.evaluate(async()=>{
  const g=window.__game, water=g.worldRoot.getObjectByName('water');
  for(let i=0;i<6;i++)await new Promise(requestAnimationFrame);
  return {phase:water.children.map(mesh=>mesh.material.uniforms.uTime.value),
    sky:water.children[0].material.uniforms.uSky.value.getHex()};
 });
 await page.emulateMedia({reducedMotion:'reduce'});
 const reduced=await phases(), held=await phases();
 assert.ok(reduced.phase.length>1,'ocean and inland water are present');
 assert.deepEqual(held.phase,reduced.phase,'ocean and swamp stop advancing with Reduced Motion');
 await frame.evaluate(()=>window.__game.time.setHour(13));
 const relit=await phases();
 assert.deepEqual(relit.phase,held.phase);
 assert.notEqual(relit.sky,held.sky,'daylight still changes while the water phase is held');
 await page.emulateMedia({reducedMotion:'no-preference'});
 const resumed=await phases();
 assert.ok(resumed.phase.every((phase,index)=>phase>relit.phase[index]),'surface motion resumes on live preference change');
 assert.deepEqual(errors,[]);
 if(process.env.TIKK_SHORE_SHOT)for(const [name,data] of [['stock',stock],['shore',show]])
   writeFileSync(process.env.TIKK_SHORE_SHOT+'-'+name+'.png',Buffer.from(data.split(',')[1],'base64'));
}finally{await browser.close();}
