// Broken basalt columns rise from below the bed. Keep the entire ledge
// outside both vehicle and camera clearance, including at the wider gate.
// Indexed strips share a single material with the rest of the sea floor.
import * as T from 'three'
import {random} from './base.js'
import {gates,reference} from './course.js'
import {section} from './channel.js'

const {PI,sin,cos}=Math
export function columns(scene,material,detail){
  if(detail<1)return
  const rng=random(491997)
  for(let tile=0;tile<4;tile++){
    const xyz=[],indices=[]
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const center=gates[1].s-280+tile*144+i*48+rng()*15
      // The western whale bay is free of pillars.
      if(side<0&&Math.abs(center-gates[1].s-139)<72)continue
      const lip=25+rng()*4
      const height=14+15*rng()
      const span=6+10*rng()
      for(let j=0;j<4+detail*3;j++){
        const off=(rng()-.5)*2
        const s=center-off*span,at=section(s)
        const x=reference(s,2).x+side*(lip+5*rng())
        const r=.63+rng()*1.81
        const slope=.53*(rng()-.5)
        const cap=-66+height*(1.-.8*off*off)*(.65+.48*rng())
        const heading=.46*rng()
        // Hexagonal cross-sections, slight deflection, and a broken rim.
        const start=xyz.length/3
        const corners=Array.from({length:6},()=>.81+.18*rng())
        for(const [k,[y,scale]] of [[-88,1.32],[cap-4,1.02],[cap-.44,1],[cap,.86]].entries()){
          for(let m=0;m<6;m++){
            const a=heading+m*PI/3,dx=cos(a)*scale*r*corners[m]
            xyz.push(...at(x+dx+(cap-y)*.036*side,y+dx*slope-.21*rng(),r*scale*sin(a)))
            if(!k)continue
            const p=start+k*6+m,q=start+k*6+(m+1)%6
            indices.push(p-6,q-6,p,q-6,q,p)
          }
        }
        for(let m=1;m<5;m++)indices.push(start+18,start+18+m,start+19+m)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geo.setIndex(indices)
    const mesh=new T.Mesh(geo,material)
    mesh.name='Columnar basalt'
    scene.add(mesh)
  }
}

// Sand waves converge just below the deep gates. Use a continuous height
// function so the normals, silt ripples and scattered pebbles agree.
export function floorHeight(x,z){
  const edge=T.MathUtils.smoothstep(Math.abs(x+97),131,162)
  return -78+11*edge+2.24*sin(.16*x+.031*z)+1.29*cos(.042*x+.092*z)
    +.76*sin(.41*x+.31*z)+.43*sin(.61*z+sin(.53*x)*2.4)
}

export function seabed(scene,material,detail){
  const rand=random(8951)
  const coarse=detail<2
  // Concentrate geometry on the deep run. Reuse X knots so adjacent
  // strips meet along a shared edge, including at quality changes.
  const knots=[]
  for(const [x,end,n] of [[-170,-51,9],[-51,51,coarse?32:66],[51,170,9]]){
    for(let i=0;i<n;i++)knots.push(x+(end-x)*i/n)
  }
  knots.push(170)
  const stone=new T.IcosahedronGeometry(1,0),tr=new T.Object3D()
  for(let k=0;k<9;k++){
    const middle=k>=3&&k<=5
    const rows=coarse?28:middle?91:36
    const geo=new T.PlaneGeometry(1,166,knots.length-1,rows)
    geo.rotateX(-PI*.5).translate(0,0,-333-166*k)
    const p=geo.attributes.position,normals=geo.attributes.normal
    const normal=new T.Vector3()
    for(let i=0;i<p.count;i++){
      const {x,z}=section(-p.getZ(i))(knots[i%knots.length],0)
      p.setXYZ(i,x,floorHeight(x,z),z)
      // Derive the same normal on both sides of a strip seam, even
      // where the vertex spacing changes along the route.
      normal.set(floorHeight(x-.6,z)-floorHeight(x+.6,z),1.2,
        floorHeight(x,z-.6)-floorHeight(x,z+.6)).normalize()
      normals.setXYZ(i,normal.x,normal.y,normal.z)
    }
    const bed=new T.Mesh(geo,material)
    bed.name='Glacial silt'
    scene.add(bed)
    if(!middle||coarse)continue
    const n=detail*55,rubble=new T.InstancedMesh(stone,material,n)
    for(let i=0;i<n;i++){
      const s=250+k*166+rand()*166
      const {x,z}=section(s)(reference(s,2).x+(i%2?-1:1)*31*rand()**.51,0)
      const size=.24+2.9*rand()**2
      tr.position.set(x,floorHeight(x,z)-size*.16,z)
      tr.rotation.set(rand()*.43,2*PI*rand(),rand()*.46)
      tr.scale.set(size*.82,size*.61,size)
      tr.updateMatrix()
      rubble.setMatrixAt(i,tr.matrix)
    }
    rubble.name='Glacial till'
    scene.add(rubble)
  }
}
