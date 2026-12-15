import * as T from 'three'
import {createCar,createHelmet} from '@game/car.js'
import {createWings} from '@game/flight/wings.js'
import {createOrbitalKit} from '@game/orbit/kit.js'
import {createDiveKit} from '@game/dive/kit.js'
import {getLivery} from '@game/constructor.js'

const {width,height,aa,canopy,chapter}=window.studio
const renderer=new T.WebGLRenderer({antialias:aa,powerPreference:'high-performance'})
renderer.setSize(width,height,false)
const gl=renderer.getContext()
const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,16/9,.035,64)
const {sin,cos,PI}=Math
const {smoothstep:S,lerp:L,clamp}=T.MathUtils
const background='#070e17'
scene.background=new T.Color(background)

// Paint a satin turntable in metres. Contact patches stay registered to
// the four tyres. A separate, soft penumbra follows the folding blades.
function turntable(){
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=2048
  const ctx=sheet.getContext('2d')
  ctx.translate(1024,1024)
  ctx.scale(96,96)
  function glow(x,z,rx,rz,inner,outer='#00000000'){
    ctx.save()
    ctx.translate(x,z)
    ctx.scale(rx,rz)
    const g=ctx.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,inner)
    g.addColorStop(1,outer)
    ctx.fillStyle=g
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  ctx.fillStyle=background
  ctx.fillRect(-11,-11,22,22)
  glow(0,0,10.6,10.6,'#3d526b',background)
  glow(-3,.6,6.7,5.2,'#7194b885','#5e769500')
  glow(2.34,-2.3,5.6,4.8,'#7895b462','#516c8a00')
  function arc(r,w,color,from=0,to=2*PI){
    ctx.lineWidth=w
    ctx.strokeStyle=color
    ctx.beginPath()
    ctx.arc(0,0,r,from,to)
    ctx.stroke()
  }
  arc(5.26,.18,'#101e31')
  arc(5.37,.018,'#647889')
  arc(5.13,.009,'#68859d')
  arc(4.86,.013,'#243346')
  arc(3.05,.012,'#6688a9')
  arc(3.07,.015,'#142336')
  for(let i=0;i<12;i++){
    const a=PI*i/6
    arc(5.24,.023,'#7fa6c8',a-.18,a+.18)
    arc(5.24,.027,'#cce6ff',a-.036,a+.036)
  }
  for(let i=0;i<120;i++){
    ctx.save()
    ctx.rotate(PI*i/60)
    ctx.fillStyle=i%10?'#657e95':'#c6e5ff'
    ctx.fillRect(4.97,-.009,i%10?.045:.139,.018)
    ctx.restore()
  }
  // Low, broad softboxes give the floor two pools of reflected light.
  glow(-.45,.44,2.21,3.39,'#000610ef')
  glow(0,.24,1.8,3.37,'#00060bfd')
  glow(0,-1.54,1.21,1.87,'#01050be0')
  glow(0,-2.47,1.38,.67,'#02070de8')
  glow(0,-2.53,1.16,.36,'#000308f7')
  for(const x of [-.81,.81])for(const z of [-1.63,1.855]){
    glow(x,z,.7,.81,'#000204e6')
    glow(x,z,.44,.52,'#000104')
    glow(x,z,.31,.23,'#000000')
  }
  const map=new T.CanvasTexture(sheet)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=2
  const base=new T.Mesh(new T.PlaneGeometry(2048/96,2048/96),new T.MeshBasicMaterial({map}))
  base.position.y=-.005
  base.rotation.x=-PI/2
  scene.add(base)
  const penumbra=new T.Mesh(new T.PlaneGeometry(9.75,5.24),new T.ShaderMaterial({
    depthWrite:false,transparent:true,uniforms:{span:{value:0},pod:{value:0},burn:{value:0}},
    vertexShader:`
      varying vec2 ground;
      void main(){
        ground=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 ground;
      uniform float span,pod,burn;
      void main(){
        float x=abs(ground.x);
        float y=abs(ground.y+.19*x);
        float opacity=(1.-smoothstep(span-.55,span+.48,x))*(1.-smoothstep(.06,.83,y));
        vec2 q=vec2((x-pod)*1.7,ground.y+.32);
        float housing=1.-smoothstep(.1,1.15,dot(q,q));
        q.y=ground.y+1.43;
        float flame=burn*(1.-smoothstep(.0,1.2,dot(q,q)));
        vec3 tint=mix(vec3(.014,.022,.036),vec3(.21,.68,1.),flame);
        gl_FragColor=vec4(tint,.39*opacity+.47*housing+.32*flame);
      }`
  }))
  penumbra.rotation.x=-PI/2
  penumbra.position.z=.22
  penumbra.renderOrder=-2
  scene.add(penumbra)
  return penumbra
}
const shade=turntable()

// Evaluate long studio light cards directly against the smooth world
// normals. This avoids re-rendering an HDR cube map for every moving part.
// Keep live colours, textures, instanced transforms and alpha cutouts.
function studio(m){
  if(!m.isMeshStandardMaterial&&!m.isMeshPhongMaterial&&!m.isMeshLambertMaterial)return m
  const glass=m.name==='Pressure glazing'
  const shine=1-(m.roughness??.58)
  if(m.map)m.map.anisotropy=2
  return new T.ShaderMaterial({
    side:m.side,transparent:m.transparent,depthWrite:m.depthWrite,vertexColors:m.vertexColors,
    forceSinglePass:true,polygonOffset:m.polygonOffset,polygonOffsetFactor:m.polygonOffsetFactor,
    polygonOffsetUnits:m.polygonOffsetUnits,
    uniforms:{pigment:{value:m.color},print:{value:m.map},em:{value:m.emissive},opacity:{value:m.opacity},
      gloss:{value:shine*shine},metal:{value:m.metalness||0}},
    defines:{PRINT:m.map?1:0,GLASS:glass?1:0,ANTI_GLARE:canopy&&glass?1:0},
    vertexShader:`
      varying vec3 world,axis,tone;
      varying vec2 st;
      uniform vec3 pigment;
      void main(){
        vec4 p=vec4(position,1.);
        vec3 N=normal;
        tone=pigment;
        #ifdef USE_COLOR
          tone*=color.rgb;
        #endif
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;
          mat3 m=mat3(instanceMatrix);
          N=m*(N/max(vec3(.00000001),vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
        #endif
        #ifdef USE_INSTANCING_COLOR
          tone*=instanceColor.rgb;
        #endif
        world=(modelMatrix*p).xyz;
        axis=normalMatrix*N;
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world,axis,tone;
      varying vec2 st;
      uniform sampler2D print;
      uniform vec3 em;
      uniform float opacity,metal,gloss;
      void main(){
        vec3 al=tone;
        #if PRINT
          vec4 texel=texture2D(print,st);
          if(texel.a<.24)discard;
          al*=texel.rgb;
        #endif
        vec3 N=normalize(axis)*mat3(viewMatrix)*(gl_FrontFacing?1.:-1.);
        vec3 V=normalize(cameraPosition-world);
        vec3 R=reflect(-V,N);
        float rim=1.-clamp(abs(dot(N,V)),0.,1.);
        rim*=rim;
        float blur=.15-.114*gloss;
        float soft=abs(R.y-.67+.13*R.x);
        float top=1.-smoothstep(.063,.063+blur,soft);
        float edge=1.-smoothstep(.012,.012+blur*.57,abs(R.y-.37-.16*R.z));
        float key=1.-smoothstep(.029,.029+blur,abs(R.x-.94+.19*R.z));
        float back=1.-smoothstep(.022,.022+blur,abs(R.x+.91+.09*R.y));
        vec3 cards=vec3(1.,.94,.83)*top+vec3(.44,.79,1.2)*(back+.64*edge)+vec3(.98,1.,1.2)*key;
        #if GLASS
          vec3 coated=vec3(.028,.21,.39)+cards*.92+rim*vec3(.16,.53,.79);
          gl_FragColor=vec4(coated,min(.77,.14+.48*rim+.32*top+.25*back+.29*key+.19*edge));
          #if ANTI_GLARE
            // The exposed optical joint and anti-glare finish use the
            // same response as the in-game laminate.
            float lip=(1.-smoothstep(.001,.009,st.x))*smoothstep(.01,.06,abs(world.x))*st.y;
            gl_FragColor+=lip*vec4(.21,.53,.62,.40);
            if(!gl_FrontFacing)gl_FragColor.a*=.26;
          #endif
        #else
          float front=max(0.,dot(N,vec3(.58,.72,-.38)));
          float cool=max(0.,dot(N,vec3(-.66,.52,.54)));
          float nearFloor=smoothstep(-.02,.33,world.y);
          float occlusion=.39+.61*nearFloor;
          // Soft occlusion under the upper skin and inside each cassette.
          float under=(1.-smoothstep(.75,1.16,abs(world.x)))*(1.-smoothstep(.55,.8,world.y));
          occlusion*=1.-under*.42*(1.-smoothstep(.61,.89,abs(world.z-.44)));
          float contact=smoothstep(.38,.94,abs(world.x)+.48*world.y);
          occlusion*=.74+.26*contact;
          vec3 ambient=vec3(.14,.18,.24)*(.88+.41*N.y);
          vec3 radiance=ambient+vec3(1.02,.94,.87)*front+vec3(.44,.73,1.01)*cool;
          vec3 base=al*radiance;
          base+=vec3(.12,.21,.32)*rim*(.058+.53*metal+.21*gloss);
          base+=cards*(.006+.079*gloss+.28*metal*gloss+.24*rim*gloss);
          vec3 result=base*occlusion+em;
          gl_FragColor=vec4(result,opacity);
        #endif
        #include <colorspace_fragment>
      }`
  })
}
function make(index){
  const kit=['flight','orbit','dive'][index]
  const id=[0,6,3][index],color=getLivery(id).primary
  const car=createCar(color,true,0,0,id,kit)
  car.add(createHelmet(id,kit!=='flight'))
  scene.add(car)
  const pose=index===0?createWings(car,{body:car}):index===1?createOrbitalKit(car,color):createDiveKit(car,color)
  if(car.userData.haloPost)car.userData.haloPost.opacity=1
  const materials=new Map()
  car.traverse(o=>{
    if(!o.isMesh||!o.material||Array.isArray(o.material))return
    const m=o.material
    if(!materials.has(m))materials.set(m,studio(m))
    o.material=materials.get(m)
  })
  return {car,pose}
}

// Lens tracks are in metres and degrees. Each cut is a single arc between
// two poses with a gentle acceleration, never a spline through the car.
function arc(frame,first,last,a,b){
  const u=clamp((frame-first)/(last-first),0,1),t=.68*u+.32*S(u,0,1)
  const [x,y,z,yaw,elev,r]=a.map((v,i)=>L(v,b[i],t))
  const az=yaw*PI/180,el=elev*PI/180
  camera.position.set(x+r*cos(el)*sin(az),y+r*sin(el),z-r*cos(el)*cos(az))
  camera.lookAt(x,y,z)
}
function track(index,f){
  if(index===0){
    if(f<36)arc(f,0,35,[.84,.406,.391,105,11,1.96],[1.09,.467,.42,86,21,2.57])
    else if(f<87)arc(f,36,86,[1.27,.74,.46,133,38,3.67],[2.56,.927,.82,165,45,4.94])
    else if(f<137)arc(f,87,136,[0,.68,.06,16,26,10.82],[0,.66,.02,-13,33,10.95])
    else arc(f,137,191,[.16,.71,.36,151,35,10.86],[.66,.49,.31,111,25,5.96])
  }else if(index===1){
    if(f<47)arc(f,0,46,[.17,.924,-.155,64,24,2.94],[.035,1.036,-.128,33,46,3.31])
    else if(f<96)arc(f,47,95,[.79,.475,.528,81,12,2.55],[1.136,.56,.754,109,24,3.08])
    else if(f<137)arc(f,96,136,[.4,.681,1.02,149,23,5.48],[0,.636,1.42,179,14,5.62])
    else arc(f,137,191,[.11,.665,.1,61,33,7.68],[.08,.63,-.14,33,24,7.17])
  }else{
    if(f<35)arc(f,0,34,[-.29,.906,.026,-42,29,3.66],[-.126,.957,-.021,-67,46,3.25])
    else if(f<61)arc(f,35,60,[.72,.42,-1.66,72,16,2.43],[.83,.417,-1.66,96,18,2.23])
    else if(f<102)arc(f,61,101,[.93,.446,.476,81,14,2.92],[1.184,.556,.578,106,31,3.61])
    else if(f<137)arc(f,102,136,[1.31,.497,.84,124,26,3.16],[1.35,.47,1.12,151,15,2.71])
    else arc(f,137,191,[0,.672,.11,124,37,7.84],[0,.63,.016,91,24,7.13])
  }
}

// Cut on the locked roof. The frontal angle shows the symmetry of the two
// leaves, the low side view follows the leading edge back into the sill.
function canopyTrack(index,f){
  if(index===1){
    if(f<60)arc(f,0,59,[0,.996,-.25,3,24,2.84],[.04,1.015,-.22,32,32,2.98])
    else arc(f,60,119,[.15,1.075,-.18,74,13,2.56],[.15,1.008,-.16,107,22,2.7])
  }else{
    if(f<60)arc(f,0,59,[-.12,.994,-.18,-62,26,2.68],[-.1,1.054,-.18,-91,12,2.51])
    else arc(f,60,119,[-.04,1.034,-.12,-132,36,3.05],[0,.99,-.1,-166,47,3.36])
  }
}

// All joints are driven by their original pose functions. A frame number
// selects both input state and camera position, including on a reverse seek.
const cars=[]
window.draw=frame=>{
  const i=Math.floor(frame/chapter)+(canopy?1:0),shot=frame%chapter
  // Hold the thrusters, pumps and doors in their stowed pose for close-ups.
  const f=canopy?0:shot,t=shot/24
  const {car,pose}=cars[i]??=make(i)
  for(const c of cars)if(c)c.car.visible=c.car===car
  const out=clamp((f-3)/99,0,1),back=clamp((f-135)/53,0,1)
  const p=out-back
  const drive=S(f,101,112)*(1-S(f,126,135))
  // Slow the pump test to one revolution per second. Seven blades stay
  // below the Nyquist limit at 24 fps and brake before the hydroplanes fold.
  const impeller=2*PI*(1.25*S(f,91,136))
  const seal=canopy?S(shot,4,52)-S(shot,70,114):S(p,.015,i===1?.43:.326)
  const state={canopy:seal,jets:S(p,i===1?.44:.52,.95),covers:S(p,.286,.63),fins:S(p,.775,.99),
    air:drive>.001&&i===1,thrust:.84*drive,reverse:0,jetX:drive*sin(t*4.4)*.76,jetY:drive*cos(t*5.2)*.68,
    alpha:0,pitch:0,climb:0,bank:0,impeller,speed:0,y:0}
  if(i===0){
    pose(p,0,t,{air:p===1,alpha:.048*drive,brake:0,aileron:drive*sin(t*4.2),flex:drive*.47})
  }else pose(state,t)
  shade.visible=i===0?p>.18:state.jets>0
  const floor=shade.material.uniforms
  floor.span.value=i===0?.53+3.77*S(p,.2,.85):-1
  floor.pod.value=i===0?-1:i===1?.776+.688*S(state.jets,.198,.637):.647+.756*S(state.jets,.256,.74)
  floor.burn.value=i===1?drive:0
  if(canopy)canopyTrack(i,shot)
  else track(i,f)
  renderer.render(scene,camera)
  const {calls,triangles}=renderer.info.render
  return {image:renderer.domElement.toDataURL('image/jpeg',.971).split(',')[1],error:gl.getError(),calls,triangles}
}
