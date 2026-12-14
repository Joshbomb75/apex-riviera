import test from 'node:test'
import assert from 'node:assert/strict'
import {pressure,buoyancy,cavitation,resistance,wakeAt} from '../src/dive/hydrodynamics.js'
import {length,waterIn,waterOut,landing} from '../src/dive/course.js'
import {DiveRace} from '../src/dive/race.js'
import {filmAt} from '../src/dive/immersion.js'
import {causticTexture} from '../src/dive/refraction.js'

const hull={air:true,id:1,x:0,y:-18,vx:0,vz:-46,vertical:0,
  speed:46,thrust:1,reverse:0,pitch:0,climb:0,drift:0}

test('Pressure compresses skirt air and suppresses cavitation without sinking the hull',()=>{
  assert.equal(pressure(8),1)
  assert.ok(pressure(-50)>5.9&&pressure(-50)<6)
  assert.ok(buoyancy(-50)>0&&buoyancy(-50)<buoyancy(-18))
  assert.ok(cavitation({...hull,y:-50})<cavitation(hull))
  assert.ok(cavitation({...hull,thrust:0})<cavitation(hull))
})

test('Hydrodynamic resistance grows with surface waves, trim, drift and fin loading',()=>{
  const speed=46
  const straight=resistance(hull,speed)
  assert.ok(straight>0&&resistance(hull,0)===0)
  assert.equal(resistance(hull,-speed),-straight)
  for(const patch of [{y:-3},{pitch:.21},{drift:.14},{vx:3},{vertical:-5}]){
    assert.ok(resistance({...hull,...patch},speed)>straight)
  }
  assert.equal(resistance(hull,speed*2),straight*4)
})

test('Jet turbulence is directional, depth-aware and deterministic across a replay seek',()=>{
  const follower={...hull,id:0}
  const sample=(other,gap=15,t=8.3)=>wakeAt(follower,other,gap,t)
  const first=sample(hull)
  assert.ok(first.amount>.5)
  assert.ok(sample(hull,43).amount<first.amount)
  assert.notEqual(sample(hull,15,9).x,first.x)
  assert.deepEqual(sample(hull),first)
  for(const patch of [{y:-50},{x:-12},{air:false},{ghost:1},{finishTime:44}]){
    assert.equal(sample({...hull,...patch}),null)
  }
  assert.equal(sample(hull,-9),null)
  assert.equal(sample(hull,52.01),null)
})

test('The field disturbs a follower through a full dive and clears on tyre contact',()=>{
  const race=new DiveRace()
  let maximum=0
  for(let i=0;i<120*50&&race.player.s<landing+2;i++){
    race.tick(1/120,{throttle:1})
    maximum=Math.max(maximum,race.player.turbulence)
  }
  assert.ok(maximum>.2)
  assert.ok(race.player.s>landing)
  assert.equal(race.player.resets,0)
  assert.equal(race.player.turbulence,0)
})

test('Two-way canopy wash follows physical crossings on every lap',()=>{
  const dry={spray:0,bubbles:0,sheet:0,beads:0}
  for(const lap of [0,length,2*length]){
    for(const p of [0,waterIn-6,waterIn+93,970,landing,waterOut+165])assert.deepEqual(filmAt(lap+p),dry)
    assert.ok(filmAt(lap+waterIn+4).spray>.99)
    assert.ok(filmAt(lap+waterIn+20).bubbles>.99)
    assert.ok(filmAt(lap+waterOut-3).sheet>.99)
    const trailing=filmAt(lap+waterOut+45)
    assert.equal(trailing.sheet,0)
    assert.ok(trailing.beads>.9)
  }
})

test('Ice projections have repeatable narrow and broad focus channels',()=>{
  const first=causticTexture(),second=causticTexture()
  const texels=first.image.data
  assert.deepEqual(texels,second.image.data)
  let glow=0,shadow=0
  for(let i=0;i<texels.length;i+=4){
    assert.ok(texels[i]<=texels[i+1]&&texels[i+1]<=texels[i+2])
    if(texels[i]>180)glow++
    if(texels[i+2]<8)shadow++
  }
  assert.ok(glow>100&&shadow>100)
  first.dispose()
  second.dispose()
})

import {waterline} from '../src/dive/waterline.js'
test('foaming waterline follows sea-level intersections and excludes submerged ice',()=>{
  const points=[-8,-1,-500, 8,-1,-500, 0,1,-500, 0,-2,-504]
  const field=waterline(points,[[0,1,2,0,1,3]])
  const sample=(x,z)=>field.image.data[(z+1664)*256+x+128]
  assert.ok(sample(0,-500)>210)
  assert.ok(sample(0,-503)<sample(0,-500))
  assert.equal(sample(0,-507),0)
  assert.equal(sample(-13,-500),0)
  field.dispose()
})
