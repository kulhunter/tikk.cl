import assert from 'node:assert/strict';
import { chromium, devices } from './leonida-engine/node_modules/playwright/index.mjs';
const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser = await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try {
  const page = await browser.newPage({...devices['iPhone SE'],defaultBrowserType:'chromium',viewport:{width:320,height:568}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
  await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
    Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
  }}));
  await page.goto(home.href,{waitUntil:'domcontentloaded'});
  const ui=page.frameLocator('#world');
  await ui.getByRole('button',{name:'Jugar como Dan'}).tap({timeout:60000});
  const inner=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
  const talk=ui.locator('.tikk-touch-nearby').getByRole('button',{name:'Hablar',exact:true});
  await inner.waitForFunction(()=>window.__GAME_READY__&&window.__game.peds?.all.filter(p=>p.brain?.residentId).length>=2);
  const ids=await inner.evaluate(()=>{
    const g=window.__game;
    const [near,other]=g.peds.all.filter(p=>p.brain?.residentId);
    g.traffic?.setDensity(0);
    const x=-198.25,z=-773,y=g.physics.groundHeightAt(x,z);
    if(y===null)throw Error('Flat avenue fixture missing');
    const pt=(dx,dy=0)=>({x:x+dx,y:y+dy,z});
    for(const p of [near,other]) p.brain.update=()=>p.stop();
    g.player.teleport(pt(0));near.teleport(pt(1.95));other.teleport(pt(-5));
    const wall=g.physics.addStaticCuboid(pt(.95,1.1),{x:.12,y:1.1,z:1.6});
    const curb=g.physics.addStaticCuboid(pt(-1.25,.075),{x:.12,y:.075,z:1.6});
    const shelf=g.physics.addStaticCuboid(pt(-2.65,.825),{x:.35,y:.825,z:.45});
    window.fixture={near,other,wall,curb,shelf,pt,t:g.time.realElapsed,events:[]};
    window.addEventListener('tikk-resident-talk',e=>window.fixture.events.push(e.detail.id));
    return [near.brain.residentId,other.brain.residentId];
  });
  const wait=()=>inner.waitForFunction(()=>window.__game.time.realElapsed-window.fixture.t>.20);
  const prompt=()=>inner.evaluate(()=>window.__game.state.prompts.find(p=>p.key==='KeyY')?.text??null);
  const pulse=()=>inner.evaluate(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyY',bubbles:true}));
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyY',bubbles:true}));window.fixture.t=window.__game.time.realElapsed;});
  await wait();
  assert.equal(await prompt(),null,'a wall blocks the nearby prompt');
  assert.equal(await talk.isVisible(),false);
  await pulse();await wait();
  assert.deepEqual(await inner.evaluate(()=>window.fixture.events),[]);
  assert.equal(await inner.evaluate(()=>window.__game.ui.dialogue.active),false);

  await inner.evaluate(()=>{
    const {other,pt}=window.fixture;other.teleport(pt(-2.65,1.65));window.fixture.t=window.__game.time.realElapsed;
  });
  await wait();
  assert.equal(await prompt(),null,'a resident at another level is not offered even within nominal range');

  await inner.evaluate(()=>{
    const g=window.__game,{other,pt,shelf}=window.fixture;
    g.physics.removeCollider(shelf);other.teleport(pt(-2.65));window.fixture.t=g.time.realElapsed;
  });
  await wait();
  await talk.tap();
  await inner.waitForFunction(()=>window.__game.ui.dialogue.active&&window.fixture.events.length===1);
  assert.deepEqual(await inner.evaluate(()=>window.fixture.events),[ids[1]],'the farther resident over the low curb remains reachable');
  const save=await inner.evaluate(()=>JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-residents']);
  assert.ok(save.includes(ids[1])&&!save.includes(ids[0]));
  assert.deepEqual(errors,[]);
  console.log('PASS from homepage: prompt/key not offered through wall or across floor; real touch works over curb, opens dialogue with farther resident and saves first visit.');
} finally {await browser.close();}
