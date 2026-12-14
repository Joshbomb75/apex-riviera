// Sky rays originate at the car, with the station in the foreground.
// Use the same sky for the paint probe, mirrors and every player camera.
import * as T from 'three';
import {landMask} from './coast.js';
import {spinRate} from './course.js';

function maps(){
  const coast=new T.DataTexture(landMask(),4096,2048,T.RedFormat);
  let seed=258813;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const bytes=new Uint8Array(512*512*4);
  for(let i=0;i<bytes.length;i++)bytes[i]=random()*256;
  const grain=new T.DataTexture(bytes,512,512);
  for(const texture of [grain,coast]){
    texture.wrapS=T.RepeatWrapping;
    texture.magFilter=T.LinearFilter;
    texture.minFilter=T.LinearMipMapLinearFilter;
    texture.generateMipmaps=texture.needsUpdate=true;
  }
  grain.wrapT=T.RepeatWrapping;
  // Sparse bright points and a faint lane of distant stars. Longitude
  // stretches near the poles, so seed uniformly in solid angle.
  const canvas=document.createElement('canvas');
  const w=3072,h=1536;
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d',{alpha:false});
  c.fillStyle='#000';c.fillRect(0,0,w,h);
  for(let i=0;i<32000;i++){
    const x=random()*w;
    let y=h*Math.acos(2*random()-1)/Math.PI;
    if(i>=21500)y=h*(.53+.21*Math.sin(x/w*6.283)+.116*(random()+random()+random()-1.5));
    const diameter=.38+Math.pow(random(),9)*1.85;
    const color=random();
    c.fillStyle=color<.11?'#ffdbba':color>.55?'#b5d6ff':'#ecf6ff';
    c.globalAlpha=(.26+.74*random())*(i<21500?1:.32);
    c.fillRect(x,y,diameter,diameter);
    if(diameter>1.85){
      c.globalAlpha*=.12;
      c.fillRect(x-1.4,y-1.4,diameter+2.8,diameter+2.8);
      c.globalAlpha*=.28;
      c.fillRect(x-5,y-5,diameter+10,diameter+10);
    }
  }
  const stars=new T.CanvasTexture(canvas);
  stars.wrapS=T.RepeatWrapping;
  return {coast,grain,stars};
}

const shader=`
varying vec3 ray;
uniform sampler2D coast,grain,stars;
uniform vec3 sun;
uniform mat3 geo;
uniform vec3 earth;
uniform bool probe;
const float PI=3.141592654;
vec2 spherical(vec3 n){
  return vec2(.5+atan(n.x,n.z)/(2.*PI),.5-asin(clamp(n.y,-1.,1.))/PI);
}
vec4 noise4(vec2 p){
  return texture2D(grain,(p+.5)/512.);
}
float ridged(vec2 p){
  const mat2 r=mat2(1.48,-1.38,1.38,1.48);
  float f=0.;
  float a=.5;
  for(int i=0;i<6;i++){
    f+=a*abs(noise4(p).b*2.-1.);
    p=r*p+vec2(100.,35.);
    a*=.53;
  }
  return f;
}
vec2 cloudNoise(vec2 p){
  const mat2 r=mat2(1.67,1.26,-1.26,1.67);
  vec2 f=vec2(0.);
  float a=.49;
  for(int i=0;i<8;i++){
    f+=a*noise4(p).rg;
    p=r*p+vec2(210.,300.);
    a*=.52;
  }
  return f;
}
vec3 earthColor(vec3 n,vec3 d,float facing){
  vec3 globe=geo*n;
  vec2 uv=spherical(globe);
  vec2 world=uv*vec2(50.,25.);
  vec2 warp=cloudNoise(world*1.65);
  vec2 roughUV=uv+(warp-.5)*.0019;
  vec2 du=dFdx(uv),dv=dFdy(uv);
  float land=textureGrad(coast,roughUV,du,dv).r;
  float shelf=textureLod(coast,uv,4.).r;
  float dunes=ridged(world*31.);
  float desiccation=1.-smoothstep(.12,.29,abs(abs(globe.y+.033*(warp.x-.5))-.39));
  // The exposed Sahara, Sinai and Arabian peninsula catch much warmer
  // sunlight than the European forests across the Mediterranean.
  float desert=desiccation*smoothstep(.44,.51,uv.x)*(1.-smoothstep(.62,.69,uv.x));
  desert=max(desert,desiccation*.4);
  vec3 sand=vec3(.36,.201,.094)*(.47+.68*dunes+.32*warp.y);
  vec3 forest=mix(vec3(.033,.078,.045),vec3(.123,.14,.066),dunes);
  vec3 terrain=mix(forest,sand,smoothstep(.33,.72,desert+.25*(warp.x-.5)));
  terrain+=max(0.,dunes-.58)*vec3(.7,.62,.55);
  float ice=smoothstep(.92,.985,abs(globe.y)+.056*(warp.y-.5));
  vec3 water=mix(vec3(.006,.036,.104),vec3(.012,.243,.315),shelf*.79);
  vec3 albedo=mix(mix(water,terrain,land),vec3(.84,.92,.94),ice);
  float solar=dot(n,sun);
  vec3 diffuse=vec3(1.,.939,.837)*smoothstep(-.1,.54,solar);
  vec3 ambient=vec3(.008,.042,.111)*smoothstep(-.25,.42,solar);
  vec3 col=albedo*(diffuse*1.15+vec3(.02,.044,.09));
  // A distorted field shears into high, streaky clouds and cyclone arms.
  vec2 cyclone=vec2(.47,.596);
  vec2 q=(uv-cyclone)*vec2(2.,1.);
  float rotation=3.6*exp(-dot(q,q)*167.);
  vec2 curved=vec2(cos(rotation)*q.x-sin(rotation)*q.y,
                   cos(rotation)*q.y+sin(rotation)*q.x);
  vec2 plane=curved*vec2(45.,70.)+2.65*warp;
  vec2 cloud=cloudNoise(plane*1.55);
  float plume=cloud.x*.78+cloud.y*.37+warp.y*.21-.075*desert;
  float mass=smoothstep(.695,.9,plume);
  vec3 cloudLight=mix(vec3(.24,.32,.43),vec3(.94,.987,1.),
     smoothstep(.25,.76,cloud.y+3.*(plume-cloudNoise(plane*1.55+.075).x*.78-cloud.y*.37-warp.y*.21+.075*desert)));
  col=mix(col,cloudLight*(diffuse+vec3(.017,.043,.086)),mass);
  vec3 specular=vec3(1.,.82,.61)*pow(max(0.,dot(n,normalize(sun-d))),38.)*.85;
  col+=specular*(1.-land)*(1.-mass);
  // Low-frequency clustering favors the coasts. The high-frequency tap
  // leaves points of light visible along the night side of the terminator.
  float streets=pow(noise4(uv*vec2(3940.,1970.)).g,5.);
  float towns=smoothstep(.59,.82,warp.x+.2*noise4(world*23.).b-.28*desert-.27*ice);
  col+=vec3(1.,.47,.15)*land*towns*streets*2.6*(1.-mass)*(1.-smoothstep(-.07,.07,solar));
  float haze=1.-pow(max(.0,facing),.38);
  col=mix(col,vec3(.087,.29,.65)*(.052+smoothstep(-.49,.2,solar)),haze*.81);
  col+=ambient*.43;
  return col;
}
void main(){
  vec3 d=normalize(ray);
  vec2 uv=spherical(d);
  vec3 starsRGB=texture2D(stars,vec2(uv.x,1.-uv.y)).rgb;
  float band=uv.y-.53-.21*sin(uv.x*6.283);
  float dust=exp(-band*band*127.)*(.2+noise4(d.xz*31.+d.y*19.).g)*noise4(d.xz*6.+d.y*4.).b;
  vec3 c=vec3(.0014,.0029,.007)+dust*vec3(.048,.06,.136);
  c+=starsRGB*starsRGB*vec3(1.8,1.74,1.92);
  // The planet subtends ~117 degrees. The narrow atmosphere uses a
  // second falloff outside the solid limb to keep a deep blue fringe.
  const float radius=.854;
  float along=dot(d,earth);
  float h=radius*radius-1.+along*along;
  if(h>=0.&&along>0.){
    float nearRoot=along-sqrt(h);
    vec3 n=(nearRoot*d-earth)/radius;
    c=earthColor(n,d,sqrt(h)/radius);
  }
  if(along>.27){
    vec3 limb=normalize(d*along-earth+vec3(.000001));
    float scatter=.035+.965*smoothstep(-.38,.13,dot(limb,sun));
    float k=abs(h);
    c+=scatter*(vec3(.024,.195,.81)*exp(-k*24.)+
      vec3(.082,.61,1.72)*exp(-k*107.)+vec3(.93,1.5,1.92)*exp(-k*631.));
  }
  float r=length(sun-d);
  float glare=.0014/(.0009+r*r)+1.12*exp(-r*22.);
  c+=vec3(1.,.824,.604)*(glare+38.*(1.-smoothstep(.012,.015,r)));
  if(probe){
    float deck=1.-smoothstep(-.62,-.25,d.y);
    c=mix(c,vec3(.064,.091,.155),deck);
    c+=vec3(.57,.8,1.)*.69*(1.-smoothstep(.0,.075,abs(d.y-.5)));
    c+=vec3(1.7,3.2,4.8)*smoothstep(.984,.992,cos(11.*atan(d.z,d.x)))*step(-.4,d.y)*step(d.y,.34);
  }
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function orbitSky(scene,renderer){
  const earth=new T.Vector3(.82,-.625,-.444).normalize();
  const sun=new T.Vector3(-.57,.41,-.69).normalize();
  const north=new T.Vector3(0,1,0);
  const east=north.clone().cross(earth.clone().negate()).normalize();
  north.crossVectors(earth.clone().negate(),east).normalize();
  const basis=new T.Matrix4().makeBasis(east,north,earth.clone().negate()).transpose();
  const geo=new T.Matrix3().setFromMatrix4(
    new T.Matrix4().makeRotationY(-.25).multiply(new T.Matrix4().makeRotationX(-.59)).multiply(basis));
  const {coast,grain,stars}=maps();
  const uniforms={earth:{value:earth},sun:{value:sun},geo:{value:geo},
    coast:{value:coast},grain:{value:grain},stars:{value:stars},probe:{value:true}};
  const mat=new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:shader
  });
  const sky=new T.Mesh(new T.BoxGeometry(2,2,2),mat);
  sky.name='Orbital sky and Earth';
  sky.frustumCulled=false;
  sky.renderOrder=120;
  const probe=new T.Scene();
  probe.add(sky);
  const pmrem=new T.PMREMGenerator(renderer);
  const env=pmrem.fromScene(probe,.016,.1,10,{size:128});
  pmrem.dispose();
  uniforms.probe.value=false;
  scene.add(sky);
  scene.environment=env.texture;
  scene.environmentIntensity=.83;
  const direction=sun.clone();
  return {
    direction,
    update(t){
      sky.rotation.y=t*spinRate;
      scene.environmentRotation.y=sky.rotation.y;
      direction.copy(sun).applyQuaternion(sky.quaternion);
    },
    dispose(){
      env.dispose();
      for(const t of [stars,coast,grain])t.dispose();
    }
  };
}
