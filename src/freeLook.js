import {MathUtils,Vector3} from 'three';

// One independent filter per renderer. Only the live driving pass supplies a
// pad, keeping this state out of steering, flight inputs, saves and recordings.
export class FreeLook {
  x=0;
  y=0;
  offset=new Vector3();

  update(pad,dt,deadzone=.08,race){
    const cut=race?.recoveryTime??race?.cars?.[0]?.resets;
    const changed=this.race!==race||this.cut!==cut;
    this.race=race;
    this.cut=cut;
    if(!pad?.axes||pad.connected===false){
      this.x=this.y=0;
      return;
    }
    if(changed)this.x=this.y=0;
    const x=pad.axes[2]||0,y=pad.axes[3]||0;
    // A radial dead zone keeps diagonals circular, including on square gates.
    const r=Math.hypot(x,y);
    const reach=MathUtils.clamp((r-deadzone)/(1-deadzone),0,1);
    const scale=reach*(.58+.42*reach)/(r||1);
    const weight=1-Math.exp(-dt*(reach?13:18));
    this.x+=(x*scale-this.x)*weight;
    this.y+=(y*scale-this.y)*weight;
    if(!reach&&Math.max(Math.abs(this.x),Math.abs(this.y))<.001)this.x=this.y=0;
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
