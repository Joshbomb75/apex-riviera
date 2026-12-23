// The player can change paint without replacing the meshes. The builders
// merge painted parts with fixed hardware in the same vertex-colour buffer.
// Mark each paint channel before batching, then resolve it once after the
// merge. Matching an RGB value would also repaint the black parts which
// happen to use Papaya's secondary colour.
import {Color,Group} from 'three'
import {buildCar} from './car.js'
import {chassis,getChassis,getLivery} from './constructor.js'

export const channels={
  primary:new Color(-1,0,0),secondary:new Color(0,-1,0),trim:new Color(0,0,-1)
}

export function paintwork(root,initial){
  const bindings=[],seen=new Set()
  root.traverse(({geometry})=>{
    const attr=geometry?.attributes.color
    if(!attr||attr.itemSize!==3||seen.has(attr))return
    seen.add(attr)
    const runs=[],a=attr.array
    for(let i=0;i<a.length;i+=3){
      const slot=a[i]<0?0:a[i+1]<0?1:a[i+2]<0?2:-1
      if(slot===-1)continue
      // Some details such as the tempered metal on the thrusters are
      // deliberately darker than the body colour.
      const gain=-a[i+slot],start=i
      while(a[i+slot+3]===-gain)i+=3
      runs.push({start,end:i+3,slot,gain})
    }
    if(runs.length)bindings.push({attr,runs})
  })
  let current
  function apply(index){
    const next=getLivery(index)
    if(current===next)return
    const colors=[next.primary,next.secondary,next.trim].map(hex=>new Color(hex))
    for(const {attr,runs} of bindings){
      const a=attr.array
      for(const {start,end,slot,gain} of runs){
        const c=colors[slot],r=c.r*gain,g=c.g*gain,b=c.b*gain
        for(let i=start;i<end;i+=3){a[i]=r;a[i+1]=g;a[i+2]=b}
      }
      attr.needsUpdate=true
    }
    if(current)root.userData.repaint?.(next)
    current=next
  }
  apply(initial)
  return apply
}

// The renderer owns one bank for the road and the selector owns one per
// discipline. A bank has three chassis at most and no per-paint entries.
// Hidden shells stay in the scene for coordinated disposal on renderer exit.
// Only update() may exchange the visible shell. An idle callback never has
// authority to display an old selection or to advance the camera.
export function garageCars(settings,kit=null){
  const cache=new Group(),ready=new Map()
  cache.visible=false
  let job,active,idle,disposed=false
  const key=()=>chassis.indexOf(getChassis(settings.chassis))

  function prepare(index,budget=Infinity){
    if(ready.has(index))return ready.get(index)
    if(job?.index!==index){
      // Partial jobs own only CPU data. Nothing from them has reached GL.
      job={index,livery:settings.livery,steps:buildCar(0,true,0,index,settings.livery,kit,channels)}
    }
    const end=performance.now()+budget
    do{
      const step=job.steps.next()
      if(step.done){
        const car=step.value
        if(kit)car.traverse(node=>{if(node.renderOrder===-1)node.visible=false})
        const entry={car,paint:paintwork(car,job.livery)}
        ready.set(index,entry)
        cache.add(car)
        job=null
        return entry
      }
    }while(performance.now()<end)
  }
  // Let a cold opening build the selected chassis in the same steps
  // as the idle garage, without scheduling speculative work.
  function* first(budget=32){
    while(!prepare(key(),budget))yield
    return update()
  }
  function warm(){
    if(disposed||idle!==undefined||ready.size===chassis.length)return
    const token=requestIdleCallback(deadline=>{
      if(token!==idle)return
      idle=undefined
      if(disposed||ready.size===chassis.length)return
      const left=deadline.timeRemaining()
      if(deadline.didTimeout||left>=2){
        const target=key()
        // Give the requested chassis priority over speculative work.
        const index=ready.has(target)?chassis.findIndex((_,i)=>!ready.has(i)):target
        prepare(index,Math.max(0,Math.min(4,left-1)))
      }
      warm()
    },{timeout:80})
    idle=token
  }
  function update(immediate=false){
    const index=key()
    const next=prepare(index,immediate||!active?Infinity:3)
    if(!next)warm()
    if(next&&next!==active){
      if(active)cache.add(active.car)
      active=next
      active.car.removeFromParent()
    }
    active.paint(settings.livery)
    return active.car
  }
  function pause(){
    if(idle!==undefined)cancelIdleCallback(idle)
    idle=undefined
    job=null
  }
  function stop(){
    pause()
    disposed=true
  }
  return {first,update,warm,pause,stop,cache,get pending(){return !ready.has(key())}}
}
