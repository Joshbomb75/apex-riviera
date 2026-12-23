import {circuits} from './circuits.js'
import {FirstDrive,awaitingThrottle} from './firstDrive.js'
import {fitTestRatios,resetTransmission} from './transmission.js'
import {resetTyres} from './tyres.js'
import {Session, gridWindow, step} from './session.js'

// This comparison remembers invitations only. It never pays out, settles a
// season, or copies driver settings, records or race selections into a save.
export const campaignSlot='riviera-campaign-1'
const route=['azur','summit']
const saves=[null,...route.map((_,i)=>JSON.stringify({version:1,completed:i+1}))]
const beam=85

// Only the two campaign races have authored weather. Solo drives keep
// their dry daylight settings, even when launched from a result screen.
export function campaignConditions(course){
  return {wet:course==='azur',golden:course==='summit'}
}

function course(track){
  const id=track?.id
  // The renderer must supply its actual circuit and full loop. Check the
  // timing distance against the sampler without rebuilding a second road.
  if(!route.includes(id)||track.circuit!==circuits.find(c=>c.id===id)||
     track.name!==track.circuit.name||track.turns?.length!==track.circuit.layout.length||
     !Number.isFinite(track.length)||!(track.length>track.turns.at(-1).end)||
     typeof track.sample!=='function'||!track.sample(0).pos.equals(track.sample(track.length).pos))
    throw RangeError('Expected the original Port Azur or Col du Vent circuit')
  return id
}

// A rematch can produce a genuine result without earning another invitation.
// Only a live race tick can witness a crossing. A menu, replay, borrowed
// results table or manually filled finishTime cannot create that evidence.
const starts=new WeakMap()
function classified(Base){
  return class extends Base {
    tick(input,audio){
      if(this.finishTime!==null)return
      super.tick(input,audio)
      if(this.finishTime===null)return
      const {player:p,previousS:old,finish,race}=this
      const launch=starts.get(this)
      if(old[0]<finish&&p.s>=finish&&p.gear>0&&!p.reversing&&!p.pitting&&
         this.completedLaps===1&&this.laps.length===1&&this.laps[0]>0&&
         this.start===this.rawTime(p)&&this.start>0&&this.start<=race.time&&
         race.time-this.start<=step+1e-9&&launch?.track===this.track&&
         launch.race===race&&launch.p===p&&launch.finish===finish){
        launch.time=this.finishTime
      }
    }
  }
}
const HarbourSprint=classified(FirstDrive)

// Keep the real start lights and grid. Car 1 is F. Marchi, eight metres ahead.
class MountainDuel extends classified(Session){
  constructor(track){
    super(track,false,false,3,1,gridWindow)
    this.stage='summitDuel'
    this.totalLaps=this.race.totalLaps=1
    this.finish=track.length+beam
  }
  get pitsOpen(){return false}
}

// The view settles during SET. Sample the existing clock, so the first
// numbered light, throttle and race start never have to wait for a shot.
export function summitReveal(grid){
  if(grid.stage!=='summitDuel'||grid.countdown<=3)return null
  const duration=Math.min(.9,grid.countdown-3),end=grid.countdown-duration
  return (session,settings,interrupted)=>{
    if(!grid)return 0
    if(session!==grid||interrupted||settings.view!==3||settings.motion!==1||session.countdown<=end+1e-8){
      grid=null
      return 0
    }
    const t=Math.min(1,(session.countdown-end)/duration)
    return Math.min(1,t*t*t*(10+t*(6*t-15)))
  }
}

// New solo car at the beam. Only the simulation and lap counter run.
// No qualifying, control-line timings, invalid lap rulings or split alerts.
class FreeDrive extends Session {
  constructor(track,rolling=false){
    super(track,true)
    this.stage='freeDrive'
    this.player.s=beam
    this.nextBeam=beam+track.length
    this.countdown=0
    this.signal=''
    // A driver can still have the accelerator down at the flag. Arm a
    // fresh solo car on a new press, including on a restart from Pause.
    this.waiting=true
    this.lift=null
    this.launchTitle=rolling?'Free drive  /  Rolling':'Free drive'
    if(rolling){
      // Warm solo car in second. The timed car can cross the harbour
      // line above 75 m/s, too fast to hand back just before Turn 1.
      this.player.speed=34
      this.player.temps.fill(90)
      resetTyres(this.player)
      resetTransmission(this.player,true)
    }
  }
  get onGrid(){return !!this.waiting}
  recover(){return !this.waiting&&super.recover()}
  invalidateLap(){}
  tick(input){
    if(awaitingThrottle(this,input))return
    const {race,player:p}=this
    const before=p.s
    race.step(step,input)
    race.surface.step(race.cars,step)
    if(before<this.nextBeam&&p.s>=this.nextBeam){
      // A spun car backing over this beam can't claim the same lap
      // again, and must still be able to finish the next one normally.
      this.nextBeam+=this.track.length
      if(!p.reversing&&p.gear>0){
        this.completedLaps++
        this.lap++
      }
    }
  }
}

export function gearPractice(track,short){
  const s=new FreeDrive(track)
  if(short)fitTestRatios(s)
  s.launchTitle=short?'Short ratios':'Standard ratios'
  return s
}

function classifiedTime(s,car){
  const crossing=s.crossings.get(car)
  return Number.isFinite(crossing?.raw)&&crossing.raw>0&&
    Number.isFinite(crossing.penalty)&&crossing.penalty>=0&&
    s.results.get(car)===crossing.raw+crossing.penalty
}

export function campaignFinish(s){
  const record=starts.get(s)
  if(!record?.time)return false
  const {track,race,p,rival,finish,time,id}=record
  return s.track===track&&s.race===race&&race.track===track&&track.id===id&&
    track.circuit===circuits.find(c=>c.id===id)&&track.name===track.circuit.name&&
    finish===track.length+beam&&
    s.stage===(id==='azur'?'firstDrive':'summitDuel')&&!s.solo&&s.round==null&&
    s.totalLaps===1&&race.totalLaps===1&&s.finish===finish&&s.lap===1&&
    s.completedLaps===1&&race.cars.length===2&&s.player===p&&p===race.cars[0]&&
    p.id===0&&rival===race.cars[1]&&rival.id===1&&!p.pitting&&
    Number.isFinite(p.s)&&p.s>=finish&&Number.isFinite(time)&&time>0&&
    s.finishTime===time&&s.results.get(p)===time&&classifiedTime(s,p)&&
    s.rawTime(p)===s.start&&s.finishPenalty(p)===p.penalty
}

// The player's own classification is final before the optional tail of
// the field arrives. Don't invent a margin or rival reaction in that gap.
export function campaignResult(s){
  if(!campaignFinish(s))return 'unknown'
  if(s.pendingResults)return 'pending'
  if(!classifiedTime(s,s.race.cars[1]))return 'unknown'
  return s.position===1?'win':'loss'
}

export function campaignHeading(s){
  const result=campaignResult(s)
  if(result==='pending')return 'At the flag'
  if(result==='unknown')return campaignFinish(s)?'You finished':'No result'
  const delta=s.results.get(s.player)-s.results.get(s.race.cars[1])
  if(delta===0)return 'Level on time'
  if(result==='win')return 'You won!'
  return delta<=2?'So close!':'Good effort!'
}

// Use the two official times after all penalties. Keep exact ties and
// sub-millisecond margins distinct even when both clocks round alike.
export function campaignMargin(s){
  if(!['win','loss'].includes(campaignResult(s)))return ''
  const us=s.results.get(s.player),them=s.results.get(s.race.cars[1])
  if(us===them)return 'Level on time'
  // Match duration() on each displayed clock before subtracting.
  const gap=Math.abs(Math.round(us*1000)-Math.round(them*1000))
  return gap?'By '+(gap/1000).toFixed(3)+' s':'Under 0.001 s'
}

export function campaign(storage,reading=-1,wings=false){
  const slot=wings?campaignSlot+'-wings':
    [0,1,2,3].includes(reading)?campaignSlot+'-reading-'+reading:campaignSlot
  let completed=0,notice='',active=null
  const temporary='Progress lasts until you close the game.'
  const unavailable='Storage unavailable. '+temporary
  const read=()=>storage.getItem(slot)??null
  // Only the two exact versioned values produced here are recognized.
  // Preserve unknown, damaged and oversized saves without parsing them.
  try{
    storage??=localStorage
    const index=saves.indexOf(read())
    if(index<0)notice='Unrecognized campaign save. '+temporary
    else completed=index
  }catch{notice=unavailable}

  function advance(){
    const previous=saves[completed]
    completed++
    if(notice)return
    try{
      // Recheck the raw slot, including absence. A different save may have
      // appeared, progressed or been deleted while this race was running.
      if(read()!==previous){
        notice='Campaign save changed. '+temporary
        return
      }
      storage.setItem(slot,saves[completed])
      if(read()!==saves[completed])notice=unavailable
    }catch{notice=unavailable}
  }
  return {
    get completed(){return completed},
    get next(){return route[completed]??null},
    get notice(){return notice},
    start(track,practice=false,rolling=false){
      active=null
      const id=course(track)
      if(practice)return new FreeDrive(track,rolling)
      if(id==='summit'&&!completed)throw RangeError('Finish Port Azur first')
      const s=id==='azur'?new HarbourSprint(track,campaignConditions(id).wet):new MountainDuel(track)
      starts.set(s,{track,id,race:s.race,p:s.player,rival:s.race.cars[1],finish:s.finish})
      if(id===route[completed])active=s
      return s
    },
    settle(s){
      if(!active||s!==active||!campaignFinish(s)||s.track.id!==route[completed])return false
      active=null
      advance()
      return true
    },
    leave(){active=null}
  }
}
