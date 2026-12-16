import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three'
import { createWheel } from '../src/wheel.js'
import { glovePanel } from '../src/glove.js'
import { headMotion } from '../src/helmet.js'
import { createCar } from '../src/car.js'

// Only the canvas painter is stubbed. Vertices, morph targets, controls,
// transforms and gear changes all use the actual game meshes.
function withPainter(check){
  const {document,Path2D}=globalThis
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  globalThis.document={createElement(){
    const canvas={}
    const ctx=new Proxy({canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h)},
      {get:(o,k)=>k in o?o[k]:()=>ctx})
    canvas.getContext=()=>ctx
    return canvas
  }}
  globalThis.Path2D=class{}
  try {check()} finally {
    if(document===undefined)delete globalThis.document
    else globalThis.document=document
    if(Path2D===undefined)delete globalThis.Path2D
    else globalThis.Path2D=Path2D
  }
}

test('thumb narrows into its distal pad and the five patterns retain outward faces under load',()=>{
  for(const name of ['thumb','index','middle','ring','little']){
    const {position,flex,normal,index}=glovePanel(name)
    assert.ok(position.every(Number.isFinite)&&flex.every(Number.isFinite))
    if(name==='thumb'){
      // Opposite edges of the last full-width ring, before the round cap.
      const ring=position.length/3-6*33
      const a=new Vector3().fromArray(position,ring*3)
      const b=new Vector3().fromArray(position,(ring+16)*3)
      assert.ok(a.distanceTo(b)>18&&a.distanceTo(b)<20)
    }
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
    for(const force of [0,.5,1]){
      const pose=position.map((v,i)=>v+force*flex[i])
      for(let i=0;i<index.length;i+=3){
        a.fromArray(pose,3*index[i])
        b.fromArray(pose,3*index[i+1]).sub(a)
        c.fromArray(pose,3*index[i+2]).sub(a)
        n.fromArray(normal,3*index[i+2])
        assert.ok(b.cross(c).dot(n)>0,name+' face folded during flexion')
      }
    }
  }
})

test('both index pads stay on the back of the moving paddle throughout a shift',()=>withPainter(()=>{
  const wheel=createWheel()
  const point=new Vector3(),inverse=new Matrix4()
  for(const side of [-1,1]){
    const prefix=side<0?'Left ':'Right '
    const paddle=wheel.getObjectByName(prefix+'paddle')
    const index=wheel.getObjectByName(prefix+'index')
    for(let j=0;j<=28;j++){
      wheel.userData.update(.07,203/3.6,5,.75,2,{shiftDirection:side,shiftTime:.14-.005*j},3)
      index.updateMatrix()
      paddle.updateMatrix()
      inverse.copy(paddle.matrix).invert()
      let back=-Infinity
      for(let i=0;i<index.geometry.attributes.position.count;i++){
        index.getVertexPosition(i,point).applyMatrix4(index.matrix).applyMatrix4(inverse)
        if(side*point.x<77&&Math.abs(point.y)<6)back=Math.max(back,point.z)
      }
      // The back face includes the one-millimetre bevel allowance.
      assert.ok(back<-1&&back>-1.15,'paddle gap '+(-1-back)+' mm')
    }
  }
}))

test('travel, hand pressure and left/right slip lamps reproduce a seek and respect camera motion',()=>withPainter(()=>{
  const wheel=createWheel()
  const lamps=wheel.getObjectByName('Brake and traction lamps')
  const frame=wheel.children[0]
  const load={latG:3.5,longG:-3,travel:[.042,-.02,0,0],lockup:.26}
  const tick=(c,time,motion=1)=>{
    wheel.userData.update(.03,144/3.6,4,.54,2,c,time,false,0,motion)
    return ['Left','Right'].flatMap(side=>['thumb','middle','ring','little'].map(finger=>
      wheel.getObjectByName(side+' '+finger).morphTargetInfluences[0]))
  }
  const pose=tick(load,1)
  assert.notEqual(pose[0],pose[4])
  assert.notEqual(pose[1],pose[2])
  assert.ok(lamps.instanceColor.getX(3)>.9&&lamps.instanceColor.getX(7)<.1)
  assert.ok(frame.position.x>0)
  tick({wheelspin:.51},2)
  assert.ok(lamps.instanceColor.getX(3)<.1&&lamps.instanceColor.getX(7)>.9)
  assert.deepEqual(tick(load,1),pose)
  tick(load,1,0)
  assert.equal(frame.position.x,0)
  assert.ok(frame.rotation.z===0)
  const kerb={speed:70,travel:[.03,-.03,0,0]}
  assert.notEqual(headMotion(kerb,.62),headMotion({speed:70},.62))
  assert.equal(headMotion({...kerb,air:true},.62),headMotion({speed:70,air:true},.62))
}))

test('carbon suspension link pivots track a bent upright even if steering and height stay fixed',()=>withPainter(()=>{
  const car=createCar(0,true)
  const links=car.getObjectByName('Carbon suspension links')
  assert.equal(links.count,24)
  const rest=links.instanceMatrix.array.slice()
  car.userData.update(0,0,1,{bent:[.4,0,0,0]})
  assert.notDeepEqual(links.instanceMatrix.array.slice(0,16),rest.slice(0,16))
  assert.deepEqual(links.instanceMatrix.array.slice(6*16),rest.slice(6*16))
  car.userData.update(0,0,0,{})
  assert.deepEqual(links.instanceMatrix.array,rest)
}))
