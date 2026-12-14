import * as T from 'three'
import {random} from './base.js'

// Periodic cell edges with jittered centres. The three channels store
// differently focused bands so red light can attenuate before blue in
// deeper ice. Generate once per stage, then warp two projections on GPU.
export function causticTexture(){
  const n=256,cells=8,rand=random(7304),data=new Uint8Array(n*n*4)
  const offsets=Array.from({length:cells*cells},()=>[.07+.86*rand(),.07+.86*rand()])
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x*cells/n,v=y*cells/n,i=Math.floor(u),j=Math.floor(v)
    let first=100,second=100
    for(let b=j-1;b<=j+1;b++)for(let a=i-1;a<=i+1;a++){
      const [dx,dy]=offsets[(a+cells)%cells+cells*((b+cells)%cells)]
      const d=(a+dx-u)**2+(b+dy-v)**2
      if(d<first){second=first;first=d}
      else if(d<second)second=d
    }
    const edge=Math.sqrt(second)-Math.sqrt(first)
    const k=(x+y*n)*4
    data[k]=255*Math.exp(-29*edge)
    data[k+1]=255*Math.exp(-14*edge)
    data[k+2]=255*Math.exp(-8*edge)
    data[k+3]=255
  }
  const map=new T.DataTexture(data,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// Project the same optical pattern across nearby opaque paint, fish and
// ice-gate metal. Keep the light in the scene at zero intensity on land,
// avoiding a mid-lap shader permutation or a separate shadow-map pass.
export function projector(scene,texture,night){
  const lamp=new T.SpotLight(0x8afffa,0,49,.68,.63,2)
  lamp.map=texture
  scene.add(lamp,lamp.target)
  return (t,car,immersion,depth)=>{
    const p=car.position
    lamp.intensity=immersion*(night?350:1060)*(1-depth*.75)
    if(!lamp.intensity)return
    // The patch spans ~24 m at car height. Advance the projection relative
    // to the hull so the sun flecks travel from nose to tail at speed.
    const drift=1.8*Math.sin(t*.72)
    lamp.position.set(p.x-4+drift,p.y+14,p.z-6)
    lamp.target.position.set(p.x+drift,p.y,p.z+1.9*Math.sin(t*2.1))
  }
}
