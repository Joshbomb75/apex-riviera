import {prepareRide,suspension} from './suspension.js';
import { Race } from './physics.js';

export const drivers=['You','F. Marchi','A. Torres','K. Mori','M. Aubry','L. Becker','S. Blake'];
const startLine=85;
export const step=1/120;
export const duration = sec => {
  if(sec==null||!Number.isFinite(sec))return '–:––.–––';
  const ms=Math.round(sec*1000);
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
};

export class Session {
  constructor(track,solo=false,wet=false) {
    this.solo=solo;
    this.race=new Race(track,solo?0:6,wet);
    this.race.cars.forEach(prepareRide);
    this.player=this.race.cars[0];
    this.track=track;
    this.laps=[];
    this.lap=1;
    this.start=null;
    this.lights=0;
    this.countdown=3.95;
    this.finishTime=null;
    this.results=new Map();
    this.finish=startLine+3*track.length;
    this.finishers=[];
    this.message='';
    this.messageTime=0;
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
    const old=this.race.cars.map(c=>c.s);
    this.race.step(step,input);
    for(const c of this.race.cars)suspension(c,this.track,step);
    const cross=(c,line)=>this.race.time-step*(c.s-line)/Math.max(.000001,c.s-old[c.id]);
    if(this.start===null && p.s>=startLine)this.start=cross(p,startLine);
    const line=startLine+this.lap*this.track.length;
    if(p.s>=line){
      const at=cross(p,line);
      const delta=at-this.start;
      this.start=at;
      this.laps.push(delta);
      this.lap++;
      this.notify('Lap '+this.laps.length+'   /   '+duration(delta),2.5);
    }
    if(!this.solo){
      for(const c of this.race.cars){
        if(c.s>=this.finish&&!this.results.has(c))this.results.set(c,cross(c,this.finish));
      }
      if(this.results.has(p)){
        this.finishTime=this.results.get(p);
        this.lap=3;
      }
    }
  }
}
