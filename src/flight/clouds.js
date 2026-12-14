// Wind, shadow and density share world space. The driver passes through
// one finite volume after the last timing hoop on each approach.
import * as T from 'three'

export function cloudCentre(route) {
  const s=route.gates.at(-1).s+77
  return new T.Vector3(0,route.reference(s).y+5,route.launch-s)
}

// Tile four octaves of smooth noise into one R8 volume. All ray samples
// then cost one filtered fetch, with no per-frame texture generation.
function billows() {
  const n=64,data=new Uint8Array(n*n*n)
  let seed=17471
  function random(){
    seed=Math.imul(seed,1664525)+1013904223>>>0
    return seed/4294967296
  }
  for (const size of [4,8,16,32]){
    const grid=Float32Array.from({length:size**3},random)
    const mask=size-1
    const indices=Array.from({length:n},(_,i)=>{
      const p=i*size/n,d=Math.floor(p),f=p-d
      return [d,(d+1)&mask,f*f*(3-2*f)]
    })
    const {lerp}=T.MathUtils
    let i=0
    for(const [z0,z1,w] of indices)for(const [y0,y1,v] of indices){
      const a=(z0*size+y0)*size,b=(z0*size+y1)*size
      const c=(z1*size+y0)*size,d=(z1*size+y1)*size
      for(const [x,y,u] of indices){
        const bottom=lerp(lerp(grid[a+x],grid[a+y],u),lerp(grid[b+x],grid[b+y],u),v)
        const top=lerp(lerp(grid[c+x],grid[c+y],u),lerp(grid[d+x],grid[d+y],u),v)
        data[i++]+=lerp(bottom,top,w)*540/size
      }
    }
  }
  const noise=new T.Data3DTexture(data,n,n,n)
  noise.format=T.RedFormat
  noise.minFilter=noise.magFilter=T.LinearFilter
  noise.wrapS=noise.wrapT=noise.wrapR=T.RepeatWrapping
  noise.needsUpdate=true
  return noise
}

export function cloudBank(scene,route,{wet,quality,preset},direction){
  const centre=cloudCentre(route)
  const radii=new T.Vector3(route.id==='fjord'?162:121,54,65)
  const mat=new T.ShaderMaterial({
    transparent:true,side:T.BackSide,depthWrite:false,
    defines:{STEPS:preset===8?32:[8,12,18,24][quality],NIGHT:wet?1:0},
    uniforms:{clock:{value:0},centre:{value:centre},radii:{value:radii},
      sun:{value:direction},mist:{value:billows()}},
    vertexShader:`
      varying vec3 p;
      varying vec2 depthAB;
      void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        depthAB=vec2(-projectionMatrix[2][2],projectionMatrix[3][2]);
      }`,
    fragmentShader:`
      uniform highp sampler3D mist;
      uniform vec3 sun,centre,radii;
      uniform float clock;
      varying vec3 p;
      varying vec2 depthAB;
      float density(vec3 pos){
        vec3 d=pos/radii;
        vec3 q=(pos+vec3(-2.24,.11,.27)*clock)*.0083;
        float n=texture(mist,q).r+.33*texture(mist,q*3.21+vec3(0.,clock*.006,0.)).r;
        float cover=1.-dot(d,d)+1.31*(n-.72);
        return smoothstep(.07,.72,cover)*smoothstep(.28,.86,n)
          * (1.-smoothstep(.8,1.,max(abs(d.z),max(abs(d.x),abs(d.y)))));
      }
      void main(){
        vec3 origin=cameraPosition-centre,ray=normalize(p-cameraPosition);
        vec3 farSide=(sign(ray)*radii-origin)/ray;
        vec3 nearSide=(-sign(ray)*radii-origin)/ray;
        // Leave the camera car and its instruments clear inside the mist.
        float start=max(14.,max(nearSide.x,max(nearSide.y,nearSide.z)));
        float end=min(farSide.x,min(farSide.y,farSide.z));
        if(end<=start)discard;
        float stepSize=(end-start)/float(STEPS);
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        vec3 pt=origin+ray*(start+jitter*stepSize);
        float attenuation=1.,light=0.,first=end;
        for(int i=0;i<STEPS;i++){
          float mass=density(pt);
          if(mass>.005){
            first=min(first,dot(pt-origin,ray));
            float shadow=density(pt+sun*13.);
            float scatter=1.-exp(-.089*stepSize*mass);
            float l=clamp(.62+.34*pt.y/radii.y+.66*(mass-shadow)-.52*shadow,0.,1.);
            light+=attenuation*scatter*l;
            attenuation*=1.-scatter;
            if(attenuation<.01)break;
          }
          pt+=ray*stepSize;
        }
        float opacity=1.-attenuation;
        if(opacity<.002)discard;
        // Depth-test against the entry surface, even when the eye is
        // inside the bank. Close aircraft and gate rims remain in front.
        float depth=-first*(mat3(viewMatrix)*ray).z;
        gl_FragDepth=.5+.5*(depthAB.x+depthAB.y/max(.1,depth));
        float l=light/opacity;
        #if NIGHT
          vec3 colour=mix(vec3(.012,.024,.065),vec3(.15,.3,.45),l*l);
        #else
          vec3 colour=mix(vec3(.21,.34,.51),vec3(1.96,1.74,1.43),l*l);
          colour+=vec3(.86,.61,.37)*pow(max(0.,dot(ray,sun)),5.)*(l+.25);
        #endif
        gl_FragColor=vec4(colour,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const cloud=new T.Mesh(new T.BoxGeometry(2,2,2),mat)
  cloud.name='Approach cloud'
  cloud.position.copy(centre)
  cloud.scale.copy(radii)
  cloud.renderOrder=8
  scene.add(cloud)
  const sun=scene.children.find(o=>o.isDirectionalLight)
  const power=sun.intensity
  return (t,car)=>{
    mat.uniforms.clock.value=t
    const r=car.position.distanceTo(centre)
    const coverage=1-T.MathUtils.smoothstep(r,20,77)
    sun.intensity=power*(1-.79*coverage)
  }
}

// Distant lenticular banks drape over the ridges. World-fixed layers
// preserve parallax through the return leg and in the rear mirrors.
export function ridgeMist(scene,noise,clock,wet,fjord){
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{map:{value:noise},clock,shade:{value:new T.Color(wet?0x356287:fjord?0xd4f1ff:0xffcc91)}},
    vertexShader:`
      varying vec2 local;
      varying vec3 world;
      void main(){
        local=uv;
        world=(instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform sampler2D map;
      uniform float clock;
      uniform vec3 shade;
      varying vec2 local;
      varying vec3 world;
      void main(){
        vec2 q=vec2(world.x+world.z*.51-3.2*clock,world.y*1.85);
        vec4 m=texture2D(map,q*.00089);
        float n=dot(m.rgb,vec3(.84,.33,.12));
        vec2 d=(local-.5)*2.;
        float haze=smoothstep(.06,.83,n-.7*dot(d,d))*(1.-smoothstep(.66,1.,dot(d,d)));
        haze*=1.-smoothstep(650.,1700.,distance(world,cameraPosition));
        gl_FragColor=vec4(shade*(.7+n*.5),haze*.53);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,28)
  const instance=new T.Object3D()
  mesh.name='Ridge mist'
  for(let i=0;i<mesh.count;i++){
    const a=i*2.4,r=i%3===1?420:635
    instance.position.set(Math.sin(a)*r,(fjord?145:90)+92*Math.cos(i*41),Math.cos(a)*r-(fjord?475:315))
    instance.rotation.y=a
    instance.scale.set(493+113*Math.sin(i),fjord?94:72,1)
    instance.updateMatrix()
    mesh.setMatrixAt(i,instance.matrix)
  }
  scene.add(mesh)
}
