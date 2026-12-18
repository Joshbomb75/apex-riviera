import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startTour,points,laps,schedule,next,roadRound,standings,score,restoreTour,tourKey} from '../src/tour/series.js'
import {worldTour} from '../src/tour/menu.js'
import {DiveGhost} from '../src/tour/trace.js'
import {DiveRace} from '../src/dive/race.js'
import {distance,split,merge} from '../src/dive/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {CanyonRace} from '../src/flight/race.js'
import {createTrack} from '../src/track.js'
import {step} from '../src/session.js'
import {Benchmark} from '../src/benchmark.js'

const memory=()=>({getItem(k){return this[k]},setItem(k,v){this[k]=v}})
const reload=tour=>restoreTour(JSON.parse(JSON.stringify(tour)))
const muted={beep(){}}

function firstFlight(){
  const tour=startTour()
  tour.results=schedule.slice(0,3).map(({course})=>({
    course,assist:null,order:[0,1,2,3,4],times:[90,91,92,93,94]
  }))
  return tour
}
function tourMenu(tour,settings,key=tourKey,storage=memory()){
  storage.setItem(key,JSON.stringify(tour))
  let panel,special
  function open(){
    worldTour({settings,storage,icon:()=>'',panel:(_id,_title,sub,actions,body,_note,selected)=>{
      panel={sub,actions,body,selected}
    },launchSpecial:(type,config,award)=>{special={type,config,award}}}).hub()
  }
  open()
  const action=name=>panel.actions.find(item=>item[0]===name)
  return {open,action,click:(name,dir=1)=>action(name)[1](dir),
    read:()=>JSON.parse(storage.getItem(tourKey)),get panel(){return panel},get launch(){return special}}
}

const arc='riviera-world-tour-arc-415'
function arcCalendar(n){
  return {...startTour(),results:schedule.slice(0,n).map(({course,type})=>({
    course,assist:type==='road'?null:true,order:[1,0,2,3,4],times:[209,208,210,null,null],
    ...(course==='canyon'?{layout:'ridge'}:course==='orbit'?{layout:'arc'}:{})
  }))}
}

test('Narrows takes round seven from Arc before Ridge, awards once and keeps both Tour histories',()=>{
  assert.equal(tourKey,'riviera-world-tour-narrows-416')
  const db=memory(),old=arcCalendar(6)
  db['riviera-world-tour-ridge-414']=JSON.stringify(firstFlight())
  const menu=tourMenu(old,{guidance:'assisted'},arc,db)
  assert.match(menu.panel.sub,/Round 07.*Borealis/)
  menu.click('Start round')
  assert.equal(db[tourKey],undefined)
  const race=new DiveRace(menu.launch.config)
  race.tourRound=true
  for(let i=0;i<36000&&!race.finishTime;i++)race.tick(step,{throttle:1})
  const mode={assist:true,approach:'manual'}
  assert.match(menu.launch.award(race,mode),/Round 7 of 7 saved/)
  assert.match(menu.launch.award(race,mode),/not recorded/)
  const saved=restoreTour(menu.read())
  assert.deepEqual(saved.results.slice(0,6),old.results)
  assert.equal(saved.results[6].layout,'narrows')
  assert.equal(saved.results[6].times[0],race.finishTime)
  assert.equal(db[arc],JSON.stringify(old))
  db[arc]=JSON.stringify(arcCalendar(7))
  menu.open()
  menu.click('Round results')
  assert.match(menu.panel.sub,/Narrows layout/)
  assert.deepEqual(standings(menu.read()),standings(saved))
  assert.equal(db['riviera-borealis-narrows-416'],undefined)
})

test('A completed Arc calendar retains the original Borealis result after review and an explicit new Tour',()=>{
  const db=memory(),old=arcCalendar(7)
  const menu=tourMenu(old,{},arc,db)
  assert.match(menu.panel.sub,/Final results/)
  menu.click('Round results')
  assert.match(menu.panel.sub,/Original layout/)
  assert.match(menu.panel.body,/3:29.000/)
  assert.equal(db[tourKey],undefined)
  menu.click('Back')
  menu.click('New tour')
  menu.click('Replace tour')
  assert.equal(db[arc],JSON.stringify(old))
  assert.equal(menu.read().results.length,0)
  menu.open()
  assert.match(menu.panel.sub,/Round 01.*Port Azur/)
})

test('World Tour follows changing driver settings until a tour-only override is selected',()=>{
  const settings={guidance:'follow',assist:false,manual:true,approach:'manual'}
  const menu=tourMenu(firstFlight(),settings)
  assert.equal(menu.action('Guidance')[3],'Profile')
  assert.match(menu.action('Start round')[4],/Manual gears.*Direct/)
  menu.click('Start round')
  assert.deepEqual(menu.launch.config,{course:'canyon',wet:false,laps:3,solo:false,
    followProfile:true,assist:false,approach:'manual'})
  settings.assist=true
  menu.open()
  menu.click('Start round')
  assert.equal(menu.launch.config.assist,true)
  menu.click('Guidance')
  assert.equal(menu.action('Guidance')[3],'Direct')
  menu.open()
  menu.click('Start round')
  assert.equal(menu.launch.config.assist,false)
  assert.equal(menu.launch.config.followProfile,false)
  menu.click('Guidance')
  Object.assign(settings,{guidance:'direct',approach:'cues'})
  const shared={...settings}
  menu.open()
  menu.click('Start round')
  assert.equal(menu.launch.config.assist,true)
  menu.click('Guidance')
  menu.click('Start round')
  assert.equal(menu.launch.config.approach,'cues')
  assert.equal(menu.launch.config.followProfile,true)
  assert.deepEqual(settings,shared)
  assert.equal(menu.read().results.length,3)
})

test('Legacy tours retain explicit Direct and ask once about conflicting Assisted',()=>{
  const tour=firstFlight()
  delete tour.followProfile
  const settings={guidance:'follow',assist:false}
  const menu=tourMenu(tour,settings)
  menu.click('Start round')
  assert.equal(menu.launch,undefined)
  assert.equal(menu.panel.selected,1)
  assert.equal(menu.action('Guidance')[3],'Choose')
  assert.deepEqual(menu.read(),tour)
  menu.click('Guidance')
  menu.open()
  menu.click('Start round')
  assert.equal(menu.launch.config.assist,false)
  assert.equal(menu.launch.config.followProfile,true)
  const keep=tourMenu(tour,settings)
  keep.click('Guidance',-1)
  keep.open()
  keep.click('Start round')
  assert.equal(keep.launch.config.assist,true)
  assert.equal(keep.launch.config.followProfile,false)
  const direct=tourMenu({...tour,assist:false},{guidance:'assisted',assist:true})
  direct.click('Start round')
  assert.equal(direct.launch.config.assist,false)
  assert.equal(reload({...tour,results:tour.results.slice(0,2)}).followProfile,true)
  assert.equal(reload({...tour,followProfile:'no'}),null)
})

test('Tour results classify the strongest guidance used in a real round',()=>{
  for(const mode of [{assist:true,approach:'manual'},{assist:false,approach:'assist'}]){
    const menu=tourMenu(firstFlight(),{guidance:'direct',approach:'assist'})
    menu.click('Start round')
    assert.equal(menu.launch.config.approach,'assist')
    const cars=Array.from({length:5},(_,id)=>({id,finishTime:90+id}))
    const race={course:'canyon',wet:false,totalLaps:3,lap:3,laps:[30,30,30],position:1,
      finishTime:90,player:cars[0],order:cars,cars,assist:false,approach:'manual'}
    assert.match(menu.launch.award(race,mode),/not recorded/)
    race.tourRound=true
    for(const invalid of [undefined,{assist:false,approach:'invalid'},{assist:true,approach:'assist'}]){
      assert.match(menu.launch.award(race,invalid),/not recorded/)
    }
    assert.match(menu.launch.award(race,mode),/Round 4 of 7 saved/)
    assert.match(menu.launch.award(race,mode),/not recorded/)
    const result=reload(menu.read()).results.at(-1)
    assert.equal(result.assist,mode.assist)
    assert.equal(result.approach??'manual',mode.approach)
    menu.open()
    menu.click('Round results')
    assert.match(menu.panel.body,mode.assist?/Assisted/:/Direct · Assist/)
  }
})

test('World Tour ranks all five drivers by points, then countback, then most recent result',()=>{
  const t=startTour()
  t.results=[{order:[3,4,0,1,2]},{order:[4,3,1,2,0]}]
  assert.deepEqual(standings(t).map(d=>d.id),[4,3,1,0,2])
  t.results=[{order:[2,1,0,4,3]},{order:[2,3,0,1,4]}]
  const tie=standings(t).filter(d=>d.id<2)
  assert.equal(tie[0].points,tie[1].points)
  assert.equal(tie[0].id,1,'P2 and P4 outrank two P3 finishes')
  t.results=[{order:[0,1,2,3,4]},{order:[2,1,3,4,0]},{order:[3,1,4,0,2]}]
  assert.equal(standings(t)[0].id,1)
  assert.equal(standings(t)[1].id,3)
  assert.equal(standings(t)[2].id,2)
})

test('World Tour rejects corrupt classifications, hidden round shifts and wrong guidance',()=>{
  const t=startTour()
  t.results=[{course:'azur',assist:null,order:[2,1,0,3,4],times:[105,104,103,null,null]}]
  assert.deepEqual(reload(t),t)
  for(const overrides of [{order:[1,2,2,3,4]},{order:[0,1,2,3]},{order:[2,1,0,3,5]},
    {course:'fjord'},{assist:true},{times:[null,104,103,null,null]},
    {times:[102,104,103,null,null]},{times:[105,null,103,null,null]}]){
    assert.equal(reload({...t,results:[{...t.results[0],...overrides}]}),null)
  }
  assert.equal(reload({...t,version:2}),null)
  assert.equal(reload({...t,results:Array(8).fill(t.results[0])}),null)
})

test('An interrupted seven-round tour reproduces the continuous standings with five-car grids',()=>{
  const t=startTour()
  let resumed=reload(t)
  for(const [i,event] of schedule.entries()){
    const road=event.type==='road'
    const Race={air:CanyonRace,orbit:OrbitRace,dive:DiveRace}[event.type]
    const s=road?roadRound(t,createTrack(null,event.course)):new Race({...event,laps,assist:true})
    assert.equal(next(resumed),event)
    assert.equal(score(t,i,s),false)
    assert.equal((road?s.race:s).cars.length,5)
    const pilot=new Benchmark()
    for(let tick=0;s.finishTime===null&&tick<72000;tick++){
      if(road)s.tick(pilot.control(s),muted)
      else s.tick(step,{throttle:1})
    }
    assert.ok(s.finishTime>0,event.name+' must finish')
    if(!road){
      const wrong=reload(resumed)
      wrong.assist=false
      assert.equal(score(wrong,i,s),false)
    }
    assert.equal(score(t,i,s),true,event.name)
    assert.equal(score(t,i,s),false,'no double points on replay')
    assert.equal(score(resumed,i,s),true)
    resumed=reload(resumed)
    assert.deepEqual(resumed,t)
    assert.deepEqual(standings(resumed),standings(t))
    assert.equal(standings(t).reduce((sum,d)=>sum+d.points,0),(i+1)*points.reduce((a,b)=>a+b))
  }
  assert.equal(next(t),undefined)
  assert.deepEqual(t.results.map(r=>r.course),['azur','summit','dune','canyon','fjord','orbit','dive'])
})

test('Split and merge compare elapsed time from launch across both lines and preserve independent ghosts',()=>{
  const storage=memory(),race=new DiveRace({wet:true,laps:3})
  const ghost=new DiveGhost(race,true,storage)
  let visible=0,crossings=0
  for(let i=0;i<42000&&race.finishTime==null;i++){
    const p=race.player, before=distance(p.s)
    race.tick(step,{throttle:1,pitch:race.lap===2&&before>530&&before<split?-1:0})
    ghost.tick(race)
    ghost.pose(race,true)
    if(race.ghostCar){
      visible++
      assert.ok(Number.isFinite(race.ghostCar.y))
      assert.equal(race.cars.length,5)
    }
    if(before<merge&&distance(p.s)>=merge){
      crossings++
      assert.ok(Math.abs(race.time-ghost.banner.run.start-ghost.banner.run.merge)<step+.0001)
    }
  }
  assert.equal(crossings,3)
  assert.ok(visible>100)
  assert.deepEqual(ghost.runs.map(r=>r.run.route),[1,2,1])
  assert.equal(ghost.runs[1].reference.route,1)
  const previous=ghost.runs.at(-1).reference
  assert.equal(previous.merge,Math.min(...ghost.runs.slice(0,2).map(r=>r.run.merge)))
  assert.match(ghost.report((a,b)=>a+b),/split.*Merge.*Sector vs/)
  ghost.save()
  const loaded=new DiveGhost(race,true,storage)
  assert.deepEqual(loaded.best,ghost.best)
  for(const [cfg,world] of [[{assist:false},true],[{wet:false},true],[{laps:1},true],[{solo:true},true],[{},false]]){
    const fresh=new DiveGhost(new DiveRace({wet:true,laps:3,...cfg}),world,storage)
    assert.equal(fresh.best,undefined)
  }
  storage[ghost.key]=JSON.stringify({...ghost.best,frames:[[0,0]]})
  assert.equal(new DiveGhost(race,true,storage).best,undefined)
})

test('Recovering between the split and merge voids the current reference attempt',()=>{
  const storage=memory(),race=new DiveRace({solo:true})
  const ghost=new DiveGhost(race,false,storage)
  let recovered=false
  for(let i=0;i<18000&&race.finishTime==null;i++){
    race.tick(step,{throttle:1})
    ghost.tick(race)
    if(!recovered&&race.player.s>split+30){recovered=true;race.recover()}
  }
  assert.ok(recovered&&race.finishTime>0)
  assert.equal(ghost.runs.length,0)
  assert.equal(ghost.best,undefined)
})

test('a road penalty is counted once in a saved tour and explained in review',()=>{
  const tour=startTour(),s=roadRound(tour,createTrack(null,'azur'))
  const [p,q]=s.race.cars
  s.laps=[55,55,55]
  s.lap=3
  p.penalty=3
  s.classify(p,170)
  s.classify(q,171)
  s.finishTime=s.results.get(p)
  assert.equal(score(tour,0,s),true)
  assert.equal(score(tour,0,s),false)
  const saved=reload(tour),result=saved.results[0]
  assert.equal(result.times[0],173)
  assert.equal(result.penalty,3)
  assert.equal(result.order.indexOf(0),1)
  const menu=tourMenu(saved,{})
  menu.click('Round results')
  assert.match(menu.panel.body,/Raw 2:50.000 · \+3 s/)
  assert.match(menu.panel.body,/Adjusted.*2:53.000/)
  for(const junk of [undefined,173,'<b>',Infinity,-1]){
    result.penalty=junk
    const old=reload(saved).results[0]
    assert.equal(old.times[0],173)
    assert.equal(old.penalty,undefined)
  }
})
