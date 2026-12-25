import test from "node:test";
import assert from "node:assert/strict";
import {resolveOpenMapCollision} from "../../aventura-demo/open-map-renderer.js";

test("player is pushed outside an OSM building footprint",()=>{
 const p={x:0,z:0};
 const hit=resolveOpenMapCollision(p,[{minX:-2,maxX:2,minZ:-2,maxZ:2}],.4);
 assert.equal(hit,true);
 assert.ok(Math.abs(p.x)>=2.39||Math.abs(p.z)>=2.39);
});
test("nearby player and vehicle circles cannot overlap building walls",()=>{
 const p={x:2.2,z:0};
 const hit=resolveOpenMapCollision(p,[{minX:0,maxX:2,minZ:-2,maxZ:2}],.5);
 assert.equal(hit,true);
 assert.ok(p.x>=2.49);
});
test("clear areas remain unaffected by map collision checks",()=>{
 const p={x:8,z:9},before={...p};
 assert.equal(resolveOpenMapCollision(p,[{minX:-2,maxX:2,minZ:-2,maxZ:2}],1),false);
 assert.deepEqual(p,before);
});
