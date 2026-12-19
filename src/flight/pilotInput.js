import {releaseDirections} from '../keyboard.js';

// A press belongs to the phase in which it began. Sample the stick every
// frame, but consume a shift on exactly one fixed step, even at low FPS.
const pitch=(up,down,stick)=>up||down?Number(up)-Number(down):stick;
export function flightInput(input,pad,analog,keys,deadzone,arrowPitch=false){
  const y=pad?.axes[1]||0;
  const stick=Math.sign(y)*Math.max(0,Math.abs(y)-deadzone)/(1-deadzone);
  const up=keys.has('KeyE')||arrowPitch&&keys.has('ArrowUp');
  const down=keys.has('KeyQ')||arrowPitch&&keys.has('ArrowDown');
  const paddleUp=!!analog?.upshift,paddleDown=!!analog?.downshift;
  return {...input,up,down,paddleUp,paddleDown,wheelSampled:!!analog,stick,pitch:pitch(up||paddleUp,down||paddleDown,stick)};
}

// The flight model maps full stick to 19 m/s sideways. Ease the middle
// of a small acceleration without changing its onset or target. Keep the
// full input while cancelling momentum, coasting or releasing the stick.
function canyonTrim(steer,player,age){
  if(!steer||Math.abs(steer)>=.4||age>=72)return steer;
  const across=player.speed*Math.cos(player.climb)*Math.sin(player.heading);
  const progress=across/(19*steer);
  if(progress<=0||progress>=1)return steer;
  const middle=4*progress*(1-progress);
  const fine=1-(steer/.4)**2;
  // At 120 Hz keep the first 300 ms, then smoothly restore the raw
  // command by 600 ms. Sustained crosswind corrections need full travel.
  const t=Math.max(0,age-36)/36;
  return steer-(steer-across/19)*.5*(middle*fine)**2*(1-t*t*(3-2*t));
}

const directCanyon=race=>race?.course==='canyon'&&!race.assist&&race.approach!=='assist';

const flightCourse=race=>race?.course==='canyon'||race?.course==='fjord';

export class PilotInput {
  constructor(){this.reset()}
  reset(keys,pilotArrows=false,resumeRace){
    this.shift=0;
    // Pausing a sustained turn must not restart its onset. Always reset
    // the shift, key and paddle latches, even when resuming mid-flight.
    if(!resumeRace?.player?.air||!directCanyon(resumeRace))this.trimAge=this.neutralTicks=0;
    // In the live game only a new keydown can put a discarded action
    // back. Keyup and a fresh press may both precede the next frame.
    // Sampled controls instead need a neutral reading to unlock.
    this.lockUp=this.lockDown=!keys;
    this.lockPaddleUp=this.lockPaddleDown=true;
    if(keys)releaseDirections(keys,pilotArrows);
  }
  takeoff(input,race){
    // The poll just after launch counts as a release, even if this frame
    // ends before the first airborne tick. A held shifter stays locked.
    if(!input.wheelSampled||!flightCourse(race)||!race.player?.air)return;
    this.lockPaddleUp=input.paddleUp;
    this.lockPaddleDown=input.paddleDown;
  }
  press(code,race){
    if(!race.player.air&&!race.player.capture&&race.countdown<=0){
      this.shift=code==='KeyE'?1:-1;
    }
  }
  tick(input,air,race){
    this.lockUp=input.up&&(this.lockUp||!air);
    this.lockDown=input.down&&(this.lockDown||!air);
    const absent=air&&flightCourse(race)&&!input.wheelSampled;
    this.lockPaddleUp=absent||input.paddleUp&&(this.lockPaddleUp||!air);
    this.lockPaddleDown=absent||input.paddleDown&&(this.lockPaddleDown||!air);
    const up=input.up&&!this.lockUp||input.paddleUp&&!this.lockPaddleUp;
    const down=input.down&&!this.lockDown||input.paddleDown&&!this.lockPaddleDown;
    input.shift=air?0:this.shift;
    input.pitch=air?pitch(up,down,input.stick):0;
    this.shift=0;
    if(air&&directCanyon(race)){
      // A change in magnitude or direction does not start a new turn.
      // Require 100 ms at neutral before rearming the onset.
      this.neutralTicks=input.steer?0:this.neutralTicks+1;
      if(this.neutralTicks>=12)this.trimAge=0;
      else if((input.steer||this.trimAge)&&this.trimAge<72)this.trimAge++;
      if(input.padSteer){
        // Several fixed steps may consume the same sampled stick.
        const steer=canyonTrim(input.steer,race.player,this.trimAge);
        if(steer!==input.steer)return {...input,steer};
      }
    }
    return input;
  }
}
