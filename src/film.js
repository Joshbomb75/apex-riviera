// The recorder samples at 30 Hz, independent of render rate. Keep the last
// 30 seconds of simulation, including a finite, exact finish-line sample.
import {ImpactHistory} from './impact.js';
import {step} from './session.js';

const rate=30, stride=Math.round(1/(step*rate)), capacity=rate*30+2;
const fields=['s','x','speed','spin','steer','yaw','rpm','gear','latG','longG',
  'curb','slip','impact','impactSide','scrape','throttle','brake','draft','cut','heading','lateral',
  'omegaFL','omegaFR','omegaRL','omegaRR','spinFL','spinFR','spinRL','spinRR',
  'lockup','wheelspin','understeer','oversteer','beta','yawRate','downforce',
  'absActive','tcActive','ride','roll','pitch','shock','dirtyAir','manual','shiftTime',
  'shiftDirection','shiftDenied','limiter','engineBrake','bottoming','energy','drs','eligible',
  'deploying','pitting','pitRequested','serviceLeft','wingChange','wingLeft','wingRight','wingDamage','brakeFade','tyreWarning','slipFront','slipRear','stops','tyreCode','replacementCode','pitCode'];
const tyreNames=['','Soft','Medium','Hard','Wet'];
const pitPhases=['','entry','lane','service','exit','merge','queue'];
const channels=['loads','travel','temps','wear','skid','spinSlip','brakeTemp','flat','thump','deflection','toe','bent','utilisation'];
const discrete=new Set(['gear','absActive','tcActive','manual','shiftDirection','limiter','drs','eligible','deploying','pitting','pitRequested','wingChange','wingLeft','wingRight','wingDamage','stops','tyreCode','replacementCode','pitCode']);
const circle=2*Math.PI;
export class Recorder {
  constructor(race){
    this.replay=Object.create(race);
    this.replay.cars=race.cars.map(c=>({...c,...Object.fromEntries(channels.map(k=>[k,[0,0,0,0]])),dampers:null}));
    this.interval=(fields.length+4*channels.length)*race.cars.length;
    this.frames=new Float32Array(capacity*this.interval);
    this.times=new Float64Array(capacity);
    this.impacts=new ImpactHistory(capacity,race.cars.length);
    this.cuts=new Float64Array(capacity);
    this.length=this.tick=0;
    this.surfaces=[];
    this.lastSecond=-1;
    this.record(race);
  }
  record(race,final=false){
    this.impacts.record(race);
    if(this.tick++%stride && !final)return;
    const slot=this.length++%capacity;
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
  at(seconds){
    const t=Math.max(this.start,Math.min(seconds,this.end));
    let a=Math.min(this.length-1,Math.floor(t*rate+1e-6));
    const oldest=Math.max(0,this.length-capacity);
    a=Math.max(a,oldest);
    // The frame estimate rounds through tiny timestamp differences.
    // Never let that tolerance move a pending hit ahead of its tick.
    if(a>oldest&&this.times[a%capacity]>t)a--;
    const b=Math.min(this.length-1,a+1)%capacity;
    a%=capacity;
    const blend=a===b?0:Math.min(1,Math.max(0,(t-this.times[a])/(this.times[b]-this.times[a])));
    // A manual reset can teleport the player across several lanes in
    // one physics tick. Never sweep through traffic between samples.
    const cut=this.cuts[b],snap=cut!==this.cuts[a];
    this.replay.recoveryTime=t>=cut?cut:this.cuts[a];
    let i=a*this.interval,j=b*this.interval;
    for(const c of this.replay.cars){
      const jump=snap&&c.id===0;
      const mix=jump?Number(t>=cut):blend;
      for(const key of fields){
        const x=this.frames[i++],y=this.frames[j++];
        let diff=y-x;
        // Keep the wheel speed recorded at each corner, including full
        // revolutions, a stopped front wheel and a spinning driven tyre.
        if(jump){c[key]=mix?y:x;continue}
        if(key==='heading'||key==='beta')diff-=Math.round(diff/circle)*circle;
        if(key.startsWith('spin')){
          const omega=key==='spin'?(c.gear<0?-1:1)*c.speed/.36:c['omega'+key.slice(4)];
          diff+=Math.round((omega*(this.times[b]-this.times[a])-diff)/circle)*circle;
        }
        c[key]=discrete.has(key)?(mix<.5?x:y):x+diff*mix;
      }
      if(blend>0&&blend<1)this.impacts.read(c,c.id,t,this.times[a]);
      c.pitPhase=pitPhases[c.pitCode]||'';
      c.compound=tyreNames[c.tyreCode]||'';
      c.replacement=tyreNames[c.replacementCode]||'';
      for(const k of channels)for(let wheel=0;wheel<4;wheel++){
        const x=this.frames[i++],y=this.frames[j++];
        c[k][wheel]=x+(y-x)*mix;
      }
    }
    this.replay.time=t;
    const surface=this.surfaces[Math.floor(t+1e-6)%32];
    if(surface)this.replay.surface=surface;
    return this.replay;
  }
}

export const introLength=6.6;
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
// Flight over the bay, then drop inside the lighting arches, skimming the grid.
const intro=[
  [0,-121,109,153, -22,3,-35, 48],
  [1.5,-43,67,113, -9,1,-38, 53],
  [2.9,-4,25,66, 0,1,-36, 61],
  [3.9,-2,6.5,31, -.8,1,-24, 59],
  [4.9,-.8,1.6,9.7, -.2,.76,-4, 52],
  [5.65,-.3,1,4.85, 0,.69,1.6, 49],
  [6.6,.1,1.32,4.25, 0,.65,1.8, 50]
];
const finish=[
  [0,0,1.52,5.65,0,.7,.55,52],
  [1.3,-.68,.61,3.34,-.48,.47,1.57,55],
  [2.25,-3.3,.87,3.1,0,.45,.28,55],
  [3.6,-5.65,2.88,2.8,0,.53,-.45,49],
  [4.55,-6.3,4.4,5.7,0,.5,-.65,51],
  [5.4,-6.48,5.65,7.8,0,.5,-1.34,52]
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
export function shot(kind,t){
  if(kind==='intro')return pose(intro,t);
  if(kind==='finish')return pose(finish,t);
  return pose(reel,t%30);
}
