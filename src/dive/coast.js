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
      float runoff=smoothstep(.41,.92,veins.r*slab.g+flakes.b*.34);
      float glint=pow(max(0.,dot(normalize(cameraPosition-coast),reflect(normalize(vec3(.55,-.34,.71)),n))),16.);
      ice=ice*(.79+.37*flakes.b)+vec3(.71,.91,1.)*(.13*runoff+.38*glint);
      rock*=.82+.37*runoff;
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

function lights(scene,grain,clock,night){
  const dome=new T.Mesh(new T.SphereGeometry(1,32,24),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,
    uniforms:{clock,night:{value:night},noiseMap:{value:grain}},
    vertexShader:`
      varying vec3 eye;
      void main(){
        eye=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      varying vec3 eye;uniform float clock;uniform bool night;uniform sampler2D noiseMap;
      float hash(vec2 p){return fract(7654.*sin(dot(p,vec2(3.21,9.64))));}
      vec3 wave(vec2 uv,float y){
        // atan wraps at the centre of the start straight. Integer
        // harmonics join the curtain and an explicit mip avoids a thin
        // seam where neighbouring pixels straddle the angular wrap.
        vec4 phase=textureLod(noiseMap,uv,0.);
        float ripple=textureLod(noiseMap,vec2(uv.x*2.+.0015*clock,uv.y),0.).r;
        float h=y-.033-phase.r*.16-.047*ripple;
        float ray=textureLod(noiseMap,vec2(uv.x*4.+.002*clock,uv.y*.67),0.).b;
        float curtains=.43+.46*phase.b+.34*ray+.45*pow(phase.g,3.);
        float edge=smoothstep(-.03,.042,h)*(1.-smoothstep(.018,.31,h));
        vec3 tint=mix(vec3(.013,1.13,.61),vec3(.59,.12,1.12),smoothstep(.026,.27,h));
        tint+=vec3(.08,.44,.81)*exp(-abs(h-.024)*39.);
        return tint*edge*curtains*(.14+.39*phase.b+.21*phase.a*phase.a);
      }
      void main(){
        vec3 d=normalize(eye);
        if(!night){
          // A 22-degree ice-crystal halo and a pair of horizontal sun dogs.
          // Angular masks remain attached to the polar sun in every camera.
          vec3 sun=normalize(vec3(-.55,.34,-.71));
          float angle=length(d-sun);
          float arc=angle-.381;
          float dogs=exp(-90.*abs(d.y-sun.y)-49.*abs(arc));
          float wisps=texture2D(noiseMap,d.xz/(.27+max(0.,d.y))*.31+.001*clock).g;
          vec3 halo=exp(-56.*abs(vec3(arc)+vec3(.005,0.,-.008)));
          vec3 tint=.14*halo*(.49+.72*wisps)+vec3(1.,.72,.46)*dogs;
          gl_FragColor=vec4(tint*smoothstep(.05,.21,d.y),1.);
        }else{
        float a=atan(d.x,d.z)*.159154943;
        a+=.023*sin(a*31.416+.17*clock)+.015*cos(a*18.85+.085*clock);
        vec2 p=d.xz*65./(d.y+.49);
        float radius=length(fract(p)-.5);
        float stars=step(.959,hash(floor(p)))*(1.-smoothstep(.014,.093,radius));
        float moon=distance(d,normalize(vec3(.34,.35,-.91)));
        vec3 c=wave(vec2(a+.028*d.y,.613+.003*clock),d.y);
        c+=wave(vec2(a-.019*d.y,.42+.004*clock),d.y-.099)*.52;
        c+=wave(vec2(a+.061*d.y,.73-.002*clock),d.y-.19)*.31;
        c+=vec3(.6,.94,1.)*(stars+1.35*(1.-smoothstep(.036,.038,moon))+.0017/(moon*moon+.003));
        gl_FragColor=vec4(c*.84*smoothstep(.03,.17,d.y),1.);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  dome.frustumCulled=false;dome.renderOrder=901;scene.add(dome);
}

export function coast(scene,grain,clock,night,quality){
  landscape(scene,grain,quality);
  lights(scene,grain,clock,night);

}
