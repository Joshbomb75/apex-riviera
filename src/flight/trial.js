import {object,readSlot,writeProgress} from '../storage.js'
import {crossedAt} from '../stewards.js'
import {flightCourse} from './course.js'
import {layouts} from './layout.js'
import {approachMode} from './approach.js'

const route=flightCourse('canyon')
const layout=layouts.canyon.id
const slot='riviera-trial-canyon-'+layout+'-1'
const rules='solo-out-2'
const limit=16*1024
const ms=t=>Math.round(1000*t)
const settle=ms=>new Promise(resolve=>setTimeout(resolve,ms))

export function trialSections({north,bridge,length}=route){
  return [
    {name:'Flight',start:0,end:north},
    {name:'Descent',start:north,end:bridge.start},
    {name:'Return',start:bridge.start,end:length}
  ]
}

const sections=trialSections()
function valid(result){
  if(!object(result)||Object.keys(result).length!==2)return false
  const {time,splits}=result
  // Reject impossible speeds, lost precision and partial split tables.
  return Number.isFinite(time)&&Number.isSafeInteger(ms(time))&&
    Array.isArray(splits)&&splits.length===sections.length&&
    sections.every(({start,end},i)=>splits[i]>(end-start)/150&&splits[i]===ms(splits[i])/1000)&&
    splits.reduce((sum,t)=>sum+ms(t),0)===ms(time)
}

function mode(config,input){
  return {wet:!!config.wet,assist:!!config.assist,approach:approachMode(config),
    road:!!(input.assist??config.assist),abs:!!(input.abs??input.assist??true),
    tc:!!(input.tc??input.assist??true),manual:!!input.manual}
}

function key({wet,assist,approach,road,abs,tc,manual}){
  const pilot=assist?3:approach==='assist'?2:approach==='cues'?1:0
  return [+wet,pilot,+road,+abs,+tc,+manual].join('')
}

// As in AssistHistory, count the crossing step on its outgoing lap.
// The trial also separates road help from pilot guidance. A menu change
// alone cannot promote a lap, or undo assistance already received.
function sample(lap,race,input){
  if(!lap.started){
    lap.started=true
    lap.mode=mode(race,input)
  }else{
    const m=lap.mode
    m.assist||=race.assist
    if(m.assist)m.approach='manual'
    else if(m.approach==='manual'||race.approach==='assist')m.approach=approachMode(race)
    if(!race.player.air){
      m.road||=input.assist??race.assist
      m.abs||=input.abs??input.assist??true
      m.tc||=input.tc??input.assist??true
      m.manual&&=!!input.manual
    }
  }
  return key(lap.mode)
}

function result(lap){
  return {time:lap.time,splits:lap.splits.slice()}
}

// Use the official unrounded lap to judge improvements. Round cumulative
// crossings only once so the three displayed intervals always add up.
function split(lap,elapsed){
  const previous=lap.crossings.at(-1)??0
  lap.crossings.push(elapsed)
  lap.splits.push((ms(elapsed)-ms(previous))/1000)
}

function compare(lap,records){
  lap.best=records[lap.key]??null
  lap.record=lap.lap>1&&!lap.invalid&&(!lap.best||lap.time<lap.best.time)
  if(lap.record)records[lap.key]=result(lap)
  return lap.record
}

// A single slot holds at most 128 times (2 weather × 4 pilot × 16 road).
// Keep malformed or future data intact. Never consult the GP slots.
export function trialBook(storage){
  const records={}
  let active,pending=false,unavailable=false
  function merge(data,submitted){
    if(data.course!=='canyon'||data.layout!==layout||data.rules!==rules||
        Object.keys(data).length!==4||!object(data.records))return false
    const entries=Object.entries(data.records)
    if(!entries.every(([id,r])=>/^[01][0-3][01]{4}$/.test(id)&&valid(r)))return false
    for(const [id,r] of entries){
      // A write verification may find our own run or a newer rival.
      // Do not count our own submission as a previous record.
      if(submitted?.[id]?.time!==r.time&&(!records[id]||r.time<records[id].time))records[id]=r
    }
    return true
  }
  function refresh(submitted){
    try{
      const data=readSlot(storage??localStorage,slot,limit)
      unavailable=!!data&&!merge(data,submitted)
      if(!unavailable)pending=Object.entries(submitted??records).some(([id,r])=>!(data?.records[id]?.time<=r.time))
      return unavailable?null:data
    }catch{unavailable=true}
  }
  function save(laps,persist){
    // Re-evaluate the earlier lap first so only comparable previous
    // performances can be the reference for the second attempt.
    const packet={course:'canyon',layout,rules}
    function rank(){
      const times=packet.records={...records}
      let changed=false
      for(const lap of laps)if(compare(lap,times))changed=true
      return changed
    }
    refresh()
    const changed=rank()
    if(!changed&&(!pending||!laps.some(l=>l.lap>1&&!l.invalid)))return
    pending=true
    if(persist&&!unavailable){
      try{
        writeProgress(storage??localStorage,slot,packet,limit,data=>{
          if(!merge(data))return false
          rank()
          return true
        })
        refresh(packet.records)
        rank()
      }catch{} // The in-memory reference survives a blocked or full store.
    }
    Object.assign(records,packet.records)
    if(!pending&&!unavailable)return packet.records
  }

  // Chromium can grant the next Web Lock before forwarding a storage
  // update to its renderer. Recheck a confirmed submission once, under
  // the same lock, without restoring a deleted or damaged slot.
  function reconcile(){
    if(!refresh()||!pending)return
    try{
      writeProgress(storage??localStorage,slot,{course:'canyon',layout,rules,records},limit,merge)
    }catch{} // Keep the faster table pending until a clean finish.
  }

  function updateResults(laps,written){
    refresh()
    for(const lap of laps){
      const best=records[lap.key]
      if(best&&best.time<written[lap.key]?.time){
        lap.best=best
        lap.record=false
      }
    }
  }

  function start(race,settings={}){
    if(race.route!==route||race.totalLaps!==3||race.cars.length!==1||race.time||race.laps.length)
      throw Error('Time trial needs a new three-lap solo Canyon race')
    active?.cancel()
    refresh()
    const p=race.player,laps=[]
    let times={...records},resets=p.resets,station=p.s,clock=race.time
    let launched=false,gates=0,landed=false
    function begin(){
      const setup=mode(race,settings),id=key(setup)
      launched=landed=false
      gates=0
      return {lap:race.lap,time:race.time-race.lastSplit,splits:[],crossings:[],
        mode:setup,key:id,invalid:'',record:false,best:times[id]??null}
    }
    let lap=begin()
    function status(reason='Recovery'){
      // Powered reverse rules out the whole session, including a
      // provisional best on lap two. A retry costs only the current lap.
      if(race.reversed&&lap.invalid!=='Reverse'){
        times={...records}
        for(const previous of laps){
          previous.invalid='Reverse'
          compare(previous,times)
        }
        lap.invalid='Reverse'
        lap.best=times[lap.key]??null
      }else if(p.resets!==resets)lap.invalid||=reason
      return lap
    }
    function tick(dt,input={}){
      if(active!==trial||!(dt>0)||race.finishTime!=null)return
      if(race.countdown>0)return race.tick(dt,input)
      const before=p.s,air=p.air,start=race.lastSplit,origin=(lap.lap-1)*route.length
      const id=sample(lap,race,input)
      if(id!==lap.key){
        lap.key=id
        lap.best=times[id]??null
      }
      status()
      if(before!==station||race.time!==clock)lap.invalid||='Incomplete lap'
      race.tick(dt,input)
      status(race.message||'Recovery')
      resets=p.resets
      station=p.s
      clock=race.time
      if(!air&&p.air&&before<origin+route.launch&&p.s>=origin+route.launch)launched=true
      const gate=route.gates[gates]
      if(air&&gate&&p.gates===gates+1&&before<=origin+gate.s&&p.s>=origin+gate.s)gates++
      if(air&&!p.air&&gates===route.gates.length&&p.contactTime===race.time)landed=true

      lap.time=race.time-start
      const index=lap.splits.length
      if(index<sections.length-1){
        const at=crossedAt(race.time,dt,before,p.s,origin+sections[index].end)
        if(at!=null)split(lap,at-start)
      }
      if(race.laps.length!==lap.lap)return
      lap.time=race.laps[lap.lap-1]
      split(lap,lap.time)
      if(!launched||!landed||p.air||!valid(result(lap)))lap.invalid||='Incomplete lap'
      compare(lap,times)
      laps.push(lap)
      if(!race.finishTime)lap=begin()
    }
    let stop,finished=false
    const ready=()=>active===trial&&!finished&&race.finishTime!=null&&laps.length===3
    function finish(persist){
      if(!ready())return false
      finished=true
      return save(laps,persist)
    }

    // Browser writers share one lock for the complete read/merge/write
    // of this slot. Never hold it while driving or presenting results.
    async function submit(done,locks,pause=settle){
      if(stop||!ready())return false
      let timer
      try{
        const controller=new AbortController()
        const deadline=new Promise(resolve=>{
          stop=()=>{resolve();controller.abort()}
          timer=setTimeout(stop,1500)
        })
        const options={mode:'exclusive',signal:controller.signal}
        const locked=task=>Promise.race([deadline,locks?.request(slot,options,lock=>{
          if(lock&&active===trial&&!options.signal.aborted)return task()
        })])
        const written=await locked(async()=>{
          const saved=finish(true)
          // Yield to renderer storage notifications before the next writer.
          if(saved)await Promise.race([deadline,pause(40)])
          return saved
        })
        if(written&&!options.signal.aborted){
          // Let queued writers finish. No listener or background retry
          // survives results, cancellation or a superseding launch.
          await Promise.race([deadline,pause(100)])
          if(!options.signal.aborted)await locked(reconcile)
          // Another writer can repair its own class just after ours.
          // Observe that last update without scheduling further writes.
          if(!options.signal.aborted)await Promise.race([deadline,pause(65)])
          if(active===trial)updateResults(laps,written)
        }
      }catch{} // Denied or unsupported locks must never permit an unlocked write.
      finally{
        clearTimeout(timer)
        stop=null
      }
      if(active!==trial)return false
      if(!finished)finish(false)
      active=null
      done()
      return true
    }

    const trial={tick,submit,laps,sections,
      // Synchronous single-writer simulation. Cannot bypass a queued save.
      finish(){
        if(stop||!ready())return false
        finish(true)
        active=null
        return true
      },
      get current(){return status()},
      get best(){return (active===trial&&!finished?times:records)[lap.key]??null},
      cancel(){
        if(active===trial)active=null
        stop?.()
      }}
    active=trial
    return trial
  }

  refresh()
  return {start,get pending(){return pending||unavailable},
    best(config,settings={}){
      if(config.course!=='canyon')return null
      refresh()
      return records[key(mode(config,settings))]??null
    }}
}
