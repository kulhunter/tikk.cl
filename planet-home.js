(()=>{"use strict";
const $=id=>document.getElementById(id);
const loading=$("loading"),errorBox=$("error");
let map=null,ready=false,failed=false;
function showError(message){
  if(ready||failed)return;failed=true;
  if(loading){loading.style.opacity="0";setTimeout(()=>loading.remove(),550);}
  if(errorBox){errorBox.style.display="block";errorBox.innerHTML='<strong>El mapa no pudo cargar.</strong><p>'+String(message).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))+'</p><p><a href="/aventura-demo/" style="color:#eac77c">Entrar directamente a Tikk Aventura →</a></p><button id="retry-map" style="margin-top:10px;padding:9px 13px;border:0;border-radius:8px;background:#eac77c;color:#172019;font-weight:800">REINTENTAR</button>'; $("retry-map").onclick=()=>location.reload();}
}
function hideLoading(){if(ready)return;ready=true;if(loading){loading.style.opacity="0";setTimeout(()=>loading.remove(),550);}}
function gameHref(){if(!map)return "/aventura-demo/";const c=map.getCenter();return "/aventura-demo/?lat="+c.lat.toFixed(5)+"&lon="+c.lng.toFixed(5);}
function syncGameLinks(){const href=gameHref();$("enter-world-top").href=href;$("enter-world-panel").href=href;}
function updateCoordinates(){if(!map)return;const c=map.getCenter();$("coordinate").textContent="LAT "+c.lat.toFixed(4)+" · LON "+c.lng.toFixed(4)+" · Z "+map.getZoom().toFixed(1);}
function init(){
 if(!window.maplibregl){showError("No se pudo descargar el motor del mapa (MapLibre). Puede estar bloqueado por la conexión o una extensión.");return;}
 try{
  map=new maplibregl.Map({container:"map",style:"https://tiles.openfreemap.org/styles/liberty",center:[-70.6693,-33.4489],zoom:1.35,pitch:0,bearing:0,projection:{type:"globe"},attributionControl:true,canvasContextAttributes:{antialias:true},failIfMajorPerformanceCaveat:false});
  map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-right");
  map.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:"metric"}),"bottom-right");
  map.on("load",()=>{
   try{map.setProjection({type:"globe"});map.setFog({color:"rgb(7,18,27)","high-color":"rgb(14,39,55)","horizon-blend":0.08,"space-color":"rgb(2,7,15)","star-intensity":0.25});
    const style=map.getStyle(),src=style.sources?.openmaptiles;
    if(src&&!style.layers.some(l=>l.type==="fill-extrusion"&&l["source-layer"]==="building")){
     map.addLayer({id:"tikk-buildings-3d",type:"fill-extrusion",source:"openmaptiles","source-layer":"building",minzoom:14,filter:["all",["has","render_height"],["!=",["get","hide_3d"],true]],paint:{"fill-extrusion-color":["interpolate",["linear"],["coalesce",["get","render_height"],0],0,"#aeb8b7",80,"#d7c8a5",250,"#9cabb7"],"fill-extrusion-height":["interpolate",["linear"],["zoom"],14,0,15,["coalesce",["get","render_height"],6]],"fill-extrusion-base":["coalesce",["get","render_min_height"],0],"fill-extrusion-opacity":0.88}});
    }
   }catch(e){console.warn("3D buildings:",e);}
   hideLoading();syncGameLinks();updateCoordinates();
  });
  map.on("moveend",()=>{syncGameLinks();updateCoordinates();});
  map.on("move",updateCoordinates);
  map.on("error",e=>{console.warn("MapLibre:",e.error||e);});
  map.on("click",e=>{const c=e.lngLat,href="/aventura-demo/?lat="+c.lat.toFixed(5)+"&lon="+c.lng.toFixed(5);map.flyTo({center:[c.lng,c.lat],zoom:Math.max(13,map.getZoom()),pitch:56,duration:1100});new maplibregl.Popup({closeButton:true}).setLngLat(c).setHTML('<strong>Explorar esta región</strong><br><small>Latitud '+c.lat.toFixed(5)+' · Longitud '+c.lng.toFixed(5)+'</small><br><a href="'+href+'" style="display:inline-block;margin-top:8px;color:#8b6b2c;font-weight:800">ENTRAR A ESTA REGIÓN ↗</a><br><small>Datos © OpenStreetMap</small>').addTo(map);});
 }catch(e){console.error(e);showError(e.message||"Error al iniciar el mapa.");}
}
$("santiago").onclick=()=>map?.flyTo({center:[-70.6693,-33.4489],zoom:13,pitch:58,bearing:-18,duration:2400});
$("globe").onclick=()=>map?.flyTo({center:[0,18],zoom:1.35,pitch:0,bearing:0,duration:2200});
$("locate").onclick=()=>{if(!navigator.geolocation){alert("Tu navegador no permite geolocalización.");return;}navigator.geolocation.getCurrentPosition(p=>map?.flyTo({center:[p.coords.longitude,p.coords.latitude],zoom:15,pitch:58,bearing:-15,duration:2200}),()=>alert("No fue posible obtener tu ubicación."));};
fetch("https://tikk-world.dan-tagle.workers.dev/api/world").then(r=>r.ok?r.json():null).then(w=>{if(!w)return;$("npc-count").textContent=(w.npcs?.length||24).toLocaleString("es-CL");$("world-day").textContent="Día "+(w.day||1);}).catch(()=>$("world-day").textContent="Valle demo");
setTimeout(()=>{if(!ready&&!failed)showError("El servicio cartográfico no respondió a tiempo. Puedes entrar al juego directamente mientras reintentamos el mapa.");},12000);
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();