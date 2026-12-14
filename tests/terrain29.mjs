import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,ShaderLib} from 'three'
import {flightCourse} from '../src/flight/course.js'
import {createCanyon} from '../src/flight/canyon.js'
import {createFjord} from '../src/flight/fjord.js'

test('Canyon tributaries split at the lip, clear the gates and reach the river on both banks',()=>{
  const scene=new Scene()
  const update=createCanyon(scene,{course:true,quality:3})
  const falls=scene.getObjectByName('Hanging falls')
  const spray=scene.getObjectByName('Plunge pool spray')
  const {position,color}=falls.geometry.attributes
  const banks=[new Map(),new Map()]
  const {gates,launch}=flightCourse('canyon')
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const bank=banks[Number(x>0)],id=color.getY(i)
    const stream=bank.get(id)??{min:Infinity,max:-Infinity}
    stream.min=Math.min(stream.min,y)
    stream.max=Math.max(stream.max,y)
    bank.set(id,stream)
    for(const gate of gates){
      if(Math.abs(z-(launch-gate.s))<2)
        assert.ok(Math.hypot(x-gate.x,y-gate.y)>gate.radius+3)
    }
  }
  for(const bank of banks){
    assert.ok(bank.size>=6)
    for(const stream of bank.values()){
      assert.ok(stream.min<=-105)
      assert.ok(stream.max>35)
    }
  }
  for(const time of [11.52,4.08,11.52]){
    update(time)
    assert.equal(falls.material.uniforms.clock.value,time)
    assert.equal(spray.material.uniforms.clock.value,time)
  }
})

test('Frostfjord uses one static coast atlas and only moves loose pack ice',()=>{
  const scene=new Scene()
  const update=createFjord(scene,flightCourse('fjord'),{wet:false,quality:3,preset:8})
  const water=scene.getObjectByName('Frostfjord sound')
  const shader={...ShaderLib.basic,uniforms:{}}
  water.material.onBeforeCompile(shader)
  const atlas=shader.uniforms.foam.value.image
  const {width,height,data}=atlas
  assert.equal(data.length,width*height*4)
  const pixel=(x,z)=>4*(Math.floor((x+600)/2)+Math.floor((z+1240)/2)*width)
  const stone=pixel(138,-249)
  assert.equal(data[stone],255)
  assert.ok(Math.abs(data[stone+1]*384/255-(125+46))<2)
  assert.equal(data[stone+2],0)
  const {position,block}=scene.getObjectByName('Calving shelf').geometry.attributes
  let loose=0,fixed=0,ice=0
  for(let i=0;i<block.count;i++){
    const x=block.getX(i),z=block.getY(i)
    if(block.getZ(i)){
      loose++
      assert.equal(block.getW(i),1)
      assert.ok(position.getY(i)<-22)
    }else if(block.getW(i)){
      fixed++
      if(data[pixel(x,z)+2])ice++
    }
  }
  assert.ok(loose>0&&ice>0&&fixed>=ice)
  update(18)
  update(8)
  assert.equal(shader.uniforms.t.value,8)
  assert.equal(atlas,shader.uniforms.foam.value.image)
})
