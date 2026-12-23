import * as T from 'three'

const {sin,cos,abs,max,min,floor,pow,PI}=Math
const tau=PI*2
const smooth=x=>(x=min(1,max(x,0)),x*x*(3-2*x))
const v=(x,y,z)=>new T.Vector3(x,y,z)

// Independent, tileable noise octaves in linear space. The same small atlas
// covers broad moraine cuts and centimetre-scale detail on nearby sandstone.
function erosionMap(rand){
  const n=512,rgba=new Uint8Array(n*n*4)
  for(const [channel,k] of [9,28,87,313].entries()){
    const field=Float32Array.from({length:k*k},()=>rand()*255)
    for(let y=0;y<n;y++){
      const b=y*k/n,j=floor(b),t=smooth(b-j),q=j*k,r=(j+1)%k*k
      for(let x=0;x<n;x++){
        const a=x*k/n,i=floor(a),u=smooth(a-i),l=(i+1)%k
        rgba[(x+n*y)*4+channel]=(1-t)*((1-u)*field[q+i]+u*field[q+l])
          +t*((1-u)*field[r+i]+u*field[r+l])
      }
    }
  }
  const map=new T.DataTexture(rgba,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// Project a wind-driven cloud field along the same afternoon sun as the
// baked terrain mask. Static meshes use world coordinates so crowns, walls
// and their surroundings share the penumbra, also in the mirrors.
export function alpineClouds(shader,w){
  if(!w.alpine)return
  shader.uniforms.cloudNoise={value:w.erosion}
  shader.uniforms.cloudTime=w.clock
  shader.uniforms.cloudNight=w.night
  shader.uniforms.cloudSlope={value:w.sunSlope}
  shader.vertexShader='varying vec2 cloudUV; uniform vec2 cloudSlope;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    cloudUV=(position.xz+cloudSlope*position.y)/2970.;
  `)
  shader.fragmentShader=`
    varying vec2 cloudUV;
    uniform sampler2D cloudNoise;
    uniform float cloudTime,cloudNight;
  `+shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    if(cloudNight<.5){
      vec3 bank=texture2D(cloudNoise,cloudUV+cloudTime*vec2(.00149,.00044)).rgb;
      float opacity=smoothstep(.43,.74,dot(bank,vec3(.7,.24,.06)));
      reflectedLight.directDiffuse*=1.-.66*opacity;
      reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.82,.88,.985),opacity);
    }
  `)
}

// The valley and the base of a cliff should receive identical haze. Air is
// clearer above the inversion, with a cooler cast towards the high peaks.
export function landscapeHaze(shader,w){
  alpineClouds(shader,w)
  shader.uniforms.dusk=w.night
  shader.uniforms.farShadows={value:w.sunMap}
  shader.uniforms.sunSlope={value:w.sunSlope}
  shader.uniforms.hillDetail=w.quality
  shader.vertexShader='varying vec3 hillside;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    hillside=position;
  `)
  shader.fragmentShader=`
    varying vec3 hillside;
    uniform float dusk,hillDetail;
    uniform sampler2D farShadows;
    uniform vec2 sunSlope;
    float shadowSample(vec2 uv){
      float blocker=texture2D(farShadows,uv).r*1275.-92.;
      return smoothstep(3.,27.,blocker-hillside.y);
    }
  `+shader.fragmentShader
    .replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      // Static terrain outside the short, moving shadow frustum.
      if(dusk<.5){
        vec2 lightUV=.5+(hillside.xz+hillside.y*sunSlope-vec2(556.,-42.))/5120.;
        // Filter occlusion after the height comparison. Blurring blocker
        // heights first creates sharp ledges wherever a high ridge meets sky.
        float shade=shadowSample(lightUV);
        if(hillDetail>.5){
          vec2 delta=vec2(.74,.29)/1536.;
          vec2 across=vec2(-delta.y,delta.x);
          shade*=2.;
          shade+=shadowSample(lightUV+delta)+shadowSample(lightUV-delta);
          shade+=shadowSample(lightUV+across)+shadowSample(lightUV-across);
          if(hillDetail>1.5){
            shade+=shadowSample(lightUV+delta+across)+shadowSample(lightUV-delta-across);
            shade+=shadowSample(lightUV+delta-across)+shadowSample(lightUV-delta+across);
            shade*=.1;
          }else shade/=6.;
        }
        float weight=1.-smoothstep(.42,.5,max(abs(lightUV.x-.5),abs(lightUV.y-.5)));
        float cover=shade*weight;
        reflectedLight.directDiffuse*=1.-.77*cover;
        reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.78,.83,.93),cover);
      }
    `)
    .replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        float highAir=smoothstep(45.,520.,hillside.y);
        float lowAir=mix(.00084,.0011,dusk);
        #ifdef FOG_EXP2
          lowAir=min(.0011,fogDensity);
        #endif
        float density=mix(lowAir,.00044,highAir);
        ${w.alpine?'':`
          // Dust is concentrated below the crests. Keep the near field
          // clear and bias the colour toward gold looking into the sun.
          float groundDust=(1.-dusk)*(1.-smoothstep(12.,184.,hillside.y))
            *smoothstep(96.,640.,vFogDepth);
          vec3 ray=normalize(hillside-cameraPosition);
          float forwardDust=pow(max(0.,dot(ray,vec3(-.53,.29,-.797))),5.);
          density*=1.+groundDust*(.13+.24*forwardDust);
        `}
        float aerial=1.-exp(-vFogDepth*vFogDepth*density*density);
        vec3 scattering=mix(fogColor,vec3(.54,.708,.91),highAir*(1.-dusk));
        ${w.alpine?'':`
          scattering=mix(scattering,mix(vec3(.99,.829,.687),vec3(1.,.744,.487),forwardDust),groundDust*.74);
        `}
        gl_FragColor.rgb=mix(gl_FragColor.rgb,scattering,aerial);
      #endif
    `)
}

const erosion=`
  uniform sampler2D grain;
  uniform float terrainQuality;
  vec4 sampleStone(vec3 p,vec3 weights){
    return weights.x*texture2D(grain,p.zy)+weights.z*texture2D(grain,p.xy)
      +weights.y*texture2D(grain,p.xz);
  }
`
// A closer scale for the blasted road cuttings and the broken blocks
// below them. World-projected joints continue across separate facets.
function alpineRock(w,grain){
  const mat=w.lit()
  mat.onBeforeCompile=shader=>{
    landscapeHaze(shader,w)
    shader.uniforms.grain={value:grain}
    shader.uniforms.terrainQuality=w.quality
    shader.fragmentShader=erosion+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 p=hillside;
      vec3 slope=inverseTransformDirection(normal,viewMatrix);
      vec3 weights=slope*slope;
      vec4 mass=sampleStone(p*vec3(.036,.023,.036),weights);
      float h=p.y+.32*p.x-.16*p.z+.88*mass.x+.15*mass.y+.048*mass.b;
      vec4 bed=texture2D(grain,vec2(.012*(p.x-p.z),h*.043));
      float crack=1.-smoothstep(.016,.092,abs(.67*bed.y+.33*bed.z-.49));
      float quartz=smoothstep(.55,.68,bed.x*.62+.38*bed.z);
      float face=dot(mass-.5,vec4(.37,.29,.22,.16));
      if(terrainQuality>1.5){
        vec4 grit=sampleStone(p*.24,weights);
        face+=dot(grit-.5,vec4(.18,.19,.19,.15));
      }
      // Mineral seams follow the tilted bed. Damp gullies darken
      // shaded fractures and leave thin pale edges on the higher face.
      float lip=abs(.67*bed.y+.33*bed.z-.49);
      float rim=smoothstep(.042,.11,lip)*(1.-smoothstep(.11,.182,lip));
      float runoff=smoothstep(.52,.83,mass.y*.65+mass.r*.12+bed.a*.23);
      face+=.079*rim-.16*runoff*(1.-smoothstep(.0,.78,slope.y));
      vec3 rock=mix(vec3(.119,.137,.15),vec3(.396,.372,.324),quartz);
      float moss=smoothstep(.29,.81,slope.y+.51*face)*smoothstep(.31,.74,mass.r);
      rock=mix(rock,vec3(.14,.167,.059),moss);
      diffuseColor.rgb*=rock*max(.21,.99+1.48*face-.46*crack);
      normal=normalize(normal+mat3(viewMatrix)*vec3(face,bed.y-.5,mass.a-.5)*.39);
    `)
  }
  w.rock=mat
  w.update.push((t,wet)=>mat.color.setScalar(wet?.43:1))
}

const granite=`
  vec3 p=hillside;
  vec3 slope=inverseTransformDirection(normal,viewMatrix);
  vec3 weights=slope*slope;
  vec4 cliff=sampleStone(p*vec3(.0053,.00275,.0053),weights);
  vec2 face=vec2(.71*p.x+.82*p.z,p.y);
  vec4 cracks=texture2D(grain,face*vec2(.0091,.0021)+.049*cliff.xy);
  vec4 bed=texture2D(grain,vec2(.0021*face.x,.0067*face.y+.0013*face.x)+cliff.yz*.056);
  float roughness=dot(cliff-.5,vec4(.21,.26,.21,.18))+dot(bed-.5,vec4(.13,.18,.23,.21));
  float fissure=1.-smoothstep(.015,.128,abs(cracks.y+.38*cliff.r-.69));
  float detritus=dot(cracks,vec4(.31,.36,.21,.12));
  if(terrainQuality>1.5){
    vec4 grit=sampleStone(p*.021,weights);
    roughness+=dot(grit-.5,vec4(.17,.16,.16,.13));
    detritus+=dot(grit-.5,vec4(.14,.18,.22,.17));
  }
  // Uphill snow pockets follow the local gradient. Melt exposes sun-facing
  // rock and wind-scoured ridges. Fingers of ice reach lower into gullies.
  float aspect=dot(slope,vec3(-.55,0.,-.83));
  float altitude=p.y+73.*sin(.008*p.x+.007*p.z)+41.*sin(.024*p.z-.013*p.x);
  float sheltered=.54*slope.y-.105*aspect+.22*(1.-vColor.r);
  float fluting=smoothstep(.17,.76,cliff.r*.32+cracks.b*.21+cracks.r*.47);
  sheltered+=(fluting-.5)*.22-.18*smoothstep(.6,1.,abs(aspect));
  float frost=(altitude-411.)*.00129+sheltered+1.22*roughness+.29*(detritus-.5)-.23*fissure;
  // Wind strips the steepest ribs. Hold snow in the same sheltered grooves
  // as the ledges below so the broad faces read as folded rock at distance.
  float rib=smoothstep(.31,.81,1.-slope.y)*smoothstep(375.,620.,p.y);
  frost-=rib*(.59-.39*fluting);
  // A narrow darker band of saturated moraine below the ice, broken
  // by ledges and igneous seams. Filter fine snow fingers in the distance.
  float edge=.041+min(.078,fwidth(frost)*.64);
  float snow=smoothstep(.29-edge,.29+edge,frost)*smoothstep(158.,345.,altitude);
  float thaw=smoothstep(.06,.31,frost)*(1.-snow)*smoothstep(120.,285.,altitude);
  vec3 ice=mix(vec3(.43,.60,.81),vec3(1.26,1.37,1.5),
    smoothstep(.24,.72,frost+.13*(bed.r-.5)));
  ice*=1.-.18*fissure*(1.-smoothstep(.26,.55,frost));
  vec3 granite=mix(vec3(.067,.091,.126),vec3(.32,.31,.278),detritus);
  float lichen=(1.-smoothstep(145.,311.,altitude))*smoothstep(.18,.74,slope.y+.52*roughness);
  granite=mix(granite,vec3(.071,.126,.052),lichen);
  float glint=dot(slope,vec3(-.475,.482,-.734));
  ice*=1.+.17*glint;
  granite*=max(.19,.99+2.13*roughness-.46*fissure+.11*glint);
  granite*=mix(vec3(1.),vec3(.56,.65,.74),thaw);
  diffuseColor.rgb*=mix(granite,ice*(1.+.41*roughness),snow);
  normal=normalize(normal+mat3(viewMatrix)*vec3(roughness,detritus-.5,cliff.a-.5)*(.67-.42*snow));
`
const sandstone=`
  vec3 p=hillside;
  vec3 slope=inverseTransformDirection(normal,viewMatrix);
  vec3 weights=slope*slope;
  vec4 grit=sampleStone(p*.023,weights);
  vec2 face=vec2(p.x+.86*p.z,p.y);
  vec4 cliff=texture2D(grain,face*vec2(.014,.0033)+grit.xy*.006);
  // Tilted bedding planes cut through all adjoining fins, including the
  // vertical buttresses. Use mineral concentrations rather than ring colour.
  float h=p.y+.046*p.x+.023*p.z+1.6*sin(.023*face.x)+1.64*cliff.r+.45*grit.r+.16*grit.g;
  vec4 layers=texture2D(grain,vec2(.0021*face.x,.0041*h));
  vec4 seam=texture2D(grain,vec2(.26+.0007*face.x,.0028*h));
  float iron=smoothstep(.26,.72,.55*seam.x+.32*layers.r+.13*layers.g);
  vec3 rock=mix(vec3(.41,.124,.057),vec3(.97,.48,.215),iron);
  rock=mix(rock,vec3(.32,.083,.044),.54*smoothstep(.6,.87,seam.g*.59+seam.b*.41));
  rock+=vec3(.23,.19,.12)*smoothstep(.73,.93,seam.b);
  float surface=dot(grit-.5,vec4(.25,.28,.23,.18))+.14*(layers.b-.5);
  float fault=1.-smoothstep(.012,.086,abs(cliff.y+.29*grit.x-.66));
  if(terrainQuality>1.5)surface+=dot(sampleStone(p*.083,weights)-.5,vec4(.17,.18,.17,.12));
  // Thin ochre and gypsum bands have distinct profiles, independent
  // of the geometric rings. Filter before they become subpixel lines.
  float cycle=h*.92+.54*layers.x+.97*seam.a;
  float filterBand=1.-smoothstep(.18,.58,fwidth(cycle));
  float vein=fract(cycle);
  float ledge=smoothstep(.51,.82,vein)*(1.-smoothstep(.82,1.,vein));
  float bedrock=sin(.99*h+layers.r+2.1*cliff.r)+sin(2.73*h+layers.b);
  float striation=filterBand*(ledge*.17+.082*bedrock);
  float streak=smoothstep(.41,.78,cliff.y+.18*(grit.r-.5));
  rock=mix(rock,vec3(.34,.106,.042),.23*streak);
  rock*=1.+striation-.31*fault;
  float wear=smoothstep(.46,.91,slope.y+.27*surface);
  vec3 dust=mix(vec3(.59,.243,.112),vec3(.98,.608,.297),.37*grit.x+.63*cliff.x);
  diffuseColor.rgb*=mix(rock,dust,wear)*max(.29,.87+1.23*surface+.26*cliff.b-.21*fault);
  normal=normalize(normal+mat3(viewMatrix)*vec3(surface,cliff.y-.5+striation,grit.z-.5)*.48);
`

// A single shared grid winds all the way around the valley. Each chunk uses
// its own indices for frustum culling but reads the same smoothed normals at
// both edges. The first row extends beneath the meadow, even on steep slopes.
function alps(w,mat,noise){
  const sectors=16,cols=sectors*39,rows=55
  const count=cols*(rows+1)
  const vertices=new Float32Array(count*3),shades=new Float32Array(count*3)
  const indices=new Uint16Array(cols*rows*6)
  // Shape the divides independently. The taller crest above the switchback
  // drops into a saddle behind the village spire. The nearer shoulder moves
  // across its lower face as the car climbs through the next bend.
  // Pairs give the bearing from +Z in survey divisions and a height factor.
  const divisions=624
  const near=[
      0,.42,   8,.59,  15,.46,  21,.62,  38,.37,  45,.54,  50,.71,  54,.73,  57,.57,
     60,.68,  66,.59,  75,.46,  82,.88,  95,.69, 109,1.10, 122,.94, 133,.37, 148,.63,
    164,.27, 177,.59, 185,.46, 197,.86, 204,.98, 207,.80, 212,.97, 218,.50, 235,.60,
    251,1.00, 255,1.57, 258,1.13, 261,1.30, 267,.65, 278,.38, 292,.98, 298,.68, 317,1.32,
    332,.53, 337,.39, 340,.65, 342,.63, 344,.80, 346,.68, 349,.90, 354,.57, 365,.74, 380,.29, 390,.48,
    402,.21, 419,.57, 439,.36, 465,.73, 488,.37, 504,.26, 520,.19, 535,.18, 545,.60, 561,.25,
    576,.27, 585,.46, 598,.30, 611,.24, 624,.42
  ]
  const distant=[
      0,.67,  12,.86,  16,.93,  19,.78,  22,.87,  24,.75,  38,.55,  60,.66,
     76,.90,  81,1.33,  86,1.18,  94,.98, 106,.59, 114,.95, 131,.56, 137,.86, 144,.78,
    151,.76, 158,.78, 164,.58, 172,.83, 177,.76, 187,1.01, 193,.95, 196,.79,
    205,.63, 211,.76, 218,.49, 224,.34, 228,.61, 232,1.04, 234.6,1.34, 236.5,1.15,
    239,1.20, 241,1.05, 246,1.30, 248,1.10, 253,.70, 260,.57, 273,.845, 284,.62, 292,.85,
    303,.62, 320,.90, 335,.88, 355,.64, 373,.84, 391,.55, 407,1.10, 430,.63,
    448,.84, 468,.71, 480,.83, 495,.56, 520,.48, 535,.52, 543,.79, 547,.72, 554,.41,
    563,.65, 580,.28, 595,.59, 611,.49, 624,.67
  ]
  function profile(keys,at){
    const u=(at+divisions)%divisions
    let i=2
    while(keys[i]<u)i+=2
    const t=(u-keys[i-2])/(keys[i]-keys[i-2])
    return keys[i-1]+t*(keys[i+1]-keys[i-1])
  }
  function relief(x,z,r,i,j){
    const x0=x+.19*z+45*noise(x*.0054,z*.0041)
    const z0=z-.37*x+36*noise(x*.0047,z*.0058)
    const cut=abs(noise(.00293*x0,.00214*z0))
    const gully=abs(noise(.00843*x0,.00617*z0))
    const vein=abs(noise(.01751*x0,.01635*z0))
    const fracture=96-122*cut-87*gully-47*vein+17*noise(.033*x0,.032*z0)
    const fold=r*1040+114*noise(x/519,z/493)+62*noise(z0/236,x0/317)
    const saddle=233*noise(x/543,z/413)+74*noise(z0/143,x0/227)
    const scarps=204+111*noise(z0/281,x0/273)-abs(fold-1130)*.74
    const divide=563+saddle-abs(fold-1570)*1.22
    const far=808+183*noise(x0/410,z0/527)-abs(fold-2185)*1.36
    const summit=732-1.04*abs(x-112)-1.38*abs(fold-1570)-.36*abs(z+1458)
    let elevation=max(scarps,divide,far,summit)+fracture
    if(j>=8&&elevation>330){
      // Carry the crest into oblique buttresses. Ease into unchanged bedrock
      // below the snow line without flattening the sides of the passes.
      const farSide=smooth((fold-1670)/410)
      const along=i*divisions/cols+.009*(fold-1570)+.92*noise(x0/64,z0/142)
      const gain=profile(near,along)*(1-farSide)+profile(distant,along-6)*farSide
      const h=elevation-330
      elevation+=h*h/(h+21)*(gain-1)
      // A lower spur runs west from the grid summit into the pass.
      // Bend it towards the road and break its lip on the same gullies.
      const west=50-x
      const spur=567-max(.32*west,-1.2*west,1.7*west-248)
        -1.12*abs(z+1490-.28*west)+.52*fracture
      elevation+=max(0,spur-elevation)*smooth(h/58)
    }
    return [elevation,.75+.28*(1.-cut)-.18*gully-.13*vein]
  }
  for(let i=0;i<cols;i++){
    const a=tau*i/cols,c=cos(a),s=sin(a)
    const k=1/pow(c**4+s**4,.25)
    for(let j=0;j<=rows;j++){
      const r=.89+j*.0268
      const x=553+s*k*r*863,z=-8+c*k*r*938
      const [y,shade]=relief(x,z,r,i,j)
      const h=j<8?w.surface(x,z):0
      const height=j===0?h-94:j<8?h-26+(y-h+26)*smooth(j/8):y
      const m=j*cols+i
      vertices[3*m]=x;vertices[3*m+1]=height;vertices[3*m+2]=z
      shades[3*m]=shades[3*m+1]=shades[3*m+2]=shade
      if(!j)continue
      const n=j*cols+(i+1)%cols
      indices.set([m-cols,m,n,m-cols,n,n-cols],6*(i*rows+j-1))
    }
  }
  const surface=new T.BufferGeometry()
  surface.setAttribute('position',new T.BufferAttribute(vertices,3))
  surface.setAttribute('color',new T.BufferAttribute(shades,3))
  surface.setIndex(new T.BufferAttribute(indices,1))
  surface.computeVertexNormals()
  w.shade(vertices,indices)
  // Sample trees directly on the first mountain shelf. Using the valley
  // height here leaves trunks suspended over ravines or hidden in rock.
  w.shelf={vertices,indices,rows,cols}
  const length=indices.length/sectors,p=v(0,0,0)
  for(let i=0;i<sectors;i++){
    const g=new T.BufferGeometry(),box=new T.Box3()
    g.attributes=surface.attributes
    const sub=indices.subarray(length*i,length*(i+1))
    g.setIndex(new T.BufferAttribute(sub,1))
    for(const index of sub)box.expandByPoint(p.fromArray(vertices,3*index))
    g.boundingBox=box
    g.boundingSphere=box.getBoundingSphere(new T.Sphere())
    const mesh=new T.Mesh(g,mat)
    mesh.name='Glacial divide'
    w.scene.add(mesh)
  }
}

function badlands(w,mat,rand){
  const chunks=new Set()
  const profile=[[0,1],[.19,.86],[.28,.69],[.32,.65],[.36,.56],[.47,.54],[.51,.58],[.54,.48],
    [.61,.44],[.75,.43],[.79,.45],[.81,.39],[.92,.38],[.953,.4],[.98,.385],[1,.31]]
  const medium=[0,1,2,4,5,6,7,9,11,12,14,15].map(i=>profile[i])
  const low=[0,2,4,7,9,11,13,15].map(i=>profile[i])
  function mesa(x,z,wid,depth,h,lod=0){
    const b=w.batch(x,z,mat,580,false)
    chunks.add(b)
    const levels=[profile,medium,low][lod],n=[23,17,13][lod]
    const base=w.surface(x,z)-min(38,wid*.22)
    const lean=(rand()-.5)*.17,tilt=(rand()-.5)*.081
    const crown=lod===2?1.04+rand()*.84:.73+rand()*.6
    const angle=rand()*tau,tone=.75+.24*rand(),notch=(rand()-.5)*.096
    const groove=Array.from({length:n},()=>rand())
    const square=a=>Math.sign(a)*pow(abs(a),.69)
    const shape=groove.map((_,i)=>[square(sin(angle+tau*i/n)),square(cos(angle+tau*i/n))])
    const start=b.p.length/3
    for(let j=0;j<levels.length;j++){
      const [t,scale]=levels[j]
      for(let i=0;i<n;i++){
        const [a,d]=shape[i],u=groove[i]
        const gullies=abs(sin(11*a+5*d+1.46*t+u))
        const weather=.71+.28*u+.047*cos(i*3+t*12)+.036*sin(4*i+33*t)+.076*gullies
        const r=scale*weather*(1+t*(crown-1))
        const py=t+smooth(t*2)*(tilt*d+.043*(u-.5)+notch*a+.015*cos(7*d+1.17*a))
        const px=x+wid*(r*a+t*lean),pz=z+depth*r*d
        const y=j?base+h*py:min(base,w.surface(px,pz)-15-wid*.19)
        const undercut=j>0&&levels[j-1][1]<scale?.16:0
        const shade=tone*(.57+.29*u+.16*gullies-undercut)*(.63+.37*smooth(t*2.5))
        b.point(v(px,y,pz),new T.Color(shade,shade*.93,shade*.86),0,0)
        if(!j)continue
        const k=start+j*n+i,l=start+j*n+(i+1)%n
        b.i.push(k-n,l-n,k,k,l-n,l)
      }
    }
    const cap=b.p.length/3
    b.point(v(x+wid*lean,base+h*1.022,z),0xffedcb,0,0)
    for(let i=0;i<n;i++)b.i.push(cap-n+i,cap-n+(i+1)%n,cap)
  }
  // Distant mesas surround the course in two staggered shelves.
  for(let i=0;i<41;i++){
    const a=tau*i/41,r=i%2===0?1850:1540
    const x=545+sin(a)*r,z=-65+cos(a)*r*1.14
    const width=256+rand()*218
    mesa(x,z,width,width*(.62+.33*rand()),126+rand()*187,2)
  }
  // The nearer outcrops form groups of fins at the same mineral seam.
  function outcrop(x,z,r,h){
    if(!w.free(x,z,r+13))return
    w.reserve(x,z,r*.94)
    mesa(x,z,r,r*.79,h,0)
    const a=rand()*tau
    for(const sign of [-1,1]){
      if(sign<0&&rand()<.38)continue
      const u=x+sign*r*.48*cos(a),v=z+sign*r*.49*sin(a)
      mesa(u,v,r*.41,r*.52,h*(.45+rand()*.51),1)
    }
  }
  outcrop(-137,-82,54,79)
  outcrop(134,-214,65,72)
  outcrop(-157,-419,69,112)
  outcrop(221,-309,58,88)
  for(let i=0;i<137;i++){
    const x=rand()*1940-410,z=rand()*2050-1140,r=25+46*rand()
    if(abs(x)<110&&z>-720&&z<195)continue
    outcrop(x,z,r,r*(.87+1.18*rand()))
  }
  for(const b of chunks)w.shade(b.p,b.i)
}

// Rasterise highest blocker elevation along the afternoon sun at load time.
// This keeps distant ridges out of every dynamic shadow-map pass. Five metres
// per level is adequate for valley-scale shadows and fits in one red channel.
function bakeTerrain(w){
  const n=1536,pixels=new Uint8Array(n*n)
  const map=new T.DataTexture(pixels,n,n,T.RedFormat)
  // The bearing is shared by the two venues. The higher Col du Vent sun
  // shortens the shadows and the lower Sirocco sun lengthens them.
  const slope=new T.Vector2(.52,.78).divideScalar(w.alpine?.56:.29)
  w.sunSlope=slope
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  w.sunMap=map
  w.shade=(positions,indices)=>{
    const coords=new Float32Array(positions.length)
    for(let k=0;k<positions.length;k+=3){
      const h=positions[k+1]
      coords[k]=n*(.5+(positions[k]+h*slope.x-556)/5120)
      coords[k+1]=n*(.5+(positions[k+2]+h*slope.y+42)/5120)
      coords[k+2]=(h+92)*.2
    }
    for(let i=0;i<indices.length;i+=3){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
      const ax=coords[a],ay=coords[a+1],az=coords[a+2]
      const bx=coords[b],by=coords[b+1],bz=coords[b+2],cx=coords[c],cy=coords[c+1],cz=coords[c+2]
      const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
      if(abs(area)<.04)continue
      const x0=max(0,floor(min(ax,bx,cx))),x1=min(n-1,floor(max(ax,bx,cx)))
      const y0=max(0,floor(min(ay,by,cy))),y1=min(n-1,floor(max(ay,by,cy)))
      const ux=(cy-ay)/area,uy=(ax-cx)/area,vx=(ay-by)/area,vy=(bx-ax)/area
      for(let y=y0;y<=y1;y++){
        let u=(x0+.5-ax)*ux+(y+.5-ay)*uy,v=(x0+.5-ax)*vx+(y+.5-ay)*vy
        for(let x=x0;x<=x1;x++,u+=ux,v+=vx){
          if(u<0||v<0||u+v>1)continue
          const k=x+y*n
          pixels[k]=max(pixels[k],min(255,az+u*(bz-az)+v*(cz-az)))
        }
      }
    }
  }
}

export function highlands(w,noise,random){
  bakeTerrain(w)
  w.shade(w.groundOccluder.attributes.position.array,w.groundOccluder.index.array)
  const mat=w.lit(),grain=erosionMap(random(43518))
  w.erosion=grain
  if(w.alpine)alpineRock(w,grain)
  mat.customProgramCacheKey=()=>w.alpine?'glacialRange':'desertRange'
  mat.onBeforeCompile=shader=>{
    landscapeHaze(shader,w)
    shader.uniforms.grain={value:grain}
    shader.uniforms.terrainQuality=w.quality||{value:2}
    shader.fragmentShader=erosion+shader.fragmentShader.replace('#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\n'+(w.alpine?granite:sandstone))
  }
  if(w.alpine)alps(w,mat,noise)
  else badlands(w,mat,random(2784361))
  w.update.push((t,wet)=>{
    mat.color.setScalar(wet?(w.alpine?.32:.47):1)
    mat.emissive.setHex(wet?(w.alpine?0x050b12:0x100c0a):0)
  })
}
