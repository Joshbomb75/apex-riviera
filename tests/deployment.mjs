import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareCar} from '../src/flight/prepare.js';
import {EventRumble} from '../src/flight/rumble.js';
test('hidden hardware is prepared once and only after the orbital atlas is ready',async()=>{
  const seen=[],map={isTexture:true,image:{}};
  const renderer={initTexture(t){assert.equal(t,map);seen.push('upload')},async compileAsync(car,camera,scene){seen.push('shaders')}};
  const car={traverse(fn){fn({visible:false,material:[{map},{normalMap:map},{map:{...map,isRenderTargetTexture:true}}]})}};
  const scene={updateMatrixWorld(){}};
  await prepareCar(renderer,scene,{},car,{async prepare(){await Promise.resolve();seen.push('atlas')}});
  assert.deepEqual(seen,['atlas','upload','shaders']);
});
test('pad feels the deployment, latch, ignition, pressure and landing, stops on mute',()=>{
  const calls=[],pad={index:0,vibrationActuator:{playEffect(name,m){calls.push(m)},reset(){calls.push(null)}}};
  const rumble=new EventRumble(),car={deploy:0,air:false};
  const tick=(t,patch,gain=.5)=>rumble.update(pad,Object.assign(car,patch),t,gain);
  tick(0,{});tick(10,{deploy:.2});tick(20,{deploy:1});tick(80,{});tick(150,{air:true});
  tick(220,{thrust:1});tick(300,{depth:25,turbulence:.5});tick(390,{air:false});tick(460,{},0);
  assert.equal(calls.length,7);
  assert.ok(calls[0].weakMagnitude>0&&calls[1].strongMagnitude>0);
  assert.ok(calls[5].strongMagnitude>calls[4].strongMagnitude);
  assert.ok(calls.slice(0,6).every(m=>m.strongMagnitude<=.5&&m.weakMagnitude<=.5));
  assert.equal(calls[6],null);
  rumble.update({},car,600,.5);
});
