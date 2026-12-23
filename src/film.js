// The recorder samples at 30 Hz, independent of render rate. Keep the last
// 30 seconds of simulation, including a finite, exact finish-line sample.
import {step} from './session.js';

const rate=30, stride=Math.round(1/(step*rate)), capacity=rate*30+2;
// Read the gear and clutch cut on the same tick as the shift sound.
// Keep pressure at full precision. A Float32 can round a steady pedal
// just below the brake lamp threshold up across it.
const controls=['gear','cut','shiftTime','shiftDirection','exhaust'];
const measured=['speed','impact','impactSide','scrape','brake'];
const fields=['s','x','speed','spin','steer','yaw','rpm','latG','longG',
  'curb','slip','throttle','draft','heading','lateral',
  'omegaFL','omegaFR','omegaRL','omegaRR','spinFL','spinFR','spinRL','spinRR',
  'lockup','wheelspin','understeer','oversteer','beta','yawRate','downforce',
  'absActive','tcActive','ride','roll','pitch','shock','dirtyAir','manual','shiftDenied','limiter','engineBrake','bottoming','energy','drs','eligible',
  'deploying','pitting','pitRequested','wingChange','wingLeft','wingRight','wingDamage','brakeFade','tyreWarning','slipFront','slipRear','stops','tyreCode','replacementCode','pitCode'];
const tyreNames=['','Soft','Medium','Hard','Wet'];
const pitPhases=['','entry','lane','service','exit','merge','queue'];
const pitIndex=fields.indexOf('pitCode'),serviceCode=pitPhases.indexOf('service');
const refit=new Set(['pitCode','stops','wingChange','wingLeft','wingRight','wingDamage',
  'replacementCode','tyreCode','temps','wear','flat','thump','toe','bent']);
const channels=['loads','travel','temps','wear','skid','spinSlip','brakeTemp','flat','thump','deflection','toe','bent','utilisation'];
const discrete=new Set(['absActive','tcActive','manual','limiter','drs','eligible','deploying','pitting','pitRequested','wingChange','wingLeft','wingRight','wingDamage','stops','tyreCode','replacementCode','pitCode']);
const circle=2*Math.PI;
export class Recorder {
  constructor(race){
    this.replay=Object.create(race);
    this.replay.cars=race.cars.map(c=>({...c,...Object.fromEntries(channels.map(k=>[k,[0,0,0,0]])),dampers:null}));
    this.interval=(fields.length+4*channels.length)*race.cars.length;
    this.frames=new Float32Array(capacity*this.interval);
    this.times=new Float64Array(capacity);
    this.poseTicks=new Float64Array(capacity);
    this.temporary=false;
    // The pose cadence is too slow for a short scrape or the instant
    // speed change at impact. Keep those channels at the simulation rate.
    this.tickTimes=new Float64Array(capacity*stride);
    this.contacts=new Float64Array(this.tickTimes.length*measured.length*race.cars.length);
    this.controls=new Float32Array(this.tickTimes.length*controls.length*race.cars.length);
    // A service clock counts down from a full job on the first stopped
    // tick. Blending from zero would play part of the exchange backwards.
    this.service=new Float64Array(this.tickTimes.length*race.cars.length);
    this.cuts=new Float64Array(capacity);
    this.length=this.tick=0;
    this.surfaces=[];
    this.lastSecond=-1;
    this.record(race);
  }
  record(race,final=false){
    const tick=this.tick++;
    if(tick%stride===0||final)this.complete(race,true);
    else this.contact(race);
  }
  contact(race){
    const index=(this.tick-1)%this.tickTimes.length;
    this.tickTimes[index]=race.time;
    let work=index*race.cars.length;
    let j=index*controls.length*race.cars.length;
    let i=index*measured.length*race.cars.length;
    for(const c of race.cars){
      this.service[work++]=c.pitPhase==='service'?(c.serviceLeft??0):-1;
      for(const k of controls)this.controls[j++]=c[k]??0;
      for(const k of measured)this.contacts[i++]=c[k];
    }
  }
  // Pause or recovery can update the latest state between regular
  // poses. Replace just this temporary sample on resume. An explicit
  // record(race,true) always commits its own pose, even in a short gap.
  complete(race,commit=false){
    this.contact(race);
    const tick=this.tick-1;
    if(!this.length||this.poseTicks[(this.length-1)%capacity]!==tick){
      if(!this.temporary)this.length++;
      this.temporary=!commit;
    }
    const slot=(this.length-1)%capacity;
    this.poseTicks[slot]=tick;
    this.times[slot]=race.time;
    this.cuts[slot]=race.recoveryTime??-1;
    // Track conditions evolve much more slowly than the contact patches.
    // Keep one snapshot per second, independent of display frame cadence.
    const second=Math.floor(race.time+1e-6);
    if(race.surface?.snapshot && second!==this.lastSecond){
      this.lastSecond=second;
      const index=second%32;
      this.surfaces[index]=race.surface.snapshot(this.surfaces[index]);
    }
    let i=slot*this.interval;
    for(const c of race.cars){
      for(const k of fields)this.frames[i++]=k==='tyreCode'?tyreNames.indexOf(c.compound):
        k==='replacementCode'?tyreNames.indexOf(c.replacement):k==='pitCode'?pitPhases.indexOf(c.pitPhase):c[k]??0;
      for(const k of channels)for(let wheel=0;wheel<4;wheel++)this.frames[i++]=c[k]?.[wheel]??0;
    }
  }
  get end(){return this.times[(this.length-1)%capacity]}
  get start(){return Math.max(this.times[Math.max(this.length-capacity,0)%capacity],this.end-30)}
  playbackTime(seconds){
    // The player clock can reach a 120 Hz deadline a fraction before
    // the simulation clock does. Align only those deadlines. A direct
    // seek with at() still honours the actual recorded timestamp.
    const start=this.start,elapsed=seconds-start;
    const k=Math.round(elapsed/step);
    if(Math.abs(elapsed-k*step)>1e-10)return seconds;
    const oldest=Math.max(0,this.length-capacity)%capacity;
    const first=Math.max(this.poseTicks[oldest],this.tick-1-30/step);
    const tick=first+k;
    if(tick<0||tick>=this.tick)return seconds;
    const time=this.tickTimes[tick%this.tickTimes.length];
    return Math.abs(time-seconds)<step/2?time:seconds;
  }
  at(seconds){
    const t=Math.max(this.start,Math.min(seconds,this.end));
    let a=Math.max(0,this.length-capacity),end=this.length;
    while(a+1<end){
      const n=(a+end)>>1;
      if(this.times[n%capacity]<=t)a=n;
      else end=n;
    }
    const b=Math.min(this.length-1,a+1)%capacity;
    const n=this.tickTimes.length;
    let tick=this.poseTicks[a%capacity];
    while(tick+1<this.tick&&this.tickTimes[(tick+1)%n]<=t)tick++;
    let work=tick%n*this.replay.cars.length;
    let control=tick%n*controls.length*this.replay.cars.length;
    let sample=tick%n*measured.length*this.replay.cars.length;
    a%=capacity;
    const blend=a===b?0:Math.min(1,Math.max(0,(t-this.times[a])/(this.times[b]-this.times[a])));
    // A manual reset can teleport the player across several lanes in
    // one physics tick. Never sweep through traffic between samples.
    const cut=this.cuts[b],snap=cut!==this.cuts[a];
    this.replay.recoveryTime=t>=cut?cut:this.cuts[a];
    let i=a*this.interval,j=b*this.interval;
    for(const c of this.replay.cars){
      for(const k of controls)c[k]=this.controls[control++];
      c.exhaust=!!c.exhaust;
      const clock=this.service[work++];
      c.serviceLeft=Math.max(0,clock);
      // Only the fitted parts change in one tick. Preserve the continuous
      // position, spin and suspension through the approach and departure.
      const was=this.frames[i+pitIndex]===serviceCode;
      const now=this.frames[j+pitIndex]===serviceCode;
      const jump=snap&&c.id===0;
      const mix=jump?Number(t>=cut):blend;
      const swap=!jump&&was!==now;
      const fitted=Number(now===(clock>=0));
      for(const key of fields){
        const x=this.frames[i++],y=this.frames[j++];
        let diff=y-x;
        // Keep the wheel speed recorded at each corner, including full
        // revolutions, a stopped front wheel and a spinning driven tyre.
        if(jump){c[key]=mix?y:x;continue}
        if(swap&&refit.has(key)){c[key]=fitted?y:x;continue}
        if(key==='heading'||key==='beta')diff-=Math.round(diff/circle)*circle;
        if(key.startsWith('spin')){
          const omega=key==='spin'?(c.gear<0?-1:1)*c.speed/.36:c['omega'+key.slice(4)];
          diff+=Math.round((omega*(this.times[b]-this.times[a])-diff)/circle)*circle;
        }
        c[key]=discrete.has(key)?(mix<.5?x:y):x+diff*mix;
      }
      for(const k of measured)c[k]=this.contacts[sample++];
      c.pitPhase=pitPhases[c.pitCode]||'';
      c.compound=tyreNames[c.tyreCode]||'';
      c.replacement=tyreNames[c.replacementCode]||'';
      for(const k of channels)for(let wheel=0;wheel<4;wheel++){
        const x=this.frames[i++],y=this.frames[j++];
        c[k][wheel]=swap&&refit.has(k)?(fitted?y:x):x+(y-x)*mix;
      }
    }
    this.replay.time=t;
    const surface=this.surfaces[Math.floor(t+1e-6)%32];
    if(surface)this.replay.surface=surface;
    return this.replay;
  }
}

export {introLength} from './openingTime.js';
import {arrival} from './openingTime.js';
export const finishLength=5.4;
// C1 interpolation across authored keyframes. Time, lateral, height, distance
// behind driver, aim offsets x/y/z and vertical field of view, in degrees.
function pose(keys,t){
  const i=keys.findIndex(k=>k[0]>=t);
  if(i<0)return keys.at(-1).slice(1);
  if(!i)return keys[0].slice(1);
  const a=keys[i-1],b=keys[i],p=keys[i-2]||a,q=keys[i+1]||b;
  const span=b[0]-a[0],u=(t-a[0])/span,v=1-u;
  return a.slice(1).map((x,n)=>{
    const k=n+1;
    const m=(b[k]-p[k])*span/(b[0]-p[0]);
    const r=(q[k]-a[k])*span/(q[0]-a[0]);
    return (1+2*u)*v*v*x + u*v*v*m + u*u*(1+2*v)*b[k] - u*u*v*r;
  });
}
// Coordinates relative to the player's actual grid box. The airborne
// courses pull back from the crossing to the field. Stay above the start
// gantries until well clear, then lower the camera behind the player.
const roadTail=[
  [.60,-6,25,57,-2,1,-30,58],
  [.80,-1.4,8,27,-.5,1,-19,60],
  [.93,-.5,3.75,13,-.2,.97,-7,57],
  [1,0,2.36,8,0,.78,-2.5,56]
];
const flightTail=[
  [.61,-8,34,-35,6,3,-162,58],
  [.79,-2,15,15,0,1,-64,59],
  [.92,-.6,6.1,16,0,.9,-18,56],
  [1,0,3.6,10,0,.9,-5,54]
];
const openings={
  azur:[
    [0,-106,87,138,-26,2,-31,48],
    [.30,-47,59,101,-14,2,-34,53],...roadTail
  ],
  summit:[
    [0,76,97,165,-45,107,-126,47],
    [.30,30,66,109,-19,32,-78,51],...roadTail
  ],
  dune:[
    [0,36,74,154,-39,52,-126,43],
    [.30,11,55,109,-18,23,-80,51],...roadTail
  ],
  canyon:[
    [0,5,115,-335,197,24,-622,38],
    [.32,-20,83,-174,87,9,-396,48],...flightTail
  ],
  fjord:[
    [0,-17,147,-446,175,41,-690,38],
    [.32,-34,98,-229,86,20,-479,49],...flightTail
  ],
  orbit:[
    [0,-3,5,-294,0,9,-333,41],
    [.27,2,6,-223,0,7,-327,47],
    [.54,2,5.7,-117,0,3,-215,51],
    [.78,.7,5,-27,0,1,-83,55],
    [.93,.1,4,6,0,.9,-20,54],
    [1,0,3,11,0,.9,-4,53]
  ],
  dive:[
    [0,36,169,-458,-9,-16,-772,45],
    [.32,18,99,-241,-7,-7,-500,50],...flightTail
  ]
};
// Trackside rail measured from the centreline. Ease in towards the front
// quarter, hold low through the stripe, then open up to the cars behind.
const finish=[
  [0,7.48,1.42,-9.4,0,.68,0,34],
  [1.8,7.48,.86,-5.75,0,.59,0,31.5],
  [3,7.48,.99,-5.92,0,.58,0,32],
  [4.05,7.48,1.58,-7.31,0,.56,0,34],
  [5.4,7.48,3.64,-10.8,0,.5,0,38]
];
// Sweep between rear quarters without crossing over the driver. Maintain
// a longitudinal gap even when the wall removes the full lateral offset.
const reel=[
  [0,0,3.2,8,0,.72,-.7,45],
  [4.5,-4.8,2.4,6.2,0,.72,-.7,42],
  [9,-5,2.6,6.5,0,.72,-.7,42],
  [15,0,4.3,9,0,.72,-.7,48],
  [21,5,2.6,6.5,0,.72,-.7,42],
  [25.5,4.8,2.4,6.2,0,.72,-.7,42],
  [30,0,3.2,8,0,.72,-.7,45]
];
export function shot(kind,t,course='azur'){
  if(kind==='intro')return pose(openings[course],t/arrival);
  if(kind==='finish')return pose(finish,t);
  return pose(reel,t%30);
}
