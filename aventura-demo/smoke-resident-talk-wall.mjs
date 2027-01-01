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
  const talk=ui.locator('.tikk-touch-nearby').getByRole('button',{name:/^Hablar con /});
  await inner.waitForFunction(()=>window.__GAME_READY__&&window.__game.peds?.all.some(p=>['resident-3','resident-5','resident-6'].includes(p.brain?.residentId))&&window.__game.peds.all.filter(p=>p.brain?.residentId).length>=2);
  const ids=await inner.evaluate(()=>{
    const g=window.__game;
    const residents=g.peds.all.filter(p=>p.brain?.residentId);
    const other=residents.find(p=>['resident-3','resident-5','resident-6'].includes(p.brain.residentId));
    const near=residents.find(p=>p!==other);
    g.traffic?.setDensity(0);
    const x=-198.25,z=-773,y=g.physics.groundHeightAt(x,z);
    if(y===null)throw Error('Flat avenue fixture missing');
    const pt=(dx,dy=0)=>({x:x+dx,y:y+dy,z});
    for(const p of [near,other]) p.brain.update=()=>p.stop();
    other.brain.phase='standby';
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
  const acknowledges=which=>inner.evaluate(which=>{
    const g=window.__game, ped=window.fixture[which], brain=ped.brain;
    const saved={resident:brain.resident,work:brain.work,phase:brain.phase,lastGoal:brain.lastGoal,
      replan:brain.replan,noticeRemaining:brain.noticeRemaining};
    const player=g.player.position;
    let looked=false;
    try{
      // Keep the real prompt and geometry, isolating a stationary clerk's pose choice.
      brain.resident={...saved.resident,goal:'work',llmDecision:null};
      brain.work=ped.position;
      Object.getPrototypeOf(brain).update.call(brain,
        {position:ped.position,stop(){},face(p){looked=p===player;}},
        {game:g,playerPosition:player,playerDistance:ped.position.distanceTo(player)},0);
      return looked;
    }finally{Object.assign(brain,saved);}
  },which);
  const pulse=()=>inner.evaluate(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyY',bubbles:true}));
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyY',bubbles:true}));window.fixture.t=window.__game.time.realElapsed;});
  await wait();
  assert.equal(await prompt(),null,'a wall blocks the nearby prompt');
  assert.equal(await acknowledges('near'),false,'the clerk does not swivel toward Dan through a wall');
  assert.equal(await talk.isVisible(),false);
  const actions=ui.getByRole('button',{name:'Acciones',exact:true});
  const converse=ui.getByRole('button',{name:'Conversar',exact:true});
  await actions.tap();
  await converse.tap();
  await ui.getByText('Acércate a un vecino para conversar.',{exact:true}).waitFor();
  assert.equal(await converse.isVisible(),false,'the hint does not leave Actions open');
  await pulse();await wait();
  assert.deepEqual(await inner.evaluate(()=>window.fixture.events),[]);
  assert.equal(await inner.evaluate(()=>window.__game.ui.dialogue.active),false);

  await inner.evaluate(()=>{
    const {other,pt}=window.fixture;other.teleport(pt(-2.65,1.65));window.fixture.t=window.__game.time.realElapsed;
  });
  await wait();
  assert.equal(await prompt(),null,'a resident at another level is not offered even within nominal range');
  assert.equal(await acknowledges('other'),false,'the clerk does not swivel across floors');

  await inner.evaluate(()=>{
    const g=window.__game,{other,pt,shelf}=window.fixture;
    g.physics.removeCollider(shelf);other.teleport(pt(-2.65));window.fixture.t=g.time.realElapsed;
  });
  await wait();
  await talk.waitFor();
  const otherName=await talk.textContent();
  assert.equal(otherName,await prompt(),'the button names the actual resident');
  assert.equal(await acknowledges('other'),true,'a clear approach across the low curb still gets a glance');

  // A marginally closer neighbor must not change a reachable prompt.
  await inner.evaluate(()=>{
    const g=window.__game,{near,pt,wall}=window.fixture;
    g.physics.removeCollider(wall);near.teleport(pt(2.48));window.fixture.t=g.time.realElapsed;
  });
  await wait();
  assert.equal(await prompt(),otherName,'a 17 cm tie keeps the selected neighbor');
  assert.equal(await talk.textContent(),otherName);

  // A clearly closer resident still changes the target while the thumb is down.
  const cdp=await page.context().newCDPSession(page);
  const target=await talk.boundingBox();
  const finger={id:1,x:target.x+target.width/2,y:target.y+target.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]});
  await inner.evaluate(()=>{
    const {near,pt}=window.fixture;
    near.teleport(pt(1.35));
  });
  await inner.waitForFunction(text=>{
    const name=window.__game.state.prompts.find(p=>p.key==='KeyY')?.text;
    return name && name!==text && document.querySelector('.tikk-touch-nearby button')?.textContent===name;
  },otherName,{timeout:3500});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await inner.evaluate(()=>{window.fixture.t=window.__game.time.realElapsed;});
  await wait();
  assert.deepEqual(await inner.evaluate(()=>window.fixture.events),[],'a changing target requires a new touch');
  await inner.evaluate(()=>window.fixture.near.teleport(window.fixture.pt(6)));
  await ui.locator('.tikk-touch-nearby').getByRole('button',{name:otherName,exact:true}).waitFor();
  await actions.tap();
  await converse.tap();
  await inner.waitForFunction(()=>window.__game.ui.dialogue.active&&window.fixture.events.length===1);
  assert.deepEqual(await inner.evaluate(()=>window.fixture.events),[ids[1]],'the farther resident over the low curb remains reachable');
  const save=await inner.evaluate(()=>JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-residents']);
  assert.ok(save.includes(ids[1])&&!save.includes(ids[0]));
  const savedVisit=()=>inner.evaluate(id=>{
    const visits=JSON.parse(localStorage.getItem('leonida.save.main')).systems['tikk-resident-visits'];
    return visits.find(entry=>entry[0]===id)?.[1];
  },ids[1]);
  const streetVisit=await savedVisit();
  assert.equal(streetVisit.atWork,false);
  const dialogue=ui.locator('.dialogue.tikk-resident-dialogue');
  const advance=ui.getByRole('button',{name:'Continuar diálogo',exact:true});
  const endChat=ui.getByRole('button',{name:'Terminar charla',exact:true});
  const line=dialogue.locator('.dialogue-text');
  const step=dialogue.locator('.dialogue-step');
  const original=await line.textContent();
  assert.equal(await step.textContent(),'1 de 2');
  async function checkLayout(){
    const bubble=await dialogue.boundingBox(),button=await advance.boundingBox(),end=await endChat.boundingBox();
    assert.ok(end&&end.x>=0&&end.x+end.width<=page.viewportSize().width&&end.x+end.width<=button?.x,
      'end and continue have separate targets within the viewport');
    assert.ok(bubble&&button&&bubble.x>=0&&bubble.y>=0&&bubble.x+bubble.width<=page.viewportSize().width);
    assert.ok(bubble.y+bubble.height<=button.y,'dialogue remains above the touch button');
    assert.equal(await dialogue.locator('.dialogue-hint').isVisible(),false,'no keyboard hint on touch');
    assert.equal(await step.isVisible(),true,'touch shows conversation progress');
  }
  await checkLayout();
  await inner.evaluate(()=>{for(let i=0;i<120;i++)window.__game.ui.dialogueBox.update(null,.25);});
  assert.equal(await line.textContent(),original,'thirty simulated reading seconds must not skip a local conversation');
  await page.setViewportSize({width:568,height:320});
  await checkLayout();
  assert.equal(await step.textContent(),'1 de 2','rotation retains the current line');
  await advance.tap();
  await inner.waitForFunction(t=>document.querySelector('.dialogue-text')?.textContent!==t,original);
  assert.equal(await step.textContent(),'2 de 2');
  await advance.tap();
  await dialogue.waitFor({state:'hidden'});
  const visitPorts=async ids=>inner.evaluate(ids=>{
    const g=window.__game,port=g.systems.get('tikk-port');
    const own=Object.getOwnPropertyDescriptor(g.player,'position');
    try{
      for(const id of ids){
        const {door,doorHeading}=g.world.landmarks.byId(id);
        const pos=g.player.position.clone().set(door.x+2*Math.sin(doorHeading),door.y,door.z+2*Math.cos(doorHeading));
        Object.defineProperty(g.player,'position',{configurable:true,value:pos});
        port.update();
      }
      return port.tourRemaining;
    }finally{
      if(own)Object.defineProperty(g.player,'position',own);
      else delete g.player.position;
    }
  },ids);
  const readTourLine=async expected=>{
    await talk.waitFor({state:'visible'});
    await talk.tap();
    await dialogue.waitFor({state:'visible'});
    const greeting=await line.textContent();
    for(let i=0;i<2;i++){
      const current=await line.textContent();
      await advance.tap();
      await inner.waitForFunction(t=>document.querySelector('.dialogue-text')?.textContent!==t,current);
    }
    assert.equal(await line.textContent(),expected);
    return greeting;
  };
  const pin=()=>inner.evaluate(()=>window.__game.navigation.waypoint);
  const originalPin=await inner.evaluate(()=>{
    const g=window.__game,p=g.player.position;
    const pin={x:p.x+45,y:p.y,z:p.z+38};
    g.navigation.setWaypoint(pin);
    return pin;
  });
  assert.equal(await visitPorts(['waffle_hut']),2);
  const nearestVenue=await inner.evaluate(()=>{
    const g=window.__game,p=g.player.position;
    return [['store_gellhorn','Almacén La Dársena'],['gas_station','Estación Marea']]
      .map(([id,name])=>{const {door}=g.world.landmarks.byId(id);return {name,d:Math.hypot(p.x-door.x,p.z-door.z)};})
      .sort((a,b)=>a.d-b.d)[0].name;
  });
  // The wall/curb fixture isolates interaction; set the frozen actor's shift
  // phase to exercise that same day's second conversation at their work post.
  await inner.evaluate(()=>{window.fixture.other.brain.phase='working';});
  await readTourLine('Te quedan dos locales por conocer. El más cercano es '+nearestVenue+'. Puedes marcarlo en Lugares del puerto.');
  assert.deepEqual(await savedVisit(),{day:streetVisit.day,atWork:true});
  await endChat.tap();
  await dialogue.waitFor({state:'hidden'});
  await endChat.waitFor({state:'hidden'});
  assert.equal(await visitPorts(['store_gellhorn']),1);
  await inner.evaluate(()=>{window.fixture.other.brain.phase='standby';});
  const venue={'resident-3':'Almacén La Dársena','resident-5':'Estación Marea','resident-6':'Comedor El Faro'}[ids[1]];
  const remembered=await readTourLine('Te queda un local por conocer: Estación Marea. Puedes marcarlo en Lugares del puerto.');
  assert.equal(remembered,'Ya nos vimos hoy en '+venue+', Dan.');
  assert.deepEqual(await savedVisit(),{day:streetVisit.day,atWork:true},
    'another street conversation cannot erase the same-day post visit');
  await endChat.tap();
  await dialogue.waitFor({state:'hidden'});
  assert.equal(await visitPorts(['gas_station']),0);
  await readTourLine('Ya pasaste por los tres locales. Gracias por recorrer el barrio, Dan.');
  assert.deepEqual(await pin(),originalPin,'tour advice does not set or clear the GPS');
  await inner.evaluate(()=>window.__game.player.teleport(window.fixture.pt(12)));
  await dialogue.waitFor({state:'hidden'});
  await inner.evaluate(()=>{
    const ui=window.__game.ui;
    void ui.dialogue.show([{speaker:'Prueba',text:'Una línea de misión.',seconds:10}]);
  });
  await advance.waitFor({state:'visible'});
  assert.equal(await endChat.count(),0,'timed mission dialogue does not show the optional end action');
  await inner.evaluate(()=>window.__game.ui.dialogueBox.update(null,11));
  assert.equal(await inner.evaluate(()=>window.__game.ui.dialogue.active),false,'mission dialogue still auto-advances');
  const desktop = await browser.newPage({viewport:{width:1024,height:680}});
  desktop.on('pageerror',e=>errors.push(e.message));
  await desktop.route('**/*',r=>new URL(r.request().url()).origin===home.origin?r.continue():r.abort());
  await desktop.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){
    Object.defineProperty(window,'__game',{value:g,configurable:true});g.renderer.render=()=>{};
  }}));
  await desktop.goto(home.href,{waitUntil:'domcontentloaded'});
  const du=desktop.frameLocator('#world');
  await du.getByRole('button',{name:'Jugar como Dan'}).click({timeout:60000});
  const df=desktop.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
  await df.waitForFunction(()=>window.__GAME_READY__&&!window.__game.ui.isModal);
  const startLine=seconds=>df.evaluate(seconds=>{
    void window.__game.ui.dialogue.show([{speaker:'Prueba',text:'Una charla.',seconds:seconds??Infinity}]);
  },seconds);
  await startLine(null);
  const instructions=du.locator('.dialogue-hint');
  assert.ok(await instructions.isVisible());
  assert.match(await instructions.textContent(),/Espacio: cerrar · X: terminar/);
  await du.locator('#game').press('x');
  await df.waitForFunction(()=>!window.__game.ui.dialogue.active);
  await startLine(30);
  assert.equal(await instructions.textContent(),'Espacio');
  await du.locator('#game').press('x');
  await df.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await df.evaluate(()=>window.__game.ui.dialogue.active),true,'X must not interrupt a timed mission line');
  await du.locator('#game').press('Space');
  await df.waitForFunction(()=>!window.__game.ui.dialogue.active);
  await desktop.close();
  console.log('PASS desktop: X ends untimed dialogue without interrupting a mission line.');
  assert.deepEqual(errors,[]);
  console.log('PASS from homepage: named walk-up dialogue, safe touch when target changes, wall/floor rejection, touch rotation, manual advance and explicit conversation exit, tour-aware dialogue, durable visit, distance exit and unchanged timed mission lines.');
} finally {await browser.close();}
