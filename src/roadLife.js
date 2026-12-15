// Sun attenuation, spectator response and debris all use the race clock.
// There is no animation history to reconstruct when a replay seeks.
import * as T from 'three'
import {portTraffic} from './portTraffic.js'
import {marshals} from './marshals.js'

const {floor,max,min}=Math
const smooth=x=>(x=min(1,max(0,x)),x*x*(3-2*x))

// Trilinear repeat sampling equivalent to texture(cumulus,p) at mip zero.
function sample(image,x,y,z){
  const {data,width:n}=image
  x=x*n-.5;y=y*n-.5;z=z*n-.5
  const a=floor(x), b=floor(y), c=floor(z)
  const mask=n-1
  let density=0
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){
    const start=((b+j&mask)+(c+i&mask)*n)*n
    const l=data[start+(a&mask)],r=data[start+(a+1&mask)]
    density+=(l+(x-a)*(r-l))*(j?y-b:1-y+b)*(i?z-c:1-z+c)
  }
  return density/255
}

// Follow the ray to the sun through the moving volume used in daylight.js.
// Integrate broad density only. Soft penumbrae keep the lighting gradual
// when running under the edge of a bank at racing speed.
export function cloudLight(sky,eye,desert=false){
  if(!sky.cloudSteps.value||sky.night.value)return 1
  const sun=sky.sun.value,wind=sky.wind.value,image=sky.cumulus.value.image
  if(sun.y<=.04)return 1
  const u=eye.x*.00009+.0014*wind,v=eye.z*.00009+.00051*wind
  let shade=0
  for(let i=0;i<8;i++){
    const f=(i+.5)/8, d=(.37+.142*f)/(sun.y+.081)
    const x=u+sun.x*d,y=v+sun.z*d,z=.33+sun.y*d
    const vapour=sample(image,x,y,z)-.115*(2*f-1)**2
    shade+=smooth((vapour-.363)/.30)
  }
  const beam=smooth((sun.y-.04)/.115)*(1-.86*sky.front.value)
  // A second wispy, higher layer blows across the sun faster than the deck.
  const veil=sample(image,eye.x*.00017+.0037*wind,eye.z*.00017+.0011*wind,.87)
  return 1-beam*(.34*shade/8+.14*smooth((veil-.34)/.4))*(desert?.68:1)
}

// Sparse airborne seed, sand and pollen. A world-anchored repeating volume
// follows the active view and fades at every edge, including mirrors.
export function motes(scene,clock,desert){
  let seed=70431
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const size=desert?1200:630
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:3*size},rng),3))
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock,sand:{value:desert},density:{value:1}},
    vertexShader:`
      varying float opacity;
      uniform float clock,density;
      uniform bool sand;
      void main(){
        vec3 extent=vec3(67.,26.,68.);
        float strength=position.z*2.5+.42;
        float phase=.72*clock+position.x*53.;
        vec3 flow=vec3(-1.9*strength,-.26-position.y,-.76*strength)*clock;
        flow+=vec3(sin(phase),1.64*cos(phase*.73),.41*cos(phase));
        vec3 p=mod(position*extent+flow-cameraPosition+.5*extent,extent)-.5*extent;
        vec3 side=abs(2.*p/extent);
        vec4 eye=viewMatrix*vec4(cameraPosition+p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((12.+13.*position.x)/max(1.,-eye.z),1.,3.);
        float edge=1.-smoothstep(.58,1.,max(side.x,max(side.y,side.z)));
        float facing=max(0.,dot(normalize(vec3(-.52,.41,-.78)),p/max(1.,length(p))));
        opacity=density*(.155+.58*facing*facing)*edge*smoothstep(1.1,4.,-eye.z)*(sand?.78:1.);
      }`,
    fragmentShader:`
      varying float opacity;
      uniform bool sand;
      void main(){
        float shape=1.-smoothstep(.03,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(sand?vec3(1.,.57,.24):vec3(1.4,1.3,.79),opacity*shape);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const swarm=new T.Points(geometry,mat)
  swarm.name=desert?'Windblown ochre':'Afternoon pollen'
  swarm.frustumCulled=false
  scene.add(swarm)
  return swarm
}

export function roadLife(scene,track){
  const player={value:new T.Vector3()},clock={value:0},desert=track.id==='dune'
  const port=track.id==='azur'?portTraffic(scene):null
  const crew=marshals(scene,track.id)
  const air=motes(scene,clock,desert)
  const environment=scene.userData.atmosphere
  let baseline=0,last=null
  function update(time,night,quality=2,s=0){
    const p=player.value.copy(track.sample(Number.isFinite(s)?s:0).pos)
    clock.value=time
    air.visible=!night&&quality>0
    air.geometry.setDrawRange(0,Math.floor(air.geometry.attributes.position.count*min(1,.3*quality+.1)))
    crew(time,night,p)
    port?.(time,night)
    if(!environment)return
    const {light,sky}=environment
    // Some atmosphere modes refresh light power every frame, others only
    // when switching weather. Never accumulate attenuation across frames.
    if(light.intensity!==last)baseline=light.intensity
    last=light.intensity=baseline*cloudLight(sky,p,desert)
    air.material.uniforms.density.value=1-smooth((sky.front.value-.18)/.6)
    air.visible=air.visible&&sky.front.value<.78
  }
  return {player,update}
}
