import {photo} from '../photo.js';
import {FreeLook} from '../freeLook.js';
import {frameCamera,renderFrame} from '../photoLens.js';
import {prepareCar} from '../flight/prepare.js';
import {releaseScene} from '../sceneResources.js';
import {sunCascades} from '../cascades.js';
import * as T from 'three';
import {headMotion} from '../helmet.js';
import {createCar,createHelmet} from '../car.js';
import {createGhost} from '../lab/ghost.js';
import {getLivery} from '../constructor.js';
import {configureAir} from '../daylight.js';
import {atmosphere,rearView} from '../graphics.js';
import {graphicsBudget,pixelRatio} from '../profile.js';
import {createOptics} from '../optics.js';

import {sample,curvature,distance,landing,gates} from './course.js';
import {createDiveKit,createDiveWheel} from './kit.js';
import {canopyFilm,bowSpray} from './immersion.js';
import {createSound} from './sound.js';

const {sin,cos,abs,max}=Math;
const {clamp,smoothstep,lerp}=T.MathUtils;
const V=(...p)=>new T.Vector3(...p);
const up=V(0,1,0);
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc];

function makeCar(scene,id,settings){
  const player=id===0,primary=player?getLivery(settings.livery).primary:colors[id];
  const model=createCar(primary,player,id,settings.chassis,settings.livery,'dive');

  const pose=createDiveKit(model,primary);
  const helmet=createHelmet(player?settings.livery:0,true);
  model.add(helmet);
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

function setCamera(camera,car,p,view,t,s,glance){
  const world=(out,x,y,z)=>out.set(x,y,z).applyQuaternion(car.quaternion).add(car.position);
  const motion=s.motion??1,zoom=motion*clamp((p.speed-18)*.049,0,4.1);
  const bob=motion*(view===0 ? headMotion(p,t,s.helmet) : .0013*p.rpm*sin(t*102)+.006*p.shock*sin(t*51)+.026*p.impact*sin(t*81));
  const {yaw,pitch}=sample(p.s);
  const sealed=smoothstep(p.jets,.17,.99);
  const air=p.air?1:0;
  const seek=clamp(p.steer*.4+.039*curvature(p.s+p.speed*.36)*p.speed,-.093,.093)*(s.apex??1);
  if(view===0||view===2){
    const cockpit=view===0;
    const seat=(s.seat??0)/100,reach=(s.reach??0)/100;
    const helmet=cockpit&&s.helmet;
    if(cockpit)world(camera.position,clamp(-.004*p.latG*motion,-.02,.02),
      1.02+seat+bob+(helmet?.026:0),.30+reach+.003*p.longG*motion+(helmet?.038:0));
    else world(camera.position,0,1.85+bob,1.12);
    camera.quaternion.copy(car.quaternion);
    camera.rotateY(-seek*(1-air));
    camera.rotateX((cockpit?-.065-.66*seat+.17*reach:-.156)
      +.005*p.longG*motion-(p.air?.18*p.pitch:.37*(p.pitch-pitch)));
    // Stabilise the driver's horizon, keeping enough roll to read the bank.
    camera.rotateZ(-p.bank*(cockpit?.57:.25)+.005*p.latG*motion);
    glance.turn(camera,cockpit);
    camera.fov=(cockpit?s.fov+(helmet?3:0):68)+zoom;
  }else{
    const director=view===3;
    const heading=yaw-clamp(p.heading,-.34,.34)*(p.air?.85:.64);
    const side=V(cos(heading),0,-sin(heading)),forward=V(-sin(heading),0,-cos(heading));
    const angle=t*.57+.63;
    const lateral=director?sin(angle)*(6.15+1.2*sealed):0;

    const height=director?2.12+.77*cos(angle*.72)+sealed*.67:
      lerp(2.42,2.78,sealed)+bob+motion*.03*p.longG;
    const gap=director?(7.3+.51*sealed)*cos(angle):
      lerp(6.15,max(7.08+1.13*abs(p.bank),5.4/camera.aspect),sealed)+p.speed*.003;
    camera.position.copy(car.position).addScaledVector(side,lateral).addScaledVector(forward,-gap);
    camera.position.y+=height-gap*sin(p.pitch);
    const look=car.position.clone().addScaledVector(forward,director?.16:lerp(2.7,3.28,sealed));
    look.y+=director?.56:.89+air*.11+3.28*sin(p.pitch);
    const distance=glance.orbit(car.position,camera.position,look,up,gap);
    if(!air){
      const f=sample(p.s-distance);
      const cross=(camera.position.x-f.x)*cos(f.yaw)-(camera.position.z-f.z)*sin(f.yaw);
      const edge=director?8.4:9.27;
      camera.position.addScaledVector(V(cos(f.yaw),0,-sin(f.yaw)),clamp(cross,-edge,edge)-cross);
      camera.position.y=max(camera.position.y,1.85+f.y);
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
    camera.fov=director?44+4*sealed:lerp(52,48,sealed)+zoom;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}


export function createDiveGraphics(canvas,settings){
  const night=!!settings.wet;
  settings={...settings,wet:false,dirt:false};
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
  const entries=[],models=[];
  function appendCar(){
    const entry=makeCar(scene,entries.length,settings);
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
        const visibility=p.depth>4?172:490;
        entry.model.visible=c.finishTime==null&&d<visibility*visibility&&!(d<33&&(c.ghost||p.ghost));
      }
    }

    const g=race.ghostCar;
    ghostHeight=g?.y??0;
    ghost.update(g&&{s:g.s,x:g.x,yaw:g.heading||0,roll:g.bank||0,pitch:g.pitch||0,
      steer:g.steer||0,chassis:settings.chassis,alpha:g.alpha??.62});
    wheel.visible=cockpit;
    if(car.userData.haloPost)car.userData.haloPost.opacity=cockpit?[.17,1,0][settings.halo]:1;
    if(cockpit)wheel.userData.update(p.steer,Math.round(p.speed*3.6),p.gear,p.rpm,race.lap,p,t,false,gates.length,settings.motion);
    if(photo.active||view===4)frameCamera(camera,models,p,'dive');
    else setCamera(camera,car,p,view,t,settings,glance);
    if(budget.shadow){
      const grid=budget.shadow/(2*radius),q=light.shadow.camera.quaternion;
      shadow.set(0,0,view>=3||photo.active?0:-radius*.39).applyQuaternion(car.quaternion).add(car.position);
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
    Object.assign(frame,{race:presentation,dt,t,cockpit});
    cascades.update(budget,camera);
    renderer.shadowMap.needsUpdate=true;
    renderFrame(renderer,scene,camera,optics,dt,settings,'dive-'+view+'-'+(race.cutTime??p.resets),0,frame);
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
    lastView=view;
  }
  function dispose(){
    removeEventListener('resize',resize);
    film.dispose();
    sound.dispose();
    rear.rt.dispose();
    cascades.dispose();
    light.shadow.dispose();
    scene.environment?.dispose();
    releaseScene(scene);
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return {draw,resize,dispose,renderer,scene,camera,
    prepare:()=>prepareCar(renderer,scene,camera,car,sky,{cascades,budget,optics})};
}
