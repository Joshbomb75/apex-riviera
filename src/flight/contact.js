import * as T from 'three'

const {cos,sin,max}=Math
const {clamp}=T.MathUtils

// Analytic particles anchored to the latch recorded by the flight solver.
// A seek into a flare, slow motion and a live landing use the same burst.
export function contactEffects(scene,route,{wet,quality}){
  const perTyre=quality>=2?16:8
  const maxPuffs=perTyre*4*5
  const geometry=new T.PlaneGeometry()
  const alpha=new T.InstancedBufferAttribute(new Float32Array(maxPuffs),1)
  geometry.setAttribute('opacity',alpha.setUsage(T.DynamicDrawUsage))
  const smoke=new T.InstancedMesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{cloud:{value:new T.Color(wet?0x9dbfda:0xd4dce1)}},
    vertexShader:`
      attribute float opacity;
      varying float fade;
      varying vec2 p;
      void main(){
        fade=opacity;
        p=2.*uv-1.;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      varying float fade;
      uniform vec3 cloud;
      void main(){
        float r=dot(p,p);
        float swirl=sin(13.*p.x+4.*sin(p.y*6.))*cos(p.y*8.);
        float density=max(0.,1.-r+.14*swirl);
        gl_FragColor=vec4(cloud,density*density*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }),maxPuffs)
  smoke.name=wet?'Touchdown spray':'Tyre spin-up smoke'
  smoke.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const debris=new T.BufferGeometry()
  const sparksPerCar=quality>=2?46:21
  const points=new T.BufferAttribute(new Float32Array(5*6*sparksPerCar),3)
  const color=new T.BufferAttribute(new Float32Array(points.array.length),3)
  debris.setAttribute('position',points.setUsage(T.DynamicDrawUsage))
  debris.setAttribute('color',color.setUsage(T.DynamicDrawUsage))
  const sparks=new T.LineSegments(debris,new T.LineBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  sparks.name='Titanium skid sparks'
  sparks.frustumCulled=smoke.frustumCulled=false
  smoke.renderOrder=3
  sparks.renderOrder=4
  scene.add(smoke,sparks)
  const tmp=new T.Object3D()
  function random(i){
    const f=sin(19*i+122.71)*6754.88
    return f-Math.floor(f)
  }
  return (race,camera)=>{
    let n=0,p=0
    for(const c of race.cars){
      const age=(race.sampleTime??race.time)-c.contactTime
      if(c.air||age<0||age>.66||!c.sink)continue
      const strike=clamp(c.sink*.31,.2,1)
      const z=route.launch-route.distance(c.s)
      for(let j=0;j<4;j++)for(let i=0;i<perTyre;i++){
        const k=i+32*j+128*c.id,side=j%2?1:-1
        const elapsed=age-.092*random(k)-(j<2?.022:0)
        if(elapsed<0)continue
        const radius=.22+elapsed*(1.1+random(k+37)*2)
        const drift=.84*side+elapsed*(2.4*random(k+29)-.73)*side
        tmp.position.set(c.x+drift,.09+elapsed*(.7+random(k+41)*1.7),
          z+(j<2?-1.63:1.855)+elapsed*c.speed*(.48+.4*random(k+15)))
        tmp.quaternion.copy(camera.quaternion)
        tmp.rotateZ(6*random(k+1)+elapsed*1.4)
        tmp.scale.setScalar(radius*2)
        tmp.updateMatrix()
        smoke.setMatrixAt(n,tmp.matrix)
        alpha.setX(n++,(.23+.25*strike)*max(0,1-elapsed/.55)**2)
      }
      // A hard strike drags the floor plank across the runway. Sparks
      // trail the skid block under gravity, dimming as they cool.
      const amount=clamp((c.sink-1.15)/2,0,1)*(wet?.27:1)
      for(let i=0;i<sparksPerCar*amount;i++){
        const k=i+83*c.id
        const dt=age-.021-random(k)*.089
        const vx=(random(k+1)-.5)*13,vy=.66+random(k+2)*3.8,vz=c.speed*(.44+.54*random(k+3))
        if(dt<=0||dt>.31||vy<4.9*dt)continue
        const life=1-dt/.31
        for(const tail of [0,1]){
          const u=max(0,dt-tail*.012)
          points.setXYZ(p,c.x+vx*u,.036+u*(vy-4.9*u),z+1.29+vz*u)
          color.setXYZ(p++,life*(tail?.71:8),life**2*(tail?.19:3.2),life**3*.48)
        }
      }
    }
    sparks.visible=p>0
    smoke.visible=n>0
    if(n){
      smoke.count=n
      smoke.instanceMatrix.needsUpdate=alpha.needsUpdate=true
    }
    if(p){
      debris.setDrawRange(0,p)
      points.needsUpdate=color.needsUpdate=true
    }
  }
}
