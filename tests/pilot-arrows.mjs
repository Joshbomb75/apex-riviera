import test from 'node:test'
import assert from 'node:assert/strict'
import {CanyonRace} from '../src/flight/race.js'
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

test('Canyon Direct trims small pad turns once per step without weakening countersteer',()=>{
  const pilot=new PilotInput()
  const race={course:'canyon',assist:false,approach:'manual',player:{speed:80,climb:0}}
  const sample=(steer,padSteer=true)=>flightInput({steer,padSteer},
    {axes:[Math.sign(steer)*(.08+.92*Math.abs(steer)),.54]},null,new Set(),.08)
  function turn(input,across,options={},air=true){
    race.player.heading=Math.asin(across/race.player.speed)
    return pilot.tick(input,air,{...race,...options}).steer
  }
  for(const sign of [-1,1]){
    pilot.reset()
    const u=.1*sign,v=.95*sign,input=sample(u)
    const fine=turn(input,v)
    assert.ok(fine*sign>.05&&fine*sign<.09)
    assert.equal(turn(input,v),fine,'a reused frame must not compound the trim')
    assert.equal(input.steer,u)
    assert.equal(input.pitch,.5)
    assert.equal(turn(input,v,{approach:'cues'}),fine)
    for(const options of [{course:'fjord'},{course:'orbit'},{course:'dive'},{assist:true},{approach:'assist'}])
      assert.equal(turn(input,v,options),u)
    assert.equal(turn(input,v,{},false),u)
    assert.equal(turn(sample(u,false),v),u)
    for(const [stick,speed] of [[u,0],[-u,v],[0,v],[u,2*v],[u,3*v],[.4*sign,v],[sign,v]])
      assert.equal(turn(sample(stick),speed),stick)
    let last=-.5
    for(let i=-499;i<=500;i++){
      const next=turn(sample(i/1000),v)
      assert.ok(next>last&&next-last<.002)
      last=next
    }
  }
})

test('Canyon takeoff honours a sampled wheel release independently for each paddle',()=>{
  const keys=new Set(),pilot=new PilotInput()
  const read=wheel=>flightInput({},null,wheel,keys,.08)
  for(const direction of [1,-1]){
    const press=direction>0?'upshift':'downshift',other=direction>0?'downshift':'upshift'
    const held={upshift:false,downshift:false,[press]:true}
    const neutral={upshift:false,downshift:false}
    for(const approach of ['manual','cues']){
      const race={course:'canyon',assist:false,approach,player:{air:true}}
      const tick=wheel=>pilot.tick(read(wheel),true,race).pitch
      const begin=wheel=>{pilot.reset(keys);pilot.takeoff(read(wheel),race)}
      begin(neutral)
      assert.equal(tick(held),direction)
      begin(held)
      assert.equal(tick(held),0)
      assert.equal(tick({...held,[other]:true}),-direction)
      assert.equal(tick(neutral),0)
      assert.equal(tick(held),direction)
      begin(null)
      assert.equal(tick(held),0)
      begin(held)
      tick(null)
      assert.equal(tick(held),0)
      pilot.reset(keys,true)
      assert.equal(tick(held),0)
    }
    for(const options of [{course:'fjord'},{course:'orbit'},{course:'dive'},{assist:true},{approach:'assist'}]){
      // No ground-to-air transition means the existing guard stays armed.
      const race={course:'canyon',assist:false,approach:'manual',player:{air:false},...options}
      pilot.reset(keys)
      pilot.takeoff(read(neutral),race)
      assert.equal(pilot.tick(read(held),true,race).pitch,0)
    }
  }
})

test('Direct pad trim expires on fixed steps despite tiny changes and momentary release',()=>{
  const pilot=new PilotInput()
  const race={course:'canyon',assist:false,approach:'manual',player:{speed:80,climb:0,air:true}}
  const turn=u=>{
    race.player.heading=Math.asin(9.5*u/80)
    return pilot.tick({steer:u,padSteer:!!u,stick:0},true,race).steer
  }
  for(const sign of [1,-1]){
    pilot.reset()
    const u=.1*sign,first=turn(u)
    assert.ok(Math.abs(first)<.09)
    let prev=first
    for(let i=1;i<72;i++){
      const next=turn(u)
      if(i<36)assert.equal(next,first)
      assert.ok(sign*(next-prev)>=0&&Math.abs(next-prev)<.001)
      prev=next
    }
    assert.equal(turn(u),u)
    const keys=new Set()
    pilot.tick(flightInput({},null,{},keys,.08),true,race)
    pilot.reset(keys,false,race)
    const held=flightInput({steer:u,padSteer:true},null,{upshift:true},keys,.08)
    const resumed=pilot.tick(held,true,race)
    assert.equal(resumed.steer,u)
    assert.equal(resumed.pitch,0)
    for(let i=0;i<120;i++){
      const jitter=i%19===1?0:u+Math.sin(i)*.002
      assert.equal(turn(jitter),jitter)
    }
    for(let i=0;i<30;i++)assert.equal(turn(0),0)
    assert.equal(turn(u),first)
    pilot.reset()
    for(let i=1;i<=120;i++){
      const ramp=u*i/120
      const out=turn(ramp)
      if(i>=72)assert.equal(out,ramp)
    }
  }
})

test('Both flight courses preserve a fresh wheel command on the first airborne step',()=>{
  const keys=new Set()
  const sample=(upshift=false,downshift=false)=>flightInput({},null,{upshift,downshift},keys,.08)
  for(const course of ['canyon','fjord'])for(const mode of ['manual','cues','assist','guided']){
    const race=new CanyonRace({course,solo:true,assist:mode==='guided',approach:mode})
    for(let i=0;i<2400&&!race.player.air;i++)race.tick(1/120,{throttle:1})
    assert.ok(race.player.air&&!race.player.resets)
    for(const up of [true,false]){
      const pilot=new PilotInput()
      const press=()=>sample(up,!up)
      const tick=input=>pilot.tick(input,true,race).pitch
      pilot.reset(keys)
      pilot.takeoff(sample(),race)
      assert.equal(tick(press()),up?1:-1,course+' '+mode)
      pilot.reset(keys)
      pilot.takeoff(press(),race)
      assert.equal(tick(press()),0)
      assert.equal(tick(sample(true,true)),up?-1:1)
      tick(flightInput({},null,null,keys,.08))
      assert.equal(tick(press()),0)
      tick(sample())
      assert.equal(tick(press()),up?1:-1)
      pilot.reset(keys,true)
      assert.equal(tick(press()),0)
    }
  }
})
