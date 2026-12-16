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
  return {...input,up,down,paddleUp,paddleDown,stick,pitch:pitch(up||paddleUp,down||paddleDown,stick)};
}

export class PilotInput {
  constructor(){this.reset()}
  reset(keys,pilotArrows=false){
    this.shift=0;
    // In the live game only a new keydown can put a discarded action
    // back. Keyup and a fresh press may both precede the next frame.
    // Sampled controls instead need a neutral reading to unlock.
    this.lockUp=this.lockDown=!keys;
    this.lockPaddleUp=this.lockPaddleDown=true;
    if(keys)releaseDirections(keys,pilotArrows);
  }
  press(code,race){
    if(!race.player.air&&!race.player.capture&&race.countdown<=0){
      this.shift=code==='KeyE'?1:-1;
    }
  }
  tick(input,air){
    this.lockUp=input.up&&(this.lockUp||!air);
    this.lockDown=input.down&&(this.lockDown||!air);
    this.lockPaddleUp=input.paddleUp&&(this.lockPaddleUp||!air);
    this.lockPaddleDown=input.paddleDown&&(this.lockPaddleDown||!air);
    const up=input.up&&!this.lockUp||input.paddleUp&&!this.lockPaddleUp;
    const down=input.down&&!this.lockDown||input.paddleDown&&!this.lockPaddleDown;
    input.shift=air?0:this.shift;
    input.pitch=air?pitch(up,down,input.stick):0;
    this.shift=0;
    return input;
  }
}
