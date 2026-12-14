// Sky rays originate at the car, with the station in the foreground.
// Use the same sky for the paint probe, mirrors and every player camera.
import * as T from 'three';
import {cities} from './cities.js';
import {relief} from './atlas.js';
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
  const atlas=new T.TextureLoader().load(relief);
  atlas.flipY=false;
  atlas.wrapS=T.RepeatWrapping;
  const rgb=new Uint8Array(4096*2048);
  // Faint trails of settlements along the line between nearby centres.
  // The shader clips all lights to the same coastline as the relief.
  const nearby=[];

  for(let i=0;i<cities.length;i+=3){
    const x=(.5+cities[i]/360)*4096,y=(.5-cities[i+1]/180)*2048;
    for(const [ax,ay] of nearby){
      const dx=ax-x,dy=ay-y;
      if(dx*dx+dy*dy>57*57)continue;
      const count=Math.ceil(Math.hypot(dx,dy)),bend=(random()-.5)*6;
      for(let u=0;u<count;u++){
        const f=u/count,jitter=Math.sin(Math.PI*f)*bend;
        const col=Math.round(x+dx*f+jitter+random()-.5);
        const row=Math.round(y+dy*f-jitter+random()-.5);
        const n=col+row*4096;
        rgb[n]=Math.min(210,rgb[n]+random()**3*126);
      }
    }
    nearby.push([x,y]);
    const r=1.3+Math.pow(cities[i+2],.34)*.60;
    const phi=random()*Math.PI,cs=Math.cos(phi),sn=Math.sin(phi);
    for(let j=0;j<r*r*2.4;j++){
      const a=random()*Math.PI*2,d=r*Math.pow(random(),1.9);
      const u=d*Math.cos(a),v=d*Math.sin(a)*.58;
      const col=Math.round(x+u*cs-v*sn)&4095,row=Math.round(y+u*sn+v*cs);
      const n=col+4096*row;
      rgb[n]=Math.min(255,rgb[n]+(1.-d/r)*158);
    }
  }
  const lights=new T.DataTexture(rgb,4096,2048,T.RedFormat);
  lights.wrapS=T.RepeatWrapping;
  lights.magFilter=T.LinearFilter;
  lights.minFilter=T.LinearMipMapLinearFilter;
  lights.generateMipmaps=lights.needsUpdate=true;
  return {coast,grain,stars,lights,atlas};
}

const shader=`
varying vec3 ray;
uniform sampler2D coast,grain,stars,surface,lights;
uniform float visibility,clock;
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
vec2 cloudNoise(vec2 p){
  const mat2 r=mat2(1.67,1.26,-1.26,1.67);
  vec2 f=vec2(0.);
  float a=.49;
  for(int i=0;i<OCTAVES;i++){
    f+=a*noise4(p).rg;
    p=r*p+vec2(210.,300.);
    a*=.52;
  }
  return f;
}
// Advect the storm centres with latitude-dependent winds. Curl nearby
// weather fronts into bands and resolve a faster moving high cirrus layer.
vec2 twist(vec2 p,vec2 centre,float strength){
  vec2 q=(p-centre)*vec2(2.,1.);
  float k=strength*exp(-dot(q,q)*4550.);
  return centre+mat2(cos(k),sin(k),-sin(k),cos(k))*q*vec2(.5,1.);
}
vec2 weather(vec2 uv){
  uv.x+=clock*(.00024+.000095*cos(uv.y*31.));
  uv=twist(uv,vec2(.436,.321),2.4);
  uv=twist(uv,vec2(.561,.255),-1.8);
  uv=twist(uv,vec2(.421,.61),5.2);
  vec2 p=uv*vec2(245.,150.);
  vec2 air=cloudNoise(p*.52+clock*.005);
  vec2 cumulus=cloudNoise(p*2.5+2.3*(air-.5));
  float cover=.76*cumulus.x+.29*air.y+.12*cumulus.y;
  cover+=.21*(noise4(p*.117).r-.5);
  return vec2(smoothstep(.611,.79,cover),
    smoothstep(.641,.794,air.x*.58+cumulus.y*.49));
}
vec3 earthColor(vec3 n,vec3 d,float facing){
  vec3 globe=geo*n;
  vec2 uv=spherical(globe);
  vec2 du=dFdx(uv),dv=dFdy(uv);
  float land=textureGrad(coast,uv,du,dv).r;
  float shelf=textureLod(coast,uv,4.).r;
  // Convert the cream/green relief palette to darker linear-light ground
  // reflectance. Keep the ice caps bright and define shallow coastal reefs.
  // The probe is captured synchronously before WebP decoding completes.
  // Use a land/sea approximation until the full-resolution atlas arrives.
  vec3 topo=textureSize(surface,0).x>1?textureGrad(surface,uv,du,dv).rgb:
    mix(vec3(.45,.66,.78),vec3(.69,.72,.52),land);
  float vegetation=smoothstep(-.019,.113,topo.g-topo.r);
  vec3 stone=pow(topo,vec3(4.,4.7,6.1))*vec3(.53,.49,.5);
  vec3 terrain=mix(stone,stone*vec3(.31,.52,.36),vegetation);
  float ice=smoothstep(.91,.995,min(topo.b,topo.g));
  terrain=mix(terrain,vec3(.77,.81,.86),ice);
  vec3 water=mix(vec3(.002,.022,.077),vec3(.009,.25,.33),shelf*.68);
  water*=.62+1.28*topo.b*topo.b;
  vec3 albedo=mix(water,terrain,land);
  float mu=dot(n,sun);
  float day=smoothstep(-.075,.16,mu);
  float light=sqrt(max(.0,mu))*1.56;
  // Trace the view ray through an elevated shell. Trace a second ray from
  // the ground toward the Sun through the same shell for moving shadows.
  float depth=.0038;
  float a=facing*.789;
  vec3 cloudNormal=normalize(.789*n+d*(a-sqrt(a*a+depth)));
  float shadowReach=sqrt(.789*.789*mu*mu+depth)-.789*mu;
  vec2 shadowUV=spherical(geo*normalize(.789*n+sun*min(.062,shadowReach)));
  vec2 cloud=weather(spherical(geo*cloudNormal));
  float density=clamp(cloud.x+.41*cloud.y,0.,1.);
  float shadow=weather(shadowUV).x;
  float gloss=max(.0,dot(n,normalize(sun-d)));
  float reflection=pow(gloss,72.)*.36+pow(gloss,490.)*1.41;
  vec3 col=albedo*(.014+light*(1.-.71*shadow));
  col+=vec3(1.,.79,.6)*reflection*(1.-land)*(1.-shadow)*day;
  vec3 clouds=mix(vec3(.49,.61,.77),vec3(.98),smoothstep(.15,.87,density+.23*cloud.y));
  float solar=dot(cloudNormal,sun);
  clouds*=vec3(.007,.013,.03)+vec3(1.06,1.,.93)*sqrt(max(.0,solar+.051))*1.56;
  clouds+=vec3(.66,.165,.042)*exp(-abs(solar+.036)*20.);
  // Road grids, point emitters and a broader amber glow through cloud.
  float city=textureGrad(lights,uv,du,dv).r;
  float halo=textureLod(lights,uv,2.7).r;
  float streets=pow(noise4(uv*vec2(4510.,2255.)).g,4.);
  vec3 sodium=mix(vec3(1.,.41,.062),vec3(1.,.84,.61),city*city);
  col+=sodium*land*(city*(.23+3.29*streets)+.31*halo)*(1.-day);
  col=mix(col,clouds,density);
  col+=vec3(.51,.19,.036)*halo*(1.-day)*density;
  float air=1.-pow(max(.0,facing),.59);
  vec3 scatter=vec3(.045,.214,.55)*(.027+smoothstep(-.3,.47,mu));
  col=mix(col,scatter,.78*air)+scatter*(.065+.19*day);
  // Integrate luminous curtains at different altitudes near geomagnetic
  // latitude 60 degrees. Longitudinal variation makes fine vertical rays.
  if(day<1. && abs(globe.y)>.71){
    for(int i=0;i<AURORA;i++){
      float u=(float(i)+.5)/float(AURORA);
      vec3 g=geo*normalize(.789*n+d*(a-sqrt(a*a+.021+.030*u)));
      float l=atan(g.x,g.z);
      float zone=abs(dot(g,normalize(vec3(.09,.99,.095))))-.863+.013*sin(11.*l+clock*.43)+.009*cos(21.*l-clock*.235);
      float wave=noise4(vec2(l*86.,clock*.41)).r;
      float curtain=exp(-abs(zone)*236.)*(.3+wave*wave);
      col+=mix(vec3(.01,.95,.49),vec3(.5,.1,1.),u*u)*curtain*sin(PI*u)
        *(1.-day)*1.53/float(AURORA);
    }
  }
  return col;
}
void main(){
  vec3 d=normalize(ray);
  vec2 uv=spherical(d);
  vec3 starsRGB=texture2D(stars,vec2(uv.x,1.-uv.y)).rgb;
  float band=uv.y-.53-.21*sin(uv.x*6.283);
  vec2 p=d.xy+vec2(d.z*.67,d.z*.45);
  vec2 filaments=cloudNoise(p*vec2(25.,19.));
  float dark=band+.026*(filaments.y-.5)+.011*sin(uv.x*75.39822);
  float dust=exp(-band*band*75.)*(.4+2.6*filaments.x*filaments.x)
    *(1.-.91*exp(-dark*dark*1350.));
  vec3 gas=mix(vec3(.009,.017,.044),vec3(.073,.047,.028),smoothstep(.45,.78,filaments.y));
  vec3 c=vec3(.0008,.0016,.0041)+dust*gas;
  c+=starsRGB*starsRGB*vec3(2.42,2.27,2.58);
  const float radius=.789;
  float along=dot(d,earth);
  float h=radius*radius-1.+along*along;
  bool planet=h>=0.&&along>0.;
  if(planet){
    float nearRoot=along-sqrt(h);
    vec3 n=(nearRoot*d-earth)/radius;
    c=earthColor(n,d,sqrt(h)/radius);
  }
  float r=length(sun-d);
  if(along>.27){
    vec3 limb=normalize(d*along-earth+vec3(.000001));
    float zenith=dot(limb,sun);
    float k=abs(h);
    // Rayleigh at high altitude, white Mie fringe low over the ocean.
    float scatter=.034+.965*smoothstep(-.41,.22,zenith);
    c+=scatter*(vec3(.03,.165,.69)*exp(-k*27.)+
      vec3(.085,.64,1.82)*exp(-k*116.)+vec3(1.,1.56,1.97)*exp(-k*806.));
    c+=vec3(2.74,.53,.083)*exp(-k*107.-r*5.2-abs(zenith)*5.);
  }
  if(!planet){
    float glare=.00168/(.00056+r*r)+1.61*exp(-r*18.);
    c+=vec3(1.,.824,.604)*(glare*visibility+50.*(1.-smoothstep(.012,.015,r)));
  }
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

// An accelerated orbit with an eclipse at the grid and sunrise as cars
// leave the launch deck. Compute occlusion analytically, so seeking a replay
// relocates the disc, shadows and camera adaptation on the exact same frame.
export function sunlight(t){
  const angle=Math.asin(.789)+1.58*(Math.sin((t-4)*Math.PI/49)**2-.131);
  const edge=angle-Math.asin(.789);
  const visible=T.MathUtils.smoothstep(edge,-.014,.014);
  const exposure=1.41-.38*T.MathUtils.smoothstep(edge,-.015,.198);
  return {angle,visible,exposure};
}

export function orbitSky(scene,renderer,settings={}){
  const earth=new T.Vector3(.82,-.365,-.46).normalize();
  const axis=new T.Vector3(.348,.161,-.92);
  axis.addScaledVector(earth,-axis.dot(earth)).normalize();
  const sun=axis.clone();
  const north=new T.Vector3(0,1,0);
  const east=north.clone().cross(earth.clone().negate()).normalize();
  north.crossVectors(earth.clone().negate(),east).normalize();
  const basis=new T.Matrix4().makeBasis(east,north,earth.clone().negate()).transpose();
  const geo=new T.Matrix3().setFromMatrix4(
    new T.Matrix4().makeRotationY(.175).multiply(new T.Matrix4().makeRotationX(-.60)).multiply(basis));
  const {coast,grain,stars,lights,atlas}=maps();
  const uniforms={surface:{value:atlas},lights:{value:lights},clock:{value:0},visibility:{value:1},
    earth:{value:earth},sun:{value:sun},geo:{value:geo},
    coast:{value:coast},grain:{value:grain},stars:{value:stars},probe:{value:true}};
  const mat=new T.ShaderMaterial({
    defines:{OCTAVES:settings.preset===8?9:settings.quality>=2?7:5,
      AURORA:settings.preset===8?12:settings.quality>=2?8:4},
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
      const eclipse=sunlight(t);
      uniforms.clock.value=t;
      uniforms.visibility.value=eclipse.visible;
      sun.copy(earth).multiplyScalar(Math.cos(eclipse.angle)).addScaledVector(axis,Math.sin(eclipse.angle));
      sky.rotation.y=t*spinRate;
      scene.environmentRotation.y=sky.rotation.y;
      direction.copy(sun).applyQuaternion(sky.quaternion);
      return eclipse;
    },
    dispose(){
      env.dispose();
      for(const t of [stars,coast,grain,atlas,lights])t.dispose();
    }
  };
}
