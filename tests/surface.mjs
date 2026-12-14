import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTrack} from '../src/track.js'
import {Surface,columns,stations} from '../src/surface.js'

const track=createTrack()
const dt=1/120
// Cross the wrap at the end of a lap so front and rear contact patches
// pass the seam separately.
function cross(surface,x=0,extra={}){
  const car={s:track.length-8,x,yaw:0,speed:60,...extra}
  for(let j=0;j<32;j++){
    car.s+=dt*car.speed
    surface.step([car],dt)
  }
}
test('surface survey is periodic and respects sub-texel offsets and the bank',()=>{
  const rain=new Surface(track,true)
  let low=1,high=0
  for(let i=0;i<400;i++){
    const s=(i-112)*10.23,x=7.3*Math.cos(i*1.87)
    const w=rain.waterAt(s,x)
    low=Math.min(low,w)
    high=Math.max(high,w)
    assert.ok(Math.abs(w-rain.waterAt(s+track.length,x))<1e-8)
    assert.ok(Math.abs(w-rain.waterAt(s+.0001,x-.0001))<.001)
  }
  assert.ok(low>=.79&&high<=1&&high-low>.14)
  const bank=new Surface({length:2000,curvature:()=>.018},true)
  let left=0,right=0
  for(let i=0;i<2000;i++){left+=bank.waterAt(i,-6.8);right+=bank.waterAt(i,6.8)}
  assert.ok(right-left>80)
})
test('wet wheels clear two narrow paths and fresh rain refills them',()=>{
  const wet=new Surface(track,true)
  const clean=new Surface(track,true)
  const initial=wet.waterAt(0,.82)
  cross(wet)
  for(let i=0;i<32;i++)clean.step([],dt)
  assert.ok(wet.waterAt(0,.82)<initial-.10)
  assert.ok(wet.waterAt(0,-.82)<clean.waterAt(0,-.82)-.10)
  assert.ok(Math.abs(wet.waterAt(0,0)-clean.waterAt(0,0))<1e-6)
  const once=wet.waterAt(0,.82)
  cross(wet)
  assert.ok(wet.waterAt(0,.82)<once-.04)
  for(let i=0;i<32;i++)clean.step([],dt)
  for(let i=0;i<120*40;i++){
    wet.step([],dt)
    clean.step([],dt)
  }
  assert.equal(wet.count,0)
  assert.equal(wet.waterAt(0,.82),clean.waterAt(0,.82))
})
test('water drains more slowly than the storm changes and stays bounded',()=>{
  const surface=new Surface(track,true)
  assert.equal(surface.rain,1)
  const car={s:120,x:.4,speed:0}
  for(let i=0;i<11700;i++)surface.step([car],dt)
  assert.ok(Math.abs(surface.rain-.25)<1e-7)
  assert.ok(surface.damp>surface.rain&&surface.damp<.6)
  assert.equal(surface.count,0)
  assert.equal(surface.version,0)
  assert.ok(surface.rainAt(195)>.99)
  assert.ok(surface.waterAt(-221,-11)>0&&surface.waterAt(-421,11)<=1)
})
test('skidding deposits persistent rubber even in the dry',()=>{
  const dry=new Surface(track,false)
  cross(dry,0,{skid:[1,0,0,0]})
  assert.equal(dry.rain,0)
  assert.equal(dry.waterAt(0,0),0)
  const left=2*Math.floor((9-.83)*columns/18)+1
  const right=2*Math.floor((9+.83)*columns/18)+1
  const mark=dry.pixels[left]
  assert.ok(mark>100&&dry.pixels[right]<20)
  dry.step([],600)
  assert.equal(dry.pixels[left],mark)
})
test('snapshots keep replay paths isolated and can reuse a fixed storage slot',()=>{
  const live=new Surface(track,true)
  const prior=live.snapshot()
  const before=prior.waterAt(0,.82),buffer=prior.pixels
  cross(live)
  assert.equal(prior.waterAt(0,.82),before)
  assert.ok(live.waterAt(0,.82)<before)
  const after=live.snapshot(prior)
  assert.equal(buffer,after.pixels)
  assert.equal(after.waterAt(0,.82),live.waterAt(0,.82))
  assert.equal(after.pixels.byteLength,columns*stations*2)
  assert.notEqual(after.pixels,live.pixels)
  assert.equal(after.basin,live.basin)
})
