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
  const gate=route.gates.at(-1)
  const radii=new T.Vector3(route.id==='fjord'?162:121,54,65)
  const mat=new T.ShaderMaterial({
    transparent:true,side:T.BackSide,depthWrite:false,
    defines:{STEPS:preset===8?32:[8,12,18,24][quality],NIGHT:wet?1:0},
    uniforms:{clock:{value:0},centre:{value:centre},radii:{value:radii},
      sun:{value:direction},mist:{value:billows()},inbound:{value:new T.Vector2(gate.x,gate.y)}},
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
      uniform vec2 inbound;
      uniform float clock;
      varying vec3 p;
      varying vec2 depthAB;
      float envelope(vec3 v,vec3 falloff){
        return 1.-dot(v*v,falloff);
      }
      float density(vec3 pos){
        vec3 d=pos/radii;
        // Cooler air spreads along the canyon floor. Three rising
        // cells shear at different heights, keeping some sky visible
        // between the crowns and the last gate as the wind changes.
        vec3 q=(pos+vec3(-2.24,.11,.27)*clock)*.012;
        q.x-=.19*d.y;
        float broad=texture(mist,q).r;
        float curl=texture(mist,q*3.44+vec3(.15*broad,clock*.013,0.)).r;
        float n=.68*broad+.32*curl;
        float core=envelope(d-vec3(.08,-.22,0.),vec3(1.34,9.8,1.48));
        float west=envelope(d-vec3(-.43,.15,-.16),vec3(6.4,4.1,3.6));
        float east=envelope(d-vec3(.36,.26,.11),vec3(8.1,3.1,2.65));
        float crown=envelope(d-vec3(-.03,.06,.18),vec3(12.,7.3,3.9));
        float cover=max(max(core,crown),max(west,east))+2.27*(n-.55);
        // A break in the low cloud keeps the runway in sight from the
        // last hoop. Preserve the denser banks above and on either side.
        vec2 gap=(pos.xy+centre.xy-inbound*.76)/vec2(22.,15.);
        float veil=mix(.055,1.,smoothstep(.75,2.25,length(gap)));
        return veil*smoothstep(.03,.71,cover)*smoothstep(.24,.74,n)
          * (1.-smoothstep(.76,1.,max(abs(d.z),max(abs(d.x),abs(d.y)))));
      }
      void main(){
        vec3 origin=cameraPosition-centre,ray=normalize(p-cameraPosition);
        // Axis-aligned replay cameras can be parallel to a box face.
        vec3 side=step(vec3(0.),ray)*2.-1.;
        vec3 inverseRay=side/max(abs(ray),vec3(1.e-6));
        vec3 farSide=(side*radii-origin)*inverseRay;
        vec3 nearSide=(-side*radii-origin)*inverseRay;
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
            float scatter=1.-exp(-.073*stepSize*mass);
            float l=clamp(.61+.32*pt.y/radii.y+.73*(mass-shadow)-.58*shadow,0.,1.);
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
          vec3 colour=mix(vec3(.23,.32,.48),vec3(1.86,1.65,1.41),l*l);
          float rim=pow(max(0.,dot(ray,sun)),6.)*(1.42-.91*opacity);
          colour+=vec3(.91,.65,.42)*rim*(l+.25);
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
    sun.intensity=power*(1-.42*coverage)
  }
}

// Distant lenticular banks drape over the ridges. World-fixed layers
// preserve parallax through the return leg and in the rear mirrors.
export function ridgeMist(scene,noise,clock,wet,fjord,bridge){
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{map:{value:noise},clock,shade:{value:new T.Color(wet?0x356287:fjord?0xd4f1ff:0xffcc91)}},
    vertexShader:`
      varying vec2 local;
      varying vec3 world;
      varying float veil;
      void main(){
        // In a grazing view an entire sheet can cross the near plane
        // in one frame. Fade by perpendicular depth, not centre distance.
        vec3 toEye=cameraPosition-instanceMatrix[3].xyz;
        veil=smoothstep(6.,112.,abs(dot(instanceMatrix[2].xyz,toEye)));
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
      varying float veil;
      void main(){
        vec2 q=vec2(world.x+world.z*.51-3.2*clock,world.y*1.85);
        vec4 m=texture2D(map,q*.00089);
        float n=dot(m.rgb,vec3(.84,.33,.12));
        vec2 d=(local-.5)*2.;
        float haze=smoothstep(.06,.83,n-.7*dot(d,d))*(1.-smoothstep(.66,1.,dot(d,d)));
        haze*=veil*(1.-smoothstep(650.,1700.,distance(world,cameraPosition)));
        gl_FragColor=vec4(shade*(.7+n*.5),haze*.53);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,28)
  const instance=new T.Object3D()
  mesh.name='Ridge mist'
  const low=[]
  for(let i=0;i<mesh.count;i++){
    const a=i*2.4,r=i%3===1?420:635
    instance.position.set(Math.sin(a)*r,(fjord?145:90)+92*Math.cos(i*41),Math.cos(a)*r-(fjord?475:315))
    // Only the low banks at the Canyon bridge descend with the deck.
    if(bridge&&instance.position.y<40&&Math.abs(instance.position.x-bridge.x)<100)
      instance.position.y+=bridge.y
    instance.rotation.y=a
    instance.scale.set(493+113*Math.sin(i),fjord?94:72,1)
    instance.updateMatrix()
    mesh.setMatrixAt(i,instance.matrix)
    if(instance.position.y<40)low.push({
      x:instance.position.x,y:instance.position.y,z:instance.position.z,
      normalX:Math.sin(a),normalZ:Math.cos(a),halfWidth:instance.scale.x*.5
    })
  }
  scene.add(mesh)
  // Hand off to actual depth fog inside the low banks. The camera, not
  // the car, controls the transition for flybys and arbitrary replay seeks.
  return eye=>{
    let transmission=1
    for(const {x,y,z,normalX:nx,normalZ:nz,halfWidth} of low){
      const dx=eye.x-x,dz=eye.z-z
      const across=(nz*dx-nx*dz)/halfWidth
      const depth=(nx*dx+nz*dz)/149
      const height=(eye.y-y)/42
      const density=1-T.MathUtils.smoothstep(across*across+height*height+depth*depth,0,1)
      transmission*=1-density*.68
    }
    return 1-transmission
  }
}
