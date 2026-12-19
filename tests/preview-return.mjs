// Run with node --test tests/preview-return.test.js. Keep the actual picker,
// bodies and mechanisms. Replace only browser image/canvas and GPU I/O.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {circuitPreview} from '../src/circuitPreview.js';
import {setMenuMotion} from '../src/menuCamera.js';
import {blendSeconds} from '../src/menuBlend.js';

function picker(t,motion='full'){
  const frames=[],decodes=[];
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const browser={
    innerWidth:1280,innerHeight:720,requestIdleCallback:()=>1,cancelIdleCallback(){},
    Path2D:class{},Image:class{decode(){return new Promise((resolve,reject)=>decodes.push({resolve,reject}))}},
    document:{querySelector:()=>null,createElement(){
      const canvas={};
      const ctx=new Proxy({canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h)},
        {get:(o,k)=>k in o?o[k]:()=>ctx});
      canvas.getContext=()=>ctx;
      return canvas;
    }}
  };
  let preview;
  t.after(()=>{preview?.clear();setMenuMotion('system')});
  for(const [key,value] of Object.entries(browser)){
    const before=globalThis[key];
    globalThis[key]=value;
    t.after(()=>{if(before===undefined)delete globalThis[key];else globalThis[key]=before});
  }
  setMenuMotion(motion);
  const renderer={
    info:{reset(){}},domElement:{width:1280,height:720},copyFramebufferToTexture(){},
    render(scene){
      const cars=scene.children.flatMap(group=>group.children).filter(o=>o.visible&&o.userData.livery);
      assert.equal(cars.length,1);
      const [car]=cars;
      const kit=car.getObjectByName('Lift hydraulics')?'flight':
        car.getObjectByName('Orbital flight kit')?'orbit':car.getObjectByName('Pump yoke')?'dive':'road';
      frames.push({kit,span:car.userData.wingMotion?.[21],roll:car.rotation.z,height:car.position.y});
    }
  };
  preview=circuitPreview(renderer,new Scene(),{quality:0,chassis:1,livery:3,wet:false},()=>'azur-dry');
  const draw=(dt=1/60,home=false)=>preview.draw(2,dt,()=>frames.push({kit:'grid'}),home);
  async function finish(index=0,fail=false){
    if(fail)decodes[index].reject(Error('missing panorama'));
    else decodes[index].resolve();
    await new Promise(resolve=>setImmediate(resolve));
  }
  return {preview,draw,frames,finish,decodes};
}

for(const [id,lighting,kit,motion] of [
  ['canyon','day','flight','full'],['fjord','wet','flight','reduced'],
  ['orbit','station','orbit','full'],['dive','aurora','dive','full']
])test(id+' returns from a hidden grid with its complete kit on the first frame',async t=>{
  const {preview,draw,frames,finish}=picker(t,motion);
  // The swap preloads the return course. Home queues a warm pass, then
  // the hangar selects it and Back immediately selects the same circuit.
  const ready=preview.prepareReturn?.(id,lighting);
  if(!ready)preview.select(id,lighting);
  await finish();
  await ready;
  preview.warm(id,lighting);
  preview.select(id,lighting);
  const first=draw(0);
  preview.select(id,lighting);
  for(let i=0;i<20;i++)draw();
  assert.deepEqual(frames.map(f=>f.kit),Array(21).fill(kit));
  assert.equal(first,id+'-'+lighting);
  assert.ok(preview.offGrid);
  assert.deepEqual(frames[0],frames.at(-1));
  if(kit==='flight'){
    assert.ok(frames[0].span>0);
    assert.ok(frames[0].roll<-.06&&frames[0].height>.12);
  }
});

test('a late replacement stays off the hidden grid, then ordinary browsing still folds the wings',async t=>{
  const {preview,draw,frames,finish}=picker(t);
  const ready=preview.prepareReturn?.('canyon','day');
  if(!ready)preview.select('canyon','day');
  await finish();
  await ready;
  preview.select('canyon','wet');
  assert.equal(draw(0),null);
  assert.equal(draw(),null);
  assert.equal(frames.length,0);
  await finish(1);
  assert.equal(draw(),'canyon-wet');
  const full=frames[0].span;
  preview.select('summit','dry');
  await finish(2);
  assert.equal(draw(blendSeconds/2),'pending');
  assert.ok(frames.at(-1).span<full);
  assert.equal(draw(blendSeconds/2),'summit-dry');
  assert.equal(frames.at(-1).kit,'road');
  assert.equal(draw(blendSeconds,true),'azur-dry');
  assert.equal(frames.at(-1).kit,'grid');
  preview.select('canyon','wet');
  assert.equal(draw(blendSeconds/2),'pending');
  assert.equal(frames.at(-2).kit,'grid');
  assert.ok(frames.at(-1).span<full);
});

test('a failed decode retries, and a superseded flight cannot replace the selected course',async t=>{
  const {preview,draw,frames,finish}=picker(t);
  const ready=preview.prepareReturn('canyon','day');
  await finish(0,true);
  await ready;
  preview.select('canyon','day');
  assert.equal(draw(0),null);
  preview.select('orbit','station');
  await finish(1);
  assert.equal(draw(),null);
  await finish(2);
  assert.equal(draw(),'orbit-station');
  assert.deepEqual(frames.map(f=>f.kit),['orbit']);
});

test('a warm panorama is reused and a rapid return Home cancels a pending first pose',async t=>{
  const {preview,draw,frames,finish,decodes}=picker(t);
  preview.select('canyon','day');
  await finish();
  await preview.prepareReturn('canyon','day');
  assert.equal(decodes.length,1);
  assert.equal(draw(0),'canyon-day');
  assert.equal(frames[0].kit,'flight');
  preview.clear();
  const ready=preview.prepareReturn('fjord','wet');
  preview.select('fjord','wet');
  assert.equal(draw(0),null);
  assert.ok(preview.returning);
  assert.equal(draw(0,true),'azur-dry');
  assert.equal(preview.returning,false);
  await finish(1);
  await ready;
  preview.select('fjord','wet');
  assert.equal(draw(blendSeconds/2),'pending');
  assert.deepEqual(frames.map(f=>f.kit),['flight','grid','grid','flight']);
  assert.ok(frames.at(-1).span<frames[0].span);
});
