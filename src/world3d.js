import * as THREE from 'three';
import {SECTORS,TEAM_COLORS,TEAM_NAMES} from './engine.js';
const PI=Math.PI,TAU=PI*2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
let seed=1907;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const box=new THREE.BoxGeometry(1,1,1),ball=new THREE.SphereGeometry(1,12,9),cone=new THREE.ConeGeometry(1,1,10),cyl=new THREE.CylinderGeometry(1,1,1,14),ico=new THREE.IcosahedronGeometry(1,1);
const materials=new Map();
const mat=(color,roughness=.88)=>{if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness}));return materials.get(color);};
function mesh(p,g,m,x,y,z,sx=1,sy=1,sz=1,shadow=true){
 const o=new THREE.Mesh(g,typeof m==='string'?mat(m):m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o;
}
const b=(p,c,x,y,z,sx,sy,sz)=>mesh(p,box,c,x,y,z,sx,sy,sz);
const sp=(p,c,x,y,z,sx,sy,sz)=>mesh(p,ball,c,x,y,z,sx,sy,sz);
const cy=(p,c,x,y,z,r,h)=>mesh(p,cyl,c,x,y,z,r,h,r);
const edge=a=>1+.08*Math.sin(3*a+.4)+.07*Math.cos(5*a+.7)+.045*Math.sin(8*a);
const polar=(x,z)=>Math.atan2(z/10.7,x/7.85);
const radial=(x,z)=>Math.hypot(x/7.85,z/10.7)/edge(polar(x,z));
const peak=(x,z,x0,z0,w,h)=>Math.exp(-((x-x0)**2+(z-z0)**2)/w)*h;
function ground(x,z){
 const r=radial(x,z);
 return .68+.28*Math.max(0,1-r)+peak(x,z,.2,-6.1,9,1.65)+peak(x,z,3.3,5.7,7,.54)+.19*Math.sin(x*.77)*Math.cos(z*.62)+.10*Math.cos(x*1.7+z*.55)-Math.max(0,r-.77)*3.75;
}
function groupAt(parent,x,z,y=ground(x,z)){
 const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;
}
function terrain(p){
 const n=152,m=56,vertices=[],colors=[],indices=[];
 const beach=new THREE.Color('#c7b48d'),meadow=new THREE.Color('#667e49'),deep=new THREE.Color('#304f3b'),rock=new THREE.Color('#7c8776'),c=new THREE.Color();
 for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
  const a=TAU*i/n,r=j/m,rr=edge(a)*r,x=Math.cos(a)*7.85*rr,z=Math.sin(a)*10.7*rr,y=ground(x,z);
  vertices.push(x,y,z);c.copy(meadow).lerp(deep,clamp(.5+Math.sin(x*.7)*Math.cos(z*.53)*.4,0,1));
  if(y>1.65)c.lerp(rock,clamp((y-1.65)*.68,0,.8));
  if(r>.72)c.lerp(beach,clamp((r-.72)/.16,0,1));c.multiplyScalar(.89+.12*rnd()+.06*Math.sin(x*6.1+z*4.2));colors.push(c.r,c.g,c.b);
 }
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i,d=a+n+1;indices.push(a,a+1,d,a+1,d+1,d);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
 mesh(p,geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,side:THREE.DoubleSide}),0,0,0,1,1,1,false);
 for(const [r,col,alpha] of [[1.02,'#bbe0d1',.75],[1.075,'#79c0b9',.42],[1.14,'#81bdbb',.22]]){const pts=[];for(let i=0;i<=n;i++){const a=TAU*i/n,rr=r*edge(a);pts.push(new THREE.Vector3(Math.cos(a)*7.85*rr,.045,Math.sin(a)*10.7*rr));}p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:col,transparent:true,opacity:alpha})));}
}
function road(p,points,width=.47){
 const vertices=[],indices=[],n=25;
 for(let j=1;j<points.length;j++){
  const [x,z]=points[j-1],[X,Z]=points[j],dx=X-x,dz=Z-z,L=Math.hypot(dx,dz);
  const steps=Math.max(4,Math.ceil(L*8));
  for(let i=0;i<=steps;i++){const t=i/steps,a=x+dx*t,c=z+dz*t,px=-dz/L*width/2,pz=dx/L*width/2;
   const index=vertices.length/3;vertices.push(a+px,ground(a+px,c+pz)+.035,c+pz,a-px,ground(a-px,c-pz)+.035,c-pz);
   if(i>0)indices.push(index-2,index,index-1,index-1,index,index+1);
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();
 mesh(p,g,new THREE.MeshStandardMaterial({color:'#c0b18c',roughness:1,side:THREE.DoubleSide}),0,0,0,1,1,1,false);
}
const roofGeo=(()=>{const shape=new THREE.Shape();shape.moveTo(-.65,0);shape.lineTo(.65,0);shape.lineTo(0,.42);shape.closePath();const g=new THREE.ExtrudeGeometry(shape,{depth:1.12,bevelEnabled:false});g.translate(0,0,-.56);return g;})();
function house(p,x,z,r=0,i=0,scale=1){
 const g=groupAt(p,x,z,ground(x,z)+.04);g.rotation.y=r;g.scale.setScalar(scale);
 const colors=['#e5d0a0','#c6c4b3','#dfc5a4','#b9cbca'],roofs=['#985f4a','#59766e','#77776d','#ac744a'];
 b(g,'#8d8c7f',0,.06,0,1.27,.12,1.3);b(g,colors[i%4],0,.42,0,1.13,.65,1.05);mesh(g,roofGeo,roofs[i%4],0,.79,0);
 for(let a=0;a<6;a++){b(g,'#736759',-.5+a*.2,.78,.538,.027,.045,1.05);}
 for(const x of [-.33,.33]){b(g,'#334d49',x,.47,.535,.23,.24,.035);b(g,'#e8bc76',x,.47,.557,.16,.16,.02);b(g,'#b9c4a9',x,.47,.573,.025,.19,.02);}
 b(g,'#594b42',0,.31,.548,.22,.40,.04);b(g,'#a2a395',0,.10,.68,.40,.13,.25);
 b(g,'#9b9d8c',.57,.45,-.13,.028,.22,.35);b(g,'#555f59',.59,.45,-.13,.015,.16,.27);
 b(g,'#5d5b4e',.35,1.01,-.18,.13,.42,.14);b(g,'#404940',.35,1.22,-.18,.2,.05,.19);return g;
}
function container(p,x,y,z,color='#73877d',sx=1){
 const g=new THREE.Group();g.position.set(x,y,z);g.scale.setScalar(sx);p.add(g);b(g,color,0,.32,0,.91,.64,1.9);
 for(let i=0;i<8;i++){const Z=-.84+i*.24;for(const X of [-.47,.47])b(g,'#45584e',X,.32,Z,.038,.57,.055);}
 for(const X of [-.48,.48])for(const Y of [.03,.61])b(g,'#c1baa1',X,Y,0,.07,.06,1.96);
 b(g,'#394841',0,.33,.96,.036,.55,.035);return g;
}
function vehicle(p,x,z,team,r=0){
 const g=groupAt(p,x,z);g.rotation.y=r;g.scale.setScalar(.83);
 b(g,'#273b40',0,.23,0,.92,.33,1.5);b(g,team==='azul'?'#3a7488':'#96683f',0,.48,-.07,.88,.40,1.08);
 b(g,'#a1b1a4',0,.70,.17,.55,.12,.62);b(g,'#314b51',0,.72,.36,.50,.08,.21);
 for(const X of [-.49,.49])for(const Z of [-.48,.48]){const wheel=cy(g,'#253239',X,.22,Z,.23,.17);wheel.rotation.z=PI/2;}
 for(const X of [-.28,.28])b(g,'#e3dec0',X,.48,.72,.15,.09,.04);
 return g;
}
function barracks(p,x,z,team){
 const g=groupAt(p,x,z);const c=TEAM_COLORS[team];
 b(g,'#89968a',0,.02,0,2.7,.06,2.35);b(g,'#74867d',0,.58,0,1.65,1.1,1.70);
 b(g,'#4f655e',0,1.16,0,1.84,.12,1.88);for(let i=0;i<5;i++)b(g,'#40534e',-.70+i*.36,1.23,0,.06,.05,1.72);
 for(let i=0;i<3;i++)b(g,'#2d4142',-.51+i*.51,.73,.86,.30,.24,.035);
 b(g,c,-.84,.68,0,.055,.37,1.72);b(g,c,.84,.68,0,.055,.37,1.72);
 b(g,'#4b5650',0,.31,.87,.50,.58,.06);
 cy(g,'#d1cec0',.95,.73,.93,.027,1.46);b(g,c,1.18,1.34,.93,.44,.25,.045);
 return g;
}
function dock(p,x,z){
 const g=groupAt(p,x,z,.32);g.rotation.y=PI/2+.12;
 for(let i=0;i<18;i++)b(g,i%3?'#726b56':'#968469',0,.04,i*.19,1.1,.125,.18);
 for(const X of [-.52,.52])for(let i=0;i<4;i++)cy(g,'#605748',X,.04,i*.94,.065,.70);
 container(g,0,.11,.38,'#8c7350',.43);container(g,0,.11,1.64,'#597e7a',.40);
 return g;
}
function boat(p){
 const g=new THREE.Group();p.add(g);
 mesh(g,ball,'#526a67',0,.025,0,.43,.19,1.13);b(g,'#c6bca1',0,.18,-.11,.62,.13,1.39);
 b(g,'#344c50',0,.34,.03,.38,.25,.42);b(g,'#b2cfbd',0,.40,.26,.28,.11,.05);
 b(g,'#ded2a7',0,.50,.03,.43,.08,.50);cy(g,'#e2e2cc',0,.7,.10,.025,.46);b(g,'#e2b05b',.16,.90,.10,.30,.18,.03);
 return g;
}
function structureRadar(p,x,z){
 const g=groupAt(p,x,z);cy(g,'#687d73',0,.08,0,1.10,.16);b(g,'#748982',0,.28,0,1.17,.52,1.14);
 for(const X of [-.36,.36])for(const Z of [-.34,.34])b(g,'#75837c',X,.85,Z,.08,1.33,.08);
 for(let i=0;i<3;i++){const Y=.55+i*.35;b(g,'#a2b4a1',0,Y,-.34,.80,.06,.06);b(g,'#a2b4a1',.36,Y,0,.06,.06,.78);}
 const antenna=new THREE.Group();antenna.position.set(0,1.56,0);g.add(antenna);
 const dish=mesh(antenna,new THREE.SphereGeometry(.68,24,12,0,TAU,0,PI*.51),new THREE.MeshStandardMaterial({color:'#c5caba',roughness:.6,side:THREE.DoubleSide}),0,.14,0,1,.40,1);dish.rotation.x=PI*.70;
 cy(antenna,'#808e84',0,.12,0,.11,.22);b(antenna,'#bbc8b9',0,.44,-.12,.04,.50,.04);sp(antenna,'#dce3d1',0,.67,-.12,.08,.08,.08);
 return {g,antenna};
}
function lighthouse(p,x,z){
 const g=groupAt(p,x,z);cy(g,'#a1aa9c',0,.09,0,.78,.18);
 for(let i=0;i<5;i++)cy(g,i%2?'#9a5443':'#e6dfc6',0,.35+i*.38,0,.43-i*.026,.38);
 cy(g,'#4b5c52',0,2.04,0,.43,.13);const glowMat=new THREE.MeshBasicMaterial({color:'#f8d781'});
 cy(g,glowMat,0,2.27,0,.27,.32);for(let i=0;i<6;i++){let a=i/6*TAU;b(g,'#354f48',Math.cos(a)*.29,2.27,Math.sin(a)*.29,.04,.40,.04);}
 mesh(g,cone,'#40594e',0,2.57,0,.48,.34,.48);
 const light=new THREE.PointLight('#ffe499',6,7,2);light.position.set(0,2.26,0);g.add(light);
 const beacon=new THREE.Group();beacon.position.set(0,2.31,0);g.add(beacon);
 mesh(beacon,new THREE.ConeGeometry(.70,7,16),new THREE.MeshBasicMaterial({color:'#f9e4a3',transparent:true,opacity:.095,depthWrite:false,side:THREE.DoubleSide}),3.5,0,0,1,1,1,false).rotation.z=PI/2;
 return {g,light,beacon};
}
function instances(parent,geometry,color,entries){
 if(!entries.length)return;
 const inst=new THREE.InstancedMesh(geometry,mat(color),entries.length),o=new THREE.Object3D();
 entries.forEach((e,i)=>{o.position.set(...e.p);o.scale.set(...e.s);o.rotation.set(...(e.r||[0,0,0]));o.updateMatrix();inst.setMatrixAt(i,o.matrix);});
 inst.castShadow=true;inst.receiveShadow=true;parent.add(inst);return inst;
}
function flora(p,exclusions){
 const trunks=[],leaves=[],leaves2=[],leaves3=[],rocks=[];
 for(let i=0;i<260;i++){
  const x=(rnd()-.5)*15,z=(rnd()-.5)*22,r=radial(x,z);
  if(r>.87||exclusions.some(([xx,zz,d])=>Math.hypot(x-xx,z-zz)<d)||Math.abs(x)<.52||Math.abs(z)<.47)continue;
  const y=ground(x,z),s=.60+rnd()*.73;
  trunks.push({p:[x,y+.48*s,z],s:[.065*s,.96*s,.065*s]});
  for(let j=0;j<3;j++){const a=rnd()*TAU,R=.14+.13*rnd(),xx=x+Math.cos(a)*R*s,zz=z+Math.sin(a)*R*s,yy=y+(1.05+j*.13)*s;
   (j===0?leaves:j===1?leaves2:leaves3).push({p:[xx,yy,zz],s:[.43*s,.48*s,.40*s],r:[rnd(),rnd(),rnd()]});
  }
 }
 for(let i=0;i<125;i++){let a=rnd()*TAU,r=.79+rnd()*.17,x=Math.cos(a)*7.85*r*edge(a),z=Math.sin(a)*10.7*r*edge(a);if(exclusions.some(([xx,zz,d])=>Math.hypot(x-xx,z-zz)<d))continue;const s=.09+rnd()*.28;rocks.push({p:[x,ground(x,z)+.015,z],s:[s*1.7,s*.68,s],r:[rnd(),rnd()*TAU,rnd()]});}
 instances(p,cyl,'#776e50',trunks);instances(p,ico,'#2e5944',leaves);instances(p,ico,'#3c6e49',leaves2);instances(p,ico,'#507c4e',leaves3);instances(p,ico,'#879589',rocks);
}
function agent(parent,team){
 const g=new THREE.Group();parent.add(g);
 const jacket=new THREE.MeshStandardMaterial({color:TEAM_COLORS[team],roughness:.77});
 sp(g,jacket,0,.40,0,.18,.23,.15);b(g,'#39494a',0,.39,-.12,.19,.29,.11);sp(g,'#d9b79a',0,.65,.015,.13,.14,.12);
 sp(g,jacket,0,.74,-.015,.17,.085,.16);b(g,'#273d42',0,.677,.116,.17,.055,.045);
 const legs=[b(g,'#34494c',-.071,.135,0,.11,.25,.11),b(g,'#34494c',.071,.135,0,.11,.25,.11)];
 const arms=[b(g,jacket,-.21,.42,0,.095,.24,.11),b(g,jacket,.21,.42,0,.095,.24,.11)];
 const shadow=mesh(g,new THREE.CircleGeometry(.23,20),new THREE.MeshBasicMaterial({color:'#233535',transparent:true,opacity:.20,depthWrite:false}),0,.012,0,1,1,1,false);shadow.rotation.x=-PI/2;
 g.scale.setScalar(1.12);
 return {g,jacket,legs,arms};
}
const WATER_VS=`varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const WATER_FS=`varying vec2 v;uniform float time;uniform float mood;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}void main(){vec2 p=v;float a=atan(p.y/10.7,p.x/7.85);float rr=length(vec2(p.x/7.85,p.y/10.7))/(1.+.08*sin(-3.*a+.4)+.07*cos(-5.*a+.7)+.045*sin(-8.*a));float coast=exp(-max(rr-1.,0.)*7.);float deep=clamp((rr-.95)*.7,0.,1.);float wave=sin(p.x*1.7+p.y*2.3-time*1.2+noise(p*.32)*5.)*.5+sin(p.x*.6-p.y*2.1+time*.8+noise(p*.5)*3.)*.5;float shimmer=pow(max(0.,sin(p.x*2.8+p.y*3.9-time*.9+noise(p*.48)*6.)),14.)*.07;vec3 c=mix(vec3(.055,.22,.28),vec3(.11,.44,.47),coast);c=mix(c,vec3(.035,.11,.17),deep*.65);c+=wave*.025+shimmer;float foam=exp(-abs(rr-1.026)*125.)*(.55+.45*noise(p*2.+time*.4));c=mix(c,vec3(.69,.83,.79),foam*.68);c=mix(c,c*.68,mood*.5);gl_FragColor=vec4(c,1.);}`;
export class WorldView{
 constructor(node,labelNode){
  this.node=node;this.labels=labelNode;this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#102b34');this.scene.fog=new THREE.FogExp2('#183b43',.009);
  this.camera=new THREE.OrthographicCamera(-10,10,14,-14,.1,110);
  this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.03;node.append(this.renderer.domElement);
  const hemi=new THREE.HemisphereLight('#bce0ed','#273c38',2.25);this.scene.add(hemi);this.hemi=hemi;
  const sun=new THREE.DirectionalLight('#ffedc1',3.35);sun.position.set(-12,24,15);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-15,right:15,top:17,bottom:-17,near:2,far:60});sun.shadow.bias=-.00025;sun.shadow.normalBias=.035;this.scene.add(sun);this.sun=sun;
  this.water=new THREE.ShaderMaterial({uniforms:{time:{value:0},mood:{value:0}},vertexShader:WATER_VS,fragmentShader:WATER_FS});
  const ocean=mesh(this.scene,new THREE.PlaneGeometry(150,150),this.water,0,-.055,0,1,1,1,false);ocean.rotation.x=-PI/2;
  this.land=new THREE.Group();this.scene.add(this.land);terrain(this.land);
  const exclusions=[];
  const pathList=[[[0,-7],[0,-2],[-3.8,.2],[0,2],[3.7,6]], [[-5.15,6],[0,4],[0,-2],[4.5,-6.4]],[[0,-2],[3.9,-1],[3.7,6]], [[-3.8,.2],[-5.15,6]]];
  for(const path of pathList){road(this.land,path,.56);for(const [x,z] of path)exclusions.push([x,z,1.1]);}
  this.radar=structureRadar(this.land,0,-7.4);this.faro=lighthouse(this.land,3.7,6);exclusions.push([0,-7,2.15],[3.7,6,2.1],[-3.8,.2,2.25]);
  const port=groupAt(this.land,-3.8,.2);b(port,'#77857e',0,.04,0,2.65,.08,2.15);
  container(port,.7,.09,-.65,'#976f57',.70);container(port,-.7,.09,-.6,'#527e78',.70);container(port,.66,.09,.64,'#8f9066',.65);
  dock(this.land,-6.65,.15);this.boats=[boat(this.scene),boat(this.scene)];
  const bases=[[-4.75,5.75,'azul'],[3.85,-5.5,'ambar']];for(const[x,z,team]of bases){barracks(this.land,x,z,team);vehicle(this.land,x+(team==='azul'?1.5:-1.5),z+.15,team,team==='azul'?-.5:.5);exclusions.push([x,z,2.0]);}
  const houses=[[-1.8,-3.3,.2],[-3.4,-4.4,-.4],[2.2,-2.1,.45],[3.8,.6,1.1],[-1.3,1.5,.05],[-1.7,5.2,.6],[1,7.2,.5],[-3.3,2.8,-.2],[1.2,-4.4,0],[-4.2,-1.8,.9],[1.7,3.7,.2]];
  houses.forEach(([x,z,r],i)=>{house(this.land,x,z,r,i,.65+(i%3)*.08);exclusions.push([x,z,1.02]);});
  flora(this.land,exclusions);
  // Three clearly visible control point markers; no geographic/real world map.
  this.zones=new Map();for(const data of SECTORS){
   const center=groupAt(this.land,data.x,data.z,ground(data.x,data.z)+.04);
   const zoneMat=new THREE.MeshBasicMaterial({color:'#d6d9be',transparent:true,opacity:.24,depthWrite:false,side:THREE.DoubleSide});
   const ring=mesh(center,new THREE.RingGeometry(1.22,1.40,72),zoneMat,0,.045,0,1,1,1,false);ring.rotation.x=-PI/2;
   const outline=mesh(center,new THREE.RingGeometry(1.41,1.46,72),new THREE.MeshBasicMaterial({color:'#d6d9be',transparent:true,opacity:.78,depthWrite:false,side:THREE.DoubleSide}),0,.05,0,1,1,1,false);outline.rotation.x=-PI/2;
   const pulse=mesh(center,new THREE.RingGeometry(1.38,1.46,64),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}),0,.07,0,1,1,1,false);pulse.rotation.x=-PI/2;
   cy(center,'#bbc6bc',.85,.63,.70,.027,1.25);const flag=b(center,'#d2d1b7',1.03,1.15,.70,.31,.23,.035);flag.material=mat('#d2d1b7').clone();
   const label=document.createElement('div');label.className='zone-label';label.innerHTML='<b></b><small></small>';this.labels.append(label);
   this.zones.set(data.id,{data,center,ring,outline,pulse,flag,label});
  }
  this.people=new Map();this.tmp=new THREE.Vector3();this.effect=null;this.state=null;this.rotation=.15;this.zoom=1;this.lastTime=0;
  this.fx=new THREE.Group();this.scene.add(this.fx);this.particles=[];for(let i=0;i<38;i++)this.particles.push(mesh(this.fx,ball,new THREE.MeshBasicMaterial({color:'#ffe6af',transparent:true,opacity:.8}),0,-20,0,.09,.09,.09,false));
  this.resize=()=>{const w=node.clientWidth,h=node.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);let aspect=w/h,worldWidth=Math.max(17.6,22.0*aspect);worldWidth/=this.zoom;this.camera.left=-worldWidth/2;this.camera.right=worldWidth/2;this.camera.top=worldWidth/2/aspect;this.camera.bottom=-worldWidth/2/aspect;this.camera.updateProjectionMatrix();};
  this.resizeObserver=new ResizeObserver(this.resize);this.resizeObserver.observe(node);this.resize();this.start=performance.now();this.renderer.setAnimationLoop(time=>this.animate(time));
 }
 update(s){
  this.state=s;this.effect=s.effect&&Date.now()-s.effect.at<6500?s.effect:null;
  const active=[...s.citizens].sort((a,b)=>b.lastSeen-a.lastSeen).slice(0,52);
  for(const [id,p] of this.people)if(!active.some(c=>c.id===id)){this.land.remove(p.g);p.label.remove();p.jacket.dispose();this.people.delete(id);}
  for(const c of active){
   let o=this.people.get(c.id);
   if(!o){o=agent(this.land,c.team);o.seed=c.seed;const spawn=c.team==='azul'?[-4.5,5.4]:[3.6,-5.6];o.x=spawn[0]+(rnd()-.5);o.z=spawn[1]+(rnd()-.5);o.label=document.createElement('span');o.label.className='person-label';this.labels.appendChild(o.label);this.people.set(c.id,o);}
   o.team=c.team;o.jacket.color.set(TEAM_COLORS[c.team]);o.seed=c.seed;o.label.textContent='@'+c.name;o.label.dataset.team=c.team;o.target=c.target;o.lastSeen=c.lastSeen;o.activity=c.activity;
  }
  for(const data of s.sectors){
   const zone=this.zones.get(data.id);if(!zone)continue;const color=data.owner?TEAM_COLORS[data.owner]:'#d8dbbf';zone.ring.material.color.set(color);zone.outline.material.color.set(color);zone.flag.material.color.set(color);zone.label.dataset.owner=data.owner||'neutral';
   zone.label.querySelector('b').textContent=zone.data.short;zone.label.querySelector('small').textContent=data.owner?TEAM_NAMES[data.owner]+' '+Math.abs(data.control)+'%':Math.abs(data.control)>0?(data.control>0?'COBALTO':'ÁMBAR')+' '+Math.abs(data.control)+'%':'EN DISPUTA';zone.lastPulse=data.pulse;zone.pulseTeam=data.pulseTeam;
  }
 }
 setZoom(z){this.zoom=clamp(z,.95,1.22);this.resize();}
 rotate(){this.rotation+=PI/2;}
 animate(time){
  const t=(time-this.start)/1000,dt=clamp((time-(this.lastTime||time))/1000,0,.07);this.lastTime=time;
  this.water.uniforms.time.value=t;this.water.uniforms.mood.value=.18+.12*Math.sin(t*.08);
  this.radar.antenna.rotation.y=t*.65;this.faro.beacon.rotation.y=t*.55;this.faro.light.intensity=5+Math.sin(t*1.2)*1.4;
  for(let i=0;i<this.boats.length;i++){const a=t*.025+i*PI+.2,r=11.2+i;const p=this.boats[i];p.position.set(Math.cos(a)*r,.17+Math.sin(t+i)*.045,Math.sin(a)*r);p.rotation.y=-a+PI*.5;p.rotation.z=Math.sin(t*1.4+i)*.055;}
  const ang=this.rotation+Math.sin(t*.075)*.035;this.camera.position.set(Math.sin(ang)*18,31,Math.cos(ang)*18);this.camera.lookAt(0,.1,0);
  const w=this.node.clientWidth,h=this.node.clientHeight,used=[];
  for(const zone of this.zones.values()){
   const age=zone.lastPulse?(Date.now()-zone.lastPulse)/1000:99;
   zone.pulse.material.opacity=age<1.8?Math.max(0,1-age/1.8)*.84:0;zone.pulse.material.color.set(TEAM_COLORS[zone.pulseTeam]||'#fef1db');zone.pulse.scale.setScalar(1+clamp(age,0,1.8)*.75);
   this.tmp.set(zone.data.x,ground(zone.data.x,zone.data.z)+1.3,zone.data.z).project(this.camera);const x=(.5+this.tmp.x*.5)*w,y=(.5-this.tmp.y*.5)*h;
   zone.label.style.transform=`translate(-50%,-100%) translate(${x}px,${y}px)`;used.push({x,y:y-13,w:100,h:31});
  }
  const ordered=[...this.people.values()].sort((a,b)=>b.lastSeen-a.lastSeen);
  ordered.forEach((o,i)=>{
   const zone=SECTORS.find(s=>s.id===o.target)||SECTORS[0],a=(o.seed%628)/100+(t*.025),r=1.6+(o.seed%7)*.16,tx=zone.x+Math.sin(a)*r,tz=zone.z+Math.cos(a)*r;
   const dx=tx-o.x,dz=tz-o.z,d=Math.hypot(dx,dz),step=Math.min(d,dt*2.0);if(d>.04){o.x+=dx/d*step;o.z+=dz/d*step;o.g.rotation.y=Math.atan2(dx,dz);}
   const walking=d>.12,walk=walking?Math.sin(t*10+o.seed)*.56:0;
   o.g.position.set(o.x,Math.max(.05,ground(o.x,o.z))+.035+(walking?Math.abs(Math.sin(t*10+o.seed))*.035:0),o.z);
   o.legs[0].rotation.x=walk;o.legs[1].rotation.x=-walk;o.arms[0].rotation.x=-walk*.7;o.arms[1].rotation.x=walk*.7;
   this.tmp.set(o.x,Math.max(.05,ground(o.x,o.z))+1.03,o.z).project(this.camera);const x=(.5+this.tmp.x*.5)*w,y=(.5-this.tmp.y*.5)*h;
   const labelWidth=Math.min(114,Math.max(50,o.label.textContent.length*6.4)),blocked=used.some(u=>Math.abs(x-u.x)<(u.w+labelWidth)/2&&Math.abs(y-u.y)<20);
   o.label.hidden=i>15||blocked||x<12||x>w-12||y<0||y>h;
   if(!o.label.hidden){used.push({x,y,w:labelWidth,h:18});o.label.style.transform=`translate(-50%,-100%) translate(${x}px,${y}px)`;}
  });
  const fx=this.effect,age=fx?(Date.now()-fx.at)/1000:99,loc=SECTORS.find(x=>x.id===fx?.sector)||{x:0,z:0};
  for(let i=0;i<this.particles.length;i++){const p=this.particles[i],festival=fx?.kind==='festival'||fx?.kind==='victory';
   if(age>=0&&age<(festival?5:1.3)){let a=TAU*i/this.particles.length+age*.42,r=(festival?.5:1)+age*(festival?1.3:.8);p.position.set(loc.x+Math.cos(a)*r,Math.max(.3,ground(loc.x,loc.z))+.4+age*(festival?1.2:.4)+Math.sin(i+age)*.35,loc.z+Math.sin(a)*r);p.material.color.set(festival?(i%2?'#ffc360':'#e4fffc'):TEAM_COLORS[fx.team]||'#fff1cf');p.material.opacity=Math.max(.1,1-age/(festival?5:1.3));p.scale.setScalar(festival?.09+.045*Math.sin(t*7+i)**2:.09);}else p.position.y=-20;
  }
  this.renderer.render(this.scene,this.camera);
 }
}
