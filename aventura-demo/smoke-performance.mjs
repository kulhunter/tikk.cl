import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
const root=process.argv[2] || fileURLToPath(new URL('../', import.meta.url));
const {chromium,devices}=await import(pathToFileURL(path.join(root,'aventura-demo/leonida-engine/node_modules/playwright/index.mjs')).href);
const port=Number(process.env.TIKK_SMOKE_PORT||8795);
const url='http://127.0.0.1:'+port;
const server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:root,stdio:['ignore','ignore','ignore']});
let browser;
try {
  for(let i=0;i<50;i++) {
    try {if((await fetch(url)).ok) break;} catch {}
    if(i===49) throw new Error('Static test server did not respond');
    await new Promise(r=>setTimeout(r,50));
  }
  browser=await chromium.launch({headless:true,executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
  const profiles=[
    ['iphone-home',devices['iPhone 13'],'/','balanced',1.25,false,3],
    ['iphone-economy',devices['iPhone 13'],'/aventura-demo/leonida/?quality=low','economy',1,false,0],
    ['desktop-default',{viewport:{width:1024,height:720},deviceScaleFactor:2},'/aventura-demo/leonida/','desktop',2,true,10],
  ];
  for (const [label,context,entry,name,dpr,shadows,cap] of profiles) {
    const {defaultBrowserType,...deviceOptions}=context;
    const page=await browser.newPage(deviceOptions);
    await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
    await page.addInitScript(()=>{
      Object.defineProperty(window,'__game',{configurable:true,set(g){
        Object.defineProperty(window,'__game',{value:g,configurable:true});
        g.renderer.render=()=>{};
      }});
    });
    const assets=[];
    page.on('response',r=>{ if (/\.glb(?:\.part\d+)?$/.test(r.url())) assets.push([new URL(r.url()).pathname.split('/').pop(),+r.headers()['content-length']||0]); });
    await page.goto(url+entry,{waitUntil:'domcontentloaded'});
    const frame=entry==='/'?await (await page.locator('#world').elementHandle()).contentFrame():page.mainFrame();
    await frame.waitForFunction(()=>window.__GAME_READY__===true,null,{timeout:45000,polling:100});
    await frame.waitForFunction(()=>window.__TIKK_REALISTIC_CHARACTERS_READY__===true,null,{timeout:45000,polling:100});
    const state=await frame.evaluate(()=>{
      const g=window.__game;
      const rig=g.actorsRoot.getObjectByName('Dan');
      const meshes=[];
      let bones=0;
      rig.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);if(o.isBone)bones++;});
      const base=meshes.find(m=>m.name==='Body')||meshes[0];
      const main=new Set(base.skeleton.bones);
      const skinned=meshes.map(m=>[m.name,m.skeleton.bones.every(b=>main.has(b))]);
      return {name:g.quality.name,ratio:g.renderer.getPixelRatio(),shadows:g.renderer.shadowMap.enabled,antialias:g.renderer.getContext().getContextAttributes().antialias,cap:g.quality.skinnedPeds,skinned,bones,hero:!!rig,skeletons:new Set(meshes.map(m=>m.skeleton)).size};
    });
    assert.equal(state.name,name);
    assert.equal(state.ratio,dpr);
    assert.equal(state.shadows,shadows);
    assert.equal(state.antialias,shadows);
    assert.equal(state.cap,cap);
    assert.ok(state.hero);
    console.log(label, JSON.stringify({state,requests:assets.length,bytes:assets.reduce((a,[,b])=>a+b,0)}));
    assert.equal(state.bones,53,'no duplicate garment skeleton nodes');
    assert.equal(state.skeletons,1,'all parts share one GPU skinning skeleton');
    assert.equal(state.skinned.length,12,'hero body and all clothes loaded');
    assert.ok(state.skinned.every(([,matched])=>matched),'every garment uses the body bones');
    if(process.env.TIKK_EXPECT_GLBS) assert.equal(assets.length,Number(process.env.TIKK_EXPECT_GLBS),'character asset request count');
    await page.close();
  }
  console.log('Mobile quality matrix passed (Chromium iPhone viewport/touch emulation, no rasterization or real-device FPS claim)');
} finally {
  await browser?.close();
  server.kill();
}
