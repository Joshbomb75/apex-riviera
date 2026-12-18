// Synchronise runs at the slipway. Both branches use the same along-track
// coordinate, so the deep route pays for the extra distance it travels.
import {launch,split,merge,length,gates} from '../dive/course.js'
import {step} from '../session.js'
import {crossedAt} from '../stewards.js'
import {readSlot,writeProgress} from '../storage.js'
import {layouts} from '../flight/layout.js'
const names=['','Ice Slot','Current Channel']
// Preserve non-finite samples for validation, normalize signed zero for JSON.
const round=n=>Math.round(n*10000)/10000+0
const channels=['x','y','heading','pitch','bank','steer']
const cap=90,interval=1/15,precision=.0001
// Up to 1,440 frames with eight values rounded to four decimal places.
const ghostLimit=128*1024
const reference=({route,split,merge,frames})=>({route,split,merge,frames})
const time=t=>t.toFixed(3)+' s'
const signed=t=>(t<=-.0005?'−':t>=.0005?'+':'')+time(Math.abs(t))

function valid(r){
  if(!r||![1,2].includes(r.route)||!Number.isFinite(r.split)||!Number.isFinite(r.merge)||
      r.split<=0||r.merge<=r.split||r.merge>cap||
      !Array.isArray(r.frames)||r.frames.length<2||r.frames.length>cap*16)return false
  const gate=gates[1],deep=r.route===2
  const x=deep?gate.x2??gate.x:gate.x,y=deep?gate.y2:gate.y,radius=deep?gate.radius2:gate.radius
  let previous,fork=false,middle=false
  for(const frame of r.frames){
    if(!Array.isArray(frame)||frame.length!==channels.length+2||
      !frame.every(Number.isFinite)||frame[0]<0||frame[0]>cap||
      frame[1]<launch-2||frame[1]>merge+2||
      frame.slice(2).some(v=>Math.abs(v)>150))return false
    const [t,s]=frame
    if(previous){
      // 15 Hz plus the timing gates. Allow well above launch speed and
      // room for contact to push the car back, but never a forward jump.
      const dt=t-previous[0],ds=s-previous[1]
      if(dt<=0||dt>interval+precision||ds>150*(dt+precision)||ds< -15||
        Math.hypot(frame[2]-previous[2],frame[3]-previous[3])>15)return false
    }
    // Keep the first crossing even if the car reverses through the fork.
    if(t<r.split-precision&&s>split+precision)return false
    if(t>=r.split-precision&&t<=r.split+step+precision&&s>=split&&s<split+2)fork=true
    // The middle gate can fall between samples. The apertures are at
    // different depths, so the saved branch must match the actual path.
    if(Math.abs(s-gate.s)<6&&Math.hypot(frame[2]-x,frame[3]-y)<radius+6)middle=true
    previous=frame
  }
  return fork&&middle&&r.frames[0][0]<=step+precision&&r.frames[0][1]<launch+2&&
    Math.abs(previous[0]-r.merge)<=step+precision&&previous[1]>=merge-precision
}

function ghostAt(frames,t,p,origin){
  let l=0,h=frames.length-1
  while(l+1<h){
    const mid=(l+h)>>1
    if(frames[mid][0]<t)l=mid
    else h=mid
  }
  const a=frames[l],b=frames[h]
  const f=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])))
  const blend=i=>a[i]+(b[i]-a[i])*f
  const car={s:blend(1)+origin}
  for(let i=0;i<channels.length;i++)car[channels[i]]=blend(i+2)
  // Avoid driving inside an opaque double in the cockpit.
  const gap=Math.hypot(car.s-p.s,car.x-p.x,car.y-p.y)
  car.alpha=.59*Math.min(1,Math.max(0,(gap-2)/4))
  return car.alpha?car:null
}

export class DiveGhost {
  constructor(race,inTour=false,storage){
    this.inTour=inTour
    this.storage=storage
    this.load(race,race.assistHistory?.assisted??race.assist)
    this.before=race.player.s
    this.lap=race.lap
    this.resets=race.player.resets
  }
  load(race,assisted){
    // Approach trim starts after the merge. The pre-merge ghost therefore
    // shares the existing Direct key for Manual, Cues and approach Assist.
    this.assisted=assisted
    this.category=[+this.inTour,+race.wet,+assisted,race.cars.length,race.totalLaps].join('')
    this.key='riviera-dive-ghost-narrows-416-'+this.category
    this.runs=[]
    this.best=undefined
    this.changed=this.unavailable=false
    try{
      this.storage??=localStorage
      const r=readSlot(this.storage,this.key,ghostLimit)
      if(r&&this.matches(r))this.best=reference(r)
      else if(r)this.unavailable=true
    }catch{this.unavailable=true}
  }
  matches(run){
    return run.layout===layouts.dive.id&&run.category===this.category&&valid(run)
  }
  tick(race){
    if(!race.time)return
    const assisted=race.assistHistory?.assisted??race.assist
    // Before the first timed step either class may change. After that,
    // switching on guidance can only promote the run to Assisted. Discard
    // pending Direct writes and compare an active sector to its new rival.
    if(assisted!==this.assisted&&(!this.started||assisted)){
      this.load(race,assisted)
      this.reference=this.best
      if(!this.current)this.banner=null
      race.ghostCar=null
    }
    this.started=true
    const p=race.player,origin=(race.lap-1)*length,s=p.s-origin
    const crossing=mark=>crossedAt(race.time,step,this.before,p.s,origin+mark)
    const start=crossing(launch),fork=crossing(split),end=crossing(merge)
    this.before=p.s
    if(this.lap!==race.lap||p.resets!==this.resets){
      this.lap=race.lap
      this.resets=p.resets
      this.current=this.banner=race.ghostCar=null
      return
    }
    if(start!==null&&!this.current&&!p.ghost){
      this.reference=this.best
      this.current={start,frames:[]}
    }
    const r=this.current
    if(!r)return
    const elapsed=race.time-r.start
    if(elapsed>cap){this.current=this.banner=race.ghostCar=null;return}
    const last=r.frames.at(-1)
    if(!last||elapsed-last[0]>=interval-precision||fork!==null&&!r.split||end!==null){
      r.frames.push([round(elapsed),round(s),...channels.map(k=>round(p[k]))])
    }
    if(fork!==null&&!r.split){
      r.route=p.route
      r.split=round(fork-r.start)
      this.banner={run:r,until:Infinity}
    }
    if(end!==null){
      r.merge=round(end-r.start)
      this.current=race.ghostCar=null
      if(!valid(r)){this.banner=null;return}
      this.banner={run:r,until:race.time+4}
      this.runs.push({run:r,reference:this.reference})
      if(!this.best||r.merge<this.best.merge){this.best=reference(r);this.changed=true}
    }
  }
  // Sample once per display frame, independent of physics and replay rates.
  pose(race,visible){
    if(!visible||!this.reference||!this.current){race.ghostCar=null;return}
    const elapsed=race.time-this.current.start
    race.ghostCar=elapsed<=this.reference.merge?
      ghostAt(this.reference.frames,elapsed,race.player,(race.lap-1)*length):null
  }
  save(){
    if(!this.changed)return
    // The initial read may have failed, or another window may have
    // finished first. Never replace an unknown trace or a faster run.
    let retained
    try{
      const record={layout:layouts.dive.id,category:this.category,...this.best}
      writeProgress(this.storage,this.key,record,ghostLimit,old=>{
        if(!this.matches(old))return false
        if(old.merge>record.merge)return true
        retained=reference(old)
        return false
      })
    }catch{
      if(!retained){this.unavailable=true;return}
      this.best=retained
    }
    this.changed=this.unavailable=false
  }
  show(race){
    let card=document.getElementById('diveDelta')
    if(!card){
      card=document.createElement('div')
      card.id='diveDelta'
      card.innerHTML='<small></small><b></b>'
      document.getElementById('diveHUD').append(card)
    }
    const {banner,reference}=this
    card.hidden=!banner||race.time>banner.until
    if(card.hidden)return
    const r=banner.run,where=r.merge?'merge':'split'
    const label=names[r.route]+'   /   '+where
    const gap=reference?r[where]-reference[where]:0
    const value=reference?signed(gap)+' vs ghost':time(r[where])
    if(card.firstChild.textContent!==label)card.firstChild.textContent=label
    if(card.lastChild.textContent!==value)card.lastChild.textContent=value
    card.classList.toggle('behind',gap>=.0005)
  }
  report(row){
    const last=this.runs.at(-1)
    if(!last)return row('Dive ghost','No clean sector')
    const {run:r,reference:ref}=last
    const mark=where=>time(r[where])+(ref?'   /   '+signed(r[where]-ref[where]):'')
    return row(names[r.route]+' split',mark('split'))+row('Merge',mark('merge'))+
      (ref?row('Sector vs '+names[ref.route],signed((r.merge-r.split)-(ref.merge-ref.split))):'')+
      (this.unavailable?row('Ghost storage','Not saved'):'')
  }
}
