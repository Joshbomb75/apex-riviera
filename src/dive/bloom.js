// Cold-water comb jellies and luminous plankton. Geometry is drawn in
// instanced batches. Vertex motion, fine radial ribs and light pulses all
// use simulation time so a paused or scrubbed replay has no hidden state.
import * as T from 'three'
import {random} from './base.js'
import {along} from './channel.js'
import {gates} from './course.js'

const {cos,sin,PI}=Math
const tau=2*PI

function medusa(detail){
  const points=[],rows=[],indices=[]
  // One connected bell with a scalloped skirt. Store cylindrical coordinates
  // per vertex rather than atan() in the fragment to retain a clean seam.
  function strip(width,height,point){
    const start=rows.length/2
    for(let i=0;i<=height;i++)for(let j=0;j<=width;j++){
      const x=j/width,y=i/height
      points.push(...point(x,y))
      rows.push(x,y)
      const k=start+i*(width+1)+j
      if(i&&j)indices.push(k-width-2,k-1,k,k-width-2,k,k-width-1)
    }
  }
  strip(detail>=2?40:24,detail>=2?15:11,(x,y)=>{
    const a=tau*x,h=1.89*y
    const r=sin(h)*(1+.051*cos(10*a)*y)
    return [r*cos(a),.79*cos(h)+.066*cos(10*a)*y*y,r*sin(a)]
  })
  // Each of ten oral arms narrows and twists as it trails the bell.
  // Negative y texture coordinates distinguish tentacles from the dome.
  const start=rows.length/2
  const n=detail>=3?10:7
  for(let i=0;i<n;i++){
    const phase=i*tau/n
    strip(3,detail>=3?15:10,(x,y)=>{
      const a=phase+.27*sin(y*5+phase)
      const r=(.39+.31*sin(phase*3))*(1-.28*y)
      const width=(i%2?.045:.109)*(1-.87*y)
      return [r*cos(a)+width*cos(tau*x),.01-(1.71+.83*(1+cos(phase*4)))*y,
        r*sin(a)+width*sin(tau*x)]
    })
  }
  for(let k=2*start+1;k<rows.length;k+=2)rows[k]=-rows[k]-.01
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(rows,2))
  geo.setIndex(indices)
  return geo
}

const vertexShader=`
  uniform float clock;
  varying vec2 tex;
  varying float seed,dist,pulse,edge;
  void main(){
    tex=uv;
    vec3 p=position;
    seed=instanceMatrix[3].z*.76;
    float phase=clock*1.92+seed;
    float stroke=sin(phase);
    float arm=max(0.,-uv.y);
    pulse=.55+.45*sin(phase-6.*arm);
    p.xz*=1.+.115*stroke;
    p.y*=1.-.17*stroke;
    p.y+=.69*sin(phase*.5);
    p.x+=.39*sin(phase*.36)+arm*(.43*sin(phase-5.*arm)+.18*sin(seed-17.*arm));
    p.z+=arm*.33*cos(phase+8.*arm);
    vec4 eye=modelViewMatrix*instanceMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eye;
    dist=length(eye.xyz);
    vec3 normal=mat3(modelViewMatrix)*mat3(instanceMatrix)*vec3(position.x,position.y*1.5,position.z);
    edge=1.-abs(dot(normalize(eye.xyz),normalize(normal)));
  }`

const fragmentShader=`
  varying vec2 tex;
  varying float seed,dist,pulse,edge;
  void main(){
    float w=tex.y;
    float a=tex.x*6.2831853;
    vec3 tint=mix(vec3(.014,1.3,1.6),vec3(.91,.13,1.58),.51+.49*sin(seed*2.));
    float stripes=pow(max(0.,cos(a*10.+.27*sin(w*8.))),11.);
    float skirt=smoothstep(.89,1.,w);
    float spark=pow(max(0.,sin(w*39.+seed+pulse*6.)),4.);
    float glow;
    if(w>=0.){
      glow=.19+edge*edge*.74+.7*skirt+.54*stripes*(.4+spark);
      tint+=vec3(.55,.58,.61)*stripes*spark;
    }else{
      glow=(1.+w)*(.35+.62*pulse+.54*spark);
    }
    float fog=exp(-dist*.021)*smoothstep(1.8,7.,dist);
    gl_FragColor=vec4(tint*(.59+.6*pulse),glow*fog);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

// Each cluster has a weak scattering halo, bounded in world units. The same
// shader handles points of light caught by shallow currents. Flare brightness
// is distance-attenuated and the solid rock and gate depth test still apply.
function glowCloud(scene,clock,emitters){
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  geo.instanceCount=emitters.length/4
  geo.setAttribute('source',new T.InstancedBufferAttribute(new Float32Array(emitters),4))
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock},
    vertexShader:`
      attribute vec4 source;
      uniform float clock;
      varying vec2 st;
      varying float intensity,hue;
      void main(){
        float phase=source.z*.76;
        vec3 p=source.xyz;
        p.y+=source.w>.69?.38*sin(clock+phase*.5):.08*sin(clock*2.+phase);
        vec4 eye=viewMatrix*vec4(p,1.);
        float d=length(eye.xyz);
        eye.xy+=position.xy*source.w;
        st=uv-.5;
        intensity=(.69+.31*sin(phase+clock*1.92))*exp(-d*.016)*smoothstep(1.,6.,d);
        hue=.51+.49*sin(phase*2.);
        intensity*=source.w>2.?.29:1.92;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float intensity,hue;
      void main(){
        float r=dot(st,st);
        float a=exp(-r*21.)+.48*exp(-r*187.);
        vec3 tint=mix(vec3(.018,1.25,1.6),vec3(.76,.07,1.67),hue);
        gl_FragColor=vec4(tint,intensity*a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const m=new T.Mesh(geo,material)
  m.frustumCulled=false
  m.name='Cold light'
  scene.add(m)
}

export function bloom(scene,clock,detail){
  const rand=random(84761)
  const lights=[],placements=[]
  // Keep a clear corridor through each gate. Vary height, scale and family
  // density for parallax between isolated animals and the larger outcrops.
  for(const [x,y,ds] of [
    [-21,-4,-346],[22,3,-287],[-19,1,-223],[24,-1,-157],[-21,-3,-107],
    [21,5,-63],[-22,-2,-7],[21,-3,39],[-22,3,78],
    [21,-2,132],[21,1,211],[22,-4,283],[-22,-3,363]
  ]){
    const s=gates[1].s+ds
    const n=[3,4,5,6,8][detail]
    for(let i=0;i<n;i++){
      const p=along(s+rand()*23-11,2,x+Math.sign(x)*rand()*6,y+rand()*8-4)
      const scale=i===0?1.94:.68+1.06*rand()
      placements.push({p,scale})
      lights.push(p.x,p.y,p.z,scale*7.4)
    }
    for(let i=0;i<16+detail*9;i++){
      const lag=rand()*33-14
      const point=along(s-lag,2,x+Math.sign(x)*rand()*5,
        y+sin(lag*.28)*2.6-5+rand()**2*8)
      lights.push(point.x,point.y,point.z,.16+rand()**4*.53)
    }
  }
  const mat=new T.ShaderMaterial({uniforms:{clock},vertexShader,fragmentShader,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending})
  const geometry=medusa(detail)
  // Tile the deep route so a mirror sees only the nearest one or two groups.
  for(let i=0;i<placements.length;i+=14){
    const chunk=placements.slice(i,i+14)
    const mesh=new T.InstancedMesh(geometry,mat,chunk.length)
    const transform=new T.Object3D()
    chunk.forEach(({p,scale},j)=>{
      transform.position.copy(p)
      transform.rotation.set((rand()-.5)*.68,rand()*tau,(rand()-.5)*.91)
      transform.scale.setScalar(scale)
      transform.updateMatrix()
      mesh.setMatrixAt(j,transform.matrix)
    })
    mesh.name='Ice medusae'
    scene.add(mesh)
  }
  glowCloud(scene,clock,lights)
}
