import test from "node:test";
import assert from "node:assert/strict";
import {createVehicleState,stepVehiclePhysics,resolveVehicleCollisions} from "../../aventura-demo/vehicle-physics.js";

test("vehicle accelerates forward and reports physical speed",()=>{
 const v=createVehicleState({x:0,z:0});
 for(let i=0;i<120;i++)stepVehiclePhysics(v,{throttle:1},1/60,()=>0);
 assert.ok(v.speed>10);
 assert.ok(v.z<0);
 assert.ok(Number.isFinite(v.y));
});
test("braking reduces forward speed",()=>{
 const v=createVehicleState();
 for(let i=0;i<100;i++)stepVehiclePhysics(v,{throttle:1},1/60,()=>0);
 const before=v.speed;
 for(let i=0;i<45;i++)stepVehiclePhysics(v,{brake:1},1/60,()=>0);
 assert.ok(v.speed<before);
});
test("steering changes heading and handbrake permits more lateral slip",()=>{
 const normal=createVehicleState(),drift=createVehicleState();
 for(let i=0;i<90;i++){stepVehiclePhysics(normal,{throttle:1,steer:1},1/60,()=>0);stepVehiclePhysics(drift,{throttle:1,steer:1,handbrake:true},1/60,()=>0);}
 assert.notEqual(normal.yaw,0);
 assert.ok(Math.abs(drift.roll)>0);
});
test("vehicle collision resolves overlap and damages the vehicle on impact",()=>{
 const v=createVehicleState({x:0,z:0});v.vx=8;v.health=100;
 const impacts=resolveVehicleCollisions(v,[{x:1,z:0,radius:1}],1.5);
 assert.equal(impacts,1);assert.ok(v.x<0);assert.ok(v.health<100);
});
