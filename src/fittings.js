import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Small articulated props share a draw per joint. Bake the hard surfaces
// with flat or smooth source normals and per-vertex colours in linear space.
export function fittings(){
  const pieces=[],axis=new T.Vector3(0,1,0)
  function add(geometry,color){
    const n=geometry.attributes.position.count,col=new T.Color(color)
    const rgb=new Float32Array(3*n)
    for(let i=0;i<n;i++)col.toArray(rgb,3*i)
    geometry.setAttribute('color',new T.BufferAttribute(rgb,3))
    pieces.push(geometry)
  }
  function box(x,y,z,w,h,l,color,tilt=0){
    add(new T.BoxGeometry(w,h,l).rotateX(tilt).translate(x,y,z),color)
  }
  function oval(x,y,z,w,h,l,color,tilt=0){
    add(new T.SphereGeometry(1,12,8).scale(w,h,l).rotateX(tilt).translate(x,y,z),color)
  }
  function pipe(from,to,rad,color,end=rad){
    const a=new T.Vector3(...from),b=new T.Vector3(...to),d=b.clone().sub(a)
    const shape=new T.CylinderGeometry(end,rad,d.length(),8)
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis,d.normalize()))
    add(shape.translate(...a.lerp(b,.5).toArray()),color)
  }
  function finish(){
    const merged=mergeGeometries(pieces)
    for(const part of pieces)part.dispose()
    pieces.length=0
    return merged
  }
  return {add,box,oval,pipe,finish}
}
