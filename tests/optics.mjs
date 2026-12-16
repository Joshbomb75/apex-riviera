import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createTemporal} from '../src/temporal.js';
import {createOptics} from '../src/optics.js';
import {VisorState} from '../src/visor.js';

function rig(){
  const camera=new T.PerspectiveCamera(62,16/9,.064,4500);
  const model=new T.Group();
  model.position.set(0,0,-8);
  const player={s:0,x:0,speed:75,draft:.52};
  const race={time:0,cars:[player],surface:{rain:1}};
  const dt=1/60;
  const frame={camera,models:[model],race,t:0,dt,quality:2,cockpit:true};
  const settings={wet:true,quality:2,taa:true,tear:0};
  const tick=()=>{
    frame.t+=dt;
    frame.race.time+=dt;
    player.s+=player.speed*dt;
    camera.updateMatrixWorld();
  };
  return {camera,model,frame,settings,tick};
}

// Capture actual Three targets, uniforms and drawables, without needing a GPU.
function effects(){
  const {camera,frame,settings,tick}=rig();
  const scene=new T.Scene(),resources=new Set();
  const renderer={
    extensions:{has:()=>true},
    setRenderTarget(target){if(target)resources.add(target)},
    render(mesh){
      if(mesh.isMesh){resources.add(mesh.material);resources.add(mesh.geometry)}
    }
  };
  const optics=createOptics(renderer);
  Object.assign(settings,{quality:3,preset:8,wet:false});
  optics.resize(3,3840,2160);
  function draw(){
    tick();
    optics.render(scene,camera,frame.dt,settings,'drive',0,frame);
  }
  draw();
  return {optics,draw,resources,settings};
}

test('switching Ultra+ directly to Low releases the transport image before another frame',()=>{
  const {optics,draw,resources}=effects();
  const image=[...resources].find(x=>x.width===1920&&x.height===1080);
  const composite=[...resources].find(x=>x.uniforms?.transport);
  const transport=[...resources].find(x=>x.uniforms?.traceReflections);
  let releases=0;
  image.addEventListener('dispose',()=>releases++);
  assert.equal(composite.uniforms.transport.value,image.texture);
  optics.resize(0,1350,760);
  assert.equal(releases,1);
  assert.deepEqual([image.width,image.height],[1,1]);
  assert.equal(composite.uniforms.transport.value,null);
  assert.equal(transport.uniforms.src.value,null);
  assert.equal(transport.uniforms.sunShadows.value,null);
  optics.resize(3,3840,2160);
  draw();
  assert.deepEqual([image.width,image.height],[1920,1080]);
  assert.equal(composite.uniforms.transport.value,image.texture);
  optics.dispose();
});

test('leaving the circuit releases every drawn post-processing resource exactly once',()=>{
  const {optics,draw,settings,resources}=effects();
  draw(); // swap the history and exposure buffers
  settings.wet=true;
  for(let i=0;i<30;i++)draw();
  settings.tear++;
  draw();
  const released=new Map();
  for(const item of resources)item.addEventListener('dispose',()=>released.set(item,(released.get(item)||0)+1));
  optics.dispose();
  optics.dispose();
  for(const item of resources)assert.equal(released.get(item),1,item.type||item.constructor.name);
});

test('subpixel sampling preserves the mirror projection and rejects cuts, pauses and scene changes',()=>{
  const {frame,settings,camera,tick}=rig();
  const src=new T.WebGLRenderTarget(1920,1080);
  const temporal=createTemporal(src,uniforms=>({uniforms}));
  const quad={};
  const capture=(tag='drive0')=>{
    const original=camera.projectionMatrix.clone();
    const cut=temporal.begin(camera,frame,settings,tag);
    const jitter=temporal.motion.jitter.value.clone();
    const result=temporal.finish(camera,{setRenderTarget(){},render(){}},quad,{});
    assert.ok(camera.projectionMatrix.equals(original));
    return {cut,jitter,result};
  };
  tick();
  const first=capture();
  assert.ok(first.cut&&first.jitter.length()===0);
  assert.equal(quad.material.uniforms.trust.value,0);
  const total=new T.Vector2();
  for(let i=0;i<8;i++){
    tick();
    const {cut,jitter,result}=capture();
    assert.equal(cut,false);
    assert.ok(jitter.length()>0&&Math.abs(jitter.y)<.5/1080);
    assert.notEqual(result.texture,quad.material.uniforms.history.value);
    total.add(jitter);
  }
  assert.ok(total.length()<1e-9);
  assert.equal(capture('rear').cut,true);
  frame.t-=1;
  assert.equal(capture('rear').cut,true);
  frame.race={...frame.race};
  assert.equal(capture('rear').cut,true);
  frame.dt=0;
  assert.equal(capture().result,src);
  frame.dt=1/60;
  settings.taa=false;
  assert.equal(capture().result,src);
  settings.taa=true;
  assert.equal(capture().jitter.length(),0);
  temporal.reset();
  assert.equal(capture().cut,true);
});

test('moving-car reprojection keeps a matched-speed rival stable as roadside pixels move',()=>{
  const {camera,frame,model,settings,tick}=rig();
  const src=new T.WebGLRenderTarget(800,450);
  const temporal=createTemporal(src,uniforms=>({uniforms}));
  tick();
  const before=new T.Vector3(.7,.5,-7).project(camera);
  temporal.begin(camera,frame,settings,'drive0');
  temporal.finish(camera,{setRenderTarget(){},render(){}},{},{});
  camera.position.z=-1;
  model.position.z-=1;
  tick();
  temporal.begin(camera,frame,settings,'drive0');
  const u=temporal.motion;
  assert.equal(u.bodies.value,1);
  const eye=new T.Vector3(.7,.5,-7);
  const car=eye.clone().applyMatrix4(u.eyeToBody.value[0]).applyMatrix4(u.oldProjection.value[0]);
  const world=eye.clone().applyMatrix4(u.reproject.value);
  assert.ok(before.distanceTo(car)<1e-8);
  assert.ok(Math.abs(world.x-car.x)>.004);
});

test('visor debris and rain respond to running distance, rain intensity and tear-offs',()=>{
  const {frame,settings,tick}=rig();
  const visor=new VisorState(),dry=new VisorState();
  for(let i=0;i<150;i++){
    tick();
    visor.update(frame,settings);
    dry.update(frame,{wet:false});
  }
  assert.ok(visor.grime>1&&visor.grime<dry.grime);
  assert.ok(visor.water.count>0&&dry.water.count===0);
  settings.tear++;
  tick();
  visor.update(frame,settings);
  assert.equal(visor.water.count,0);
  assert.equal(visor.grime,0);
  assert.equal(visor.peel,1);
  for(let i=0;i<120;i++){
    tick();
    visor.update(frame,settings);
  }
  assert.equal(visor.peel,0);
  assert.ok(visor.water.count>0&&visor.grime>1);
});
