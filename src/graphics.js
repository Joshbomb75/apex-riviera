import {createOptics} from './optics.js';
import {createReflection} from './reflection.js';
import {createRain} from './rain.js';
import {createCelebration} from './finish.js';
import {shot} from './film.js';
import * as T from 'three';
import { createCar, createHelmet } from './car.js';
import { createWheel } from './wheel.js';
import { createTrack } from './track.js';
import { buildScenery } from './scenery.js';

const V=T.Vector3, Y=new V(0,1,0);
const SUN = new V(-.52,.36,-.78).normalize();
const NIGHT = new V(-.35,1,.24).normalize();
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc,0xb254ff,0xfe2862];
const clamp=T.MathUtils.clamp;
const damp=T.MathUtils.damp;
const MAX_DIST=4500;

function atmosphere(scene,renderer){
  scene.fog=new T.FogExp2(0xffebd6,.00115);
  // Infinite, hazy afternoon sky with a fine layer of cirrus and a lower cloud bank.
  const sky=new T.Mesh(new T.SphereGeometry(1,36,24), new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{sun:{value:SUN},night:{value:false},bake:{value:false}},
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform vec3 sun;
      uniform bool night,bake;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      float fbm(vec2 p){
        float n=0.;
        float a=.5;
        for(int i=0;i<6;i++){
          n+=a*noise(p);
          p=mat2(1.62,1.23,-1.23,1.62)*p+34.61;
          a*=.5;
        }
        return n;
      }
      void main(){
        vec3 d=normalize(dir);
        float y=max(.0,d.y);
        float mu=max(0.,dot(d,sun));
        float dist=length(d-sun);
        vec3 sunlight=vec3(1.,.69,.35);
        vec3 zenith=vec3(.055,.245,.55);
        vec3 horizon=mix(vec3(.86,.96,1.08),vec3(1.5,.91,.53),pow(mu,3.));
        vec3 c=mix(zenith,horizon,exp(-5.8*y));
        vec2 p=d.xz/(y+.032);
        float wisps=fbm(p*vec2(1.9,7.)+17.1);
        c+=smoothstep(.54,.95,wisps)*vec3(.46,.42,.38)*smoothstep(.14,.6,y);
        float n=fbm(p*1.5);
        float cloud=smoothstep(.515,.73,n)*smoothstep(.015,.15,y)*(1.-smoothstep(.32,.72,y));
        c=mix(c,mix(vec3(1.45,1.34,1.18),vec3(.53,.59,.73),smoothstep(.59,.89,n)),cloud);
        c+=sunlight*(.12*pow(mu,4.)+.047/(.007+dist*dist)+8.*exp(-dist*38.)+42.*(1.-smoothstep(.012,.016,dist)));
        c=mix(vec3(.14,.16,.19),c,smoothstep(-.16,.02,d.y));
        if(night){
          // Cloud cover in the warm city glow under a cooler upper layer.
          float haze=exp(-4.8*y);
          c=mix(vec3(.002,.004,.014),vec3(.021,.038,.073),haze);
          c+=vec3(.022,.02,.024)*(smoothstep(.36,.64,n)+.25*wisps)*haze;
          c+=vec3(.02,.012,.01)*exp(-19.*y);
          if(bake){
            // HDR strips land on curved paint, mirroring the lighting rigs.
            float side=abs(d.x);
            float box=(1.-smoothstep(.065,.085,abs(side-.56)))*
                       (1.-smoothstep(.04,.27,abs(d.y-.765)));
            float rail=(1.-smoothstep(.018,.041,abs(d.y-.21)))*smoothstep(.45,.98,side);
            c+=vec3(.8,.92,1.)*(box*18.+rail*3.6);
            c+=vec3(1.,.84,.64)*smoothstep(.95,.99,abs(d.z))*2.5;
          }
        }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false;
  sky.renderOrder=900;
  scene.add(sky);
  // Bake the very same sky into the roughness mip chain for the car paint.
  const pmrem=new T.PMREMGenerator(renderer);
  const probe=new T.Scene();
  probe.add(sky.clone());
  const skyU=sky.material.uniforms;
  const maps=new Map();
  const hemi=new T.HemisphereLight();
  const lamps=[new T.PointLight(),new T.PointLight()];
  scene.add(hemi,...lamps);
  const light=new T.DirectionalLight(0xffe1ba,3.1);
  light.castShadow=true;
  Object.assign(light.shadow.camera,{left:-64,right:64,top:64,bottom:-64,near:1,far:330});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias=.018;
  light.shadow.bias=-.000095;
  light.shadow.radius=2;
  scene.add(light,light.target);
  function switchSky(wet){
    skyU.night.value=wet;
    if(!maps.has(wet)){
      skyU.bake.value=true;
      maps.set(wet,pmrem.fromScene(probe,.015,.1,100));
      skyU.bake.value=false;
      if(maps.size===2)pmrem.dispose();
    }
    scene.environment=maps.get(wet).texture;
    scene.environmentIntensity=wet?.96:.59;
    scene.environmentRotation.y=0;
    scene.fog.color.set(wet?0x172744:0xffebd6);
    scene.fog.density=wet?.0023:.00115;
    hemi.color.set(wet?0xc1d6f1:0xd9ebff);
    hemi.groundColor.set(wet?0x66748c:0xb3948c);
    hemi.intensity=wet?1.28:1.65;
    light.color.set(wet?0xd8e7ff:0xffe1ba);
    light.intensity=wet?1.78:3.1;
    for(const lamp of lamps){
      lamp.color.set(0xf4f8ff);
      lamp.distance=23;
      lamp.intensity=wet?105:0;
    }
  }
  function lightCar(p,track){
    // Crossfade between nearby paired light banks, anchored to the circuit.
    const period=track.lampSpacing;
    const j=Math.round((p.s-track.lampOffset)/period);
    const s=j*period+track.lampOffset;
    const {pos,up,right,forward}=track.sample(s);
    scene.environmentRotation.y=Math.atan2(-forward.x,-forward.z);
    const weight=.14+.86*Math.cos((p.s-s)*Math.PI/period)**2;
    for(let i=0;i<2;i++){
      const lamp=lamps[i];
      lamp.position.copy(pos).addScaledVector(up,8.6).addScaledVector(right,i?5.35:-5.35);
      lamp.intensity=weight*118;
    }
  }
  return {light,lightCar,switchSky};
}

function rearView(car){
  // A single wide rear camera. Each wing mirror samples its own overlapping
  // half of the image, so a rival directly behind is visible in both.
  const camera=new T.PerspectiveCamera(19,5,.25,280);
  const rt=new T.WebGLRenderTarget(720,144);
  rt.texture.colorSpace=T.SRGBColorSpace;
  car.userData.mirrors.forEach((mat,i)=>{
    mat.map=rt.texture;
    mat.color.setScalar(.82);
    mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
        'diffuseColor *= texture2D(map,vec2('+(i?'0.58':'1.0')+'-vMapUv.x*.58,vMapUv.y));');
    };
    mat.customProgramCacheKey=()=> 'mirror-'+i;
  });
  return {rt,camera};
}

export function createGraphics(canvas,settings){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(63,1,.064,MAX_DIST);
  const {light:sun,lightCar,switchSky}=atmosphere(scene,renderer);
  const track=createTrack(scene);
  const waves=buildScenery(scene,track);
  const reflect=createReflection(renderer,scene,track);
  const optics=createOptics(renderer);
  const rain=createRain(scene);
  const celebration=createCelebration(scene);
  const models=colors.map((color,i)=>createCar(color,i===0,i));
  scene.add(...models);
  const car=models[0], wheel=createWheel();
  car.add(wheel);
  const rear=rearView(car);
  const axis=new T.Matrix4(), pos=new V(), look=new V(), target=new V();
  let wasMenu=false,mirrorTime=0,headRoll=0,longG=0,latG=0,camAngle=0,signal=0;
  // A helmet is only visible when looking at the car from outside.
  const helmet=createHelmet();
  car.add(helmet);
  let wet=null,avoidance=0;
  const updateSettings=()=>{
    if(wet!==settings.wet){
      wet=settings.wet;
      switchSky(wet);
      track.setWet(wet);
      models.forEach(c=>c.userData.setWet(wet));
      mirrorTime=0;
    }
    const {quality}=settings;
    const pixels=[1350,1920,2560,4096][quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,pixels/innerWidth));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.shadowMap.enabled=quality>0;
    const resolution=[1024,1536,3072,4096][quality];
    if(sun.shadow.mapSize.x!==resolution){
      sun.shadow.map?.dispose();
      sun.shadow.map=null;
      sun.shadow.mapSize.set(resolution,resolution);
    }
    renderer.shadowMap.needsUpdate=true;
    reflect.resize(wet?quality:0,canvas.width,canvas.height);
    optics?.resize(quality,canvas.width,canvas.height);
    rear.rt.setSize(quality>=2?720:480,quality>=2?144:96);
  };
  updateSettings();
  addEventListener('resize',updateSettings);
  function draw(dt,t,race,lap,menu,behind,film=null){
    waves(t,wet);
    celebration(film);
    const movingCam=film?.view===-1;
    const view=film?.view??settings.view;
    const {quality}=settings;
    const p=race.cars[0],speed=p.speed;
    models.forEach((m,i)=>{
      const c=race.cars[i];
      m.visible=!!c && (!menu || !i);
      if(!m.visible) return;
      const f=track.sample(c.s);
      m.position.copy(f.pos).addScaledVector(f.right,c.x).addScaledVector(f.up,.014+.007*c.curb*Math.sin(c.s*6));
      axis.makeBasis(f.right,f.up,f.forward.negate());
      m.setRotationFromMatrix(axis);
      m.rotateY(-c.yaw);
      m.userData.update(c.steer,c.spin,t);
    });
    const cockpit=!menu&&view===0&&!behind;
    wheel.visible=cockpit;
    helmet.visible=!cockpit;
    if(car.userData.haloPost)car.userData.haloPost.opacity=cockpit?[.17,1,0][settings.halo]:1;
    if(cockpit)wheel.userData.update(p.steer,Math.round(speed*3.6),p.gear,p.rpm,lap);
    const world=(v,x,y,z)=>v.set(x,y,z).applyQuaternion(car.quaternion).add(car.position);
    const fov=(angle)=>{
      camera.fov=angle;
      camera.updateProjectionMatrix();
    };
    camera.up.copy(Y).applyQuaternion(car.quaternion);
    if(menu){
      const a=t*.19;
      world(camera.position,5.03+.53*Math.sin(a),1.17+.29*Math.sin(.8*a),-6.27+.3*Math.cos(a));
      world(look,.91,.64,.58);
      camera.lookAt(look);
      fov(Math.max(37,2*Math.atan(.60/camera.aspect)*180/Math.PI));
      headRoll=longG=latG=camAngle=signal=0;
    } else if(view===4){
      // Cameras are anchored above the outside wall of each short section.
      // Use a shorter lens as the car crosses beneath the camera.
      const post=(Math.floor((p.s+18)/54)+.39)*54;
      const f=track.sample(post);
      const side=Math.abs(track.curvature(post))>.001?-Math.sign(track.curvature(post)):Math.sign(Math.cos(post));
      camera.position.copy(f.pos).addScaledVector(f.up,4.48).addScaledVector(f.right,side*8.44);
      world(look,0,.66,-.5);
      camera.up.copy(Y);
      camera.lookAt(look);
      fov(clamp(13+266/(camera.position.distanceTo(look)+1),18,64));
    } else if(movingCam){
      let [x,y,z,aimX,aimY,aimZ,angle]=shot(film.kind,film.time);
      if(film.kind!=='intro'){
        // Keep the lens on the track side of the barriers, even on exits,
        // and lift it above traffic that would pass through the camera.
        world(camera.position,x,y,z);
        const ref=track.sample(p.s-z);
        const offset=ref.right.dot(pos.subVectors(camera.position,ref.pos));
        camera.position.addScaledVector(ref.right,clamp(offset,-8.19,8.19)-offset);
        const rise=ref.up.dot(pos.subVectors(camera.position,ref.pos));
        const local=pos.subVectors(camera.position,car.position).applyQuaternion(car.quaternion.clone().invert());
        const overCar=clamp(2.32-Math.abs(local.x),0,1)*clamp(3.36-Math.abs(local.z),0,1);
        let height=Math.max(.39,overCar*1.95);
        for(let i=1;i<models.length;i++)if(models[i].visible){
          const dist=pos.subVectors(models[i].position,camera.position);
          const gap=Math.abs(ref.right.dot(dist)),length=Math.abs(ref.forward.dot(dist));
          const proximity=clamp(2.45-gap,0,1)*clamp(4.9-length,0,1);
          height=Math.max(height,1.85*proximity);
        }
        avoidance=Math.max(height-rise,damp(avoidance,0,5,dt));
        camera.position.addScaledVector(ref.up,avoidance);
      }else{
        avoidance=0;
        world(camera.position,x,y,z);
      }
      world(look,aimX,aimY,aimZ);
      camera.lookAt(look);
      camera.rotateZ(film.kind==='intro'?.084*Math.sin(film.time*.94):.016*Math.sin(film.time*.9));
      fov(angle);
    } else {
      latG=damp(latG,clamp(p.latG,-5,5),9,dt);
      longG=damp(longG,clamp(p.longG,-5,3),9,dt);
      camAngle=damp(camAngle,clamp(p.steer*.66,-.092,.092),8,dt);
      headRoll=damp(headRoll,latG*.006,8,dt);
      signal=damp(signal,p.impact,24,dt);
      const bob=settings.motion*(.0019*Math.sin(p.spin*2)*speed/80+.009*Math.sin(p.s*4.7)*p.curb+.029*signal*Math.sin(t*81));
      const zoom=settings.motion*clamp((speed-18)*.048,0,4);
      if(behind){
        world(camera.position,0,1.18,2.82);
        world(look,0,1.1,6);
        camera.lookAt(look);
        fov(62);
      } else if(cockpit){
        world(camera.position,-latG*.008*settings.motion,1.02+bob,.30+longG*.009*settings.motion);
        camera.quaternion.copy(car.quaternion);
        camera.rotateY(-camAngle);
        camera.rotateX(-.065+longG*.005*settings.motion);
        camera.rotateZ(headRoll*settings.motion);
        fov(settings.fov+zoom);
      } else if(view===1||view===3){
        const low=view===1;
        const load=latG*settings.motion;
        const fore=longG*settings.motion;
        // Chase view lags behind the turn without swinging into the barriers.
        const gap=low?4.67+speed*.003+.09*fore:6.5+.005*speed;
        world(camera.position,clamp(-load*.19,-.72,.72),low?1.42+.055*fore+2*bob:2.12+.08*fore+2*bob,gap);
        const ref=track.sample(p.s-gap);
        const offset=ref.right.dot(pos.subVectors(camera.position,ref.pos));
        camera.position.addScaledVector(ref.right,clamp(offset,-8.25,8.25)-offset);
        world(look,0,low?.77:.79,low?-.55:-3.7);
        camera.lookAt(look);
        camera.rotateZ(-.006*load);
        fov((low?54:57)+zoom*1.6);
      } else {
        world(camera.position,0,1.50+bob,.77);
        camera.quaternion.copy(car.quaternion);
        camera.rotateX(-.135);
        fov(68+zoom);
      }
    }
    world(target,0,0,menu?0:-34);
    // Snap the shadow volume to shadow texels to avoid moving edge shimmer.
    const grid=sun.shadow.mapSize.x/128;
    const lightRotation=sun.shadow.camera.quaternion;
    pos.copy(target).applyQuaternion(lightRotation.clone().invert()).multiplyScalar(grid).round().divideScalar(grid).applyQuaternion(lightRotation);
    sun.target.position.copy(pos);
    sun.position.copy(pos).addScaledVector(wet?NIGHT:SUN,170);
    if(!wasMenu||!menu) renderer.shadowMap.needsUpdate=true;
    wasMenu=menu;
    camera.updateMatrixWorld();
    if(wet){
      lightCar(p,track);
      rain.visible=false;
      reflect.render(camera,p.s,quality);
      rain.update({dt,t,camera,models,race,quality,cockpit,menu,behind});
      rain.visible=true;
    }
    const tag=menu?'home':behind?'rear':(film?.kind||'drive')+view;
    if(optics&&quality>0)optics.render(scene,camera,dt,settings,tag,cockpit?2.4:view===3?5.9:4.4);
    else renderer.render(scene,camera);
    rain.visible=false;
    track.setReflection(null);
    // Refresh after the main pass so the moving player always casts a shadow.
    mirrorTime-=dt;
    if((cockpit||menu)&&mirrorTime<=0){
      mirrorTime=menu?1:1/[8,15,25,40][settings.quality];
      car.visible=false;
      world(rear.camera.position,0,1.06,.1);
      rear.camera.up.copy(camera.up);
      rear.camera.lookAt(world(look,0,.86,5));
      renderer.setRenderTarget(rear.rt);
      renderer.render(scene,rear.camera);
      renderer.setRenderTarget(null);
      car.visible=true;
    }
  }
  return {renderer,track,draw,updateSettings,scene,camera};
}
