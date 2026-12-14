import {Surface} from './surface.js';
import { Race } from './physics.js';
import {compounds,prepareOfficials,requestPit,pits,trackLimits,settlePenalties} from './stewards.js';

export const drivers=['You','F. Marchi','A. Torres','K. Mori','M. Aubry','L. Becker','S. Blake'];
const startLine=85;
export const step=1/120;
export const duration = sec => {
  if(sec==null||!Number.isFinite(sec))return '–:––.–––';
  const ms=Math.round(sec*1000);
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
};

export class Session {
  constructor(track,solo=false,wet=false,totalLaps=3) {
    this.solo=solo;
    this.race=new Race(track,solo?0:6,wet);
    this.race.surface=new Surface(track,wet);
    this.previousS=new Float64Array(this.race.cars.length);
    this.player=this.race.cars[0];
    this.track=track;
    this.laps=[];
    this.lapValid=[];
    this.bestLap=Infinity;
    this.lap=1;
    this.start=null;
    this.lights=0;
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
    if(this.race.time>0||this.race.wet||!compounds.includes(name))return false;
    this.player.compound=this.nextCompound=name;
    return true;
  }
  cycleCompound(direction=1){
    if(!this.race.wet&&!this.player.pitting){
      const i=compounds.indexOf(this.nextCompound);
      this.nextCompound=compounds[(i+Math.sign(direction)+compounds.length)%compounds.length];
    }
    return this.nextCompound;
  }
  requestPit(){return requestPit(this)}
  invalidateLap(){this.player.invalidLap=true}
  recover(){
    const p=this.player;
    if(this.finishTime!==null||this.countdown>0||p.pitting||this.race.time<(this.recoverAfter??0))return false;
    this.recoverAfter=this.race.time+1;
    this.race.recover();
    this.invalidateLap();
    if(!this.solo)p.penalty+=5;
    this.notify(this.solo?'Recovery   /   Lap invalid':'Recovery   /   +5 s penalty',2.5);
    return true;
  }
  get order(){
    return this.race.cars.slice().sort((a,b)=>
      (this.results.get(a)??Infinity)-(this.results.get(b)??Infinity)||b.s-a.s);
  }
  get position(){return this.order.indexOf(this.player)+1}
  get elapsed(){return this.start===null?0:this.race.time-this.start}
  notify(text,period=1.6){
    this.message=text;
    this.messageTime=this.race.time+period;
  }
  tick(input,audio){
    const p=this.player;
    if(this.countdown>0){
      this.countdown-=step;
      const n=this.countdown<=0?0:Math.max(0,Math.min(5,Math.floor((4.12-this.countdown)/.59)));
      if(n!==this.lights){
        this.lights=n;
        this.track.setLights?.(n);
        audio.beep(n===0);
        if(!n)this.notify('GO',.72);
      }
      p.rpm+=(.26+input.throttle*.5-p.rpm)*.12;
      return;
    }
    if(this.finishTime!==null)return;
    const old=this.previousS;
    for(const car of this.race.cars)old[car.id]=car.s;
    pits(this,step);
    this.race.step(step,input);
    this.race.surface.step(this.race.cars,step);
    trackLimits(this,step);
    const cross=(c,line)=>this.race.time-step*(c.s-line)/Math.max(.000001,c.s-old[c.id]);
    if(this.start===null && p.s>=startLine){
      this.start=cross(p,startLine);
      p.invalidLap=p.offTrack;
    }
    const line=startLine+this.lap*this.track.length;
    if(p.s>=line){
      const at=cross(p,line);
      const delta=at-this.start;
      this.start=at;
      this.laps.push(delta);
      const valid=!p.invalidLap;
      this.lapValid.push(valid);
      if(valid)this.bestLap=Math.min(this.bestLap,delta);
      p.invalidLap=p.offTrack||p.pitting;
      this.lap++;
      if(!p.pitting)this.notify('Lap '+this.laps.length+'   /   '+(valid?duration(delta):'Invalid'),2.5);
    }
    if(!this.solo){
      for(const c of this.race.cars){
        if(c.s>=this.finish&&!this.results.has(c))this.results.set(c,cross(c,this.finish)+c.penalty);
      }
      if(this.results.has(p)){
        this.finishTime=this.results.get(p);
        this.lap=this.totalLaps;
        settlePenalties(this,step);
      }
    }
  }
}
