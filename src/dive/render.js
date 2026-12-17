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
import {createGhost} from '../lab/ghost.js';
import {getLivery} from '../constructor.js';
import {configureAir} from '../daylight.js';
import {atmosphere,rearView} from '../graphics.js';
import {graphicsBudget,pixelRatio} from '../profile.js';
import {createOptics} from '../optics.js';

import * as course from './course.js';
import {sample,distance,landing,gates} from './course.js';
import {createDiveKit,createDiveWheel} from './kit.js';
import {canopyFilm,bowSpray,prepareCrossing} from './immersion.js';
import {createSound} from './sound.js';

const {sin,cos,max}=Math;
const {clamp,smoothstep}=T.MathUtils;
const V=(...p)=>new T.Vector3(...p);
const up=V(0,1,0);
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc];

function makeCar(scene,id,settings,wakes){
  const player=id===0,primary=player?getLivery(settings.livery).primary:colors[id];
  const model=createCar(primary,player,id,settings.chassis,settings.livery,'dive');

  const pose=createDiveKit(model,primary,wakes);
  const helmet=player?createHelmet(settings.livery,true):model.userData.driver;
  if(player)model.add(helmet);
  const contacts=[];
  model.traverse(o=>{if(o.renderOrder===-1)contacts.push(o)});
  const travel=[0,0,0,0],rolling={};

  function update(c,dt,t,cockpit){
    const {x,z,yaw,pitch}=sample(c.s);
    const lateral=c.x;
    model.position.set(x+lateral*cos(yaw),c.y+c.ride+.017,z-lateral*sin(yaw));
    model.rotation.set(c.pitch,yaw-c.heading,c.bank,'YXZ');
    const spin=c.wheelOmega;
    rolling.omegaFL=rolling.omegaFR=rolling.omegaRL=rolling.omegaRR=spin;
    rolling.brake=c.air?0:(c.brakeLamp??c.brake);
    rolling.exhaust=c.air?0:c.exhaust;
    // Keep tyre contact planted through suspension dive, roll and touchdown.
    for(let j=0;j<4;j++)travel[j]=c.air?-.03:clamp(
      -c.ride+(j<2?-1.63:1.855)*(c.pitch-pitch)+(j%2?-.815:.815)*c.bank,-.062,.062);
    model.userData.update(c.steer,c.spin,t,rolling,travel,settings.quality&&!photo.active?settings.blur:0);
    for(const o of contacts)o.visible=!c.air;
    pose(c,t);
    helmet.visible=!cockpit;
    helmet.userData.update(c,dt);
  }
  scene.add(model);
  return {model,update};
}

export function createDiveGraphics(canvas,settings){
  const night=!!settings.wet;
  settings=drySettings(settings);
  const {quality}=settings,budget=graphicsBudget(settings);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.065,4300);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.info.autoReset=false;
  const sky=atmosphere(scene,renderer,'summit'),{light}=sky;
  configureAir(scene,settings,0);
  sky.direction.set(-.55,.34,-.71).normalize();
  sky.switchSky(night);
  const direction=night?V(-.3,1,-.45).normalize():sky.direction;
  const cascades=sunCascades(scene,light);
  const detail=settings.preset===8?4:quality;
  const sound=createSound(scene,night,quality,sky,detail,budget.reflection);
  const film=canopyFilm(renderer,sound.grain),spray=bowSpray(scene,sky.wind,detail);
  renderer.shadowMap.enabled=budget.shadow>0;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const radius=budget.radius;
  light.shadow.mapSize.set(budget.shadow,budget.shadow);
  Object.assign(light.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
  light.shadow.camera.updateProjectionMatrix();

  const ghost=createGhost(scene,{sample(s){
    const f=sample(s);
    return {pos:V(f.x,ghostHeight,f.z),right:V(cos(f.yaw),0,-sin(f.yaw)),
      forward:V(-sin(f.yaw),0,-cos(f.yaw)),up};
  }});
  let ghostHeight=0;
  const presentation={surface:{weather:false,damp:0,rain:0}};
  const optics=quality?createOptics(renderer):null;
  const entries=[],models=[],wakes=new Map();
  function appendCar(){
    const entry=makeCar(scene,entries.length,settings,wakes);
    entries.push(entry);models.push(entry.model);
  }
  appendCar();
  const car=models[0],wheel=createDiveWheel(settings.livery),rear=rearView(car);
  car.add(wheel);
  rear.rt.setSize(budget.mirrorWidth,budget.mirrorWidth/5);
  const glance=new FreeLook();
  let mirror=0,lastView;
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
        const visibility=p.depth>4?172:490;
        entry.model.visible=c.finishTime==null&&d<visibility*visibility&&!(d<33&&(c.ghost||p.ghost));
      }
    }

    const g=race.ghostCar;
    ghostHeight=g?.y??0;
    ghost.update(g&&{s:g.s,x:g.x,yaw:g.heading||0,roll:g.bank||0,pitch:g.pitch||0,
      steer:g.steer||0,chassis:settings.chassis,alpha:g.alpha??.62});
    wheel.visible=cockpit;
    cockpitAppearance(canvas,car,cockpit,settings);
    if(cockpit)wheel.userData.update(p.steer,p.speed,p.gear,p.rpm,race.lap,p,t,false,gates.length,settings.motion,settings);
    if(photo.active||view===4)frameCamera(camera,models,p,'dive',race.cars.length);
    else if(cutscene?.kind==='intro')openingCamera(camera,car,'dive',cutscene);
    else if(cutscene?.kind==='finish')finishCamera(camera,course,race,cutscene);
    else eventCamera('dive',course,camera,car,p,view,t,settings,glance,behind);
    if(budget.shadow){
      const grid=budget.shadow/(2*radius),q=light.shadow.camera.quaternion;
      shadow.set(0,0,behind||replayOnly(view)||photo.active?0:-radius*.39).applyQuaternion(car.quaternion).add(car.position);
      // Anchor the shadow map to texel increments on its own axes.
      shadow.applyQuaternion(inverse.copy(q).invert()).multiplyScalar(grid).round().divideScalar(grid).applyQuaternion(q);
      light.target.position.copy(shadow);
      light.position.copy(shadow).addScaledVector(direction,169);
    }
    sky.wind.value=t;
    sound(t,camera,models,race.cars);
    spray(models,race.cars);
    sound.reflect(renderer,camera);
    // Feed only water emerging from the canopy to the existing visor
    // simulation. The aurora setting never implies rainfall on this course.
    const s=distance(p.s)-landing;
    presentation.cars=race.cars;presentation.time=race.time;
    presentation.surface.weather=s>0&&s<260&&camera.position.y>-.3;
    presentation.surface.rain=1-smoothstep(camera.position.y,.1,3.45);
    Object.assign(frame,{race:presentation,dt,t,cockpit,behind});
    cascades.update(budget,camera);
    renderer.shadowMap.needsUpdate=true;
    renderFrame(renderer,scene,camera,optics,dt,settings,'dive-'+(cutscene?.kind??(behind?'rear':view))+'-'+(race.cutTime??p.resets),0,frame);
    if(cockpit){
      film.draw(t,p,camera.position.y);
      if(view!==lastView)mirror=0;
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
    lastView=behind?null:view;
  }
  async function prepare({traffic=false}={}){
    await prepareCar(renderer,scene,camera,car,sky,{cascades,budget,optics});
    if(renderer.getContext().isContextLost())return;
    sound.prepareReflection(renderer);
    // A seat change can happen on the slipway itself. Use the first
    // actual traffic car for the Low mirror, including on Chase starts.
    if(!optics&&traffic&&models.length===1)appendCar();
    prepareCrossing(renderer,scene,camera,{
      ocean:sound.ocean,spray:spray.first,wakes:car.getObjectsByProperty('name','Waterjet wake'),
      optics,film,cockpit:settings.view===0,mirror:rear.rt,rival:models[1]
    });
  }
  const dispose=rendererDisposer(renderer,scene,resize,()=>{
    film.dispose();
    sound.dispose();
    rear.rt.dispose();
    optics?.dispose();
    cascades.dispose();
    sky.dispose();
  });
  return {draw,resetLook:()=>glance.reset(),resize,dispose,renderer,scene,camera,prepare};
}
