import {object,readSlot,writeProgress} from '../storage.js'
import {crossedAt} from '../stewards.js'
import {trialRoute,trialSections,traversal} from './trialRoutes.js'
import {layouts} from './layout.js'
import {approachMode} from './approach.js'
import {frontSlot} from './grid.js'

export {trialSections}

const rules='solo-out-2'
const ms=t=>Math.round(1000*t)
const settle=ms=>new Promise(resolve=>setTimeout(resolve,ms))

function valid(result,sections){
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

function key({wet,assist,approach,road,abs,tc,manual},channel){
  const pilot=assist?3:approach==='assist'?2:approach==='cues'?1:0
  return [+wet,pilot,+road,+abs,+tc,+manual].join('')+(channel||'')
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

// At most 128 classes per route (2 weather × 4 pilot × 16 road).
// Keep malformed or future data intact. Never consult the GP slots.
export function trialBook(storage,course='canyon'){
  const route=trialRoute(course),sections=trialSections(route)
  const layout=course==='fjord'?'fjord':layouts[course].id
  const slot='riviera-trial-'+course+'-'+layout+'-1'
  const limit=(course==='dive'?32:16)*1024
  const classes=course==='dive'?/^[01][0-3][01]{4}[12]$/:
    course==='orbit'?/^0[0-3][01]{4}$/:/^[01][0-3][01]{4}$/
  const records={}
  let active,pending=false,unavailable=false
  function merge(data,submitted){
    if(data.course!==course||data.layout!==layout||data.rules!==rules||
        Object.keys(data).length!==4||!object(data.records))return false
    const entries=Object.entries(data.records)
    if(!entries.every(([id,r])=>classes.test(id)&&valid(r,sections)))return false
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
    const packet={course,layout,rules}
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
      writeProgress(storage??localStorage,slot,{course,layout,rules,records},limit,merge)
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
    if(race.course!==course||race.road.track.curvature!==route.curvature||
        (route.id&&race.route!==route)||race.totalLaps!==3||
        race.cars.length!==1||race.time||race.laps.length||race.lap!==1||
        race.player.s!==(race.gridStart===frontSlot?frontSlot:0))
      throw Error('Time trial needs a new three-lap solo race')
    active?.cancel()
    refresh()
    const p=race.player,laps=[]
    let times={...records},resets=p.resets,station=p.s,clock=race.time
    let path,lastSplit
    function begin(){
      const setup=mode(race,settings),id=key(setup)
      lastSplit=race.lastSplit
      path=traversal(route,(race.lap-1)*route.length)
      return {lap:race.lap,time:race.time-race.lastSplit,splits:[],crossings:[],
        mode:setup,channel:0,key:id,invalid:'',record:false,best:times[id]??null}
    }
    let lap=begin()
    function classify(){
      const id=key(lap.mode,lap.channel)
      if(id!==lap.key){
        lap.key=id
        lap.best=times[id]??null
      }
    }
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
      // A retry can return to the open fork. Clear the old comparison
      // until the driver commits again, retaining the invalid verdict.
      if(course==='dive'&&lap.invalid&&p.s<lap.lap*route.length&&lap.channel!==p.route){
        lap.channel=p.route
        classify()
      }
      return lap
    }
    function tick(dt,input={}){
      if(active!==trial||!(dt>0)||race.finishTime!=null)return
      if(race.countdown>0)return race.tick(dt,input)
      const before=p.s,air=p.air,start=race.lastSplit,origin=(lap.lap-1)*route.length
      const captured=p.capture,gates=p.gates
      sample(lap,race,input)
      status()
      if(before!==station||race.time!==clock||start!==lastSplit)lap.invalid||='Incomplete lap'
      race.tick(dt,input)
      status(race.message||'Recovery')
      resets=p.resets
      station=p.s
      clock=race.time
      path.observe(lap,p,before,air,captured,gates,clock)
      classify()

      lap.time=race.time-start
      const index=lap.splits.length
      if(index<sections.length-1){
        const at=crossedAt(race.time,dt,before,p.s,origin+sections[index].end)
        if(at!=null)split(lap,at-start)
      }
      if(race.laps.length!==lap.lap)return
      lap.time=race.laps[lap.lap-1]
      split(lap,lap.time)
      if(!path.complete(lap,p,before)||!valid(result(lap),sections))lap.invalid||='Incomplete lap'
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
    best(config,settings={},channel=0){
      if(config.course!==course||course==='dive'&&channel!==1&&channel!==2)return null
      refresh()
      return records[key(mode(config,settings),channel)]??null
    }}
}
