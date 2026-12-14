// Frostfjord. Two basalt headlands, a deep-water sound and a calving glacier.
// Shore coordinates are measured from the two runway thresholds, in metres.
import * as T from 'three';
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
    const profile=(.12+.86*ridge*ridge+.57*fold)*min(550,distance*.65);
    const y=profile*(.83+.28*noise(x/227,z/320))+grain;
    const slope=max(0,y)*smooth(distance,24,128);
    const bed=lerp(-.66,slope,smooth(distance,13,19));
    return lerp(sea-19,bed,smooth(edge,-11,4));
  }
  return shore;
}

function coast(scene,shore,span,noiseMap){
  const material=new T.MeshLambertMaterial();
  // Sample the high face and shelf independently to avoid vertical smears.
  // The snow line climbs steep faces more slowly than windward terraces.
  material.onBeforeCompile=shader=>{
    shader.uniforms.geology={value:noiseMap};
    shader.vertexShader='varying vec3 shelf;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n shelf=position;');
    shader.fragmentShader='varying vec3 shelf;uniform sampler2D geology;\n'+shader.fragmentShader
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
        float crest=smoothstep(60.,410.,p.y);
        float cold=smoothstep(.71,.82,n.y+dust+crest*.55);
        cold*=smoothstep(-29.,-3.,p.y+stone.g*12.);
        vec3 rock=mix(vec3(.034,.055,.084),vec3(.216,.218,.242),seams.g*seams.g);
        vec3 snow=mix(vec3(.42,.63,.78),vec3(.92,.972,1.),smoothstep(.34,.84,crust.r+stone.b*.28));
        vec3 tint=mix(rock,snow,cold)*textureGain;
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
function stacks(scene,map,span){
  const points=[],colors=[],indices=[],rng=random(5929);
  const size=768,foam=new Uint8Array(size*size);
  function rock(x,z,rx,rz,top,ice=false){
    const segments=ice?(rx<30?9:13):23;
    const shift=rng()*.78;
    // A planar atlas stores breaker intensity around all the obstacles
    // without a transparent polygon per floe or a per-frame depth copy.
    const u=(x+600)*.5,v=(z+1240)*.5;
    for(let j=max(0,floor(v-rz));j<min(size,v+rz);j++)
      for(let i=max(0,floor(u-rx));i<min(size,u+rx);i++){
        const r=hypot((i-u)/(.58*rx),(j-v)/(.58*rz));
        const q=1-smooth(r,.6,1.58);
        foam[i+j*size]=max(foam[i+j*size],255*q);
      }
    const base=points.length/3;
    const tilt=.68*rng()-.34;
    const scale=Array.from({length:segments},()=>.66+rng()*.59);
    const layers=ice?[-.17,.14,.67,.95,1]:[-.08,.04,.14,.24,.36,.47,.52,.64,.71,.77,.82,.85,.87,.95,1];
    const bowl=ice?[1.15,1,.91,.68,.04]:[1.38,1.12,1.05,1.08,1,.91,.97,.94,.81,.79,.88,.83,.78,.64,.06];
    for(let j=0;j<layers.length;j++){
      const h=layers[j], blend=ice?h:j>=layers.length-2?1:0;
      for(let i=0;i<segments;i++){
        const a=2*PI*i/segments,d=scale[i]*(.92+rng()*.17)*bowl[j];
        const k=base+i+j*segments,p=k+1-(i===segments-1?segments:0);
        points.push(x+rx*(d*cos(a)+tilt*h),sea+(top-sea)*(h+.042*rng()+.12*d*sin(a+shift)),z+rz*d*sin(a));
        const cold=new T.Color(ice?0x2398be:0x334554);
        cold.lerp(new T.Color(0xdcf5ff),blend).multiplyScalar(.65+.59*rng()).toArray(colors,k*3);
        if(j)indices.push(k-segments,k,p,p,p-segments,k-segments);
      }
    }
    const cap=base+(layers.length-1)*segments;
    for(let i=2;i<segments;i++)indices.push(cap,cap+i,cap+i-1);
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
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.ice={value:map};
    shader.vertexShader='varying vec3 cliff;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncliff=position;');
    shader.fragmentShader='varying vec3 cliff;uniform sampler2D ice;\n'+shader.fragmentShader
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
      `);
  };
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Calving shelf';
  scene.add(mesh);
  const atlas=new T.DataTexture(foam,size,size,T.RedFormat);
  atlas.minFilter=atlas.magFilter=T.LinearFilter;
  atlas.needsUpdate=true;
  return atlas;
}

function sound(scene,span,map,clock,wet,atlas){
  const material=new T.MeshBasicMaterial({color:0xffffff});
  material.onBeforeCompile=shader=>{
    shader.uniforms.foam={value:atlas};shader.uniforms.water={value:map};shader.uniforms.t=clock;shader.uniforms.night={value:wet};
    shader.vertexShader='varying vec3 wave;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwave=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 wave;uniform sampler2D water;uniform sampler2D foam;uniform float t;uniform bool night;\n'+shader.fragmentShader
    .replace('#include <color_fragment>',`
      vec2 uv=wave.xz*vec2(.005,.011);
      vec4 longWave=texture2D(water,uv+vec2(-.006,.002)*t);
      vec4 shortWave=texture2D(water,uv.yx*1.69+vec2(.007,-.002)*t);
      vec3 eye=normalize(cameraPosition-wave);
      vec2 r=longWave.gr*.21+shortWave.bg*.27+longWave.ba*.2-.34;
      vec3 n=normalize(vec3(r.x,1.,r.y));
      vec3 ray=reflect(-eye,n);
      float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
      float shoal=texture2D(foam,(wave.xz+vec2(600.,1240.)+r*6.)/1536.).r;
      float foamBand=smoothstep(.19,.83,shoal+.39*(longWave.a-.5));
      float ripple=sin(29.*shoal+t*2.9+longWave.b*2.);
      float breaker=foamBand*smoothstep(.04,.43,shortWave.a-.25+.15*ripple);
      float spec=pow(max(0.,dot(ray,normalize(vec3(.58,.39,-.73)))),170.);
      vec3 base=mix(vec3(.004,.045,.094),vec3(.008,.256,.323),.17+.6*longWave.r*shortWave.r);
      vec3 sky=mix(vec3(.021,.084,.16),vec3(.47,.79,1.),smoothstep(-.22,.99,ray.y));
      diffuseColor.rgb=night?base*.31+vec3(.02,.16,.18)*fresnel:mix(base,sky,fresnel)+vec3(6.,5.,3.)*spec;
      vec3 whitecap=vec3(.61,.91,.99)*breaker+vec3(.015,.142,.144)*foamBand;
      diffuseColor.rgb+=night?.18*whitecap:whitecap;
    `);
  };
  const water=new T.Mesh(new T.PlaneGeometry(6000,span+630),material);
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
        float floorHeight=.14+.21*phase.r+.06*phase.g;
        float h=d.y-floorHeight;
        float k=smoothstep(-.04,.047,h)*(1.-smoothstep(.02,.31,h));
        vec3 color=mix(vec3(.023,.88,.56),vec3(.41,.13,.69),smoothstep(.04,.25,h));
        gl_FragColor=vec4(color,k*(.17+.26*phase.b+.24*phase.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false;sky.renderOrder=901;
  scene.add(sky);
}

// A few warm points of scale among the ice. Keep the tower lamps and
// windows emissive in rain, with all solid shapes batched by headland.
function outposts(scene,route,shore,wet){
  const rng=random(1294);
  const box=new T.BoxGeometry(),trunk=new T.CylinderGeometry(1,1,1,10);
  const pine=new T.ConeGeometry(1,1,7),beacon=new T.CylinderGeometry(.71,1,1,12);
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
    piece(pine,x,y+26.65,z,3.63,2.59,3.63,red);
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
  // Select scattered groves along the far side of the cut. Vary branch
  // hue and let the upper boughs carry a dusting of frost.
  for(let i=0;i<2700;i++){
    const s=route.landing+70+(route.length+route.launch-route.landing-127)*rng();
    const p=route.sample(s);
    if(p.z<0&&p.z>edge)continue;
    const lane=(rng()<.5?-1:1)*(38+148*rng()**2);
    const x=p.x+lane*cos(p.yaw),z=p.z-lane*sin(p.yaw);
    const y=shore(x,z);
    if(y<.15||y>113||noise(x*.023,z*.017)<.06)continue;
    const h=4+rng()*10.5;
    const col=rng()<.53?0x245257:0x153e48;
    piece(pine,x,y+.22*h,z,.21*h,h,.21*h,col);
    piece(pine,x,y+.61*h,z,.155*h,.73*h,.155*h,col);
    piece(pine,x,y+.78*h,z,.116*h,.48*h,.116*h,0xa2c3cd);
  }
  for(const {shape,light,parts} of groups.values()){
    const mesh=new T.InstancedMesh(shape,light?lamp:material,parts.length);
    parts.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)});
    mesh.name='Polar station';
    scene.add(mesh);
  }
}

export function createFjord(scene,route,{wet}){
  const map=noiseTexture(),span=route.landing-route.launch,clock={value:0};
  const shore=topography(route);
  coast(scene,shore,span,map);
  const atlas=stacks(scene,map,span);
  sound(scene,span,map,clock,wet,atlas);
  if(wet)aurora(scene,map,clock);
  outposts(scene,route,shore,wet);
  const update=t=>{clock.value=t};
  update.shade=(x,y,z)=>wet?1:.97-.32*smooth(shore(x+82,z-101),38,63);
  return update;
}
