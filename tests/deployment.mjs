import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareCar} from '../src/flight/prepare.js';
import {EventRumble} from '../src/flight/rumble.js';
import {retireCanvas} from '../src/recovery.js';

test('hidden hardware is prepared once and only after the orbital atlas is ready',async()=>{
  const seen=[],map={isTexture:true,image:{}};
  const renderer={info:{programs:[]},getContext:()=>({isContextLost:()=>false}),extensions:{has:()=>true},
    initTexture(t){assert.equal(t,map);seen.push('upload')},compile(){seen.push('shaders')}};
  const car={traverse(fn){fn({visible:false,material:[{map},{normalMap:map},{map:{...map,isRenderTargetTexture:true}}]})}};
  const scene={updateMatrixWorld(){}};
  await prepareCar(renderer,scene,{},car,{async prepare(){await Promise.resolve();seen.push('atlas')}});
  assert.deepEqual(seen,['atlas','upload','shaders']);
});

test('deployment stops after an interrupted atlas load and restores the target on compile failure',async()=>{
  const screen={},optics={hdr:{}},car={traverse(){}};
  let target=screen,current=true;
  const renderer={info:{programs:[]},getContext:()=>({isContextLost:()=>false}),
    getRenderTarget:()=>target,setRenderTarget:t=>target=t,
    compile(){assert.equal(target,optics.hdr);throw Error('compile failed')}};
  const sky={async prepare(active){
    assert.equal(active(),true);
    await Promise.resolve();
    current=false;
    assert.equal(active(),false);
  }};
  const scene={updateMatrixWorld(){assert.ok(current)}};
  assert.equal(await prepareCar(renderer,scene,{},car,sky,{current:()=>current}),false);
  current=true;
  await assert.rejects(prepareCar(renderer,scene,{},car,null,{optics}),/compile failed/);
  assert.equal(target,screen);
});

test('a pending deployment never polls or resumes a lost, restored, retired or superseded scene',async t=>{
  const previous=globalThis.requestAnimationFrame;
  t.after(()=>{
    if(previous===undefined)delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame=previous;
  });
  for(const parallel of [true,false])for(const change of ['ready','lost','restored','retired','superseded']){
    const screen={},optics={hdr:{}},scene={updateMatrixWorld(){}},camera={},car={traverse(){}};
    let target=screen,frames=0,polls=0,compiled=0;
    const program={isReady(){polls++;return frames>0}};
    const gl={isContextLost:()=>frames>0&&change==='lost'};
    const renderer={domElement:{},getContext:()=>gl,info:{programs:[program]},
      extensions:{has:name=>parallel&&name==='KHR_parallel_shader_compile'},
      getRenderTarget:()=>target,setRenderTarget:t=>target=t,
      compile(model,view,stage){
        assert.equal(model,car);assert.equal(view,camera);assert.equal(stage,scene);
        assert.equal(target,optics.hdr);compiled++;
      }};
    globalThis.requestAnimationFrame=resume=>{
      assert.equal(target,screen);
      assert.equal(++frames,1);
      if(change==='restored')renderer.info={programs:[{isReady(){assert.fail('polled new context')}}]};
      if(change==='retired')retireCanvas(renderer.domElement);
      resume();
    };
    const current=()=>!frames||change!=='superseded';
    assert.equal(await prepareCar(renderer,scene,camera,car,null,{optics,current}),change==='ready',change);
    assert.deepEqual([compiled,frames,polls],[1,1,parallel?(change==='ready'?2:1):0],change);
    assert.equal(target,screen);
  }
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
