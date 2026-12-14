import * as T from 'three'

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

export function rainSurface(track,asphalt) {
  const mat=new T.MeshLambertMaterial({map:asphalt,vertexColors:true,side:T.DoubleSide})
  const uniforms={
    roadCamera:{value:new T.Matrix4()},
    roadImage:{value:null},
    hasImage:{value:false},
    detail:{value:2},
    rainTime:{value:0},
    film:{value:waterFilm()},
    spacing:{value:track.lampSpacing},
    originS:{value:track.lampOffset}
  }
  track.setQuality=q=>{ uniforms.detail.value=q }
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
      uniform sampler2D film;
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
        return r*slope*strength/max(.023,distance);
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 lane=vMapUv*18.-vec2(9.,originS);
      vec4 water=texture2D(film,lane*vec2(.19,.28));
      vec4 fleck=texture2D(film,lane*vec2(.87,1.38));
      vec2 ripple=(water.rg-.5)*1.6+(fleck.rg-.5)*1.35;
      float puddle=smoothstep(.24,.76,water.b+.23*(fleck.b-.5));
      float dist=length(vEye);
      float facing=clamp(vEye.y/dist,0.,1.);
      // Exposed water gathers away from the most heavily trafficked rubber.
      float rubber=1.-smoothstep(.60,.92,vColor.r);
      puddle=clamp(puddle+.16*(water.a-.5)-.21*rubber,.0,1.);
      if(detail>=2 && dist<16.){
        float fade=1.-smoothstep(5.,16.,dist);
        ripple+=impact(lane*3.65)*(.19+.52*puddle)*fade;
      }
      float sheen=.113+.59*pow(1.-facing,3.8);
      float grain=1.+(water.a-.5)*.23+(fleck.a-.5)*.24;
      float gloss=(.55+.45*puddle)*grain;
      vec3 cool=vec3(.84,.932,1.);
      // The same spacing as the actual banks. This diffuse term remains
      // attached to the road, while the wet glints below follow the eye.
      float edge=(abs(lane.x)-4.55)/4.4;
      float pool=(.54+.46*cos(lane.y*(6.2831853/spacing)))*exp(-edge*edge);
      outgoingLight*=.245+.38*pool-.11*puddle;
      outgoingLight+=cool*(.009+.020*pool)*grain;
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
        float inside=smoothstep(.0,.045,margin)*(1.-smoothstep(38.,105.,dist));
        float rough=(1.-.77*puddle)*(1.-.93*smoothstep(3.,48.,dist));
        // Sharper pockets within rippled film. Nonuniform taps avoid repeating
        // copies of tail LED strips and stretch the light in rougher patches.
        uv+=ripple*vec2(.0065,.032)*rough;
        vec2 dy=vec2(.0,.014*rough*(1.+.42*ripple.r));
        vec3 image=texture2D(roadImage,uv).rgb*.36;
        image+=(texture2D(roadImage,uv+dy).rgb+texture2D(roadImage,uv-dy).rgb)*.215;
        image+=(texture2D(roadImage,uv+dy*2.55).rgb+texture2D(roadImage,uv-dy*2.55).rgb)*.105;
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
      uniform mat4 roadCamera;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      roadProjection=roadCamera*vec4(position,1.);
      localFilm=position.xz*.6;
      projectedDistance=length(mvPosition.xyz);
    `)
    shader.fragmentShader=`
      varying vec4 roadProjection;
      varying vec2 localFilm;
      varying float projectedDistance;
      uniform bool hasImage;
      uniform sampler2D roadImage;
      uniform sampler2D film;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(hasImage && roadProjection.w>0.){
        vec2 uv=roadProjection.xy/roadProjection.w;
        float border=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
        float amount=smoothstep(.0,.04,border)*(1.-smoothstep(22.,68.,projectedDistance));
        vec2 ripple=texture2D(film,localFilm).rg-.5;
        vec3 refl=texture2D(roadImage,uv+ripple*vec2(.014,.05)).rgb;
        outgoingLight=outgoingLight*(1.-.29*amount)+min(refl,vec3(4.))*(amount*.175);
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
  const {detail,rainTime,film}=wetRoad.userData.road
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    side:T.DoubleSide,forceSinglePass:true,uniforms:{detail,rainTime,film},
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
      uniform float rainTime;
      void main(){
        float h=beam.y;
        float core=max(0.,1.-beam.x*beam.x);
        float streaks=.72+.55*texture2D(film,gust+vec2(-.017,.055)*rainTime).b;
        float edge=smoothstep(.0,.045,h)*(1.-smoothstep(.62,1.,h));
        float falloff=.105/(1.+h*(7.+h*9.));
        float alpha=visibility*streaks*edge*falloff*core*core;
        gl_FragColor=vec4(.69,.83,1.,alpha);
      }
    `
  })
  const layer=new T.Mesh(geometry,material)
  layer.frustumCulled=false
  layer.name='Rain in floodlights'
  return layer
}
