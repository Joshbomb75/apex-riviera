import {test} from 'node:test'
import assert from 'node:assert/strict'
import {driverDefaults} from '../src/driverProfile.js'
import {loadSave} from '../src/saves.js'
import {speedText,pitLimit,launchMessage} from '../src/speed.js'
import {CanyonRace,launchSpeed,minimumFlightSpeed} from '../src/flight/race.js'
import {OrbitRace,launchSpeed as orbitLaunch} from '../src/orbit/race.js'
import {dock,gates,launch} from '../src/orbit/course.js'
import {dockLimits} from '../src/orbit/dock.js'
import {orbitalPanel} from '../src/orbit/instruments.js'
import {divePage} from '../src/dive/kit.js'
import {DiveRace} from '../src/dive/race.js'
import {eventKey} from '../src/flight/approach.js'
import {trialKey,Trace} from '../src/lab/trace.js'
import {analysis} from '../src/lab/analysis.js'
import {exportResults} from '../src/exports.js'

const mph={speedUnits:'mph'}
test('speed defaults and upgrades retain km/h, reject unknown units and round only once',()=>{
  const read=speedUnits=>loadSave({getItem:()=>JSON.stringify({settings:{speedUnits}})},'riviera-08',driverDefaults).settings.speedUnits
  for(const invalid of [undefined,null,false,'kph','MPH',1,['mph']])assert.equal(read(invalid),'km/h')
  assert.equal(read('mph'),'mph')
  assert.equal(pitLimit(),'60 km/h')
  assert.equal(pitLimit(mph),'37 mph')
  assert.equal(speedText(0,mph),'0 mph')
  // 12.3 m/s rounds to 44 km/h. Converting that rounded value would give 27 mph.
  assert.equal(speedText(12.3),'44 km/h')
  assert.equal(speedText(12.3,mph),'28 mph')
  assert.equal(speedText(105),'378 km/h')
  assert.equal(speedText(105,mph),'235 mph')
})

test('launch and gate minimums round up without moving the physical threshold',()=>{
  for(const [Race,action,minimum,km,mi] of [
    [CanyonRace,'takeoff',launchSpeed,188,117],[OrbitRace,'release',orbitLaunch,160,100]
  ]){
    for(const delta of [-.01,0]){
      const r=new Race({solo:true,...mph})
      r.player.speed=minimum+delta
      r[action](r.player)
      assert.equal(r.player.air,delta===0)
      if(delta<0){
        assert.equal(launchMessage(r.message,minimum),'Launch straight above '+km+' km/h')
        assert.equal(launchMessage(r.message,minimum,mph),'Launch straight above '+mi+' mph')
      }
    }
  }
  assert.equal(speedText(minimumFlightSpeed,{},Math.ceil),'123 km/h')
  assert.equal(speedText(minimumFlightSpeed,mph,Math.ceil),'76 mph')
  assert.equal(speedText(dockLimits.minSpeed,mph,Math.ceil),'45 mph')
})

test('sealed cockpit shows ground gear and pressure, closing speed on final and underwater reverse',()=>{
  const labels=[]
  const ctx={save(){},restore(){},fillRect(){},fillText(text){labels.push(text)}}
  const p=new OrbitRace({solo:true}).player
  for(const [s,gear] of [[launch-5,-1],[dock+60,4]]){
    labels.length=0
    Object.assign(p,{s,manual:true,gear,canopy:1,shiftDenied:.2,gates:s>dock?gates.length:0})
    assert.ok(orbitalPanel(ctx,p,28,1,mph))
    assert.ok(labels.includes(gear<0?'R':gear)&&labels.includes('MAN')&&labels.includes('SHIFT DENIED'))
    assert.ok(labels.some(text=>/kPa/.test(text)))
  }
  labels.length=0
  Object.assign(p,{s:dock-95,speed:64,air:true,vz:60})
  assert.ok(orbitalPanel(ctx,p,143,1,mph))
  assert.ok(labels.includes('MPH')&&labels.includes(134)&&!labels.includes(143))
  labels.length=0
  const d=new DiveRace({solo:true}).player
  Object.assign(d,{air:true,s:560,waterReverse:true,vz:4,speed:4})
  assert.ok(divePage(ctx,d,9,1,mph))
  assert.ok(labels.includes('REV  MPH')&&labels.includes(9))
})

test('lap exit advice uses the displayed pair, preserving paths, record keys and CSV bytes',()=>{
  const trace=speed=>new Trace([0,300].map(s=>({s,speed,time:s/50,steer:0,brake:0,throttle:1})),{},[2,4])
  const pair={last:trace(12.3),reference:trace(10)}
  const before=JSON.stringify(pair)
  const part={start:0,end:300,entry:150,exit:240,name:'T1'}
  const html=settings=>analysis({pair,settings},4,part).html
  const km=html({}),mi=html(mph)
  assert.match(km,/Speed <em>km\/h<\/em>/)
  assert.match(mi,/Speed <em>mph<\/em>/)
  assert.match(km,/Exit speed was 8 km\/h higher/)
  assert.match(mi,/Exit speed was 6 mph higher/)
  assert.equal(km.match(/<svg.*<\/svg>/)[0],mi.match(/<svg.*<\/svg>/)[0])
  assert.equal(JSON.stringify(pair),before)
  const session={track:{id:'azur'},race:{wet:false}}
  const config={wet:false,assist:false,laps:1,cars:5,preset:2,scale:1,quality:2,goal:60}
  const report=settings=>exportResults([{venue:'azur',stats:{seconds:22.3,frames:1234}}],settings,{width:1280,height:720})
  assert.equal(trialKey(session,config),trialKey(session,{...config,...mph}))
  assert.equal(eventKey(config),eventKey({...config,...mph}))
  assert.equal(report(config),report({...config,...mph}))
})
