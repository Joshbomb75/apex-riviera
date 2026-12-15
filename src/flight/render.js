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
import {getChassis,getLivery} from '../constructor.js';
import {configureAir} from '../daylight.js';
import {atmosphere,rearView} from '../graphics.js';
import {graphicsBudget,pixelRatio} from '../profile.js';
import {createOptics} from '../optics.js';
import {createRain} from '../rain.js';
import {createReflection} from '../reflection.js';
import {flightCourse} from './course.js';
import {createFjord} from './fjord.js';
import {createWings} from './wings.js';
import {createCanyon} from './canyon.js';
import {buildCircuit} from './road.js';
import {cloudBank} from './clouds.js';
import {contactEffects} from './contact.js';

const {sin,cos,abs,max}=Math;
const {clamp,smoothstep,lerp}=T.MathUtils;
const V=(...p)=>new T.Vector3(...p);
const up=V(0,1,0);
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc];

function makeCar(scene,id,settings,{sample,rampAngle}){
  const player=id===0,primary=player?getLivery(settings.livery).primary:colors[id];
  const model=createCar(primary,player,id,settings.chassis,settings.livery,'flight');
  model.userData.setWet(settings.wet);
  const pose=createWings(model,{body:model,
    color:'#'+new T.Color(primary).getHexString(),
    number:model.name.split('#').pop(),model:getChassis(settings.chassis).code,
    scale:player&&settings.quality>1?1:player?.5:.25
  });
  const helmet=createHelmet(player?settings.livery:0);
  model.add(helmet);
  const contacts=[];
  model.traverse(o=>{if(o.renderOrder===-1)contacts.push(o)});
  const travel=[0,0,0,0],rolling={};
  let open=false;
  function update(c,dt,t,cockpit){
    const {x,z,yaw}=sample(c.s);
    model.position.set(x+c.x*cos(yaw),c.y+c.ride+.011,z-c.x*sin(yaw));
    model.rotation.set(c.pitch,yaw-c.heading,c.bank,'YXZ');
    const spin=(c.gear===-1?-1:1)*c.speed/.36;
    rolling.omegaFL=rolling.omegaFR=rolling.omegaRL=rolling.omegaRR=spin;
    // Keep tyre contact planted through suspension dive, roll and touchdown.
    const grade=rampAngle(c.s);
    for(let j=0;j<4;j++)travel[j]=c.air?-.03:clamp(
      -c.ride+(j<2?-1.63:1.855)*(c.pitch-grade)+(j%2?-.815:.815)*c.bank,-.062,.062);
    model.userData.update(c.steer,c.spin,t,rolling,travel,settings.quality&&!photo.active?settings.blur:0);
    for(const o of contacts)o.visible=!c.air;
    if(c.deploy||open)pose(c.deploy,c.bank,t,c);
    open=c.deploy>0;
    helmet.visible=!cockpit;
    helmet.userData.update(c,dt);
  }
  scene.add(model);
  return {model,update};
}

function setCamera(camera,car,p,view,t,s,{sample,curvature},glance){
  const world=(out,x,y,z)=>out.set(x,y,z).applyQuaternion(car.quaternion).add(car.position);
  const motion=s.motion??1,zoom=motion*clamp((p.speed-18)*.049,0,4.1);
  const bob=motion*(view===0 ? headMotion(p,t,s.helmet) : .0013*p.rpm*sin(t*102)+.006*p.shock*sin(t*51)+.026*p.impact*sin(t*81));
  const {yaw}=sample(p.s);
  const inFlight=smoothstep(p.deploy,.17,.99);
  const air=p.air?smoothstep(p.y,.01,4):0;
  const seek=clamp(p.steer*.4+.039*curvature(p.s+p.speed*.36)*p.speed,-.093,.093)*(s.apex??1);
  if(view===0||view===2){
    const cockpit=view===0;
    const seat=(s.seat??0)/100,reach=(s.reach??0)/100;
    const helmet=cockpit&&s.helmet;
    if(cockpit)world(camera.position,clamp(-.004*p.latG*motion,-.02,.02),
      1.02+seat+bob+(helmet?.026:0),.30+reach+.003*p.longG*motion+(helmet?.038:0));
    else world(camera.position,0,1.54+bob,.78);
    camera.quaternion.copy(car.quaternion);
    camera.rotateY(-seek*(1-air));
    camera.rotateX((cockpit?-.065-.66*seat+.17*reach:-.129)
      +.005*p.longG*motion-(p.air?.55*p.alpha:.37*p.pitch));
    // Stabilise the driver's horizon, keeping enough roll to read the bank.
    camera.rotateZ(-p.bank*(cockpit?.57:.25)+.005*p.latG*motion);
    glance.turn(camera,cockpit);
    camera.fov=(cockpit?s.fov+(helmet?3:0):68)+zoom;
  }else{
    const director=view===3;
    const heading=yaw-clamp(p.heading,-.34,.34)*(p.air?.85:.64);
    const side=V(cos(heading),0,-sin(heading)),forward=V(-sin(heading),0,-cos(heading));
    const angle=t*.57+.63;
    const lateral=director?sin(angle)*(6.15+4.1*inFlight):0;
    // Extend the chase boom as the panels unfold. On narrow screens keep
    // both wing tips in frame without changing the vertical cockpit FOV.
    const height=director?2.52+1.08*cos(angle*.72)+inFlight*1.53:
      lerp(2.26,4.36,inFlight)+bob+motion*.03*p.longG;
    const gap=director?(7.85+3.12*inFlight)*cos(angle):
      lerp(6.28,max(10.59+1.77*abs(p.bank),13.1/camera.aspect),inFlight)+p.speed*.003;
    camera.position.copy(car.position).addScaledVector(side,lateral).addScaledVector(forward,-gap);
    camera.position.y+=height;
    const look=car.position.clone().addScaledVector(forward,director?.16:lerp(2.7,3.46,inFlight));
    look.y+=director?.56:.89+air*(.28+1.5*p.climb);
    const distance=glance.orbit(car.position,camera.position,look,up,gap);
    if(!air){
      const f=sample(p.s-distance);
      const cross=(camera.position.x-f.x)*cos(f.yaw)-(camera.position.z-f.z)*sin(f.yaw);
      const edge=director?8.4:9.27;
      camera.position.addScaledVector(V(cos(f.yaw),0,-sin(f.yaw)),clamp(cross,-edge,edge)-cross);
      camera.position.y=max(camera.position.y,1.85);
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
    camera.fov=director?45+11*inFlight:lerp(54,49,inFlight)+zoom;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// A thin condensation filament behind each loaded wing tip. Integrating
// backwards along the current velocity keeps the trail anchored on a seek,
// even during an abrupt cut to another camera or into slow motion.
function wingVapour(scene,wet){
  const count=18,maxCars=5;
  const geo=new T.BufferGeometry(),tips=[];
  const positions=new T.BufferAttribute(new Float32Array(3*2*2*maxCars*count),3);
  const color=new T.BufferAttribute(new Float32Array(4*2*2*maxCars*count),4);
  geo.setAttribute('position',positions.setUsage(T.DynamicDrawUsage));
  geo.setAttribute('color',color.setUsage(T.DynamicDrawUsage));
  const indices=[];
  for(let i=0;i<maxCars*2;i++)for(let j=1;j<count;j++){
    const k=(i*count+j)*2;
    indices.push(k-2,k-1,k,k,k-1,k+1);
  }
  geo.setIndex(indices);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,
    forceSinglePass:true,depthWrite:false,blending:T.AdditiveBlending});
  const mesh=new T.Mesh(geo,material);
  mesh.name='Wingtip condensation';
  mesh.frustumCulled=false;
  scene.add(mesh);
  const point=V(),axis=V(),flow=V();
  function update(cars,t){
    let n=0;
    for(let k=0;k<cars.length;k++){
      const c=cars[k],{model,lights}=tips[k];
      if(!model.visible||!c.air||c.deploy<.92)continue;
      const load=smoothstep(c.speed,42,75)*smoothstep(c.y,.5,6)*
        (wet?.52:.39)*(.15+.88*smoothstep(c.load,.75,1.9)+.38*abs(c.bank));
      const horizontal=c.speed*cos(c.climb);
      flow.set(-horizontal*sin(c.heading),-c.vertical,horizontal*cos(c.heading));
      axis.set(0,1,0).applyQuaternion(model.quaternion);
      for(const bulb of lights){
        bulb.localToWorld(point.set(.4,0,.34));
        for(let j=0;j<count;j++){
          const u=j/(count-1),age=u*(.24+.21*load),w=.029+.21*u;
          const x=point.x+flow.x*age+.5*c.latG*9.81*age*age+u*.14*sin(27*age-t*13);
          const y=point.y+flow.y*age-u*u*.6+u*.12*cos(18*age-t*15);
          const z=point.z+flow.z*age;
          for(let side=-1;side<=1;side+=2){
            positions.setXYZ(n,x+axis.x*w*side,y+axis.y*w*side,z+axis.z*w*side);
            color.setXYZW(n++,.76,.91,1,load*(1-u)**2);
          }
        }
      }
    }
    mesh.visible=n>0;
    if(n){
      geo.setDrawRange(0,n/(2*count)*(count-1)*6);
      positions.needsUpdate=color.needsUpdate=true;
    }
  }
  function add(model){
    const lights=['Port','Starboard'].map(side=>model.getObjectByName(side+' position lights'));
    tips.push({model,lights});
  }
  return {add,update};
}

export function createFlightGraphics(canvas,settings){
  const route=flightCourse(settings.course),{distance,launch,landing}=route,fjord=route.id==='fjord';
  const {wet,quality}=settings,budget=graphicsBudget(settings);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.065,4300);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=wet?1.12:1.0;
  renderer.info.autoReset=false;
  const sky=atmosphere(scene,renderer,fjord?'summit':'dune');
  configureAir(scene,settings);
  // This vector is also used by the baked cliff occlusion and river glints.
  if(fjord)sky.direction.set(.58,.39,-.73).normalize();
  else sky.direction.set(-310,270,-430).normalize();
  sky.switchSky(wet);
  scene.fog.density=wet?.00187:.00112;
  if(fjord){
    scene.fog.color.setHex(wet?0x142a44:0xc4dfec);
    scene.fog.density=wet?.00121:.00073;
    sky.light.intensity=wet?1.18:3.51;
    scene.children.find(o=>o.isHemisphereLight).color.setHex(wet?0x7ca8d4:0xaccffa);
  }else if(!wet){
    scene.fog.color.setHex(0xf8c4a0);
    const fill=scene.children.find(o=>o.isHemisphereLight);
    fill.color.setHex(0xb8deff);fill.groundColor.setHex(0xb48065);fill.intensity=1.47;
  }
  const light=sky.light,haze=scene.fog.density;
  const direction=wet?V(-.35,1,.24).normalize():sky.direction;
  const lamps=scene.children.filter(o=>o.isPointLight);
  const cascades=sunCascades(scene,light);
  renderer.shadowMap.enabled=budget.shadow>0;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const radius=budget.radius;
  light.shadow.mapSize.set(budget.shadow,budget.shadow);
  Object.assign(light.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
  light.shadow.camera.updateProjectionMatrix();
  const terrain=fjord?createFjord(scene,route,settings):createCanyon(scene,{course:true,wet,quality});
  const track=buildCircuit(scene,settings,terrain.shade);
  const clouds=cloudBank(scene,route,settings,direction);
  const touchdown=contactEffects(scene,route,settings);
  const optics=quality?createOptics(renderer):null;
  const rain=wet?createRain(scene):null;
  const reflection=wet&&budget.reflection?createReflection(renderer,scene,track):null;
  const entries=[],models=[];
  const contrails=quality?wingVapour(scene,wet):null;
  function appendCar(){
    const entry=makeCar(scene,entries.length,settings,route);
    entries.push(entry);models.push(entry.model);
    contrails?.add(entry.model);
  }
  appendCar();
  const car=models[0],wheel=createWheel(settings.livery),rear=rearView(car);
  car.add(wheel);
  rear.rt.setSize(budget.mirrorWidth,budget.mirrorWidth/5);
  const glance=new FreeLook();
  let mirror=0,lastView,lastCut;
  const shadow=V(),aim=V(),inverse=new T.Quaternion();
  const frame={camera,models,quality,menu:false,behind:false,post:!!optics};
  const emitters=[],airborne={visible:false};
  function resize(){
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio(settings,innerWidth,innerHeight,devicePixelRatio));
    renderer.setSize(innerWidth,innerHeight,false);
    optics?.resize(quality,canvas.width,canvas.height,settings.profile5060||settings.preset===6);
    reflection?.resize(budget.reflection,canvas.width,canvas.height);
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
    sky.wind.value=t;
    contrails?.update(race.cars,t);
    terrain(t);track.setTime(t);track.gates(t);
    wheel.visible=cockpit;
    if(car.userData.haloPost)car.userData.haloPost.opacity=cockpit?[.17,1,0][settings.halo]:1;
    if(cockpit)wheel.userData.update(p.steer,Math.round(p.speed*3.6),p.gear,p.rpm,race.lap,p,t,wet,route.gates.length,settings.motion);
    if(photo.active||view===4)frameCamera(camera,models,p,'flight');
    else setCamera(camera,car,p,view,t,settings,route,glance);
    clouds(t,car);
    if(terrain.mist){
      const cover=terrain.mist(camera.position);
      scene.fog.density=haze*(1+.46*cover);
      light.intensity*=1-.134*cover;
    }
    touchdown(race,camera);
    if(budget.shadow){
      const grid=budget.shadow/(2*radius),q=light.shadow.camera.quaternion;
      shadow.set(0,0,view>=3||photo.active?0:-radius*.39).applyQuaternion(car.quaternion).add(car.position);
      // Anchor the shadow map to texel increments on its own axes.
      shadow.applyQuaternion(inverse.copy(q).invert()).multiplyScalar(grid).round().divideScalar(grid).applyQuaternion(q);
      light.target.position.copy(shadow);
      light.position.copy(shadow).addScaledVector(direction,169);
    }
    Object.assign(frame,{race,dt,t,cockpit});
    if(wet){
      sky.lightCar(p,track);
      const s=distance(p.s);
      // Taper the last light pool before takeoff and the first on return.
      const overhead=1-smoothstep(s,launch-177,launch-140)+smoothstep(s,landing+126,landing+163);
      for(const lamp of lamps)lamp.intensity*=overhead;
      if(!p.air||s>landing-42)reflection?.render(camera,p.s,quality);
      // Tyre plumes stop over open air. Rain still responds to the moving
      // camera and the visor still collects drops across the whole gorge.
      emitters.length=race.cars.length;
      for(let i=0;i<race.cars.length;i++)emitters[i]=race.cars[i].air?airborne:models[i];
      rain.update({...frame,models:emitters});
      rain.visible=true;
    }
    cascades.update(budget,camera);
    renderer.shadowMap.needsUpdate=true;
    // Never blend the frame before a recovery with the new gate position.
    const cut=race.cutTime??p.resets;
    renderFrame(renderer,scene,camera,optics,dt,settings,route.id+'-'+view+'-'+cut,0,frame);
    track.setReflection(null);
    if(rain)rain.visible=false;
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
    releaseScene(scene);
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return {draw,resize,dispose,renderer,scene,camera,prepare:()=>prepareCar(renderer,scene,camera,car,sky)};
}
