// Small slabs break away from actual exposed ice vertices. All travel is
// on the far side of the shelf, outside the navigable flight envelope.
import * as T from 'three'
const {sin,cos,sqrt,max}=Math

export function iceFall(top,t,j){
  const period=11.4+1.8*sin(top.z)
  const phase=T.MathUtils.euclideanModulo(t+.36*top.x+.031*j,period)
  const drop=sqrt(max(0,top.y+46)/4.905)
  const impact=phase-drop
  return {
    x:top.x-(4.5+.86*sin(j*1.12))*phase,
    y:top.y-4.905*phase*phase,
    z:top.z+phase*1.65*sin(j*.75),
    size:(.49+.62*(1+cos(1.37*j)))*T.MathUtils.smoothstep(phase,0,.49)*(1-T.MathUtils.smoothstep(impact,0,.19)),
    impact,phase
  }
}

export function calving(scene,sources,clock,quality,wet){
  if(quality<1||!sources.length)return
  const n=quality>=3?18:10
  const mat=new T.MeshStandardMaterial({flatShading:true,roughness:.31,color:0x9addf2,emissive:wet?0x082240:0x12485c})
  const chunks=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),mat,n*sources.length)
  chunks.name='Falling ice'
  chunks.frustumCulled=false
  scene.add(chunks)
  const obj=new T.Object3D()
  const p=new T.BufferGeometry()
  const positions=[],seed=[]
  for(const source of sources)for(let i=0;i<104*quality;i++){
    positions.push(source.x,source.y,source.z)
    seed.push((.5+.5*sin(7.31*i)),(.5+.5*cos(12.53*i)),(.5+.5*sin(11.5143*i)))
  }
  p.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  p.setAttribute('seed',new T.Float32BufferAttribute(seed,3))
  const mist=new T.Points(p,new T.ShaderMaterial({
    uniforms:{clock,night:{value:wet}},transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 seed;
      varying float fade;
      uniform float clock;
      void main(){
        float period=11.4+1.8*sin(position.z);
        float phase=mod(clock+.36*position.x-.49*seed.y,period);
        float hit=sqrt(max(0.,position.y+46.)/4.905);
        float impact=max(0.,phase-hit);
        float age=min(phase,hit);
        vec3 p=position-vec3(4.52*age,4.905*age*age,0.);
        vec3 speed=vec3(6.*seed.x-6.,6.+11.*seed.y,8.*seed.z-4.);
        p+=vec3(.6-seed.z,seed.x,1.7*seed.y-.96)*age;
        p+=speed*impact;
        p.y-=4.905*impact*impact;
        vec4 eye=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((210.+510.*seed.y+960.*impact)/max(2.,-eye.z),1.,18.);
        fade=(.24+.25*seed.z)*smoothstep(.1,.68,phase)*(1.-smoothstep(.65,2.9,impact))*smoothstep(-46.,-42.,p.y);
      }`,
    fragmentShader:`
      varying float fade;
      uniform bool night;
      void main(){
        float mist=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(night?vec3(.25,.47,.75):vec3(.9,1.16,1.38),mist*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  mist.name='Ice plume'
  mist.frustumCulled=false
  scene.add(mist)
  return t=>{
    for(let i=0;i<sources.length;i++)for(let j=0;j<n;j++){
      const {x,y,z,size,phase}=iceFall(sources[i],t,j)
      obj.position.set(x,y,z)
      obj.rotation.set(phase*1.76+j,phase+j*2.2,phase*.391)
      obj.scale.set(size*.77,size*1.64,size)
      obj.updateMatrix()
      chunks.setMatrixAt(i*n+j,obj.matrix)
    }
    chunks.instanceMatrix.needsUpdate=true
  }
}
