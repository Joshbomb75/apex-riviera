import test from 'node:test';
import assert from 'node:assert/strict';
import {createPreviewCar} from '../src/previewCar.js';
import {blendSeconds as blend} from '../src/menuBlend.js';

const half=blend/2,quarter=blend/4;

const settings={chassis:1,livery:3,quality:0,wet:true};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);

// Only substitute the texture painter. Exercise the full race models,
// including the canopy, wing rails, suspension and rotating wheel covers.
function buildCar(t){
  const before={document:globalThis.document,Path2D:globalThis.Path2D};
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  globalThis.document={createElement(){
    const canvas={};
    const ctx=new Proxy({canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h)},
      {get:(o,k)=>k in o?o[k]:()=>ctx});
    canvas.getContext=()=>ctx;
    return canvas;
  }};
  globalThis.Path2D=class{};
  t.after(()=>{
    for(const [key,value] of Object.entries(before)){
      if(value===undefined)delete globalThis[key];
      else globalThis[key]=value;
    }
  });
  return createPreviewCar(settings);
}

test('Preparing hidden bodies leaves Home parked and a flying circuit change keeps the wings open',t=>{
  const car=buildCar(t);
  const road=car.update('azur','wet',0,0);
  const paint=road.children.find(item=>item.material?.isMeshPhysicalMaterial).material;
  const previous=car.snapshot(),roughness=paint.roughness;
  const jet=car.prepare('canyon');
  assert.equal(car.prepare('fjord'),jet);
  car.prepare('orbit');
  car.prepare('dive');
  assert.deepEqual(car.snapshot(),previous);
  assert.equal(paint.roughness,roughness);
  assert.deepEqual(car.root.children.filter(m=>m.visible),[road]);
  const height=road.position.y;
  const roll=road.rotation.z;
  assert.equal(car.update('canyon','day',0,0),jet);
  near(jet.position.y,height);
  near(jet.rotation.z,roll);
  car.update('canyon','day',half,half);
  const halfOpen=jet.userData.wingMotion[21];
  const midHeight=jet.position.y;
  assert.ok(midHeight>height);
  car.update('canyon','day',blend,half);
  const span=jet.userData.wingMotion[21];
  assert.ok(span>halfOpen);
  assert.ok(jet.position.y>midHeight&&jet.rotation.z<-.07);
  assert.equal(car.update('fjord','wet',blend+.03,.03),jet);
  near(jet.userData.wingMotion[21],span);
  assert.equal(car.snapshot().open,1);
  assert.equal(car.update('summit','golden',2*blend+.03,blend),road);
  near(road.position.y,height);
  near(road.rotation.z,roll);
  near(car.snapshot().spin,0);

  car.update('canyon','day',2,.09);
  assert.equal(car.settled,false);
  car.restore(false);
  const dry=jet.children.find(item=>item.material?.isMeshPhysicalMaterial).material;
  car.park();
  assert.ok(dry.roughness>roughness);
  assert.equal(car.settled,true);
  assert.ok(car.root.children.every(m=>!m.visible));
  assert.equal(car.update('azur','wet',3,.01),road);
  near(road.position.y,height);
  near(road.rotation.z,roll);
});

test('A direct jump from the live grid keeps one silhouette until the road recedes',t=>{
  for(const id of ['canyon','orbit','dive']){
    const car=buildCar(t);
    const road=car.update('azur','wet',0,0);
    const special=car.update(id,'day',half,half,false,.55);
    near(special.position.y,road.position.y);
    near(special.rotation.x,0);
    near(special.rotation.z,0);
    const open=car.snapshot().open;
    assert.ok(open>0&&open<1);
    car.update(id,'day',blend,half);
    assert.ok(Math.abs(special.position.y-road.position.y)>.01);
    const back=car.update('azur','wet',1.5*blend,half,false,.5);
    assert.ok(Math.abs(back.position.y-road.position.y)<.001);
    assert.ok(Math.abs(back.rotation.z)<.001);
  }
});

test('A single airborne car folds and opens its real mechanisms within the scenery blend',t=>{
  const car=buildCar(t);
  const flight=car.update('fjord','day',0);
  const span=flight.userData.wingMotion[21];
  assert.equal(car.update('orbit','station',quarter,quarter),flight);
  assert.ok(flight.userData.wingMotion[21]<span);
  const orbit=car.update('orbit','station',half,quarter);
  assert.ok(orbit.position.y>.08);
  const pod=orbit.getObjectByName('Orbital nacelle');
  assert.ok(pod&&!flight.visible);
  car.update('orbit','station',3*quarter,quarter);
  const partial=Math.abs(pod.position.x);
  car.update('orbit','station',blend,quarter);
  assert.ok(partial>.776&&partial<Math.abs(pod.position.x));
  const dive=car.update('dive','day',7*quarter,3*quarter);
  const pump=dive.getObjectByName('Starboard waterjet');
  const wake=dive.getObjectByName('Waterjet wake');
  const reach=pump.position.x;
  assert.ok(reach>.647&&!wake.visible);
  car.update('dive','day',2*blend,quarter);
  assert.ok(pump.position.x>reach&&wake.visible);
  assert.ok(dive.position.y<.01&&dive.rotation.x<0);
  assert.deepEqual(car.root.children.filter(m=>m.visible),[dive]);
});

test('Fast reversals steer from the visible pose and a Garage edit inherits that pose only',t=>{
  const car=buildCar(t);
  let time=1;
  for(const course of ['canyon','orbit','canyon','dive','orbit','azur','dive','fjord']){
    const model=car.update(course,'day',time+=.10,.10);
    assert.deepEqual(car.root.children.filter(m=>m.visible),[model]);
    const {open}=car.snapshot();
    assert.ok(open>=0&&open<=1);
  }
  const state=car.snapshot();
  assert.ok(state.phase>0&&state.phase<1);
  const edited=createPreviewCar({...settings,chassis:2,livery:4},car);
  assert.deepEqual(edited.snapshot(),state);
  const changed=edited.update('fjord','day',time+.04,.04);
  assert.deepEqual(car.snapshot(),state);
  const original=car.update('fjord','day',time+.04,.04);
  assert.notEqual(changed,original);
  assert.match(changed.name,/RX-8/);
  assert.equal(changed.userData.livery,'Vermilion');
  assert.deepEqual(edited.snapshot(),car.snapshot());
  assert.deepEqual(changed.position,original.position);
  assert.ok(changed.rotation.equals(original.rotation));
  const last=edited.update('orbit','station',time+.04+blend,blend);
  assert.ok(last.getObjectByName('Orbital flight kit').visible);
  assert.equal(edited.snapshot().open,1);
});

test('Reduced motion displays the selected configuration immediately and holds it still',t=>{
  const car=buildCar(t);
  car.update('summit','wet',0,0);
  for(const id of ['canyon','orbit','dive','dune']){
    const model=car.update(id,'day',12,.001,true);
    const pose=model.matrix.clone().compose(model.position,model.quaternion,model.scale);
    assert.equal(car.snapshot().open,id==='dune'?0:1);
    assert.equal(car.update(id,'day',149,.1,true),model);
    model.updateMatrix();
    assert.ok(model.matrix.equals(pose));
    near(car.snapshot().spin,0);
  }
});
