import {roadRumble} from '../impact.js';

// Rising edges drive the heavier motor. Servo travel, wind and jet wash
// use the lighter motor so they remain distinct from a touchdown.
export class EventRumble {
  stop(){
    try{this.motor?.reset?.()?.catch(()=>{})}catch{}
    this.motor=this.previous=null;
    this.next=this.heavy=this.light=0;
  }
  constructor(){this.stop()}
  update(pad,car,now,strength){
    const motor=pad?.vibrationActuator;
    if(!motor?.playEffect||!(strength>0)){if(this.motor)this.stop();return}
    if(this.motor&&this.index!==pad.index)this.stop();
    this.index=pad.index;
    this.motor=motor;
    const {air,deploy,thrust=0,impact=0,shock=0,depth=0,turbulence=0,wake=0,wind=0}=car;
    const prior=this.previous;
    const {covers=0,fins=0,canopy=0,gear}=car;
    this.previous={air,deploy,thrust,covers,fins,canopy,gear,impact};
    if(!prior)return;
    const moving=deploy!==prior.deploy||covers!==prior.covers||fins!==prior.fins||canopy!==prior.canopy;
    const locked=(canopy>=.985)!==(prior.canopy>=.985);
    const shutter=covers!==prior.covers&&(covers===1||covers===0);
    const trim=fins!==prior.fins&&(fins===1||fins===0);
    const shift=!air&&car.speed>4&&gear>0&&prior.gear>0&&prior.gear!==gear;
    const latch=deploy!==prior.deploy&&(deploy===1||deploy===0);
    const ignition=thrust>.18&&prior.thrust<=.18;
    const pressure=Math.min(1,Math.max(0,depth)/25);
    const buffet=Math.max(wake,turbulence,Math.abs(wind)*.08);
    const hit=air||prior.air?{strong:impact,weak:0}:roadRumble(car,prior.impact);
    this.heavy=Math.max(this.heavy,hit.strong,shock*.56,locked?.52:0,shift?.31:0,shutter?.23:0,ignition?.42:0,latch?.37:0,
      air!==prior.air?(air?.43:.78):0,pressure*(.16+.05*Math.sin(now*.008)));
    this.light=Math.max(this.light,hit.weak,moving?.22:0,locked?.31:0,shutter?.45:0,trim?.38:0,shift?.19:0,air?.44*buffet+.14*thrust:0,latch?.58:0);
    if(now<this.next)return;
    const strongMagnitude=Math.min(1,this.heavy)*strength,weakMagnitude=Math.min(1,this.light)*strength;
    this.heavy=this.light=0;
    if(Math.max(strongMagnitude,weakMagnitude)<.045)return;
    this.next=now+60;
    try{motor.playEffect('dual-rumble',{duration:72,strongMagnitude,weakMagnitude})?.catch(()=>{})}catch{}
  }
}
