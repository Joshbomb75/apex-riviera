import {openingCamera} from '../opening.js';
import {finishCamera} from '../finishCamera.js';
import {photo} from '../photo.js';
import {FreeLook} from '../freeLook.js';
import {frameCamera,renderFrame} from '../photoLens.js';
import {prepareCar} from '../flight/prepare.js';
import {rendererDisposer} from '../sceneResources.js';
import {sunCascades} from '../cascades.js';
import * as T from 'three';
import {cockpitAppearance,eventCamera,replayOnly,drySettings} from '../flight/camera.js';
import {createCar,createHelmet} from '../car.js';
import {createWheel} from '../wheel.js';
import {getLivery} from '../constructor.js';
import {rearView} from '../graphics.js';
import {graphicsBudget,pixelRatio} from '../profile.js';
import {createOptics} from '../optics.js';

import * as course from './course.js';
import {sample,bank,gates} from './course.js';
import {createOrbitalKit} from './kit.js';
import {createStation} from './station.js';
import {orbitalPanel} from './instruments.js';
import {orbitSky} from './space.js';

const {sin,cos,max}=Math;
const {clamp}=T.MathUtils;
const V=(...p)=>new T.Vector3(...p);
const up=V(0,1,0);
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc];

export function createOrbitCar(scene,id,settings){
  const player=id===0,primary=player?getLivery(settings.livery).primary:colors[id];
  const model=createCar(primary,player,id,settings.chassis,settings.livery,'orbit');

  const pose=createOrbitalKit(model,primary);
  const helmet=player?createHelmet(settings.livery,true):model.userData.driver;
  if(player)model.add(helmet);
  const contacts=[];
  model.traverse(o=>{if(o.renderOrder===-1)contacts.push(o)});
  const chassisAttitude=new T.Euler(0,0,0,'YXZ'),local=new T.Quaternion();
  const travel=[0,0,0,0],rolling={};

  function update(c,dt,t,cockpit){
    const {x,z,yaw,curvature}=sample(c.s),tilt=bank(c.s);
    const lateral=c.x*cos(tilt);
    // At rest the cambered tread extends 9 mm below the model origin.
    model.position.set(x+lateral*cos(yaw),c.y+c.ride+.009-c.x*sin(tilt),z-lateral*sin(yaw));
    const rate=c.air?0:(bank(c.s+1)-bank(c.s-1))*.5;
    if(!c.air&&(tilt||rate)){
      // The inside lane travels less far. On the changing bank it also
      // drops beneath the car. Rotate the chassis in that road plane
      // so that steering or a spin leaves the tyres on the same surface.
      const grade=Math.atan2(-c.x*rate,1-curvature*lateral);
      model.rotation.set(grade,yaw,-tilt,'YZX');
      chassisAttitude.set(c.pitch,-c.heading,c.bank);
      model.quaternion.multiply(local.setFromEuler(chassisAttitude));
    }else model.rotation.set(c.pitch,yaw-c.heading,c.bank,'YXZ');
    const spin=(c.gear===-1?-1:1)*c.speed/.36;
    rolling.omegaFL=rolling.omegaFR=rolling.omegaRL=rolling.omegaRR=spin;
    rolling.brake=c.air?0:(c.brakeLamp??c.brake);
    rolling.exhaust=c.air?0:c.exhaust;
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

export function createOrbitGraphics(canvas,settings){
  settings=drySettings(settings);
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
  function draw(dt,race,view=1,pad=null,behind=false,cutscene=null){
    behind=behind&&!photo.active&&!race.replay&&!replayOnly(view);
    glance.update(behind||photo.active||race.replay||replayOnly(view)?null:pad,dt,settings.deadzone,race);
    if(photo.active){dt=0;view=1}
    const p=race.cars[0],t=race.time-(race.countdown||0),cockpit=view===0&&!behind;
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
    cockpitAppearance(canvas,car,cockpit,settings);
    if(cockpit)wheel.userData.update(p.steer,p.speed,p.gear,p.rpm,race.lap,p,t,false,gates.length,settings.motion,settings);
    if(photo.active||view===4)frameCamera(camera,models,p,'orbit',race.cars.length);
    else if(cutscene?.kind==='intro')openingCamera(camera,car,'orbit',cutscene);
    else if(cutscene?.kind==='finish')finishCamera(camera,course,race,cutscene);
    else eventCamera('orbit',course,camera,car,p,view,t,settings,glance,behind);
    if(budget.shadow){
      const grid=budget.shadow/(2*radius),q=light.shadow.camera.quaternion;
      shadow.set(0,0,behind||replayOnly(view)||photo.active?0:-radius*.39).applyQuaternion(car.quaternion).add(car.position);
      // Anchor the shadow map to texel increments on its own axes.
      shadow.applyQuaternion(inverse.copy(q).invert()).multiplyScalar(grid).round().divideScalar(grid).applyQuaternion(q);
      light.target.position.copy(shadow);
      light.position.copy(shadow).addScaledVector(direction,169);
    }
    Object.assign(frame,{race,dt,t,cockpit,behind});
    cascades.update(budget,camera);
    renderer.shadowMap.needsUpdate=true;
    // Never blend the frame before a recovery with the new gate position.
    const cut=race.cutTime??p.resets;
    renderFrame(renderer,scene,camera,optics,dt,settings,'orbit-'+(cutscene?.kind??(behind?'rear':view))+'-'+cut,0,frame);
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
    lastView=behind?null:view;lastCut=cut;
  }
  const dispose=rendererDisposer(renderer,scene,resize,()=>{
    rear.rt.dispose();
    optics?.dispose();
    cascades.dispose();
    light.shadow.dispose();
    sky.dispose();
  });
  return {draw,resetLook:()=>glance.reset(),resize,dispose,renderer,scene,camera,
    prepare:()=>prepareCar(renderer,scene,camera,car,sky,{cascades,budget,optics})};
}
