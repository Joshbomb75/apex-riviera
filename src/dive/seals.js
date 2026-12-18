// Ringed seals in the open bays along the shallow line. Their undulating
// hind flippers provide propulsion, while the fore flippers steer.
import * as T from 'three'
import {fittings} from '../fittings.js'
import {gates,sample,reference} from './course.js'
import {section} from './channel.js'

const {sin,cos}=Math
const bays=[569,gates[1].s+214].map(s=>({
  at:section(s),yaw:sample(s).yaw,center:reference(s,1).x
}))

export function sealPath(t,i){
  const side=i<2?-1:1, a=t*.23-i*.51
  const vx=side*2.8*cos(a),vy=4.6*cos(2*a),vz=13*sin(a)
  const {at,yaw,center}=bays[i<2?0:1]
  const {x,y,z}=at(center+side*((i%2?23:20)+2.8*sin(a)),
    (side>0?-16:-11)+2.3*sin(2*a)-(i%2?1.7:0),-13*cos(a))
  return {x,y,z,yaw:yaw+Math.atan2(vx,vz),pitch:-Math.atan2(vy,Math.hypot(vx,vz)),bank:-side*.44*cos(a)}
}

function pelt(){
  const {add,oval,pipe,finish}=fittings()
  // Loft snout, skull, tapered barrel and hindquarters as a single skin.
  const p=[],i=[],rings=[
    [-.78,.01,.027,-.04],[-.63,.132,.09,-.041],[-.41,.209,.159,-.035],
    [-.12,.261,.228,-.013],[.19,.285,.257,0],[.44,.252,.228,.023],
    [.59,.2,.204,.06],[.72,.182,.186,.099],[.82,.173,.175,.104],
    [.925,.14,.137,.094],[1.008,.081,.072,.078],[1.032,.01,.02,.08]]
  const n=26
  for(const [row,[z,w,h,y]] of rings.entries()){
    for(let k=0;k<n;k++){
      const a=2*Math.PI*k/n
      p.push(w*sin(a),y+h*cos(a),z)
      if(row){
        const j=row*n+k,b=row*n+(k+1)%n
        i.push(j-n,j,b-n,b-n,j,b)
      }
    }
  }
  const skin=new T.BufferGeometry()
  skin.setAttribute('position',new T.Float32BufferAttribute(p,3))
  skin.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(p.length*2/3),2))
  skin.setIndex(i)
  skin.computeVertexNormals()
  add(skin,0x7e959c)
  for(const d of [-1,1]){
    oval(d*.13,.132,.939,.035,.031,.032,0x061525)
    oval(d*.136,.144,.963,.01,.01,.01,0x81ddee)
    oval(d*.05,.068,.987,.075,.056,.084,0xd9ddc7)
    for(let k=0;k<5;k++)pipe([d*.065,.05,.984],[d*(.22+k*.017),.02+.024*k,1.102-.026*k],.0026,0xbdccc9,.001)
    const flipper=new T.SphereGeometry(1,14,10)
    flipper.scale(.096,.056,.291).rotateY(-d*.74).rotateZ(-d*.36).translate(d*.365,-.084,.201)
    add(flipper,0x526d76)
    add(new T.SphereGeometry(1,12,8).scale(.125,.039,.22).rotateY(-d*.32).translate(d*.1,-.038,-.821),0x475765)
  }
  oval(0,.109,1.057,.055,.031,.023,0x263746)
  return finish()
}

export function seals(scene,clock,grain){
  const geometry=pelt()
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.36,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.sealTime=clock
    shader.uniforms.sealGrain={value:grain}
    shader.vertexShader='uniform float sealTime; varying vec3 coat;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      coat=position;
      float swing=4.61*sealTime+modelMatrix[3].x*.13;
      transformed.x+=.26*smoothstep(.05,1.06,-position.z)*sin(swing+position.z*2.9);
      transformed.y+=.076*sin(.56*swing)*smoothstep(.26,.55,abs(position.x));
    `)
    shader.fragmentShader='uniform sampler2D sealGrain; varying vec3 coat;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 pelage=vec2(coat.z+.37*coat.x,coat.y+.56*coat.x);
      vec3 fleck=texture2D(sealGrain,pelage*.47).rgb;
      float rim=1.-smoothstep(.014,.064,abs(fleck.g-.52));
      float cream=1.-smoothstep(-.19,.032,coat.y);
      float body=1.-smoothstep(.57,.78,coat.z);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.36+.63*fleck.r+.41*rim+.62*cream),body);
    `)
  }
  const family=Array.from({length:4},(_,i)=>{
    const seal=new T.Mesh(geometry,mat)
    seal.name='Ringed seal'
    seal.scale.setScalar(i%2?.81:1.2)
    scene.add(seal)
    return seal
  })
  // Sample historical positions for exhaled bubbles. This keeps the
  // ribbons curved during a tight turn and repeatable on a backwards seek.
  const n=24,air=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshBasicMaterial({color:0xb6eeff,transparent:true,opacity:.38,depthWrite:false}),4*n)
  air.frustumCulled=false
  air.name='Exhalation'
  scene.add(air)
  const obj=new T.Object3D()
  return t=>{
    for(let i=0;i<family.length;i++){
      const seal=family[i],{x,y,z,pitch,yaw,bank}=sealPath(t,i)
      seal.position.set(x,y,z)
      seal.rotation.set(pitch,yaw,bank,'YXZ')
      for(let k=0;k<n;k++){
        const phase=k*1.871+i,age=T.MathUtils.euclideanModulo(t+.16*phase,3)
        const p=sealPath(t-age,i)
        const size=(.029+.012*sin(phase))*sin(age*Math.PI/3)*T.MathUtils.smoothstep(-p.pitch,-.15,.71)
        const snout=seal.scale.x
        obj.position.set(p.x+snout*sin(p.yaw)*cos(p.pitch)+.16*age*sin(phase+age),
          p.y+.12-snout*sin(p.pitch)+age*(1.75+.23*cos(phase)),p.z+snout*cos(p.yaw)*cos(p.pitch))
        obj.scale.setScalar(size)
        obj.updateMatrix()
        air.setMatrixAt(i*n+k,obj.matrix)
      }
    }
    air.instanceMatrix.needsUpdate=true
  }
}
