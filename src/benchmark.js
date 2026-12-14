// Repeat the same keyboard inputs for each graphics preset. Sample actual
// presentation intervals independently of the physics integration step.
export class Benchmark {
  constructor(){
    this.elapsed=0;
    this.intervals=[];
    this.input={assist:true,throttle:1,brake:0,digital:true,steer:0};
    this.ticks=0;
  }
  control(session){
    if(!(this.ticks++ % 30)){
      const p=session.player;
      const curve=session.track.curvature(p.s+.22*p.speed);
      const error=p.x+.3*p.speed*p.heading;
      this.input.steer=Math.abs(error)>3.5?-Math.sign(error):Math.abs(curve)>.004?Math.sign(curve):0;
    }
    return this.input;
  }
  update(delta){
    if(this.elapsed>=2 && delta>0)this.intervals.push(delta);
    this.elapsed+=delta;
    return this.elapsed>=22&&this.intervals.length>0;
  }
  result(){
    const times=this.intervals.slice().sort((a,b)=>b-a);
    const rate=values=>values.length/values.reduce((a,b)=>a+b,0);
    return {mean:rate(times),low:rate(times.slice(0,Math.ceil(times.length*.01)))};
  }
}
