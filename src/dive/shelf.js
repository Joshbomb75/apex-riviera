import {waterline} from './waterline.js';
import * as T from 'three';
import {V,random} from './base.js';

const {sin,cos,PI,min,max}=Math;
const {smoothstep}=T.MathUtils;

// Approximate transmission through porous ice with short and long path
// colours. Frost, lensing, inclusions and the sun-facing edge have separate
// frequencies. Absolute position keeps veins continuous across tile seams.
function iceMaterial(grain,clock,night,focus,stone=false){
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide})
  mat.customProgramCacheKey=()=>stone?'submarine basalt':'blue ice'
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{grain:{value:grain},focus:{value:focus},clock,night:{value:night}})
    shader.vertexShader='varying vec3 point;uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      #ifdef USE_INSTANCING
        point=(instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        point=position;
      #endif
    `)
    shader.fragmentShader='varying vec3 point;uniform float clock;uniform bool night;uniform sampler2D grain,focus;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec3 n=normalize(cross(dFdx(point),dFdy(point)));
        vec3 ray=normalize(cameraPosition-point);
        vec2 face=vec2(point.x+point.z,point.y-.12*point.x);
        vec2 p=mix(face,point.xz,step(.71,abs(n.y)));
        vec4 v=texture2D(grain,p*vec2(.0031,.008));
        vec4 k=texture2D(grain,p*vec2(.019,.04));
        vec4 fine=texture2D(grain,p*.081);
        float depth=max(-point.y,0.);
        float light=clamp(.36+.53*dot(n,normalize(vec3(-.47,.69,-.54)))+.32*v.r+.12*k.g,0.,1.);
        float edge=pow(1.-clamp(dot(ray,n),0.,1.),3.);
        vec2 sun=point.xz+point.y*vec2(.51,-.29);
        vec4 surf=texture2D(grain,sun*.008+clock*vec2(.001,.003));
        vec4 lens=texture2D(grain,sun.yx*.013-clock*vec2(.003,.006));
        vec2 lensA=sun*.038+.053*surf.rg+.028*lens.gr;
        vec2 lensB=sun.yx*.047+.063*lens.rg+.018*surf.gr;
        vec3 caustic=texture2D(focus,lensA+clock*vec2(.002,.006)).rgb;
        caustic+=texture2D(focus,lensB-clock*vec2(.004,.002)).rgb*.68;
        float band=smoothstep(.23,.81,surf.r+lens.g*.41);
        // Red falls away rapidly. Blue survives the extra path below
        // the septum, green is carried by the shallower channel.
        vec3 transmittance=exp(-depth*vec3(.089,.054,.028));
        vec3 sunbeam=(.32+.68*band)*transmittance;
        vec3 dapple=caustic*sunbeam*(.18+.82*light)*vec3(.92,1.31,1.42);
        float stria=point.y*3.2+point.z*.19+v.r*8.+k.g*1.6;
        float lamina=sin(stria)*.5+.5;
        ${stone?`
          // Fractured basalt, dusted with pale silt on upward faces.
          vec3 rock=mix(vec3(.012,.028,.091),vec3(.065,.16,.24),light);
          rock*=.28+.57*k.b+.38*lamina+.34*fine.a;
          rock=mix(rock,vec3(.19,.31,.44),smoothstep(.64,1.22,n.y+.41*k.g)*.54);
          float ore=smoothstep(.82,.96,k.b)*smoothstep(.55,.94,v.r);
          diffuseColor.rgb=rock*(.13+.88*sunbeam)+dapple*.81;
          diffuseColor.rgb+=vec3(.014,.24,.41)*ore*(.58+.42*sin(clock+point.z*.6));
        `:`
          vec3 fractures=texture2D(focus,p*vec2(.007,.004)+v.rg*.028+k.gr*.006).rgb;
          float rim=fractures.r*(.37+.49*k.g);
          float vein=fractures.b*(.62+.39*fine.b);
          float scattering=.43*rim+.19*edge+.079*lamina+.18*vein;
          float thin=light*.48+v.r*.31+v.g*.17+.24*scattering;
          vec3 under=mix(vec3(.005,.039,.104),vec3(.13,.72,.84),thin*thin);
          under+=vec3(.27,.81,.87)*scattering+vec3(.18,.47,.61)*max(0.,-n.y)*band;
          under*=vec3(.076,.137,.29)+sunbeam;
          under+=dapple;
          vec3 core=mix(vec3(.008,.167,.34),vec3(.19,.74,.84),thin);
          float base=smoothstep(.18,.91,.38*light+n.y+.016*point.y+.17*v.g);
          vec3 land=mix(core,vec3(.91,.97,1.)*(.55+.63*light),base);
          land+=vec3(.46,.79,.87)*scattering+vec3(.2,.44,.49)*edge;
          vec3 color=mix(under*(night?.54:1.),land*(night?.11:1.),smoothstep(-.89,.56,point.y));
          diffuseColor.rgb=color*(.52+.39*v.b+.23*fine.g+.18*fine.a+.12*k.g);
        `}
      `)
  }
  return mat
}

// Dense fractured pinnacles frame the current channel. Keep their innermost
// facets beyond the 16 m lateral limit. Narrow keel teeth hanging over the
// two lanes stop short of the actual collision planes at -11 and -36 m.
function ravine(scene,grain,clock,night,focus,detail){
  const rng=random(495919),rock=iceMaterial(grain,clock,night,focus,true)
  const shape=new T.DodecahedronGeometry(1,1)
  const pos=shape.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const r=.93+.07*sin(12*x+6*y)*sin(11*z+4*y)
    pos.setXYZ(i,x*r,y*r,z*r)
  }
  const tr=new T.Object3D()
  for(let k=0;k<7;k++){
    const n=[23,39,58,77,105][detail],stones=new T.InstancedMesh(shape,rock,n)
    for(let i=0;i<n;i++){
      const w=2+7*rng(),h=5+rng()**2*23
      const side=i%2?1:-1
      tr.position.set(side*(w+23+rng()*19),-68+rng()*14,-404-170*k-170*rng())
      tr.rotation.set(.16*(rng()-.5),rng()*2*PI,.22*side*rng())
      tr.scale.set(w,h,w*.91)
      tr.updateMatrix()
      stones.setMatrixAt(i,tr.matrix)
    }
    stones.name='Basalt pinnacles'
    scene.add(stones)
  }
  return rock
}
export function shelf(scene,grain,clock,night,focus,detail){
  const rand=random(310822);
  const mat=iceMaterial(grain,clock,night,focus);
  const basalt=ravine(scene,grain,clock,night,focus,detail);
  const points=[],tiles=new Map();
  function block(x,z,w,h,high,low,drift=0){
    // Separate index buffers allow the front and mirror cameras to skip
    // whole 170 m sections while sharing one set of world positions.
    const tile=Math.floor(z/170);
    if(!tiles.has(tile))tiles.set(tile,[]);
    const indices=tiles.get(tile);
    const start=points.length/3;
    const n=w>15?13:8;
    const phase=rand();
    const bulge=Array.from({length:n},()=>.73+.23*rand());
    const lean=rand()*.18-.09;
    for(let k=0;k<6;k++){
      const rel=[0,.096,.39,.73,.965,1][k];
      const width=[.36,.75,.94,1,.86,.52][k];
      for(let i=0;i<n;i++){
        const u=(i+.22*rand())*PI*2/n+phase;
        const d=width*bulge[i]+rand()*.03;
        const y=low+(high-low)*(k===0?.041*rand():k===5?.987+.013*rand():rel+.063*(rand()-.5));
        points.push(x+w*d*sin(u)+drift*(1-rel),y,z+h*(d*cos(u)+lean*rel));
        const a=start+k*n+i,b=start+k*n+(i+1)%n;
        if(k)indices.push(a,b,a-n,a-n,b,b-n);
      }
    }
    for(let i=1;i<n-1;i++)for(const k of [0,5*n])indices.push(start+k,start+k+i,start+k+i+1);
  }
  for(let side of [-1,1])for(let i=0;i<58;i++){
    const s=388+i*20+rand()*12,major=.24+.77*rand();
    const bay=side<0?s>496&&s<620:s>1056&&s<1192;
    const w=15+30*rand(),margin=25+7*sin(s*.021)+18*rand()+(bay?28:0);
    const y=major*(17+32*rand());
    block(side*(max(21,margin)+w),-s,w,14+26*rand(),y,-18-44*rand(),side*6*rand());
  }
  for(let i=0;i<180;i++){
    const s=337+rand()*1256,w=1+rand()**4*9;
    const x=(rand()<.5?1:-1)*(w+22+68*rand());
    block(x,-s,w,w*(.66+.69*rand()),w*.6,-w*1.38);
  }
  // Crevasses above the shallower fork. Leave the two gates free, and
  // never lower a keel into the physics model's navigable envelope.
  for(let s=694;s<1246;s+=21){
    const low=-3.45-4.39*smoothstep(min(s-717,1223-s),60,125);
    for(const d of [-1,1]){
      block(d*(8+18*rand()),-s,17+17*rand(),13+15*rand(),2+8*rand(),low+1.92*rand());
    }
  }
  // The horizontal septum is continuous. Both ends coincide with the
  // solid collision volume, with a battered crust over a dense blue core.
  for(const d of [-1,1]){
    for(let s=882;s<1069;s+=16)block(12*d,-s,24,Math.min(26,1085-s),-26.14,-33.95);
  }
  for(const side of [-1,1]){
    for(let i=0;i<42+detail*16;i++){
      const s=786+380*rand(),w=1+rand()*4
      const center=side*(10+w+rand()*12)
      block(center,-s,w,1.5+rand()*6,-1,-7-rand()*3.2,side*rand()*1.1);
      if(s>861&&s<1079)block(center,-s,w,2+rand()*6,-29,-33-rand()*2.4,side*rand());
    }
    // Fine wind-carved top edges beyond the slipways.
    for(let i=0;i<70+detail*15;i++){
      const s=389+(i%2?0:976)+rand()*210;
      const w=1+4*rand(),h=rand()*9;
      block(side*(22+w+rand()*10),-s,w,w*1.7,1+h,-5-h,side*rand()*4);
    }
  }
  const positions=new T.Float32BufferAttribute(points,3);
  const point=V();
  for(const indices of tiles.values()){
    const g=new T.BufferGeometry(),bounds=new T.Box3();
    for(const k of indices)bounds.expandByPoint(point.fromArray(points,3*k));
    g.setAttribute('position',positions);g.setIndex(indices);
    g.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    const ice=new T.Mesh(g,mat);
    ice.name='Borealis calving shelf';
    scene.add(ice);
  }

  const rock=new T.BoxGeometry(52,5,230).translate(0,-30,-970);
  scene.add(new T.Mesh(rock,mat));
  // A shallower, stony sea bed rises outside the competition lane.
  const bed=new T.PlaneGeometry(340,1450,49,254);
  bed.rotateX(-PI*.5).translate(0,-82,-970);
  const p=bed.attributes.position;
  for(let j=0;j<p.count;j++){
    const x=p.getX(j),z=p.getZ(j);
    const slope=12*smoothstep(Math.abs(x),21,46);
    p.setXYZ(j,x+2*rand(),-82+3*sin(x*.21+z*.041)+8*rand()+slope,z+2*rand());
  }
  bed.computeVertexNormals();
  scene.add(new T.Mesh(bed,basalt));
  return waterline(points,tiles);
}

// Individual light shafts are modelled as flared volumes with analytic
// edge falloff. They face along the glacier, taper towards the warm source
// and break apart into streaks moving with the ripples on the surface.
export function shafts(scene,grain,clock,quality,night){
  const rng=random(11451),p=[],tex=[],indices=[];
  const n=31+quality*5;
  for(let i=0;i<n;i++){
    const z=-447-i*1040/n+9*rng();
    const sign=i%3===0?1:-1;
    const x=sign*(7+22*rng());
    const w=3+9*rng();
    for(const j of [0,1])for(const side of [-1,1]){
      p.push(x+w*(1+j*.57)*side+32*j,-.12-80*j,z+j*21+side*w*.23);
      tex.push((1+side)*.5,j);
    }
    const j=i*4;
    indices.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  geometry.setIndex(indices);
  const mat=new T.ShaderMaterial({
    uniforms:{grain:{value:grain},clock,night:{value:night},rich:{value:quality>1}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 v; varying float dist;varying float offset;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        v=uv;offset=(position.z-uv.y*21.)*.003;
        dist=-eye.z;gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`uniform sampler2D grain;uniform float clock;uniform bool night,rich;
      varying vec2 v;varying float dist,offset;
      void main(){
        float f=sin(3.141593*v.x);
        vec4 ray=texture2D(grain,vec2(v.x*.32+offset+.006*clock,offset+.002*clock));
        float slit=texture2D(grain,vec2(v.x*.79-offset-.005*clock,offset+.003*clock)).g;
        float stripes=rich?.19*ray.g+.91*ray.g*ray.g+.39*ray.b*slit:.53*ray.g+.23*ray.b;
        float edge=smoothstep(0.,.18,v.x)*(1.-smoothstep(.82,1.,v.x));
        float amt=edge*(.04+f*stripes)*(1.-v.y)*smoothstep(0.,.043,v.y);
        amt*=.68+.32*smoothstep(.17,.89,slit);
        amt*=smoothstep(1.,29.,dist)*(1.-smoothstep(49.,155.,dist));
        vec3 beam=mix(vec3(.65,1.2,1.),vec3(.13,.43,1.),smoothstep(0.,.79,v.y));
        gl_FragColor=vec4(beam,amt*(night?.37:.66));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  scene.add(new T.Mesh(geometry,mat));
}
