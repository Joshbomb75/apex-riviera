// A press belongs to the phase in which it began. Sample the stick every
// frame, but consume a shift on exactly one fixed step, even at low FPS.
export function flightInput(input,pad,analog,keys,deadzone){
  const y=pad?.axes[1]||0;
  const stick=Math.sign(y)*Math.max(0,Math.abs(y)-deadzone)/(1-deadzone);
  const up=!!(keys.has('KeyE')||analog?.upshift);
  const down=!!(keys.has('KeyQ')||analog?.downshift);
  return {...input,up,down,stick,pitch:up||down?Number(up)-Number(down):stick};
}

export class PilotInput {
  constructor(){this.reset()}
  reset(){
    this.shift=0;
    this.lockUp=this.lockDown=true;
  }
  press(code,race){
    if(!race.player.air&&!race.player.capture&&race.countdown<=0){
      this.shift=code==='KeyE'?1:-1;
    }
  }
  tick(input,air){
    this.lockUp=input.up&&(this.lockUp||!air);
    this.lockDown=input.down&&(this.lockDown||!air);
    const up=input.up&&!this.lockUp,down=input.down&&!this.lockDown;
    input.shift=air?0:this.shift;
    input.pitch=air?(up||down?Number(up)-Number(down):input.stick):0;
    this.shift=0;
    return input;
  }
}
