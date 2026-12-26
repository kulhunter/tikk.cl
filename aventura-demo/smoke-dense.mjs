import { spawn } from 'node:child_process';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=process.argv[2] || fileURLToPath(new URL('../',import.meta.url));
const {chromium}=await import(pathToFileURL(path.join(root,'aventura-demo/leonida-engine/node_modules/playwright/index.mjs')).href);
const port=Number(process.argv[3]||8797), url='http://127.0.0.1:'+port;
const server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
let browser;
try {
  for(let i=0;i<50;i++){try{if((await fetch(url)).ok)break}catch{} await new Promise(r=>setTimeout(r,50));}
  browser=await chromium.launch({headless:true,executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:800,height:450}});
  await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__game',{configurable:true,set(g){
      Object.defineProperty(window,'__game',{value:g,configurable:true});
      g.renderer.realRender=g.renderer.render.bind(g.renderer);
      g.renderer.render=()=>{};
    }});
  });
  await page.goto(url+'/aventura-demo/leonida/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__GAME_READY__===true,null,{timeout:60000});
  await page.waitForFunction(()=>window.__TIKK_REALISTIC_CHARACTERS_READY__===true,null,{timeout:60000});
  await page.getByRole('button',{name:'Jugar como Dan'}).click({timeout:10000});
  await page.waitForTimeout(1000);
  const before=await page.evaluate(()=>{
    const g=window.__game;
    const groups={};
    const originals={};
    g.scene.traverse(o=>{
      if(!o.isInstancedMesh || (!o.name.startsWith('peds-part-')&&!o.name.startsWith('vehicles:'))) return;
      groups[o.name]=o;
    });
    const types={};
    const cam=g.viewCamera.position;
    const visible=g.vehicles.all.filter(v=>v.position.distanceToSquared(cam)<260*260);
    for(const v of visible) for(const p of v.layout.parts) types['vehicles:'+p.kind]=(types['vehicles:'+p.kind]||0)+1;
    const peds=g.peds.all.filter(p=>p.active&&!p.vehicle&&!p.tikkSkinned).length;
    for(const k of Object.keys(groups)) {
      originals[k]=[groups[k].count,k.startsWith('peds-part-')?peds:types[k]||0];
    }
    return originals;
  });
  for (const [k,[actual,expected]] of Object.entries(before)) {
    // The async skin-updater may hand off one ped immediately following the procedural write.
    if(k.startsWith('peds-part-') ? Math.abs(actual-expected)>1 : actual!==expected) {
      throw new Error(k+': drawn '+actual+', expected '+expected);
    }
  }
  console.log('Dense renderer draws only live eligible peds and actual nearby vehicle parts', JSON.stringify(before));
} finally {await browser?.close();server.kill();}
