import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';
const home=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
home.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({...devices['iPhone SE'],defaultBrowserType:'chromium',viewport:{width:320,height:568},deviceScaleFactor:2});
 page.setDefaultTimeout(18000);
 const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
  Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
 }}));
 await page.goto(home.href,{waitUntil:'domcontentloaded'});
 const ui=page.frameLocator('#world'),b=name=>ui.getByRole('button',{name,exact:true});
 const f=()=>page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 const read=()=>f().evaluate(()=>{
  const g=window.__game,gl=g.renderer.getContext(),rect=g.renderer.domElement.getBoundingClientRect();
  return { ratio:g.renderer.getPixelRatio(),w:gl.drawingBufferWidth,h:gl.drawingBufferHeight,
    rect:[rect.width,rect.height],aspect:g.viewCamera.aspect,mounted:g.player.isMounted,
    same:g.vehicles.playerVehicle===window.resolutionCar,settings:JSON.parse(localStorage.getItem('leonida.settings')||'{}') };
 });
 const toggle=b('Resolución 3D reducida'), back=b('Volver a la pausa');
 const open=async()=>{
  await b('Pausa').tap();
  await b('Ajustes').tap();
  await toggle.waitFor();
  assert.ok(await back.isVisible());
  const range=await toggle.boundingBox();
  const v=page.viewportSize();
  assert.ok(range.x>=0&&range.y>=0&&range.x+range.width<=v.width&&range.y+range.height<=v.height&&range.height>=44);
 };
 const resume=async()=>{await back.tap();await b('Resume').tap();};
 await b('Jugar como Dan').tap({timeout:60000});
 await b('Subir').waitFor();
 await f().evaluate(()=>{
  const g=window.__game,p=g.player.position;g.traffic?.setDensity(0);
  window.resolutionCar=g.vehicles.spawn('sedan',{x:p.x+2.4,y:p.y+.12,z:p.z},g.player.heading,{parked:true});
 });
 await b('Subir').tap();await b('Bajar').waitFor();
 const base=await read();
 assert.equal(base.ratio,1.25);assert.ok(base.same&&base.mounted);
 await open();
 assert.equal(await toggle.getAttribute('aria-pressed'),'false');
 await toggle.tap();
 const reduced=await read();
 assert.equal(reduced.ratio,.9);assert.ok(reduced.same&&reduced.mounted);
 assert.deepEqual(reduced.rect,base.rect);
 assert.equal(reduced.aspect,base.aspect);
 assert.ok(reduced.w*reduced.h<base.w*base.h*.53);
 assert.equal(reduced.settings.lowRenderResolution,true);
 await page.setViewportSize({width:568,height:320});
 await f().waitForFunction(()=>window.__game.viewCamera.aspect>1.5);
 const turned=await read();
 assert.equal(turned.ratio,.9);
 assert.ok(turned.w>turned.h&&turned.same);
 await resume();
 await b('Bajar').waitFor();
 assert.equal((await read()).ratio,.9);
 await open();
 const atWidth=await read();
 await toggle.tap();
 const restored=await read();
 assert.equal(restored.ratio,1.25);
 assert.ok(restored.w>atWidth.w&&restored.same);
 await toggle.tap();
 await resume();
 await f().evaluate(()=>window.__game.save.save());
 await page.reload({waitUntil:'domcontentloaded'});
 await b('Continuar').tap({timeout:60000});
 await b('Pausa').waitFor();
 assert.equal((await read()).ratio,.9);
 assert.deepEqual(failures,[]);
 console.log('Home iPhone SE: portrait/landscape settings fit, reversible live raster resize, CSS untouched, stayed in car, restart restores saved preference.',{base:[base.w,base.h],reduced:[reduced.w,reduced.h]});
}finally{await browser.close();}
