import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {roadLabel,roadKey,cycleConditions,sunsetPhase,solarDirection} from '../src/golden.js'
import {loadSave} from '../src/saves.js'
import {qualifyingGrid} from '../src/weekend.js'
import {trialKey} from '../src/lab/trace.js'

test('golden hour cycles from dry and back without arming a storm',()=>{
  const s={wet:true,dynamic:false,golden:false}
  for(const label of ['Sunny day','Golden hour','Night rain']){
    cycleConditions(s)
    assert.equal(roadLabel(s),label)
    assert.equal(s.dynamic,false)
  }
  cycleConditions(s,-1)
  assert.equal(roadKey(s),'golden')
  cycleConditions(s,-1,true)
  assert.ok(s.dynamic&&!s.wet&&!s.golden)
  cycleConditions(s,1,true)
  assert.ok(s.golden&&!s.dynamic&&!s.wet)
  cycleConditions(s,1,true)
  assert.ok(s.wet&&!s.dynamic&&!s.golden)
})

test('golden records, grids and ghosts stay separate from the two historic conditions',()=>{
  const defaults={golden:false,wet:true,dynamic:false}
  const settings={...defaults,golden:true,wet:false}
  const records={'azur-golden':61.81,'azur-dry':60.923,'azur-wet':73.5}
  const qualifications={'azur-golden':{grid:qualifyingGrid('azur',false,55).grid,time:55}}
  const db={getItem:k=>k==='game'?JSON.stringify({settings,records,qualifications}):null}
  const save=loadSave(db,'game',defaults)
  assert.deepEqual(save.settings,settings)
  assert.deepEqual(save.records,records)
  assert.deepEqual(save.qualifications,qualifications)
  const session={track:{id:'azur'},race:{wet:false}}
  assert.notEqual(trialKey(session,settings),trialKey(session,{...settings,golden:false}))
  settings.dynamic=true
  assert.equal(loadSave(db,'game',defaults).settings.golden,false)
})

test('replay time sets a continuous sun arc with longer shadows on every course',()=>{
  for(const venue of ['azur','summit','dune']){
    const heading=t=>solarDirection(new Vector3(),sunsetPhase(t,venue),venue==='summit')
    const sunset=heading(500)
    assert.deepEqual(sunset,heading(1800))
    assert.ok(heading(0).y>heading(80).y&&heading(80).y>sunset.y&&sunset.y>0)
    assert.ok(heading(0).y/sunset.y>2.5)
    assert.ok(heading(80).angleTo(heading(80+1/60))<.0001)
    assert.equal(sunsetPhase(88,venue,3),sunsetPhase(264,venue,9))
    assert.ok(sunsetPhase(88,venue,9)<sunsetPhase(88,venue,3))
  }
})
