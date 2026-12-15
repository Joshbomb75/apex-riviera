import * as T from 'three'
import {fittings} from '../fittings.js'
import {distance,launch,length,sample} from './course.js'

// The split doors run in the gap between two deck rail sections, on the
// straight before release. All distances below are measured along the lap.
export const portPosition=launch-90
const {smoothstep}=T.MathUtils
export function doorTravel(cars){
  let travel=0
  for(const car of cars){
    const past=distance(car.s-portPosition+length/2)-length/2
    // Take the greatest demand, including a faster car still behind the
    // leader, ghosts and recovering drivers. A stationary car in the opening
    // must hold it indefinitely. No timer or latch to reconstruct on seek.
    const approach=Math.max(120,32+1.45*(car.speed??0))
    const demand=past<0?1-smoothstep(-past,32,approach):1-smoothstep(past,84,192)
    travel=Math.max(travel,demand)
  }
  return travel
}

const enamel=0xeff3f7,hull=0x879bb5,ink=0x152235,blue=0x354861,orange=0xff641b
const white=0xc2ecff,copper=0xe89148
function brace(part,x,y,z,dx,dy,width,depth,color){
  part.add(new T.BoxGeometry(Math.hypot(dx,dy),width,depth)
    .rotateZ(Math.atan2(dy,dx)).translate(x+dx/2,y+dy/2,z),color)
}

// Build one half of the gantry. The pocket stays open through its centre
// in Z so the solid door, including the ribs and guides, fits inside.
function pocket(body,lamps,signals,quality){
  body.box(25,-1,0,26,2.1,8.4,blue)
  body.box(35,9,0,3.4,21,7.4,blue)
  body.box(18,20,0,36,3.8,7.2,blue)
  body.box(12,22.3,0,24,1.3,6.2,hull)
  body.box(19,23.7,0,8,2,4.8,ink)
  body.box(19,24.9,0,7.1,.43,4.4,enamel)
  for(const face of [-1,1]){
    const plate=(x,y,z,w,h,d,c)=>body.box(x,y,z*face,w,h,d,c)
    const strip=(x,y,z,w,h,d,c)=>lamps.box(x,y,z*face,w,h,d,c)
    plate(25,9,2.3,18.4,18,.74,ink)
    plate(17,9,3.2,3.5,19,1.8,hull)
    plate(15.38,8.95,3.87,1.02,17.9,1.06,blue)
    plate(17.31,10,4.1,2.05,10,.62,enamel)
    plate(16.9,3.37,4.1,2.71,2.37,1.03,orange)
    strip(15.29,9,4.46,.26,17,.19,white)
    plate(8,18.3,3.5,16,1.04,1.6,ink)
    strip(7.6,17.79,4.13,15.2,.27,.44,white)
    plate(12,21,3.73,24,1.83,1.26,enamel)
    plate(29,19.88,3.55,10,3.4,1.36,orange)
    for(let j=0;j<3;j++){
      const x=21.11+j*4.91
      plate(x,9,2.84,4.31,16.3,.6,blue)
      plate(x,9,3.21,3.8,14.8,.23,hull)
      plate(x,8,3.34,3.36,8,.23,ink)
      strip(x,11.52,3.6,2.82,.31,.32,white)
      if(quality)for(let i=0;i<8;i++)plate(x,4.64+i*.85,3.64,2.91,.27,.7,blue)
    }
    brace(body,34,1,face*4.1,-9,17,1.7,1.62,enamel)
    brace(body,33,1,face*5,-8.4,15.9,.42,.41,orange)
    brace(body,15.3,13,face*4.7,-5,5,1.73,1.36,hull)
    brace(lamps,14.56,12.6,face*5.37,-5,5,.32,.3,white)
    for(let j=0;j<4;j++){
      plate(11.5,18.91+j*.87,4.51,4.15,.61,.43,ink)
      signals.box(11.5,18.91+j*.87,4.79*face,3.74,.36,.16,0xffffff)
    }
    for(let j=0;j<6;j++){
      plate(18.7+2.48*j,17.38,3.4,.49,1.4,1.85,enamel)
      strip(18.7+2.48*j,17.43,4.4,.26,1.05,.23,white)
    }
  }
  // The bottom and top rails end at the same tracks as the moving shoes.
  for(const y of [-.03,18.02])for(const z of [-1.55,1.55])
    body.pipe([15.4,y,z],[34.2,y,z],.31,copper)
}

function shutter(body,lamps,signals,quality){
  body.box(7.89,9,0,15.7,17.85,1.15,ink)
  body.box(.41,9,0,.77,17.98,1.57,hull)
  for(const face of [-1,1]){
    const plate=(x,y,z,w,h,d,c)=>body.box(x,y,z*face,w,h,d,c)
    plate(1,9,.84,1.93,17.77,.54,blue)
    plate(1.68,9,1.16,.36,17.59,.28,orange)
    plate(14.66,9,.79,1.8,17.64,.66,hull)
    for(let j=0;j<4;j++){
      const y=2.3+4.45*j
      plate(7.91,y,.74,11.57,4.18,.48,enamel)
      plate(9.67,y,.99,7.56,3.4,.17,hull)
      plate(9.67,y,1.1,6.65,2.88,.21,ink)
      plate(9.67,y,1.23,5.61,2.23,.14,blue)
      plate(12.7,y,1.31,.46,2.71,.16,orange)
      signals.box(.67,y,1.14*face,.46,3.93,.3,0xffffff)
      if(quality){
        for(let k=0;k<3;k++)plate(10.86,y+(k-1)*.48,1.38,2.05,.18,.27,hull)
        for(const h of [-1.7,1.7])plate(2.56,y+h,1.06,.32,.34,.23,blue)
      }
    }
    // Broad directional chevrons are legible from the previous gantry.
    for(const dy of [-1,1]){
      brace(body,3.07,9+dy*5.74,1.32*face,4,-dy*5.74,1.51,.53,orange)
      brace(lamps,3.07,9+dy*5.74,1.62*face,4,-dy*5.74,.44,.22,0xffb332)
    }
    for(const y of [1.77,16.23]){
      plate(8.33,y,1.51,10.33,.98,.41,blue)
      lamps.box(8.33,y,1.72*face,9.41,.19,.17,white)
    }
  }
}

export function spaceport(scene,quality){
  const port=new T.Group()
  port.name='Launch lock'
  port.position.z=sample(portPosition).z
  scene.add(port)
  const steel=new T.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.39,emissive:0x161e2f})
  const emit=new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(2,2,2)})
  const signal=new T.MeshBasicMaterial()
  const amber=new T.Color(3,.47,.036),clear=new T.Color(.065,3.1,2.26)
  const build=(part,name)=>{
    const group=new T.Group(),pieces=[fittings(),fittings(),fittings()]
    part(...pieces,quality)
    group.name=name
    for(const [i,material] of [steel,emit,signal].entries()){
      const m=new T.Mesh(pieces[i].finish(),material)
      m.castShadow=m.receiveShadow=i===0
      group.add(m)
    }
    const mirror=group.clone()
    mirror.scale.x=-1
    port.add(group,mirror)
    return [group,mirror]
  }
  build(pocket,'Launch gantry')
  const [right,left]=build(shutter,'Launch door')
  return cars=>{
    const travel=doorTravel(cars)
    right.position.x=15.86*travel
    left.position.x=-right.position.x
    signal.color.copy(amber).lerp(clear,smoothstep(travel,.92,1))
  }
}
