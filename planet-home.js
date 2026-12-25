(()=>{"use strict";
const $=id=>document.getElementById(id);
const canvas=document.createElement("canvas");canvas.id="planet-canvas";canvas.setAttribute("aria-label","Globo interactivo de la Tierra");canvas.style.cssText="position:absolute;inset:0;display:block;touch-action:none;cursor:grab";
$("map").replaceChildren(canvas);
const ctx=canvas.getContext("2d",{alpha:false});
const state={yaw:-70.6693*Math.PI/180,pitch:33.4489*Math.PI/180,zoom:1,drag:false,moved:false,lastX:0,lastY:0,selected:null};
const TAU=Math.PI*2;
const land=[
[[-168,70],[-150,60],[-130,55],[-124,48],[-125,40],[-117,32],[-108,25],[-98,20],[-90,16],[-83,9],[-78,8],[-80,18],[-88,22],[-97,28],[-105,32],[-112,42],[-120,50],[-130,55],[-140,60],[-155,65],[-168,70]],
[[-81,12],[-75,8],[-70,10],[-62,7],[-52,3],[-45,-5],[-48,-15],[-54,-24],[-58,-34],[-66,-54],[-72,-48],[-75,-35],[-79,-20],[-81,-5],[-81,12]],
[[-10,72],[5,71],[22,65],[35,58],[45,48],[38,40],[30,35],[25,30],[18,20],[10,10],[2,5],[-8,5],[-16,15],[-17,28],[-12,37],[-10,48],[-20,58],[-10,72]],
[[30,70],[55,68],[75,60],[95,55],[120,50],[135,45],[145,38],[135,30],[120,22],[110,10],[100,5],[95,-5],[80,-8],[70,5],[60,20],[50,30],[42,40],[35,52],[30,70]],
[[112,-11],[130,-12],[145,-18],[153,-27],[145,-39],[130,-43],[116,-34],[112,-22],[112,-11]],
[[-52,83],[-25,80],[-20,70],[-35,60],[-50,60],[-60,70],[-52,83]],
[[47,-13],[50,-18],[49,-25],[45,-25],[43,-17],[47,-13]],
[[130,32],[140,35],[145,42],[142,46],[136,42],[130,32]],
[[95,5],[110,0],[120,-5],[130,-4],[125,-10],[112,-8],[105,-3],[95,5]]
];
function resize(){const dpr=Math.min(devicePixelRatio||1,2),w=innerWidth,h=innerHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);canvas.style.width=w+"px";canvas.style.height=h+"px";ctx.setTransform(dpr,0,0,dpr,0,0);draw();}
function project(lon,lat,cx,cy,r){
 const dl=lon*Math.PI/180-state.yaw,p=lat*Math.PI/180,cp=state.pitch;
 const x=Math.cos(p)*Math.sin(dl),y=Math.sin(p)*Math.cos(cp)-Math.cos(p)*Math.cos(dl)*Math.sin(cp),z=Math.sin(p)*Math.sin(cp)+Math.cos(p)*Math.cos(dl)*Math.cos(cp);
 return {x:cx+r*x,y:cy-r*y,z};
}
function draw(){
 const w=innerWidth,h=innerHeight,cx=w*.58,cy=h*.49,r=Math.min(w*.47,h*.46)*state.zoom;
 ctx.fillStyle="#07121b";ctx.fillRect(0,0,w,h);
 const bg=ctx.createRadialGradient(cx,cy,r*.5,cx,cy,r*1.65);bg.addColorStop(0,"#143947");bg.addColorStop(1,"#07121b");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 for(let i=0;i<180;i++){const x=(i*7919%997)/997*w,y=(i*3571%991)/991*h;ctx.fillStyle="rgba(211,229,226,"+((i%5+1)/22)+")";ctx.fillRect(x,y,1.2,1.2);}
 const glow=ctx.createRadialGradient(cx,cy,r*.86,cx,cy,r*1.16);glow.addColorStop(0,"rgba(76,177,190,0)");glow.addColorStop(.82,"rgba(76,177,190,.08)");glow.addColorStop(1,"rgba(76,177,190,0)");ctx.fillStyle=glow;ctx.beginPath();ctx.arc(cx,cy,r*1.18,0,TAU);ctx.fill();
 ctx.save();ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.clip();
 const ocean=ctx.createRadialGradient(cx-r*.35,cy-r*.4,r*.05,cx,cy,r*1.2);ocean.addColorStop(0,"#28677a");ocean.addColorStop(.52,"#174555");ocean.addColorStop(1,"#092b3b");ctx.fillStyle=ocean;ctx.fillRect(cx-r,cy-r,2*r,2*r);
 ctx.strokeStyle="rgba(183,222,219,.14)";ctx.lineWidth=1;
 for(let lat=-60;lat<=60;lat+=30){ctx.beginPath();let open=false;for(let lon=-180;lon<=180;lon+=3){const p=project(lon,lat,cx,cy,r);if(p.z<0){open=false;continue;}if(!open){ctx.moveTo(p.x,p.y);open=true;}else ctx.lineTo(p.x,p.y);}ctx.stroke();}
 for(let lon=-180;lon<180;lon+=30){ctx.beginPath();let open=false;for(let lat=-90;lat<=90;lat+=2){const p=project(lon,lat,cx,cy,r);if(p.z>0){if(!open){ctx.moveTo(p.x,p.y);open=true;}else ctx.lineTo(p.x,p.y);}else open=false;}ctx.stroke();}
 land.forEach((poly,index)=>{ctx.beginPath();let started=false;for(const [lon,lat] of poly){const p=project(lon,lat,cx,cy,r);if(p.z<=0){started=false;continue;}if(!started){ctx.moveTo(p.x,p.y);started=true;}else ctx.lineTo(p.x,p.y);}ctx.closePath();ctx.fillStyle=index%3===0?"#83a98d":"#91b69a";ctx.fill();ctx.strokeStyle="#b4c9a3";ctx.lineWidth=1;ctx.stroke();});
 for(let i=0;i<95;i++){const lon=(i*47%340)-170,lat=(i*29%130)-65,p=project(lon,lat,cx,cy,r);if(p.z>.15){ctx.fillStyle="rgba(218,211,157,.12)";ctx.beginPath();ctx.arc(p.x,p.y,1+(i%3),0,TAU);ctx.fill();}}
 const santiago=project(-70.6693,-33.4489,cx,cy,r);if(santiago.z>0){ctx.fillStyle="#f3d18a";ctx.beginPath();ctx.arc(santiago.x,santiago.y,4,0,TAU);ctx.fill();ctx.strokeStyle="#f3d18a88";ctx.lineWidth=7;ctx.beginPath();ctx.arc(santiago.x,santiago.y,8,0,TAU);ctx.stroke();}
 ctx.restore();
 ctx.strokeStyle="rgba(135,204,207,.55)";ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.stroke();
 const shade=ctx.createRadialGradient(cx-r*.2,cy-r*.2,r*.45,cx,cy,r*1.05);shade.addColorStop(0,"rgba(0,0,0,0)");shade.addColorStop(.72,"rgba(0,0,0,.06)");shade.addColorStop(1,"rgba(0,0,0,.65)");ctx.fillStyle=shade;ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.fill();
 $("coordinate").textContent=state.selected?"LAT "+state.selected.lat.toFixed(4)+" · LON "+state.selected.lon.toFixed(4):"TIERRA · GLOBO INTERACTIVO";
}
function gameHref(){const p=state.selected||{lat:-33.4489,lon:-70.6693};return "/aventura-demo/?lat="+p.lat.toFixed(5)+"&lon="+p.lon.toFixed(5);}
function syncLinks(){const href=gameHref();$("enter-world-top").href=href;$("enter-world-panel").href=href;}
function focusSantiago(){state.yaw=-70.6693*Math.PI/180;state.pitch=33.4489*Math.PI/180;state.zoom=1.12;state.selected={lat:-33.4489,lon:-70.6693};draw();syncLinks();}
$("santiago").onclick=focusSantiago;
$("globe").onclick=()=>{state.yaw=0;state.pitch=0;state.zoom=1;state.selected=null;draw();syncLinks();};
$("locate").onclick=()=>{if(!navigator.geolocation){alert("Tu navegador no permite geolocalización.");return;}navigator.geolocation.getCurrentPosition(p=>{state.yaw=-p.coords.longitude*Math.PI/180;state.pitch=p.coords.latitude*Math.PI/180;state.zoom=1.2;state.selected={lat:p.coords.latitude,lon:p.coords.longitude};draw();syncLinks();},()=>alert("No fue posible obtener tu ubicación."));};
canvas.addEventListener("pointerdown",e=>{state.drag=true;state.moved=false;state.lastX=e.clientX;state.lastY=e.clientY;canvas.style.cursor="grabbing";canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener("pointermove",e=>{if(!state.drag)return;const dx=e.clientX-state.lastX,dy=e.clientY-state.lastY;if(Math.abs(dx)+Math.abs(dy)>2)state.moved=true;state.yaw-=dx/(Math.min(innerWidth,innerHeight)*.46*state.zoom);state.pitch=Math.max(-1.45,Math.min(1.45,state.pitch+dy/(Math.min(innerWidth,innerHeight)*.46*state.zoom)));state.lastX=e.clientX;state.lastY=e.clientY;draw();});
canvas.addEventListener("pointerup",e=>{if(!state.drag)return;state.drag=false;canvas.style.cursor="grab";if(!state.moved){const w=innerWidth,h=innerHeight,cx=w*.58,cy=h*.49,r=Math.min(w*.47,h*.46)*state.zoom,x=(e.clientX-cx)/r,y=-(e.clientY-cy)/r,d=x*x+y*y;if(d<=1){const z=Math.sqrt(1-d),cp=Math.cos(state.pitch),sp=Math.sin(state.pitch),Y=y*cp-z*sp,Z=y*sp+z*cp,lat=Math.asin(Math.max(-1,Math.min(1,Y)))*180/Math.PI,lon=(state.yaw+Math.atan2(x,Z))*180/Math.PI;state.selected={lat,lon};state.zoom=Math.max(state.zoom,1.08);syncLinks();draw();}}});
canvas.addEventListener("wheel",e=>{e.preventDefault();state.zoom=Math.max(.72,Math.min(1.75,state.zoom*(e.deltaY>0?.92:1.08)));draw();},{passive:false});
window.addEventListener("resize",resize);
$("npc-count").textContent="24";$("world-day").textContent="Valle experimental";
focusSantiago();resize();syncLinks();
})();