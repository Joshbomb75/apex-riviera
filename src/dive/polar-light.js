import * as T from 'three'

// The road mesh, station lamps and halo on the car sample the same field.
// Store it at road vertices once, independently of the active camera.
export const labs=[
  [-32,-99,-1,true],[41,-213,1],[-39,-1665,-1,true],[67,-1825,1],
  [190,-1444,1],[398,-543,-1,true],[463,-333,1],[384,-202,-1]
]

export function stationLight(x,z){
  let value=0
  for(const [a,b] of labs){
    const dx=(x-a)/39,dz=Math.max(0,Math.abs(z-b)-29)/28
    value=Math.max(value,Math.exp(-dx*dx-dz*dz))
  }
  return value
}

// Broaden the bottom curtain of the sky for reflection in rough surfaces.
// Use the same two angular harmonics and noise coordinates as the sky dome.
// Evaluate with the reflected world direction so turning the camera or
// banking the car does not move the lights with the player.
export const auroraLobe=`
  vec3 polarSky(vec3 d,sampler2D grain,float t){
    float a=atan(d.x,d.z)*.159154943;
    a+=.023*sin(a*31.416+.17*t)+.015*cos(a*18.85+.085*t);
    a+=.028*d.y;
    vec4 phase=texture2D(grain,vec2(a,.613+.003*t));
    vec4 ripple=texture2D(grain,vec2(a*2.2+.0015*t,.613+.003*t));
    float h=d.y-.033-phase.r*.16-.047*ripple.r;
    float curtain=exp(-abs(h-.031)*8.);
    vec3 light=mix(vec3(.014,.88,.56),vec3(.34,.084,.85),smoothstep(.03,.3,h));
    return light*(.2+.66*phase.b+.28*ripple.g)*curtain;
  }
`

// Suppress the baked city strips on paint in the open tundra. The overhead
// illumination follows the moving sky while the two existing car lights
// pick up the port-side amber and starboard cyan from passing lamp posts.
export function polarLamps(hemi,sun,lamps,car,t,immersion){
  const {x,z}=car.position
  const port=stationLight(x,z),field=.5+.5*Math.sin(.22*t+.012*x+.006*z)
  const air=1-immersion
  hemi.color.r*=1-.55*air
  hemi.color.g*=1+(.31+.27*field)*air
  sun.color.r*=1-.52*air
  sun.color.g*=1+.28*field*air
  for(let i=0;i<lamps.length;i++){
    const lamp=lamps[i]
    lamp.color.setHex(i?0x66d6ff:0x33ffd6)
    if(i===0)lamp.color.lerp(amber,Math.min(1,1.6*port))
    lamp.color.lerp(i?blue:amber,immersion)
    lamp.intensity=(17+7*field+21*port)*air+58*immersion
  }
}
const blue=new T.Color(0x67dfff),amber=new T.Color(0xffb990)

// Forward scattering from tiny crystals around each luminaire. One batched
// camera-facing quad per lamp, depth-tested against roofs, cars and barriers.
export function lampMist(scene,bulbs){
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  geo.instanceCount=bulbs.length/4
  geo.setAttribute('lamp',new T.InstancedBufferAttribute(new Float32Array(bulbs),4))
  const mat=new T.ShaderMaterial({
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 lamp;
      varying vec2 st;
      varying vec3 tint;
      void main(){
        vec4 p=viewMatrix*vec4(lamp.xyz,1.);
        float dist=-p.z;
        p.xy+=position.xy*(lamp.w==0.?3.5:7.);
        st=uv-.5;
        tint=lamp.w>0.?vec3(1.,.34,.056):vec3(.16,.86,1.);
        tint*=(1.-smoothstep(59.,233.,dist))*smoothstep(.8,5.,dist)*(lamp.w==0.?.25:.68);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 tint;
      void main(){
        float r=dot(st,st);
        float spread=max(0.,1.-4.*r);
        float power=spread*spread/(1.+81.*r);
        gl_FragColor=vec4(tint,power);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const lights=new T.Mesh(geo,mat)
  lights.frustumCulled=false
  lights.name='Station light scatter'
  scene.add(lights)
}
