import * as T from 'three'

export function configureAir(scene,{quality,preset},seaLevel){
  const state=scene.userData.atmosphere
  state.sky.cloudSteps.value=quality>=3?(preset===8?10:6):quality>=2?4:0
  state.seaLevel=seaLevel
}

// Sample the low mist along the eye ray. Where a
// directional shadow map is available, gather samples of the sunlight
// passing between buildings, fence posts and trees. The shadow matrix is
// orthographic, so only the endpoints need to be transformed.
export function aerialUniforms(){
  return {
    sunShadows:{value:null},
    viewToSun:{value:new T.Matrix4()},
    viewToLand:{value:new T.Matrix4()},
    beamColour:{value:new T.Color()},
    beamDir:{value:new T.Vector3()},
    air:{value:new T.Vector4()},
  }
}

export function updateAir(u,scene,camera){
  const state=scene?.userData?.atmosphere
  u.sunShadows.value=null
  u.air.value.set(0,0,0,0)
  if(!state)return
  const {light,sky,venue}=state
  // Beneath the ice the underwater medium takes over both scattering
  // and light shafts. Blend through the surface at the camera, not the car.
  const above=state.seaLevel===undefined?1:T.MathUtils.smoothstep(
    camera.position.y,state.seaLevel-.45,state.seaLevel+1)
  if(!above)return
  const shadow=light.shadow
  const gold=sky.gold.value,front=sky.front.value,night=sky.night.value
  const map=!night&&shadow.map?.texture
  u.sunShadows.value=map||null
  if(map)u.viewToSun.value.multiplyMatrices(shadow.matrix,camera.matrixWorld)
  u.viewToLand.value.copy(camera.matrixWorld)
  u.beamDir.value.copy(sky.sun.value).transformDirection(camera.matrixWorldInverse)
  u.beamColour.value.copy(light.color)
  u.air.value.set(map?above*(1-.88*front)*(.83+.82*gold):0,
    above*(venue==='dune'?1.2:venue==='summit'?.91:.74),sky.wind.value,night?1:0)
}

export const aerialShader=`
  uniform sampler2D sunShadows;
  uniform mat4 viewToSun,viewToLand;
  uniform vec3 beamColour,beamDir;
  uniform vec4 air;

  vec3 inScatter(vec3 eye){
    if(air.y<=0.||eye.z> -4.)return vec3(0.);
    float d=min(240.,length(eye));
    vec3 ray=normalize(eye);
    vec3 at=(viewToLand*vec4(ray*d*.65,1.)).xyz;
    // Thin, wind-driven, world-space low mist banks. Fade above the deck
    // and along steep sky rays. Keep the local air clear in the cockpit.
    float drift=air.z*.75;
    float pocket=.5+.22*sin(.031*at.x+.021*at.z+drift*.033)
                   +.26*sin(.014*at.x-.046*at.z+drift*.06);
    float fog=air.y*smoothstep(17.,190.,d)*(.46+.54*pocket)
           *exp(-.074*max(0.,at.y-3.-5.*pocket));
    vec3 result=fog*mix(vec3(.105,.138,.177),vec3(.012,.022,.046),air.w);
    if(air.x<=0.)return result;
    float mu=max(0.,dot(ray,beamDir));
    float strength=.006+.125*pow(mu,5.)+.175*pow(mu,24.);
    float span=min(55.,d-1.);
    vec3 start=viewToSun[3].xyz;
    vec3 delta=mat3(viewToSun)*ray*span;
    // Interleaved gradient noise avoids visible slices across the sun
    // shafts. The transport pass filters the integration in screen space.
    float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    float light=0.;
    for(int i=0;i<10;i++){
      vec3 q=start+delta*((float(i)+offset)*.1);
      float border=max(abs(q.x-.5),abs(q.y-.5));
      vec4 texel=texture2D(sunShadows,clamp(q.xy,.001,.999));
      // Three.js packs the most significant byte in red.
      float depthValue=dot(texel,vec4(.99609375,.003890991,.000015199,.0000000596));
      float visible=step(q.z-.0003,depthValue);
      light+=visible*(1.-smoothstep(.435,.499,border));
    }
    return result+beamColour*(air.x*strength*.1*light*(1.-exp(-.023*span)));
  }
`

// Build a small periodic density volume once, not a 2D sky image. Cubic
// interpolation keeps bright cloud rims smooth under changes in sun bearing.
let vapor
export function cloudVolume(){
  if(vapor)return vapor
  const n=64, count=n**3, values=new Float32Array(count)
  let seed=709931
  for(const cells of [4,8,16,32,64]){
    const grid=Float32Array.from({length:cells**3},()=>{
      seed=Math.imul(seed,1664525)+1013904223>>>0
      return seed/4294967296-.5
    })
    const ease=t=>t*t*(3-2*t)
    const mix=(a,b,f)=>a+(b-a)*f
    const stride=cells/n, mask=cells-1, weight=Math.pow(4/cells,.86)
    for(let k=0;k<count;k++){
      const x=(k%n)*stride,y=((k/n|0)%n)*stride,z=(k/(n*n)|0)*stride
      const a=x|0, b=y|0, c=z|0
      const i=(a+1)&mask,j=(b+1)&mask,l=(c+1)&mask
      const p=ease(x-a),q=ease(y-b),r=ease(z-c)
      const x0=cells*(b+c*cells),x1=cells*(j+c*cells)
      const x2=cells*(b+l*cells),x3=cells*(j+l*cells)
      values[k]+=weight*mix(
        mix(mix(grid[x0+a],grid[x0+i],p),mix(grid[x1+a],grid[x1+i],p),q),
        mix(mix(grid[x2+a],grid[x2+i],p),mix(grid[x3+a],grid[x3+i],p),q),r)
    }
  }
  const tex=new T.Data3DTexture(Uint8Array.from(values,v=>T.MathUtils.clamp(128+164*v,0,255)),n,n,n)
  tex.format=T.RedFormat
  tex.name='Cumulus density'
  tex.generateMipmaps=true
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
  tex.needsUpdate=true
  return vapor=tex
}

export const cloudShader=`
  uniform highp sampler3D cumulus;
  uniform int cloudSteps;
  float vapour(vec3 p){
    return texture(cumulus,p).r+.19*(texture(cumulus,p*3.23).r-.5);
  }
  vec3 cumulusLayer(vec3 backdrop,vec3 d,float mu){
    if(cloudSteps<1||d.y<.034)return backdrop;
    // Intersection with an elevated slab. Wind advection and camera
    // parallax are independent of the distant, higher cirrus sheet.
    vec3 point=vec3(cameraPosition.xz*.00009+vec2(.0014,.00051)*wind,.33);
    vec3 slope=d.xzy/(d.y+.081);
    point+=.37*slope;
    vec3 sum=vec3(0.);
    float transmittance=1.;
    vec3 fill=mix(vec3(.33,.414,.56),vec3(.158,.112,.21),gold);
    vec3 beam=mix(vec3(1.15,1.08,.96),vec3(1.45,.49,.21),gold);
    for(int i=0;i<10;i++){
      if(i>=cloudSteps)break;
      float t=(float(i)+.5)/float(cloudSteps);
      vec3 samplePos=point+slope*t*.142;
      float profile=.115*pow(abs(t*2.-1.),2.);
      float body=vapour(samplePos);
      float thickness=smoothstep(.52,.71,body-profile);
      float facing=vapour(samplePos+sun.xzy*.048);
      float radiance=clamp(.49+4.*(body-facing)+.38*t,.05,1.);
      float scatter=exp(-7.*max(0.,facing-.5))*(1.+1.2*pow(mu,8.));
      vec3 light=fill+beam*(.56*radiance+.72*scatter);
      float absorb=1.-exp(-thickness*4.8/float(cloudSteps));
      sum+=transmittance*light*absorb;
      transmittance*=1.-absorb;
    }
    float cover=smoothstep(.04,.155,d.y)*(1.-.86*front);
    #if DESERT
      cover*=.53;
    #endif
    return mix(backdrop,backdrop*transmittance+sum,cover);
  }
`
