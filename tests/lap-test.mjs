import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LapTest,lapReport} from '../src/flight/lapTest.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import * as station from '../src/orbit/course.js'

for(const [course,wet] of [['canyon',false],['fjord',true],['orbit',false]]) {
  test('Automatic lap samples every section of '+course,()=>{
    const orbit=course==='orbit'
    const race=orbit?new OrbitRace():new CanyonRace({course,wet})
    const t=new LapTest(null,60,orbit?station:race.route,['Launch','Flight','Return','Road'])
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
