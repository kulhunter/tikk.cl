import { chromium } from './leonida-engine/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const home = new URL(process.env.TIKK_TEST_URL || 'http://127.0.0.1:8000/');
home.searchParams.set('world', 'offline');
const browser=await chromium.launch({executablePath:process.env.TIKK_CHROMIUM,headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try {
 const page=await browser.newPage();
 await page.route('**/*',(r)=>new URL(r.request().url()).origin === home.origin?r.continue():r.abort());
 await page.addInitScript(()=>Object.defineProperty(window,'__game',{configurable:true,set(g){Object.defineProperty(window,'__game',{value:g});g.renderer.render=()=>{};}}));
 await page.goto(home.href,{waitUntil:'domcontentloaded'});
 await page.frameLocator('#world').getByRole('button',{name:'Jugar como Dan'}).click({timeout:45000});
 const frame=page.frames().find(x=>x.url().includes('/aventura-demo/leonida/'));
 await frame.waitForFunction(()=>window.__game.ready);
 const result=await frame.evaluate(()=>{
  const g=window.__game;
  g.stop();
  const start=g.player.position.clone(), graph=g.world.roadGraph, edge=graph.nearestLanePoint(start).edge;
  const a=graph.nodes[edge.a].position;
  const dir=edge.direction, right=edge.right;
  const s=Math.max(edge.trimA+8,Math.min(edge.length-edge.trimB-8,(start.x-a.x)*dir.x+(start.z-a.z)*dir.z));
  const point=(along,lateral)=>({x:a.x+dir.x*along+right.x*lateral,y:0,z:a.z+dir.z*along+right.z*lateral});
  const ground=q=>g.physics.groundHeightAt(q.x,q.z,2.25,5);
  const person=g.player.entity;
  const detail=[];
  const inputs=[];
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
   g.player.teleport(start);g.physics.step(1/60);
   const m={x:0,y:1,cameraYaw:yaw,sprint:false,walk:true,jump:false,aiming:false};
   let max=person.position.y;
   for(let n=0;n<200;n++){person.fixedUpdate(1/60,m);g.physics.step(1/60);person.update(1/60,1);max=Math.max(max,person.position.y);}
   const p=person.position;
   inputs.push({yaw,delta:Math.hypot(p.x-start.x,p.z-start.z),max,end:p.toArray()});
  }
  for(const offset of [-6,-4,-2,0,2,4,6,8,10])for(const side of [1,-1])for(const angle of [0,40,-40]){
   const along=s+offset;
   if(along<0||along>edge.length)continue;
   const from=point(along,side*(edge.width/2-1.12));
   const onto=point(along,side*(edge.width/2+1.05));
   const roof=ground(onto),road=ground(from);
   if(!(roof>road+.10&&roof<road+.25))continue;
   g.player.teleport(from);
   g.physics.step(1/60);
   const radians=angle*Math.PI/180;
   const want={x:right.x*side*Math.cos(radians)+dir.x*Math.sin(radians),z:right.z*side*Math.cos(radians)+dir.z*Math.sin(radians)};
   const move={x:0,y:0,cameraYaw:Math.atan2(-want.x,-want.z),sprint:false,walk:true,jump:false,aiming:false};
   const step=(n)=>{for(let i=0;i<n;i++){person.fixedUpdate(1/60,move);g.physics.step(1/60);person.update(1/60,1);}};
   step(20);
   move.y=1;
   let passed=false,maxY=person.position.y;
   for(let i=0;i<110;i++){step(1);const p=person.position;
    maxY=Math.max(maxY,p.y);
    const lateral=(p.x-a.x)*right.x+(p.z-a.z)*right.z;
    if(lateral*side>=edge.width/2+.45&&p.y>=roof-.035){passed=true;break;}
   }
   detail.push({along,side,angle,road,roof,passed,maxY,from,end:person.position.toArray()});
  }
  const wallFrom={x:-210,y:0,z:-835};
  g.player.teleport(wallFrom);g.physics.step(1/60);
  let wallPeak=person.position.y;
  const towardWall={x:0,y:1,cameraYaw:0,sprint:false,walk:true,jump:false,aiming:false};
  for(let n=0;n<170;n++){
   person.fixedUpdate(1/60,towardWall);g.physics.step(1/60);person.update(1/60,1);
   wallPeak=Math.max(wallPeak,person.position.y);
  }
  const wall={end:person.position.toArray(),peak:wallPeak,blocked:person.position.z>=-840};
  return {edge:edge.id,len:edge.length,trim:[edge.trimA,edge.trimB],kind:edge.kind,start:start.toArray(),inputs,wall,fail:detail.filter(x=>!x.passed),n:detail.length};
 });
 console.log(JSON.stringify(result,null,2));
 assert.ok(result.n>0,'actual road-to-curb fixtures found');
 assert.equal(result.fail.length, 0, 'all walking approaches cross the collider');
 assert.ok(result.wall.blocked, 'perimeter wall still blocks walking');
} finally {await browser.close();}
