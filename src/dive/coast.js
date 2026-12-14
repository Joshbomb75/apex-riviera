import * as T from 'three';
import {V,random} from './base.js';

const {abs,cos,sin,PI,min,max,floor}=Math;
const {lerp,smoothstep:smooth}=T.MathUtils;
function landscape(scene,grain,quality){
  const rng=random(12260);
  const field=Float32Array.from({length:256*256},()=>rng()*2-1);
  function noise(x,z){
    const u=floor(x),v=floor(z),i=u&255,k=u+1&255,j=(v&255)<<8,l=(v+1&255)<<8;
    const a=smooth(x-u,0,1),b=smooth(z-v,0,1);
    return lerp(lerp(field[i+j],field[k+j],a),lerp(field[i+l],field[k+l],a),b);
  }
  function topo(x,z){
    const d=max(-x-96,x-532,-z-1890,z-326);
    const ridge=(1-abs(noise(x/412,z/513)))**2+noise(x*.009,z*.008)*.32;
    const wall=smooth(d+40*noise(x*.004,z*.011),0,530);
    const slope=max(0,d)*.071+wall*(112+189*ridge);
    const shore=min(-z-304,z+1630,120-x+noise(x*.025,z*.022)*6);
    if(shore>100)return -95;
    const cap=7.9+.61*noise(x*.071,z*.063)+.32*noise(x*.17,z*.18);
    const rock=43*noise((x+z*.23)*.0069,z*.008)+21*noise(x*.018,z*.021)+10*noise(x*.042,z*.061)+4*noise(x*.112,z*.096);
    return lerp(cap+slope+wall*rock,-95,smooth(shore,0,93));
  }
  const x=[],z=[];
  function knots(k,offset){for(let a=0;a<k.length-2;a+=2)for(let v=k[a];v<k[a+2];v+=k[a+1])offset.push(v)}
  // The runway plateau is almost flat. Save fine tessellation for the
  // cliff silhouettes and tighten the spacing at both shorelines.
  const spacing=quality===0?18:quality===1?13:9;
  const mountain=quality===0?24:quality===1?16:12;
  knots([-2300,42,-740,mountain,-280,spacing,720,mountain,1140,42,2800],x);
  knots([-4040,49,-2500,mountain,-2060,spacing,-1660,7,-1530,spacing,-425,7,-280,spacing,532,mountain,1270,49,2760],z);
  const p=[],indices=[],w=x.length;
  const tiles=new Map();
  for(const [j,b] of z.entries())for(const [i,a] of x.entries()){
    const u=a+2.3*rng(),v=b+2.3*rng();
    p.push(u,topo(u,v),v);
    if(!i||!j)continue;
    const k=j*w+i;
    const faces=[k-w-1,k-1,k,k,k-w,k-w-1];
    const key=floor(a/725)+floor(b/724)*40;
    if(!tiles.has(key))tiles.set(key,[]);
    tiles.get(key).push(...faces);indices.push(...faces);
  }
  const source=new T.BufferGeometry();
  source.setAttribute('position',new T.Float32BufferAttribute(p,3));
  source.setIndex(indices);source.computeVertexNormals();
  const mat=new T.MeshLambertMaterial();
  mat.onBeforeCompile=shader=>{
    shader.uniforms.strata={value:grain};
    shader.vertexShader='varying vec3 coast;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncoast=position;');
    shader.fragmentShader='varying vec3 coast;uniform sampler2D strata;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec3 n=normalize(cross(dFdx(coast),dFdy(coast)));
      vec2 p=vec2(coast.x+coast.z,coast.y+.27*coast.z);
      vec4 slab=texture2D(strata,p*vec2(.0025,.009));
      vec4 veins=texture2D(strata,p*.015);
      vec4 flakes=texture2D(strata,coast.xz*.014);
      float incline=n.y+slab.r*.22+veins.r*.16+veins.g*.22+slab.g*.27;
      float dust=smoothstep(1.02,1.2,incline+smoothstep(200.,420.,coast.y)*.34);
      vec3 ice=mix(vec3(.31,.51,.74),vec3(.91,.985,1.),flakes.g*.35+flakes.r*.39+slab.g*.32);
      vec3 rock=mix(vec3(.022,.038,.057),vec3(.21,.24,.29),slab.r*.61+veins.g*.49);
      float striation=sin(coast.y*2.4+slab.r*22.+veins.b*3.);
      diffuseColor.rgb=mix(rock*(.49+.58*slab.b+.48*veins.g+.14*striation),ice,dust);
    `);
  };
  const tmp=V();
  for(const faces of tiles.values()){
    const geo=new T.BufferGeometry(),bounds=new T.Box3();
    for(const k of faces)bounds.expandByPoint(tmp.fromArray(p,k*3));
    geo.setAttribute('position',source.attributes.position);
    geo.setAttribute('normal',source.attributes.normal);
    geo.setIndex(faces);geo.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    const m=new T.Mesh(geo,mat);scene.add(m);
  }
}

function lights(scene,grain,clock){
  const dome=new T.Mesh(new T.SphereGeometry(1,32,24),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,
    uniforms:{clock,noiseMap:{value:grain}},
    vertexShader:`
      varying vec3 eye;
      void main(){
        eye=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      varying vec3 eye;uniform float clock;uniform sampler2D noiseMap;
      float hash(vec2 p){return fract(7654.*sin(dot(p,vec2(3.21,9.64))));}
      vec3 wave(vec2 uv,float y){
        vec4 phase=texture2D(noiseMap,uv);
        float h=y-.044-phase.r*.15-.052*phase.g;
        float edge=smoothstep(-.03,.042,h)*(1.-smoothstep(.018,.31,h));
        vec3 tint=mix(vec3(.015,.93,.54),vec3(.42,.17,.99),smoothstep(.027,.25,h));
        return tint*edge*(.078+.23*phase.b+.54*phase.a*phase.a);
      }
      void main(){
        vec3 d=normalize(eye);
        float a=atan(d.x,d.z)*.159154943;
        vec2 p=d.xz*65./(d.y+.49);
        float radius=length(fract(p)-.5);
        float stars=step(.959,hash(floor(p)))*(1.-smoothstep(.014,.093,radius));
        float moon=distance(d,normalize(vec3(.34,.35,-.91)));
        vec3 c=wave(vec2(a+.028*d.y,.613+.003*clock),d.y);
        c+=wave(vec2(a-.019*d.y,.42+.004*clock),d.y-.099)*.43;
        c+=vec3(.6,.94,1.)*(stars+1.35*(1.-smoothstep(.036,.038,moon))+.0017/(moon*moon+.003));
        gl_FragColor=vec4(c*smoothstep(.03,.17,d.y),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  dome.frustumCulled=false;dome.renderOrder=901;scene.add(dome);
}

// At the crossing, waves get transparent locally, so the car and the wet
// ramp remain readable above, below and all the way through the waterline.
export function sea(scene,grain,clock,night){
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.seaMap={value:grain};shader.uniforms.time=clock;shader.uniforms.night={value:night};
    shader.vertexShader='varying vec3 surface;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsurface=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='uniform sampler2D seaMap;uniform float time;uniform bool night;varying vec3 surface;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 a=vec2(.006,-.019)*time,uv=surface.xz;
        vec4 wide=texture2D(seaMap,uv*vec2(.009,.027)+a);
        vec4 chop=texture2D(seaMap,uv.yx*.041-a);
        vec3 eye=normalize(cameraPosition-surface);
        vec2 n=vec2(-.42)+.22*wide.rg+.34*chop.gr+.28*wide.ba;
        vec3 r=reflect(-eye,normalize(vec3(n.x,1.,n.y)));
        float spec=pow(clamp(dot(r,normalize(vec3(-.55,.34,-.71))),0.,1.),145.);
        float fresnel=.19+.81*pow(1.-abs(eye.y),4.);
        float sun=night?.07:1.;
        vec3 base=mix(vec3(.004,.04,.11),vec3(.017,.24,.41),chop.r*wide.r);
        vec3 sky=mix(vec3(.12,.48,.57),vec3(.73,.9,1.),smoothstep(0.,1.,r.y))*sun;
        vec3 above=mix(base,sky,fresnel)+vec3(5.,4.6,3.8)*spec*sun;
        vec3 below=vec3(.017,.31,.53)+vec3(.61,1.,.94)*smoothstep(.13,.84,-eye.y+n.x)*sun;
        float froth=smoothstep(.59,.84,.4*wide.b+.43*chop.g+.16*chop.a);
        float dist=distance(cameraPosition,surface);
        float crest=smoothstep(.66,.93,wide.r*.58+chop.g*.43);
        above=mix(above,vec3(.67,.87,1.)*sun,crest*.54);
        diffuseColor.rgb=mix(below,above,smoothstep(-.21,.21,eye.y))+froth*vec3(.47,.64,.68);
        diffuseColor.a=mix(.094,.996,smoothstep(2.,20.,dist))+min(.026,.05*froth);
      `);
  };
  const water=new T.Mesh(new T.PlaneGeometry(2400,1440),mat);
  water.rotation.x=-PI/2;water.position.set(-1010,0,-970);
  water.renderOrder=4;
  scene.add(water);
}

export function coast(scene,grain,clock,night,quality){
  landscape(scene,grain,quality);
  if(night)lights(scene,grain,clock);

}
