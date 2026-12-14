// Geometry matches the AX-27 hub positions. Local +z points aft. Loads are
// measured at each contact patch by Race. The springs move the chassis and
// driver, while horizontal tyre forces are solved in the driving model.
export const xs=[-.839,.839,-.801,.801],zs=[-1.63,-1.63,1.855,1.855];
const limit=(v,cap)=>Math.max(-cap,Math.min(v,cap));
const smooth=x=>(x=Math.max(0,Math.min(1,x)),x*x*(3-2*x));
export function prepareRide(c){
  c.ride=c.roll=c.pitch=c.shock=c.bottoming=0;
  if(c.roadSpec)c.curb=c.kerbRack=0;
  c.roadReaction=[0,0,0,0];
  c.travel=[0,0,0,0];
  c.dampers=new Float64Array(8);
}
export function suspension(c,track,dt){
  const cs=Math.cos(c.yaw),sn=Math.sin(c.yaw);
  const hub=c.travel,d=c.dampers;
  const fade=smooth(c.speed*.25);
  // Semi-implicit integration of one damped spring at each corner. Road
  // heights are sampled in metres, so rear impacts follow the front axle
  // with a delay determined by wheelbase and actual speed.
  let vibration=0,contact=0,curb=0,kerbRack=0;
  const stiffness=1+((c.springs??5)-5)*.085;
  // Opposite links of each anti-roll bar apply equal and opposite
  // torques. Sample before advancing either side of the axle.
  const frontBar=c.roadSpec?(d[1]-d[0])*.12:0,rearBar=c.roadSpec?(d[3]-d[2])*.085:0;
  for(let i=0;i<4;i++){
    const side=c.x+xs[i]*cs-zs[i]*sn;
    const s=c.s-zs[i]*cs-xs[i]*sn;
    const a=Math.abs(side);
    const wave=Math.sin(s*1.17+side*.36)+.65*Math.sin(s*.43-side*.17)+.3*Math.sin(s*4.67);
    const lip=smooth((a-7.04)/.35)*(1-.78*smooth((a-7.39)/.70));
    const onKerb=lip>.001&&(
      Math.abs(track.curvature(s))>.001||Math.abs(track.curvature(s+8))>.002||
      Math.abs(track.curvature(s-6))>.002
    );
    const ridge=onKerb?Math.sin(Math.PI*s):0;
    const kerb=onKerb?lip*(.032+.008*ridge):0;
    if(onKerb&&c.roadSpec&&!c.pitting){
      // The outer tyre reaches a kerb well before the car's centre does.
      // The steering column only transmits the front pair of impulses.
      const strength=lip*Math.min(1,c.speed/14);
      curb=Math.max(curb,strength);
      if(i<2)kerbRack+=(i?1:-1)*ridge*strength;
    }
    const surface=kerb+.00185*wave*fade;
    hub[i]=surface;
    const rest=800*9.81*(i<2?.225:.275);
    const load=(c.loads?.[i]??rest)-rest;
    const damage=c.bent?.[i]??0;
    const springRate=(i<2?227000:251000)*stiffness*(1-.28*damage);
    const bar=(i<2?frontBar:rearBar)*(i%2?-1:1);
    const radiusLoss=c.deflection ? c.deflection[i]-rest/650000 : 0;
    hub[i]-=radiusLoss;
    const target=hub[i]+bar-limit(load/springRate,.030)-.004*damage;
    const omega=(i<2?33:31)*Math.sqrt(stiffness);
    // Compression above equilibrium increases the normal load. Keep a
    // finite rebound even over the tallest kerbs. The solver consumes this
    // filtered deficit/excess at its next fixed step, one wheel at a time.
    const bump=limit((target-d[i])*.54*springRate,rest*.74);
    c.roadReaction[i]+=(bump-c.roadReaction[i])*(1-Math.exp(-dt*55));
    const clearance=c.roadSpec ? .031 : .024;
    contact=Math.max(contact,smooth((surface-d[i]-clearance)/.013)*fade);
    const accel=omega*omega*(target-d[i])-1.34*(1-.53*damage)*omega*d[i+4];
    d[i+4]+=accel*dt;
    d[i]+=d[i+4]*dt;
    vibration+=Math.abs(accel);
  }
  if(c.roadSpec){
    c.curb=curb;
    c.kerbRack=limit(kerbRack,1);
  }
  const front=(d[0]+d[1])*.5,rear=(d[2]+d[3])*.5;
  c.pitch=(front-rear)/3.485;
  c.roll=((d[1]-d[0])/1.678+(d[3]-d[2])/1.602)*.5;
  c.ride=front-c.pitch*1.63;
  c.bottoming=Math.max(contact,c.bottoming*Math.exp(-dt*20));
  c.shock=Math.min(1,Math.max(c.shock*Math.exp(-dt*18),vibration/64));
  for(let i=0;i<4;i++)hub[i]=limit(hub[i]-c.ride+zs[i]*c.pitch-xs[i]*c.roll,.062);
}

// The driver's helmet has more inertia than the tub. Solve at short substeps
// so a slow display, a high-refresh panel and replay give comparable motion.
export class HelmetMotion {
  constructor(){this.offset=new Float64Array(6);this.lean=0}
  reset(){this.offset.fill(0);this.lean=0}
  update(p,dt){
    const o=this.offset;
    const targetX=limit(-p.latG*.009,.034);
    const targetZ=limit(p.longG*.010,.036);
    const targetY=limit(-p.ride*.65-.025*(p.dampers?.[4]||0),.017);
    const n=Math.max(1,Math.ceil(dt*120));
    const h=dt/n;
    for(let i=0;i<n;i++){
      // Sustained lateral load gradually moves the helmet towards the
      // bolster, with a little delay as the driver changes direction.
      this.lean+=(limit(-p.latG*.003,.009)-this.lean)*(1-Math.exp(-3.5*h));
      for(let axis=0;axis<3;axis++){
        const w=axis===1?26:15;
        const aim=axis===0?targetX+this.lean:axis===1?targetY:targetZ;
        o[axis+3]+=(w*w*(aim-o[axis])-1.56*w*o[axis+3])*h;
        o[axis]+=o[axis+3]*h;
      }
    }
    return o;
  }
}
