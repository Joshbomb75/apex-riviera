import {WheelCalibration,readWheel,sanitizeWheel,WheelTorque} from './wheelInput.js';

export const wheelDefaults={wheelSource:'Off',wheelProfile:null,wheelDead:.02};
const nativeSource='DirectInput';
const browserSource='Gamepad API';
const strengths=[0,.25,.5,1];
const label=x=>x?(x*10)+'%':'Off';

export class DrivingWheel {
  constructor(settings,bridge){
    this.settings=settings;
    this.bridge=bridge;
    this.sources=['Off',...(bridge?.native?[nativeSource]:[]),browserSource];
    this.torque=new WheelTorque();
    this.sent=false;
    this.strength=0;
    this.confirming=null;
    this.reverse=false;
    this.frame=null;
    this.input=null;
    this.lost=false;
    if(!this.sources.includes(settings.wheelSource)) settings.wheelSource='Off';
    if(![0,.01,.02,.05].includes(settings.wheelDead))settings.wheelDead=.02;
    settings.wheelProfile=sanitizeWheel(settings.wheelProfile);
    if(bridge?.native)bridge.subscribe(f=>{
      if(settings.wheelSource!==nativeSource)return;
      if(!f?.connected){
        if(this.input)this.lost=true;
        this.stop(true);
      }
      this.nativeFrame=f;
      this.received=performance.now();
    });
    this.connect();
  }
  connect(){
    this.stop(true);
    this.lost=false;
    this.frame=this.input=this.nativeFrame=null;
    this.reverse=false;
    if(this.bridge?.native)this.bridge.enable(this.settings.wheelSource===nativeSource);
  }
  get capable(){
    return !!(this.input && this.frame?.ffb && this.settings.wheelSource===nativeSource &&
      this.settings.wheelProfile?.steer.axis===0);
  }
  stop(disarm=false){
    if(this.sent)this.bridge.force(null);
    this.sent=false;
    this.torque.reset();
    if(disarm && (this.strength || this.confirming)){
      this.strength=0;
      this.confirming=null;
      this.bridge?.revoke?.();
    }
  }
  async approve(next){
    if(!this.capable || this.confirming || !next || !strengths.includes(next))return false;
    this.stop(true);
    const request={};
    this.confirming=request;
    let allowed=false;
    try{allowed=await this.bridge.confirm(next)}catch{/* Missing or interrupted main process. */}
    if(this.confirming!==request)return false;
    if(!this.capable || allowed!==true){this.stop(true);return false}
    this.confirming=null;
    this.strength=next;
    return true;
  }
  poll(driving,press,disconnect){
    const s=this.settings;
    const before=this.input;
    let frame=null;
    if(s.wheelSource===nativeSource && performance.now()-this.received<450)frame=this.nativeFrame;
    if(s.wheelSource===browserSource){
      const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected && p.mapping!=='standard' && p.axes.length>=2);
      if(pad)frame={name:pad.id,connected:true,axes:Array.from(pad.axes),buttons:Array.from(pad.buttons,b=>b.pressed)};
    }
    this.frame=frame;
    this.input=frame?.connected?readWheel(s.wheelProfile,frame,s.wheelDead):null;
    if(!this.capable && (this.strength || this.confirming))this.stop(true);
    if(driving){
      if(this.lost || (before && !this.input))disconnect();
      else if(before && this.input){
        if(this.input.upshift&&!before.upshift)press('KeyE');
        if(this.input.downshift&&!before.downshift)press('KeyQ');
      }
    }
    this.lost=false;
  }
  updateForce(car,delta){
    if(!this.strength || !this.capable || !car || car.pitting || !(delta>0 && delta<.1)){
      if(this.sent)this.stop();
      return;
    }
    const {left,right}=this.settings.wheelProfile.steer;
    const sign=Math.sign(right-left)*(this.reverse?-1:1);
    this.bridge.force(sign*this.torque.step(car,this.input,delta,this.strength));
    this.sent=true;
  }
}

const prompts=[
  ['Center wheel','Cycle both pedals once, then release them. Center the wheel and release all buttons.'],
  ['Left lock','Hold the wheel at full left lock with both pedals released.'],
  ['Right lock','Hold the wheel at full right lock with both pedals released.'],
  ['Throttle','Center the wheel. Hold the accelerator fully down.'],
  ['Brake','Release the accelerator. Press and hold the brake fully.'],
  ['Upshift','Release both pedals. Hold the upshift paddle, or skip to keep E.'],
  ['Downshift','Release the other paddle. Hold the downshift paddle, or skip to keep Q.']
];
const meter=name=>'<div class="signal"><span>'+name+'</span><b>—</b><div><i></i></div></div>';
const instrument='<section id="sheet" class="wheelReadout"><small id="wheelStatus"></small><strong id="wheelName"></strong><span id="wheelInfo"></span>'+
  ['Steering','Throttle','Brake'].map(meter).join('')+
  '<div id="rawAxes"></div><footer id="wheelButtons"></footer></section>';

export function wheelMenus(wheel,{panel,save,back}){
  const s=wheel.settings;
  let calibration=null,lastStrength=0;
  const el=id=>document.getElementById(id);
  function display(){
    const device=wheel.frame,live=device?.connected,off=s.wheelSource==='Off';
    const mapped=wheel.input;
    if(lastStrength!==wheel.strength && !calibration){
      // A disconnect can revoke permission while this screen is visible.
      const value=el('forceLevel');
      if(value)value.textContent=label(wheel.strength);
      lastStrength=wheel.strength;
    }
    el('wheelStatus').textContent=off?'Input disabled':mapped?'Calibrated':live?'Calibration needed':'Waiting for device';
    el('wheelName').textContent=live?device.name:off?'No wheel selected':s.wheelSource;
    el('wheelInfo').textContent=off?'Choose an input source to begin.':!live?
      (device?.error || (s.wheelSource===browserSource?'Press a button on a non-standard controller.':'Connect a DirectInput wheel and focus the game.')):
      calibration?'Hold the requested position and select Capture.':
      wheel.capable?'Constant force available · motor idle':mapped?'Input only · motor unavailable':'Check the live axes below before calibration.';
    document.querySelectorAll('.signal').forEach((row,i)=>{
      const x=[mapped?.steer,mapped?.throttle,mapped?.brake][i];
      const value=Math.round((x||0)*100),bar=row.querySelector('i');
      row.querySelector('b').textContent=x==null?'—':(i===0&&value>0?'+':'')+value+'%';
      bar.style.left=i===0?(50+Math.min(0,value/2))+'%':'0';
      bar.style.width=Math.abs(value)/(i===0?2:1)+'%';
    });
    const axes=live?device.axes:[];
    const bars=el('rawAxes');
    if(bars.children.length!==axes.length){
      bars.replaceChildren(...axes.map((_,i)=>{
        const b=document.createElement('div');b.textContent='A'+(i+1);
        b.append(document.createElement('i'));return b;
      }));
    }
    axes.forEach((x,i)=>bars.children[i].firstElementChild.style.left=(50+50*x)+'%');
    const held=live?device.buttons.flatMap((on,i)=>on?[i+1]:[]):[];
    el('wheelButtons').textContent=live?(held.length?'Buttons held   '+held.join('  ·  '):
      mapped?'Paddles   '+[s.wheelProfile.upshift,s.wheelProfile.downshift].map((n,i)=>n==null?['E','Q'][i]:'B'+(n+1)).join('   /   '):'No buttons pressed'):'Keyboard and standard gamepad remain available.';
  }
  function menu(index=0,message=''){
    if(wheel.confirming)wheel.stop(true);
    calibration=null;
    const cycle=(list,val,d)=>list[(list.indexOf(val)+d+list.length)%list.length];
    const strength=document.createElement('span');
    strength.id='forceLevel';
    strength.textContent=label(wheel.strength);
    const items=[
      ['Input source',d=>{
        s.wheelSource=cycle(wheel.sources,s.wheelSource,d);
        wheel.connect();save();menu();
      },null,s.wheelSource,'Use DirectInput on Windows or Gamepad API for a non-standard browser device.'],
      ['Calibrate',()=>{
        if(s.wheelSource==='Off')return menu(1,'Choose an input source first.');
        wheel.stop(true);
        calibration=new WheelCalibration(wheel.frame);
        calibrate();
      },'tune',undefined,'Map steering, pedals and optional paddles. Use one device for the wheel and pedals.'],
      ['Steering dead zone',d=>{
        s.wheelDead=cycle([0,.01,.02,.05],s.wheelDead,d);save();menu(2);
      },null,Math.round(s.wheelDead*100)+'%','Ignore small movements around the center of the wheel.'],
      ['Force feedback',d=>{
        const next=cycle(strengths,wheel.strength,d);
        if(!next){wheel.stop(true);return menu(3)}
        if(!wheel.capable)return menu(3,'Requires a calibrated DirectInput wheel with a constant-force steering axis.');
        confirm(next);
      },null,strength,'Optional motor force. Start at 2.5%. The motor stays off in menus.'],
      ['Force direction',()=>{
        wheel.stop(true);wheel.reverse=!wheel.reverse;
        menu(4,'Direction changed. Enable force feedback again to use it.');
      },null,wheel.reverse?'Reversed':'Normal','Reverse only if the wheel pulls away from center. Changing direction switches force off.'],
      ['Back',back,'back',undefined,'For paddle shifts, select Manual in Driving aids.']
    ];
    panel('wheel','Steering wheel','Garage   /   Driver controls',items,instrument,'',index);
    if(message)el('note').textContent=message;
    lastStrength=wheel.strength;
    display();
  }
  function confirm(next){
    const current=wheel.frame;
    panel('motor','Motor force','DirectInput   /   '+label(next)+' nominal force',[
      ['Cancel',()=>menu(3),'back'],
      ['Enable '+label(next),async ()=>{
        if(wheel.confirming)return;
        if(!wheel.capable || current.name!==wheel.frame.name)return menu(3,'Wheel unavailable. Reconnect and check calibration.');
        const screen=el('wheelName');
        const granted=await wheel.approve(next);
        if(screen===el('wheelName'))menu(3,granted?'':'Force feedback remains off.');
      },'go']
    ],instrument,'Secure the wheel and start low. Confirm the limit in the Windows menu. Pause if it pulls the wrong way. Leaving the game window turns force off.');
    display();
  }
  function calibrate(){
    const c=calibration;
    const [title,message]=prompts[c.index];
    const advance=skip=>{
      if(skip)c.skip();else c.capture(wheel.frame);
      if(!c.result)return calibrate();
      s.wheelProfile=c.result;
      wheel.poll(false);
      save();menu(1,'Calibration saved. Check the live meters. Enable Manual in Driving aids to use paddles.');
    };
    const items=[['Capture',()=>advance(false),'go']];
    if(c.index>=5)items.push(['Skip',()=>advance(true),'next']);
    items.push(['Cancel',()=>menu(1),'back']);
    panel('calibrate',title,'Calibration   /   0'+(c.index+1)+' of 07',items,instrument,c.error||message);
    display();
  }
  return {menu,display};
}
