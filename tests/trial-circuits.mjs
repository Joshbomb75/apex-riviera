import test from 'node:test'
import assert from 'node:assert/strict'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace,diveCue} from '../src/dive/race.js'
import * as arc from '../src/orbit/course.js'
import * as narrows from '../src/dive/course.js'
import {burnCue} from '../src/orbit/hud.js'
import {step} from '../src/session.js'
import {trialBook} from '../src/flight/trial.js'
import {setDrivingMode} from '../src/flight/ground.js'
import {standingRace,guideStation} from '../src/flight/grid.js'
import {FlightReplay} from '../src/flight/replay.js'

const races={canyon:CanyonRace,fjord:CanyonRace,orbit:OrbitRace,dive:DiveRace}
const layouts={canyon:'ridge',fjord:'fjord',orbit:'arc',dive:'narrows'}
const flat={assist:true,abs:true,tc:true,throttle:1}
const ms=t=>Math.round(1000*t)
const memory=()=>({
  writes:0,getItem(k){return this[k]??null},
  setItem(k,v){this.writes++;this[k]=v}
})

function run(course,db=memory(),options={},book=trialBook(db,course)){
  const config={course,laps:3,cars:1,solo:true,assist:true,wet:false,...options}
  const race=new races[course](config),p=race.player,trial=book.start(race,flat)
  const route=race.route??(course==='orbit'?arc:narrows)
  const slot='riviera-trial-'+course+'-'+layouts[course]+'-1'
  function until(done,drive=()=>flat){
    for(let i=0;i<320/step&&!done()&&!race.finishTime;i++)trial.tick(step,drive())
    assert.ok(done(),course+' at '+p.s+' '+race.message)
  }
  function finish(drive){
    until(()=>race.finishTime!=null,drive)
    assert.ok(trial.finish())
    return trial.laps
  }
  return {race,p,trial,route,book,slot,config,db,until,finish}
}

for(const [course,Race] of Object.entries(races)){
  test(course+' stages every car behind the stripe and times the far crossing only',()=>{
    for(const cars of [5,1,2,3,4]){
      const r=standingRace(Race,{course,cars,laps:1,wet:course!=='orbit'&&cars%2===0})
      const route=r.route??(course==='orbit'?arc:narrows)
      const spacing={canyon:16,fjord:19,orbit:15,dive:13}[course]
      const p=r.player
      assert.equal(r.position,cars)
      for(const c of r.cars){
        assert.equal(c.s,-6-(cars-1-c.id)*spacing)
        assert.equal(c.s,r.road.cars[c.id].s)
        assert.ok(c.s+3<0&&route.distance(c.s)>=route.length-(6+4*spacing)-1e-8)
      }
      assert.equal(guideStation(r,route.distance),p.s)
      const clip=new FlightReplay()
      clip.record(r)
      const initial=p.s
      let crossing=0,launches=0
      for(let i=0;i<120/step&&r.finishTime===null;i++){
        const {s,air}=p
        r.tick(step,flat)
        if(i<120)assert.equal(p.s,initial)
        if(s<0&&p.s>=0){
          crossing++
          assert.equal(r.lap,1)
          assert.equal(p.gates,0)
          assert.equal(r.laps.length,0)
          assert.equal(r.finishTime,null)
          assert.equal(guideStation(r,route.distance),p.s)
        }
        if(!air&&p.air)launches++
        if(r.finishTime!==null){
          assert.ok(s<route.length&&p.s>=route.length)
          assert.ok(Math.abs(r.finishTime-(r.time-step*(p.s-route.length)/(p.s-s)))<1e-7)
        }
      }
      assert.equal(crossing,1)
      assert.equal(launches,1)
      assert.equal(r.laps.length,1)
      assert.ok(r.cars.every(c=>!c.resets))
      assert.equal(clip.at(0).player.s,initial)
      assert.equal(guideStation(clip.at(0),route.distance),initial)
    }
  })

  test(course+' solo staging keeps the out lap separate from the two flying laps',()=>{
    const db=memory(),race=standingRace(Race,{course,laps:3,cars:1})
    const book=trialBook(db,course)
    const trial=book.start(race,flat)
    for(let i=0;i<300/step&&race.finishTime===null;i++)trial.tick(step,flat)
    assert.equal(race.laps.length,3)
    assert.ok(trial.finish())
    assert.ok(trial.laps.every(l=>!l.invalid))
    assert.equal(trial.laps[0].record,false)
    assert.ok(trial.laps.slice(1).some(l=>l.record))
    assert.equal(race.player.resets,0)
  })

  test(course+' keeps flying laps eligible after reversing and crossing the grid again',()=>{
    const {p,trial,route,race,until,finish}=run(course)
    // The underwater course starts deploying on the approach to launch.
    // Back up before launch there, and across the out-lap beam elsewhere.
    const line=course==='dive'?0:route.length
    if(line){
      until(()=>p.lap===2)
      until(()=>!p.speed,()=>({brake:1}))
    }
    until(()=>p.gear===-1,()=>({manual:true,shift:-1}))
    until(()=>p.s<line-1,()=>({manual:true,throttle:1}))
    assert.ok(race.reversed&&!trial.current.invalid)
    until(()=>!p.speed,()=>({manual:true,brake:1}))
    until(()=>p.gear===1,()=>({manual:true,shift:1}))
    until(()=>p.s>line+1)
    assert.equal(race.laps.length,course==='dive'?0:1)
    assert.deepEqual(trial.current.splits,[])
    const [,first,last]=finish()
    assert.ok(first.record&&!first.invalid&&!last.invalid)
  })
}

// Use the unwrapped station and uninstrumented solver as the oracle.
// Compute every crossing separately, including the official finish plane.
for(const course of Object.keys(races))for(const wet of course==='orbit'?[false]:[false,true]){
  test(course+' wet='+wet+' preserves the control race and every interpolated interval',()=>{
    const {race,p,trial,route,config,db,slot}=run(course,memory(),{wet})
    const control=new races[course](config),q=control.player
    const {length,north,south,bridge}=route
    const marks=course==='orbit'?[arc.gates[1].s,arc.ring]:
      course==='dive'?[narrows.merge,narrows.hairpin]:[north,bridge?.start??south]
    marks.push(length)
    assert.deepEqual(trial.sections.map(s=>s.end),marks)
    let launches=0,gates=0,captures=0,contacts=0
    const expected=[[],[],[]]
    for(let i=0;i<270/step&&!control.finishTime;i++){
      const {s,lap,air,capture,gates:n}=q,start=control.lastSplit
      const deep=course==='dive'&&(wet?lap!==2:lap===2)
      const input=deep&&air&&!n?{...flat,pitch:-1}:flat
      control.tick(step,input)
      trial.tick(step,input)
      assert.equal(race.time,control.time)
      assert.equal(race.lastSplit,control.lastSplit)
      assert.equal(p.s,q.s)
      if(!air&&q.air)launches++
      if(n<q.gates)gates++
      if(!capture&&q.capture)captures++
      if(air&&!q.air)contacts++
      for(const mark of marks){
        const line=(lap-1)*length+mark
        if(s<line&&q.s>=line)expected[lap-1].push(control.time-step+step*(line-s)/(q.s-s)-start)
      }
    }
    assert.deepEqual(p,q)
    assert.deepEqual([launches,gates,captures,contacts,p.resets],
      [3,3*route.gates.length,race.route?0:3,3,0])
    assert.equal(race.finishTime,control.finishTime)
    assert.deepEqual(race.laps,control.laps)
    assert.deepEqual(trial.laps.map(l=>l.time),control.laps)
    assert.equal(db.writes,0)
    assert.ok(trial.finish())
    assert.equal(db.writes,1)
    const data=JSON.parse(db[slot]),restored=trialBook(db,course)
    assert.equal(data.layout,layouts[course])
    for(const [i,lap] of trial.laps.entries()){
      const crossings=expected[i]
      assert.equal(lap.invalid,'')
      assert.equal(crossings.length,3)
      assert.deepEqual(lap.splits,crossings.map((t,j)=>(ms(t)-ms(crossings[j-1]??0))/1000))
      for(const [j,t] of crossings.entries())assert.ok(Math.abs(lap.crossings[j]-t)<1e-10)
      assert.equal(lap.channel,course==='dive'?(wet?[2,1,2]:[1,2,1])[i]:0)
      if(!i)assert.equal(lap.record,false)
      else if(course==='dive'){
        assert.ok(lap.record&&!lap.best)
        assert.deepEqual(restored.best(config,flat,lap.channel),{time:lap.time,splits:lap.splits})
      }
    }
    assert.equal(restored.best({...config,wet:!wet},flat,trial.current.channel),null)
    if(course==='dive'){
      assert.equal(restored.best(config,flat),null)
      const next=run(course,db,{wet}),channel=trial.laps[2].channel
      next.until(()=>next.p.air)
      assert.equal(next.trial.best,null)
      next.until(()=>next.p.gates===1,()=>({...flat,pitch:channel===2?-1:1}))
      assert.deepEqual(next.trial.best,restored.best(config,flat,channel))
      next.until(()=>next.race.lap===2)
      assert.equal(next.trial.best,null)
      next.trial.cancel()
      assert.equal(db.writes,1)
    }
  })
}

for(const course of ['fjord','orbit','dive']){
  test(course+' retains the strongest live approach, independently of unused road aids',()=>{
    const {race,p,route,trial,until,finish,db,config}=run(course,memory(),{assist:false,approach:'manual'})
    const bare={...flat,abs:false,tc:false}
    function direct(){
      if(!p.air||p.capture)return bare
      if(course==='fjord'){
        const aim=route.reference(p.s+.5*p.speed)
        return {...flat,steer:2*(aim.x-p.x)/19,pitch:(2*(aim.y-p.y)+1.6)/14}
      }
      const {steer,pitch,brake,coast}=course==='orbit'?burnCue(p):diveCue(p)
      return {...flat,steer,pitch,throttle:+(!brake&&!coast),brake:+!!brake}
    }
    until(()=>p.lap===2,direct)
    const cues={...config,approach:'cues'},trim={...config,approach:'assist'}
    setDrivingMode(race,cues)
    trial.tick(step,bare)
    setDrivingMode(race,config)
    until(()=>p.lap===3,direct)
    setDrivingMode(race,trim)
    until(()=>p.gates===3,direct)
    const [out,first,last]=finish(()=>bare)
    assert.equal(p.resets,0)
    assert.deepEqual([out,first,last].map(l=>l.mode.approach),['manual','cues','assist'])
    assert.ok(first.record&&last.record&&!last.best)
    const restored=trialBook(db,course),channel=last.channel
    assert.equal(restored.best(config,bare,channel),null)
    assert.equal(restored.best(cues,bare,channel).time,first.time)
    assert.equal(restored.best(trim,bare,channel).time,last.time)
    for(const change of [{abs:true},{tc:true},{manual:true},{assist:false}])
      assert.equal(restored.best(trim,{...bare,...change},channel),null)
  })
  test(course+' recovery and a subsequent clean lap, then a discontinuity and abort',()=>{
    const {race,p,route,until,finish,trial,db,slot,config}=run(course)
    until(()=>p.lap===2&&p.gates===1)
    assert.ok(race.recover())
    assert.ok(trial.current.invalid)
    if(course==='dive')assert.equal(trial.current.channel,0)
    if(course!=='orbit'){
      until(()=>p.s>route.length+route.gates[1].s-1)
      p.x=45
      until(()=>p.resets===2)
      assert.match(race.message,/Missed gate|Ice boundary/)
    }
    const [,bad,clean]=finish()
    assert.ok(bad.invalid&&!bad.record&&!clean.invalid&&clean.record&&!clean.best)
    assert.equal(trialBook(db,course).best(config,flat,clean.channel).time,clean.time)
    const next=run(course,db),raw=db[slot]
    next.until(()=>next.p.s>route.length+route.landing+350)
    next.p.s+=8
    next.until(()=>next.p.lap===3)
    assert.equal(next.trial.laps[1].invalid,'Incomplete lap')
    next.until(()=>next.race.finishTime!=null)
    next.trial.cancel()
    assert.equal(next.trial.finish(),false)
    assert.equal(db[slot],raw)
    assert.equal(db.writes,1)
  })
  test(course+' malformed data and unavailable locks never allow an unprotected write',async()=>{
    const {trial,book,db,slot,until,race,config}=run(course)
    db[slot]='{"course":'
    until(()=>race.finishTime!=null)
    const requested=[]
    const locks={request:async(name,options,grant)=>{
      requested.push([name,options.mode])
      return grant({name})
    }}
    assert.ok(await trial.submit(()=>{},locks))
    assert.deepEqual(requested,[[slot,'exclusive']])
    assert.equal(db[slot],'{"course":')
    assert.ok(book.pending&&book.best(config,flat,trial.current.channel))
    delete db[slot]
    const retry=run(course,db,{},book)
    retry.until(()=>retry.race.finishTime!=null)
    assert.ok(await retry.trial.submit(()=>{}))
    assert.ok(book.pending)
    assert.equal(db.writes,0)
  })
}

test('Powered waterjet reverse on the last lap preserves the earlier channel time',()=>{
  const {p,trial,race,db,until,finish,config}=run('dive')
  until(()=>p.lap===3&&p.gates===1)
  assert.ok(trial.laps[1].record&&trial.best)
  until(()=>p.reverseHeld,()=>({brake:1}))
  trial.tick(step,{})
  until(()=>race.reversed,()=>({brake:1}))
  assert.equal(trial.best.time,trial.laps[1].time)
  const [,first,last]=finish()
  assert.ok(first.record&&!first.invalid&&!last.invalid)
  assert.equal(trialBook(db,'dive').best(config,flat,first.channel).time,first.time)
})

test('Missed dock and lost magnetic lock independently rule out each flyer',()=>{
  const {p,until,finish,db}=run('orbit')
  until(()=>p.s>arc.length+arc.dock-1)
  p.y=14
  until(()=>p.resets===1)
  until(()=>p.lap===3&&p.capture)
  p.vz=1
  until(()=>p.resets===2)
  const [,miss,lock]=finish()
  assert.equal(miss.invalid,'Too high')
  assert.equal(lock.invalid,'Lost magnetic lock')
  assert.ok(!miss.record&&!lock.record)
  assert.equal(db.writes,0)
})

test('A gate count restored without a crossing cannot supply an eligible lap',()=>{
  const {p,route,until,finish,db}=run('fjord')
  until(()=>p.lap===2&&p.gates===1)
  p.gates=2
  until(()=>p.s>2*route.length+route.landing+350)
  p.s+=8
  const [,skip,gap]=finish()
  assert.equal(p.resets,0)
  assert.equal(skip.invalid,'Incomplete lap')
  assert.equal(gap.invalid,'Incomplete lap')
  assert.equal(db.writes,0)
})

test('Retry before the fork clears the previous reference and can change channels',()=>{
  const {p,trial,race,until,finish,db}=run('dive')
  until(()=>p.lap===3&&p.gates===1)
  assert.equal(trial.current.channel,1)
  assert.equal(trial.best.time,trial.laps[1].time)
  assert.ok(race.recover())
  assert.equal(trial.current.channel,0)
  assert.equal(trial.best,null)
  until(()=>p.gates===1,()=>({...flat,pitch:-1}))
  assert.equal(trial.current.channel,2)
  const [,first,last]=finish()
  assert.ok(first.record&&last.invalid&&!last.record&&!last.best)
  assert.equal(db.writes,1)
})
