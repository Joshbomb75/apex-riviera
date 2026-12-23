import {Session,step,gridWindow} from './session.js';
import {resetTyres,wrap} from './tyres.js';
import {resetTransmission} from './transmission.js';

// Port Azur stations in metres. The optional boost lesson starts at 2650.
const lastRight=2479,exitStart=2600,exitEnd=2630,straight=2650;

// Port Azur's closing sector, from the approach to the harbour to the
// actual timing beam. Keep the same cars, traffic, input and officials.
export class FirstDrive extends Session {
  constructor(track,wet=false){
    if(track.id!=='azur')throw Error('First Drive needs Port Azur');
    super(track,false,wet,3,1,gridWindow);
    this.stage='firstDrive';
    this.totalLaps=this.race.totalLaps=1;
    this.finish=track.length+85;
    this.start=this.countdown=0;
    this.signal='';
    this.waiting=true;
    this.lift=null;
    this.hints=true;
    this.stuck=0;
    this.keySteering=false;
    this.exitKeyDown=false;
    this.straightenAt=0;
    this.turnRightAt=lastRight;
    this.unwind=false;
    this.boosted=false;
    for(const car of this.race.cars){
      car.s=car.id?1976:1960;
      car.x=car.id?-2.5:2.5;
      car.speed=36;
      if(!wet)car.temps.fill(90);
      resetTyres(car);
      resetTransmission(car,true);
    }
  }
  get pitsOpen(){return false}
  get onGrid(){return this.waiting}
  recover(){
    if(this.waiting||!super.recover())return false;
    this.stuck=0;
    this.keySteering=false;
    this.exitKeyDown=false;
    this.turnRightAt=lastRight;
    this.unwind=false;
    // The officials already show the penalty. Keep the next cue clear.
    this.messageTime=0;
    return true;
  }
  tick(input,audio){
    if(awaitingThrottle(this,input))return;
    super.tick(input,audio);
    const p=this.player;
    // In reverse, travel points backwards even with a straight car.
    // Use the nose to recognise a spin while the driver backs out.
    const trapped=p.wallSide&&p.speed<18||Math.abs(p.gear<0?wrap(p.yaw):p.heading)>1.4;
    this.stuck=trapped?this.stuck+step:0;
    // A held key builds lock. Look half a second ahead across the lane.
    // On a deep inside approach wait up to the start of the bend at
    // 2506 m. Pick the turn-in once so it cannot move under the driver.
    if(p.s<lastRight)this.turnRightAt=lastRight;
    if(p.s<exitStart)this.unwind=false;
    // A centred wheel can report between key presses. Remember the
    // last deliberate steering input when choosing the next cue.
    if(input.steer)this.keySteering=!!input.digital;
    if(!input.digital||input.steer<=0)this.exitKeyDown=false;
    const keys=input.digital||input.wheel&&this.keySteering;
    if(input.assist&&keys&&p.s>=lastRight&&p.s<straight){
      const lateral=p.speed*Math.sin(p.heading);
      const projected=p.x+.5*lateral;
      if(this.previousS[0]<lastRight){
        const delay=projected>5?Math.min(26,4*projected):Math.min(18,8*Math.max(0,projected-1.5));
        this.turnRightAt=lastRight+delay;
      }
      const other=this.race.cars[1];
      const gap=other?other.s-p.s:Infinity;
      const outside=other&&gap>=-2&&gap<12&&other.x<p.x;
      const carLength=5.5;
      const inside=this.turnRightAt-lastRight>carLength;
      const crossing=inside&&outside&&gap>carLength&&p.x-other.x<4;
      const holdUntil=straight-(crossing?5:6);
      let release=outside?holdUntil-5*Math.max(0,projected-3.6):exitEnd-5*projected;
      // The latest turn-ins need extra room to release a held key.
      // Let the car ahead cross from the outside. Once it has cleared
      // the centre, also check whether we will drift inside in one second.
      if(this.turnRightAt-lastRight>18&&other&&gap>carLength&&other.x<p.x&&
        (gap>=12||projected>=4.5||other.x>0&&p.x+lateral>=3.4)){
        // Allow a second of closing speed, but credit at most 2 m if
        // the other car is pulling away. Never delay past the straight.
        const space=gap+Math.min(2,other.speed-p.speed);
        release=Math.max(exitEnd-8*projected,2620-6*(space-7));
      }
      release=Math.min(holdUntil,release);
      if(!this.unwind&&input.steer>0&&p.s>=exitStart&&p.s>=release){
        this.unwind=true;
        this.exitKeyDown=true;
        this.straightenAt=this.race.time;
      }
    }
    if(p.deploying&&p.s>=straight)this.boosted=true;
  }
}

// Gamepads and pedals can already be held when the menu disappears.
// Keys are edge gated by clearDriveCommands on entry.
export function awaitingThrottle(s,input){
  if(!s.waiting)return false;
  // A sideways menu selection can survive the transition to a rolling
  // car. Check the stick itself even if a steering key currently wins.
  // After one centred sample the driver can steer into the launch.
  if(s.stage==='firstDrive'||s.stage==='freeDrive'){
    if(s.lift===null||s.centreStick)s.centreStick=Math.abs(input.padAxis||0)>.08;
    if(s.centreStick){
      if(input.throttle>=.1)s.lift=true;
      return true;
    }
  }
  if(input.throttle<.1)s.lift=false;
  else if(s.lift===null){
    s.lift=input.trigger===undefined?input.wheel||!input.digital:
      input.trigger>=.1||input.pedal>=.1;
  }
  if(input.throttle>=.1&&input.trigger!==undefined){
    s.pedal=input.pedal>=.1&&input.pedal>=input.trigger;
    s.release=s.pedal?'pedal':input.trigger>=.1?'RT':'throttle';
  }
  if(s.lift||input.throttle<.2)return true;
  s.waiting=false;
  return false;
}

// Steering ownership beats a camera/menu button. Zero is a fresh
// centre sample even with an idle calibrated wheel also connected.
export function driveStick(input,pad,prompt,pedal){
  if(!pad)return null;
  if(input.padSteer)return input.steer;
  // The menu can remember a pad selection while a pedal has launched
  // the lesson. Wait for real stick movement before changing owner.
  if(input.steer||input.wheel&&pedal)return null;
  return prompt||pad.buttons[7]?.value>=.1||pad.buttons[6]?.value>=.1?0:null;
}

// The launch latch remembers a held pedal. Once moving, teach the
// accelerator supplying power and the last deliberate steering separately.
export function drivePrompts(s,input,pad,prompt,analog){
  if(s.stage!=='firstDrive'||s.waiting){
    if(!input)return {pad:prompt,rim:!!analog,stick:null};
    const stick=driveStick(input,pad,prompt,s.pedal);
    const rim=input.wheel&&(!!input.steer||s.pedal!==false);
    return {pad:stick!=null,stick,rim};
  }
  const {throttle,steer}=input??{};
  const lost=device=>device==='pad'&&!pad||device==='wheel'&&!analog;
  const previous=s.powerHint;
  // Match the strongest source in controls(). On ties prefer the pedal,
  // then RT. Keep the binding through a lift, but not a disconnect.
  if(throttle>=.1)s.powerHint=analog?.throttle===throttle?'wheel':
    pad?.buttons[7]?.value===throttle?'pad':'key';
  else if(lost(previous))s.powerHint='key';
  // Follow a full handover at centre, but keep a mixed steering input
  // (for example keys with pedals) through its neutral samples.
  if(steer)s.steerHint=input.padSteer?'pad':input.wheel?'wheel':'key';
  else if(s.steerHint===previous||lost(s.steerHint))s.steerHint=null;
  const device=s.steerHint??s.powerHint;
  return {pad:device==='pad',rim:device==='wheel',stick:device==='pad'?steer??null:null};
}

// Teach the live controls at the car's actual position. A late driver can
// always finish, and a recovery never skips forward through a timed script.
export function driveCue(s,settings,pad,wheel){
  const {player:p}=s;
  const key=settings.key;
  const rim=wheel&&!pad;
  const power=s.powerHint??(wheel&&(s.pedal??!pad)?'wheel':pad?'pad':'key');
  const pedal=power==='wheel';
  const gas=pedal?'pedal':power==='pad'?'RT':key('KeyW');
  if(s.waiting)return [s.launchTitle||(s.campaign?'Three turns  /  930 m':'Race Marchi  /  930 m'),s.centreStick?'Centre left stick':s.lift?'Release '+(s.release??gas):
    pedal?'Press the pedal':'Hold '+gas+' to go'];
  // Quote the cost before the driver chooses recovery. The officials
  // confirm it only when there is room to put the car back on track.
  if(s.stuck>.9)return ['Back on track','Recover · '+(pad?'X':key('KeyR')),null,s.solo?null:'+5 s'];
  if(!s.hints)return null;
  if(p.speed<4&&p.gear>0)return ['Back up to speed',pedal?'Press the pedal':'Hold '+gas];
  // On a late inside line the boost prompt can replace the release
  // after just two frames. Give the lesson one readable cue at a time.
  // A fresh turn on the straight cannot bring the old cue back.
  const straightening=s.unwind&&(s.exitKeyDown||s.race.time-s.straightenAt<.6);
  const holdCue=s.campaign?p.s<2690:p.s<straight||straightening&&!s.boosted&&!p.deploying;
  if(s.unwind&&p.s>=exitStart&&holdCue)
    return ['Straighten up',pedal?'Stay on the power':'Hold '+gas,pad?0:null];
  if(p.s>=straight){
    if(s.campaign)return ['Final straight',pedal?'Stay on the power':'Hold '+gas];
    // Gear changes interrupt deployment for a few frames. Acknowledge
    // the first success once and let the battery show live output.
    if(s.boosted||p.deploying)return ['Final straight','Boost!'];
    if(p.energy<=0)return null;
    return ['Boost to the flag','Hold '+(power==='pad'?'RT + RB':pedal?key('ShiftLeft'):gas+' + '+key('ShiftLeft'))];
  }
  // Only 39 m separate the last two bends. Preview the linked turns
  // before the left, then keep the message steady through each one.
  // A preview that looks like a turn command can send a beginner straight
  // into the barrier. The large text is always the current action.
  if(p.s<2146)return [pad?'Right ahead  /  Half stick':'Right bend ahead',pedal?'Keep accelerating':'Hold '+gas];
  if(p.s>=2224&&p.s<2318)return ['Left then right','Straighten up',pad?0:null];
  if(p.s>=2442&&p.s<s.turnRightAt)return ['Right ahead','Straighten up',pad?0:null];
  const left=p.s>=2318&&p.s<2442;
  const side=left?'Left':'Right';
  const action=rim?side:pad?'Ease '+side.toLowerCase():side+' · '+key(left?'KeyA':'KeyD');
  return [left?'Steer now  /  Then right':pad?'Steer now  /  Half stick':'Steer now',
    action,pad?(left?-.5:.5):null];
}
