import * as T from 'three'
import {groundAngles} from './ground.js'
import {spindrift} from './fjord.js'

const {cos,sin,max}=Math
const {clamp,smoothstep}=T.MathUtils

// When a nose-down approach puts the front wing on the deck first,
// pivot the visible car as its weight reaches the front axle. Never
// change the pilot's bank, input, recorded pitch or landing decision.
function loadedPitch(c,route,pitch,bank){
  // Leave about three degrees of dive as the front tyre meets the deck.
  const limit=-.058
  if(pitch>=limit||c.y>1)return pitch
  const s=route.distance(c.s)
  if(s<route.landing-2.5)return pitch
  const nose=(.96*Math.abs(sin(bank))-.052*cos(bank))*cos(pitch)-2.6*sin(pitch)
  const height=nose-.011-c.ride
  if(c.y>=height)return pitch
  const load=(1-smoothstep(c.y,0,height))*smoothstep(s-route.landing,-2.5,0)*
    smoothstep(route.width/2-Math.abs(c.x),0,3)*(1-smoothstep(Math.abs(bank),.24,.34))
  return pitch+load*(limit-pitch)
}

// The suspension takes the load for 150 ms after the actual touchdown.
// Always reconstruct from this sample. Never level a pilot on a later
// flight using the last landing or depend on the previous rendered frame.
export function landingPose(c,time,pose,route){
  if(c.air){
    const pitch=loadedPitch(c,route,c.pitch,c.bank)
    if(pitch===c.pitch)return c
    Object.assign(pose,c)
    pose.settling=0
    pose.pitch=pitch
    return pose
  }
  const age=time-c.contactTime
  if(!(age>=0&&age<.15))return c
  const remaining=1-smoothstep(age,0,.15)
  Object.assign(pose,c)
  pose.settling=remaining
  pose.landingPitch=loadedPitch(c,route,c.landingPitch,c.landingBank)
  pose.bank+=remaining*c.landingBank
  pose.pitch+=remaining*pose.landingPitch
  return pose
}

// Lower bound of a rotating tread above the flat landing strip. Project
// the four shoulder radii from makeWheel onto the runway normal, including
// camber, steering and the driver's small tyre deformation allowance.
function clearance(front,side,height,up,across,stroke,compression){
  const camber=side*((front?.029:.02)+.24*stroke)
  const tilt=Math.abs(across*Math.cos(camber)+up*Math.sin(camber))
  const radial=Math.sqrt(Math.max(0,1-tilt*tilt))
  const half=front?.154:.196
  const shoulder=Math.max(.36*radial-.043*tilt,.358*radial-.022*tilt,
    .350*radial-.009*tilt,.328*radial)
  return height+up*(.354+stroke-compression)-shoulder-half*tilt*(1+4.7*compression)
}

// Use the available suspension stroke first. If the downhill tyres are
// already against their stops, lift the chassis only by the residual.
export function deckSupport(route,c,travel,gaps){
  const settle=c.settling??0
  // Let the unloaded axle hang until halfway through the settle.
  const droop=smoothstep(settle,0,.5)
  const grade=groundAngles(route,c)
  const sprungPitch=c.pitch-grade.pitch-(settle?settle*c.landingPitch:0)
  const sprungBank=c.bank-grade.bank-(settle?settle*c.landingBank:0)
  for(let i=0;i<4;i++){
    const road=clamp(-c.ride+(i<2?-1.63:1.855)*sprungPitch+
      (i%2?-.815:.815)*sprungBank,-.062,.062)
    travel[i]=c.air?-.03:road-(road+.03)*droop
  }
  if(!c.air&&!settle)return 0
  const s=route.distance(c.s)
  // Fade in before the nose reaches the lip. An off-course or sinking
  // aircraft still misses the runway and follows its real descent.
  if(c.y>1||s<route.landing-6)return 0
  const weight=smoothstep(s-route.landing,-6,-2)*smoothstep(route.width/2-Math.abs(c.x),0,3)*
    (1-smoothstep(Math.abs(c.bank),.28,.42))*(1-smoothstep(Math.abs(c.pitch),.45,.55))*
    smoothstep(c.y,-.2,0)
  if(!weight)return 0
  const bank=Math.sin(c.bank)*Math.cos(c.pitch),pitch=Math.sin(c.pitch)
  const up=Math.cos(c.bank)*Math.cos(c.pitch)
  const steer=bank*Math.cos(c.steer)-pitch*Math.sin(c.steer)
  const compression=c.id?0:1800/850000
  const roll=Math.abs(bank)
  // The front wing, floor, diffuser and tail lights overhang the wheels.
  // Allow for the lowest corners of all three body styles during a flare.
  const nose=.99*roll+max(-(pitch<0?2.68:2.61)*pitch-.033*up,-2.77*pitch-.051*up)
  const body=max(nose,.9*roll+1.36*pitch-.044*up,
    .595*roll+2.468*pitch-.052*up,.345*roll+2.537*pitch-.041*up)
  const base=Math.max(c.y,0)+c.ride+.011
  let lift=Math.max(0,body-base)
  for(let pass=0;pass<2;pass++)for(let i=0;i<4;i++){
    const side=i%2?1:-1,front=i<2
    const height=base+bank*side*(front?.839:.801)-pitch*(front?-1.63:1.855)
    const across=front?steer:bank
    if(!pass){
      // At full bump, the most constrained tyre sets the minimum height.
      lift=Math.max(lift,-clearance(front,side,height,up,across,.062,compression))
    }else{
      // Now take up just the remaining gap, allowing for camber change.
      const gap=clearance(front,side,height+lift,up,across,travel[i],compression)
      if(gaps)gaps[i]=max(0,gap)
      if(gap<0){
        const stroke=Math.min(.062,travel[i]-gap/up)
        const residual=clearance(front,side,height+lift,up,across,stroke,compression)
        travel[i]+=(Math.min(.062,stroke-residual/up)-travel[i])*weight
      }
    }
  }
  return lift*weight
}

// Estimate when each tyre settles, once per arrival pose. Replay can
// start on any frame. Use only the latched angles and the level runway,
// never a previous draw, camera or the car's current road suspension.
function wheelDelays(c,route){
  const pose={s:route.touchdown,x:0,y:0,ride:0,steer:0,bank:0,pitch:0,id:c.id,
    contactTime:0,air:false,landingPitch:c.landingPitch,landingBank:c.landingBank}
  const delay=[0,0,0,0],gaps=[],travel=[],sample={}
  // Tolerate a few millimetres of tread rounding. Start after the last
  // unloaded step, so a brief rebound cannot stop and restart a plume.
  // Allow one more step for actual steer, tyre roll and damper motion.
  for(let tick=0;tick<18;tick++){
    const shown=landingPose(pose,tick/120,sample,route)
    deckSupport(route,shown,travel,gaps)
    for(let j=0;j<4;j++)if(gaps[j]>.005)delay[j]=Math.min(18,tick+2)/120
  }
  return delay
}

// Soft occlusion immediately below the airborne car. The sun shadow can
// trail several metres in Canyon, and is absent on Low. Only draw over
// the runway surface, below its paint, and hand off to the tyre shadows.
function deckShadows(scene,route){
  const geometry=new T.PlaneGeometry(12,8).rotateX(-Math.PI/2)
  const heights=new T.InstancedBufferAttribute(new Float32Array(5),1)
  geometry.setAttribute('height',heights.setUsage(T.DynamicDrawUsage))
  const shade=new T.InstancedMesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{edge:{value:route.width/2},lip:{value:route.launch-route.landing}},
    vertexShader:`
      attribute float height;
      varying vec2 local,deck;
      varying float h;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        local=position.xz;
        deck=p.xz;
        h=height;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      uniform float edge,lip;
      varying vec2 local,deck;
      varying float h;
      void main(){
        if(abs(deck.x)>edge||deck.y>lip) discard;
        float blur=.4+.21*h;
        float body=length(local*vec2(1.,.49))-.94;
        float wing=length(vec2(local.x*.16,local.y+.46-.18*abs(local.x)))-.73;
        float density=1.-smoothstep(-blur,blur,min(body,wing));
        float fade=smoothstep(0.,.18,h)*(1.-smoothstep(.6,6.,h));
        gl_FragColor=vec4(.018,.022,.032,.53*fade*density);
      }`
  }),5)
  shade.name='Runway occlusion'
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shade.frustumCulled=false
  scene.add(shade)
  const matrix=new T.Matrix4(),scale=new T.Vector3()
  return cars=>{
    let n=0
    for(const c of cars){
      if(!c.air||c.ghost||c.y>=6||c.y<=0)continue
      const s=route.distance(c.s)
      if(s<route.landing-8||s>route.cutoff)continue
      matrix.makeRotationY(-c.heading).scale(scale.set(cos(c.bank),1,1))
      matrix.setPosition(c.x,.006,route.launch-s)
      shade.setMatrixAt(n,matrix)
      heights.setX(n++,c.y)
    }
    shade.count=n
    shade.visible=n>0
    if(n)shade.instanceMatrix.needsUpdate=heights.needsUpdate=true
  }
}

// Analytic particles anchored to the latch recorded by the flight solver.
// A seek into a flare, slow motion and a live landing use the same burst.
export function contactEffects(scene,route,settings){
  const {wet,quality}=settings
  const snow=route.id==='fjord'?spindrift(scene,settings):null
  const shadows=route.id==='canyon'?deckShadows(scene,route):null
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
  const arrivals=[],spray=[]
  function random(i){
    const f=sin(19*i+122.71)*6754.88
    return f-Math.floor(f)
  }
  return (race,camera)=>{
    snow?.(race)
    shadows?.(race.cars)
    let n=0,p=0
    spray.length=0
    for(const c of race.cars){
      const age=(race.sampleTime??race.time)-c.contactTime
      if(c.air||age<0||age>.80)continue
      let hit=arrivals[c.id]
      if(!hit||hit.pitch!==c.landingPitch||hit.bank!==c.landingBank){
        hit=arrivals[c.id]={pitch:c.landingPitch,bank:c.landingBank,delay:wheelDelays(c,route),load:[]}
      }
      // Let the continuous rain jets and droplets start at the same
      // corners as the one-off touchdown burst, even at zero sink.
      if(wet&&age<.20){
        for(let j=0;j<4;j++)hit.load[j]=smoothstep(age-hit.delay[j],0,.04)
        spray[c.id]=hit.load
      }
      if(!c.sink)continue
      const strike=clamp(c.sink*.31,.2,1)
      const z=route.launch-route.distance(c.s)
      const cs=cos(c.heading),sn=sin(c.heading)
      for(let j=0;j<4;j++)for(let i=0;i<perTyre;i++){
        const k=i+32*j+128*c.id,side=j%2?1:-1
        const elapsed=age-hit.delay[j]-.092*random(k)
        if(elapsed<0||elapsed>=.55)continue
        const radius=.22+elapsed*(1.1+random(k+37)*2)
        // Push wet spray outboard so it leaves the centreline visible
        // to a following pilot. Keep the dry tyre smoke unchanged.
        const spread=wet?1.8+2.5*random(k+29):2.4*random(k+29)-.73
        const drift=((j<2?.839:.801)+elapsed*spread)*side
        const trail=(j<2?-1.63:1.855)+elapsed*c.speed*(.48+.4*random(k+15))
        tmp.position.set(c.x+cs*drift-sn*trail,.09+elapsed*(.7+random(k+41)*1.7),
          z+sn*drift+cs*trail)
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
    return spray
  }
}
