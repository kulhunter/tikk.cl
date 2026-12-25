const CENTER={lat:-33.4489,lon:-70.6693};
const METERS_LAT=111132;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function project(lat,lon,center=CENTER){return {x:(lon-center.lon)*111320*Math.cos(center.lat*Math.PI/180),z:-(lat-center.lat)*METERS_LAT};}
function polygonShape(THREE,coords,center=CENTER){
  if(!Array.isArray(coords)||coords.length<4)return null;
  const pts=coords.map(p=>project(p.lat,p.lon,center));
  const shape=new THREE.Shape();
  shape.moveTo(pts[0].x,-pts[0].z);
  for(let i=1;i<pts.length;i++)shape.lineTo(pts[i].x,-pts[i].z);
  shape.closePath();return shape;
}
function roadMesh(THREE,coords,width,material,terrain,center=CENTER){
  if(!Array.isArray(coords)||coords.length<2)return null;
  const vertices=[],indices=[];
  for(let i=1;i<coords.length;i++){
    const a=project(coords[i-1].lat,coords[i-1].lon,center),b=project(coords[i].lat,coords[i].lon,center);
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);if(len<.1)continue;
    const nx=-dz/len*width/2,nz=dx/len*width/2,base=vertices.length/3;
    for(const p of [{x:a.x+nx,z:a.z+nz},{x:a.x-nx,z:a.z-nz},{x:b.x+nx,z:b.z+nz},{x:b.x-nx,z:b.z-nz}])
      vertices.push(p.x,terrain(p.x,p.z)+.075,p.z);
    indices.push(base,base+2,base+1,base+1,base+2,base+3);
  }
  if(!vertices.length)return null;
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);mesh.receiveShadow=true;return mesh;
}
function makeLabel(THREE,text){
  const canvas=document.createElement("canvas");canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext("2d");ctx.fillStyle="rgba(8,18,22,.82)";ctx.beginPath();ctx.roundRect(4,4,504,120,22);ctx.fill();
  ctx.font="bold 34px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#f5d38a";ctx.fillText(String(text).slice(0,28),256,64);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));
  sprite.scale.set(12,3,1);return sprite;
}
export function renderOpenMap(THREE,scene,data,heightAt,origin=CENTER){
  const mapCenter={lat:Number.isFinite(Number(origin.lat))?Number(origin.lat):CENTER.lat,lon:Number.isFinite(Number(origin.lon))?Number(origin.lon):CENTER.lon};
  const group=new THREE.Group();group.name="tikk-openstreetmap";
  const roadMaterials={
    major:new THREE.MeshStandardMaterial({color:0x454a4a,roughness:1}),
    minor:new THREE.MeshStandardMaterial({color:0x686b66,roughness:1}),
    path:new THREE.MeshStandardMaterial({color:0x927f62,roughness:1})
  };
  const buildingMaterial=new THREE.MeshStandardMaterial({color:0xb8b2a5,roughness:.88,metalness:.02});
  const poiMaterial=new THREE.MeshStandardMaterial({color:0xf5d38a,emissive:0x5a3810,roughness:.45});
  let buildings=0,roads=0,places=0;const colliders=[];
  for(const el of data.elements||[]){
    const tags=el.tags||{},coords=el.geometry;
    if(tags.highway&&Array.isArray(coords)){
      const kind=["motorway","trunk","primary","secondary","tertiary"].includes(tags.highway)?"major":["footway","path","steps","pedestrian"].includes(tags.highway)?"path":"minor";
      const width=kind==="major"?Math.max(3,Math.min(8,Number(tags.width)||5)):kind==="path"?1.15:Math.max(1.8,Math.min(4,Number(tags.width)||2.8));
      const mesh=roadMesh(THREE,coords,width,roadMaterials[kind],heightAt,mapCenter);if(mesh){group.add(mesh);roads++;}
    }
    if(tags.building&&Array.isArray(coords)&&coords.length>=4){
      const shape=polygonShape(THREE,coords,mapCenter);if(!shape)continue;
      const projected=coords.map(p=>project(p.lat,p.lon,mapCenter));
      const xs=projected.map(p=>p.x),zs=projected.map(p=>p.z);
      colliders.push({minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)});
      const levels=clamp(Number(tags["building:levels"])||2,1,35);
      const h=clamp(Number(String(tags.height||"").replace(/[^0-9.]/g,""))||levels*3.1,3,110);
      const geo=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false,curveSegments:1});
      geo.rotateX(-Math.PI/2);
      const mesh=new THREE.Mesh(geo,buildingMaterial.clone());
      const center=coords.reduce((a,p)=>({lat:a.lat+p.lat/lonSafe(coords.length),lon:a.lon+p.lon/lonSafe(coords.length)}),{lat:0,lon:0});
      const c=project(center.lat,center.lon,mapCenter);mesh.position.y=heightAt(c.x,c.z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);buildings++;
    }
    if((tags.tourism||tags.amenity||tags.historic)&&el.type==="node"){
      const p=project(el.lat,el.lon,mapCenter),base=heightAt(p.x,p.z);
      const marker=new THREE.Mesh(new THREE.CylinderGeometry(.32,.48,1.2,8),poiMaterial);
      marker.position.set(p.x,base+.65,p.z);group.add(marker);
      const label=makeLabel(THREE,tags.name||tags.tourism||tags.amenity||tags.historic);label.position.set(p.x,base+3,p.z);group.add(label);places++;
    }
  }
  scene.add(group);
  return {group,buildings,roads,places,colliders,source:data.source||"© OpenStreetMap contributors"};
}
function lonSafe(n){return Math.max(1,n);}


// Circle-vs-building-footprint resolution for the streamed OSM geometry.
export function resolveOpenMapCollision(position,colliders=[],radius=.4){
  let hit=false;
  for(const box of colliders){
    const cx=clamp(position.x,box.minX,box.maxX),cz=clamp(position.z,box.minZ,box.maxZ);
    let dx=position.x-cx,dz=position.z-cz,d=Math.hypot(dx,dz);
    const inside=position.x>=box.minX&&position.x<=box.maxX&&position.z>=box.minZ&&position.z<=box.maxZ;
    if(inside){
      const edges=[
        {d:position.x-box.minX,x:box.minX-radius,z:position.z},
        {d:box.maxX-position.x,x:box.maxX+radius,z:position.z},
        {d:position.z-box.minZ,x:position.x,z:box.minZ-radius},
        {d:box.maxZ-position.z,x:position.x,z:box.maxZ+radius}
      ].sort((a,b)=>a.d-b.d);
      position.x=edges[0].x;position.z=edges[0].z;hit=true;continue;
    }
    if(d>=radius||d===0)continue;
    const push=(radius-d)/(d||1);position.x+=dx*push;position.z+=dz*push;hit=true;
  }
  return hit;
}
