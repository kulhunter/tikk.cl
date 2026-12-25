// Lightweight, deterministic arcade vehicle dynamics for Tikk Aventura.
// No network calls, tokens, or third-party runtime required.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function createVehicleState({x=0,z=0,yaw=0}={}){
  return {x,z,y:0,yaw,vx:0,vz:0,vy:0,speed:0,steer:0,pitch:0,roll:0,health:100,engineOn:true};
}
export function stepVehiclePhysics(vehicle,input={},dt=.016,groundHeight=()=>0){
  const t=clamp(Number(dt)||0,0,.05);
  if(!t)return vehicle;
  const throttle=clamp(Number(input.throttle)||0,-1,1);
  const brake=clamp(Number(input.brake)||0,0,1);
  const steer=clamp(Number(input.steer)||0,-1,1);
  const handbrake=!!input.handbrake;
  const fx=-Math.sin(vehicle.yaw),fz=-Math.cos(vehicle.yaw);
  const rx=Math.cos(vehicle.yaw),rz=-Math.sin(vehicle.yaw);
  let forwardSpeed=vehicle.vx*fx+vehicle.vz*fz;
  let lateralSpeed=vehicle.vx*rx+vehicle.vz*rz;
  const before=forwardSpeed;
  const engine=throttle*(forwardSpeed<-.5?9:forwardSpeed>0&&throttle<0?13:18);
  forwardSpeed+=engine*t;
  if(brake>0){
    const amount=brake*27*t;
    forwardSpeed=Math.abs(forwardSpeed)<=amount?0:forwardSpeed-Math.sign(forwardSpeed)*amount;
  }
  forwardSpeed*=Math.exp(-(handbrake ? 0.48 : 0.34)*t);
  forwardSpeed=clamp(forwardSpeed,-13,46);
  const steerAuthority=clamp(Math.abs(forwardSpeed)/3.2,0,1.25);
  vehicle.yaw+=steer*steerAuthority*(forwardSpeed>=0?1:-1)*1.48*t;
  lateralSpeed*=Math.exp(-(handbrake?1.25:8.5)*t);
  const nfx=-Math.sin(vehicle.yaw),nfz=-Math.cos(vehicle.yaw);
  const nrx=Math.cos(vehicle.yaw),nrz=-Math.sin(vehicle.yaw);
  vehicle.vx=nfx*forwardSpeed+nrx*lateralSpeed;
  vehicle.vz=nfz*forwardSpeed+nrz*lateralSpeed;
  vehicle.x+=vehicle.vx*t;vehicle.z+=vehicle.vz*t;
  const targetY=(typeof groundHeight==="function"?groundHeight(vehicle.x,vehicle.z):0)+.58;
  const spring=(targetY-vehicle.y)*38-vehicle.vy*10;
  vehicle.vy+=spring*t;vehicle.y+=vehicle.vy*t;
  const accel=(forwardSpeed-before)/t;
  vehicle.pitch=clamp(-accel*.012,-.16,.16);
  vehicle.roll=clamp(-steer*forwardSpeed*.004,-.22,.22);
  vehicle.speed=forwardSpeed;vehicle.steer=steer;
  return vehicle;
}
export function resolveVehicleCollisions(vehicle,obstacles=[],radius=1.65){
  let impacts=0;
  for(const obstacle of obstacles){
    if(!Number.isFinite(obstacle?.x)||!Number.isFinite(obstacle?.z))continue;
    const dx=vehicle.x-obstacle.x,dz=vehicle.z-obstacle.z,d=Math.hypot(dx,dz),min=radius+(obstacle.radius||0);
    if(d>=min)continue;
    const nx=dx/(d||1),nz=dz/(d||1),overlap=min-d;
    vehicle.x+=nx*overlap;vehicle.z+=nz*overlap;
    const vn=vehicle.vx*nx+vehicle.vz*nz;
    if(vn<0){vehicle.vx-=1.35*vn*nx;vehicle.vz-=1.35*vn*nz;vehicle.health=Math.max(0,vehicle.health-Math.min(18,Math.abs(vn)*.7));}
    impacts++;
  }
  return impacts;
}
