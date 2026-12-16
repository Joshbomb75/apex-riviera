import {MathUtils,Vector3} from 'three';

// The steering aid can turn the front wheels after a spin while the
// chassis is already stationary. Fade the automatic aim after any camera
// damping so the lens settles with the car. Stick look remains independent.
export function apexOffset(angle,speed){
  return angle*MathUtils.smoothstep(speed,0,5);
}

// Keep the same rear lens on every chassis. The camera sits just beyond
// the tail, clear of the wings and between the two jet wakes.
const target=new Vector3();
export function rearCamera(camera,car,bank=0){
  camera.position.set(0,1.18,2.82).applyQuaternion(car.quaternion).add(car.position);
  target.set(0,1.1,6).applyQuaternion(car.quaternion).add(car.position);
  camera.up.set(0,1,0).applyQuaternion(car.quaternion);
  camera.lookAt(target);
  // Looking aft reverses roll. Keep the horizon readable in steep banks.
  if(bank)camera.rotateZ(.57*bank);
  camera.fov=62;
  camera.updateProjectionMatrix();
}

// One independent filter per renderer. Only the live driving pass supplies a
// pad, keeping this state out of steering, flight inputs, saves and recordings.
export class FreeLook {
  x=0;
  y=0;
  vx=0;
  vy=0;
  offset=new Vector3();
  waiting=false;

  centre(){
    this.x=this.y=this.vx=this.vy=0;
  }

  // A held stick belongs to the previous drive until we see it released.
  reset(){
    this.centre();
    this.waiting=true;
  }

  update(pad,dt,deadzone=.08,race){
    const cut=race?.recoveryTime??race?.cars?.[0]?.resets;
    const changed=this.race!==race||this.cut!==cut;
    this.race=race;
    this.cut=cut;
    if(pad?.connected===false)return this.reset();
    if(!pad?.axes)return this.centre();
    if(changed)this.centre();
    const x=pad.axes[2]||0,y=pad.axes[3]||0;
    // A radial dead zone keeps diagonals circular, including on square gates.
    const r=Math.hypot(x,y);
    if(this.waiting){
      if(r>deadzone)return;
      this.waiting=false;
    }
    const reach=MathUtils.clamp((r-deadzone)/(1-deadzone),0,1);
    const scale=reach*(.58+.42*reach)/(r||1);
    // Exact critically damped response. Position and turn rate stay
    // continuous on a snap release, reversal or change of frame rate.
    const rate=28,decay=Math.exp(-rate*dt);
    const tx=x*scale,ty=y*scale;
    const dx=this.x-tx,dy=this.y-ty;
    const sx=(this.vx+rate*dx)*dt,sy=(this.vy+rate*dy)*dt;
    this.x=tx+(dx+sx)*decay;
    this.y=ty+(dy+sy)*decay;
    this.vx=(this.vx-rate*sx)*decay;
    this.vy=(this.vy-rate*sy)*decay;
    if(!reach&&Math.hypot(this.x,this.y)<.001&&Math.hypot(this.vx,this.vy)<.03)this.centre();
  }

  // Look along the driver's screen axes after pitch and roll stabilization.
  // Otherwise a steep bank can turn an upward glance into a downward one.
  turn(camera,cockpit){
    if(this.x)camera.rotateY(-this.x*(cockpit?1.48:1.76));
    if(this.y)camera.rotateX(-this.y*.44);
  }

  // A rightward glance moves the chase lens left, with the car still in
  // shot. Return the new longitudinal distance for the barrier checks.
  orbit(origin,position,aim,up,gap){
    if(!this.x&&!this.y)return gap;
    const angle=-this.x*1.76;
    const side=Math.sin(angle)**2;
    position.sub(origin).applyAxisAngle(up,angle).add(origin);
    aim.sub(origin).applyAxisAngle(up,angle).multiplyScalar(1-.66*side).add(origin);
    const height=this.offset.subVectors(position,origin).dot(up);
    const rise=this.y*(this.y>0?gap*.4:MathUtils.clamp(height-1.36,0,gap*.10));
    position.addScaledVector(up,rise+side*gap*.11);
    aim.addScaledVector(up,side*.5-this.y*gap*.075);
    return gap*Math.cos(angle);
  }

  // When a wall shortens the arm, lift the lens above the car. Keep a
  // horizontal sight line even directly overhead to avoid a 180° flip.
  clear(origin,position,aim,up,gap){
    if(!this.x)return;
    const v=this.offset.subVectors(position,origin);
    const height=v.dot(up);
    const span=v.addScaledVector(up,-height).length();
    const blocked=1-MathUtils.smoothstep(span,.28*gap,.85*gap);
    if(!blocked)return;
    v.subVectors(aim,origin);
    v.addScaledVector(up,-v.dot(up)).setLength(.1*gap);
    aim.lerp(v.add(position).addScaledVector(up,.76-height),blocked);
    position.addScaledVector(up,Math.max(0,7.4-height)*blocked);
  }
}
