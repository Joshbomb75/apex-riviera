import {roadRumble} from './impact.js';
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
  impact=0;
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
    const hit=roadRumble(car,this.impact);
    this.impact=car.impact;
    this.strong=Math.max(this.strong,hit.strong+.41*car.shock+rear+.27*spot+(shifted?(up?.42:.25):0)+kerb*(.10+.07*phase));
    this.weak=Math.max(this.weak,car.lockup*.7+.45*car.wheelspin+front+hit.weak+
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

const corners=['FL','FR','RL','RR'];
const set=(node,text)=>{if(node.textContent!==text)node.textContent=text};
const fixed=(n,unit)=>Number.isFinite(n)?(Math.round(n*10)/10).toFixed(1)+(unit==='°'?'':' ')+unit:'—';
const side=(n,unit)=>fixed(Math.abs(n),unit)+(Math.abs(n)<.05?'':n<0?' L':' R');

// Keep the instruments in the driver's frame. Flight heading is the path
// angle on a straight runway. In orbit drift is relative to the nose, as
// the station axes rotate through half a turn on the way to the dock.
function pilotReadings(mode,p,direction){
  const vertical=['Vertical',fixed(p.vertical,'m/s')];
  if(mode==='dive'){
    return [
      ['Depth',fixed(p.depth,'m')],['Target',fixed(p.targetDepth,'m')],vertical,
      ['Drift',side(p.vx,'m/s')],
      [direction,fixed(Math.abs(p.vz),'m/s')]
    ];
  }
  const offset=['Offset',side(p.x,'m')];
  if(mode==='orbit')return [
    ['Above deck',fixed(p.y,'m')],vertical,offset,
    ['Drift',side(p.drift*180/Math.PI,'°')],['Pitch',fixed(p.pitch*180/Math.PI,'°')]
  ];
  return [
    ['Height',fixed(p.y,'m')],vertical,offset,
    ['Drift',side(p.speed*Math.cos(p.climb)*Math.sin(p.heading),'m/s')],
    ['Wing load',fixed(p.load,'G')]
  ];
}

// One instrument follows the active HUD, including its replay and photo
// visibility. Use the actual road solver for each wheel, not the pilot
// pose. While detached those contacts are frozen, so never display them.
export function gripDisplay(root){
  root.innerHTML=`
    <div id="onGround">
      <div class="gripHeader">Tyres <span id="coldPressure"></span></div>
      <div class="gripTable">
        <div id="rubber">
          <header><small></small><small>kN</small><small>°C</small><small>Wear</small></header>
          ${corners.map(k=>'<div><small>'+k+'</small><b></b><span></span><em></em><i></i></div>').join('')}
        </div>
        <div id="rotors"><small>Disc</small>${corners.map(()=>'<span></span>').join('')}</div>
      </div>
      <div id="handling"></div><div id="loadG"></div><div id="loadAero"></div>
      <div id="roadReadout"></div><div id="condition"></div>
    </div>
    <div id="offGround" hidden>
      <div class="gripHeader">Tyres unloaded</div>
      <dl>${'<dt></dt><dd></dd>'.repeat(5)}</dl>
    </div>`;
  const find=selector=>root.querySelector(selector);
  const ground=find('#onGround'),pilot=find('#offGround'),readings=find('#offGround dl');
  const wheels=root.querySelectorAll('#rubber div'),discs=root.querySelectorAll('#rotors span');
  const message=find('#handling'),forces=find('#loadG'),aero=find('#loadAero');
  const pressure=find('#coldPressure'),roadReadout=find('#roadReadout');
  const rotors=find('#rotors'),condition=find('#condition');
  let last=-1,front=false,rear=false,course,previousDirection,previousRecovery;
  return (player,enabled,now,surface,race)=>{
    if(!enabled){root.hidden=true;return}
    const road=race?.road;
    const id=road?race.course:undefined;
    const recovery=player.resets??race?.recoveryTime;
    const kind=id==='orbit'||id==='dive'?id:'flight';
    const mode=player.air?kind:'road';
    const direction=mode==='dive'?(player.vz>0||player.waterReverse?'Reverse':player.vz<0?'Forward':'Stopped'):null;
    // Match the primary instruments immediately after a recovery, even
    // when both sides of the cut are in the same flight or road mode.
    const changed=root.hidden||id!==course||root.dataset.mode!==mode||recovery!==previousRecovery;
    if(!changed&&direction===previousDirection&&now-last<50)return;
    previousDirection=direction;
    previousRecovery=recovery;
    last=now;
    if(changed){
      const host=root.ownerDocument?.getElementById(road?kind+'HUD':'hud');
      if(host&&root.parentElement!==host)host.append(root);
      root.hidden=false;
      root.dataset.mode=mode;
      ground.hidden=mode!=='road';
      pilot.hidden=!ground.hidden;
      course=id;
      front=rear=false;
    }
    if(player.air){
      pilotReadings(mode,player,direction).forEach(([label,value],i)=>{
        set(readings.children[i*2],label);
        set(readings.children[i*2+1],value);
      });
      return;
    }
    const car=road?road.cars[player.id]:player;
    set(pressure,Number.isFinite(car.pressure)?'Cold '+car.pressure+' psi':'');
    const target=targetTemperature(car.compound);
    // Keep the driver's eye on the same column across every grid.
    // Detached-course chassis have no disc model. Never retain a reading
    // or a heat warning from the last car when the HUD changes hands.
    rotors.hidden=false;
    wheels.forEach((wheel,i)=>{
      const load=car.loads[i]*.001;
      const state=car.skid[i]>.21?'lock':car.spinSlip[i]>.26?'spin':'';
      wheel.dataset.state=state;
      const temp=car.temps[i];
      set(wheel.children[3],Math.round(temp)+'°');
      wheel.children[3].dataset.heat=temp<target-10?'cold':temp>target+15?'hot':'ok';
      set(wheel.children[4],Math.round(car.wear[i]*100)+'%');
      set(wheel.children[1],load.toFixed(1));
      wheel.children[2].style.transform='scaleX('+Math.min(1,load/8)+')';
      const disc=car.brakeTemp?.[i];
      const available=Number.isFinite(disc);
      set(discs[i],available?Math.round(disc)+'°':'—');
      discs[i].style.color=available&&disc>890?'#ff945a':'';
    });
    const reason=car.lockup>.25?'Wheel lock':car.wheelspin>.32?'Wheelspin':
      car.oversteer>.48&&car.oversteer>car.understeer?'Oversteer':car.understeer>.48?'Understeer':'';
    // Keep a small gap between onset and release to avoid flickering.
    front=car.frontWarning>(front?.46:.62);
    rear=car.rearWarning>(rear?.46:.62);
    const edge=front&&rear?'Grip limit':front?'Front limit':rear?'Rear limit':'';
    message.className=reason||edge?'warn':'';
    set(message,reason||(car.absActive?'ABS active':car.tcActive?'Traction control':edge||'Balanced'));
    set(forces,'Lat '+fixed(car.latG,'G')+'    Long '+fixed(car.longG,'G'));
    set(aero,'Downforce   '+(car.downforce*.001).toFixed(1)+' kN');
    // The dive's surface sampler is shared across competitors. Read the
    // driver's four contact patches, never the last car to visit it.
    const film=car.water?Math.round(25*car.water.reduce((a,b)=>a+b,0)):
      surface?.wet?Math.round(100*surface.waterAt(car.s,car.x)):0;
    const wake=road||!Number.isFinite(car.dirtyAir)?'—':Math.round(car.dirtyAir*100)+'%';
    set(roadReadout,(film?'Water '+film+'%':'Dry')+'    Wake '+wake);
    const notes=[];
    if(car.brakeTemp){
      if(car.brakeFade>.07)notes.push('Fade '+Math.round(car.brakeFade*100)+'%');
      for(const [label,values] of [['Flat spot',car.flat],['Alignment',car.bent]]){
        const severity=Math.max(...values);
        if(severity>.05)notes.push(label+' '+corners[values.indexOf(severity)]+' '+Math.round(severity*100)+'%');
      }
    }
    set(condition,notes.join('\n'));
  };
}
