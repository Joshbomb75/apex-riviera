import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LapTest,lapReport} from '../src/flight/lapTest.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import * as station from '../src/orbit/course.js'
import {DiveRace} from '../src/dive/race.js'
import * as strait from '../src/dive/course.js'

for(const [course,wet] of [['canyon',false],['fjord',true],['orbit',false],['dive',false]]) {
  test('Automatic lap samples every section of '+course,()=>{
    const orbit=course==='orbit',dive=course==='dive'
    const race=orbit?new OrbitRace():dive?new DiveRace():new CanyonRace({course,wet})
    const t=new LapTest(null,60,orbit?station:dive?strait:race.route,['Launch','Flight','Return','Road'])
    race.countdown=0
    let count=0
    for(let i=0;i<9000;i++) {
      if(t.update(1/60,race))break
      if(!t.ready)continue
      for(let j=0;j<2&&!race.finishTime;j++)race.tick(1/120,{throttle:1,pitch:0,steer:0,brake:0,digital:true})
      t.beginFrame(race);t.endFrame();count++
    }
    const rows=t.result()
    assert.ok(race.finishTime>0)
    assert.equal(race.player.resets,0)
    assert.equal(rows.at(-1).frames,count)
    assert.equal(rows.slice(0,-1).reduce((n,row)=>n+row.frames,0),count)
    assert.ok(Math.abs(rows.at(-1).seconds-count/60)<1e-8)
    for(const s of rows) {
      assert.ok(s.frames>60)
      assert.ok(Math.abs(s.low-60)<.01)
      assert.equal(s.gpu95,null)
    }
    const report=lapReport(rows,{quality:2,scale:1,eventName:course},{width:1600,height:900},'Test','Cockpit')
    assert.match(report.statsHtml,/100%.*1600 × 900.*Return.*Full lap/)
    assert.match(report.advice,/unavailable/)
    t.dispose()
  })
}

test('Charge a slow interval to the scene drawn before the sector change',()=>{
  const t=new LapTest(null,60,{launch:400,landing:1000,length:2500},['A','B','C','D'])
  const r={player:{s:350},finishTime:null}
  t.update(2,r)
  t.beginFrame(r);t.endFrame()
  r.player.s=600
  t.update(.053,r)
  t.beginFrame(r);t.endFrame()
  t.update(.016,r)
  assert.deepEqual(t.result().map(s=>s.hitches),[1,0,0,0,1])
  t.dispose()
})

test('A stalled lap stays stopped and discards partial results after 150,000 callbacks',()=>{
  const t=new LapTest(null,60,station,['A','B','C','D'])
  const race={player:{s:75},finishTime:null}
  t.update(2,race)
  let stop=0
  for(let i=1;i<=150000;i++){
    // Shaking in place and recovering behind the high-water mark are not progress.
    race.player.s=i%2?75.4:40
    t.beginFrame(race);t.endFrame()
    if(t.update(1/60,race))stop||=i
  }
  assert.ok(stop>=1200&&stop<=1201)
  assert.match(t.incomplete,/stopped advancing/)
  assert.equal(t.result(),null)
  assert.ok(t.sections.every(s=>!s.intervals.length&&!s.timer.samples.length))
})

test('A creeping lap and an almost frozen frame clock hit independent limits',()=>{
  for(const [delta,reason] of [[1,/Time limit/],[.00001,/Frame limit/]]){
    const t=new LapTest(null,60,station,['A','B','C','D'])
    const race={player:{s:0},finishTime:null}
    t.update(2,race)
    for(let i=0;i<150000;i++){
      race.player.s+=delta
      t.beginFrame(race);t.endFrame()
      if(t.update(delta,race))break
    }
    assert.match(t.incomplete,reason)
    assert.equal(t.result(),null)
    assert.ok(t.sections.every(s=>!s.intervals.length))
  }
})
