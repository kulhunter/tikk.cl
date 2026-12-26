import assert from 'node:assert/strict';
const { chromium }=await import(process.env.TIKK_PLAYWRIGHT || new URL('./leonida-engine/node_modules/playwright/index.mjs',import.meta.url));

const url = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:48862/');
url.searchParams.set('world','offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try {
  const page=await browser.newPage({viewport:{width:800,height:560}});
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__game',{configurable:true,set(g){
      Object.defineProperty(window,'__game',{value:g,configurable:true});
      const render=g.renderer.render.bind(g.renderer);
      let frames=0;
      g.renderer.render=(s,c)=>{if(s!==g.scene || (window.__GAME_READY__ && frames++<2))render(s,c)};
    }});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const ui=page.frameLocator('#world');
  await ui.getByRole('button',{name:'Jugar como Dan'}).click({timeout:60000});
  const game=page.frames().find(f=>f.url().includes('/aventura-demo/leonida/'));
  const wait=(fn,arg,timeout=12000)=>game.waitForFunction(fn,arg,{timeout});
  await wait(()=>window.__GAME_READY__===true,null,35000);
  if(process.env.TIKK_TEST_CURB!=='only'){
  // Only fixture placement. No direct mount, vehicle velocity, or dismount.
  await game.evaluate(()=>{
    const g=window.__game;
    const lane=g.world.roadGraph.nearestLanePoint(g.player.position);
    const {x,z}=lane.point;
    const y=g.physics.groundHeightAt(x,z)??lane.point.y;
    const heading=Math.atan2(lane.direction.x,lane.direction.z);
    const v=g.vehicles.spawn('sedan',{x,y:y+.6,z},heading);
    g.player.teleport({x:x-lane.direction.z*2.25,y:y+.15,z:z+lane.direction.x*2.25});
    window.__TEST_SEDAN__=v;
    const axis={x:lane.direction.x,z:lane.direction.z};
    window.__TEST_MEASURE__=()=> {
      const b=v.body.linvel();
      const p=v.position;
      return { along:(p.x-x)*axis.x+(p.z-z)*axis.z, signedSpeed:b.x*axis.x+b.z*axis.z, forwardSpeed:v.state.forwardSpeed, heading:v.heading, grounded:v.state.grounded, brake:v.controls.brake, x:p.x,y:p.y,z:p.z };
    };
  });
  await wait(()=>window.__game.state.prompts.some(p=>/^(F|KeyF)$/.test(p.key)));
  await page.keyboard.press('f');
  await wait(()=> {
    const g=window.__game, car=window.__TEST_SEDAN__;
    return g.vehicles.playerVehicle===car && car.driverEntity===g.player.entity && g.camera.mode==='vehicle';
  });
  const state=()=>game.evaluate(()=>window.__TEST_MEASURE__());
  console.log('PASS F enters the displayed sedan and engages vehicle camera');
  await page.keyboard.down('w');
  try{ await wait(()=>{const s=window.__TEST_MEASURE__();return s.along>2 && s.signedSpeed>2}); }
  finally{await page.keyboard.up('w');}
  const forward=await state();
  await page.keyboard.down('s');
  let reversed;
  try{
    await wait(f=>window.__TEST_MEASURE__().signedSpeed<f*.65,forward.signedSpeed);
    await wait(()=>window.__TEST_MEASURE__().signedSpeed<-.8);
    const beganReverse=await state();
    await wait(p=>window.__TEST_MEASURE__().along<p-1.5,beganReverse.along);
    reversed=await state();
  }catch(e){
    console.error('Reverse measurement:',{forward,current:await state()});
    if(process.env.TIKK_EXPECT_REVERSE!=='0')throw e;
  }finally{await page.keyboard.up('s');}
  if(reversed)console.log('PASS W moves forward; S brakes, reaches negative speed and translates backward', {forward,reversed});
  await page.keyboard.down('Space');
  try{await wait(()=>Math.abs(window.__TEST_MEASURE__().signedSpeed)<.3);}
  finally{await page.keyboard.up('Space');}
  await page.keyboard.press('f');
  await wait(()=>{
    const g=window.__game, car=window.__TEST_SEDAN__;
    return !g.player.isMounted && !g.state.vehicle && car.driverEntity!==g.player.entity && g.camera.mode!=='vehicle';
  });
  console.log('PASS F exits cleanly, releases the driver seat and restores the on-foot camera');
  }
  if(process.env.TIKK_TEST_CURB!=='0'){
    const crossing=await game.evaluate(()=>{
      const g=window.__game;
      const graph=g.world.roadGraph;
      const ground=(x,z)=>g.physics.groundHeightAt(x,z);
      const near=g.player.position.clone();
      const candidates=[];
      for(const sw of graph.sidewalks){
        const edge=graph.edges[sw.edgeId];
        if(!edge||edge.isHighway||edge.length<32) continue;
        const d={x:edge.right.x*sw.side,z:edge.right.z*sw.side};
        const a=sw.points[0],b=sw.points.at(-1);
        for(const t of [.35,.5,.65]){
          const x=a.x+(b.x-a.x)*t, z=a.z+(b.z-a.z)*t;
          const sx=x-d.x*2.8, sz=z-d.z*2.8;
          const floor=ground(sx,sz), curb=ground(x,z);
          if(floor===null||curb===null||curb-floor<.09||curb-floor>.27)continue;
          candidates.push({sx,sz,x,z,d,floor,curb,dist:(sx-near.x)**2+(sz-near.z)**2});
        }
      }
      const c=candidates.sort((a,b)=>a.dist-b.dist)[0];
      if(!c)throw Error('No suitable actual ground-to-sidewalk fixture found');
      g.player.teleport({x:c.sx,y:c.floor,z:c.sz},Math.atan2(c.d.x,c.d.z));
      g.camera.setOrbit(Math.atan2(c.d.x,c.d.z)+Math.PI,0.2);
      return c;
    });
    await page.keyboard.down('w');
    let reached;
    try{
      const result=await wait(c=>{
        const p=window.__game.player.position;
        const distance=(p.x-c.sx)*c.d.x+(p.z-c.sz)*c.d.z;
        if(distance>2.05&&p.y>c.floor+.06&&p.y<c.curb+.3)return {y:p.y,distance};
      },crossing,6000);
      reached=await result.jsonValue();
    }catch(error){console.error('Curb measurement:',crossing,await game.evaluate(()=>({x:window.__game.player.position.x,y:window.__game.player.position.y,z:window.__game.player.position.z})));throw error;}finally{await page.keyboard.up('w');}
    console.log('PASS Dan climbs actual raised sidewalk with W only, no jump',{rise:crossing.curb-crossing.floor,reached});
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
