import assert from 'node:assert/strict';
import test from 'node:test';
import {Box3, Group, Vector3} from 'three';
import {createWings} from '../src/flight/wings.js';

function kit(){
  const car=new Group(),body=new Group();
  car.add(body);
  const pose=createWings(car);
  assert.equal(car.children.length,2);
  assert.equal(car.children[0],body);
  const root=car.children[1];
  const part=name=>root.getObjectByName(name);
  function seek(...args){
    pose(...args);
    car.updateMatrixWorld(true);
  }
  // Sprite glow and hydraulic cylinders are not part of the lifting surfaces.
  function bounds(){
    const box=new Box3(),point=new Vector3();
    root.traverse(o=>{
      if(!o.isMesh||o.isInstancedMesh)return;
      const xyz=o.geometry.attributes.position;
      for(let i=0;i<xyz.count;i++)box.expandByPoint(point.fromBufferAttribute(xyz,i).applyMatrix4(o.matrixWorld));
    });
    return box;
  }
  return {root,part,seek,bounds};
}

test('flight kit begins inside the car and opens to a symmetric 9.2 m span',()=>{
  const {root,part,seek,bounds}=kit();
  seek(-1);
  assert.equal(root.visible,false);
  const closed=bounds();
  assert.ok(closed.min.x> -1.06&&closed.max.x<1.06&&closed.min.y>.10&&closed.max.y<.75);
  seek(2);
  assert.equal(root.visible,true);
  const open=bounds();
  assert.ok(Math.abs(open.min.x+open.max.x)<1e-5);
  assert.ok(Math.abs(open.max.x-open.min.x-9.2)<.18);
  const tip=part('Port position lights').localToWorld(new Vector3(.423,0,.161));
  assert.ok(tip.y>1.3&&tip.z>.94&&tip.z<1.12&&tip.x< -4.5);
  assert.equal(part('Lift hydraulics').count,30);
});

test('both sets of sleeves keep their overlap and fold around the moving knuckle',()=>{
  const {seek,part}=kit();
  for(let i=0;i<=100;i++){
    seek(i/100,.4,i*.026);
    for(const side of ['Port','Starboard']){
      const x=n=>part(side+' sleeve '+n).position.x;
      assert.ok(x(2)>=0&&x(2)<.445);
      assert.ok(x(3)>x(2)&&x(3)-x(2)<.460);
      assert.ok(x(5)>=0&&x(5)<.458);
      assert.ok(x(6)>x(5)&&x(6)-x(5)<.450);
      const hinge=part(side+' fold hinge');
      assert.ok(Math.abs(hinge.position.x-x(3)-.495)<1e-6);
      const tip=part(side+' winglet hinge');
      assert.ok(tip.position.x-x(6)<=.463);
      if(i===47)assert.ok(Math.abs(hinge.rotation.z-Math.PI/2)<.17);
    }
    assert.ok(part('Lift hydraulics').instanceMatrix.array.every(Number.isFinite));
  }
});

test('bank commands opposite flaperon corrections and seeking restores the exact pose',()=>{
  const {root,part,seek}=kit();
  function sample(bank){
    seek(1,bank,4.24);
    const matrices=[];
    root.traverse(o=>matrices.push(...o.matrixWorld.elements));
    return [...matrices,...part('Lift hydraulics').instanceMatrix.array];
  }
  const first=sample(.7);
  const port=part('Port flaperon 1'),starboard=part('Starboard flaperon 1');
  assert.ok(port.quaternion.x<0&&starboard.quaternion.x>0);
  sample(-.7);
  assert.ok(port.quaternion.x>0&&starboard.quaternion.x<0);
  seek(.163,0,15);
  seek(0);
  assert.deepEqual(sample(.7),first);
});

test('flush sidepod doors open before the rack lifts, return around the struts and stow cleanly',()=>{
  const car=new Group(),pose=createWings(car,{body:car});
  const part=name=>car.getObjectByName(name);
  function seek(p){
    pose(p,.37,7.2);
    car.updateMatrixWorld(true);
    const matrices=[];
    car.traverse(o=>matrices.push(...o.matrixWorld.elements));
    return matrices;
  }
  const road=seek(0);
  assert.equal(part('AX-27 flight kit').visible,false);
  for(const side of ['Port','Starboard']){
    const lid=part(side+' upper hatch');
    assert.ok(lid.visible&&lid.parent.visible&&lid.parent.parent.parent===car);
    assert.equal(lid.rotation.z,0);
  }
  const open=seek(.16);
  for(const side of ['Port','Starboard']){
    const lid=part(side+' upper hatch'),lower=part(side+' lower hatch');
    assert.ok(lid.rotation.z>1.6&&lower.rotation.z< -1.5);
    assert.ok(lid.position.z>.02&&lower.position.z>.02);
    const top=lid.localToWorld(new Vector3(.01,-.171,0));
    const bottom=lower.localToWorld(new Vector3(.01,.171,0));
    assert.ok(top.y>.56&&bottom.y<.23);
    assert.ok(Math.abs(top.x)>1&&Math.abs(bottom.x)>1);
    assert.ok(Math.sign(top.x)===(side==='Port'?-1:1));
    assert.equal(part(side+' carrier').position.y,.323);
  }
  seek(.33);
  assert.ok(part('Starboard carrier').position.x>1.17);
  seek(.55);
  assert.equal(part('Port upper hatch').rotation.z,0);
  assert.ok(part('Port carrier').position.y>.66);
  seek(1);
  assert.deepEqual(seek(.16),open);
  assert.deepEqual(seek(0),road);
});

test('locks wait for the fold and the two control surfaces respond independently under load',()=>{
  const {part,seek}=kit();
  const bolts=part('Port spar locks');
  seek(.701);
  assert.equal(bolts.position.x,-.135);
  seek(.744);
  assert.ok(bolts.position.x>-.11&&bolts.position.x<-.02);
  seek(.786);
  assert.ok(Math.abs(bolts.position.x)<1e-8);
  const inner=part('Starboard flaperon 1'),outer=part('Starboard flaperon 2');
  seek(1,0,0,{air:true,alpha:.2,brake:.2,aileron:0});
  assert.ok(inner.quaternion.x>outer.quaternion.x);
  seek(1,0,0,{air:true,alpha:0,brake:0,aileron:1});
  assert.ok(outer.quaternion.x>inner.quaternion.x);
  assert.ok(part('Port flaperon 2').quaternion.x<0);
  seek(.702);
  assert.equal(bolts.position.x,-.135);
});

test('folded wing, crosshead and lamp rail fit behind the lip of the real sidepod well',()=>{
  const car=new Group(),pose=createWings(car,{body:car});
  const rack=car.getObjectByName('Starboard rack');
  pose(0);
  car.updateMatrixWorld(true);
  const box=new Box3(),vertex=new Vector3();
  rack.traverse(o=>{
    if(!o.isMesh)return;
    const a=o.geometry.attributes.position;
    for(let j=0;j<a.count;j++)box.expandByPoint(vertex.fromBufferAttribute(a,j).applyMatrix4(o.matrixWorld));
  });
  // Actual cavity behind the door skins, between the back rib and rim.
  // The housing and deck are separate from the retractable assembly.
  assert.ok(box.min.x>.389&&box.max.x<.985);
  assert.ok(box.min.y>.23&&box.max.y<.596);
  assert.ok(box.min.z>-.26&&box.max.z<1.128);
  // Through the rim, every moving skin clears both hinge shafts. The
  // riser must be outside the swept volume before gaining any height.
  const carrier=rack.getObjectByName('Starboard carrier');
  const panel=car.getObjectByName('Starboard root panel');
  const left=car.getObjectByName('Starboard lower hatch');
  const right=car.getObjectByName('Starboard upper hatch');
  const point=new Vector3();
  let samples=0;
  for(let i=0;i<=120;i++){
    const p=i/120;
    pose(p);
    car.updateMatrixWorld(true);
    if(carrier.position.y>.323)assert.ok(carrier.position.x>1.20);
    if(panel.rotation.z<0)assert.ok(carrier.position.x>1.63);
    for(const lid of [left,right]){
      assert.equal(lid.position.x,.989);
      assert.equal(Math.abs(lid.position.y),.198);
      assert.ok(lid.position.z>=0&&lid.position.z<=.022);
    }
    if(p>.34)continue;
    carrier.traverse(o=>{
      if(!o.isMesh)return;
      const a=o.geometry.attributes.position;
      for(let j=0;j<a.count;j++){
        point.fromBufferAttribute(a,j).applyMatrix4(o.matrixWorld);
        if(point.x<.987||point.x>1.20)continue;
        samples++;
        assert.ok(point.y>.238&&point.y<.59);
        assert.ok(point.z>-.26&&point.z<1.128);
        assert.ok(right.rotation.z>1.55&&left.rotation.z< -1.52);
      }
    });
  }
  assert.ok(samples>10000);
});

test('drawer keeps positive engagement and movable flaps wait until their heels are clear',()=>{
  const {part,seek}=kit();
  const runners=[0,1,2].map(j=>part('Port transfer ram '+j)).concat(part('Port crosshead'));
  const flap=part('Port flaperon 1'),tip=part('Port winglet hinge');
  for(let i=0;i<=200;i++){
    seek(i/200);
    for(let j=1;j<4;j++)assert.ok(runners[j-1].position.x+.488-runners[j].position.x>.08);
    if(Math.abs(flap.quaternion.x)>1e-5){
      assert.ok(part('Port sleeve 5').position.x+.09*.45>.458);
      assert.ok(part('Port sleeve 6').position.x+.09*.462>part('Port sleeve 5').position.x+.45);
    }
    if(tip.rotation.z>0)assert.ok(tip.position.x>=part('Port sleeve 6').position.x+.462-1e-6);
  }
});
