// Shared by the authoritative host and the browser's short prediction window.
import {Race} from '../../src/physics.js'
import {step} from '../../src/session.js'

export const grid=['Left','Right']
export const keys={gas:1,brake:2,left:4,right:8,reset:16}
export const finish=track=>track.length+85 // One lap past the timing stripe.
const countdown=Math.round(3/step)
const timeout=Math.round(.6/step)

// Each driver gets the same human controls and chassis. Separate simulations
// explicitly exclude car contact, following assists, slipstream and AI.
function lane(track,index){
  const race=new Race(track,0,false)
  race.grandPrix=true
  race.cars[0].x=race.cars[0].lane=index===0?-2.5:2.5
  return race
}

function drive(race,buttons){
  race.step(step,{
    throttle:Number(!!(buttons&keys.gas)),brake:Number(!!(buttons&keys.brake)),
    steer:Number(!!(buttons&keys.right))-Number(!!(buttons&keys.left)),digital:true,assist:true
  })
}

export class Sprint {
  constructor(track){
    this.tick=-countdown
    this.drivers=grid.map((name,i)=>({
      race:lane(track,i),seq:0,ready:false,age:timeout,buttons:0,reset:false,resetAfter:0,time:null
    }))
  }
  receive(index,{seq,buttons,ready}){
    const d=this.drivers[index]
    if(seq<=d.seq)return false
    if((buttons&keys.reset)&&!(d.buttons&keys.reset)&&this.tick>=d.resetAfter)d.reset=true
    d.buttons=buttons
    d.seq=seq
    d.ready=ready
    d.age=0
    return true
  }
  advance(){
    for(const d of this.drivers){
      if(++d.age>=timeout){
        d.ready=d.reset=false
        d.buttons=0
      }
    }
    if(this.tick<0&&!this.drivers.every(d=>d.ready)){
      this.tick=-countdown
      return
    }
    if(this.drivers.every(d=>d.time!==null)||++this.tick<=0)return
    for(const d of this.drivers){
      if(d.time!==null)continue
      if(d.reset){
        d.race.recover()
        d.reset=false
        d.resetAfter=this.tick+Math.round(1/step)
      }
      const car=d.race.cars[0],before=car.s,line=finish(d.race.track)
      drive(d.race,d.buttons)
      if(car.s>=line)d.time=(this.tick-(car.s-line)/(car.s-before))*step
    }
  }
  snapshot(index){
    const cars=this.drivers.map(d=>({
      car:d.race.cars[0],buttons:d.buttons,ready:d.ready,online:d.age<timeout,time:d.time
    }))
    return {tick:this.tick,index,seq:this.drivers[index].seq,cars}
  }
}

// The renderer always follows its first model. Keep that presentation order
// separate from the seat assigned to this browser. Only the host records time.
export class Client {
  constructor(track,index){
    this.index=index
    this.lanes=grid.map((_,i)=>lane(track,i))
    this.race={time:0,cars:[]}
    this.tick=-countdown
    this.history=new Map()
    this.cars=[]
    this.offset=grid.map(()=>({s:0,x:0}))
    this.seq=-1
  }
  reconcile(packet){
    if(packet.index!==this.index||packet.seq<=this.seq)return
    const oldTick=this.tick
    const old=this.lanes.map(r=>r.cars[0])
    this.tick=this.hostTick=packet.tick
    this.seq=packet.seq
    this.cars=packet.cars
    this.lanes.forEach((race,i)=>{
      race.time=Math.max(0,packet.tick*step)
      race.cars[0]=packet.cars[i].car
    })
    for(const n of this.history.keys())if(n<=this.tick)this.history.delete(n)
    // Reapply only the inputs sampled after this authoritative tick. A client
    // cannot extend a countdown or keep driving indefinitely on stale data.
    if(this.tick<0)this.history.clear()
    else while(this.tick<oldTick&&this.history.has(this.tick+1)){
      this.advance(this.history.get(this.tick+1))
    }
    this.lanes.forEach((race,i)=>{
      const car=race.cars[0],offset=this.offset[i]
      for(const axis of ['s','x']){
        const delta=offset[axis]+old[i][axis]-car[axis]
        offset[axis]=this.tick===oldTick&&Math.abs(delta)<2?delta:0
      }
    })
  }
  advance(buttons){
    if(this.tick<0||this.tick>=this.hostTick+24)return
    this.history.set(++this.tick,buttons)
    this.lanes.forEach((race,i)=>{
      if(this.cars[i].time===null)drive(race,i===this.index?buttons:this.cars[i].buttons)
    })
  }
  frame(dt){
    const models=this.race.cars
    for(const [slot,i] of [this.index,1-this.index].entries()){
      const c=this.lanes[i].cars[0],offset=this.offset[i]
      offset.s*=Math.exp(-dt*18)
      offset.x*=Math.exp(-dt*18)
      models[slot]={...c,id:slot,s:c.s+offset.s,x:c.x+offset.x}
    }
    const [you,other]=models
    // Ghost through the opponent without putting their mesh inside the camera.
    if(this.cars[1-this.index]?.time!=null||
      (Math.abs(this.lanes[0].gap(you,other))<5.5&&Math.abs(you.x-other.x)<2.1))models.length=1
    this.race.time=Math.max(0,this.tick*step)
    return this.race
  }
}
