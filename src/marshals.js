import * as T from 'three'
import {fittings} from './fittings.js'

const suit=0xec4b0c,tape=0xffef8e,ink=0x202735,silver=0xc4d7da,white=0xf7f4ef
const V=(...p)=>new T.Vector3(...p)
const {sin,cos,PI}=Math
const {smoothstep}=T.MathUtils

function body(){
  const {box,pipe,oval,finish}=fittings()
  // Ankle cuffs, knee reinforcement, high-visibility strips and boots.
  for(const s of [-1,1]){
    const dx=s*.147,z=s*.056
    pipe([dx,.12,z],[s*.127,.54,z+.036],.086,suit,.096)
    pipe([dx,.225,z+.009],[dx,.269,z+.013],.091,tape,.094)
    pipe([s*.127,.49,z+.036],[s*.112,.88,0],.105,suit,.115)
    oval(s*.127,.51,z+.114,.068,.088,.036,ink)
    box(dx,.085,z+.049,.158,.13,.279,ink)
    box(dx,.024,z+.057,.17,.048,.298,0x0a121e)
  }
  oval(0,.91,0,.232,.195,.161,suit)
  pipe([0,.91,0],[0,1.40,.025],.20,suit,.223)
  pipe([0,.96,.005],[0,1.021,.007],.213,ink)
  pipe([0,1.13,.01],[0,1.19,.013],.218,tape)
  oval(0,1.381,.02,.275,.128,.174,suit)
  pipe([0,1.447,.02],[0,1.586,.042],.12,ink)
  box(.12,1.298,.21,.091,.144,.06,ink)
  box(.12,1.31,.243,.068,.05,.01,silver)
  pipe([.139,1.35,.224],[.142,1.47,.24],.008,ink)
  // Left hand holding a rolled signal flag at rest outside the fence.
  pipe([.224,1.398,.017],[.276,1.127,.092],.099,suit,.074)
  pipe([.248,1.29,.046],[.254,1.243,.059],.096,tape)
  oval(.271,1.121,.09,.077,.078,.078,suit)
  pipe([.27,1.129,.09],[.192,.98,.307],.078,suit,.058)
  oval(.172,.973,.32,.067,.057,.085,ink)
  pipe([.189,1.084,.272],[.058,.454,.588],.022,silver)
  pipe([.134,.807,.41],[.054,.426,.605],.045,0x243452,.053)
  return finish()
}

function helmet(){
  const {box,oval,pipe,finish}=fittings()
  oval(0,.01,0,.152,.186,.176,white)
  oval(0,-.006,.086,.146,.098,.122,0x263c54)
  oval(0,-.096,.094,.125,.048,.102,ink)
  oval(0,.091,.094,.171,.027,.152,white)
  for(const s of [-1,1]){
    oval(s*.15,-.016,0,.043,.076,.07,ink)
    oval(s*.175,-.016,0,.031,.054,.053,tape)
    pipe([s*.155,.013,0],[s*.095,.132,0],.016,ink)
  }
  box(0,.125,.131,.087,.041,.031,suit)
  return finish()
}

function dais(){
  const {box,pipe,finish}=fittings()
  box(0,-.078,0,3.91,.156,1.67,0x495765)
  for(const s of [-1,1]){
    box(s*1.73,-2.05,0,.13,4.07,1.45,0x536474)
    box(s*1.876,.55,-.775,.072,1.16,.072,white)
    box(s*1.876,.55,.73,.072,1.16,.072,white)
    for(const y of [.5,1.083])pipe([s*1.876,y,-.775],[s*1.876,y,.73],.032,white)
    box(s*1.487,.155,-.39,.27,.31,.528,0xc4261d)
  }
  for(const y of [.5,1.083])pipe([-1.88,y,-.775],[1.88,y,-.775],.032,white)
  box(0,.194,-.524,1.13,.39,.42,ink)
  return finish()
}

// The shoulders and wrists are fixed by the pose. A two-link arm with an
// outward pole places the elbow without stretching either sleeve.
export function elbowPosition(shoulder,wrist,out){
  const direction=wrist.clone().sub(shoulder)
  const half=direction.length()*.5
  direction.normalize()
  out.set(-.38,-1,.68)
  out.addScaledVector(direction,-out.dot(direction)).setLength(Math.sqrt(Math.max(0,.295**2-half**2)))
  return out.addScaledVector(shoulder,.5).addScaledVector(wrist,.5)
}

export function marshals(scene,id){
  const z=[-87,-27,63],count=z.length*2,stations=[]
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.73})
  function make(geo,n,name){
    const mesh=new T.InstancedMesh(geo,material,n)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    mesh.boundingSphere=new T.Sphere(V(-10.8,5,-12),85)
    scene.add(mesh)
    return mesh
  }
  const platform=make(dais(),z.length,'Observation platforms')
  const bodies=make(body(),count,'Circuit marshals')
  const heads=make(helmet(),count,'Ear defenders')
  const upper=fittings(),lower=fittings()
  upper.pipe([0,0,0],[0,.295,0],.1,suit,.074)
  upper.oval(0,0,0,.09,.096,.096,suit)
  upper.pipe([0,.13,0],[0,.18,0],.092,tape)
  lower.oval(0,0,0,.08,.08,.08,suit)
  lower.pipe([0,0,0],[0,.25,0],.079,suit,.058)
  lower.pipe([0,.184,0],[0,.23,0],.069,tape)
  lower.oval(0,.289,0,.059,.081,.06,ink)
  const shoulders=make(upper.finish(),count,'Signal sleeves')
  const hands=make(lower.finish(),count,'Radio checks')
  const obj=new T.Object3D(),y=4+(id==='azur'?.27:.38)
  for(const [i,p] of z.entries()){
    obj.rotation.y=PI/2
    obj.position.set(-10.95,y,p)
    obj.updateMatrix()
    platform.setMatrixAt(i,obj.matrix)
    for(const side of [-1,1]){
      obj.position.z=p+side*.75
      obj.rotation.y=PI/2+side*.234
      obj.updateMatrix()
      bodies.setMatrixAt(stations.length,obj.matrix)
      stations.push({matrix:obj.matrix.clone(),z:obj.position.z})
    }
  }
  const shoulder=V(-.239,1.389,.02),wrist=V(),elbow=V(),arm=V(),axis=V(0,1,0)
  function sleeve(mesh,i,a,b,matrix){
    obj.quaternion.setFromUnitVectors(axis,arm.subVectors(b,a).normalize())
    obj.position.copy(a)
    obj.updateMatrix()
    mesh.setMatrixAt(i,obj.matrix.premultiply(matrix))
  }
  return (t,night,player)=>{
    material.emissive.setHex(night?0x070604:0)
    for(let i=0;i<stations.length;i++){
      const {matrix,z}=stations[i]
      const near=1-smoothstep(Math.hypot(player.x+10.95,player.z-z),25,82)
      const scan=.39*sin(t*.76+i*2.2)+.1*cos(t*1.73+i)
      const call=smoothstep(sin(.88*t+.93*i),.56,.91)
      const turn=T.MathUtils.clamp((z-player.z)*.06,-.86,.86)
      obj.rotation.set(.015+.08*cos(i+t*1.46),(.96-.64*call)*T.MathUtils.lerp(scan,turn,near),.085*call,'YXZ')
      obj.position.set(0,1.654,.046)
      obj.updateMatrix()
      heads.setMatrixAt(i,obj.matrix.premultiply(matrix))
      wrist.set(-.284+.044*call,.876+.736*call,.14-.094*call+.31*sin(PI*call))
      elbowPosition(shoulder,wrist,elbow)
      sleeve(shoulders,i,shoulder,elbow,matrix)
      sleeve(hands,i,elbow,wrist,matrix)
    }
    heads.instanceMatrix.needsUpdate=shoulders.instanceMatrix.needsUpdate=hands.instanceMatrix.needsUpdate=true
  }
}
