// A gamepad can expose a standard mapping without a vibration motor. Ignore
// missing or denied actuator support and leave steering fully operational.
export class Feedback {
  next=0;
  last=null;
  stop(){
    if(!this.last)return;
    try{this.last.reset?.()?.catch(()=>{})}catch{}
    this.last=null;
    this.next=0;
  }
  update(pad,car,now,strength){
    const actuator=pad?.vibrationActuator;
    if(!strength||!actuator?.playEffect){this.stop();return}
    if(now<this.next)return;
    this.next=now+64;
    const spot=car.thump ? Math.max(...car.thump)*Math.min(1,car.speed/10) : 0;
    const strongMagnitude=Math.min(1,1.2*car.impact+.41*car.shock+.25*car.oversteer+.27*spot)*strength;
    const weakMagnitude=Math.min(1,car.lockup*.7+.45*car.wheelspin+.35*car.understeer+
      .21*car.curb+.15*(car.tyreWarning??0)+(car.absActive?.43:0)+(car.tcActive?.15:0))*strength;
    if(Math.max(strongMagnitude,weakMagnitude)<.05)return;
    this.last=actuator;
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
  let last=-1;
  return (car,enabled,now,surface)=>{
    if(!enabled){root.hidden=true;return}
    if(!root.hidden&&now-last<50)return;
    last=now;
    root.hidden=false;
    wheels.forEach((wheel,i)=>{
      const load=car.loads[i]*.001;
      const state=car.skid[i]>.21?'lock':car.spinSlip[i]>.26?'spin':'';
      wheel.dataset.state=state;
      const temp=car.temps[i],target=surface.wet?71:94;
      wheel.children[3].textContent=Math.round(temp)+'°';
      wheel.children[3].dataset.heat=temp<target-10?'cold':temp>target+15?'hot':'ok';
      wheel.children[4].textContent=Math.round(car.wear[i]*100)+'%';
      wheel.children[1].textContent=load.toFixed(1);
      wheel.children[2].style.transform='scaleX('+Math.min(1,load/8)+')';
    });
    const reason=car.lockup>.25?'Wheel lock':car.wheelspin>.32?'Wheelspin':
      car.oversteer>.48&&car.oversteer>car.understeer?'Oversteer':car.understeer>.48?'Understeer':'';
    message.className=reason?'warn':'';
    message.textContent=reason||(car.absActive?'ABS active':car.tcActive?'Traction control':'Balanced');
    forces.textContent='LAT '+car.latG.toFixed(1)+' G    LONG '+car.longG.toFixed(1)+' G';
    road.textContent=(surface.wet?'Water '+Math.round(100*surface.waterAt(car.s,car.x))+'%':'Dry')+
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
