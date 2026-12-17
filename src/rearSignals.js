import * as THREE from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Rear-facing LED lenses and a soft, additive halo. Keep the two original
// draw calls per car. Only the textures are shared across the grid.
function lampBank(map,glow){
  const planes=[]
  for(const sign of [-1,1,0]){
    const w=sign?(glow?.42:.03):(glow?.69:.111)
    const h=glow?.61:sign?.238:.166
    const lens=new THREE.PlaneGeometry(w,h)
    const uv=lens.attributes.uv
    if(!glow)for(let i=0;i<uv.count;i++)
      uv.setXY(i,uv.getX(i)*(sign?1:4),uv.getY(i)*(sign?10:6))
    planes.push(lens.rotateX(sign?.111:0).translate(sign*.61,sign?.834:.346,
      (sign?2.662:2.528)+(glow?.009:0)))
  }
  const geometry=mergeGeometries(planes)
  geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(36),3)
    .setUsage(THREE.DynamicDrawUsage))
  const material=new THREE.MeshBasicMaterial({map,vertexColors:true,toneMapped:false})
  if(glow){
    material.transparent=true
    material.depthWrite=false
    material.blending=THREE.AdditiveBlending
  }
  const mesh=new THREE.Mesh(geometry,material)
  mesh.name=glow?'Rear lamp halos':'Rear lamp lenses'
  mesh.renderOrder=glow?1:0
  return mesh
}

// The hot core faces chase. Six tapered ribbons around the pipe keep
// the plume visible from the side. Use the halo material so the first
// shift needs no new shader.
function plume(material){
  const layers=[]
  function layer(plane,root,tip=root){
    const colors=new THREE.BufferAttribute(new Float32Array(12),3)
    for(let i=0;i<4;i++){
      const rgb=new THREE.Color(i%2?tip:root)
      colors.setXYZ(i,rgb.r,rgb.g,rgb.b)
    }
    plane.setAttribute('color',colors)
    layers.push(plane)
  }
  layer(new THREE.PlaneGeometry(.26,.26).translate(0,0,.004),0xa4ccff)
  layer(new THREE.PlaneGeometry(.34,.34).translate(0,0,.07),0xffb03e)
  layer(new THREE.PlaneGeometry(.28,.28).translate(0,0,.16),0xff6414)
  for(let i=0;i<6;i++){
    const length=.46+.06*Math.cos(i*2.6)
    const strip=new THREE.PlaneGeometry(length,.27)
    const {position,uv}=strip.attributes
    for(let k=0;k<4;k++){
      if(k%2)position.setY(k,.4*position.getY(k))
      else uv.setX(k,.37)
    }
    strip.translate(length/2,0,0).rotateY(-Math.PI/2).rotateZ(i*Math.PI/3)
    layer(strip,0xf7ae5a,0xff3806)
  }
  const mesh=new THREE.Mesh(mergeGeometries(layers),material)
  mesh.name='Exhaust flame'
  mesh.visible=false
  mesh.position.set(0,.633,2.443)
  mesh.renderOrder=1
  return mesh
}

export function rearSignals(car,cell,flare,id){
  const lenses=lampBank(cell,false),halos=lampBank(flare,true)
  const flame=plume(halos.material)
  car.add(lenses,halos,flame)
  const led=lenses.geometry.attributes.color,glow=halos.geometry.attributes.color
  let lastBrake,lastRain
  return (c,time,rain)=>{
    const brake=c?.brake>.05
    if(brake!==lastBrake||rain!==lastRain){
      led.array.fill(brake?4:.18,0,24)
      led.array.fill(rain?2.3:.45,24)
      led.needsUpdate=true
      for(let i=0;i<8;i++)glow.setXYZ(i,brake?2.9:.08,brake?.045:0,.001)
      glow.needsUpdate=true
      lastBrake=brake
      lastRain=rain
    }
    // Only the low central rain light pulses. Each car has its own phase.
    const intensity=rain?.85+.15*Math.sin(7*time+id*2.3):.12
    if(glow.getX(8)!==Math.fround(intensity)){
      for(let i=8;i<12;i++)glow.setXYZ(i,intensity,.012*intensity,.001*intensity)
      glow.needsUpdate=true
    }
    flame.visible=!!c?.exhaust
    if(flame.visible){
      const phase=time*93+id*3
      flame.scale.z=1+.23*Math.sin(phase)
      flame.rotation.x=-.085+.048*Math.sin(phase*.7)
    }
  }
}
