import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createTrack} from '../src/track.js'
import {FirstDrive, driveCue} from '../src/firstDrive.js'
import {drivers} from '../src/session.js'
import {Benchmark} from '../src/benchmark.js'
import {campaign, campaignConditions, campaignSlot, campaignFinish, campaignResult, campaignHeading, campaignMargin, gearPractice, summitReveal} from '../src/campaign.js'
import {fitTestRatios, resetTransmission, transmission} from '../src/transmission.js'
import {campaignWriting} from '../src/campaignWriting.js'

const azur=createTrack(null,'azur'),summit=createTrack(null,'summit')
const throttle={assist:true,digital:true,throttle:1,brake:0,steer:0}
const saved=completed=>JSON.stringify({version:1,completed})
function profile(raw=null){
  return {
    raw,writes:0,
    getItem(key){assert.equal(key,campaignSlot);return this.raw},
    setItem(key,value){assert.equal(key,campaignSlot);this.raw=value;this.writes++}
  }
}
test('Col du Vent opens on the ridge and settles before the first light without changing the grid',()=>{
  const story=campaign(profile(saved(1)))
  const s=story.start(summit),shot=summitReveal(s),settings={view:3,motion:1}
  const stock=campaign(profile(saved(1))).start(summit)
  const beats=[],control=[]
  let previous=1
  for(let i=0;i<480;i++){
    const weight=shot(s,settings,false)
    assert.ok(weight>=0&&weight<=previous)
    assert.equal(shot(s,settings,false),weight)
    if(i===0)assert.ok(weight>.999)
    if(i===54)assert.ok(Math.abs(weight-.5)<1e-9)
    if(i>=108)assert.equal(weight,0)
    previous=weight
    s.tick(throttle,{beep:go=>beats.push([i,go])})
    stock.tick(throttle,{beep:go=>control.push([i,go])})
    assert.equal(s.signal,stock.signal)
    assert.equal(s.player.rpm,stock.player.rpm)
    assert.equal(s.player.s,stock.player.s)
    assert.equal(s.race.time,stock.race.time)
  }
  assert.equal(beats.length,4)
  assert.deepEqual(beats,control)
  assert.equal(story.completed,1)
})

test('A view change, reduced motion, interruption or replacement cancels the mountain shot',()=>{
  const story=campaign(profile(saved(1)))
  assert.equal(summitReveal(story.start(azur)),null)
  assert.equal(summitReveal(story.start(summit,true)),null)
  const settings={view:3,motion:1}
  for(const opt of [{view:0},{view:1},{view:2},{motion:.5},{motion:0},{interrupt:true},{other:true}]){
    const s=story.start(summit),shot=summitReveal(s)
    assert.ok(shot(s,settings,false)>.999)
    assert.equal(shot(opt.other?story.start(summit):s,{...settings,...opt},opt.interrupt),0)
    assert.equal(shot(s,settings,false),0)
  }
})

function complete(s,hesitate=false){
  const controls=new Benchmark(null),beats=[]
  const audio={beep:go=>beats.push(go)}
  for(let i=0;i<120*180&&s.finishTime===null;i++){
    const input=controls.control(s)
    const late=hesitate&&s.race.time>0&&s.race.time<3
    s.tick(late?{...input,throttle:0,brake:.6}:input,audio)
  }
  assert.ok(s.finishTime>0)
  assert.equal(s.completedLaps,1)
  assert.equal(s.lap,1)
  assert.equal(s.laps.length,1)
  assert.equal(s.finish,s.track.length+85)
  assert.ok(campaignFinish(s))
  assert.equal(s.finishTime,s.results.get(s.player))
  assert.equal(s.race.cars.length,2)
  assert.equal(drivers[s.race.cars[1].id],'F. Marchi')
  return beats
}
function finishReview(s){
  for(let i=0;i<160&&s.pendingResults;i++)s.advanceResults()
  assert.equal(s.pendingResults,null)
}
// Like the championship fixtures, skip the middle, leaving a real 120 Hz
// crossing tick and review. A rival 22 m back can win on a time penalty.
function crossing(s,penalty=0){
  s.countdown=0
  s.start=1
  s.race.time=80
  Object.assign(s.player,{s:s.finish-.1,x:0,speed:40,penalty})
  Object.assign(s.race.cars[1],{s:s.finish-22,x:-2.5,speed:40})
  s.tick(throttle)
  assert.ok(s.finishTime>0)
  return s
}

test('Private readings change the dialogue only after the official order is known',()=>{
  const stored=new Map([[campaignSlot,saved(2)],['riviera-08','legacy']])
  const db={getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)}
  const neutral=campaignWriting(),openings=new Set(),times=new Set()
  for(const tag of ['a','b','c','d']){
    const script=campaignWriting('#reading-'+tag)
    const play=campaign(db,script.index)
    openings.add(script.opening)
    assert.equal(play.completed,0)
    const s=play.start(azur)
    complete(s)
    assert.equal(campaignResult(s),'pending')
    assert.equal(campaignMargin(s),'')
    assert.equal(play.settle(s),true)
    assert.equal(campaign(db,script.index).completed,1)
    assert.equal(campaign(db).completed,2)
    times.add(s.finishTime)
    for(const mountain of [false,true]){
      for(const result of ['pending','unknown']){
        const reply=script.reply(result,mountain,true)
        assert.equal(reply.speaker,'Race control')
        assert.deepEqual(reply,neutral.reply(result,mountain,true))
        assert.doesNotMatch(reply.message,/place|wins|beat|P[12]/)
      }
      assert.match(script.reply('win',mountain,false).message,/No classification/)
      assert.notEqual(script.reply('win',mountain,true).message,script.reply('loss',mountain,true).message)
    }
    finishReview(s)
    assert.equal(campaignResult(s),'win')
    const gap=run=>Math.abs(Math.round(run.results.get(run.race.cars[1])*1000)-Math.round(run.finishTime*1000))
    assert.equal(campaignMargin(s),'By '+(gap(s)/1000).toFixed(3)+' s')
    const adjusted=crossing(play.start(azur),3)
    assert.equal(campaignResult(adjusted),'loss')
    assert.equal(campaignMargin(adjusted),'By '+(gap(adjusted)/1000).toFixed(3)+' s')
    assert.equal(play.settle(adjusted),false)
  }
  assert.equal(openings.size,4)
  assert.equal(times.size,1)
  assert.equal(stored.size,6)
  assert.equal(stored.get('riviera-08'),'legacy')
  for(const unknown of ['#reading-e','#reading-a/xx','#constructor','#reading-d&reading-b','']){
    assert.equal(campaignWriting(unknown).index,-1)
    assert.equal(campaignWriting(unknown).opening,campaignWriting('#reading-b').opening)
  }
})

test('Campaign copy waits for official times and keeps both finish screens about the player',()=>{
  const writing=campaignWriting(),story=campaign(profile(saved(2)))
  assert.doesNotMatch(writing.opening,/Marchi/i)
  for(const track of [azur,summit]){
    const s=story.start(track)
    s.campaign=true
    if(track===azur)assert.doesNotMatch(driveCue(s,{key:k=>k},false,false)[0],/Marchi/i)
    assert.equal(campaignHeading(s),'No result')
    crossing(s)
    assert.equal(campaignHeading(s),'At the flag')
    finishReview(s)
    const rival=s.race.cars[1]
    assert.equal(campaignHeading(s),'You won!')
    for(const [gap,expected] of [[0,'Level on time'],[.4,'So close!'],[4,'Good effort!']]){
      s.classify(rival,s.finishTime-gap,0)
      assert.equal(campaignHeading(s),expected)
    }
    for(const result of ['pending','unknown','win','loss']){
      const {speaker,message}=writing.reply(result,track===summit,true)
      assert.doesNotMatch(speaker+' '+message,/Marchi/i)
    }
  }
})

test('Gearbox comparison waits for a fresh throttle and stays off the timing sheets',()=>{
  const story=campaign(profile())
  assert.throws(()=>fitTestRatios(story.start(azur)),RangeError)
  for(const short of [true,false,true]){
    const s=gearPractice(azur,short)
    assert.equal(s.race.cars.length,1)
    assert.equal(s.recover(),false)
    for(let i=0;i<200;i++)s.tick({...throttle,trigger:.9,pedal:0})
    assert.equal(s.waiting,true)
    assert.equal(s.race.time,0)
    assert.equal(s.release,'RT')
    s.tick({...throttle,throttle:0,trigger:0,pedal:0})
    assert.equal(s.waiting,true)
    for(let i=0;i<360&&s.player.gear===1;i++)s.tick(throttle)
    assert.equal(s.waiting,false)
    assert.equal(s.player.gear,2)
    assert.ok(Math.abs(s.player.speed-(short?22:31))<.2)
    assert.ok(Math.abs(s.race.time-(short?1.867:2.533))<.01)
    assert.throws(()=>fitTestRatios(s),RangeError)
    assert.equal(s.finishTime,null)
    assert.equal(story.settle(s),false)
    assert.equal(story.completed,0)
  }
})

test('Every gear in both solo comparisons respects the limiter, blip and shift thresholds',()=>{
  const control=campaign(profile()).start(azur,true)
  for(const [car,limits] of [
    [gearPractice(azur,true).player,[22,32,45,57,68,78,88,97]],
    [gearPractice(azur,false).player,[31,44,55,65,74,82,89,97]],
    [control.player,[31,44,55,65,74,82,89,97]]
  ]){
    for(const [index,limit] of limits.entries()){
      const gear=index+1
      function run(speed,manual,shift=0,driven=speed,from=gear){
        Object.assign(car,{speed,omegaRL:driven/.36,omegaRR:driven/.36,beta:0,throttle:1,power:1})
        resetTransmission(car,true,from)
        car.gear=from
        transmission(car,1/120,manual,shift)
      }
      run(limit-.01,true)
      assert.equal(car.limiter,false)
      run(limit,true)
      assert.equal(car.limiter,true)
      assert.equal(car.power,0)
      run(limit+.01,false)
      assert.equal(car.gear,Math.min(8,gear+1))
      if(gear===8)continue
      run(limit,true,1)
      assert.equal(car.gear,gear+1)
      assert.equal(car.power,1)
      assert.ok(car.cut>0&&car.exhaust)
      for(const [road,rear,ok] of [[limit*.99,limit*.99,true],[limit,0,false],[0,limit,false]]){
        run(road,true,-1,rear,gear+1)
        assert.equal(car.gear,ok?gear:gear+1)
        assert.equal(!!car.shiftDenied,!ok)
      }
      for(const d of [-.01,.01]){
        run(limit-3.6+d,false,0,limit,gear+1)
        assert.equal(car.gear,d<0?gear:gear+1)
      }
    }
  }
})

test('campaign races pair rain at Port Azur with golden hour at Col du Vent and leave solo runs dry',()=>{
  const story=campaign(profile(saved(2)))
  assert.deepEqual(campaignConditions('azur'),{wet:true,golden:false})
  assert.deepEqual(campaignConditions('summit'),{wet:false,golden:true})
  assert.deepEqual(campaignConditions(null),{wet:false,golden:false})
  for(const track of [azur,summit,azur]){
    const {race}=story.start(track)
    const rain=track===azur
    assert.equal(race.wet,rain)
    assert.equal(race.surface.rain>0,rain)
    for(const car of race.cars){
      assert.equal(car.compound==='Wet',rain)
      if(rain)assert.deepEqual(car.temps,[60,60,60,60])
    }
    assert.equal(story.start(track,true).race.wet,false)
  }
  assert.equal(new FirstDrive(azur).race.wet,false)
  assert.equal(gearPractice(azur,false).race.wet,false)
})

test('First Drive retains the held accelerator gate and the motion of a wet launch',()=>{
  const db=profile(),story=campaign(db)
  const s=story.start(azur),control=new FirstDrive(azur,true)
  assert.ok(s instanceof FirstDrive)
  assert.equal(s.stage,'firstDrive')
  for(const entry of [s,control]){
    for(let i=0;i<12;i++)entry.tick({...throttle,trigger:1})
    assert.equal(entry.race.time,0)
    entry.tick({...throttle,throttle:0,trigger:0})
    for(let i=0;i<60;i++)entry.tick({...throttle,trigger:1})
  }
  assert.ok(s.race.time>0)
  assert.deepEqual(s.race.cars.map(c=>[c.s,c.x,c.speed]),control.race.cars.map(c=>[c.s,c.x,c.speed]))
  assert.equal(story.settle(s),false)
  story.leave()
  assert.equal(db.writes,0)
})

test('two complete assisted races without manual boost, persisted immediately at each flag',()=>{
  const db=profile(),opening=campaign(db)
  assert.equal(opening.completed,0)
  assert.equal(opening.next,'azur')
  assert.equal(opening.notice,'')
  const first=opening.start(azur)
  assert.equal(first.pitsOpen,false)
  assert.deepEqual(complete(first),[])
  assert.equal(first.boosted,false)
  assert.equal(campaignResult(first),'pending')
  assert.equal(opening.settle(first),true)
  assert.equal(db.raw,saved(1))
  assert.equal(campaign(db).next,'summit')
  finishReview(first)
  assert.equal(campaignResult(first),'win')
  assert.equal(opening.settle(first),false)
  const returning=campaign(db)
  const duel=returning.start(summit)
  assert.equal(duel.stage,'summitDuel')
  assert.equal(duel.solo,false)
  assert.equal(duel.pitsOpen,false)
  assert.equal(duel.requestPit(),false)
  assert.deepEqual(duel.race.cars.map(c=>[c.s,c.speed]),[[0,0],[8,0]])
  assert.deepEqual(complete(duel),[false,false,false,true])
  assert.equal(returning.settle(duel),true)
  assert.equal(db.raw,saved(2))
  finishReview(duel)
  assert.equal(campaignResult(duel),duel.position===1?'win':'loss')
  assert.equal(returning.settle(duel),false)
  assert.equal(returning.next,null)
  assert.equal(campaign(db).completed,2)
  assert.equal(db.writes,2)
})

test('a hesitant start and an actual second place on both roads still earn progress',()=>{
  const db=profile()
  for(const track of [azur,summit]){
    const story=campaign(db)
    const s=story.start(track)
    complete(s,true)
    finishReview(s)
    assert.equal(s.player.penalty,0)
    assert.equal(s.position,2)
    assert.ok(s.rawTime(s.player)>s.rawTime(s.race.cars[1]))
    assert.equal(campaignResult(s),'loss')
    assert.equal(story.settle(s),true)
  }
  assert.equal(campaign(db).completed,2)
})

test('a legal adjusted loss advances immediately and exactly once, even after rematches',()=>{
  const db=profile(),story=campaign(db)
  for(const track of [azur,summit]){
    const before=story.completed
    const s=crossing(story.start(track),3)
    assert.ok(s.rawTime(s.player)<s.rawTime(s.race.cars[1]))
    assert.equal(campaignResult(s),'loss')
    assert.equal(story.settle(s),true)
    assert.equal(story.completed,before+1)
    assert.equal(story.settle(s),false)
    const rematch=crossing(story.start(track))
    finishReview(rematch)
    assert.equal(campaignFinish(rematch),true)
    assert.equal(story.settle(rematch),false)
    assert.equal(story.completed,before+1)
    assert.equal(db.writes,story.completed)
    story.start(track)
    story.leave()
    assert.equal(campaign(db).completed,story.completed)
  }
})

test('a held menu direction must return to centre before a fresh road launch',()=>{
  const db=profile(saved(1)),story=campaign(db)
  const labels={key:()=> 'W'}
  for(const s of [story.start(azur),story.start(azur,true),story.start(summit,true,true),gearPractice(azur,true)]){
    const pose=[s.player.s,s.player.speed,s.player.x]
    const tick=(axis,gas,kb=false)=>s.tick({...throttle,padAxis:axis,steer:kb?-1:axis,digital:kb,
      pedal:0,trigger:kb?0:gas,throttle:gas})
    for(const gas of [1,0,1])for(let i=0;i<120;i++)tick(.78,gas)
    assert.ok(s.waiting)
    assert.equal(driveCue(s,labels,true,false)[1],'Centre left stick')
    assert.deepEqual([s.player.s,s.player.speed,s.player.x],pose)
    tick(0,1)
    assert.equal(driveCue(s,labels,true,false)[1],'Release RT')
    tick(0,0)
    assert.equal(driveCue(s,labels,true,false)[1],'Hold RT to go')
    s.lift=null // Pause or device change while still waiting.
    tick(-.85,0,true)
    tick(-.85,1,true)
    assert.ok(s.waiting)
    tick(.01,0) // Allow a little stick drift.
    tick(.45,1) // A turn made after centring belongs to the drive.
    assert.equal(s.waiting,false)
    assert.ok(s.player.s>pose[0])
  }
  assert.equal(db.writes,0)
})

test('free drive waits through a held pedal or trigger on either road, including restarts',()=>{
  const db=profile(saved(1)),story=campaign(db)
  for(const track of [azur,summit]){
    for(const pedal of [false,true]){
      const s=story.start(track,true)
      const held={...throttle,digital:false,pedal:pedal ? .8 : 0,trigger:pedal ? 0 : .8}
      for(let i=0;i<240;i++)s.tick(held)
      assert.equal(s.launchTitle,'Free drive')
      assert.equal(s.release,pedal?'pedal':'RT')
      assert.ok(s.onGrid&&s.waiting&&s.lift)
      assert.equal(s.recover(),false)
      assert.equal(s.race.time,0)
      assert.equal(s.player.s,85)
      assert.equal(s.player.speed,0)
      s.tick({...held,throttle:0,pedal:0,trigger:0})
      assert.ok(s.onGrid&&!s.lift)
      assert.equal(s.race.time,0)
      for(let i=0;i<60;i++)s.tick(held)
      assert.ok(!s.onGrid&&!s.waiting&&s.player.s>85)
      assert.equal(story.settle(s),false)
    }
  }
  assert.equal(db.writes,0)
})

test('a fresh solo practice uses the actual road, never its clocks, rivals or progress',()=>{
  const db=profile(saved(1)),story=campaign(db)
  for(const track of [azur,summit]){
    const s=story.start(track,true)
    assert.equal(s.stage,'freeDrive')
    assert.equal(s.solo,true)
    assert.equal(s.race.cars.length,1)
    assert.equal(s.pitsOpen,false)
    assert.equal(s.requestPit(),false)
    assert.equal(s.onGrid,true)
    assert.equal(s.player.s,85)
    s.tick(throttle)
    assert.equal(s.onGrid,false)
    for(let i=1;i<=3;i++){
      s.player.s=85+i*track.length-.1
      s.player.speed=40
      s.tick(throttle)
      assert.equal(s.completedLaps,i)
      assert.equal(s.message,'')
      assert.equal(s.finishTime,null)
      assert.equal(s.laps.length,0)
      assert.equal(s.bestLap,Infinity)
      assert.equal(s.results.size,0)
      assert.equal(s.elapsed,0)
      assert.ok(!campaignFinish(s)&&!story.settle(s))
    }
    assert.ok(s.recover())
    assert.equal(s.message,'Recovery')
    assert.equal(s.player.invalidLap,false)
    assert.equal(s.player.penalty,0)
  }
  assert.equal(db.writes,0)
  assert.equal(story.next,'summit')
})

test('a rolling solo lap starts on a fresh press and preserves the classified car and its save',()=>{
  const db=profile(),story=campaign(db)
  for(const track of [azur,summit]){
    const race=story.start(track)
    complete(race)
    assert.equal(story.settle(race),true)
    const before=[race.finishTime,race.player.s,race.player.speed,db.raw,db.writes]
    const s=story.start(track,true,true),driver=new Benchmark(null)
    assert.equal(s.race.cars.length,1)
    assert.equal(s.player.gear,2)
    assert.equal(s.player.speed,34)
    assert.ok(Math.abs(s.player.omegaRL*.36-s.player.speed)<1e-7)
    for(let i=0;i<120;i++)s.tick({...throttle,trigger:1,pedal:0})
    assert.equal(s.player.s,85)
    assert.ok(s.onGrid&&s.waiting&&s.lift)
    assert.equal(s.race.time,0)
    s.tick({...throttle,throttle:0,trigger:0,pedal:0})
    for(let i=0;i<120*180&&!s.completedLaps;i++)s.tick(driver.control(s))
    assert.equal(s.completedLaps,1)
    assert.equal(s.finishTime,null)
    assert.equal(s.results.size,0)
    assert.equal(s.elapsed,0)
    assert.equal(story.settle(s),false)
    assert.deepEqual([race.finishTime,race.player.s,race.player.speed,db.raw,db.writes],before)
    assert.equal(story.start(track,true).player.speed,0)
    assert.equal(story.start(track,false,true).stage,race.stage)
  }
})

test('an entire Port Azur free lap is driveable without timing or posting a result',()=>{
  const db=profile(saved(1)),story=campaign(db)
  const s=story.start(azur,true)
  const driver=new Benchmark(null)
  for(let i=0;i<120*120&&s.completedLaps===0;i++)s.tick(driver.control(s))
  assert.ok(s.player.s>=azur.length+85)
  assert.equal(s.completedLaps,1)
  assert.equal(s.finishTime,null)
  assert.equal(s.laps.length,0)
  assert.equal(s.bestLap,Infinity)
  assert.equal(s.ruling,'')
  assert.equal(s.message,'')
  assert.equal(s.elapsed,0)
  assert.equal(story.settle(s),false)
  assert.equal(db.writes,0)
})

test('a spun car reversing over the beam cannot earn an invitation or a lap',()=>{
  const db=profile(saved(1)),story=campaign(db)
  for(const practice of [false,true]){
    const s=story.start(summit,practice)
    s.countdown=0
    if(!practice)s.start=0
    else{
      s.tick(throttle)
      assert.equal(s.waiting,false)
    }
    s.race.time=90
    const line=summit.length+85
    Object.assign(s.player,{s:line-1,yaw:Math.PI,heading:Math.PI})
    s.tick({...throttle,throttle:0,manual:true,shift:-1})
    for(let i=0;i<140;i++)s.tick({...throttle,manual:true})
    assert.ok(s.player.s>line&&s.player.gear===-1)
    assert.equal(campaignFinish(s),false)
    assert.equal(story.settle(s),false)
    if(practice){
      assert.equal(s.completedLaps,0)
      // Resume forward running. A bad crossing must not freeze the counter.
      Object.assign(s.player,{s:line+summit.length-.1,yaw:0,heading:0,gear:2,speed:40})
      s.tick(throttle)
      assert.equal(s.completedLaps,1)
    }else assert.ok(s.finishTime>0)
  }
  assert.equal(story.completed,1)
  assert.equal(db.writes,0)
})

test('a missing rival has a neutral response without losing the player result',()=>{
  const db=profile(),story=campaign(db)
  const s=story.start(azur)
  s.race.time=46
  s.race.cars[1].s=100
  Object.assign(s.player,{s:s.finish-.1,x:0,speed:40})
  s.tick(throttle)
  finishReview(s)
  assert.equal(s.results.size,1)
  assert.equal(campaignResult(s),'unknown')
  assert.equal(campaignHeading(s),'You finished')
  assert.equal(campaignMargin(s),'')
  assert.equal(story.settle(s),true)
  assert.equal(db.raw,saved(1))
})

test('only the active invitation on its own track and session can settle',()=>{
  const db=profile(),story=campaign(db)
  for(const track of [null,{...summit,id:'azur'},{...azur,length:azur.length-1},
    {...azur,turns:azur.turns.slice(1)},createTrack(null,'dune'),summit]){
    assert.throws(()=>story.start(track),RangeError)
  }
  const abandoned=story.start(azur)
  story.leave()
  assert.equal(story.settle(crossing(abandoned)),false)
  const old=story.start(azur)
  const active=story.start(azur)
  assert.equal(story.settle(crossing(old)),false)
  assert.equal(story.settle(crossing(new FirstDrive(azur))),false)
  assert.equal(story.settle(crossing(campaign(profile()).start(azur))),false)
  assert.equal(story.settle(active),false)
  story.start(azur,true)
  assert.equal(story.settle(crossing(active)),false)
  assert.equal(db.writes,0)
})

test('no credit for invented results or an altered course, player, grid or classification',()=>{
  const db=profile(),story=campaign(db)
  const fabricated=story.start(azur)
  fabricated.player.s=fabricated.finish+1
  fabricated.classify(fabricated.player,14)
  fabricated.finishTime=14
  fabricated.start=14
  fabricated.laps.push(14)
  fabricated.completedLaps=1
  assert.equal(story.settle(fabricated),false)
  for(const edit of [
    s=>s.stage='race',s=>s.player.s=s.finish-1,s=>s.race.cars.reverse(),
    s=>s.results.set(s.player,1),s=>s.race.totalLaps=3,s=>s.track=summit,
    s=>s.finishTime=NaN,s=>s.round=0,s=>s.player.penalty=10,
    s=>s.player=s.race.cars[1],s=>s.track=s.race.track=createTrack(null,'azur')
  ]){
    const s=crossing(story.start(azur))
    assert.equal(campaignFinish(s),true)
    edit(s)
    assert.equal(campaignResult(s),'unknown')
    assert.equal(story.settle(s),false)
  }
  const switched=story.start(azur)
  switched.race.track=switched.track=createTrack(null,'azur')
  assert.equal(story.settle(crossing(switched)),false)
  assert.equal(db.writes,0)
})

test('a changed, deleted, advanced or malformed slot is never overwritten',()=>{
  for(const raw of [saved(2),null,'malformed',saved(0),saved(3),'x'.repeat(4096)]){
    const db=profile(saved(1)),story=campaign(db)
    const s=story.start(summit)
    db.raw=raw
    assert.ok(story.settle(crossing(s)))
    assert.match(story.notice,/changed/i)
    assert.equal(story.completed,2)
    assert.equal(db.raw,raw)
    assert.equal(db.writes,0)
  }
  const db=profile(),a=campaign(db),b=campaign(db)
  const stale=b.start(azur)
  assert.ok(a.settle(crossing(a.start(azur))))
  assert.ok(a.settle(crossing(a.start(summit))))
  assert.ok(b.settle(crossing(stale)))
  assert.match(b.notice,/changed/i)
  assert.equal(b.completed,1)
  assert.ok(b.settle(crossing(b.start(summit))))
  assert.equal(db.writes,2)
  assert.equal(db.raw,saved(2))
})

test('invitation order keeps both road flags separate from the four readings and main campaign',()=>{
  const slots=new Map([[campaignSlot,saved(2)],[campaignSlot+'-reading-1',saved(1)]])
  const storage={getItem:key=>slots.get(key),setItem:(key,value)=>slots.set(key,value)}
  const alternate=campaign(storage,-1,true)
  assert.equal(alternate.completed,0)
  assert.ok(alternate.settle(crossing(alternate.start(azur))))
  assert.equal(campaign(storage,-1,true).next,'summit')
  assert.ok(alternate.settle(crossing(alternate.start(summit))))
  assert.equal(campaign(storage,-1,true).completed,2)
  assert.deepEqual([...slots],[[campaignSlot,saved(2)],[campaignSlot+'-reading-1',saved(1)],
    [campaignSlot+'-wings',saved(2)]])
})

test('unreadable, over-quota and denied progress remains playable in this session only',()=>{
  const fail=()=>{throw Error('storage denied')}
  const cases=[profile(''),profile('x'.repeat(4096)),profile('{"version":2,"completed":1}'),
    profile('{"version":1,"completed":1,"next":"unknown"}'),profile(saved(0)),
    {...profile(),getItem:fail},{...profile(),setItem:fail},{...profile(),setItem(){}}]
  for(const db of cases){
    const before=db.raw,story=campaign(db)
    assert.equal(story.completed,0)
    assert.ok(story.settle(crossing(story.start(azur))))
    assert.equal(story.next,'summit')
    assert.match(story.notice,/until you close/i)
    assert.ok(story.settle(crossing(story.start(summit))))
    assert.equal(story.completed,2)
    assert.equal(db.raw,before)
    assert.equal(db.writes,0)
  }
})
