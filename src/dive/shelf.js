import * as T from 'three';
import {V,random} from './base.js';

const {sin,cos,PI,min,max}=Math;
const {smoothstep}=T.MathUtils;

// Ice can carry sunlight many metres below the surface. Thin edges stay
// turquoise, fractured faces scatter white, thick keels shade to cobalt.
// Two moving fields project crossing bands of wave caustics over the faces.
function iceMaterial(grain,clock,night){
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{grain:{value:grain},clock,night:{value:night}});
    shader.vertexShader='varying vec3 point;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n point=position;');
    shader.fragmentShader='varying vec3 point;uniform float clock;uniform bool night;uniform sampler2D grain;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec3 n=normalize(cross(dFdx(point),dFdy(point)));
        vec3 ray=normalize(cameraPosition-point);
        vec2 face=vec2(point.x+point.z,point.y-.12*point.x);
        vec2 p=mix(face,point.xz,step(.71,abs(n.y)));
        vec4 v=texture2D(grain,p*vec2(.0021,.006));
        vec4 k=texture2D(grain,p*.021);
        vec4 fine=texture2D(grain,p*.078);
        float cut=abs(v.r-.37+.16*k.r+.012*fine.b-.064*v.g);
        float seam=(1.-smoothstep(.002,.019,cut))*(.5+.37*k.g)+.08*k.b;
        float lamina=sin(point.y*5.3+point.z*.21+v.g*3.+k.r*1.3);
        float depth=clamp(-point.y*.019,0.,1.);
        float light=clamp(.29+.71*dot(n,normalize(vec3(-.39,.62,.69)))+.41*v.r+.17*k.g,0.,1.);
        float edge=pow(1.-clamp(dot(ray,n),0.,1.),3.);
        float scattering=seam+.16*edge+.098*lamina*lamina;
        vec2 sun=point.xz+point.y*vec2(.51,-.29);
        vec4 surf=texture2D(grain,sun*.008+clock*vec2(.001,.003));
        vec4 lens=texture2D(grain,sun.yx*.013-clock*vec2(.002,.004));
        float line=abs(lens.r+surf.g*.24-.6);
        float dapple=(1.-smoothstep(.0,.099,line))*(1.-.89*depth);
        float band=smoothstep(.054,.74,surf.r+lens.g*.41);
        vec3 under=mix(vec3(.002,.024,.089),vec3(.047,.46,.64),light*light);
        under+=vec3(.07,.25,.31)*scattering+vec3(.089,.24,.27)*dapple;
        under*=mix(vec3(1.),vec3(.24,.36,.79),depth)*(.42+.62*band);
        under+=vec3(.054,.263,.383)*pow(max(0.,-n.y),2.)*(.21+v.r)*band*(1.-depth);
        vec3 land=mix(vec3(.058,.43,.65),vec3(.83,.96,1.),smoothstep(.09,.94,n.y+seam*.6+.03*point.y));
        land*=.65+.52*light+.22*scattering;
        vec3 color=mix(under*(night?.51:1.),land*(night?.089:1.),smoothstep(-.96,1.12,point.y));
        diffuseColor.rgb=color*(.59+.38*v.b+.24*fine.g+.16*fine.a);
      `);
  };
  return mat;
}

export function shelf(scene,grain,clock,night){
  const rand=random(310822);
  const mat=iceMaterial(grain,clock,night);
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
  scene.add(new T.Mesh(bed,mat));
}

// Individual light shafts are modelled as flared volumes with analytic
// edge falloff. They face along the glacier, taper towards the warm source
// and break apart into streaks moving with the ripples on the surface.
export function shafts(scene,grain,clock,quality,night){
  const rng=random(11451),p=[],tex=[],indices=[];
  for(let i=0;i<34;i++){
    const z=-447-i*31+9*rng();
    const sign=i%3===0?1:-1;
    const x=sign*(7+22*rng());
    const w=3+9*rng();
    for(const j of [0,1])for(const side of [-1,1]){
      p.push(x+w*(1+j*.57)*side+32*j,-.12-80*j,z+j*21+side*w*.23);
      tex.push((1+side)*.5,j);
    }
    const n=i*4;
    indices.push(n,n+1,n+2,n+1,n+3,n+2);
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
        float stripes=rich?ray.g*ray.g+ray.b*.29:.39;
        float edge=smoothstep(0.,.18,v.x)*(1.-smoothstep(.82,1.,v.x));
        float amt=edge*(.16+f*stripes)*(1.-v.y)*smoothstep(0.,.043,v.y);
        amt*=smoothstep(1.,29.,dist)*(1.-smoothstep(49.,155.,dist));
        gl_FragColor=vec4(vec3(.25,.86,1.),amt*(night?.24:.49));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  scene.add(new T.Mesh(geometry,mat));
}
