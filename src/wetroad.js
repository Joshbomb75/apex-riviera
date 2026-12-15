import * as T from 'three'
import {columns,stations} from './surface.js'
import {pavementMap,stoneShader} from './pavement.js'

// Independent, periodic channels for two surface slopes and broad pools.
// Mipmaps calm the small ripples as the camera looks down the straight.
function waterFilm(){
  const side=256, data=new Uint8Array(side*side*4)
  let state=52801
  const smooth=t=>t*t*(3-2*t)
  function field(n){
    const grid=Float32Array.from({length:n*n},()=>{
      state=Math.imul(state,16807)>>>0
      return state/4294967296-.5
    })
    return (x,y)=>{
      const u=x*n/side,v=y*n/side,i=Math.floor(u),j=Math.floor(v)
      const a=smooth(u-i),b=smooth(v-j),k=(i+1)%n,l=(j+1)%n
      return (1-b)*((1-a)*grid[j*n+i]+a*grid[j*n+k])+
        b*((1-a)*grid[l*n+i]+a*grid[l*n+k])
    }
  }
  const low=field(4),mid=field(16),high=field(64),fine=field(256)
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const i=(x+y*side)*4
    const a=high(x,y),b=fine(x,y),c=mid(x,y)
    data[i]=128+80*c+85*a+90*b
    data[i+1]=128+120*mid(y,x)+80*high(y,x)+55*fine(y,x)
    data[i+2]=128+175*low(x,y)+56*c+24*a
    data[i+3]=128+255*b
  }
  const map=new T.DataTexture(data,side,side)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// Both road materials read the same non-repeating circuit-wide atlas as the
// four tyre contact patches. Use a single subimage upload capped at 30 Hz.
// The long axis wraps at the timing straight. The kerb sides do not wrap.
function imprintTexture(channels){
  const tex=new T.DataTexture(new Uint8Array(columns*stations*channels),
    columns,stations,channels===2?T.RGFormat:T.RedFormat)
  tex.wrapT=T.RepeatWrapping
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

const groundUniforms=`
  uniform sampler2D film,basin,tyrePaths;
  uniform float circuitLength, approachRange;
  // Keep broad rubber and water changes visible further into the braking
  // zone. Let close texture detail drop away gently before it aliases.
  float approachFade(float dist){
    return 1.-smoothstep(14.,78.*approachRange,dist);
  }
  ${stoneShader}
  // Long rectangular milling repairs, staggered between the paver lanes.
  // Use an integral number of cells around the lap and an inset at each
  // end, keeping the start line continuous in either direction.
  vec2 resurfacing(vec2 lane,float fade){
    vec2 footprint=fwidth(lane);
    float seed=floor((lane.x+9.)/3.);
    float span=circuitLength/max(1.,floor(circuitLength/33.));
    float row=lane.y/span+.093*seed;
    vec3 key=fract(vec3(seed,mod(floor(row),max(1.,floor(circuitLength/33.))),seed)*vec3(.193,.321,.414));
    key+=dot(key,key.zyx+9.76);
    vec3 hash=fract((key.xxy+key.yzz)*key.zyx);
    float work=smoothstep(.46,.72,hash.x);
    float across=mod(lane.x+9.,3.)-1.5;
    float along=(fract(row)-.5)*span;
    vec2 p=vec2(across,along);
    float grit=.009*sin(27.*across+4.7*along)+.005*sin(19.*along);
    vec2 edge=abs(p)-vec2(.73+.49*hash.y,1.4+10.*hash.z)+grit;
    vec2 blur=max(vec2(.006),footprint*.56);
    vec2 inside=1.-smoothstep(-blur,blur,edge);
    float field=inside.x*inside.y;
    vec2 bead=1.-smoothstep(vec2(.009),vec2(.036)+blur,abs(edge));
    bead*=vec2(1.)-smoothstep(vec2(.019),vec2(.19),footprint);
    float joint=dot(bead,inside.yx);
    return vec2(field*(hash.y-.36),min(joint,1.))*work*fade;
  }
`

export function drySurface(asphalt,wetRoad){
  const mat=new T.MeshStandardMaterial({
    map:asphalt,vertexColors:true,side:T.DoubleSide,
    roughness:.82,bumpMap:asphalt,bumpScale:.008
  })
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,wetRoad.userData.road)
    shader.vertexShader=`
      varying vec4 roadProjection;
      attribute vec3 laneRight;
      varying vec3 roadTangent;
      uniform mat4 roadCamera;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      roadProjection=roadCamera*vec4(position,1.);
      roadTangent=mat3(viewMatrix)*laneRight;
    `)
    shader.fragmentShader=groundUniforms+`
      varying vec4 roadProjection;
      varying vec3 roadTangent;
      uniform sampler2D roadImage;
      uniform bool hasImage;
      uniform float damp,rainfall;
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 lane=vMapUv*18.-vec2(9.,0.);
      vec2 atlasUV=vec2(vMapUv.x,lane.y/circuitLength);
      vec2 imprint=texture2D(tyrePaths,atlasUV).rg;
      float abrade=imprint.g;
      float patchWear=texture2D(basin,atlasUV).r;
      vec4 roadStone=texture2D(film,lane*vec2(.62,.31));
      // The same mip-filtered stone field sampled down the direction of
      // travel breaks up tyre bands without blurring across their width.
      vec4 streak=texture2D(film,lane*vec2(.81,.024));
      float textureFade=approachFade(length(vViewPosition));
      vec4 mineral=pavementSample(lane,patchWear);
      vec2 repair=resurfacing(lane,textureFade);
      float tar=max(mineral.a,.83*repair.y);
      diffuseColor.rgb*=1.-.28*repair.x;
      float relief=(1.-.79*tar)*textureFade;
      float deposited=clamp(abrade*(1.47+.82*streak.r),0.,1.)*textureFade;
      // An old resurfaced patch has duller, paler binder while freshly
      // deposited rubber is dark and slightly burnished on the high spots.
      float exposed=smoothstep(.55,.75,patchWear+.19*(roadStone.b-.5));
      float edge=smoothstep(5.8,7.,abs(lane.x));
      float groove=(1.-smoothstep(.57,.93,vColor.r+.15*(streak.b-.5)))*(1.-edge);
      float polish=clamp(.68*groove+.84*deposited,0.,1.);
      float toolMarks=(roadStone.a-.5+.68*(streak.g-.5))*textureFade;
      float ramp=texture2D(film,lane*vec2(.028,.012)).r;
      float variation=.805+.27*patchWear+.29*toolMarks-.19*groove+.105*ramp;
      float compact=polish*smoothstep(.17,.89,ramp+.25*streak.b);
      diffuseColor.rgb*=variation*(1.-.65*deposited);
      diffuseColor.rgb*=1.+.87*mineral.b*relief;
      diffuseColor.rgb*=mix(vec3(1.),vec3(.29,.31,.34),tar);
      // Warm grit catches sunlight. The blue-black binder appears through
      // the gaps between chips and around each sealed joint.
      diffuseColor.rgb+=vec3(.037,.025,.014)*max(0.,mineral.b)*relief;
      diffuseColor.rgb*=mix(vec3(.994,1.,1.012),vec3(1.12,1.084,1.033),exposed);
      roughnessFactor=clamp(.79+.13*exposed+.18*toolMarks-.22*polish-.13*compact,.435,.94);
      // Use the same puddle and displacement field as each contact patch.
      float depth=damp*(.58+.22*damp+.20*patchWear)*(1.-imprint.r*(.69-.22*patchWear));
      float water=smoothstep(.025,1.,depth*(.86+.29*roadStone.b));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.32,.37,.43),water);
      roughnessFactor=mix(roughnessFactor+.058*repair.x,.33+.1*roadStone.g,tar);
      roughnessFactor=clamp(roughnessFactor-.45*mineral.b*relief,.27,.95);
      roughnessFactor=mix(roughnessFactor,.21+.06*streak.g,water);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 facet=roadTangent*mineral.x+cross(normal,roadTangent)*mineral.y;
      normal=normalize(normal+facet*relief*(.41-.31*water)*(1.-.46*polish));
    `).replace('#include <opaque_fragment>',`
      // At grazing angles, polished binder picks up more of the actual sky
      // probe. Keep direct highlights in the shadowed microfacet lighting.
      float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      outgoingLight+=reflectedLight.indirectSpecular*(grazing*grazing*(.08+.35*polish+.32*compact));
      if(hasImage&&roadProjection.w>0.&&depth>.01){
        vec2 uv=roadProjection.xy/roadProjection.w;
        float border=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
        float edgeFade=smoothstep(.0,.04,border)*(1.-smoothstep(23.,75.+26.*(approachRange-1.),length(vViewPosition)));
        vec2 chop=(roadStone.rg-.5)*vec2(.015,.067)*(1.3-.6*water+.32*rainfall);
        vec3 mirror=mix(texture2D(roadImage,uv+chop).rgb,texture2D(roadImage,uv-chop*.48).rgb,.39);
        float fresnel=.08+.61*pow(grazing,4.);
        outgoingLight=mix(outgoingLight,min(mirror,vec3(4.)),water*edgeFade*fresnel);
      }
      #include <opaque_fragment>
    `)
  }
  return mat
}

export function rainSurface(track,asphalt) {
  const mat=new T.MeshLambertMaterial({map:asphalt,vertexColors:true,side:T.DoubleSide})
  const uniforms={
    roadCamera:{value:new T.Matrix4()},
    roadImage:{value:null},
    hasImage:{value:false},
    detail:{value:2},
    approachRange:{value:1},
    rainTime:{value:0},
    film:{value:waterFilm()},
    pavement:{value:pavementMap()},
    basin:{value:imprintTexture(1)},
    tyrePaths:{value:imprintTexture(2)},
    circuitLength:{value:track.length},
    rainfall:{value:1},
    damp:{value:1},
    wetLighting:{value:false},
    spacing:{value:track.lampSpacing},
    originS:{value:track.lampOffset}
  }
  let stamp=-1,version=-1
  track.updateSurface=surface=>{
    if(!surface?.pixels)return
    uniforms.rainfall.value=surface.rain
    uniforms.damp.value=surface.damp
    const survey=uniforms.basin.value,prints=uniforms.tyrePaths.value
    if(survey.image.data!==surface.basin){
      survey.image.data=surface.basin
      survey.needsUpdate=true
    }
    if(prints.image.data!==surface.pixels||surface.time<stamp||
       (surface.version!==version && surface.time-stamp>=1/30-1e-7)){
      prints.image.data=surface.pixels
      prints.needsUpdate=true
      stamp=surface.time
      version=surface.version
    }
  }
  // Flight and Frostfjord share this shader but have separate terrain
  // projections and camera envelopes. Preserve their existing falloff.
  const road=['azur','summit','dune'].includes(track.id)
  track.setQuality=q=>{
    uniforms.detail.value=q
    uniforms.approachRange.value=road ? [1,1,1.31,1.8][q]??1 : 1
  }
  track.setTime=t=>{ uniforms.rainTime.value=t }
  // Shares the same projected image across asphalt, enamel road paint and
  // kerbs. All three are hidden together during the reflected pass.
  mat.userData.road=uniforms
  track.setReflection=(texture,matrix)=>{
    uniforms.hasImage.value=Boolean(texture)
    uniforms.roadImage.value=texture||null
    if(matrix) uniforms.roadCamera.value.copy(matrix)
  }
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    const varyings=`
      varying vec4 vProject;
      varying vec3 vEye;
    `
    shader.vertexShader=`
      ${varyings}
      uniform mat4 roadCamera;
      attribute vec3 laneRight;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vProject=roadCamera * vec4(position,1.);
      vec3 delta=position-cameraPosition;
      vEye=vec3(dot(delta,laneRight),-dot(delta,normal),dot(delta,cross(normal,laneRight)));
    `)
    shader.fragmentShader=`
      ${varyings}
      uniform sampler2D roadImage;
      ${groundUniforms}
      uniform float damp,rainfall;
      uniform bool hasImage;
      uniform float spacing, originS, rainTime;
      uniform int detail;
      // A moving, damped ring in a subset of cells perturbs the reflected
      // direction of the light. Coarse derivatives fade it out at distance.
      vec2 impact(vec2 p){
        vec2 tile=floor(p);
        vec3 seed=fract(vec3(tile.xyx)*vec3(.1031,.1030,.0973));
        seed+=dot(seed,seed.yzx+33.33);
        vec3 h=fract((seed.xxy+seed.yzz)*seed.zyx);
        float phase=fract(h.z+rainTime*(.7+h.y*.4));
        vec2 r=fract(p)-.5-(h.xy-.5)*.35;
        float distance=length(r);
        float radius=phase*.69;
        float wave=distance-radius;
        float strength=smoothstep(.0,.04,phase)*(1.-smoothstep(.12,.46,phase));
        float slope=wave*33.*max(0.,1.-300.*wave*wave);
        float drops=smoothstep(h.x*.85,h.x*.85+.15,rainfall);
        return r*slope*strength*drops/max(.023,distance);
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 lane=vMapUv*18.-vec2(9.,originS);
      vec2 atlasUV=vec2(vMapUv.x,vMapUv.y*18./circuitLength);
      vec2 cuts=texture2D(tyrePaths,atlasUV).rg;
      float depression=texture2D(basin,atlasUV).r;
      // Match Surface.waterAt including local topography and rain history.
      float depth=(.58+.22*damp+.20*depression)*(1.-cuts.r*(.69-.22*depression));
      float dist=length(vEye);
      float pathFade=approachFade(dist);
      vec4 mineral=pavementSample(vec2(lane.x,vMapUv.y*18.),depression);
      vec2 repair=resurfacing(vec2(lane.x,vMapUv.y*18.),pathFade);
      mineral.a=max(mineral.a,.83*repair.y);
      outgoingLight*=1.-.21*repair.x;
      float moisture=mix(.84,depth,pathFade);
      float deposits=cuts.g*pathFade;
      vec4 water=texture2D(film,lane*vec2(.19,.28));
      vec4 fleck=texture2D(film,lane*vec2(.87,1.38));
      vec2 ripple=(water.rg-.5)*1.6+(fleck.rg-.5)*1.35;
      float boundary=moisture+.19*(water.b-.5)+.059*(fleck.b-.5);
      float puddle=smoothstep(.821,.932,boundary);
      float meniscus=max(0.,1.-63.*abs(boundary-.902))*pathFade;
      float facing=clamp(vEye.y/dist,0.,1.);
      // Exposed water gathers away from the most heavily trafficked rubber.
      float rubber=1.-smoothstep(.60,.92,vColor.r);
      puddle=clamp(puddle+.16*(water.a-.5)-.21*rubber,.0,1.);
      if(detail>=2 && dist<16.){
        float fade=1.-smoothstep(5.,16.,dist);
        ripple+=impact(lane*3.65)*(.14+.56*puddle)*fade;
        if(detail>=3){
          ripple+=impact(lane.yx*5.53+vec2(3.,11.)).yx*(.09+.45*puddle)*fade;
        }
      }
      float sheen=.113+.59*pow(1.-facing,3.8);
      float grain=1.+(water.a-.5)*.23+(fleck.a-.5)*.24;
      float submerge=1.-puddle*.86;
      grain+=mineral.b*.54*submerge*pathFade;
      ripple+=mineral.xy*.9*submerge*pathFade;
      outgoingLight*=1.-.62*mineral.a*submerge;
      // Smooth pools keep compact reflected lights. A freshly swept wheel
      // path breaks up the reflection and exposes a darker stripe of binder.
      float coat=smoothstep(.32,.86,moisture);
      float gloss=(.45+.53*puddle+.12*meniscus)*grain*(.17+.83*coat);
      vec3 cool=vec3(.84,.932,1.);
      // The same spacing as the actual banks. This diffuse term remains
      // attached to the road, while the wet glints below follow the eye.
      float edge=(abs(lane.x)-4.55)/4.4;
      float pool=(.54+.46*cos(lane.y*(6.2831853/spacing)))*exp(-edge*edge);
      float scuff=deposits*(1.1+.48*fleck.a);
      outgoingLight*=.30+.41*pool-.12*puddle;
      outgoingLight+=cool*(.008+.018*pool)*grain;
      outgoingLight*=1.-.52*min(1.,scuff);
      outgoingLight+=cool*(.018*meniscus);
      // Intersect the reflected view ray with the plane of the floodlights.
      // Widen the footprints along the road into long streaks on rough water.
      vec2 source=lane+vEye.xz*(8.6/max(.16,vEye.y));
      source+=ripple*vec2(.84,3.4);
      float dx=abs(source.x)-5.35;
      float dz=mod(source.y+.5*spacing,spacing)-.5*spacing;
      float reach=1.-smoothstep(42.,148.,dist*8.6/max(.16,vEye.y));
      float glint=exp(-dx*dx*.58-dz*dz*.048)+.18*exp(-dx*dx*.17-dz*dz*.011);
      glint*=reach*gloss*smoothstep(.035,.13,facing);
      if(hasImage && vProject.w>.0){
        // Stretch the reflection vertically in screen space. The source is
        // linear HDR so the lamp cores also light the surrounding wet film.
        vec2 uv=vProject.xy/vProject.w;
        float margin=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
        // This pass mirrors the local tangent plane. Fade before distant
        // hills would start projecting discontinuously into the foreground.
        float inside=smoothstep(.0,.045,margin)*(1.-smoothstep(38.,105.+32.*(approachRange-1.),dist));
        float rough=(1.07-.88*puddle+.28*(1.-coat))*(1.-.93*smoothstep(3.,48.,dist));
        // Sharper pockets within rippled film. Nonuniform taps avoid repeating
        // copies of tail LED strips and stretch the light in rougher patches.
        uv+=ripple*vec2(.0065,.032)*rough;
        vec2 dy=vec2(.0,.014*rough*(1.+.42*ripple.r));
        vec3 centre=texture2D(roadImage,uv).rgb;
        vec3 image=centre*.36;
        image+=(texture2D(roadImage,uv+dy).rgb+texture2D(roadImage,uv-dy).rgb)*.215;
        image+=(texture2D(roadImage,uv+dy*2.55).rgb+texture2D(roadImage,uv-dy*2.55).rgb)*.105;
        image=mix(image,centre,.41*puddle);
        if(detail>=3){
          vec3 tails=texture2D(roadImage,uv+dy*4.7).rgb+texture2D(roadImage,uv-dy*4.7).rgb;
          image=image*.92+tails*.04;
        }
        float luminanceWet=dot(image,vec3(.3,.6,.1));
        outgoingLight*=1.-.46*inside*(1.-smoothstep(.0,.05,luminanceWet));
        outgoingLight+=image*(sheen*gloss*inside);
        // The analytic straight-road approximation is for low detail. Fade
        // it on curves where a real reflection can point elsewhere.
        glint*=mix(1.,.017+.17*smoothstep(.35,1.65,luminanceWet),inside);
      }
      outgoingLight+=cool*(glint*1.4);
      #include <opaque_fragment>
    `)
  }
  return mat
}

// A camera-facing, depth-tested halo for each panel. Occluded lights stay
// behind architecture and the cockpit, even without a postprocess pass.
export function lampBloom(centres){
  const geometry=new T.InstancedBufferGeometry()
  const plane=new T.PlaneGeometry(1,1)
  geometry.index=plane.index
  geometry.setAttribute('position',plane.attributes.position)
  geometry.setAttribute('centre',new T.InstancedBufferAttribute(
    Float32Array.from(centres.flatMap(v=>v.toArray())),3))
  geometry.instanceCount=centres.length
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 centre;
      varying vec2 vOffset;
      varying float vLight;
      void main(){
        vec4 lamp=modelViewMatrix*vec4(centre,1.);
        vOffset=position.xy*2.;
        float distanceToLamp=length(lamp.xyz);
        vLight=(1.-smoothstep(110.,390.,distanceToLamp))*smoothstep(1.,7.,distanceToLamp);
        lamp.xyz-=normalize(lamp.xyz)*.88;
        lamp.xy+=position.xy*vec2(12.8,8.4);
        gl_Position=projectionMatrix*lamp;
      }
    `,
    fragmentShader:`
      varying vec2 vOffset;
      varying float vLight;
      void main(){
        float d=length(vOffset);
        float spread=.29*exp(-d*5.)+.17*exp(-d*d*23.);
        float flare=.085*exp(-abs(vOffset.y)*55.-abs(vOffset.x)*3.);
        float halo=(spread+flare)*vLight*(1.-smoothstep(.68,1.,d));
        gl_FragColor=vec4(.75,.86,1.,halo);
      }
    `
  })
  const bloom=new T.Mesh(geometry,mat)
  bloom.name='Floodlight halos'
  bloom.frustumCulled=false
  return bloom
}

// A thin coat of water over the grid paint and kerbs also catches passing
// reflections. The lighter, pigmented surface scatters more than asphalt.
export function wetEnamel(mat,wetRoad){
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,wetRoad.userData.road)
    shader.vertexShader=`
      varying vec4 roadProjection;
      varying vec2 localFilm;
      varying float projectedDistance;
      #ifdef USE_MAP
        attribute vec3 edgeProfile;
        varying vec3 apron;
      #endif
      uniform mat4 roadCamera;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      roadProjection=roadCamera*vec4(position,1.);
      localFilm=position.xz*.6;
      projectedDistance=length(mvPosition.xyz);
      #ifdef USE_MAP
        apron=edgeProfile;
      #endif
    `)
    shader.fragmentShader=`
      varying vec4 roadProjection;
      varying vec2 localFilm;
      varying float projectedDistance;
      uniform bool hasImage;
      uniform float rainfall;
      uniform sampler2D roadImage;
      uniform sampler2D film;
      uniform bool wetLighting;
      uniform float approachRange;
      uniform sampler2D pavement;
      #ifdef USE_MAP
        varying vec3 apron;
        uniform float spacing,originS;
      #endif
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float loose=0.;
      vec4 paintStone=texture2D(pavement,localFilm*.9);
      vec4 scuffs=texture2D(film,localFilm*.61);
      float scar=texture2D(pavement,localFilm*.18).a;
      float enamelWear=smoothstep(.58,.76,scuffs.b+(.45-paintStone.b)*.57);
      float flaking=.54*scar;
      #ifdef USE_MAP
        float rim=min(abs(vMapUv.x-.79),abs(vMapUv.x-.874));
        float lip=1.-smoothstep(.0,.016,rim);
        flaking+=enamelWear*(.16+.84*lip);
      #else
        // The white grid is stippled by tyre pickup and dragged paint.
        flaking+=enamelWear*.63;
      #endif
      diffuseColor.rgb=mix(diffuseColor.rgb*(.84+.38*paintStone.b),
                           vec3(.073,.08,.087),min(1.,flaking));
      #ifdef USE_MAP
        // Mask painted ribs separately from the sandy apron. The irregular
        // boundary is fixed in world space across every two-metre tile.
        vec4 grit=texture2D(film,localFilm*vec2(.33,.19));
        loose=smoothstep(.15,.78,apron.x*(.96+(grit.b-.5)*1.34+(grit.g-.5)*.64));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.325,.15)*
           (.75+.4*grit.b+.28*(grit.a-.5))*(wetLighting?.48:1.),loose);
        float rib=1.-step(.39,vMapUv.x);
        float ridge=1.-smoothstep(.004,.055,min(abs(vMapUv.x-.094),abs(vMapUv.x-.326)));
        float chips=rib*ridge*smoothstep(.57,.76,grit.r+.33*(grit.b-.5));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.235,.21),chips);
      #endif
    `).replace('#include <opaque_fragment>',`
      // Pitted and scuffed enamel scatters the floodlights more than the
      // asphalt does. A little aggregate remains visible underneath the coat.
      vec4 beads=texture2D(film,localFilm*2.87);
      float nearPaint=1.-smoothstep(5.,32.*approachRange,projectedDistance);
      outgoingLight*=1.+(beads.a-.5)*.28*nearPaint;
      #ifdef USE_MAP
        // Match the real light-bank phase even on low settings without
        // reflections. Fall off into the sheltered channel against the wall.
        if(wetLighting){
          float bank=cos((apron.y-originS)*(6.2831853/spacing));
          outgoingLight*=vec3(.81,.86,.92)+.27*bank;
        }
        outgoingLight*=.52+.48*smoothstep(.0,.52,apron.z);
      #endif
      if(hasImage && roadProjection.w>0.){
        vec2 uv=roadProjection.xy/roadProjection.w;
        float border=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
        float amount=smoothstep(.0,.04,border)*(1.-smoothstep(22.,68.+26.*(approachRange-1.),projectedDistance));
        vec2 slope=texture2D(film,localFilm).rg-.5;
        slope+=(beads.rg-.5)*nearPaint*.59;
        vec2 offset=slope*vec2(.014,.05);
        vec3 refl=texture2D(roadImage,uv+offset).rgb;
        refl=mix(refl,texture2D(roadImage,uv-offset*.42).rgb,.31);
        float coat=(.66+.34*rainfall)*(1.-.85*loose);
        outgoingLight=outgoingLight*(1.-.29*amount*coat)+min(refl,vec3(4.))*(amount*.205*coat);
      }
      #include <opaque_fragment>
    `)
  }
  return mat
}

// The two active floodlights already follow the nearest bank. Let their
// highlights slide across wet vinyl as the driver passes. This is separate
// from the planar water reflection because signs also appear in that pass.
export function signFinish(mat,wetRoad){
  mat.onBeforeCompile=shader=>{
    const {film,wetLighting,rainfall}=wetRoad.userData.road
    Object.assign(shader.uniforms,{film,wetLighting,rainfall})
    shader.fragmentShader=`
      uniform sampler2D film;
      uniform float rainfall;
      uniform bool wetLighting;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(wetLighting){
        vec3 sight=normalize(vViewPosition);
        float grazing=1.-abs(dot(sight,normal));
        vec4 runs=texture2D(film,vMapUv*vec2(8.,1.8));
        float wetness=(.68+.32*rainfall)*(.77+.46*runs.r);
        float reflection=.072*grazing*grazing;
        #if NUM_POINT_LIGHTS > 0
          for(int i=0;i<NUM_POINT_LIGHTS;i++){
            vec3 ray=pointLights[i].position+vViewPosition;
            float d2=max(1.,dot(ray,ray));
            vec3 halfWay=normalize(sight+ray*inversesqrt(d2));
            float gloss=pow(max(0.,dot(halfWay,normal)),13.);
            float facing=max(0.,dot(normal,ray)*inversesqrt(d2));
            reflection+=(gloss+.08*facing)*pointLights[i].color.b/(d2+24.);
          }
        #endif
        // Cap highlights so even a white braking board retains dark text.
        outgoingLight+=vec3(.68,.85,1.)*wetness*min(.25,reflection);
      }
      #include <opaque_fragment>
    `)
  }
  return mat
}

// A single instanced draw shades the visible rain caught under each lamp.
// The tapered emitter is aligned to the track's local up vector. Rotate the
// cross section around the beam axis so it has thickness at any yaw angle.
export function mistBanks(centres,aim,wetRoad){
  const geometry=new T.InstancedBufferGeometry()
  const plane=new T.PlaneGeometry(1,1)
  geometry.index=plane.index
  geometry.setAttribute('position',plane.attributes.position)
  for(const [name,attr] of [['source',centres],['axis',aim]]){
    geometry.setAttribute(name,new T.InstancedBufferAttribute(
      Float32Array.from(attr.flatMap(v=>v.toArray())),3))
  }
  geometry.instanceCount=centres.length
  const {detail,rainTime,film,rainfall}=wetRoad.userData.road
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    side:T.DoubleSide,forceSinglePass:true,uniforms:{detail,rainTime,film,rainfall},
    vertexShader:`
      uniform int detail;
      attribute vec3 source,axis;
      varying vec2 beam;
      varying vec2 gust;
      varying float visibility;
      void main(){
        vec3 v=cameraPosition-source;
        float dist=length(v);
        float farLimit=detail==1?75.:150.;
        if(detail==0 || dist>farLimit || dist<5.){
          gl_Position=vec4(0.,0.,2.,1.);
          return;
        }
        float h=.5-position.y;
        vec3 across=cross(v,axis);
        float alignment=length(across)/max(1.,dist*length(axis));
        across/=max(length(across),.001);
        visibility=(1.-smoothstep(farLimit*.55,farLimit,dist))*smoothstep(5.,13.,dist)
                    *smoothstep(.03,.52,alignment);
        float width=mix(1.36,5.38,h);
        vec3 p=source+axis*h+across*(position.x*2.*width);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        beam=vec2(position.x*2.,h);
        gust=vec2(dot(p.xz,vec2(.039,.043)),p.y*.044);
      }
    `,
    fragmentShader:`
      varying vec2 beam,gust;
      varying float visibility;
      uniform sampler2D film;
      uniform float rainTime,rainfall;
      void main(){
        float h=beam.y;
        float core=max(0.,1.-beam.x*beam.x);
        float streaks=.72+.55*texture2D(film,gust+vec2(-.017,.055)*rainTime).b;
        float edge=smoothstep(.0,.045,h)*(1.-smoothstep(.62,1.,h));
        float falloff=.105/(1.+h*(7.+h*9.));
        float alpha=visibility*streaks*edge*falloff*core*core*(.35+.65*rainfall);
        gl_FragColor=vec4(.69,.83,1.,alpha);
      }
    `
  })
  const layer=new T.Mesh(geometry,material)
  layer.frustumCulled=false
  layer.name='Rain in floodlights'
  return layer
}
