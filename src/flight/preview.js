import * as T from 'three';
import {createCar,createHelmet} from '../car.js';
import {createCanyon} from './canyon.js';
import {buildRunway} from './runway.js';
import {createWings} from './wings.js';
import {flight,position,seconds} from './path.js';

const V=(...p)=>new T.Vector3(...p);
const smooth=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);
const sun=V(-310,270,-430).normalize();
function sky(scene,renderer){
  const geo=new T.SphereGeometry(2800,48,24);
  const material=new T.ShaderMaterial({
    uniforms:{sun:{value:sun}},
    side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main(){ ray=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); }
    `,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 sun;
      float r(vec2 x){
        vec3 p=fract(vec3(x.xyx)*vec3(.113,.101,.137));
        p+=dot(p,p.zyx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float n(vec2 x){
        vec2 p=floor(x),f=fract(x);f=f*f*(3.-2.*f);
        return mix(mix(r(p),r(p+vec2(1,0)),f.x),mix(r(p+vec2(0,1)),r(p+1.),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(ray);
        float side=clamp(dot(d,sun),0.,1.);
        float h=clamp(d.y,0.,1.);
        vec3 c=mix(vec3(1.45,.91,.6),vec3(.13,.44,.86),smoothstep(0.,.36,h));
        c=mix(c,vec3(.028,.11,.32),smoothstep(.14,1.,h));
        vec2 uv=d.xz*vec2(1.,2.8)/(h+.075);
        float f=.58*n(uv)+.24*n(uv*2.3)+.11*n(uv*5.7)+.07*n(uv*15.);
        c=mix(c,vec3(2.,1.8,1.65),smoothstep(.51,.84,f)*smoothstep(.08,.36,h)*.66);
        c+=vec3(1.,.72,.4)*(pow(side,6.)*.56+pow(side,122.)*.7+18.*smoothstep(.99952,.9999,side));
        if(d.y<0.)c=mix(c,vec3(.33,.21,.16),min(1.,-d.y*6.));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `});
  const dome=new T.Mesh(geo,material);
  dome.frustumCulled=false;
  const probe=new T.Scene();
  probe.add(dome);
  const pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(probe,.01,.1,3600).texture;
  scene.environmentIntensity=.74;
  pmrem.dispose();
  scene.add(dome);
  scene.fog=new T.FogExp2(0xf9c49d,.00136);
  scene.add(new T.HemisphereLight(0xd8efff,0xd09274,1.44));
  const key=new T.DirectionalLight(0xffe3b8,3.05);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.5,far:90});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.012;
  key.shadow.bias=-.00033;
  scene.add(key,key.target);
  return key;
}
export function createShot(canvas,width=1280,height=720){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(width,height,false);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.98;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(46,width/height,.075,4200);
  const light=sky(scene,renderer);
  const water=createCanyon(scene);
  buildRunway(scene);
  const car=createCar(0xff5d0a,true,0,0,0,'flight');
  const helmet=createHelmet(0);
  car.add(helmet);
  const pose=createWings(car,{body:car});
  scene.add(car);
  car.userData.setWet(false);
  const shade=[];
  car.traverse(o=>{if(o.renderOrder===-1)shade.push(o)});
  const target=V(),up=V(0,1,0);
  const telemetry={compound:'Medium',speed:60,latG:0,longG:0,steer:0,shock:0,impact:0,loads:[1600,1600,2200,2200]};
  return function render(time,angle='director'){
    const t=T.MathUtils.clamp(time,0,seconds);
    const f=flight(t);
    const unit=V(-Math.sin(f.yaw),0,-Math.cos(f.yaw)),side=V(-unit.z,0,unit.x);
    car.position.set(...f.point);car.position.y+=.012;
    const bounce=Math.exp(-8*Math.max(0,t-13.3))*Math.sin(29*Math.max(0,t-13.3));
    car.position.y-=.062*bounce;
    car.rotation.set(f.pitch-.017*bounce,f.yaw,f.bank,'YXZ');
    telemetry.speed=f.speed;
    telemetry.latG=-f.bank*2;
    const spin=(300-f.point[2])/.36;
    telemetry.omegaFL=telemetry.omegaFR=telemetry.omegaRL=telemetry.omegaRR=f.speed/.36;
    car.userData.update(0,spin,t,telemetry,Array(4).fill(.062*bounce-.032*f.lift),.9);
    pose(f.deploy,f.bank,t);
    for(const o of shade)o.visible=t<5||t>13.3;
    water?.(t);
    light.target.position.copy(car.position);
    light.position.copy(car.position).addScaledVector(sun,42);
    const look=(x,y,d,focus=0,h=.56,fov=43,roll=0)=>{
      camera.position.copy(car.position).addScaledVector(side,x).addScaledVector(up,y).addScaledVector(unit,-d);
      target.copy(car.position).addScaledVector(unit,focus).addScaledVector(up,h);
      camera.up.copy(up);camera.lookAt(target);camera.rotateZ(roll);camera.fov=fov;
    };
    if(angle==='chase')look(0,3.5,9.8,1,.78,49,f.bank*.32);
    else if(angle==='side')look(9,3.6,-5.5,.1,.50,43);
    else if(t<1.18){
      look(-3.54-.65*t,1.15+.72*t,-4.65,.2,.57,40);
    }else if(t<6.85){
      const u=smooth(t,1.15,4.41),fly=smooth(t,4.58,6.8);
      look(3.35*(1-u)-.94*fly,2.03+u*2.5-fly*.54,4.85+u*2.42+fly*3.85,
        .1+.61*u+fly*1.7,.48+fly*.93,43+8*u,f.bank*.29);
    }else if(t<9.26){
      const u=(t-6.85)/2.41;
      look(-5.1+u*8.9,2.05-u*1.52,-10.3,.2,.58,47,f.bank*.13);
    }else if(t<11.02){
      const u=(t-9.26)/1.76;
      look(9.5-u*3.2,5.3,2+u*6.75,.42,.27,64,-.1);
    }else{
      const u=smooth(t,11,13.36),land=smooth(t,13.23,15);
      look(1.37+land*3.68,4.15-.96*u-1.68*land,10.35-1.18*u-3.67*land,
        1.42-.92*u,.69,45,f.bank*.36);
    }
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    return renderer.getContext().getError();
  };
}
