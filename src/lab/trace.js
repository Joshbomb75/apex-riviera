// Time trial telemetry stays out of the race, replay and all-car lap tables.
// A timed lap starts at Session's timing line, not the grid origin.
import {getChassis} from '../constructor.js';
import {baseline,tuning} from '../setup.js';
import {crossedAt} from '../stewards.js';
import {step} from '../session.js';
import {readSlot,writeProgress} from '../storage.js';

const channels=['x','yaw','steer','speed','pitch','roll','throttle','brake'];
const switches=['assist','abs','tc','manual'];
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
const frameBytes=20,maxSamples=1800;
const pairLimit=100000;
const every=Math.round(1/(step*15));

function setupOf(settings){
  const setup={...baseline};
  for(const [name,key,values] of tuning)if(values.includes(settings[key]))setup[key]=settings[key];
  for(const k of switches)setup[k]=!!settings[k];
  return setup;
}
function blend(a,b,t){
  const result={};
  for(const key of channels){
    let d=b[key]-a[key];
    if(key==='yaw')d=Math.atan2(Math.sin(d),Math.cos(d));
    result[key]=a[key]+t*d;
  }
  return result;
}
function along(a,b,key,t){return a[key]+(b[key]-a[key])*t}
function firstAt(list,key,x){
  let low=0,high=list.length-1;
  while(low<high){
    const mid=(low+high)>>1;
    if(list[mid][key]<x)low=mid+1;
    else high=mid;
  }
  return list[low];
}

export class Trace {
  constructor(samples,setup,splits,mixed=false){
    this.samples=samples;
    this.setup=setup;
    this.splits=splits;
    this.mixed=mixed;
    this.time=samples.at(-1).time;
    this.length=samples.at(-1).s;
    // A spin can momentarily reverse progress. Retain the complete timeline
    // for the ghost. For deltas, look up the first passage at a distance.
    this.forward=[];
    for(const [i,p] of samples.entries()){
      p.index=i;
      if(!i||p.s>this.forward.at(-1).s)this.forward.push(p);
    }
  }
  atDistance(distance){
    const s=clamp(distance,0,this.length);
    const b=firstAt(this.forward,'s',s);
    if(!b.index)return {...b};
    const a=this.samples[b.index-1],t=(s-a.s)/(b.s-a.s);
    return {...blend(a,b,t),time:along(a,b,'time',t),s};
  }
  atTime(seconds){
    const time=clamp(seconds,0,this.time);
    const b=firstAt(this.samples,'time',time);
    if(!b.index)return {...b};
    const a=this.samples[b.index-1],t=(time-a.time)/(b.time-a.time);
    return {...blend(a,b,t),s:along(a,b,'s',t),time};
  }
  get sectors(){
    return [this.splits[0],this.splits[1]-this.splits[0],this.time-this.splits[1]];
  }
}

// Store only the most recent clean lap and its reference. Even a very
// slow event is capped at 36 kB of binary data per lap before base64.
function pack(trace){
  if(!trace)return null;
  const {samples,setup,splits,time,length,mixed}=trace;
  const bytes=new Uint8Array(samples.length*frameBytes),data=new DataView(bytes.buffer);
  // Intermediate samples must precede the exact finish on reload.
  // If rounding alone crosses it, step one positive Float32 back.
  function writeSample(offset,value,end,interior){
    data.setFloat32(offset,value);
    if(interior&&value>0&&value<end&&data.getFloat32(offset)>=end){
      data.setUint32(offset,data.getUint32(offset)-1);
    }
  }
  samples.forEach((p,i)=>{
    const j=i*frameBytes,interior=i>0&&i<samples.length-1;
    writeSample(j,p.time,time,interior);
    writeSample(j+4,p.s,length,interior);
    data.setInt16(j+8,Math.round(p.x*1000));
    data.setInt16(j+10,Math.round(p.yaw*3000));
    data.setInt16(j+12,Math.round(p.steer*10000));
    data.setUint16(j+14,Math.round(p.speed*100));
    data.setInt8(j+16,clamp(Math.round(p.pitch*500),-127,127));
    data.setInt8(j+17,clamp(Math.round(p.roll*500),-127,127));
    data.setUint8(j+18,Math.round(255*p.throttle));
    data.setUint8(j+19,Math.round(255*p.brake));
  });
  return {time,setup,splits,mixed,data:btoa(String.fromCharCode(...bytes))};
}
function unpack(source,length){
  if(!source||typeof source.data!=='string'||source.data.length>maxSamples*frameBytes*4/3)return null;
  const {time,splits,setup,mixed}=source;
  if(!Number.isFinite(time)||time<length/150||time>86400||!Array.isArray(splits)||splits.length!==2||
     !splits.every(Number.isFinite)||!(0<splits[0]&&splits[0]<splits[1]&&splits[1]<time)||
     typeof mixed!=='boolean'||!setup||switches.some(k=>typeof setup[k]!=='boolean')||
     tuning.some(([,key,values])=>!values.includes(setup[key])))return null;
  const bytes=Uint8Array.from(atob(source.data),c=>c.charCodeAt(0));
  if(bytes.length%frameBytes||bytes.length<frameBytes*2)return null;
  const d=new DataView(bytes.buffer),samples=[];
  for(let j=0;j<bytes.length;j+=frameBytes){
    const p={
      time:d.getFloat32(j),s:d.getFloat32(j+4),x:d.getInt16(j+8)/1000,
      yaw:d.getInt16(j+10)/3000,steer:d.getInt16(j+12)/10000,speed:d.getUint16(j+14)/100,
      pitch:d.getInt8(j+16)/500,roll:d.getInt8(j+17)/500,
      throttle:d.getUint8(j+18)/255,brake:d.getUint8(j+19)/255
    };
    if(!Number.isFinite(p.time)||!Number.isFinite(p.s)||p.speed>110||Math.abs(p.x)>10||
       Math.abs(p.steer)>1||Math.abs(p.yaw)>7||Math.abs(p.s)>length+1)return null;
    const last=j+frameBytes===bytes.length;
    if(!j&&(p.time!==0||p.s!==0))return null;
    if(last){
      if(Math.abs(time-p.time)>.01||Math.abs(length-p.s)>.01)return null;
      // Exact endpoints come from the official clock, not the packed float.
      p.time=time;p.s=length;
    }
    if(j&&(p.time<=samples.at(-1).time||(!last&&p.s>=length)))return null;
    samples.push(p);
  }
  return new Trace(samples,setupOf(setup),splits,mixed);
}

export function trialKey(session,settings){
  return ['riviera-trial-14',session.track.id,session.race.wet?'wet':settings.golden?'golden':'dry',getChassis(settings.chassis).code].join('-');
}
const browserStore={getItem:key=>localStorage.getItem(key),setItem:(key,text)=>localStorage.setItem(key,text)};

export class LapBook {
  constructor(store=browserStore){
    this.store=store;
    this.cache=new Map();
  }
  read(key,length){
    const cached=this.cache.get(key);
    if(cached?.length===length)return cached;
    const pair={last:null,reference:null,best:null,length,persisted:true};
    try{
      const saved=readSlot(this.store,key,pairLimit);
      if(saved?.key===key&&saved.length===length){
        for(const k of ['last','reference']){
          try{pair[k]=unpack(saved[k],length)}catch{}
        }
        pair.best=faster(pair.last,pair.reference);
      }
    }catch{pair.persisted=false}
    this.cache.set(key,pair);
    return pair;
  }
  save(key,last){
    const pair=this.read(key,last.length);
    pair.reference=pair.best;
    pair.last=last;
    pair.best=faster(last,pair.reference);
    try{
      writeProgress(this.store,key,{key,length:last.length,last:pack(last),reference:pack(pair.reference)},pairLimit);
      pair.persisted=true;
    }catch{pair.persisted=false}
    return pair;
  }
}
const faster=(last,prior)=>!prior||last&&last.time<prior.time?last:prior;

export class Trial {
  constructor(session,settings,book){
    this.session=session;
    this.settings=settings;
    this.book=book;
    this.length=session.track.length;
    this.line=session.finish-session.totalLaps*this.length;
    this.key=trialKey(session,settings);
    this.pair=book.read(this.key,this.length);
    this.previous={...session.player};
    this.start=null;
    this.splits=[];
    this.marker=null;
    this.invalid=false;
  }
  get distance(){
    return this.start===null?0:clamp(this.session.player.s-this.origin,0,this.length);
  }
  get delta(){
    if(!this.pair.best||this.start===null)return null;
    return this.session.elapsed-this.pair.best.atDistance(this.distance).time;
  }
  ghost(){
    const {best}=this.pair;
    const s=this.session;
    if(!best||this.start===null||s.elapsed>best.time||s.player.invalidLap)return null;
    const pose=best.atTime(s.elapsed);
    pose.s+=this.origin;
    pose.chassis=this.settings.chassis;
    const gap=Math.hypot(pose.s-s.player.s,pose.x-s.player.x);
    // Fade through an overlap, including the moment the timer starts.
    pose.alpha=clamp((gap-3.6)/5,0,1)*clamp((170-gap)/40,0,1);
    return pose.alpha>0?pose:null;
  }
  tick(){
    const s=this.session,p=s.player,time=s.race.time;
    if(s.countdown>0)return;
    // A resumed lap can cross the line on its first tick. Count the
    // settings used for that step before saving the completed trace.
    if(this.start!==null&&!this.mixed)for(const k in this.setup){
      if(this.setup[k]!==this.settings[k]){this.mixed=true;break}
    }
    if(s.start!==null&&s.start!==this.start){
      const t=clamp(1-(time-s.start)/step,0,1);
      const boundary=blend(this.previous,p,t);
      if(this.start!==null){
        const official=s.laps.at(-1);
        this.invalid=s.lapValid.at(-1)!==true;
        if(!this.invalid&&this.splits.length===2){
          // A finish can coincide with the scheduled sample at the line.
          while(this.samples.length>1&&this.samples.at(-1).time>=official-1e-5)this.samples.pop();
          this.samples.push({...boundary,s:this.length,time:official});
          const lap=new Trace(this.samples,this.setup,this.splits,this.mixed);
          const prior=this.pair.best;
          this.marker={sector:3,at:time,split:lap.sectors[2],delta:prior?lap.sectors[2]-prior.sectors[2]:null};
          this.book.save(this.key,lap);
        }else this.marker=null;
      }
      this.start=s.start;
      this.origin=this.line+s.completedLaps*this.length;
      this.setup=setupOf(this.settings);
      this.mixed=false;
      this.splits=[];
      this.samples=[{...boundary,time:0,s:0}];
      this.interval=every;
      this.ticks=0;
    }else if(this.start!==null){
      const sector=this.splits.length+1;
      if(sector<=2){
        const crossing=crossedAt(time,step,this.previous.s,p.s,this.origin+this.length*sector/3);
        if(crossing!==null){
          const split=crossing-this.start-(this.splits.at(-1)||0);
          this.splits.push(crossing-this.start);
          const prior=this.pair.best;
          this.marker={sector,at:time,split,delta:prior?split-prior.sectors[sector-1]:null};
        }
      }
      if(++this.ticks%this.interval===0){
        // Preserve both ends while halving the rate for very slow laps.
        if(this.samples.length>=maxSamples-1){
          this.samples=this.samples.filter((_,i)=>!(i%2));
          this.interval*=2;
        }
        const sample={s:p.s-this.origin,time:s.elapsed};
        for(const k of channels)sample[k]=p[k];
        this.samples.push(sample);
      }
    }
    this.previous.s=p.s;
    for(const k of channels)this.previous[k]=p[k];
  }
}
