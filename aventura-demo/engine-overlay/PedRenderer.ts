import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, type Group } from 'three';
import type { Ped } from '../../entities/Ped';
import { computePedPartMatrices, PED_PART_COUNT, type PedPalette } from '../../gfx/PedBuilder';
import { PedConfig } from './config';

type Ring = { y:number; x:number; z:number; forward?:number; secondary?:number; shade?:number; };
type Shape = { geometry:BufferGeometry; accents:InstancedBufferAttribute; };
type Outline = (ring:Ring,n:number,sin:number,cos:number)=>[number,number,number];

function shape(profile:Ring[],sides:number,capacity:number,custom?:Outline):Shape {
 const positions:number[]=[], detail:number[]=[], fabric:number[]=[], indices:number[]=[];
 for(let row=0;row<profile.length;row++){
  const ring=profile[row];
  for(let col=0;col<sides;col++){
   const a=col/sides*Math.PI*2,sn=Math.sin(a),cs=Math.cos(a);
   const v: [number,number,number]=[sn*ring.x,ring.y,cs*ring.z+(ring.forward??0)];
   if(custom){const d=custom(ring,a,sn,cs);v[0]+=d[0];v[1]+=d[1];v[2]+=d[2];}
   positions.push(...v);fabric.push(ring.secondary??0);
   detail.push((ring.shade??1)*(.94+Math.cos(a-.2)*.05+Math.cos(a*3)*.02));
  }
 }
 for(let row=0;row<profile.length-1;row++){
  for(let col=0;col<sides;col++){
   const a=row*sides+col,b=row*sides+(col+1)%sides,c=a+sides,d=b+sides;
   indices.push(a,b,c,b,d,c);
  }
 }
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
 geometry.setAttribute('tikkFabric',new Float32BufferAttribute(fabric,1));
 geometry.setAttribute('tikkDetail',new Float32BufferAttribute(detail,1));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 const accents=new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage);
 geometry.setAttribute('tikkSecondary',accents);
 return {geometry,accents};
}

/** Compact layered clothing/anatomy in the same seven instanced submissions as the old fallback. */
export class PedRenderer {
 readonly capacity=PedConfig.sim.capacity;
 private readonly meshes:InstancedMesh[]=[];
 private readonly material:MeshStandardMaterial;
 private readonly shapes:Shape[];
 private readonly freeSlots:number[]=[];
 private readonly matrices:Matrix4[]=[];
 private readonly color=new Color();
 private readonly palettes:(readonly number[]|undefined)[]=[];
 private drawCount=0;

 constructor(private readonly root:Group){
  const cap=this.capacity;
  const head=shape([
   {y:-.142,x:.025,z:.035,forward:.01},{y:-.113,x:.075,z:.08,forward:.012},
   {y:-.071,x:.098,z:.101},{y:-.018,x:.107,z:.096},{y:.023,x:.109,z:.103},
   {y:.06,x:.107,z:.107},{y:.112,x:.084,z:.091},{y:.135,x:0,z:0},
  ],12,cap,(r,_a,sn,cs)=>{
   const nose=r.y===-.018||r.y===.023 ? .035*Math.max(cs,0)**13 : 0;
   const ear=(r.y===-.018||r.y===.023 ? .009 : 0)*Math.abs(sn)**6;
   return [Math.sign(sn)*ear,0,nose];
  });
  const hair=shape([
   {y:-.125,x:.017,z:.066,forward:-.01},{y:-.086,x:.084,z:.094,forward:-.01,shade:.7},
   {y:-.042,x:.109,z:.107,forward:-.009},{y:.012,x:.107,z:.112},{y:.043,x:.083,z:.088},
   {y:.064,x:0,z:0},
  ],12,cap,(r,a,sn,cs)=>{
   const edge=(r.y<-.035 ? .075*Math.max(cs,0)**2+.018*sn : .011*Math.sin(a*3+.8));
   return [r.y>0?.014:0,edge,0];
  });
  const torso=shape([
   {y:-.334,x:0,z:0},{y:-.311,x:.156,z:.095,shade:.8},
   {y:-.287,x:.175,z:.112},{y:-.15,x:.164,z:.105},{y:.04,x:.20,z:.14},
   {y:.174,x:.227,z:.142},{y:.218,x:.209,z:.13},{y:.263,x:.115,z:.092,shade:.84},
   {y:.266,x:.081,z:.076,shade:.7},{y:.278,x:.074,z:.067,secondary:1},
   {y:.373,x:.061,z:.061,secondary:1},{y:.393,x:0,z:0,secondary:1},
  ],12,cap);
  const arm=shape([
   {y:-.641,x:0,z:0,secondary:1},{y:-.618,x:.034,z:.045,secondary:1},
   {y:-.560,x:.042,z:.052,secondary:1},{y:-.515,x:.035,z:.038,secondary:1},
   {y:-.398,x:.044,z:.044,secondary:1},{y:-.27,x:.051,z:.051,secondary:1},
   {y:-.247,x:.052,z:.055,secondary:1},{y:-.243,x:.064,z:.064,shade:.78},
   {y:-.211,x:.066,z:.068},{y:-.073,x:.074,z:.071},{y:.023,x:.057,z:.057},{y:.049,x:0,z:0},
  ],8,cap);
  const leg=shape([
   {y:-.864,x:0,z:0,forward:.027,secondary:1},{y:-.857,x:.059,z:.103,forward:.054,secondary:1,shade:.68},
   {y:-.834,x:.061,z:.115,forward:.052,secondary:1},{y:-.792,x:.053,z:.103,forward:.042,secondary:1},
   {y:-.746,x:.048,z:.074,forward:.008,secondary:1},{y:-.742,x:.05,z:.061,shade:.8},
   {y:-.701,x:.05,z:.054},{y:-.596,x:.059,z:.066},{y:-.42,x:.062,z:.07,forward:.016},
   {y:-.20,x:.078,z:.084},{y:-.028,x:.093,z:.095},{y:.027,x:0,z:0},
  ],8,cap);
  this.shapes=[head,hair,torso,arm,arm,leg,leg];
  this.material=new MeshStandardMaterial({color:0xffffff,roughness:.84,metalness:0});
  this.material.onBeforeCompile=(shader)=>{
   shader.vertexShader=shader.vertexShader.replace('#include <color_pars_vertex>',`#include <color_pars_vertex>
attribute float tikkFabric;
attribute float tikkDetail;
attribute vec3 tikkSecondary;`);
   shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
vColor.rgb=mix(vColor.rgb,tikkSecondary,tikkFabric)*tikkDetail;
#endif`);
  };
  this.material.customProgramCacheKey=()=> 'tikk-shaped-crowd-v1';
  for(let i=0;i<PED_PART_COUNT;i++){
   const mesh=new InstancedMesh(this.shapes[i].geometry,this.material,cap);
   mesh.instanceMatrix.setUsage(DynamicDrawUsage);mesh.frustumCulled=false;
   mesh.castShadow=true;mesh.receiveShadow=false;mesh.name='peds-part-'+i;
   for(let k=0;k<cap;k++)mesh.setColorAt(k,this.color.setHex(0xffffff));
   mesh.instanceColor?.setUsage(DynamicDrawUsage);
   mesh.count=0;this.meshes.push(mesh);root.add(mesh);this.matrices.push(new Matrix4());
  }
  for(let k=cap-1;k>=0;k--)this.freeSlots.push(k);
 }
 acquire(palette:PedPalette):number{
  const slot=this.freeSlots.pop();
  if(slot===undefined)return -1;
  this.setPalette(slot,palette);return slot;
 }
 release(slot:number):void{
  if(slot<0)return;
  this.palettes[slot]=undefined;this.freeSlots.push(slot);
 }
 setPalette(slot:number,palette:PedPalette):void{
  this.palettes[slot]=[palette.skin,palette.hair,palette.shirt,palette.shirt,palette.shirt,palette.pants,palette.pants,palette.shoes];
 }
 write(ped:Ped):void{
  const colors=this.palettes[ped.instanceIndex];
  if(!colors||ped.vehicle||!ped.active||(ped as Ped&{tikkSkinned?:boolean}).tikkSkinned)return;
  const slot=this.drawCount++;
  computePedPartMatrices(ped.pose,ped.heading,ped.position,this.matrices,ped.ragdolled?ped.bodyQuat:undefined);
  for(let i=0;i<PED_PART_COUNT;i++){
   const mesh=this.meshes[i];
   mesh.setMatrixAt(slot,this.matrices[i]);mesh.setColorAt(slot,this.color.setHex(colors[i]));
   if(i===2||i===3||i===5){
    const accent=this.color.setHex(colors[i===5?7:0]);
    this.shapes[i].accents.setXYZ(slot,accent.r,accent.g,accent.b);
   }
  }
 }
 commit():void{
  for(const mesh of this.meshes){
   mesh.count=this.drawCount;if(!this.drawCount)continue;
   mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,this.drawCount*mesh.instanceMatrix.itemSize);
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor){
    mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,this.drawCount*mesh.instanceColor.itemSize);
    mesh.instanceColor.needsUpdate=true;
   }
  }
  if(this.drawCount)for(const part of [2,3,5]){
   const a=this.shapes[part].accents;
   a.clearUpdateRanges();a.addUpdateRange(0,this.drawCount*a.itemSize);a.needsUpdate=true;
  }
  this.drawCount=0;
 }
 dispose():void{
  for(const mesh of this.meshes){this.root.remove(mesh);mesh.dispose();}
  for(const shape of new Set(this.shapes))shape.geometry.dispose();
  this.material.dispose();
 }
}
