import {targetTemperature} from './compound.js';

// A gamepad can expose a standard mapping without a vibration motor. Ignore
// missing or denied actuator support and leave steering fully operational.
export class Feedback {
  next=0;
  last=null;
  device=null;
  strong=0;
  weak=0;
  gear=null;
  stop(){
    this.gear=null;
    try{this.last?.reset?.()?.catch(()=>{})}catch{}
    this.last=this.device=null;
    this.strong=this.weak=this.next=0;
  }
  update(pad,car,now,strength){
    const actuator=pad?.vibrationActuator;
    if(!Number.isFinite(strength)||strength<=0||!actuator?.playEffect||car.pitting){this.stop();return}
    // A browser may return a fresh actuator wrapper on each poll.
    const device=pad.index??actuator;
    if(this.last&&this.device!==device)this.stop();
    // Keep brief peaks between motor updates. The heavy motor signals the
    // rear breaking traction and the light motor signals the front washing
    // wide. Both work before the tyres have completely lost purchase.
    const spot=car.thump ? Math.max(...car.thump)*Math.min(1,car.speed/10) : 0;
    const up=car.gear>this.gear;
    const shifted=this.gear!=null&&car.gear>0&&this.gear>0&&car.gear!==this.gear&&car.speed>4;
    this.gear=car.gear;
    // Individual kerb ridges are faster than the controller's motor refresh.
    // Modulate the envelope in metres, preserving a small low-speed buzz.
    const phase=Math.cos((car.s??0)*1.37);
    const kerb=(car.curb??0)*Math.min(1,Math.abs(car.speed??0)/17);
    const rear=.25*car.oversteer+.23*(car.rearWarning??0);
    const front=.35*car.understeer+.23*(car.frontWarning??0);
    this.strong=Math.max(this.strong,1.2*car.impact+.41*car.shock+rear+.27*spot+(shifted?(up?.42:.25):0)+kerb*(.10+.07*phase));
    this.weak=Math.max(this.weak,car.lockup*.7+.45*car.wheelspin+front+.28*(car.scrape||0)+
      kerb*(.32-.13*phase)+(shifted?(up?.16:.34):0)+(car.absActive?.43:0)+(car.tcActive?.15:0));
    if(now<this.next)return;
    const gain=Math.min(strength,1);
    const strongMagnitude=Math.min(1,this.strong)*gain;
    const weakMagnitude=Math.min(1,this.weak)*gain;
    this.strong=this.weak=0;
    if(Math.max(strongMagnitude,weakMagnitude)<.05)return;
    this.next=now+64;
    this.last=actuator;
    this.device=device;
    try{
      actuator.playEffect('dual-rumble',{duration:74,weakMagnitude,strongMagnitude})?.catch(()=>{});
    }catch{}
  }
}

// This panel is intentionally independent of the simulation rate. Use the
// same wheel forces that drive the suspension and the tyre contact model.
export function gripDisplay(root){
  root.innerHTML='<div class="gripHeader">Tyres <span>kN / °C / wear</span></div>'+
    '<div id="rubber">'+['FL','FR','RL','RR'].map(k=>
    '<div><small>'+k+'</small><b></b><span></span><em></em><i></i></div>').join('')+'</div>'+
    '<div id="handling"></div><div id="loadG"></div><div id="loadAero"></div><div id="roadReadout"></div><div id="rotors"></div><div id="condition"></div>';
  const wheels=root.querySelectorAll('#rubber div');
  const message=root.querySelector('#handling'),forces=root.querySelector('#loadG');
  const aero=root.querySelector('#loadAero');
  const road=root.querySelector('#roadReadout');
  const rotors=root.querySelector('#rotors'),condition=root.querySelector('#condition');
  let last=-1,front=false,rear=false;
  return (car,enabled,now,surface)=>{
    if(!enabled){root.hidden=true;front=rear=false;return}
    if(!root.hidden&&now-last<50)return;
    last=now;
    root.hidden=false;
    // A changing forecast keeps the water map active throughout the race.
    // Temperature bands must track the tyres actually fitted to the car.
    const target=targetTemperature(car.compound);
    wheels.forEach((wheel,i)=>{
      const load=car.loads[i]*.001;
      const state=car.skid[i]>.21?'lock':car.spinSlip[i]>.26?'spin':'';
      wheel.dataset.state=state;
      const temp=car.temps[i];
      wheel.children[3].textContent=Math.round(temp)+'°';
      wheel.children[3].dataset.heat=temp<target-10?'cold':temp>target+15?'hot':'ok';
      wheel.children[4].textContent=Math.round(car.wear[i]*100)+'%';
      wheel.children[1].textContent=load.toFixed(1);
      wheel.children[2].style.transform='scaleX('+Math.min(1,load/8)+')';
    });
    const reason=car.lockup>.25?'Wheel lock':car.wheelspin>.32?'Wheelspin':
      car.oversteer>.48&&car.oversteer>car.understeer?'Oversteer':car.understeer>.48?'Understeer':'';
    // Keep a small gap between onset and release to avoid flickering.
    front=car.frontWarning>(front?.46:.62);
    rear=car.rearWarning>(rear?.46:.62);
    const edge=front&&rear?'Grip limit':front?'Front limit':rear?'Rear limit':'';
    message.className=reason||edge?'warn':'';
    message.textContent=reason||(car.absActive?'ABS active':car.tcActive?'Traction control':edge||'Balanced');
    forces.textContent='LAT '+car.latG.toFixed(1)+' G    LONG '+car.longG.toFixed(1)+' G';
    const film=surface.wet?Math.round(100*surface.waterAt(car.s,car.x)):0;
    road.textContent=(film?'Water '+film+'%':'Dry')+
      '    Wake '+Math.round(car.dirtyAir*100)+'%';
    if(car.brakeTemp){
      const hottest=Math.max(...car.brakeTemp);
      const print=(a)=>Math.round(car.brakeTemp[a])+'° '+Math.round(car.brakeTemp[a+1])+'°';
      rotors.textContent='Discs   F '+print(0)+'   /   R '+print(2);
      rotors.style.color=hottest>890?'#ff945a':'';
      const corners=['FL','FR','RL','RR'];
      const notes=[];
      if(car.brakeFade>.07)notes.push('Fade '+Math.round(car.brakeFade*100)+'%');
      for(const [label,values] of [['Flat spot',car.flat],['Alignment',car.bent]]){
        const severity=Math.max(...values);
        if(severity>.05)notes.push(label+' '+corners[values.indexOf(severity)]+' '+Math.round(severity*100)+'%');
      }
      condition.textContent=notes.join(' / ');
      condition.style.color='#ff945a';
    }else rotors.textContent=condition.textContent='';
    aero.textContent='Downforce   '+(car.downforce*.001).toFixed(1)+' kN';
  };
}
