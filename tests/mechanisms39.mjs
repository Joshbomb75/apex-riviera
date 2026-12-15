import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {serviceLine} from '../src/service-lines.js';
import {createWings} from '../src/flight/wings.js';
import {createDiveKit} from '../src/dive/kit.js';
import {createOrbitalKit} from '../src/orbit/kit.js';
import {DiveRace} from '../src/dive/race.js';

function fittings(root,key){
  const list=[];
  root.traverse(part=>{if(part.userData[key])list.push(part)});
  return list;
}

test('Supply hoses keep both crimps fixed, conserve slack and stay in their raceways',()=>{
  for(const [start,end,y,slack,width] of [[.041,.373,.03,.007,.012],[-.06,-.422,.2455,.01,.0155],
    [.029,.445,.44,.0044,.0085]]){
    const arm=new T.Group();
    const set=serviceLine(arm,start,end,y,0,slack);
    const line=arm.children[0].geometry,points=line.attributes.position;
    const read=i=>new T.Vector3().fromBufferAttribute(points,i);
    const rest=points.array.slice();
    let min=Infinity,max=0;
    for(let s=0;s<=32;s++){
      set(Math.PI*s/16);
      assert.deepEqual(read(0).toArray(),Array.from(rest.slice(0,3)));
      assert.deepEqual(read(points.count-1).toArray(),Array.from(rest.slice(-3)));
      let length=0;
      for(let i=0;i<points.count;i++){
        const p=read(i);
        assert.ok(Math.abs(p.z)<width);
        assert.ok(Math.abs(p.y-y)<.005);
        if(i&&i%9===0)length+=p.distanceTo(read(i-9));
      }
      min=Math.min(min,length);
      max=Math.max(max,length);
    }
    assert.ok(max-min<.0001,'slack changed by '+(max-min)+' m');
    set(1.7);
    const bent=points.array.slice();
    set(.3);
    assert.notDeepEqual(points.array,bent);
    set(1.7);
    assert.deepEqual(points.array,bent);
  }
});

test('Wing hatch heads turn before rail translation and return flush after closure',()=>{
  const car=new T.Group(),deploy=createWings(car,{body:car});
  const top=car.getObjectByName('Starboard upper hatch');
  const face=()=>top.geometry.attributes.position.array.slice();
  const rest=face();
  deploy(.024);
  assert.notDeepEqual(face(),rest);
  assert.equal(car.getObjectByName('Starboard carrier').position.x,.425);
  deploy(1);
  assert.deepEqual(face(),rest);
  deploy(.2);
  deploy(0);
  assert.deepEqual(face(),rest);
  assert.equal(fittings(car,'serviceLine').length,4);
});

test('Earthrise engages sliding keys after the quarter turn, with deterministic gimbal shake',()=>{
  const car=new T.Group(),pose=createOrbitalKit(car,0x365998);
  const keys=fittings(car,'lockKeys');
  assert.equal(keys.length,2);
  const state={canopy:1,jetX:0,jetY:0,thrust:1,reverse:0,bank:0,alpha:0,pitch:0,climb:0};
  const ring=car.getObjectByName('Bayonet lock'),bell=car.getObjectByName('Vector bell');
  pose({...state,jets:.955},1);
  assert.equal(Math.abs(ring.rotation.z),Math.PI/2);
  assert.ok(keys.every(part=>part.position.z>.015));
  pose({...state,jets:1,air:true},1);
  assert.ok(keys.every(part=>part.position.z<-.015));
  const wave=bell.rotation.x;
  pose({...state,jets:1,air:true},1.02);
  assert.ok(bell.rotation.x!==wave);
  pose({...state,jets:1,air:true},1);
  assert.equal(bell.rotation.x,wave);
  assert.equal(fittings(car,'serviceLine').length,4);
});

test('Borealis seats the lock piston after the stay aligns, then reverses before folding',()=>{
  const car=new T.Group();
  for(const id of ['FL','FR','RL','RR']){
    const wheel=new T.Group();
    wheel.name=id+' upright';
    car.add(wheel);
  }
  const pose=createDiveKit(car,0xff5d0a),state=new DiveRace().player;
  const locks=fittings(car,'lockRam');
  assert.equal(locks.length,4);
  for(const jets of [0,.92,.975,1,.975,.92,0]){
    pose({...state,jets,canopy:1},1);
    for(const shaft of locks){
      assert.equal(Math.abs(shaft.position.z),jets===1?0:.024);
      if(jets>=.975)assert.equal(Math.abs(shaft.parent.rotation.y),Math.PI/2);
    }
  }
  assert.equal(fittings(car,'serviceLine').length,4);
});
