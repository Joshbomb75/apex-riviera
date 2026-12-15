import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createWings} from '../src/flight/wings.js';
import {createTemporal} from '../src/temporal.js';

function rig(){
  const camera=new T.PerspectiveCamera(52,16/9,.064,4500);
  const frame={race:{},models:[new T.Group(),new T.Group()],t:0,dt:1/60};
  const settings={quality:3,taa:true};
  const temporal=createTemporal(new T.WebGLRenderTarget(1280,720),uniforms=>({uniforms}));
  for(const [i,m] of frame.models.entries())m.position.set(2*i,0,-10-i*17);
  const pose=frame.models.map(model=>createWings(model));
  function capture(){
    frame.t+=frame.dt;
    camera.updateMatrixWorld();
    temporal.begin(camera,frame,settings,'chase');
    temporal.finish(camera,{setRenderTarget(){},render(){}},{},{});
    return temporal.motion;
  }
  return {frame,pose,capture};
}

test('moving hinge transforms agree with both port and starboard meshes throughout deployment',()=>{
  const {frame,pose,capture}=rig(),car=frame.models[0];
  for(const p of [.15,.3,.41,.48,.56,.6,.72,.88,.95,1]){
    pose[0](p,-.82,frame.t);
    car.updateMatrixWorld(true);
    const u=capture(),data=u.kit.value;
    const inverse=car.matrixWorld.clone().invert();
    for(const side of [-1,1])for(let station=0;station<7;station++){
      const mesh=car.getObjectByName((side===1?'Starboard':'Port')+' sleeve '+(station+1));
      const pivot=station===6?2:station<3?0:1;
      const r=pivot*4;
      const dx=[0,data[16],data[17],0,data[18],data[19],0][station];
      const dz=dx*(pivot===0?data[22]:data[23]);
      const dy=station===6?-data[15]:0;
      const packed=new T.Vector3(
        side*(data[r]+dx*data[r+2]-dy*data[r+3]),
        data[r+1]+dx*data[r+3]+dy*data[r+2],
        data[12+pivot]+dz);
      const actual=mesh.getWorldPosition(new T.Vector3()).applyMatrix4(inverse);
      assert.ok(packed.distanceTo(actual)<1e-6,'sleeve '+station+' at '+p);
    }
  }
});

test('motion uniforms retain previous wing poses per car through culling, cuts and folding',()=>{
  const {pose,capture,frame}=rig();
  pose[0](1);pose[1](.41);
  const u=capture(),a=u.kit.value;
  const other=a.slice(48,72);
  assert.deepEqual(other,a.slice(72,96));
  assert.ok(u.carEye.value[0].w>4.6**2);
  frame.models[0].visible=false;
  pose[1](.52);
  capture();
  assert.equal(u.bodies.value,1);
  assert.deepEqual(a.slice(24,48),other);
  assert.notDeepEqual(a.slice(0,24),other);
  frame.t+=5;
  pose[1](.93);
  capture();
  assert.deepEqual(a.slice(0,24),a.slice(24,48));
  pose[1](0);
  capture();
  assert.ok(u.carEye.value[0].w<4.6**2);
  pose[1](.24);
  capture();
  assert.deepEqual(a.slice(0,24),a.slice(24,48));
});

test('flaperon history follows the four actual hinge rotations through culling and cuts',()=>{
  const {frame,pose,capture}=rig();
  const flaps=['Port','Starboard'].flatMap(side=>[1,2].map(i=>
    frame.models[1].getObjectByName(side+' flaperon '+i)));
  pose[0](1);
  pose[1](1,.9,2,{air:true,aileron:1,alpha:.29});
  const previous=flaps.map(o=>o.quaternion.clone());
  const turn=capture().flapTurn.value;
  assert.deepEqual([...turn.slice(4,8)],[0,0,0,0]);
  frame.models[0].visible=false;
  pose[1](1,-1.2,2.04,{air:true,aileron:-1,alpha:.01});
  capture();
  for(const [i,flap] of flaps.entries()){
    const axis=new T.Vector3(1,0,.236).normalize();
    const delta=new T.Quaternion().setFromAxisAngle(axis,turn[i]);
    const restored=flap.quaternion.clone().multiply(delta);
    assert.ok(restored.angleTo(previous[i])<1e-6);
  }
  frame.t+=3;
  pose[1](1,.3);
  capture();
  assert.deepEqual([...turn.slice(0,4)],[0,0,0,0]);
});
