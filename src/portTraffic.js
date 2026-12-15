import * as T from 'three'
import {fittings} from './fittings.js'

const {sin,cos,PI}=Math
const turn=42*PI,length=744+2*turn
// Follow an isolated fairway between the floating quays and the mooring
// field. Uniform speed and tangent continuity also give a stable wake.
export function fairway(s){
  let u=s-length*Math.floor(s/length)
  if(u<372)return {x:-92,z:u-186,yaw:0}
  u-=372
  if(u<turn)return {x:-134+42*cos(u/42),z:186+42*sin(u/42),yaw:-u/42}
  u-=turn
  if(u<372)return {x:-176,z:186-u,yaw:-PI}
  u-=372
  return {x:-134-42*cos(u/42),z:-186-42*sin(u/42),yaw:-PI-u/42}
}

// Twin hull harbour shuttle. A handrail runs around the open foredeck,
// and the bridge, radar pedestal and navigation lights sit above the roof.
function launch(tint){
  const {box,pipe,finish}=fittings()
  const blue=0x182c41,white=0xf8f5de,steel=0xb1bcca,glass=0x355978
  for(const side of [-1,1]){
    const x=side*1.82
    box(x,.26,-.63,.93,1.7,11,white)
    box(x,.45,-.63,.99,.28,11,tint)
    box(x,.34,5.46,.83,1.49,1.96,white,-.29)
    box(x,.61,5.46,.88,.26,1.96,tint,-.29)
    box(x,.13,-6.32,.89,1.46,.59,blue)
    box(side*2.41,1.16,0,.19,.31,12.48,blue)
    for(let k=0;k<=12;k++)pipe([side*2.37,1.25,k-6],[side*2.37,2.38,k-6],.039,steel)
    for(const h of [1.88,2.38])pipe([side*2.37,h,-6],[side*2.37,h,6],.045,white)
    for(let k=0;k<=9;k++)box(side*2.02,2.5,-4.77+k*.92,.1,1.48,.113,white)
    box(side*2.1,1.83,-.66,.15,.45,8.44,tint)
    box(side*1.57,4.18,.11,.12,.97,2.51,white)
    pipe([side*2,3.57,-3.4],[side*1.08,5.33,-2.1],.082,steel)
    box(side*2.03,3.73,1.86,.25,.29,.46,side>0?0x18e8a0:0xf6291d)
  }
  box(0,1.18,0,4.85,.33,12.48,white)
  box(0,2.38,-.67,4.06,2.1,8.36,glass)
  box(0,1.59,-.67,4.25,.51,8.44,white)
  box(0,3.51,-.71,4.55,.26,9.14,white)
  box(0,3.71,-.71,4.62,.18,9.2,tint)
  box(0,4.21,.28,3.11,.93,3.04,blue)
  box(0,4.21,1.87,3.08,.96,.23,glass,-.25)
  box(0,4.77,.32,3.47,.22,3.96,white)
  pipe([0,3.72,-2.14],[0,6.56,-2.61],.12,blue,.079)
  box(0,5.28,-2.38,2.94,.23,.43,white)
  pipe([0,5.94,-2.52],[0,6.3,-2.52],.44,white,.36)
  for(const h of [1.88,2.38])pipe([-2.37,h,6],[2.37,h,6],.047,white)
  for(let j=0;j<5;j++)box(0,1.37,j*.39+3.76,4.31,.04,.34,0xb48558)
  return finish()
}

// A strip that follows earlier positions of the propellers, even in a
// turn. Ripples move away from both hulls and fade into undisturbed water.
function ribbon(scene){
  const n=32,count=(n+1)*2,geometry=new T.BufferGeometry()
  const p=new T.BufferAttribute(new Float32Array(3*count),3).setUsage(T.DynamicDrawUsage)
  const indices=[],uv=[]
  for(let j=0;j<=n;j++){
    uv.push(0,j/n,1,j/n)
    const k=j*2
    if(j)indices.push(k-2,k-1,k,k,k-1,k+1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',p)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const uniforms={flow:{value:0},night:{value:false}}
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float flow;
      uniform bool night;
      varying vec2 st;
      void main(){
        float w=abs(st.x-.5)*2.;
        float ripple=sin(84.*st.y-flow*3.2+11.*st.x);
        float rim=(w-.62-.024*ripple)*11.;
        float froth=exp(-rim*rim)+.43*(1.-smoothstep(.08,.54,w));
        float wash=.48+.22*sin(73.*st.x+flow*5.)+.2*ripple;
        float alpha=min(1.,froth*wash)*(1.-smoothstep(.03,.99,st.y));
        gl_FragColor=vec4(night?vec3(.026,.082,.111):vec3(.71,.97,1.),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const wake=new T.Mesh(geometry,material)
  wake.name='Propeller wash'
  wake.frustumCulled=false
  scene.add(wake)
  return (s,t,wet)=>{
    uniforms.flow.value=t
    uniforms.night.value=wet
    for(let j=0;j<=n;j++){
      const {x,z,yaw}=fairway(s-5-j*1.4)
      const dx=cos(yaw)*(3+.43*j),dz=-sin(yaw)*(3+.43*j)
      p.setXYZ(j*2,x-dx,.087,z-dz)
      p.setXYZ(j*2+1,x+dx,.087,z+dz)
    }
    p.needsUpdate=true
  }
}

export function portTraffic(scene){
  const boats=[0xec5017,0x1b92af].map(color=>{
    const hull=launch(color)
    const boat=new T.Mesh(hull,new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.17}))
    boat.userData.moving=true
    boat.name='Port Azur water taxi'
    const lights=fittings()
    lights.box(0,6.63,-2.62,.23,.2,.24,0xffffff)
    for(const side of [-1,1]){
      lights.box(side*2.08,3.73,1.86,.24,.26,.35,side>0?0x39ffb7:0xff4218)
      for(let j=0;j<9;j++)lights.box(side*2.04,2.56,-4.31+j*.92,.03,.82,.72,0xffbf6c)
    }
    const lamp=new T.Mesh(lights.finish(),new T.MeshBasicMaterial({vertexColors:true}))
    lamp.userData.moving=true
    lamp.material.color.setScalar(2.1)
    boat.add(lamp)
    scene.add(boat)
    return {boat,lamp,wake:ribbon(scene)}
  })
  return (t,wet)=>{
    for(let i=0;i<boats.length;i++){
      const {boat,lamp,wake}=boats[i],s=83+6.3*t+i*length/2
      const {x,z,yaw}=fairway(s)
      boat.position.set(x,.086*sin(t*1.8+i),z)
      boat.rotation.set(.012*cos(t*2.6+i),yaw,.024*sin(t*1.7+i),'YXZ')
      lamp.visible=wet
      wake(s,t,wet)
    }
  }
}
