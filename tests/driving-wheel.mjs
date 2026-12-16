import test from 'node:test';
import assert from 'node:assert/strict';
import {DrivingWheel,wheelDefaults} from '../src/drivingWheel.js';
import {Race} from '../src/physics.js';

const saved={version:1,name:'Bench',axes:3,buttons:2,steer:{axis:0,center:0,left:-1,right:1},
  throttle:{axis:1,rest:1,full:-1},brake:{axis:2,rest:1,full:-1},upshift:0,downshift:1};
const car={speed:44,slipFront:.075,loads:[2020,1850]};
function rack(profile=saved){
  const settings={...wheelDefaults,wheelSource:'DirectInput',wheelProfile:profile};
  const sent=[],pressed=[],enabled=[],consent=[];
  let emit,lost=0;
  const wheel=new DrivingWheel(settings,{native:true,subscribe:fn=>emit=fn,enable:x=>enabled.push(x),force:x=>sent.push(x),
    confirm:async level=>{consent.push(level);return true},revoke:()=>consent.push(0)});
  const sample=(buttons=[false,false],overrides={})=>{
    emit({connected:true,name:'Bench',axes:[.55,-1,1],buttons,ffb:true,...overrides});
    wheel.poll(true,k=>pressed.push(k),()=>lost++);
  };
  return {settings,wheel,emit,sample,sent,pressed,enabled,consent,lost:()=>lost};
}
test('startup, paddles, feedback stop, hot unplug and recovery are edge driven',async ()=>{
  const {sample,emit,wheel,sent,enabled,lost,pressed,consent}=rack();
  assert.deepEqual(enabled,[true]);
  sample();
  wheel.updateForce(car,.016);
  assert.deepEqual(sent,[]);
  assert.equal(wheel.input.throttle,1);
  assert.equal(wheel.capable,true);
  assert.equal(await wheel.approve(.25),true);
  sample([true,false]);
  sample([true,false]);
  sample([false,true]);
  assert.deepEqual(pressed,['KeyE','KeyQ']);
  wheel.updateForce(car,.016);
  assert.ok(sent.at(-1)<0&&sent.at(-1)>=-.25);
  wheel.updateForce({...car,pitting:true},.016);
  assert.equal(sent.at(-1),null);
  wheel.updateForce(car,.016);
  emit({connected:false});
  assert.equal(sent.at(-1),null);
  sample();
  sample();
  assert.equal(lost(),1);
  assert.equal(wheel.strength,0);
  assert.deepEqual(consent,[.25,0]);
  assert.equal(wheel.input.brake,0);
});
test('device change, stale input and losing force capability revoke permission',async ()=>{
  for(const event of ['name','stale','ffb']){
    const t=rack();
    t.sample();
    assert.equal(await t.wheel.approve(1),true);
    t.wheel.updateForce(car,.016);
    if(event==='stale'){
      t.wheel.received-=500;
      t.wheel.poll(true,()=>{},()=>{});
    }else t.sample(undefined,event==='name'?{name:'Replacement'}:{ffb:false});
    assert.equal(t.sent.at(-1),null);
    assert.equal(t.wheel.strength,0);
    assert.deepEqual(t.consent,[1,0]);
  }
});
test('a lost graphics context or interrupted prompt leaves the renderer at Off',async ()=>{
  const {wheel,consent,sample,sent}=rack();
  sample();
  let resolve;
  wheel.bridge.confirm=()=>new Promise(done=>resolve=done);
  const pending=wheel.approve(1);
  wheel.updateForce(car,.016);
  assert.equal(await wheel.approve(.25),false);
  wheel.stop(true);
  resolve(true);
  assert.equal(await pending,false);
  assert.deepEqual(consent,[0]);
  wheel.bridge.confirm=async ()=>false;
  assert.equal(await wheel.approve(.25),false);
  wheel.bridge.confirm=async ()=>{throw new Error('interrupted')};
  assert.equal(await wheel.approve(.25),false);
  wheel.updateForce(car,.016);
  assert.equal(wheel.strength,0);
  assert.deepEqual(sent,[]);
});
test('steering axis other than X and missing bridge always use input only',()=>{
  const p=structuredClone(saved);
  p.steer.axis=1;p.throttle.axis=0;
  const t=rack(p);t.sample();
  assert.ok(t.wheel.input);
  assert.equal(t.wheel.capable,false);
  const settings={...wheelDefaults,wheelSource:'DirectInput',wheelProfile:{unsafe:true}};
  new DrivingWheel(settings);
  assert.equal(settings.wheelSource,'Off');
  assert.equal(settings.wheelProfile,null);
});
test('a wheel bypasses stick shaping and tracks the calibrated linear angle',()=>{
  function steer(wheel){
    const race=new Race({length:2000,width:16,curvature:()=>0},0);
    for(let i=0;i<30;i++)race.step(1/120,{steer:.5,wheel,throttle:0,brake:0,assist:false,digital:false});
    return race.cars[0].lock;
  }
  assert.ok(Math.abs(steer(true)-.5)<.001);
  assert.ok(steer(false)<.41);
});
