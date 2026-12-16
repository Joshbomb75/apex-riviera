import test from 'node:test'
import assert from 'node:assert/strict'
import {driverDefaults} from '../src/driverProfile.js'
import {loadSave} from '../src/saves.js'
import {Keyboard,drivingKeys,pilotKeys} from '../src/keyboard.js'
import {flightInput,PilotInput} from '../src/flight/pilotInput.js'

test('Only an explicit Piloting choice changes the vertical arrows on upgrade',()=>{
  for(const value of [undefined,false,true,'true',1,[],{}]){
    const old={settings:{manual:true,pilotArrows:value},records:{'azur-dry':101}}
    const storage={getItem:k=>k==='riviera-08'?JSON.stringify(old):null}
    const save=loadSave(storage,'riviera-08',{...driverDefaults,manual:false})
    assert.equal(save.settings.pilotArrows,value===true)
    assert.equal(save.settings.manual,true)
    assert.deepEqual(save.records,old.records)
  }
})

test('The two layouts show the active physical keys and always honour remapped pedals',()=>{
  const keyboard=new Keyboard()
  Object.assign(keyboard.map,{KeyW:'Numpad7',KeyS:'KeyK',KeyA:'KeyJ',KeyD:'KeyL',KeyE:'KeyU',KeyQ:'KeyN'})
  const key=code=>keyboard.name(code)
  assert.deepEqual(pilotKeys({key}),{up:'U',down:'N',left:'J',right:'L',throttle:'Numpad7',brake:'K'})
  assert.deepEqual(pilotKeys({key,pilotArrows:true}),{up:'↑',down:'↓',left:'←',right:'→',throttle:'Numpad7',brake:'K'})
  for(const code of ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']){
    assert.match(keyboard.assign('KeyW',code),/Reserved/)
  }
  const press=(...codes)=>new Set(codes.map(code=>keyboard.action(code)))
  const neutral={steer:0,throttle:0,brake:0}
  for(const arrows of [true,false]){
    assert.deepEqual(drivingKeys(press('KeyW','KeyS','KeyA','KeyD'),arrows),neutral)
    assert.deepEqual(drivingKeys(press('Numpad7','KeyJ','ArrowDown'),arrows),{steer:-1,throttle:1,brake:+!arrows})
    assert.deepEqual(drivingKeys(press('KeyK','KeyL','ArrowUp'),arrows),{steer:1,throttle:+!arrows,brake:1})
  }
})

test('One press stays in its role across a shift, takeoff, a retry and wheel contact',()=>{
  for(const arrows of [false,true]){
    const pilot=new PilotInput(),keys=new Set(['ArrowUp','ArrowRight','KeyE'])
    const tick=air=>pilot.tick(flightInput(drivingKeys(keys,air&&arrows),null,null,keys,.08,air&&arrows),air)
    pilot.press('KeyE',{player:{air:false},countdown:0})
    assert.equal(tick(false).shift,1)
    assert.equal(tick(false).shift,0)
    pilot.reset(keys,arrows)
    const launch=tick(true)
    assert.deepEqual([launch.steer,launch.pitch,launch.shift,launch.throttle],[0,0,0,+!arrows])
    keys.delete('ArrowUp')
    keys.add('ArrowDown').add('ArrowLeft').add('KeyW')
    const flying=tick(true)
    assert.deepEqual([flying.steer,flying.pitch,flying.brake,flying.throttle],[-1,arrows?-1:0,+!arrows,1])
    pilot.reset(keys,true)
    assert.deepEqual([...keys],['KeyW'])
    keys.add('KeyQ')
    assert.equal(tick(true).pitch,-1)
    pilot.reset(keys,arrows)
    assert.deepEqual([...keys],['KeyW'])
    const ground=tick(false)
    assert.deepEqual([ground.shift,ground.brake,ground.pitch],[0,0,0])
  }
})

test('A held paddle cannot mask fresh pitch keys or reactivate when they lift',()=>{
  const pilot=new PilotInput(),keys=new Set(['ArrowUp'])
  const wheel={upshift:true}
  const tick=()=>pilot.tick(flightInput({},null,wheel,keys,.08,true),true).pitch
  pilot.reset(keys,true)
  keys.add('ArrowUp')
  assert.equal(tick(),1)
  keys.add('KeyQ')
  assert.equal(tick(),0)
  keys.delete('ArrowUp')
  assert.equal(tick(),-1)
  keys.clear()
  assert.equal(tick(),0)
  wheel.upshift=false
  assert.equal(tick(),0)
  wheel.upshift=true
  assert.equal(tick(),1)
})

test('Opposite arrows cancel independently of the left stick and right-stick look',()=>{
  const pilot=new PilotInput(),keys=new Set()
  pilot.reset(keys,true)
  const pad={axes:[0,.54,-1,1]}
  const tick=()=>pilot.tick(flightInput(drivingKeys(keys,true),pad,null,keys,.08,true),true)
  assert.equal(tick().pitch,.5)
  keys.add('ArrowUp').add('ArrowDown').add('ArrowLeft').add('ArrowRight')
  const opposed=tick()
  assert.deepEqual([opposed.pitch,opposed.steer,opposed.brake,opposed.throttle],[0,0,0,0])
  keys.delete('ArrowDown')
  assert.equal(tick().pitch,1)
  pad.axes[2]=1
  pad.axes[3]=-1
  assert.equal(tick().pitch,1)
  keys.clear()
  assert.equal(tick().pitch,.5)
})
