import {gridSignal} from './countdown.js';
import {Surface} from './surface.js';
import { Race } from './physics.js';
import {compounds,allCompounds,updatePitAdvice,prepareOfficials,requestPit,pits,trackLimits,settlePenalties,crossedAt} from './stewards.js';

export const drivers=['You','F. Marchi','A. Torres','K. Mori','M. Aubry','L. Becker','S. Blake'];
const startLine=85;
// Solo timing can run indefinitely. Only recent splits are needed for review.
export const recentLapLimit=64;
export const step=1/120;
export const duration = sec => {
  if(sec==null||!Number.isFinite(sec))return '–:––.–––';
  const ms=Math.round(sec*1000);
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
};

export class Session {
  constructor(track,solo=false,wet=false,totalLaps=3,rivals=6) {
    this.solo=solo;
    this.race=new Race(track,solo?0:rivals,wet);
    this.race.surface=new Surface(track,wet);
    this.previousS=new Float64Array(this.race.cars.length);
    this.player=this.race.cars[0];
    this.track=track;
    this.completedLaps=0;
    this.laps=[];
    this.lapValid=[];
    this.bestLap=Infinity;
    this.lap=1;
    this.start=null;
    this.signal='SET';
    this.countdown=3.95;
    this.finishTime=null;
    this.results=new Map();
    this.totalLaps=totalLaps===9?9:3;
    this.finish=startLine+this.totalLaps*track.length;
    this.finishers=[];
    this.message='';
    this.messageTime=0;
    prepareOfficials(this);
  }
  setCompound(name){
    if(this.race.time>0||this.race.wet||!(this.weather?allCompounds:compounds).includes(name))return false;
    this.player.compound=this.nextCompound=name;
    if(this.weather)this.player.temps.fill(name==='Wet'?60:78);
    updatePitAdvice(this);
    return true;
  }
  cycleCompound(direction=1){
    if(!this.race.wet&&!this.player.pitting){
      const available=this.weather?allCompounds:compounds;
      const i=available.indexOf(this.nextCompound);
      this.nextCompound=available[(i+Math.sign(direction)+available.length)%available.length];
      if(this.weather)this.manualPit=true;
      updatePitAdvice(this);
    }
    return this.nextCompound;
  }
  requestPit(){
    const requested=requestPit(this);
    updatePitAdvice(this);
    return requested;
  }
  invalidateLap(){this.player.invalidLap=true}
  recover(){
    const p=this.player;
    if(this.finishTime!==null||this.countdown>0||p.pitting||this.race.time<(this.recoverAfter??0))return false;
    if(!this.race.recover()){
      this.notify('Traffic approaching   /   Retry recovery',1.5);
      return false;
    }
    this.recoverAfter=this.race.time+1;
    this.race.recoveryTime=this.race.time;
    this.invalidateLap();
    if(!this.solo)p.penalty+=5;
    this.notify(this.solo?'Recovery   /   Lap invalid':'Recovery   /   +5 s penalty',2.5);
    return true;
  }
  get order(){
    return this.race.cars.slice().sort((a,b)=>{
      const ta=this.results.get(a),tb=this.results.get(b);
      if(ta===undefined&&tb===undefined)return b.s-a.s||a.id-b.id;
      // Resolve a dead heat on adjusted time using physical arrival. Never
      // reorder classified rivals by how far they drove past the flag.
      return (ta??Infinity)-(tb??Infinity)||b.penalty-a.penalty||a.id-b.id;
    });
  }
  get position(){return this.order.indexOf(this.player)+1}
  get onGrid(){return this.countdown>0||this.signal==='GO'}
  get elapsed(){return this.start===null?0:this.race.time-this.start}
  notify(text,period=1.6){
    this.message=text;
    this.messageTime=this.race.time+period;
  }
  tick(input,audio){
    const p=this.player;
    if(this.countdown>0){
      this.countdown-=step;
      const beat=gridSignal(this);
      if(beat!==this.signal){
        this.signal=beat;
        this.track.setLights?.(beat);
        audio.beep(beat==='GO');
      }
      p.rpm+=(.26+input.throttle*.5-p.rpm)*.12;
      return;
    }
    if(this.finishTime!==null)return;
    const old=this.previousS;
    for(const car of this.race.cars)old[car.id]=car.s;
    pits(this,step);
    this.race.step(step,input);
    if(this.signal==='GO'&&!gridSignal(this)){
      this.signal='';
      this.track.setLights?.('');
    }
    this.race.surface.step(this.race.cars,step);
    trackLimits(this,step);
    // Race progress is the unwrapped distance travelled around the course.
    // Reverse can clear an obstruction but cannot set a timed record, even
    // if a spun car happens to back across a line in the race direction.
    const backing=p.gear<0&&(p.speed>0||p.s!==old[p.id]);
    if(backing&&this.start!==null)this.invalidateLap();
    const cross=(c,line)=>crossedAt(this.race.time,step,old[c.id],c.s,line);
    if(this.start===null){
      this.start=cross(p,startLine);
      if(this.start!==null)p.invalidLap=p.offTrack||backing;
    }
    const line=startLine+this.lap*this.track.length;
    const at=cross(p,line);
    if(at!==null&&this.start!==null){
      const delta=at-this.start;
      this.start=at;
      this.completedLaps++;
      if(this.solo&&this.laps.length===recentLapLimit){
        this.laps.shift();
        this.lapValid.shift();
      }
      this.laps.push(delta);
      const valid=!p.invalidLap;
      this.lapValid.push(valid);
      if(valid)this.bestLap=Math.min(this.bestLap,delta);
      p.invalidLap=p.offTrack||p.pitting||backing;
      this.lap++;
      if(!p.pitting)this.notify('Lap '+this.completedLaps+'   /   '+(valid?duration(delta):'Invalid'),2.5);
    }
    if(!this.solo){
      for(const c of this.race.cars){
        if(this.results.has(c))continue;
        const time=cross(c,this.finish);
        if(time!==null)this.results.set(c,time+c.penalty);
      }
      if(this.results.has(p)){
        this.finishTime=this.results.get(p);
        this.lap=this.totalLaps;
        settlePenalties(this,step);
      }
    }
  }
}
