import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chassis, liveries, getChassis, getLivery } from '../src/constructor.js';
import { createCar, createHelmet } from '../src/car.js';
import { createWheel } from '../src/wheel.js';

test('garage retains default AX-27 and Papaya on old or invalid saves',()=>{
  for(const i of [undefined,-1,Infinity,1.5,'1',900]){
    assert.equal(getChassis(i).code,'AX-27');
    assert.equal(getLivery(i).primary,0xff5d0a);
  }
  assert.equal(chassis[0].drag,1);
  assert.equal(chassis[0].downforce,1);
  assert.ok(chassis[1].drag<1 && chassis[1].downforce<1);
  assert.ok(chassis[2].drag>1 && chassis[2].downforce>1);
  const colors=new Set(liveries.map(l=>l.primary));
  assert.equal(colors.size,liveries.length);
  for(const rival of [0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc,0xb254ff,0xfe2862])assert.ok(!colors.has(rival));
});

// Build actual Three meshes in Node. Only the texture painter is stubbed.
// Restore globals for the other suites running in this same process.
async function withCanvas(check){
  const labels=[];
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const gradient=()=>({addColorStop(){}});
  const document={createElement(){
    const canvas={};
    const ctx=new Proxy({
      canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h),
      createLinearGradient:gradient,createRadialGradient:gradient,
      fillText(text){labels.push(text);}
    },{get:(obj,k)=>obj[k]??(()=>{})});
    canvas.getContext=()=>ctx;
    return canvas;
  }};
  const before={document:globalThis.document,Path2D:globalThis.Path2D};
  Object.assign(globalThis,{document,Path2D:class{}});
  try{await check(labels);}
  finally{
    for(const [name,value] of Object.entries(before)){
      if(value===undefined)delete globalThis[name];
      else globalThis[name]=value;
    }
  }
}

test('distinct single-seater body meshes have a functional DRS flap and mirror pair',()=>withCanvas(()=>{
  const counts=new Set();
  for(const [index,frame] of chassis.entries()){
    const car=createCar(0,true,0,index,index);
    assert.ok(car.name.includes(frame.code));
    assert.equal(car.userData.livery,liveries[index].name);
    assert.equal(car.userData.mirrors.length,2);
    const paint=car.children.find(obj=>obj.material?.isMeshPhysicalMaterial);
    counts.add(paint.geometry.attributes.position.count);
    const flap=car.getObjectByName('DRS flap');
    assert.equal(flap.rotation.x,0);
    car.userData.update(.1,0,.05,{drs:true});
    const open=flap.rotation.x;
    assert.ok(open>0);
    car.userData.update(.1,0,.1,{drs:false});
    assert.ok(flap.rotation.x>0 && flap.rotation.x<open);
  }
  assert.equal(counts.size,chassis.length);
}));

test('rivals sharing a wheel geometry can change tyre compounds independently',()=>withCanvas(()=>{
  const a=createCar(0x0fe2c7,false,1,2,4);
  a.userData.update(0,0,1,{compound:'Soft'});
  const b=createCar(0xffb815,false,2,2,4);
  b.userData.update(0,0,1,{compound:'Hard'});
  assert.equal(a.name,'SORO AX-27 #91');
  const decal=c=>c.getObjectByName('FL upright').children[0].children.find(m=>m.material.alphaTest>0);
  assert.equal(decal(a).geometry,decal(b).geometry);
  assert.equal(decal(a).material.color.getHex(),0xff3749);
  assert.equal(decal(b).material.color.getHex(),0xf8fafc);
  b.userData.update(0,0,2,{compound:'Wet'});
  assert.equal(decal(b).material.color.getHex(),0x5dbdff);
  assert.equal(decal(a).material.color.getHex(),0xff3749);
}));

test('service takes all four tyres off the uprights and refits the selected compound',()=>withCanvas(()=>{
  const car=createCar(0xffb815,false,2);
  const hubs=['FL','FR','RL','RR'].map(name=>car.getObjectByName(name+' upright'));
  const pit={pitPhase:'service',compound:'Soft',replacement:'Hard',serviceLeft:1.25};
  car.userData.update(0,0,1,pit);
  for(const hub of hubs){
    const wheel=hub.children[0];
    assert.ok(wheel.position.x*Math.sign(hub.position.x)>.30);
    assert.equal(wheel.children.find(m=>m.material.alphaTest>0).material.color.getHex(),0xf8fafc);
  }
  car.userData.update(0,0,2,{...pit,serviceLeft:.2});
  for(const hub of hubs)assert.equal(hub.children[0].position.length(),0);
}));

test('cockpit supports telemetry without race fields and prioritizes pit instructions',()=>withCanvas(async labels=>{
  const column=createWheel(2);
  createHelmet(2).userData.update({},1/60);
  assert.ok(labels.includes('ERS 100%'));
  assert.ok(labels.includes('DRS'));
  await delay(40); // live dash updates at 32 ms
  column.userData.update(0,0,1,.3,1,{energy:.42,deploying:true,drs:true,
    pitPhase:'service',serviceLeft:2.7,limiter:true},1);
  assert.ok(labels.includes('PWR 42%'));
  assert.ok(labels.includes('STOP 2.7 s'));
  assert.ok(!labels.includes('LIMITER'));
}));
