import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';
const home=new URL(process.env.TIKK_TEST_URL||'http://127.0.0.1:8000/');
home.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
const errors=[];
async function boot(options,click){
 const page=await browser.newPage(options);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
  Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
 }}));
 await page.goto(home.href,{waitUntil:'domcontentloaded'});
 const ui=page.frameLocator('#world');
 await ui.getByRole('button',{name:'Jugar como Dan'})[click]({timeout:60000});
 const frame=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
 await frame.waitForFunction(()=>window.__GAME_READY__);
 return {page,ui,frame};
}
const info=frame=>frame.evaluate(()=>{
 const g=window.__game,l=g.ui.minimap,c=l.canvas;
 const w=c.width,h=c.height,a=c.getContext('2d').getImageData(0,0,w,h).data;
 let painted=0,routePaint=0;
 for(let i=0;i<a.length;i+=4){
  if(a[i+3])painted++;
  if(a[i]===163&&a[i+1]===91&&a[i+2]===255)routePaint++;
 }
 return {w,h,css:l.el.getBoundingClientRect().width,normalizedZoom:l.view.zoom/l.dpr,
   painted,routePaint,distance:l.distanceEl.textContent,route:g.state.route.length};
});
try{
 const mobile=await boot({...devices['iPhone SE'],defaultBrowserType:'chromium',viewport:{width:320,height:568},deviceScaleFactor:2},'tap');
 const {page,ui,frame}=mobile,b=name=>ui.getByRole('button',{name,exact:true});
 const mini=ui.locator('.minimap canvas');
 await mini.waitFor();
 await b('Mapa').tap();
 await ui.locator('.fullmap canvas').tap({position:{x:90,y:155}});
 await b('Cerrar mapa').tap();
 await frame.waitForFunction(()=>{
   const l=window.__game.ui.minimap,w=l.el.getBoundingClientRect().width;
   return l.canvas.width===Math.round(w*2)&&l.distanceEl.textContent;
 });
 const portrait=await info(frame);
 assert.equal(portrait.w,Math.round(portrait.css*2));
 assert.ok(portrait.w*portrait.h<520*400*.16);
 assert.ok(portrait.painted>1000&&portrait.routePaint>4&&portrait.distance);
 assert.ok(Math.abs(portrait.normalizedZoom-1.3)<1e-4);
 await page.setViewportSize({width:568,height:320});
 await frame.waitForFunction(()=>{
   const l=window.__game.ui.minimap,w=l.el.getBoundingClientRect().width;
   return l.canvas.width===Math.round(w*2)&&w>120;
 });
 const landscape=await info(frame);
 assert.ok(landscape.w>portrait.w&&landscape.h>portrait.h);
 assert.ok(landscape.routePaint>4&&landscape.distance===portrait.distance);
 assert.equal(landscape.normalizedZoom,portrait.normalizedZoom);
 await page.close();
 const desktop=await boot({viewport:{width:1000,height:650},deviceScaleFactor:2},'click');
 const regular=await info(desktop.frame);
 assert.deepEqual([regular.w,regular.h,regular.css],[520,400,260]);
 assert.ok(regular.painted>1000);
 assert.deepEqual(errors,[]);
 console.log('Real entry minimap backing: portrait',portrait,'landscape',landscape,'desktop',regular);
}finally{await browser.close();}
