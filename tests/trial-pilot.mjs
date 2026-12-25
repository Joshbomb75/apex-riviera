import test from 'node:test'
import assert from 'node:assert/strict'
import {CanyonRace} from '../src/flight/race.js'
import {trialBook,trialSections} from '../src/flight/trial.js'
import {step} from '../src/session.js'
import {setDrivingMode} from '../src/flight/ground.js'

const slot='riviera-trial-canyon-ridge-1'
const setup={course:'canyon',wet:false,cars:1,solo:true,laps:3,assist:true}
const flat={throttle:1,assist:true,abs:true,tc:true}
const ms=t=>Math.round(1000*t)
const memory=()=>({
  getItem(k){return this[k]??null},
  setItem(k,v){assert.equal(k,slot);this[k]=v}
})

function run(db=memory(),options={},book=trialBook(db)){
  const config={...setup,...options},race=new CanyonRace(config)
  const trial=book.start(race,flat)
  const {player:p,route}=race
  function until(done,input=()=>flat){
    for(let i=0;i<300/step&&!done()&&!race.finishTime;i++)trial.tick(step,input())
    assert.ok(done(),race.message+' at '+p.s)
  }
  const finish=input=>{
    until(()=>race.finishTime!==null,input)
    assert.ok(trial.finish())
    return trial.laps
  }
  return {race,trial,p,route,book,db,until,finish,config}
}

test('Solo trial preserves official laps and interpolates Ridge crossings down to the displayed millisecond',()=>{
  for(const wet of [false,true]){
    const {race,trial,p,route,db,book,config}=run(memory(),{wet})
    const control=new CanyonRace(config)
    assert.deepEqual(trial.sections,trialSections(route))
    const {north,bridge,length}=route
    assert.deepEqual(trial.sections.map(s=>[s.start,s.end]),[[0,north],[north,bridge.start],[bridge.start,length]])
    let launched=0,gates=0,landed=0
    const elapsed=[[],[],[]]
    for(let i=0;i<240/step&&!race.finishTime;i++){
      const {s,lap,air,gates:count}=p,start=race.lastSplit
      // Ease off over the bridge on the first flyer so the last lap improves.
      const input=lap===2&&s>length+bridge.start&&s<length+bridge.end?{...flat,throttle:.64}:flat
      control.tick(step,input)
      trial.tick(step,input)
      if(!air&&p.air)launched++
      if(count<p.gates)gates++
      if(air&&!p.air)landed++
      for(const mark of [north,bridge.start,length]){
        const line=(lap-1)*length+mark
        if(s<line&&p.s>=line)elapsed[lap-1].push(race.time-step+step*(line-s)/(p.s-s)-start)
      }
    }
    assert.deepEqual([launched,gates,landed,p.resets],[3,6,3,0])
    assert.deepEqual(race.laps,control.laps)
    assert.deepEqual(trial.laps.map(l=>l.time),control.laps)
    assert.equal(race.finishTime,control.finishTime)
    assert.equal(db[slot],undefined)
    assert.ok(trial.finish())
    assert.equal(trial.finish(),false)
    for(const [i,l] of trial.laps.entries()){
      assert.equal(l.invalid,'')
      assert.equal(l.splits.length,3)
      assert.equal(l.splits.reduce((sum,t)=>sum+ms(t),0),ms(l.time))
      for(const [n,t] of elapsed[i].entries())assert.ok(Math.abs(l.crossings[n]-t)<1e-10)
    }
    const [out,first,last]=trial.laps
    assert.equal(out.record,false)
    assert.equal(first.best,null)
    assert.deepEqual(last.best,{time:first.time,splits:first.splits})
    assert.ok(first.record&&last.record)
    assert.equal(trial.best.time,last.time)
    assert.deepEqual(book.best(config,flat),trialBook(db).best(config,flat))
    assert.equal(book.best({...config,wet:!wet},flat),null)
    assert.equal(book.best({...config,course:'fjord'},flat),null)
  }
})

test('Launch failure, each missed gate, missed runway and manual recovery cost only the affected lap',()=>{
  const {p,race,trial,db,route,until,finish}=run()
  until(()=>p.resets===1,()=>({...flat,throttle:.25}))
  assert.match(race.message,/Launch/)
  until(()=>race.lap===2)
  assert.equal(trial.current.invalid,'')
  for(const [i,g] of route.gates.entries()){
    until(()=>p.s>route.length+g.s-2)
    p.x=g.x+22
    until(()=>p.resets===2+i)
    assert.equal(race.message,'Missed gate '+(i+1))
    assert.equal(p.gates,i)
    assert.equal(trial.current.invalid,'Missed gate 1')
  }
  until(()=>p.resets===4,()=>({...flat,pitch:+(route.distance(p.s)>800)}))
  assert.match(race.message,/Missed runway/)
  until(()=>!p.air)
  assert.ok(race.recover())
  until(()=>race.lap===3)
  assert.equal(trial.current.invalid,'')
  assert.equal(trial.best,null)
  const [out,bad,clean]=finish()
  assert.ok(out.invalid&&bad.invalid&&!bad.record&&clean.record)
  assert.equal(trialBook(db).best(setup,flat).time,clean.time)
})

test('Both flying laps recovered on the bridge leave the previous time intact',()=>{
  const db=memory()
  run(db).finish()
  const before=db[slot]
  const {race,p,route,until,trial,finish}=run(db)
  for(const lap of [2,3]){
    until(()=>race.lap===lap&&route.distance(p.s)>route.bridge.start)
    assert.ok(race.recover())
    assert.ok(trial.current.invalid)
  }
  assert.ok(finish().slice(1).every(l=>l.invalid&&!l.record))
  assert.equal(db[slot],before)
})

test('Selecting reverse at rest or backing up before launch preserves a session best',()=>{
  for(const move of [false,true]){
    const {race,p,trial,db,until,finish}=run()
    until(()=>!race.countdown)
    trial.tick(step,{manual:true,shift:-1})
    assert.equal(p.gear,-1)
    if(move){
      until(()=>p.s< -2,()=>({manual:true,throttle:1}))
      until(()=>!p.speed,()=>({manual:true,brake:1}))
    }
    until(()=>!race.road.cars[0].shiftTime,()=>({manual:true}))
    trial.tick(step,{manual:true,shift:1})
    until(()=>p.s>0)
    assert.equal(race.laps.length,0)
    assert.equal(!!race.reversed,move)
    const laps=finish()
    assert.ok(laps.every(l=>!l.invalid))
    assert.ok(laps.some(l=>l.record))
    assert.ok(db[slot])
  }
})

test('Pause edits, unused pavement help in flight and the outgoing crossing step classify separately',()=>{
  const {trial,race,p,route,until,finish,db}=run()
  until(()=>race.lap===2)
  const elapsed=trial.current.time
  setDrivingMode(race,{assist:false,approach:'assist'})
  trial.tick(0,{...flat,manual:true})
  setDrivingMode(race,setup)
  assert.equal(trial.current.time,elapsed)
  const bare={...flat,abs:false,tc:false,throttle:.55}
  until(()=>p.air,()=>bare)
  trial.tick(step,flat)
  until(()=>p.s>2*route.length-.85,()=>bare)
  assert.ok(!trial.current.mode.abs&&!trial.current.mode.tc)
  until(()=>race.lap===3,()=>flat)
  const [,first,last]=finish(()=>bare)
  assert.ok(first.mode.abs&&first.mode.tc&&!last.mode.abs&&!last.mode.tc)
  assert.notEqual(first.key,last.key)
  assert.equal(last.best,null)
  assert.ok(first.record&&last.record)
  const restored=trialBook(db)
  assert.equal(restored.best(setup,flat).time,first.time)
  assert.equal(restored.best(setup,bare).time,last.time)
  for(const change of [{assist:false},{manual:true},{abs:false},{tc:false}]){
    assert.equal(restored.best(setup,{...flat,...change}),null)
  }
})

test('One live approach or pilot step promotes the outgoing lap only, with independent road assist',()=>{
  const {trial,race,p,route,until,finish,db}=run()
  const direct={...setup,assist:false,approach:'manual'}
  const cues={...direct,approach:'cues'},trim={...direct,approach:'assist'}
  setDrivingMode(race,trim)
  until(()=>!race.countdown)
  setDrivingMode(race,setup)
  until(()=>race.lap===2)
  setDrivingMode(race,cues)
  function fly(){
    if(!p.air)return flat
    const aim=route.reference(p.s+.5*p.speed)
    return {...flat,steer:2*(aim.x-p.x)/19,pitch:(2*(aim.y-p.y)+1.6)/14}
  }
  until(()=>p.s>2*route.length-.8,fly)
  assert.equal(trial.current.mode.approach,'cues')
  setDrivingMode(race,trim)
  until(()=>race.lap===3)
  setDrivingMode(race,direct)
  trial.tick(step,flat)
  setDrivingMode(race,setup)
  trial.tick(step,flat)
  setDrivingMode(race,direct)
  const [,first,last]=finish(fly)
  assert.ok(first.mode.road&&!first.mode.assist&&last.mode.assist)
  assert.equal(first.mode.approach,'assist')
  assert.equal(last.best,null)
  const restored=trialBook(db)
  assert.equal(restored.best(trim,flat).time,first.time)
  assert.equal(restored.best(setup,flat).time,last.time)
  assert.equal(restored.best(cues,flat),null)
  assert.equal(restored.best(direct,flat),null)
})

test('Cancelled, incomplete and superseded trials cannot submit, and GP routes cannot start',()=>{
  const {book,db,trial,race,until}=run()
  for(const options of [{course:'fjord'},{cars:2},{laps:1}]){
    assert.throws(()=>book.start(new CanyonRace({...setup,...options})))
  }
  until(()=>race.lap===3)
  assert.equal(trial.finish(),false)
  trial.cancel()
  assert.equal(book.best(setup,flat),null)
  const stale=run(db,{},book)
  stale.until(()=>stale.race.finishTime!=null)
  const fresh=run(db,{},book)
  assert.equal(stale.trial.finish(),false)
  stale.trial.cancel()
  assert.equal(db[slot],undefined)
  fresh.finish()
  assert.ok(db[slot])
})

test('A late faster save wins even on the last read, preserving its splits and unrelated classes',()=>{
  const db=memory(),fast=memory()
  run(fast).finish()
  run(fast,{wet:true}).finish()
  const quicker=trialBook(fast)
  const {trial,race,until,book}=run(db)
  until(()=>race.finishTime!=null,()=>({...flat,throttle:.75}))
  const original=db.getItem
  let reads=0
  db.getItem=k=>{
    if(++reads===2)db[slot]=fast[slot]
    return original.call(db,k)
  }
  assert.ok(trial.finish())
  assert.ok(reads>=2)
  assert.equal(db[slot],fast[slot])
  for(const wet of [true,false]){
    const c={...setup,wet}
    assert.deepEqual(book.best(c,flat),quicker.best(c,flat))
  }
  assert.ok(trial.laps.slice(1).every(l=>!l.record&&l.best.time<l.time))
  assert.deepEqual(trial.best,quicker.best(setup,flat))
})

test('Malformed, oversized, mismatched or incomplete saves remain byte-for-byte intact',()=>{
  const seed=memory()
  run(seed).finish()
  const data=JSON.parse(seed[slot]),id=Object.keys(data.records)[0]
  for(const raw of ['{',' '.repeat(16385),JSON.stringify({...data,layout:'old'}),
    JSON.stringify({...data,rules:'other'}),JSON.stringify({...data,course:'fjord'}),
    JSON.stringify({...data,records:{[id]:{time:50,splits:[17,17,17]}}}),
    JSON.stringify({...data,records:{[id]:{time:50,splits:[1,17,32]}}}),
    JSON.stringify({...data,records:{...data.records,other:{}}})]){
    const db=memory()
    db[slot]=raw
    const {book,finish}=run(db)
    assert.equal(book.best(setup,flat),null)
    finish()
    assert.equal(db[slot],raw)
    assert.ok(book.pending&&book.best(setup,flat))
  }
})

test('Blocked reads, quota errors and silently lost writes retain in-memory times and retry on a later clean finish',()=>{
  for(const failure of ['read','write','lost']){
    const db=memory(),healthy=memory()
    if(failure==='read')db.getItem=()=>{throw Error('denied')}
    if(failure==='write')db.setItem=()=>{throw Error('quota')}
    if(failure==='lost')db.setItem=()=>{}
    const {book,finish}=run(db)
    finish()
    assert.ok(book.pending)
    const best=book.best(setup,flat)
    assert.ok(best&&!db[slot])
    Object.assign(db,healthy)
    run(db,{},book).finish()
    assert.equal(book.pending,false)
    assert.deepEqual(trialBook(db).best(setup,flat),best)
  }
})

test('The table has a finite set of independent class keys and ignores historical GP records',()=>{
  const db=memory()
  db['riviera-flight-11']=db['riviera-canyon-ridge-414']='{"records":{"0113":42}}'
  const {book,finish}=run(db)
  assert.equal(book.best(setup,flat),null)
  finish()
  const data=JSON.parse(db[slot])
  const classes=[]
  for(const wet of [false,true])for(const pilot of ['manual','cues','assist','assisted']){
    for(let n=0;n<16;n++){
      const config={...setup,wet,assist:pilot==='assisted',approach:pilot}
      const input={assist:!!(n&8),abs:!!(n&4),tc:!!(n&2),manual:!!(n&1)}
      const race=new CanyonRace(config)
      const id=book.start(race,input).current.key
      const time=50+classes.length
      data.records[id]={time,splits:[18,14,time-32]}
      classes.push({config,input,time})
    }
  }
  assert.equal(Object.keys(data.records).length,128)
  db[slot]=JSON.stringify(data)
  const restored=trialBook(db)
  for(const {config,input,time} of classes)assert.equal(restored.best(config,input).time,time)
  assert.equal(db['riviera-flight-11'],'{"records":{"0113":42}}')
  assert.equal(db['riviera-canyon-ridge-414'],db['riviera-flight-11'])
})

test('Powered reverse on the final road return preserves a provisional flying best through results',()=>{
  const {trial,race,p,route,until,finish,db}=run()
  until(()=>p.s>2*route.length+route.bridge.start+100)
  assert.ok(trial.laps[1].record&&trial.best)
  until(()=>!p.speed,()=>({brake:1}))
  trial.tick(step,{})
  until(()=>race.reversed,()=>({brake:1}))
  assert.equal(trial.best.time,trial.laps[1].time)
  const [,first,last]=finish()
  assert.ok(first.record&&!first.invalid&&!last.invalid)
  assert.equal(trialBook(db).best(setup,flat).time,first.time)
})

test('An unobserved stretch of road cannot improve a flying time, even after a clean landing',()=>{
  const {race,p,route,until,finish,db}=run()
  until(()=>p.s>2*route.length+route.bridge.start+100)
  p.s+=100
  const [,first,last]=finish()
  assert.equal(last.invalid,'Incomplete lap')
  assert.equal(last.record,false)
  assert.equal(trialBook(db).best(setup,flat).time,first.time)
})

test('Readback recognizes a faster record that arrives during a write',()=>{
  const db=memory(),fast=memory()
  run(fast).finish()
  db.setItem=k=>{db[k]=fast[k]}
  const {finish,trial,book}=run(db)
  const laps=finish(()=>({...flat,throttle:.75}))
  assert.ok(laps.every(l=>!l.record))
  assert.deepEqual(trial.best,trialBook(fast).best(setup,flat))
  assert.equal(book.pending,false)
})

function submission(db,throttle=1,book=trialBook(db)){
  const attempt=run(db,{},book)
  const input={...flat,throttle}
  attempt.until(()=>attempt.race.finishTime!=null,()=>input)
  return attempt
}

// Model the grant and the later release notification separately. Keep
// late grants callable even when the signal has already been aborted.
function lockQueue(){
  const queue=[]
  return {queue,request(name,options,callback){
    return new Promise(resolve=>queue.push({
      name,...options,grant:()=>callback({name}),release:resolve
    }))
  }}
}

test('Queued browser finishes protect the faster splits in either order and render after lock release',async()=>{
  for(const fastFirst of [true,false]){
    const db=memory(),locks=lockQueue(),shown=[],access=[]
    const fast=submission(db),slow=submission(db,.83)
    const order=fastFirst?[fast,slow]:[slow,fast]
    const expected=fast.trial.best
    let held=false
    const read=db.getItem,write=db.setItem
    db.getItem=k=>{access.push(held);return read.call(db,k)}
    db.setItem=(k,v)=>{access.push(held);write.call(db,k,v)}
    const tasks=order.map(({trial},i)=>trial.submit(()=>shown.push(i),locks))
    assert.equal(locks.queue.length,2)
    assert.deepEqual(access,[])
    for(const [i,request] of locks.queue.entries()){
      assert.equal(request.name,slot)
      assert.equal(request.mode,'exclusive')
      assert.equal(request.signal.aborted,false)
      assert.equal(order[i].trial.finish(),false)
      held=true
      request.grant()
      held=false
      assert.equal(shown.length,i)
      request.release()
      assert.ok(await tasks[i])
      assert.equal(order[i].book.pending,false)
    }
    assert.deepEqual(shown,[0,1])
    assert.ok(access.length&&access.every(Boolean))
    assert.deepEqual(fast.trial.best,expected)
    assert.deepEqual(trialBook(db).best(setup,flat),expected)
    if(fastFirst)assert.ok(slow.trial.laps.slice(1).every(l=>!l.record&&l.best.time===expected.time))
  }
})

test('Cancelled or superseded queued finishes ignore late grants and duplicate submissions',async()=>{
  for(const supersede of [true,false]){
    const db=memory(),locks=lockQueue(),{trial,book}=submission(db)
    let shown=0
    const done=()=>shown++
    const pending=trial.submit(done,locks)
    assert.equal(await trial.submit(done,locks),false)
    assert.equal(locks.queue.length,1)
    if(supersede)run(db,{},book)
    else trial.cancel()
    const [request]=locks.queue
    assert.ok(request.signal.aborted)
    assert.equal(await pending,false)
    request.grant()
    request.release()
    assert.equal(shown,0)
    assert.equal(db[slot],undefined)
    assert.equal(book.best(setup,flat),null)
  }
})

test('Leaving after a successful write suppresses the delayed results callback',async()=>{
  const db=memory(),locks=lockQueue(),{trial}=submission(db)
  const pending=trial.submit(()=>assert.fail('Stale results'),locks)
  const [request]=locks.queue
  request.grant()
  assert.ok(db[slot])
  trial.cancel()
  request.release()
  assert.equal(await pending,false)
})

test('Missing, denied or timed-out locks never write, including after a late grant',async()=>{
  const busy=lockQueue()
  for(const locks of [undefined,{request(){throw Error('denied')}},
    {request:()=>Promise.reject(Error('denied'))},busy]){
    const db=memory(),{trial,book}=submission(db)
    const best=trial.best
    let calls=0
    assert.ok(await trial.submit(()=>calls++,locks))
    if(locks===busy){
      const [request]=busy.queue
      assert.ok(request.signal.aborted)
      request.grant()
      request.release()
    }
    assert.equal(calls,1)
    assert.equal(db[slot],undefined)
    assert.ok(book.pending)
    assert.deepEqual(book.best(setup,flat),best)
    assert.deepEqual(trial.best,best)
    assert.equal(trial.finish(),false)
  }
})

test('A failed locked write remains pending until the next eligible locked finish',async()=>{
  const db=memory(),write=db.setItem
  db.setItem=()=>{throw Error('quota')}
  const {trial,book}=submission(db)
  const locks={request:async(name,options,grant)=>grant({name})}
  const best=trial.best
  assert.ok(await trial.submit(()=>{},locks))
  assert.ok(book.pending&&!db[slot])
  db.setItem=write
  const retry=submission(db,.83,book)
  assert.ok(await retry.trial.submit(()=>{},locks))
  assert.equal(book.pending,false)
  assert.deepEqual(trialBook(db).best(setup,flat),best)
})

test('Setup rereads faster external results without writing or discarding unrelated pending times',async()=>{
  const db=memory(),external=memory()
  const {book,trial}=submission(db,.83)
  await trial.submit(()=>{})
  const dry=trial.best
  const wet={...setup,wet:true}
  const rain=run(db,wet,book)
  rain.until(()=>rain.race.finishTime!=null)
  await rain.trial.submit(()=>{})
  const pending=rain.trial.best
  assert.ok(book.pending&&!db[slot])
  let writes=0
  db.setItem=()=>writes++
  for(const throttle of [.75,1]){
    const rival=submission(external,throttle).trial
    assert.ok(rival.finish())
    db[slot]=external[slot]
    const expected=throttle===1?rival.best:dry
    assert.deepEqual(book.best(setup,flat),expected)
    assert.deepEqual(book.best(wet,flat),pending)
    assert.equal(book.pending,true)
    assert.equal(writes,0)
  }
})

test('Stale renderer snapshots converge after both locked writers commit in either order',async()=>{
  for(const fastFirst of [true,false]){
    const tabs=[memory(),memory()]
    const fast=submission(tabs[0]),slow=submission(tabs[1],.83)
    const expected=fast.trial.best
    let shared,grants=0,writes=0,tail=Promise.resolve()
    const locks={request(name,options,callback){
      tail=tail.then(()=>{
        // Each renderer initially sees its own write. Both discover
        // the last writer only after the second lock is released.
        if(++grants===3)for(const tab of tabs)tab[slot]=shared
        return callback({name})
      })
      return tail
    }}
    for(const tab of tabs)tab.setItem=(key,value)=>{
      writes++
      shared=tab[key]=value
      if(grants>2)for(const peer of tabs)peer[key]=value
    }
    const order=fastFirst?[fast,slow]:[slow,fast]
    const tasks=order.map(({trial})=>trial.submit(()=>{},locks,async()=>{}))
    assert.deepEqual(await Promise.all(tasks),[true,true])
    assert.equal(grants,4)
    assert.equal(writes,fastFirst?3:2)
    for(const {book,trial} of order){
      assert.deepEqual(trial.best,expected)
      assert.equal(book.pending,false)
    }
    assert.ok(slow.trial.laps.slice(1).every(l=>!l.record&&l.best.time===expected.time))
    assert.deepEqual(trialBook(tabs[0]).best(setup,flat),expected)
    assert.deepEqual(trialBook(tabs[1]).best(setup,flat),expected)
  }
})

test('A single locked recheck preserves other classes and leaves damaged or deleted slots alone',async()=>{
  const other=memory()
  run(other,{wet:true}).finish()
  for(const replacement of [null,'{',other[slot]]){
    const db=memory(),{trial,book}=submission(db)
    const best=trial.best
    let grants=0
    const locks={request:async(name,options,grant)=>{
      if(++grants===2)db[slot]=replacement
      return grant({name})
    }}
    assert.ok(await trial.submit(()=>{},locks,async()=>{}))
    assert.equal(grants,2)
    assert.deepEqual(trial.best,best)
    if(replacement===other[slot]){
      const restored=trialBook(db),wet={...setup,wet:true}
      assert.deepEqual(restored.best(setup,flat),best)
      assert.deepEqual(restored.best(wet,flat),trialBook(other).best(wet,flat))
    }else{
      assert.equal(db[slot],replacement)
      assert.ok(book.pending)
    }
  }
})

test('A superseding launch prevents a delayed recheck from restoring times or showing stale results',async()=>{
  const db=memory(),other=memory()
  run(other,{wet:true}).finish()
  const {trial,book}=submission(db)
  let delayed,notify
  const queued=new Promise(resolve=>{notify=resolve})
  const locks={request(name,options,grant){
    if(!db[slot])return grant({name})
    delayed=()=>grant({name})
    notify()
    return new Promise(()=>{})
  }}
  const pending=trial.submit(()=>assert.fail('Stale results'),locks,async()=>{})
  await queued
  db[slot]=other[slot]
  run(db,{},book)
  delayed()
  assert.equal(await pending,false)
  assert.equal(db[slot],other[slot])
})

test('A late faster repair withdraws the provisional record without starting a write loop',async()=>{
  const db=memory(),rival=memory()
  run(rival,{wet:true}).finish()
  const wetOnly=rival[slot]
  const fast=submission(rival)
  assert.ok(fast.trial.finish())
  const slow=submission(db,.83)
  let grants=0,writes=0
  db.setItem=(k,v)=>{writes++;db[k]=v}
  const locks={request:async(name,options,grant)=>{
    if(++grants===2)db[slot]=wetOnly
    return grant({name})
  }}
  const yieldToPeer=async()=>{
    if(grants===2)db[slot]=rival[slot]
  }
  assert.ok(await slow.trial.submit(()=>{},locks,yieldToPeer))
  assert.equal(writes,2)
  assert.equal(grants,2)
  assert.deepEqual(slow.trial.best,fast.trial.best)
  assert.ok(slow.trial.laps.slice(1).every(l=>!l.record&&l.best.time===fast.trial.best.time))
  assert.equal(db[slot],rival[slot])
})
