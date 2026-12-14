// A directed concept shot. Distances in metres, time in seconds.
const clamp=x=>Math.min(1,Math.max(0,x));
const ease=x=>(x=clamp(x),x*x*(3-2*x));
const speed=620/8.3;
export const lip=z=>3*Math.max(0,1-z/59)**2;
export const seconds=15;
export function position(t){
  const dt=t-5;
  const z=-speed*dt-2.94*Math.min(0,dt)**2;
  if(t<=5)return [0,lip(z),z];
  if(t>=13.3)return [0,0,z];
  const u=dt/8.3,curve=Math.sin(u*Math.PI);
  // A climbing S bend with a shallow flare into the landing strip.
  return [39*Math.sin(2*Math.PI*u)*curve**2,
    3*(1-ease(u))+20*curve*(1-.79*ease((u-.71)/.29)),z];
}
export function flight(t){
  const point=position(t),before=position(t-.01),after=position(t+.01);
  const [vx,vy,vz]=after.map((x,i)=>(x-before[i])*50);
  const ax=(after[0]-2*point[0]+before[0])*10000;
  const lift=ease((t-5)/.58)*ease((13.3-t)/.6);
  return {point,speed:Math.hypot(vx,vy,vz),yaw:Math.atan2(-vx,-vz),
    pitch:Math.atan2(vy,Math.hypot(vx,vz))+.036*lift,
    bank:-Math.atan2(ax,26)*lift, lift,deploy:clamp((t-1.25)/2.7)*clamp((14.86-t)/1.55)};
}
