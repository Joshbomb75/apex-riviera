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
  assert.ok(closed.min.x>-.75&&closed.max.x<.75&&closed.min.y>.15&&closed.max.y<.59);
  seek(2);
  assert.equal(root.visible,true);
  const open=bounds();
  assert.ok(Math.abs(open.min.x+open.max.x)<1e-5);
  assert.ok(Math.abs(open.max.x-open.min.x-9.2)<.18);
  const tip=part('Port position lights').localToWorld(new Vector3(.42,0,.3));
  assert.ok(tip.y>1.3&&tip.z>1.4&&tip.x< -4.5);
  assert.equal(part('Lift hydraulics').count,30);
});

test('both sets of sleeves keep their overlap and fold around the moving knuckle',()=>{
  const {seek,part}=kit();
  for(let i=0;i<=100;i++){
    seek(i/100,.4,i*.026);
    for(const side of ['Port','Starboard']){
      const x=n=>part(side+' sleeve '+n).position.x;
      assert.ok(x(2)>=0&&x(2)<.715);
      assert.ok(x(3)>x(2)&&x(3)-x(2)<.691);
      assert.ok(x(5)>=0&&x(5)<.658);
      assert.ok(x(6)>x(5)&&x(6)-x(5)<.632);
      const hinge=part(side+' fold hinge');
      assert.ok(Math.abs(hinge.position.x-x(3)-.669)<1e-6);
      const tip=part(side+' winglet hinge');
      assert.ok(tip.position.x-x(6)<=.614);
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
