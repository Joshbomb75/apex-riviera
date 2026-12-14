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
    this.previous={air,deploy,thrust};
    if(!prior)return;
    const moving=deploy!==prior.deploy;
    const latch=moving&&(deploy===1||deploy===0);
    const ignition=thrust>.18&&prior.thrust<=.18;
    const pressure=Math.min(1,Math.max(0,depth)/25);
    const buffet=Math.max(wake,turbulence,Math.abs(wind)*.08);
    this.heavy=Math.max(this.heavy,impact,shock*.56,ignition?.42:0,latch?.37:0,
      air!==prior.air?(air?.43:.78):0,pressure*(.16+.05*Math.sin(now*.008)));
    this.light=Math.max(this.light,moving?.22:0,air?.44*buffet+.14*thrust:0,latch?.58:0);
    if(now<this.next)return;
    const strongMagnitude=Math.min(1,this.heavy)*strength,weakMagnitude=Math.min(1,this.light)*strength;
    this.heavy=this.light=0;
    if(Math.max(strongMagnitude,weakMagnitude)<.045)return;
    this.next=now+60;
    try{motor.playEffect('dual-rumble',{duration:72,strongMagnitude,weakMagnitude})?.catch(()=>{})}catch{}
  }
}
