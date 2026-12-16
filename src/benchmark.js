// Frame pacing is measured from presentation callbacks, independently of the
// fixed-step car simulation. A complete frame is charged to the sample even
// when it ends just after the 20 second boundary.
const warmup=2,sampleLength=20;
const epsilon=1e-9;

// Spread a frame across the seconds it actually occupied. A long stall
// spanning a boundary must affect both bars, even if no frame ended in one.
function graphFor(intervals){
  const bars=Array(sampleLength).fill(0),coverage=bars.slice();
  let start=0;
  for(const frame of intervals){
    const end=start+frame;
    for(let j=Math.floor(start);j<sampleLength&&j<end;j++){
      const share=Math.min(end,j+1)-Math.max(start,j);
      bars[j]+=share/frame;
      coverage[j]+=share;
    }
    start=end;
  }
  return bars.map((frames,i)=>coverage[i]>epsilon?frames/coverage[i]:0);
}

// GPU time is optional. Sample one render in four and never wait for it.
// Some browsers or drivers omit the extension or suppress query results.
class GpuTimer {
  constructor(gl){
    this.gl=gl;
    this.queue=[];
    this.active=null;
    this.count=this.sum=this.tick=0;
    this.samples=[];
    try{this.ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2')}catch{}
  }
  poll(){
    if(!this.ext||this.active||!this.queue.length)return;
    const {gl,ext,queue}=this;
    try{
      if(gl.isContextLost()){this.dispose();return}
      // Only read results the driver has already flagged as available.
      const ready=gl.getQueryParameter(queue[0],gl.QUERY_RESULT_AVAILABLE);
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
        for(const q of queue)gl.deleteQuery(q);
        queue.length=0;
        return;
      }
      if(!ready)return;
      const nanos=gl.getQueryParameter(queue[0],gl.QUERY_RESULT);
      gl.deleteQuery(queue.shift());
      if(Number.isFinite(nanos)&&nanos>0){
        this.sum+=nanos/1e6;
        this.samples.push(nanos/1e6);
        this.count++;
      }
    }catch{this.dispose()}
  }
  begin(){
    if(!this.ext||this.active||this.tick++%4||this.queue.length>=6)return;
    const {gl,ext}=this;
    try{
      if(gl.isContextLost()){this.dispose();return}
      if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return;
      this.active=gl.createQuery();
      if(this.active)gl.beginQuery(ext.TIME_ELAPSED_EXT,this.active);
    }catch{this.dispose()}
  }
  end(){
    if(!this.active)return;
    try{
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.queue.push(this.active);
      this.active=null;
    }catch{this.dispose()}
  }
  dispose(){
    const {gl,ext}=this;
    this.gl=null;
    if(!ext)return;
    this.ext=null;
    if(this.active){
      try{gl.endQuery(ext.TIME_ELAPSED_EXT)}catch{}
      this.queue.push(this.active);
      this.active=null;
    }
    for(const q of this.queue){try{gl.deleteQuery(q)}catch{}}
    this.queue.length=0;
  }
}

export class Benchmark {
  constructor(gl,goal=60){
    this.goal=goal;
    this.elapsed=0;
    this.intervals=[];
    this.input={assist:true,throttle:1,brake:0,digital:true,steer:0};
    this.ticks=0;
    this.timer=new GpuTimer(gl);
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
  get done(){return this.elapsed+epsilon>=warmup+sampleLength}
  beginFrame(){if(this.elapsed>=warmup&&!this.done)this.timer.begin()}
  endFrame(){this.timer.end()}
  dispose(){this.timer.dispose()}
  update(delta){
    if(this.done||!Number.isFinite(delta)||delta<=0)return this.done;
    if(this.elapsed<warmup){
      // Start on the first complete interval after warm-up.
      this.elapsed+=delta;
      if(this.elapsed+epsilon>=warmup)this.elapsed=warmup;
      return false;
    }
    this.timer.poll();
    this.intervals.push(delta);
    this.elapsed+=delta;
    return this.done;
  }
  result(){
    const times=this.intervals.slice().sort((a,b)=>a-b),frames=times.length;
    const total=values=>values.reduce((a,b)=>a+b,0);
    const seconds=total(times),tail=times.slice(-Math.ceil(frames*.01));
    const msAt=p=>1000*(times[Math.ceil(p*frames)-1]||0);
    // Allow the same half millisecond of timer quantisation as 0.3.
    const within=fps=>frames?100*times.filter(t=>t<=1/fps+.0005+epsilon).length/frames:0;
    const onTarget=within(this.goal);
    const gpu=this.timer.samples.slice().sort((a,b)=>a-b);
    const gpu95=gpu.length?gpu[Math.ceil(.95*gpu.length)-1]:null;
    return {
      frames,seconds,mean:frames?frames/seconds:0,low:frames?tail.length/total(tail):0,
      p95:msAt(.95),p99:msAt(.99),worst:msAt(1),
      hit60:within(60),onTarget,goal:this.goal,gpu95,slow:frames?100-onTarget:0,
      hitches:times.filter(t=>t>1/30+epsilon).length,graph:graphFor(this.intervals),
      gpuMs:this.timer.count?this.timer.sum/this.timer.count:null,gpuSamples:this.timer.count
    };
  }
}

// A refresh-limited run cannot establish GPU headroom. Only propose higher
// resolution after a sustained margin, or a lower preset when pacing suffers.
export function recommend(stats,settings={},width=0,height=0){
  const {mean,p95,hit60,hitches,gpuMs,gpuSamples,frames}=stats;
  const {scale=1,quality=2}=settings;
  const goal=stats.goal||60;
  const meet=mean>=goal-1&&(stats.onTarget??hit60)>=95;
  const percent=Math.round(scale*100);
  if(!frames)return 'Run the test again to collect frame times.';
  if(meet&&hitches<=2){
    if(mean>=1.2*goal&&p95<=852/goal&&percent<100)
      return 'Try '+Math.min(100,percent+10)+'% render scale, then retest.';
    return 'On target for '+goal+' FPS at '+(width===2560&&height===1440?'1440p.':'this resolution.');
  }
  if(meet)return 'Occasional stalls. Close background apps and retest.';
  if(gpuSamples>=8&&gpuMs>0&&gpuMs<780/goal&&mean<.95*goal)
    return 'Check the display refresh cap and background load.';
  if(width>2560&&height>1440&&quality>2)return 'Try the High preset for a 1440p target.';
  if(percent>70&&mean>=goal*.75)return 'Try '+(percent-10)+'% render scale and retest for '+goal+' FPS.';
  if(quality>0)return 'Try '+['Low','Medium','High'][quality-1]+' graphics and retest for '+goal+' FPS.';
  if(percent>70)return 'Try 70% render scale and retest.';
  return 'Check display limits and close background apps.';
}
