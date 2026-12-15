import {photo} from '../photo.js';
import {FreeLook} from '../freeLook.js';
import {frameCamera,renderFrame} from '../photoLens.js';
import {prepareCar} from '../flight/prepare.js';
import {releaseScene} from '../sceneResources.js';
import {sunCascades} from '../cascades.js';
import * as T from 'three';
import {headMotion} from '../helmet.js';
import {createCar,createHelmet} from '../car.js';
import {createWheel} from '../wheel.js';
import {getLivery} from '../constructor.js';
import {rearView} from '../graphics.js';
import {graphicsBudget,pixelRatio} from '../profile.js';
import {createOptics} from '../optics.js';

import {sample,curvature,bank,gates} from './course.js';
import {createOrbitalKit} from './kit.js';
import {createStation} from './station.js';
import {orbitalPanel} from './instruments.js';
import {orbitSky} from './space.js';

const {sin,cos,abs,max}=Math;
const {clamp,smoothstep,lerp}=T.MathUtils;
const V=(...p)=>new T.Vector3(...p);
const up=V(0,1,0);
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc];

export function createOrbitCar(scene,id,settings){
  const player=id===0,primary=player?getLivery(settings.livery).primary:colors[id];
  const model=createCar(primary,player,id,settings.chassis,settings.livery,'orbit');

  const pose=createOrbitalKit(model,primary);
  const helmet=createHelmet(player?settings.livery:0,true);
  model.add(helmet);
  const contacts=[];
  model.traverse(o=>{if(o.renderOrder===-1)contacts.push(o)});
  const travel=[0,0,0,0],rolling={};

  function update(c,dt,t,cockpit){
    const {x,z,yaw}=sample(c.s),tilt=bank(c.s);
    const lateral=c.x*cos(tilt);
    // At rest the cambered tread extends 9 mm below the model origin.
    model.position.set(x+lateral*cos(yaw),c.y+c.ride+.009-c.x*sin(tilt),z-lateral*sin(yaw));
    model.rotation.set(c.pitch,yaw-c.heading,c.bank-tilt,'YXZ');
    const spin=(c.gear===-1?-1:1)*c.speed/.36;
    rolling.omegaFL=rolling.omegaFR=rolling.omegaRL=rolling.omegaRR=spin;
    // Keep tyre contact planted through suspension dive, roll and touchdown.
    for(let j=0;j<4;j++)travel[j]=c.air?-.03:clamp(
      -c.ride+(j<2?-1.63:1.855)*c.pitch+(j%2?-.815:.815)*c.bank,-.062,.062);
    model.userData.update(c.steer,c.spin,t,rolling,travel,settings.quality&&!photo.active?settings.blur:0);
    for(const o of contacts)o.visible=!c.air;
    pose(c,t);
    helmet.visible=!cockpit;
    helmet.userData.update(c,dt);
  }
  scene.add(model);
  return {model,update};
}

function setCamera(camera,car,p,view,t,s,glance){
  const world=(out,x,y,z)=>out.set(x,y,z).applyQuaternion(car.quaternion).add(car.position);
  const motion=s.motion??1,zoom=motion*clamp((p.speed-18)*.049,0,4.1);
  const cabin=p.air?.0021*(p.thrust+.6*p.reverse)*sin(t*136)
    +.0013*(abs(p.jetX)+abs(p.jetY)+abs(p.alpha))*sin(t*97)
    +(p.capture?.0032*sin(t*72):0):0;
  const bob=motion*(view===0 ? .43*cabin+headMotion(p,t,s.helmet)
    : cabin+.0013*p.rpm*sin(t*102)+.006*p.shock*sin(t*51)+.026*p.impact*sin(t*81));
  const {yaw}=sample(p.s);
  const inFlight=smoothstep(p.jets,.17,.99);
  const air=p.air?smoothstep(p.y,.01,4):0;
  const seek=clamp(p.steer*.4+.039*curvature(p.s+p.speed*.36)*p.speed,-.093,.093)*(s.apex??1);
  if(view===0||view===2){
    const cockpit=view===0;
    const seat=(s.seat??0)/100,reach=(s.reach??0)/100;
    const helmet=cockpit&&s.helmet;
    if(cockpit)world(camera.position,clamp(-.004*p.latG*motion,-.02,.02),
      1.02+seat+bob+(helmet?.026:0),.30+reach+.003*p.longG*motion+(helmet?.038:0));
    else world(camera.position,0,1.78+bob,.89);
    camera.quaternion.copy(car.quaternion);
    camera.rotateY(-seek*(1-air));
    camera.rotateX((cockpit?-.065-.66*seat+.17*reach:-.156)
      +.005*p.longG*motion-(p.air?.32*(p.pitch-p.climb):.37*p.pitch));
    // Stabilise the driver's horizon, keeping enough roll to read the bank.
    camera.rotateZ(-p.bank*(cockpit?.57:.25)+.005*p.latG*motion);
    glance.turn(camera,cockpit);
    camera.fov=(cockpit?s.fov+(helmet?3:0):68)+zoom;
  }else{
    const director=view===3;
    const heading=yaw-clamp(p.heading,-.34,.34)*(p.air?.85:.64);
    const side=V(cos(heading),0,-sin(heading)),forward=V(-sin(heading),0,-cos(heading));
    const angle=t*.57+.63;
    const lateral=director?sin(angle)*(6.15+1.2*inFlight):0;

    const height=director?2.12+.77*cos(angle*.72)+inFlight*.67:
      lerp(2.42,2.78,inFlight)+bob+motion*.03*p.longG;
    const gap=director?(7.3+.51*inFlight)*cos(angle):
      lerp(6.15,max(6.23+1.13*abs(p.bank),5.4/camera.aspect),inFlight)+p.speed*.003;
    camera.position.copy(car.position).addScaledVector(side,lateral).addScaledVector(forward,-gap);
    camera.position.y+=height-air*gap*p.climb;
    const look=car.position.clone().addScaledVector(forward,director?.16:lerp(2.7,3.28,inFlight));
    look.y+=director?.56:.89+air*(.23+3.28*p.climb);
    const distance=glance.orbit(car.position,camera.position,look,up,gap);
    if(!air){
      const f=sample(p.s-distance);
      const cross=(camera.position.x-f.x)*cos(f.yaw)-(camera.position.z-f.z)*sin(f.yaw);
      const edge=director?8.4:9.27;
      camera.position.addScaledVector(V(cos(f.yaw),0,-sin(f.yaw)),clamp(cross,-edge,edge)-cross);
      camera.position.y=max(camera.position.y,1.85-cross*sin(bank(p.s-distance)));
      glance.clear(car.position,camera.position,look,up,gap);
      if(director){
        // If the orbit runs out of lateral clearance at a wall, lift the
        // lens into a high pass instead of looking through the cockpit.
        const span=Math.hypot(camera.position.x-car.position.x,camera.position.z-car.position.z);
        camera.position.y+=5.1*(1-smoothstep(span,0,5.8));
      }
    }
    camera.up.copy(up);
    camera.lookAt(look);
    camera.rotateZ(p.bank*(director?.13:.24));
    camera.fov=director?44+4*inFlight:lerp(52,48,inFlight)+zoom;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}


export function createOrbitGraphics(canvas,settings){
  settings={...settings,wet:false,dirt:false};
  const {quality}=settings,budget=graphicsBudget(settings);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.065,4300);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.info.autoReset=false;
  const sky=orbitSky(scene,renderer,settings),direction=sky.direction;
  const light=new T.DirectionalLight(0xffeddb,4.85);
  light.position.copy(direction).multiplyScalar(169);
  const fill=new T.HemisphereLight(0xc9dfff,0x7e92c2,1.28);
  scene.add(fill,light,light.target);
  light.castShadow=true;
  light.shadow.normalBias=.018;
  light.shadow.bias=-.00014;
  const cascades=sunCascades(scene,light);
  renderer.shadowMap.enabled=budget.shadow>0;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const radius=budget.radius;
  light.shadow.mapSize.set(budget.shadow,budget.shadow);
  Object.assign(light.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
  light.shadow.camera.updateProjectionMatrix();

  const station=createStation(scene,settings);
  const optics=quality?createOptics(renderer):null;
  const entries=[],models=[];
  function appendCar(){
    const entry=createOrbitCar(scene,entries.length,settings);
    entries.push(entry);models.push(entry.model);
  }
  appendCar();
  const car=models[0],wheel=createWheel(settings.livery,orbitalPanel),rear=rearView(car);
  car.add(wheel);
  rear.rt.setSize(budget.mirrorWidth,budget.mirrorWidth/5);
  const glance=new FreeLook();
  let mirror=0,lastView,lastCut;
  const shadow=V(),aim=V(),inverse=new T.Quaternion();
  const frame={camera,models,quality,menu:false,behind:false,post:!!optics};
  function resize(){
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio(settings,innerWidth,innerHeight,devicePixelRatio));
    renderer.setSize(innerWidth,innerHeight,false);
    optics?.resize(quality,canvas.width,canvas.height,settings.profile5060||settings.preset===6);
    mirror=0;
  }
  resize();
  addEventListener('resize',resize);
  function draw(dt,race,view=1,pad=null){
    glance.update(photo.active||view>=3?null:pad,dt,settings.deadzone,race);
    if(photo.active){dt=0;view=1}
    const p=race.cars[0],t=race.time-(race.countdown||0),cockpit=view===0;
    renderer.info.reset();
    while(models.length<race.cars.length)appendCar();
    for(let i=0;i<models.length;i++){
      const c=race.cars[i],entry=entries[i];
      entry.model.visible=!!c;
      if(!c)continue;
      entry.update(c,dt,t,cockpit&&!i);
      if(i){
        const d=entry.model.position.distanceToSquared(car.position);
        entry.model.visible=c.finishTime==null&&d<490*490&&!(d<33&&(c.ghost||p.ghost));
      }
    }

    const {visible,exposure}=sky.update(t);
    light.intensity=visible*6.21;
    fill.intensity=.61-.16*visible;
    scene.environmentIntensity=.56+.19*visible;
    renderer.toneMappingExposure=exposure;
    if(!budget.shadow)light.position.copy(direction).multiplyScalar(169);
    station(t,race.cars);
    wheel.visible=cockpit;
    if(car.userData.haloPost)car.userData.haloPost.opacity=cockpit?[.17,1,0][settings.halo]:1;
    if(cockpit)wheel.userData.update(p.steer,Math.round(p.speed*3.6),p.gear,p.rpm,race.lap,p,t,false,gates.length,settings.motion);
    if(photo.active||view===4)frameCamera(camera,models,p,'orbit');
    else setCamera(camera,car,p,view,t,settings,glance);
    if(budget.shadow){
      const grid=budget.shadow/(2*radius),q=light.shadow.camera.quaternion;
      shadow.set(0,0,view>=3||photo.active?0:-radius*.39).applyQuaternion(car.quaternion).add(car.position);
      // Anchor the shadow map to texel increments on its own axes.
      shadow.applyQuaternion(inverse.copy(q).invert()).multiplyScalar(grid).round().divideScalar(grid).applyQuaternion(q);
      light.target.position.copy(shadow);
      light.position.copy(shadow).addScaledVector(direction,169);
    }
    Object.assign(frame,{race,dt,t,cockpit});
    cascades.update(budget,camera);
    renderer.shadowMap.needsUpdate=true;
    // Never blend the frame before a recovery with the new gate position.
    const cut=race.cutTime??p.resets;
    renderFrame(renderer,scene,camera,optics,dt,settings,'orbit-'+view+'-'+cut,0,frame);
    if(cockpit){
      if(view!==lastView||cut!==lastCut)mirror=0;
      rear.vibrate(t,p,settings.motion);
      mirror-=dt;
      if(mirror<=0){
        mirror=max(0,mirror+1/budget.mirror);
        car.visible=false;
        rear.camera.position.set(0,1.12,.11).applyQuaternion(car.quaternion).add(car.position);
        rear.camera.up.copy(up).applyQuaternion(car.quaternion);
        rear.camera.lookAt(aim.set(0,.86,5).applyQuaternion(car.quaternion).add(car.position));
        renderer.setRenderTarget(rear.rt);
        renderer.render(scene,rear.camera);
        renderer.setRenderTarget(null);
        car.visible=true;
      }
    }
    lastView=view;lastCut=cut;
  }
  function dispose(){
    removeEventListener('resize',resize);
    rear.rt.dispose();
    cascades.dispose();
    light.shadow.dispose();
    sky.dispose();
    releaseScene(scene);
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return {draw,resize,dispose,renderer,scene,camera,
    prepare:()=>prepareCar(renderer,scene,camera,car,sky,{cascades,budget,optics})};
}
