import {calving} from './calving.js';
// Frostfjord. Two basalt headlands, a deep-water sound and a calving glacier.
// Shore coordinates are measured from the two runway thresholds, in metres.
import * as T from 'three';
import {ridgeMist} from './clouds.js';
import {noiseTexture} from './canyon.js';

const {PI,sin,cos,abs,max,min,hypot,floor}=Math;
const sea=-46;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const {smoothstep:smooth,lerp}=T.MathUtils;
function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
const rand=random(15251);
const grid=Float32Array.from({length:256*256},()=>rand()*2-1);
function noise(x,z){
  const i=floor(x),j=floor(z);
  const u=smooth(x-i,0,1),v=smooth(z-j,0,1);
  const a=i&255,b=(i+1)&255,c=(j&255)<<8,d=((j+1)&255)<<8;
  return lerp(lerp(grid[c+a],grid[c+b],u),lerp(grid[d+a],grid[d+b],u),v);
}

// The headlands are scalloped at the waterline, leaving two short peninsulas
// below the ramps. Cut an analytical channel under each tyre contact patch.
function topography(route){
  const span=route.landing-route.launch;
  function shore(x,z){
    const north=z<=-span*.5;
    const r=north?route.radius:route.turns.at(-1).radius;
    const k=north?-z-span:z;
    const beyond=max(0,k-(north?route.north-route.landing:route.launch+85));
    const distance=abs(hypot(x+r,beyond)-r);
    const edge=k+6+smooth(distance,26,104)*(58*noise(x/108,z/106)+33*noise(x/31,z/38));
    const ridge=1-abs(noise((x+z*.37)/304,z/240));
    const fold=1-abs(noise(x/136,(z-x*.27)/126));
    const grain=13*noise(x/55,z/72)+6*noise(x/24,z/26)+2.4*noise(x/8,z/11);
    const couloir=1-abs(noise((x+z*.53)/59,z/103));
    const spine=.12+1.06*ridge**3+.6*fold**2+.21*couloir**3;
    const profile=spine*min(632,distance*.82);
    const rake=1-abs(noise((x+z*.31)/105,z/167));
    const y=profile*(.79+.28*noise(x/227,z/320)+.13*rake**3)+grain;
    const slope=max(0,y)*smooth(distance,24,128);
    const bed=lerp(-.66,slope,smooth(distance,13,19));
    return lerp(sea-19,bed,smooth(edge,-11,4));
  }
  return shore;
}

function coast(scene,shore,span,noiseMap,clock){
  const material=new T.MeshLambertMaterial();
  // Sample the high face and shelf independently to avoid vertical smears.
  // The snow line climbs steep faces more slowly than windward terraces.
  material.onBeforeCompile=shader=>{
    shader.uniforms.geology={value:noiseMap};shader.uniforms.clock=clock;
    shader.vertexShader='varying vec3 shelf;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n shelf=position;');
    shader.fragmentShader='varying vec3 shelf;uniform sampler2D geology;uniform float clock;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec3 n=normalize(cross(dFdx(shelf),dFdy(shelf)));
        vec3 p=shelf;
        vec2 face=vec2(p.x+p.z,p.y-.185*p.x);
        vec4 seams=texture2D(geology,face*vec2(.004,.012));
        vec4 crust=texture2D(geology,p.xz*.007);
        vec4 stone=mix(seams,crust,n.y*n.y);
        vec4 gravel=texture2D(geology,(face*.85+p.xz*.39)*.071);
        float textureGain=.51+.3*stone.g+.18*stone.r+.19*stone.b+.2*gravel.g+.24*gravel.a;
        float dust=stone.r*.22+stone.b*.36+gravel.g*.15+gravel.b*.09-.39;
        vec4 furrow=texture2D(geology,vec2(p.x+.48*p.z-.4*p.y,p.y)*vec2(.013,.003));
        float crest=smoothstep(24.,340.,p.y);
        dust+=.17*(furrow.g-.41);
        // Drift lines build up in the lee of the ridge. Use the
        // continuous vertex slope to avoid snow in triangular patches.
        vec3 terrain=normalize(vNormal*mat3(viewMatrix));
        vec3 slope=normalize(mix(terrain,n,.26));
        float lee=dot(slope,vec3(-.65,0.,.76));
        float drift=.5+.5*sin(p.y*.76+p.x*.18+seams.r*2.8);
        float cold=smoothstep(.67,.88,slope.y+dust+.52*crest+.14*lee+.09*drift);
        cold*=smoothstep(-29.,-3.,p.y+stone.g*12.);
        vec3 rock=mix(vec3(.034,.055,.084),vec3(.216,.218,.242),seams.g*seams.g);
        vec3 snow=mix(vec3(.42,.63,.78),vec3(.92,.972,1.),smoothstep(.34,.84,crust.r+stone.b*.28));
        vec3 tint=mix(rock,snow,cold)*textureGain;
        // Blue-shadowed gullies under wind-scoured ridgelines, with
        // narrow flutes of white rime following the steepest faces.
        float rime=smoothstep(.72,.94,furrow.r+furrow.g*.11)*crest;
        tint=mix(tint,snow,rime*.79);
        vec4 mist=texture2D(geology,(p.xz+p.y*vec2(-1.49,1.87)-3.*clock)*.00037);
        tint*=mix(vec3(1.),vec3(.46,.57,.78),smoothstep(.49,.92,mist.r*.71+mist.g*.29));
        float gully=1.-smoothstep(.004,.07+fwidth(furrow.r)*.47,abs(furrow.r-.48+.16*seams.g));
        tint*=1.-.49*gully*(1.-cold);
        tint+=vec3(1.,.91,.78)*cold*.42*pow(max(0.,dot(slope,normalize(vec3(.58,.39,-.73)))),5.);
        tint+=vec3(.074,.12,.18)*cold*drift;
        float wet=smoothstep(-46.,-37.,p.y+stone.b*1.8);
        diffuseColor.rgb=tint*mix(vec3(.22,.39,.44),vec3(1.),wet);
        `);
  };
  for(const dir of [-1,1]){
    const x=[],z=[];
    const knots=(a,b,step,add)=>{for(let n=a;n<b;n+=step)add(n)};
    knots(-2460,-750,30,n=>x.push(n));
    knots(-750,-400,10,n=>x.push(n));
    knots(-400,162,4,n=>x.push(n));
    knots(162,750,10,n=>x.push(n));
    knots(750,2460,30,n=>x.push(n));
    knots(-144,735,5,n=>z.push(n));
    knots(735,1020,10,n=>z.push(n));
    knots(1020,2500,30,n=>z.push(n));
    if(dir<0)z.reverse();
    const positions=[],w=x.length,rng=random(9314);
    for(let j=0;j<z.length;j++)for(let i=0;i<x.length;i++){
      const u=x[i]+(rng()-.5)*1.8,v=(dir<0?-span:0)+z[j]*dir+(rng()-.5)*1.8;
      positions.push(u,shore(u,v),v);
    }
    // Split distant ridges from near slopes. The shadow, rear-view and
    // reflection passes should not redraw the opposite shore on every bend.
    const sources=new T.BufferGeometry(),tiles=new Map();
    const indices=[];
    sources.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    for(let j=1;j<z.length;j++)for(let i=1;i<w;i++){
      const k=i+j*w;
      const tile=Math.floor(x[i]/450)+32*Math.floor(z[j]/455);
      if(!tiles.has(tile))tiles.set(tile,[]);
      tiles.get(tile).push(k-w-1,k-1,k,k,k-w,k-w-1);
      indices.push(k-w-1,k-1,k,k,k-w,k-w-1);
    }
    sources.setIndex(indices);
    sources.computeVertexNormals();
    // Share positions and smooth normals across tile edges. Culling uses a
    // separate sphere per index subset, including the submerged cliff bases.
    const point=V();
    for(const cells of tiles.values()){
      const g=new T.BufferGeometry();
      g.setAttribute('position',sources.attributes.position);
      g.setAttribute('normal',sources.attributes.normal);
      g.setIndex(cells);
      const bounds=new T.Box3();
      for(const k of cells)bounds.expandByPoint(point.fromArray(positions,3*k));
      g.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
      g.boundingBox=bounds;
      const mesh=new T.Mesh(g,material);
      mesh.name='Frostfjord coast';
      scene.add(mesh);
    }
  }
}

// Build individual asymmetric stacks in a single draw. The top cap slopes
// with the wind, while submerged vertices taper out into the water.
function stacks(scene,map,span,shore,clock,quality,sources){
  const points=[],colors=[],blocks=[],indices=[],rng=random(5929);
  // One two-metre atlas describes the shore for both the breakers and
  // the reflected view. G measures metres above sea level / 384.
  // B separates ice from rock, A carries the sloping snow line.
  const size=768,foam=new Uint8Array(size*size*4);
  // Include the actual cut coastline in the breaker lookup. High cliffs
  // occupy the landward side while the wet rock fringe receives foam.
  for(let j=0;j<size;j++){
    const z=j*2-1240;
    if(z<-160&&z>160-span)continue;
    for(let i=0;i<size;i++){
      const y=shore(i*2-600,z);
      const at=4*(i+j*size);
      foam[at]=255*smooth(y,sea-19,sea+2);
      foam[at+1]=255*min(1,max(0,(y-sea)/384));
      foam[at+3]=255*smooth(y,-6,52);
    }
  }
  function rock(x,z,rx,rz,top,ice=false,plate=false){
    const segments=ice?(rx<30?9:13):23;
    const shift=rng()*.78;
    // A planar atlas stores breaker intensity around all the obstacles
    // without a transparent polygon per floe or a per-frame depth copy.
    const u=(x+600)*.5,v=(z+1240)*.5;
    for(let j=max(0,floor(v-rz));j<min(size,v+rz);j++)
      for(let i=max(0,floor(u-rx));i<min(size,u+rx);i++){
        const r=hypot((i-u)/(.58*rx),(j-v)/(.58*rz));
        const q=1-smooth(r,.6,1.58);
        const at=4*(i+j*size);
        foam[at]=max(foam[at],255*q);
        const h=min(1,(top-sea)/384)*(1-smooth(r,.55,1.68));
        if(255*h>foam[at+1]){
          foam[at+1]=255*h;
          foam[at+2]=ice?255:0;
          foam[at+3]=ice?224:63;
        }
      }
    const base=points.length/3;
    const tilt=(.68*rng()-.34)*(plate?.18:1);
    const scale=Array.from({length:segments},()=>.66+rng()*.59);
    const layers=ice?[-.17,.14,.67,.95,1]:[-.08,.04,.14,.24,.36,.47,.52,.64,.71,.77,.82,.85,.87,.95,1];
    const bowl=plate?[1.02,1,1,.99,.03]:ice?[1.15,1,.91,.68,.04]:[1.38,1.12,1.05,1.08,1,.91,.97,.94,.81,.79,.88,.83,.78,.64,.06];
    // Preserve the original seeded outlines, even for the ice plates.
    // Only exposed faces above the water get additional ridges. Each
    // ridge is anchored to its column so it stays coherent up the cliff.
    const ridges=!ice?1+quality:top>sea+24&&quality>1?2:1;
    const strata=!ice&&quality>=2?2:top>sea+24?max(1,quality):1;
    const around=segments*ridges,rows=(layers.length-1)*strata;
    const rings=layers.map((h,j)=>Array.from({length:segments},(_,i)=>{
      const d=scale[i]*(.92+rng()*.17)*bowl[j];
      const y=h+.042*rng()+.12*d*sin(i*2*PI/segments+shift);
      return [d,y,.65+.59*rng()];
    }));
    const cold=new T.Color(ice?0x2398be:0x334554),white=new T.Color(0xdcf5ff),c=new T.Color();
    for(let j=0;j<=rows;j++){
      const low=floor(j/strata),high=min(layers.length-1,low+1),v=j/strata-low;
      const h=lerp(layers[low],layers[high],v);
      const blend=ice?max(h,0):smooth(h,.85,.96);
      for(let i=0;i<around;i++){
        const a=2*PI*i/around,m=floor(i/ridges),n=(m+1)%segments,u=i/ridges-m;
        const sample=key=>lerp(lerp(rings[low][m][key],rings[low][n][key],u),
            lerp(rings[high][m][key],rings[high][n][key],u),v);
        const ridge=sin(u*PI)*(.058*cos(13*i+3*h)+.047*sin(6*i+11*h+shift));
        const scree=.027*sin(PI*v)*sin(7.2*j+3*a);
        const d=sample(0)*(1+ridge+scree),y=sample(1)+.006*ridge;
        const k=base+i+j*around,p=k+1-(i===around-1?around:0);
        // The shallow bits of ice heave with a common phase. The tall
        // seracs of the glacier must never wobble with the loose pack.
        blocks.push(x,z,ice&&top<sea+24?1:0,ice?1:0);
        points.push(x+rx*(d*cos(a)+tilt*h),sea+(top-sea)*y,z+rz*d*sin(a));
        c.copy(cold).lerp(white,blend).multiplyScalar(sample(2)+ridge).toArray(colors,k*3);
        if(j)indices.push(k-around,k,p,p,p-around,k-around);
      }
    }
    if(ice&&top>48&&x>155&&x<297&&z<-105&&z>105-span){
      // Pick a single exposed corner on the landward skyline of each
      // front, then thin the candidates along the length of the fjord.
      let tip=null
      for(let k=base+around*2*strata;k<base+around*(rows+1);k++){
        const i=k*3
        if(points[i]<128||points[i+1]<30)continue
        if(!tip||points[i]<tip.x)tip=V(points[i],points[i+1],points[i+2])
      }
      if(tip&&sources.every(p=>abs(p.z-tip.z)>115))sources.push(tip)
    }
    const cap=base+rows*around;
    for(let i=2;i<around;i++)indices.push(cap,cap+i,cap+i-1);
  }
  for(const r of [[-98,-156,39,72,75],[138,-249,54,86,125],[-144,-386,22,46,33],
    [83,-578,29,47,68],[118,-612,25,33,57],[-115,-712,43,45,103],
    [149,-827,58,76,118],[-431,-612,81,125,161],[-590,-320,115,96,320]])rock(...r);
  // Right bank is a long tidal ice front with loose fragments in its wake.
  for(let i=0;i<92;i++){
    const z=-span*rng(),w=39+58*rng();
    rock(400+107*sin(z*.009)+187*rng(),z,w,w,95+215*rng(),true);
  }
  for(let i=0;i<310;i++){
    const m=2+11*rng()**4;
    rock(-473+781*rng(),-span*rng(),m,m*(.57+rng()),sea+m*(.13+.64*rng()),true);
  }
  // Seracs break away from the main glacier. The long, wind-aligned
  // rafts between them are much flatter than the calved blue bergs.
  for(let i=0;i<58;i++){
    const z=-span*rng(),x=226+88*sin(z*.009)+rng()*58;
    rock(x,z,13+rng()*25,26+rng()*35,42+103*rng(),true);
  }
  for(const [x,z] of [[-38,-252],[91,-449],[-69,-517],[46,-814]]){
    for(let i=0;i<109;i++){
      const u=rng()-.5,v=rng()-.5,r=2.1+4.5*rng()**2;
      rock(x+u*86+v*57,z+v*163,r,r*(.65+.7*rng()),sea+.63+rng()**2*1.22,true,true);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('block',new T.Float32BufferAttribute(blocks,4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.ice={value:map};shader.uniforms.clock=clock;
    shader.vertexShader='attribute vec4 block;varying vec3 cliff;varying float frozen;uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      frozen=block.w;
      cliff=position;
      float phase=.15*block.x+.27*block.y-1.26*clock;
      transformed.y+=block.z*(.32*sin(phase)+.018*cos(phase)*(position.x-block.x));
      transformed.x+=block.z*.42*cos(phase*.65);`);
    shader.fragmentShader='varying vec3 cliff;uniform sampler2D ice;varying float frozen;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 face=vec2(cliff.x+cliff.z,cliff.y-.112*cliff.x);
        vec4 floes=texture2D(ice,face*vec2(.009,.022));
        vec4 grain=texture2D(ice,face*.074);
        float vein=smoothstep(.45,.51,abs(floes.g-.5+grain.b*.14));
        float stratum=.81+.19*cos(face.y*.77+floes.g+grain.b*.81);
        diffuseColor.rgb*=.29+.98*floes.r+.36*floes.g+.48*grain.b+.22*grain.a;
        diffuseColor.rgb*=mix(stratum,1.16,smoothstep(.04,.32,diffuseColor.b));
        diffuseColor.rgb*=1.-.34*vein;
        vec3 facet=normalize(cross(dFdx(cliff),dFdy(cliff)));
        vec3 slope=normalize(mix(normalize(vNormal*mat3(viewMatrix)),facet,.45));
        float coast=cliff.y+46.;
        float tide=1.-smoothstep(0.,3.7,coast+floes.g*1.3);
        float mottle=dot(grain.rgb,vec3(.44,.34,.22));
        if(frozen>.5){
          // A view-dependent refracted layer beneath the outer faults
          // creates parallax through the ice without a screen capture.
          vec3 n=slope;
          vec3 eye=normalize(cameraPosition-cliff);
          vec3 ray=refract(-eye,n,1./1.31);
          vec2 uv=vec2(cliff.x+cliff.z,cliff.y-.22*cliff.z);
          vec4 deep=texture2D(ice,(uv+vec2(ray.x+ray.z,ray.y)*5.)*vec2(.018,.0051));
          float fracture=abs(floes.r-.43+.06*(grain.r-.5));
          float split=1.-smoothstep(.004,.038+fwidth(fracture)*.36,fracture);
          float core=1.-smoothstep(.01,.064,abs(deep.g-.5+.12*deep.b));
          float frost=smoothstep(.54,.96,n.y+floes.b*.27);
          float edge=pow(1.-clamp(dot(n,eye),0.,1.),3.);
          vec3 abyss=mix(vec3(.004,.117,.29),vec3(.055,.69,.96),deep.r);
          vec3 interior=mix(abyss,vec3(.74,.97,1.),.34*core+.2*deep.b);
          vec3 surface=mix(interior,diffuseColor.rgb,.24+.55*frost);
          float plane=face.x*.126+face.y*.041+.14*floes.r+.025*mottle;
          float seam=abs(fract(plane)-.5);
          float cut=(1.-smoothstep(.008,.038+.28*fwidth(plane),seam))
                     *smoothstep(.26,.81,deep.b)*(1.-smoothstep(.26,.75,fwidth(plane)));
          surface*=1.-.53*split;
          surface=mix(surface,vec3(.002,.11,.21),.82*cut);
          float snow=smoothstep(.41,.92,n.y+.39*(floes.g-.51)+.22*mottle);
          surface=mix(surface,vec3(.58,.81,.92)*(.66+.56*mottle),snow);
          diffuseColor.rgb=surface+vec3(.34,.52,.61)*(edge+.43*core+.09*grain.a);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.18,.51,.61),tide);
          // Teal light escapes shadowed facets, especially at the keel.
          totalEmissiveRadiance+=vec3(.0,.056,.079)*deep.r*(1.-frost);
        }else{
          // Vertical fissures and flaking basalt, with snow trapped
          // on ledges rather than a single horizontal white cap.
          vec4 striae=texture2D(ice,vec2(face.x*.027+.008*floes.r,cliff.y*.003));
          float cleft=abs(striae.r+.22*striae.g-.61+.077*(grain.b-.5));
          float cut=1.-smoothstep(.008,.064+fwidth(cleft)*.42,cleft);
          float crust=smoothstep(.45,.82,slope.y+.39*(floes.r-.64)+.23*grain.g);
          crust*=smoothstep(.6,15.,coast);
          float layer=.42+.42*striae.r+.46*floes.g+.19*striae.b;
          vec3 basalt=mix(vec3(.016,.026,.052),vec3(.18,.196,.21),mottle*mottle)*layer;
          basalt*=1.-.57*cut;
          basalt*=mix(vec3(1.),vec3(.22,.42,.54),tide);
          vec3 snow=vec3(.54,.73,.82)*(.61+.8*mottle);
          diffuseColor.rgb=mix(basalt,snow,crust);
        }
      `);
  };
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Calving shelf';
  scene.add(mesh);
  const atlas=new T.DataTexture(foam,size,size,T.RGBAFormat);
  atlas.minFilter=atlas.magFilter=T.LinearFilter;
  atlas.needsUpdate=true;
  return atlas;
}

function sound(scene,span,map,clock,wet,atlas,quality){
  const material=new T.MeshBasicMaterial({color:0xffffff});
  material.defines={...material.defines,REFLECTION_STEPS:[0,4,6,8][quality]};
  material.onBeforeCompile=shader=>{
    shader.uniforms.foam={value:atlas};shader.uniforms.water={value:map};shader.uniforms.t=clock;shader.uniforms.night={value:wet};
    shader.vertexShader='varying vec3 wave;uniform float t;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      wave=(modelMatrix*vec4(position,1.)).xyz;
      // Cross-seas: two long swells with different group velocities.
      transformed.z=.34*sin(.076*wave.x+.106*wave.z-1.12*t)
                   +.19*cos(.119*wave.x-.092*wave.z-1.32*t);
      wave.y+=transformed.z;`);
    shader.fragmentShader='varying vec3 wave;uniform sampler2D water;uniform sampler2D foam;uniform float t;uniform bool night;\n'+shader.fragmentShader
    .replace('#include <color_fragment>',`
      vec2 uv=wave.xz*vec2(.005,.011);
      vec4 longWave=texture2D(water,uv+vec2(-.006,.002)*t);
      vec4 shortWave=texture2D(water,uv.yx*1.69+vec2(.007,-.002)*t);
      vec3 eye=normalize(cameraPosition-wave);
      vec2 r=longWave.gr*.21+shortWave.bg*.27+longWave.ba*.2-.34;
      vec3 n=normalize(vec3(r.x,1.,r.y)+.69*normalize(cross(dFdx(wave),dFdy(wave)))-vec3(0.,.69,0.));
      vec3 ray=reflect(-eye,n);
      float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
      vec2 coord=(wave.xz+vec2(600.,1240.))/1536.;
      float margin=1.-smoothstep(.44,.5,max(abs(coord.x-.5),abs(coord.y-.5)));
      float shoal=texture2D(foam,coord+r*.005).r*margin;
      float foamBand=smoothstep(.21,.87,shoal+.33*(longWave.b-.5));
      vec4 chop=texture2D(water,uv*4.12+r*.061-t*.018);
      float rip=smoothstep(.76,.95,.67*longWave.r+.26*chop.g+.13*shortWave.b);
      float ripple=sin(14.*shoal+t*1.87+chop.g*5.+shortWave.b*3.);
      float spume=smoothstep(.39,.86,.42*chop.r+.4*chop.g+.38*longWave.b);
      float breaker=foamBand*spume*smoothstep(.35,.69,shortWave.g+.21*ripple);
      float spec=pow(max(0.,dot(ray,normalize(vec3(.58,.39,-.73)))),170.);
      vec3 base=mix(vec3(.004,.045,.094),vec3(.008,.256,.323),.17+.6*longWave.r*shortWave.r);
      vec3 sky=mix(vec3(.021,.084,.16),vec3(.47,.79,1.),smoothstep(-.22,.99,ray.y));
      // Trace a reflected view through the local height atlas instead
      // of redrawing the fjord from a second camera. Avoid hard bands
      // by fading oblique hits near the silhouette of each obstruction.
      vec3 reflected=night?vec3(.024,.139,.184):sky;
      float visible=1.;
      #if REFLECTION_STEPS > 0
        for(int i=0;i<REFLECTION_STEPS;i++){
          float f=(float(i)+.42+.23*chop.g)/float(REFLECTION_STEPS);
          float reach=5.+247.*f*f;
          vec2 uvHit=coord+ray.xz*reach/1536.;
          vec3 sampleRock=texture2D(foam,uvHit).gba;
          float h=sampleRock.x*384.;
          float block=smoothstep(.3,2.4,h)*smoothstep(-4.,6.,h-reach*max(.01,ray.y));
          block*=1.-smoothstep(.48,.5,max(abs(uvHit.x-.5),abs(uvHit.y-.5)));
          vec3 rock=mix(vec3(.018,.041,.078),vec3(.087,.36,.48),sampleRock.y);
          rock=mix(rock,vec3(.39,.69,.8),sampleRock.z*smoothstep(.47,1.04,ray.y*reach/max(h,.01)));
          reflected+=visible*block*((night?.19:1.)*rock-reflected);
          visible*=1.-block;
        }
      #endif
      float gloss=(.13+.73*fresnel)*(1.-.19*foamBand);
      diffuseColor.rgb=mix(night?base*.29:base,reflected,gloss);
      diffuseColor.rgb*=.57+.43*visible;
      if(!night)diffuseColor.rgb+=vec3(5.,4.,2.)*spec*visible;
      float ring=foamBand*(.35+.28*ripple)*spume;
      vec3 whitecap=vec3(.56,.83,.94)*min(1.,breaker+ring+rip)+vec3(.015,.095,.108)*foamBand;
      diffuseColor.rgb+=night?.18*whitecap:whitecap;
    `);
  };
  const water=new T.Mesh(new T.PlaneGeometry(6000,span+630,320,144),material);
  water.name='Frostfjord sound';
  water.rotation.x=-PI/2;
  water.position.set(0,sea,-span*.5);
  scene.add(water);
}

function aurora(scene,map,clock){
  const sky=new T.Mesh(new T.SphereGeometry(1,24,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    uniforms:{noiseMap:{value:map},clock},
    vertexShader:`
      varying vec3 eye;
      void main(){
        eye=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      varying vec3 eye;
      uniform float clock;
      uniform sampler2D noiseMap;
      void main(){
        vec3 d=normalize(eye);
        float a=atan(d.x,d.z)*.15915494;
        vec4 phase=texture2D(noiseMap,vec2(a,.4+clock*.002));
        float fold=.06*sin(31.416*a+clock*.37)+.058*cos(56.55*a+phase.r*3.-clock*.23);
        float floorHeight=.046+.22*phase.r+.048*phase.g+fold;
        float h=d.y-floorHeight;
        float k=smoothstep(-.04,.047,h)*(1.-smoothstep(.02,.31,h));
        vec3 color=mix(vec3(.023,.88,.56),vec3(.41,.13,.69),smoothstep(.04,.25,h));
        vec4 rays=texture2D(noiseMap,vec2(5.*a+.047*d.y+.03*phase.g,.24+clock*.005));
        float streamer=.21+.38*phase.b+.37*rays.g+.23*rays.a;
        float h2=h-.095-.16*cos(a*12.566+clock*.32);
        float veil=smoothstep(-.015,.043,h2)*(1.-smoothstep(.04,.32,h2));
        color*=k*streamer;
        color+=mix(vec3(.12,.53,.71),vec3(.46,.071,.49),smoothstep(.05,.26,h2))*veil*rays.r;
        color+=vec3(.019,.68,.33)*exp(-450.*h*h)*rays.b;
        gl_FragColor=vec4(color,.62*smoothstep(0.,.095,d.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false;sky.renderOrder=901;
  scene.add(sky);
}

// Three different sprays of spruce needles on one mip chain. Draw the
// dark underside first, then accumulate snow on the upward-facing tips.
// No canvas or runtime updates are needed, including in rear-view passes.
function spruceAtlas(){
  const width=768,height=512,pixels=new Uint8Array(4*width*height);
  const rand=random(53714);
  function twig(x,y,u,v,r,tint){
    const steps=max(1,Math.ceil(hypot(u-x,v-y)));
    for(let j=0;j<=steps;j++){
      const t=j/steps,radius=max(.75,r*(1-.65*t));
      const cx=lerp(x,u,t),cy=lerp(y,v,t);
      for(let b=max(0,floor(cy-radius));b<=min(height-1,cy+radius);b++)
        for(let a=max(0,floor(cx-radius));a<=min(width-1,cx+radius);a++){
          if((a-cx)**2+(b-cy)**2>radius*radius)continue;
          const p=(b*width+a)*4;
          pixels[p]=tint>>16;pixels[p+1]=tint>>8;pixels[p+2]=tint;pixels[p+3]=255;
        }
    }
  }
  for(let row=0;row<3;row++){
    const centre=row*256+128;
    twig(centre,0,centre,503,6,0x493936);
    for(let y=106+row*9;y<496;y+=9+rand()*7){
      for(const side of [-1,1]){
        if(rand()<.105)continue;
        const t=(496-y)/390;
        const span=side*(6+95*t**.77)*(.68+.37*rand());
        const drop=(.28+rand()*.45)*abs(span);
        const bough=u=>y-drop*u*(1.5-.56*u)+10*u**4;
        const frost=rand()*.35+.31*(1-t)+row*.105;
        for(let k=0;k<15;k++){
          const u=k/15,x=centre+u*span,h=bough(u);
          const f=(.47+.53*t)*(1-.4*u);
          const dx=side*(8+rand()*17)*f;
          twig(x,h,x+dx,h-(9+rand()*18)*f,5*f,0x12363c);
          twig(x,h,x+dx,h+(5+rand()*9)*f,6*f,u<.4?0x1e4745:0x37605e);
          twig(x,h+2,x+dx*.87,h+(9+rand()*11)*f,4*f,rand()<frost?0xb7d8dd:0x567c79);
          if(rand()<frost)twig(x,h+3,x+dx*.66,h+10*f,2.3*f,0xe2f4f8);
        }
      }
    }
  }
  const map=new T.DataTexture(pixels,width,height);
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

// Fold each of the three crowns away from the trunk so the boughs
// overlap in depth. Clip the empty upper corners out of the triangles.
// One instance and 24 triangles replace three 7-sided cones (42 faces).
function spruce(){
  const positions=[],uv=[],colors=[],indices=[];
  for(let crown=0;crown<3;crown++){
    const angle=crown*PI/3,dx=cos(angle),dz=sin(angle);
    for(let j=0;j<3;j++){
      const t=j*.5,span=[.5,.48,.18][j];
      for(let k=-1;k<=1;k++){
        const u=span*k,bend=abs(u)*.27*(crown===1?-1:1);
        const i=positions.length/3;
        positions.push(dx*u-dz*bend,t,dz*u+dx*bend);
        uv.push((crown+.5+u*.98)/3,t);
        const value=(.34+.89*t)*(k?.99:.72);
        colors.push(value*.91,value,value*1.08);
        if(j&&k!==-1)indices.push(i-4,i-3,i,i-4,i,i-1);
      }
    }
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  return mesh;
}

// A few warm points of scale among the ice. Keep the tower lamps and
// windows emissive in rain, with all solid shapes batched by headland.
function outposts(scene,route,shore,wet){
  const rng=random(1294);
  const box=new T.BoxGeometry(),trunk=new T.CylinderGeometry(1,1,1,10);
  const roof=new T.ConeGeometry(1,1,7),beacon=new T.CylinderGeometry(.71,1,1,12);
  const fir=spruce(),needles=new T.MeshBasicMaterial({
    map:spruceAtlas(),alphaTest:.31,side:T.DoubleSide,vertexColors:true
  });
  const iron=0x243147,snow=0xe2f0f3,red=0xcd321c,dark=0x173441;
  const material=new T.MeshLambertMaterial({flatShading:true}),lamp=new T.MeshBasicMaterial();
  const transform=new T.Object3D(),groups=new Map();
  function piece(shape,x,y,z,w,h,d,tint,light=false,slope=0,yaw=0){
    transform.position.set(x,y,z);
    transform.scale.set(w,h,d);
    transform.rotation.set(0,yaw,slope,'YXZ');
    transform.updateMatrix();
    const key=[shape.id,light,z< -480].join('/');
    if(!groups.has(key))groups.set(key,{shape,light,parts:[]});
    const color=new T.Color(tint).multiplyScalar(light?(wet?4.8:1.75):1);
    groups.get(key).parts.push([transform.matrix.clone(),color]);
  }
  function hut(x,z){
    const y=shore(x,z),h=3+rng()*1.8;
    const tint=[0xaf3022,0xd84420,0xf59b29,0x186d81][floor(rng()*4)];
    piece(box,x,y-.5,z,7.2,3,11.34,iron);
    piece(box,x,y+h*.5,z,7,h,11,tint);
    for(const side of [-1,1]){
      for(let j=0;j<3;j++){
        const w=z-3.5+3.5*j;
        piece(box,x+side*3.5,y+h-.95,w,.14,1.42,1.44,snow);
        piece(box,x+side*3.57,y+h-.95,w,.08,1.13,1.21,0xffbd6e,true);
        piece(box,x+side*3.64,y+h-.95,w,.06,1.29,.061,dark);
      }
      piece(box,x+side*1.87,y+h+1,z,4.49,.38,11.9,iron,false,-side*.51);
      piece(box,x+side*1.87,y+h+1.24,z,4.49,.27,11.9,snow,false,-side*.51);
      piece(box,x,y+h+.62,z+side*5.52,4.38,1.23,.13,tint);
      piece(box,x,y+h+1.46,z+side*5.52,2.6,.65,.13,tint);
      piece(box,x,y+1.22,z+side*5.55,1.9,2.9,.13,iron);
      piece(box,x,y+1.96,z+side*5.62,1.64,.54,.08,0xffb86b,true);
    }
    piece(box,x+2,y+h+1.94,z-2,1.17,2.76,1.17,iron);
  }
  function tower(x,z){
    const y=shore(x,z);
    piece(trunk,x,y-2,z,5.3,8,5.3,iron);
    piece(beacon,x,y+11,z,4,22,4,snow);
    for(const [h,r] of [[6,3.8],[14,3.29]])piece(beacon,x,y+h,z,r,3.6,r,red);
    piece(trunk,x,y+22,z,4.57,.7,4.57,iron);
    piece(trunk,x,y+23.78,z,2.56,2.9,2.56,0xffcc72,true);
    piece(trunk,x,y+25.37,z,3.56,.39,3.56,iron);
    piece(roof,x,y+26.65,z,3.63,2.59,3.63,red);
    piece(trunk,x,y+29,z,.09,6,.09,iron);
    piece(trunk,x,y+32.23,z,.25,.47,.25,0xff3818,true);
    for(let i=0;i<12;i++){
      const a=2*PI*i/12;
      piece(trunk,x+2.58*cos(a),y+23.78,z+2.58*sin(a),.13,3.24,.13,iron);
      piece(trunk,x+4.37*cos(a),y+23,z+4.37*sin(a),.079,1.7,.079,iron);
      piece(box,x+4.22*cos(a),y+23.85,z+4.22*sin(a),.13,.12,2.37,iron,false,0,-a);
    }
  }
  const edge=route.launch-route.landing;
  tower(32,33);
  tower(-32,edge-42);
  for(const [x,z] of [[-25,293],[22,168],[-157,422],[-213,237],[26,edge-91],[-28,edge-348],
    [-251,edge-319],[-304,edge-97],[-91,589],[-141,-1494]]){
    for(let i=0;i<5;i++)hut(x+(rng()-.5)*4,z+(i-2)*17);
  }
  // Preserve stand locations. Use independent rolls for lean and hue
  // so changing the bough artwork never shifts the next stand.
  const variation=random(1211);
  for(let i=0;i<2700;i++){
    const s=route.landing+70+(route.length+route.launch-route.landing-127)*rng();
    const p=route.sample(s);
    if(p.z<0&&p.z>edge)continue;
    const lane=(rng()<.5?-1:1)*(38+148*rng()**2);
    const x=p.x+lane*cos(p.yaw),z=p.z-lane*sin(p.yaw);
    const y=shore(x,z);
    if(y<.15||y>113||noise(x*.023,z*.017)<.06)continue;
    const h=4+rng()*10.5;
    const cool=rng()<.53;
    const col=wet?(cool?0x7aabde:0x628cc4):(cool?0xf2ffff:0xc6e1ed);
    const w=h*(.49+.19*variation());
    piece(fir,x,y-.23*h,z,w,h*1.27,w,col,false,(variation()-.5)*.094,variation()*PI);
  }
  for(const {shape,light,parts} of groups.values()){
    const mesh=new T.InstancedMesh(shape,shape===fir?needles:light?lamp:material,parts.length);
    parts.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)});
    mesh.name=shape===fir?'Frostfjord spruce':'Polar station';
    scene.add(mesh);
  }
}

// A camera-relative periodic cell. World anchoring permits realistic
// parallax under braking, banking and crosswind without particle history.
export function spindrift(scene,{quality=2,wet,preset}){
  const clock={value:0},driftX={value:0};
  const rng=random(14273),count=preset===8?7200:[840,1800,3200,5200][quality];
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:count*3},rng),3));
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock,driftX,night:{value:wet}},
    vertexShader:`
      uniform float clock,driftX;
      varying float opacity;
      void main(){
        vec3 size=vec3(74.,26.,74.);
        vec3 drift=vec3(driftX,(-1.6-position.z)*clock,.77*clock);
        drift.y+=2.1*sin(7.*position.x+.57*clock);
        vec3 p=mod(position*size+drift-cameraPosition+.5*size,size)-.5*size;
        vec4 eye=viewMatrix*vec4(p+cameraPosition,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((29.+32.*position.y)/max(1.,-eye.z),1.,6.);
        vec3 edge=2.*abs(p/size);
        opacity=.68*(1.-smoothstep(.71,1.,max(edge.x,max(edge.y,edge.z))))*smoothstep(1.,6.,-eye.z);
      }`,
    fragmentShader:`
      uniform bool night;
      varying float opacity;
      void main(){
        float a=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(night?vec3(.31,.59,.93):vec3(1.43,1.57,1.68),a*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const snow=new T.Points(g,m);
  snow.frustumCulled=false;
  snow.name='Spindrift';
  snow.renderOrder=10;
  scene.add(snow);
  // Move the snow with the sampled crosswind, including in slow motion.
  // Multiplying the current wind by absolute time would fling the field
  // sideways on every reversal. Restart the cell on a seek or race reset.
  return race=>{
    const t=race.time-(race.countdown||0),wind=race.cars[0].wind||0;
    const dt=t-clock.value;
    driftX.value=dt<0||dt>.5?0:(driftX.value+wind*dt)%74;
    clock.value=t;
  };
}

export function createFjord(scene,route,{wet,quality=2}){
  const map=noiseTexture(),span=route.landing-route.launch,clock={value:0};
  ridgeMist(scene,map,clock,wet,true);
  const shore=topography(route);
  coast(scene,shore,span,map,clock);
  const sources=[];
  const atlas=stacks(scene,map,span,shore,clock,quality,sources);
  const fall=calving(scene,sources,clock,quality,wet);
  sound(scene,span,map,clock,wet,atlas,quality);
  if(wet)aurora(scene,map,clock);
  outposts(scene,route,shore,wet);
  const update=t=>{clock.value=t;fall?.(t)};
  update.shade=(x,y,z)=>wet?1:.97-.32*smooth(shore(x+82,z-101),38,63);
  return update;
}
