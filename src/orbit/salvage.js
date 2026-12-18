// Scraps of heat shield foil and two spinning spent adapter rings drift
// outside the flight corridor. Absolute time makes the motion seekable.
import * as T from 'three'
import {fittings} from '../fittings.js'
import {sample,reference} from './course.js'

const {cos,sin,PI}=Math
// The debris travels up to 109 m along each rail and 265 m sideways.
// Keep clear of the narrow gap where the return folds back on itself.
const clusters=[[687,-1],[1060,-1],[1710,1],[1840,-1],[2490,-1],[3000,1],[4036,-1]]
export function driftPose(i,t){
  const [centre,side]=clusters[i%clusters.length]
  const seed=i*2.3999, phase=t*(.028+.017*cos(seed))+seed
  const s=centre+42*sin(phase)+67*cos(seed*3.3)
  const p=sample(s)
  const offset=side*(216+34*sin(seed*1.7)+15*cos(phase))
  const x=p.x+cos(p.yaw)*offset,z=p.z-sin(p.yaw)*offset
  const y=reference(s).y-53+62*sin(3.07*seed)+11*sin(phase)
  return {x,y,z,yaw:p.yaw+phase,pitch:seed+.171*t,roll:phase*3.15}
}

function ring(){
  const {add,box,finish}=fittings()
  const grey=0xc8cbd1,metal=0x677490,foil=0xe8a548
  for(const z of [-.73,.73]){
    add(new T.TorusGeometry(4.2,.18,8,56).translate(0,0,z),grey)
    add(new T.TorusGeometry(3.75,.08,6,56).translate(0,0,z),metal)
  }
  for(let i=0;i<36;i++){
    const a=2*PI*i/36
    add(new T.BoxGeometry(.19,.27,1.44).translate(4,0,0).rotateZ(a),metal)
    if(i%6===0)add(new T.BoxGeometry(.62,1.62,1.91).translate(4.12,0,0).rotateZ(a),foil)
    else if(i%3===0)add(new T.BoxGeometry(.78,.33,1.56).translate(4.23,0,0).rotateZ(a),grey)
  }
  box(0,4.46,0,2.7,.74,1.3,metal)
  return finish()
}

function foil(){
  const geo=new T.PlaneGeometry(1,1,6,3)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)
    p.setXYZ(i,x*(1+.17*sin(i*12.73)),y*(1+.19*cos(i*3.31)),.046*sin(i*4.91)+x*y*.6)
  }
  geo.computeVertexNormals()
  return geo
}

export function salvage(scene,quality,ultra){
  const amount=ultra?119: [21,42,63,91][quality]??42
  const pieces=new T.InstancedMesh(foil(),new T.MeshStandardMaterial({
    metalness:.61,roughness:.28,side:T.DoubleSide,flatShading:true
  }),amount)
  pieces.name='Tumbling insulation'
  pieces.frustumCulled=false
  const collar=new T.InstancedMesh(ring(),new T.MeshStandardMaterial({
    vertexColors:true,metalness:.56,roughness:.42
  }),2)
  collar.name='Spent adapters'
  collar.frustumCulled=false
  scene.add(pieces,collar)
  const obj=new T.Object3D(),tone=new T.Color()
  for(let i=0;i<amount;i++)pieces.setColorAt(i,tone.setHex(i%3?0xb4c9de:0xe8ae55))
  return t=>{
    for(let i=0;i<amount+2;i++){
      const adapter=i>=amount,index=adapter?(i===amount?2:5):i+8
      const p=driftPose(index,t)
      obj.position.set(p.x,p.y,p.z)
      obj.rotation.set(p.pitch,p.yaw,p.roll,'YXZ')
      if(adapter)obj.scale.setScalar(1.67)
      else{
        const r=.64+.69*(1+cos(i*16.23))
        obj.scale.set(r,r*.59,1)
      }
      obj.updateMatrix()
      if(adapter)collar.setMatrixAt(i-amount,obj.matrix)
      else pieces.setMatrixAt(i,obj.matrix)
    }
    pieces.instanceMatrix.needsUpdate=collar.instanceMatrix.needsUpdate=true
  }
}
