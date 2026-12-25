// Perception and legal world interactions: the simulation, not the NPC, owns resources.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot((a.x||0)-(b.x||0),(a.z||0)-(b.z||0));
const STARTING_LOCATIONS=[
  {id:"well-central",name:"Pozo comunitario",kind:"well",x:0,z:0,stock:{water:600},capacity:{water:600}},
  {id:"farm-north",name:"Huerto comunitario",kind:"farm",x:-18,z:-8,stock:{food:420},capacity:{food:420}},
  {id:"forest-east",name:"Bosque del valle",kind:"forest",x:24,z:12,stock:{wood:360},capacity:{wood:360}},
  {id:"market-square",name:"Plaza de intercambio",kind:"market",x:12,z:-16,stock:{food:160,water:160,wood:80},capacity:{food:160,water:160,wood:80}},
  {id:"workshop-east",name:"Taller comunal",kind:"workshop",x:28,z:-8,stock:{tools:24},capacity:{tools:24}}
];
export function ensureWorldLocations(state){
  if(!Array.isArray(state.locations))state.locations=STARTING_LOCATIONS.map(item=>({...item,stock:{...item.stock},capacity:{...item.capacity}}));
  if(!state.locations.some(item=>item.id==="community-shelter")){
    state.locations.push({id:"community-shelter",name:"Refugio comunitario",kind:"project",x:8,z:8,stock:{wood:0,tools:0},capacity:{wood:48,tools:16},completed:false});
  }
  return state.locations;
}
export function perceiveWorld(npc,state,radius=52){
  const locations=ensureWorldLocations(state).filter(item=>distance(npc,item)<=radius).map(item=>({
    id:item.id,name:item.name,kind:item.kind,distance:Math.round(distance(npc,item)*10)/10,
    available:Object.entries(item.stock||{}).filter(([,amount])=>amount>0).map(([resource,amount])=>({resource,amount}))
  })).sort((a,b)=>a.distance-b.distance);
  const people=(state.npcs||[]).filter(other=>other.id!==npc.id&&distance(npc,other)<=radius)
    .map(other=>({id:other.id,name:other.name,distance:Math.round(distance(npc,other)*10)/10,activity:other.activity}));
  return {radius,locations,people,observedAt:state.minute};
}
export function worldActionOptions(npc,state,perception=perceiveWorld(npc,state)){
  npc.needs=npc.needs||{food:npc.hunger??20,thirst:20,rest:100-(npc.energy??70),belonging:35,curiosity:35};
  const options=[];
  for(const seen of perception.locations){
    const location=state.locations.find(item=>item.id===seen.id);
    if(!location)continue;
    if(location.kind==="well"&&npc.needs.thirst>=32&&(location.stock.water||0)>0){
      options.push({id:"fetch_water",score:npc.needs.thirst*1.22+14,activity:"Buscando agua",target:"location",locationId:location.id,reason:"he visto agua disponible y necesito beber",resource:"water"});
    }
    if((location.kind==="farm"||location.kind==="market")&&npc.needs.food>=38&&(location.stock.food||0)>0){
      options.push({id:"gather_food",score:npc.needs.food*1.18+12,activity:"Consiguiendo alimentos",target:"location",locationId:location.id,reason:"hay alimentos disponibles y necesito comer",resource:"food"});
    }
    if(location.kind==="forest"&&npc.job==="CARPINTERO"&&(location.stock.wood||0)>0){
      options.push({id:"gather_wood",score:34+(npc.skills?.craft||0)*12,activity:"Recolectando madera",target:"location",locationId:location.id,reason:"necesito materiales para mi oficio",resource:"wood"});
    }
    if(location.kind==="workshop"&&npc.job==="MECÁNICA"&&(location.stock.tools||0)>0){
      options.push({id:"collect_tools",score:31+(npc.skills?.engineering||0)*10,activity:"Retirando herramientas",target:"location",locationId:location.id,reason:"necesito herramientas para reparar y mantener",resource:"tools"});
    }
    if(location.kind==="project"&&!location.completed){
      if((npc.inventory?.wood||0)>=2)options.push({id:"deliver_project_wood",score:58+(npc.skills?.craft||0)*8,activity:"Construyendo el refugio",target:"location",locationId:location.id,reason:"quiero aportar madera para construir un refugio para la comunidad",resource:"project_wood"});
      if((npc.inventory?.tools||0)>=1)options.push({id:"deliver_project_tools",score:56+(npc.skills?.engineering||0)*8,activity:"Construyendo el refugio",target:"location",locationId:location.id,reason:"quiero aportar herramientas para construir un refugio para la comunidad",resource:"project_tools"});
    }
  }
  return options;
}
export function resolveWorldAction(npc,state,action){
  const location=state.locations?.find(item=>item.id===action.locationId);
  if(!location||distance(npc,location)>3.5)return null;
  const resource=action.resource;
  npc.inventory=npc.inventory||{food:0,water:0,wood:0,tools:0};
  if(resource==="project_wood"||resource==="project_tools"){
    const key=resource==="project_wood"?"wood":"tools",amount=resource==="project_wood"?2:1;
    if(location.completed||(npc.inventory[key]||0)<amount)return null;
    npc.inventory[key]-=amount;
    location.stock[key]=Math.min(location.capacity[key]||Infinity,(location.stock[key]||0)+amount);
    const complete=location.stock.wood>=(location.capacity.wood||48)&&location.stock.tools>=(location.capacity.tools||16);
    if(complete&&!location.completed){
      location.completed=true;
      if(Array.isArray(state.events)){state.events.push({day:state.day,minute:state.minute,text:"La comunidad terminó el Refugio comunitario gracias al trabajo colectivo."});if(state.events.length>40)state.events.shift();}
    }
    return {amount,memory:"Aporté "+amount+" "+key+" al proyecto "+location.name+". La obra lleva "+location.stock.wood+"/"+location.capacity.wood+" de madera y "+location.stock.tools+"/"+location.capacity.tools+" herramientas."};
  }
  const available=location.stock?.[resource]||0;
  if(available<=0)return null;
  const amount=Math.min(resource==="water"?18:resource==="food"?12:resource==="wood"?8:2,available);
  location.stock[resource]-=amount;
  if(resource==="water"){npc.needs.thirst=clamp(npc.needs.thirst-amount*1.8,0,100);const text=(npc.name||"Un habitante")+" consiguió agua en "+location.name+".";if(Array.isArray(state.events)){state.events.push({day:state.day,minute:state.minute,text});if(state.events.length>40)state.events.shift();}return {amount,memory:"Fui a "+location.name+" y conseguí agua para beber."};}
  if(resource==="food"){npc.needs.food=clamp(npc.needs.food-amount*1.35,0,100);npc.hunger=npc.needs.food;const text=(npc.name||"Un habitante")+" consiguió alimentos en "+location.name+".";if(Array.isArray(state.events)){state.events.push({day:state.day,minute:state.minute,text});if(state.events.length>40)state.events.shift();}return {amount,memory:"Conseguí alimentos en "+location.name+" y pude alimentarme."};}
  npc.inventory[resource]=(npc.inventory[resource]||0)+amount;
  if(resource==="wood")npc.skills.craft=clamp((npc.skills.craft||0)+.003,0,1);
  if(resource==="tools")npc.skills.engineering=clamp((npc.skills.engineering||0)+.002,0,1);
  const text=(npc.name||"Un habitante")+" recolectó "+amount+" de "+resource+" en "+location.name+".";if(Array.isArray(state.events)){state.events.push({day:state.day,minute:state.minute,text});if(state.events.length>40)state.events.shift();}
  return {amount,memory:"Recolecté "+amount+" de "+resource+" en "+location.name+" para mi trabajo."};
}


// Natural regeneration keeps the settlement viable during long unattended periods.
export function regenerateWorldResources(state){
  const locations=ensureWorldLocations(state);
  const farm=locations.find(x=>x.kind==="farm");
  const well=locations.find(x=>x.kind==="well");
  const forest=locations.find(x=>x.kind==="forest");
  const market=locations.find(x=>x.kind==="market");
  const add=(place,key,rate)=>{
    if(!place)return;
    const cap=place.capacity?.[key]??Infinity;
    place.stock[key]=Math.min(cap,(place.stock?.[key]||0)+rate);
  };
  // Hourly replenishment is tuned for the current 24-resident settlement population.
  add(well,"water",60);
  add(farm,"food",42);
  add(forest,"wood",8);
  // The market is replenished from the settlement's real production, never from nowhere.
  if(state.minute%360===0&&market){
    if(farm&&farm.stock.food>20){const n=Math.min(12,farm.stock.food-20);farm.stock.food-=n;market.stock.food=Math.min(market.capacity.food,market.stock.food+n);}
    if(well&&well.stock.water>20){const n=Math.min(16,well.stock.water-20);well.stock.water-=n;market.stock.water=Math.min(market.capacity.water,market.stock.water+n);}
    if(forest&&forest.stock.wood>20){const n=Math.min(6,forest.stock.wood-20);forest.stock.wood-=n;market.stock.wood=Math.min(market.capacity.wood,market.stock.wood+n);}
  }
}
