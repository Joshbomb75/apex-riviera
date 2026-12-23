// Material effects specific to the driver's AX-27. All glass and clearcoat
// surfaces use the same prefiltered tangent and depth texture. Its normals
// average back to flat as the car recedes, without discarding tiny geometry.
import * as T from 'three';

let glassTile, rubberTile;
// These uniforms are injected at shader compile time, outside material.map.
export const coachworkTextures=()=>[glassTile,rubberTile];
function tile(n, bytes){
  const tex = new T.DataTexture(bytes,n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.anisotropy=4;
  tex.needsUpdate=true;
  return tex;
}
function water(){
  if(glassTile)return glassTile;
  const n=256, data=new Uint8Array(n*n*4);
  let seed=30556;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  for(let i=0;i<data.length;i+=4){
    data[i]=data[i+1]=128;
    data[i+3]=255;
  }
  for(let i=0;i<540;i++){
    const x=rand()*n,y=rand()*n,r=1+6.4*rand()**5;
    const ry=r*(.74+.65*rand());
    for(let b=Math.floor(y-ry);b<=y+ry;b++)for(let a=Math.floor(x-r);a<=x+r;a++){
      const u=(a-x)/r,v=(b-y)/ry,z=1-u*u-v*v;
      if(z<=0)continue;
      const k=4*((b+n)%n*n+(a+n)%n);
      if(data[k+2]>Math.sqrt(z)*255)continue;
      data[k]=128+127*u;
      data[k+1]=128+127*v;
      data[k+2]=Math.sqrt(z)*255;
    }
  }
  return glassTile=tile(n,data);
}

// Fit both convex glasses to a common rear image. Bend the UVs at the
// edges, preserving the central overlap and each mirror's native shake.
export function mirrorGlass(side){
  const mat=new T.MeshBasicMaterial({toneMapped:false});
  const damp={value:0};
  mat.userData.setWet=wet=>{damp.value=+wet};
  mat.userData.bindGlass=(map,shake)=>{
    mat.map=map;
    mat.customProgramCacheKey=()=> 'convex-mirror';
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{
        vibration:{value:shake},mirrorSide:{value:side},
        humidity:damp,drops:{value:water()}
      });
      shader.fragmentShader=`
        uniform vec2 vibration;
        uniform float mirrorSide,humidity;
        uniform sampler2D drops;
      `+shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 p=vMapUv*2.-1.;
        vec2 bowed=p*(.93+.057*dot(p,p));
        vec2 at=vec2(.5-.21*mirrorSide-.29*bowed.x,.5+.466*bowed.y);
        vec3 bead=texture2D(drops,vMapUv*vec2(1.05,.37)+mirrorSide*.132).rgb;
        vec2 n=(2.*bead.rg-1.)*humidity;
        float edge=max(abs(p.x),abs(p.y));
        float light=smoothstep(.30,.78,n.y-n.x*.35);
        vec3 image=texture2D(map,clamp(at+vibration+n*vec2(.009,.031),.002,.998)).rgb;
        float fresnel=.002+.017*smoothstep(.45,1.,vMapUv.y+.10*mirrorSide*p.x);
        image*=vec3(.80,.873,.92)*(1.-.22*smoothstep(.80,1.,edge));
        image*=1.-.38*humidity*bead.b;
        diffuseColor.rgb*=image+vec3(.63,.8,1.)*(fresnel+.21*light);
      `);
    };
  };
  return mat;
}

// The near cockpit lacquer has a very thin coat of beaded rain. Project
// from the car's local vertical, so adjacent parts meet without UV seams.
export function enamel(material){
  const wet={value:0};
  // A small linear-light image of the previous frame complements the
  // static sky probe with actual roadside colours scrolling over the lacquer.
  const local={roadRadiance:{value:null},localCoat:{value:0}};
  if(material.isMeshPhysicalMaterial)material.userData.local=local;
  material.customProgramCacheKey=()=> 'ax-resin-laminate';
  material.onBeforeCompile=shader=>{
    shader.uniforms.beadLevel=wet;
    Object.assign(shader.uniforms,local);
    shader.uniforms.beadField={value:water()};
    shader.uniforms.coatFlakes={value:pickup()};
    shader.vertexShader='varying vec3 vDeck,vPanel;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vDeck=vec3(position.xz,abs(normal.y)); vPanel=position;');
    shader.fragmentShader=`
      varying vec3 vDeck,vPanel;
      uniform sampler2D coatFlakes;
      uniform sampler2D beadField;
      uniform float beadLevel;
      #ifdef USE_CLEARCOAT
        uniform sampler2D roadRadiance;
        uniform float localCoat;
      #endif
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Do not use a screen-space hash for metal flakes. The flake
      // pattern must move with the panel and filter out in chase view.
      vec2 resinUV=vPanel.xz+vPanel.y*vec2(.65,-.82);
      vec3 flakes=texture2D(coatFlakes,resinUV*5.).rgb;
      float resin=texture2D(coatFlakes,resinUV*.54).r-.5;
      float lift=1.-abs(dot(normal,normalize(vViewPosition)));
      #ifdef USE_CLEARCOAT
        float mica=flakes.r-.5;
        roughnessFactor=clamp(roughnessFactor-.16*mica,.13,.42);
        diffuseColor.rgb*=1.+.37*mica;
        // A cooler pearlescent flash on the edges of curved panels.
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.89,1.),
                        lift*lift*(.068+.046*flakes.r));
      #else
        // Cross-ply highlights turn with the warp and weft beneath resin.
        float thread=smoothstep(.004,.018,diffuseColor.r);
        float warp=normal.x*normal.x;
        roughnessFactor=clamp(roughnessFactor+.072*(warp-.5)*(thread*2.-1.),.18,.65);
        diffuseColor.rgb*=.95+.48*thread+.15*resin;
      #endif
      vec3 bead=texture2D(beadField,vDeck.xy*vec2(5.2,4.2)).rgb;
      vec2 d=(2.*bead.rg-1.)*beadLevel*smoothstep(.16,.81,vDeck.z);
      vec3 gradX=dFdx(-vViewPosition);
      vec3 gradY=dFdy(-vViewPosition);
      vec2 uvX=dFdx(vDeck.xy), uvY=dFdy(vDeck.xy);
      vec3 bend=gradX*dot(uvX,d)+gradY*dot(uvY,d);
      bend*=.48/max(.000001,dot(gradX,gradX)+dot(gradY,gradY));
      normal=normalize(normal+bend);
      roughnessFactor*=1.-.52*bead.b*beadLevel;
    `).replace('#include <clearcoat_normal_fragment_maps>',`
      #include <clearcoat_normal_fragment_maps>
      #ifdef USE_CLEARCOAT
        // Gentle orange peel in the lacquer, independent of the base coat.
        clearcoatNormal=normalize(clearcoatNormal+bend+vec3(.013*resin,.009*mica,0.));
      #endif
    `).replace('#include <opaque_fragment>',`
      #ifdef USE_CLEARCOAT
      if(localCoat>0.){
        vec3 eye=normalize(vViewPosition);
        vec3 r=reflect(-eye,clearcoatNormal);
        // Use two peripheral bands, with no feedback from the cockpit.
        // The PMREM remains the source behind and beneath the camera.
        vec2 uv=vec2(.5+.47*r.x,.54+.4*r.y);
        float edge=1.-clamp(dot(eye,clearcoatNormal),0.,1.);
        float f=pow(edge,4.);
        float weight=smoothstep(-.32,.20,r.y)*smoothstep(.06,.44,abs(r.x));
        vec3 sceneLight=textureLod(roadRadiance,uv,.7).rgb;
        outgoingLight+=localCoat*weight*(min(vec3(3.),sceneLight)*(.08+.6*f)
                      -reflectedLight.indirectSpecular*.28);
      }
      #endif
      #include <opaque_fragment>
    `);
  };
  return value=>{wet.value=+value};
}

// Circumferential smearing, lateral grain and rubber fragments rolled onto
// the shoulders. Generate once, then sample at a different offset per wheel.
function pickup(){
  if(rubberTile)return rubberTile;
  const n=256, data=new Uint8Array(n*n*4);
  let seed=983;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  for(let y=0;y<n;y++){
    const v=2*Math.PI*y/n;
    const lane=.41+.13*Math.sin(17*v)+.12*Math.cos(47*v)+.2*rand();
    for(let x=0;x<n;x++){
      const i=4*(x+y*n);
      data[i]=255*rand();
      data[i+1]=255*lane;
      data[i+3]=255;
    }
  }
  for(let i=0;i<1450;i++){
    const x=rand()*n|0,y=rand()*n|0;
    const r=1+Math.floor(5*rand()**4);
    for(let a=-r;a<=r;a++)for(let b=-1;b<=1;b++){
      if(a*a/(r*r)+b*b*.54<=1)data[4*((x+a+n)%n+n*((y+b+n)%n))+2]=145+110*rand();
    }
  }
  return rubberTile=tile(n,data);
}

// Localised tyre compression leaves the unloaded part of the circumference
// at full radius while the wheel rotates underneath the car.
export function tyreSurface(tread,index){
  const mat=tread.material.clone();
  const axis=new T.Vector2();
  const state=new T.Vector4(),removed={value:0};
  mat.customProgramCacheKey=()=> 'ax-tyre';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      rubberGrain:{value:pickup()},wheelUp:{value:axis},rubberState:{value:state},
      tyreSeed:{value:index*.283},rubberRemoved:removed
    });
    shader.vertexShader='uniform vec2 wheelUp; uniform vec4 rubberState;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      float footprint=dot(wheelUp,position.yz);
      float contact=1.-smoothstep(-.36,-.311,footprint);
      transformed.yz+=wheelUp*contact*rubberState.x;
      transformed.x*=1.+contact*.047*min(1.,rubberState.x*100.);
    `);
    shader.fragmentShader=`
      uniform vec4 rubberState;
      uniform float tyreSeed,rubberRemoved;
      uniform sampler2D rubberGrain;
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 uv=vMapUv*vec2(3.,1.)+vec2(tyreSeed,0.);
      vec3 marks=texture2D(rubberGrain,uv).rgb;
      float shoulder=smoothstep(.15,.36,abs(vMapUv.y-.5));
      float face=1.-smoothstep(.38,.47,abs(vMapUv.y-.5));
      float pickup=rubberState.z*face*shoulder;
      float abrasion=rubberState.y*face;
      float grain=(marks.r-.5)*(1.-rubberState.w);
      float speck=mix(marks.b,.133,rubberState.w);
      float buff=marks.g-.51;
      // A hot slick is polished in its centre and more heavily grained at
      // the shoulders. Preserve the lateral wear band through rotation.
      float centre=face*(1.-shoulder);
      float beadLine=exp(-pow(abs(abs(vMapUv.y-.5)-.336),2.)*2850.);
      diffuseColor.rgb*=1.+face*(.57*buff+.36*grain+.15)+.29*beadLine;
      roughnessFactor+=face*(.25*buff+.065*grain)-.14*centre;
      roughnessFactor+=.07*face*shoulder;
      diffuseColor.rgb*=1.+abrasion*(.11+.74*buff+.48*grain);
      diffuseColor.rgb+=vec3(.055,.046,.037)*pickup*(.51*marks.g+speck);
      // Reuse the grain texture for the shoulder bands on a removed slick.
      if(rubberRemoved>0.){
        float band=abs(vMapUv.y-.5)+.022*grain+.035*buff;
        float scuff=rubberRemoved*smoothstep(.12,.23,band)*(1.-smoothstep(.33,.415,band));
        diffuseColor.rgb+=vec3(.148,.139,.122)*scuff*max(0.,.47+.72*grain+.84*buff+.63*speck);
        roughnessFactor+=.12*scuff;
      }
      roughnessFactor=clamp(roughnessFactor+abrasion*(.16*buff-.085)+.2*speck*pickup,.20,1.);
    `);
  };
  tread.material=mat;
  return (base,rotation,car,speed,compression,pull=0)=>{
    if(mat.map!==base.map){
      mat.map=base.map;
      mat.normalMap=base.normalMap;
      mat.roughnessMap=base.roughnessMap;
    }
    mat.roughness=base.roughness;
    const wear=car?.wear?.[index]??0;
    removed.value=pull>0?T.MathUtils.smoothstep(pull,.04,.75)*T.MathUtils.smoothstep(wear,.08,.46):0;
    const dust=Math.min(1,wear*3.4+.37*(car?.curb??0));
    axis.set(Math.cos(rotation),-Math.sin(rotation));
    state.set(compression,Math.min(1,Math.sqrt(wear*3)),dust,
      T.MathUtils.smoothstep(speed,6,36));
  };
}
