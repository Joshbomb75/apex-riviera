import {photo} from './photo.js';
import {FreeLook,apexOffset,rearCamera} from './freeLook.js';
import {frameCamera,renderFrame} from './photoLens.js';
import {menuCamera,menuTime,reducedMotion} from './menuCamera.js';
import {circuitPreview} from './circuitPreview.js';
import {garageCars,channels,paintwork} from './garage.js';
import {rendererDisposer} from './sceneResources.js';
import {cloudVolume,cloudShader,configureAir} from './daylight.js';
import {sunCascades} from './cascades.js';
import {solarDirection,sunsetPhase} from './golden.js';
import {graphicsBudget,pixelRatio} from './profile.js';
import {headMotion,headNod,impactSway} from './helmet.js';
import {HelmetMotion} from './suspension.js';
import {createOptics} from './optics.js';
import {createGhost} from './lab/ghost.js';
import {createReflection} from './reflection.js';
import {createRain} from './rain.js';
import {createCelebration} from './finish.js';
import {finishCamera} from './finishCamera.js';
import {openingCamera} from './opening.js';
import {linePaint} from './linePaint.js';
import {roadReplayCamera} from './replayCamera.js';
import * as T from 'three';
import { createCar, createHelmet } from './car.js';
import { createWheel } from './wheel.js';
import { prepareTrack } from './track.js';
import { prepareScenery } from './scenery.js';
import {loadNow,loadBetweenFrames,waitForPrograms} from './loadingSteps.js';

const V=T.Vector3, Y=new V(0,1,0);
// Keep the sun bearing consistent with the baked terrain shadows. The
// environment probe, visible sky and shadow camera share the same elevation.
const sunlight = {
  azur:   {height:.36,sky:0xbcdcff,ground:0xd6a38a,direct:0xffe1ba,fog:0xffebd6,density:.00115,power:3.1},
  summit: {height:.56,sky:0xc6dfff,ground:0x959883,direct:0xfff0d7,fog:0xd1e2f3,density:.00084,power:3.2},
  dune:   {height:.29,sky:0xc8dcff,ground:0xe6a66e,direct:0xffd496,fog:0xffddb7,density:.00098,power:3.74}
};
const NIGHT = new V(-.35,1,.24).normalize();
const colors=[0xff5d0a,0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc,0xb254ff,0xfe2862];
const clamp=T.MathUtils.clamp;
const damp=T.MathUtils.damp;
const MAX_DIST=4500;

export function atmosphere(scene,renderer,venue){
  const climate=sunlight[venue]||sunlight.azur;
  const direction=new V(-.52,climate.height,-.78).normalize();
  const solar=scene.userData.solar={sun:{value:direction},gold:{value:0},drift:{value:0}};
  scene.fog=new T.FogExp2(0xffebd6,.00115);
  // Infinite, hazy afternoon sky with a fine layer of cirrus and a lower cloud bank.
  const sky=new T.Mesh(new T.SphereGeometry(1,36,24), new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    defines:{ALPINE:venue==='summit'?1:0,DESERT:venue==='dune'?1:0},
    uniforms:{cumulus:{value:cloudVolume()},cloudSteps:{value:5},front:{value:0},wind:{value:0},...solar,night:{value:false},bake:{value:false}},
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform vec3 sun;
      uniform float wind,front,gold,drift;
      uniform bool night,bake;
      ${cloudShader}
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
        #if ALPINE
          sunlight=vec3(1.,.88,.71);
          zenith=vec3(.026,.125,.39);
          horizon=mix(vec3(.69,.84,1.1),vec3(1.14,1.14,1.12),pow(mu,3.));
        #elif DESERT
          sunlight=vec3(1.,.57,.25);
          zenith=vec3(.055,.205,.46);
          horizon=mix(vec3(1.17,.77,.5),vec3(1.88,.95,.44),pow(mu,3.));
        #endif
        vec3 c=mix(zenith,horizon,exp(-5.8*y));
        vec2 p=d.xz/(y+.032)+vec2(.0037,.0011)*wind;
        float wisps=fbm(p*vec2(1.9,7.)+17.1);
        c+=smoothstep(.54,.95,wisps)*vec3(.46,.42,.38)*smoothstep(.14,.6,y);
        float n=fbm(p*1.5);
        float cloud=smoothstep(.515,.73,n)*smoothstep(.015,.15,y)*(1.-smoothstep(.32,.72,y));
        #if ALPINE
          // Wind-stretched banks breaking above the snow line.
          float body=n+.28*(wisps-.5);
          float cap=smoothstep(.32,.45,y)*(1.-smoothstep(.48,.78,y));
          c=mix(c,vec3(1.48,1.55,1.63)-vec3(.84,.85,.8)*smoothstep(.54,.83,body),
            cap*smoothstep(.49,.69,body));
        #elif DESERT
          cloud*=.18;
          float dust=exp(-10.*y)*(.6+.44*mu);
          c+=vec3(.36,.15,.06)*dust*(.75+.5*wisps);
        #endif
        if(!night){
          // Layer the cloud tops, with sun-facing rims, self-shadow and
          // high, trailing cirrus. Keep a clear gap at the desert horizon.
          float bank=noise(p*.87+wind*.0008);
          float density=n+.19*(bank-.49)+.1*(wisps-.5);
          float top=smoothstep(.51,.655,density)*smoothstep(.04,.22,y);
          #if DESERT
            top*=.24;
          #endif
          float silver=(1.-smoothstep(.535,.69,density))*(.31+1.3*pow(mu,6.));
          vec3 cloudLight=mix(vec3(1.36,1.44,1.53),vec3(.39,.5,.68),smoothstep(.59,.82,density));
          c=mix(c,cloudLight+silver*sunlight,max(cloud,top)*(cloudSteps>0?.47:1.));
          c*=1.-.13*smoothstep(.22,.88,y)*(1.-top);
        }
        if(gold>0.){
          // High cirrus catches the light long after the undersides of
          // the lower cloud bank have fallen into blue shadow.
          float facing=pow(mu,2.);
          float glow=exp(-y*5.8);
          float red=exp(-abs(y-.114)*8.);
          vec3 blue=mix(vec3(.038,.14,.38),vec3(.064,.051,.165),gold);
          vec3 peach=mix(vec3(.55,.42,.57),vec3(1.72,.55,.15),facing);
          vec3 dusk=mix(blue,peach,glow)+vec3(.49,.09,.08)*red;
          float high=smoothstep(.473,.72,wisps)*smoothstep(.02,.43,y);
          dusk+=high*mix(vec3(.36,.18,.15),vec3(1.26,.54,.25),facing);
          float strata=fbm(p*vec2(1.31,3.45)+vec2(drift*.012,3.));
          float body=.57*n+.34*strata+.09*wisps;
          float edge=smoothstep(.504,.58,body);
          float thick=smoothstep(.53,.71,body);
          float deck=edge*smoothstep(.026,.17,y)*(1.-smoothstep(.43,.86,y));
          vec3 shade=mix(vec3(.135,.087,.152),vec3(.35,.133,.093),facing);
          vec3 rim=mix(vec3(.55,.28,.29),vec3(2.06,.84,.31),facing);
          dusk=mix(dusk,mix(rim,shade,thick),deck);
          c=mix(c,dusk,gold);
          sunlight=mix(sunlight,vec3(1.,.38,.082),gold)*mix(1.,.60,deck);
        }
        if(!night)c=cumulusLayer(c,d,mu);
        c+=sunlight*(.12*pow(mu,4.)+.047/(.007+dist*dist)+8.*exp(-dist*38.)+42.*(1.-smoothstep(.012,.016,dist)));
        if(front>0.){
          float band=smoothstep(.23,.8,n+.28*(wisps-.5));
          vec3 deck=mix(vec3(.17,.21,.27),vec3(.56,.62,.68),band+.26*mu);
          vec3 rainSky=mix(vec3(.59,.65,.72),deck,smoothstep(.004,.24,y));
          c=mix(c,rainSky,clamp(front*(1.+.54*(.5-band)*(1.-front)),0.,1.));
        }
        c=mix(vec3(.14,.16,.19),c,smoothstep(-.16,.02,d.y));
        if(night){
          // Cloud cover in the warm city glow under a cooler upper layer.
          float haze=exp(-4.8*y);
          c=mix(vec3(.002,.004,.014),vec3(.021,.038,.073),haze);
          c+=vec3(.022,.02,.024)*(smoothstep(.36,.64,n)+.25*wisps)*haze;
          c+=vec3(.02,.012,.01)*exp(-19.*y);
          // Scatter city light beneath the cloud deck. Break up the
          // underside with ridged high-frequency edges and soft amber haze.
          float rim=1.-abs(n-.52)*5.;
          float back=smoothstep(.06,.90,d.x*.6-d.z*.4);
          c+=vec3(.046,.027,.014)*haze*back*smoothstep(.08,.78,n);
          c+=vec3(.005,.008,.017)*max(0.,rim)*(.4+wisps)*smoothstep(.02,.28,y);
          c*=.83+.29*smoothstep(.27,.80,n);
          #if ALPINE
            c=mix(c,c*vec3(.5,.83,1.24),.72);
          #elif DESERT
            c+=vec3(.12,.032,.016)*haze*back;
          #endif
          if(bake){
            // HDR strips land on curved paint, mirroring the lighting rigs.
            float side=abs(d.x);
            float box=(1.-smoothstep(.064,.088,abs(side-.56)))*
                       (1.-smoothstep(.04,.27,abs(d.y-.765)));
            float rail=(1.-smoothstep(.018,.041,abs(d.y-.21)))*smoothstep(.45,.98,side);
            float stripe=.5+.5*cos(d.z*16.);
            c+=vec3(.8,.92,1.)*(box*(8.+11.*stripe)+rail*2.75);
            c+=vec3(1.,.66,.31)*smoothstep(.85,.94,side)*smoothstep(.54,.78,noise(d.xz*24.))*.94;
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
  let pmrem=new T.PMREMGenerator(renderer);
  const probe=new T.Scene();
  probe.add(sky.clone());
  function releaseProbe(){
    pmrem?.dispose();
    pmrem=null;
    // The clone shares its geometry and material with the visible sky.
    probe.clear();
  }
  const skyU=sky.material.uniforms;
  const maps=new Map();
  const hemi=new T.HemisphereLight();
  const lamps=[new T.PointLight(),new T.PointLight()];
  scene.add(hemi,...lamps);
  const light=new T.DirectionalLight(0xffe1ba,3.1);
  light.castShadow=true;
  Object.assign(light.shadow.camera,{left:-64,right:64,top:64,bottom:-64,near:1,far:330});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias=.012;
  light.shadow.bias=-.000095;
  light.shadow.radius=2;
  scene.add(light,light.target);
  scene.userData.atmosphere={light,sky:skyU,venue};
  // One filtered golden probe, rotated with the sun. The car's close
  // reflections still sample the changing skyline from the live image.
  const bakedSun=new V(),turn=new T.Quaternion();
  const duskFog=new T.Color(0xffa077),duskAir=new T.Color(0x98b5ff);
  const duskBounce=new T.Color(0xba7868),duskSun=new T.Color(0xff873e);
  function goldenSky(phase,clock){
    const gold=skyU.gold.value=.36+.64*phase;
    skyU.drift.value=clock;
    skyU.wind.value=clock*2.4;
    solarDirection(direction,phase,venue==='summit');
    scene.environmentRotation.setFromQuaternion(turn.setFromUnitVectors(bakedSun,direction),'YXZ');
    scene.environmentIntensity=.64-.19*phase;
    scene.fog.color.set(climate.fog).lerp(duskFog,gold);
    scene.fog.density=climate.density*(1+.28*phase);
    hemi.color.set(climate.sky).lerp(duskAir,gold);
    hemi.groundColor.set(climate.ground).lerp(duskBounce,gold);
    hemi.intensity=1.5-.34*phase;
    light.color.set(climate.direct).lerp(duskSun,gold);
    light.intensity=climate.power*(1.42-.57*phase);
  }
  function switchSky(wet,golden=false){
    const key=golden?'golden':!!wet;
    if(skyU.gold.value)direction.set(-.52,climate.height,-.78).normalize();
    skyU.gold.value=skyU.drift.value=skyU.wind.value=0;
    skyU.front.value=0;
    skyU.night.value=wet;
    if(golden){
      solarDirection(bakedSun,.55,venue==='summit');
      goldenSky(.55,0);
    }
    if(!maps.has(key)){
      skyU.bake.value=true;
      maps.set(key,pmrem.fromScene(probe,.015,.1,100));
      skyU.bake.value=false;
      if(maps.size===3)releaseProbe();
    }
    scene.environment=maps.get(key).texture;
    scene.environmentIntensity=wet?.96:.62;
    scene.environmentRotation.set(0,0,0,'YXZ');
    scene.fog.color.set(wet?0x172744:climate.fog);
    scene.fog.density=wet?.0023:climate.density;
    hemi.color.set(wet?0xc1d6f1:climate.sky);
    hemi.groundColor.set(wet?0x66748c:climate.ground);
    hemi.intensity=wet?1.28:1.42;
    light.color.set(wet?0xd8e7ff:climate.direct);
    light.intensity=wet?1.78:climate.power*1.18;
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
    // Move the bright bands of the environment probe continuously through
    // the painted panels and the halo as each real pair of lights passes.
    const tangent=track.sample(p.s).forward;
    const phase=(p.s-track.lampOffset)*2*Math.PI/period;
    scene.environmentRotation.y=Math.atan2(-tangent.x,-tangent.z);
    scene.environmentRotation.x=.14*Math.sin(phase);
    scene.environmentRotation.z=.055*Math.sin(phase+.46);
    scene.environmentIntensity=.92+.17*Math.cos(phase);
    const weight=.018+.982*Math.cos((p.s-s)*Math.PI/period)**2;
    for(let i=0;i<2;i++){
      const lamp=lamps[i];
      lamp.position.copy(pos).addScaledVector(up,8.6).addScaledVector(right,i?5.35:-5.35);
      lamp.intensity=weight*118;
    }
  }
  const stormFog=new T.Color(0x9daebf),stormLight=new T.Color(0xd3e2ff);
  function changingSky(weather){
    const amount=weather?.cloud||0;
    if(!skyU.front.value&&!amount)return;
    skyU.front.value=amount;
    const rain=weather?.rain||0;
    scene.fog.color.set(climate.fog).lerp(stormFog,amount);
    scene.fog.density=climate.density+amount*.0005+rain*.00145;
    scene.environmentIntensity=.62-amount*.33;
    hemi.color.set(climate.sky).lerp(stormLight,amount);
    hemi.groundColor.set(climate.ground).lerp(stormFog,amount*.3);
    hemi.intensity=1.42+.38*amount;
    light.color.set(climate.direct).lerp(stormLight,amount);
    light.intensity=climate.power*1.18*(1.-.945*amount);
  }
  function dispose(){
    releaseProbe();
    scene.environment=null;
    for(const target of maps.values())target.dispose();
    maps.clear();
    light.shadow.dispose();
  }
  return {light,lightCar,switchSky,changingSky,goldenSky,wind:skyU.wind,direction,dispose};
}

export function rearView(car){
  // A single wide rear camera. Each wing mirror samples its own overlapping
  // half of the image, so a rival directly behind is visible in both.
  const camera=new T.PerspectiveCamera(19,5,.25,280);
  const rt=new T.WebGLRenderTarget(720,144);
  rt.texture.colorSpace=T.SRGBColorSpace;
  const shake=[new T.Vector2(),new T.Vector2()];
  function bind(model){
    model.userData.mirrors.forEach((mat,i)=>mat.userData.bindGlass(rt.texture,shake[i]));
  }
  bind(car);
  function vibrate(t,p,amount){
    const drive=amount*(Math.min(1,(p.speed/73)**2)+p.shock*.72+p.impact+.12*p.rpm);
    // UV shifts keep the glass vibrating at display rate even if the
    // reflected image itself is refreshed less often.
    for(let i=0;i<2;i++){
      const phase=t*(i?91:103)+i;
      const knock=(p.thump?.[i]??0)+(p.shiftTime??0)*2;
      const flex=.002*Math.sin(phase*.61)*(p.dirtyAir??0);
      shake[i].set(.0016*Math.sin(phase*.72)+flex,.008*Math.sin(phase)+.003*Math.sin(t*144+i)+.01*knock).multiplyScalar(drive);
    }
  }
  return {rt,camera,vibrate,bind};
}

// The transforming cars can return from a look-back or a replay seek for just
// one draw. Fill the glass before the cockpit samples it. Keep the main
// shadow pass for the full car, including the driver.
export function eventMirrors(renderer,scene,car,rear,budget){
  const aim=new T.Vector3();
  let until=0,lastTime,lastCut;
  function reset(){until=0;lastTime=undefined}
  function draw(cockpit,dt,t,race,motion){
    if(!cockpit){reset();return}
    const p=race.cars[0],cut=race.cutTime??p.resets;
    if(cut!==lastCut||t<lastTime||(!dt&&t!==lastTime)||
        (race.replayEnd&&t!==lastTime)||
        (race.replay&&Math.abs(t-lastTime)>Math.max(2*dt,1/20)+1e-9))until=0;
    lastTime=t;lastCut=cut;
    rear.vibrate(t,p,motion);
    until-=dt;
    if(until>0)return;
    until=Math.max(0,until+1/budget.mirror);
    const camera=rear.camera,visible=car.visible,target=renderer.getRenderTarget();
    camera.position.set(0,1.12,.11).applyQuaternion(car.quaternion).add(car.position);
    camera.up.set(0,1,0).applyQuaternion(car.quaternion);
    camera.lookAt(aim.set(0,.86,5).applyQuaternion(car.quaternion).add(car.position));
    car.visible=false;
    try{
      renderer.setRenderTarget(rear.rt);
      renderer.render(scene,camera);
    }finally{
      car.visible=visible;
      renderer.setRenderTarget(target);
    }
  }
  return {draw,reset};
}

// Keep the fractional remainder between frames. Returning to cockpit,
// stepping paused footage or seeking must show the current rear field.
export function roadMirrorClock(){
  let until=0,mode='',last=-1;
  function reset(){until=0;mode='';last=-1}
  function due(cockpit,menu,dt,t,hz,film){
    const replay=film?.kind==='replay';
    // The final replay draw may carry the last nonzero advance into pause.
    const paused=cockpit&&replay&&film.paused;
    if(paused)dt=0;
    const next=paused?'paused':cockpit?'drive':menu?'menu':'';
    if(!next){reset();return false}
    const delta=t-last;
    if(mode!==next||delta<0||(cockpit&&!dt&&delta!==0)||
        (cockpit&&replay&&delta>Math.max(2*dt,1/20)+1e-9))until=0;
    last=t;
    mode=next;
    until-=dt;
    if(until>1e-9)return false;
    until=menu?1:Math.max(0,until+1/hz);
    return true;
  }
  return {due,reset};
}

export function createGraphics(canvas,settings,nextFrame){
  const steps=prepareGraphics(canvas,settings);
  return nextFrame?loadBetweenFrames(steps,nextFrame):loadNow(steps);
}

function* prepareGraphics(canvas,settings){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(63,1,.064,MAX_DIST);
  const sky=atmosphere(scene,renderer,settings.venue);
  const {light:sun,lightCar,switchSky,changingSky,goldenSky,wind,direction}=sky;
  yield;
  const track=yield* prepareTrack(scene,settings.venue);
  yield;
  const waves=yield* prepareScenery(scene,track);
  yield;
  // Static world geometry is baked in world space. Avoid recursively
  // rebuilding its matrices for every reflection, shadow and mirror pass.
  scene.updateMatrixWorld(true);
  const secondary=[];
  scene.traverse(obj=>{
    if(obj.userData.moving||!obj.isMesh||obj.isInstancedMesh||obj.geometry.isInstancedBufferGeometry)return;
    obj.matrixAutoUpdate=false;
    obj.matrixWorldAutoUpdate=false;
    if(!obj.frustumCulled||obj.geometry.attributes.position.count<150)return;
    if(!obj.geometry.boundingSphere)obj.geometry.computeBoundingSphere();
    const sphere=obj.geometry.boundingSphere.clone().applyMatrix4(obj.matrixWorld);
    if(sphere.radius<235)secondary.push({obj,sphere});
  });
  const filtered=[];
  function limitDistance(eye,range){
    for(const {obj,sphere} of secondary){
      if(!obj.visible||eye.distanceToSquared(sphere.center)<(range+sphere.radius)**2)continue;
      filtered.push(obj);
      obj.visible=false;
    }
  }
  function restoreDistance(){
    for(const obj of filtered)obj.visible=true;
    filtered.length=0;
  }
  const reflect=createReflection(renderer,scene,track);
  const optics=createOptics(renderer);
  const rain=createRain(scene);
  const celebration=createCelebration(scene);
  const ghost=createGhost(scene,track);
  const line=linePaint(scene,track);
  yield;
  const garage=garageCars(settings);
  let car=yield* garage.first();
  const models=[car];
  for(let i=1;i<colors.length;i++){
    if(i%2===1)yield;
    models.push(createCar(colors[i],false,i));
  }
  scene.add(...models,garage.cache);
  yield;
  const wheel=createWheel(settings.livery,undefined,channels);
  const dress=paintwork(wheel,settings.livery);
  car.add(wheel);
  const rear=rearView(car);
  const axis=new T.Matrix4(), pos=new V(), look=new V(), target=new V();
  const glass=roadMirrorClock();
  let wasMenu=false,headRoll=0,longG=0,latG=0,camAngle=0,signal=0;
  // A helmet is only visible when looking at the car from outside.
  const helmet=createHelmet(settings.livery,false,channels);
  const repaint=paintwork(helmet,settings.livery);
  car.add(helmet);
  const cascades=sunCascades(scene,sun);
  const driver=new HelmetMotion();
  const glance=new FreeLook();
  let wet=null,golden=false,profile,lastRace=null;
  renderer.info.autoReset=false;
  const updateSettings=()=>{
    const evening=!!settings.golden&&!settings.wet;
    if(wet!==settings.wet||golden!==evening){
      wet=settings.wet;
      golden=evening;
      switchSky(wet,golden);
      track.setWet(wet);
      models.forEach(c=>c.userData.setWet(wet));
      glass.reset();
    }
    const {quality}=settings;
    profile=graphicsBudget(settings);
    if(!profile.cascade)cascades.dispose();
    track.setQuality?.(quality);
    configureAir(scene,settings);
    renderer.setPixelRatio(pixelRatio(settings,innerWidth,innerHeight,window.devicePixelRatio));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.shadowMap.enabled=profile.shadow>0;
    const r=profile.radius;
    Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r});
    sun.shadow.camera.updateProjectionMatrix();
    const resolution=profile.shadow||1024;
    if(!profile.shadow||sun.shadow.mapSize.x!==resolution){
      sun.shadow.map?.dispose();
      sun.shadow.map=null;
      sun.shadow.mapSize.set(resolution,resolution);
    }
    renderer.shadowMap.needsUpdate=true;
    reflect.resize(profile.reflection,canvas.width,canvas.height);
    optics?.resize(quality,canvas.width,canvas.height,settings.profile5060||settings.preset===6,
      quality===3&&settings.preset===8);
    const mirrorWidth=profile.mirrorWidth;
    rear.rt.setSize(mirrorWidth,mirrorWidth/5);
    glass.reset();
  };
  yield;
  updateSettings();
  addEventListener('resize',updateSettings);
  let lastRecovery=-1,lastFrameTime=-1,pendingCar=false;
  // The first forward frame must sample this view's traffic. Don't
  // consume the main shadow update while hiding the player's own car.
  function refreshGlass(world){
    const previous=renderer.getRenderTarget(),shown=car.visible;
    const shadow=renderer.shadowMap.needsUpdate;
    world(rear.camera.position,0,1.06,.1);
    rear.camera.up.copy(camera.up);
    rear.camera.lookAt(world(look,0,.86,5));
    try{
      renderer.shadowMap.needsUpdate=false;
      car.visible=false;
      renderer.setRenderTarget(rear.rt);
      limitDistance(rear.camera.position,profile.mirrorWidth>960?275:175);
      renderer.render(scene,rear.camera);
    }finally{
      restoreDistance();
      renderer.shadowMap.needsUpdate=shadow;
      car.visible=shown;
      renderer.setRenderTarget(previous);
    }
  }
  function draw(dt,t,race,lap,menu,behind,film=null,pad=null,racingLine='Off',reveal=0,pause=null){
    if(pendingCar)replaceCar(!menu||preview.returning||reducedMotion());
    if(!menu)garage.pause();
    if(menu)t=menuTime(t);
    renderer.info.reset();
    wind.value=t;
    track.setTime?.(t);
    track.updateSurface?.(race.surface);
    const weather=race.surface?.weather;
    if(golden)goldenSky(menu?.61:sunsetPhase(race.time,track.id,race.sunsetLaps),menu?t:race.time);
    else if(!wet)changingSky(weather);
    // Wet air scatters the lighting increasingly as rain intensifies.
    if(wet)scene.fog.density=.00176+.00070*(race.surface?.rain??1);
    waves(t,wet,settings.quality,race.cars[0].s);
    celebration(film);
    const movingCam=!photo.active&&film?.view===-1;
    const view=photo.active?1:film?.view??settings.view;
    glance.update(photo.active||film||menu||behind?null:pad,dt,settings.deadzone,race);
    const {quality}=settings;
    track.updateLimit(settings);
    const p=race.cars[0],speed=p.speed;
    const recovery=race.recoveryTime??-1;
    if(lastRace!==race||lastRecovery!==recovery||t<lastFrameTime||t-lastFrameTime>.2){
      line.reset();
      driver.reset();glass.reset();latG=longG=camAngle=headRoll=signal=0;lastRace=race;
    }
    lastRecovery=recovery;lastFrameTime=t;
    rear.vibrate(t,p,settings.motion);
    ghost.update(!film&&!menu?race.ghost:null);
    models.forEach((m,i)=>{
      const c=race.cars[i];
      m.visible=!!c && (!menu || !i);
      if(!m.visible) return;
      const f=track.sample(c.s);
      m.position.copy(f.pos).addScaledVector(f.right,c.x).addScaledVector(f.up,.010+c.ride);
      axis.makeBasis(f.right,f.up,f.forward.negate());
      m.setRotationFromMatrix(axis);
      m.rotateY(-c.yaw);
      m.rotateX(c.pitch);
      m.rotateZ(c.roll);
      m.userData.update(c.steer,c.spin,t,c,c.travel,quality>0&&!photo.active?settings.blur:0,!!weather);
    });
    track.updatePit?.(race.cars,models);
    const cockpit=!menu&&view===0&&!behind;
    wheel.visible=cockpit;
    helmet.visible=!cockpit;
    helmet.userData.update?.(p,dt);
    if(car.userData.haloPost)car.userData.haloPost.opacity=cockpit?[.17,1,0][settings.halo]:1;
    // The hands and wheel are hidden in Garage. Update their final paint
    // once on the next cockpit frame, even if the user skipped the preview.
    if(cockpit)dress(settings.livery);
    if(cockpit)wheel.userData.update(p.steer,speed,p.gear,p.rpm,lap,p,t,wet,0,settings.motion,settings);
    const world=(v,x,y,z)=>v.set(x,y,z).applyQuaternion(car.quaternion).add(car.position);
    const fov=(angle)=>{
      camera.fov=angle;
      camera.updateProjectionMatrix();
    };
    camera.up.copy(Y).applyQuaternion(car.quaternion);
    const helmetCam=cockpit&&settings.helmet;
    canvas.classList.toggle('helmet',!!helmetCam);
    // Keep the lens on the player's side of the pit divider. Blend
    // across the two openings as the car crosses from one lane to the other.
    const pit=p.pitting?T.MathUtils.smoothstep(p.x,7,11.5):0;
    const safeOffset=(x,r)=>clamp(x,T.MathUtils.lerp(-r,10.04,pit),T.MathUtils.lerp(r,16.3,pit));
    if(photo.active){
      frameCamera(camera,models,p,'road');
    } else if(menu){
      menuCamera(camera,look,t,car);
      headRoll=longG=latG=camAngle=signal=0;
    } else if(film?.kind==='replay'&&(view===4||movingCam)){
      roadReplayCamera(camera,track,race.cars,p,film.time,view===4,safeOffset);
    } else if(film?.kind==='finish'){
      finishCamera(camera,track,race,film);
    } else if(film?.kind==='intro'){
      openingCamera(camera,car,track.id,film);
    } else {
      latG=damp(latG,clamp(p.latG,-5,5),9,dt);
      longG=damp(longG,clamp(p.longG,-5,3),9,dt);
      const apex=track.curvature(p.s+speed*.36)*speed;
      // Lateral slip stays continuous as a spin crosses ±π. Fade just
      // the skid correction early enough for the lens to settle by rest.
      const aim=p.steer*.46+.039*apex;
      const skid=aim-.38*Math.sin(p.beta||0);
      const seek=T.MathUtils.lerp(clamp(aim,-.105,.105),clamp(skid,-.105,.105),T.MathUtils.smoothstep(speed,5,11));
      camAngle=damp(camAngle,p.gear<0?0:seek*(settings.apex??1),8,dt);
      headRoll=damp(headRoll,latG*.006,8,dt);
      signal=damp(signal,p.impact,24,dt);
      const head=driver.update(p,dt);
      const kick=impactSway(p,settings.motion);
      const yawLag=helmetCam?clamp(-p.yawRate*.021,-.05,.05)*settings.motion:0;
      const bob=settings.motion*(cockpit ? headMotion(p,t,helmetCam) : (.0003+.0014*p.rpm)*Math.sin(t*102)+.006*p.shock*Math.sin(t*51)+.009*signal*Math.sin(t*51));
      const zoom=settings.motion*clamp((speed-18)*.048,0,4);
      if(behind){
        rearCamera(camera,car);
      } else if(cockpit){
        const seat=(settings.seat??0)/100, reach=(settings.reach??0)/100;
        world(camera.position,head[0]*settings.motion+kick,1.02+seat+bob+head[1]*settings.motion,.30+reach+head[2]*settings.motion);
        camera.quaternion.copy(car.quaternion);
        // The helmet sits slightly higher and further back. Compensate some
        // chassis rotation, and lag fast yaw changes at the driver's neck.
        if(helmetCam){
          camera.position.addScaledVector(camera.up,.026);
          camera.position.addScaledVector(pos.set(0,0,1).applyQuaternion(car.quaternion),.038);
        }
        // Briefly follow the velocity of the sprung helmet during turn-in
        // and brake release. Once it settles, retain the original sight line.
        const inertia=(helmetCam?1:.58)*settings.motion;
        const sway=clamp(head[3]*.026,-.011,.011)*inertia;
        const nod=clamp(-head[5]*.024+head[4]*.015,-.012,.012)*inertia;
        camera.rotateY(-apexOffset(camAngle,speed)-yawLag+sway*.38);
        camera.rotateX(-.065-.66*seat+.17*reach+(longG*.005+headNod(p))*settings.motion-p.pitch*.48+nod);
        camera.rotateZ(headRoll*settings.motion-p.roll*.52-sway);
        if(helmetCam){
          camera.rotateX(-.013+settings.motion*(.004*longG-.35*p.pitch));
          camera.rotateZ(settings.motion*(.008*latG-.25*p.roll));
        }
        glance.turn(camera,true);
        fov(settings.fov+(helmetCam?3:.0)+zoom);
      } else if(view===1||view===3){
        const low=view===1;
        const load=latG*settings.motion;
        const fore=longG*settings.motion;
        // Chase view lags behind the turn without swinging into the barriers.
        // Start just off the rear wing with the ridge above both cars.
        // Ease back into the ordinary high chase lens before the lights.
        const drift=low?0:reveal;
        const gap=low?4.67+speed*.003+.09*fore:6.5+.005*speed+drift;
        world(camera.position,clamp(-load*.19+2*kick,-.72,.72)-.85*drift,
          low?1.42+.055*fore+2*bob:2.12+.08*fore+2*bob-.81*drift,gap);
        world(look,-.76*drift,low?.77:.79+1.72*drift,low?-.55:-3.7+1.5*drift);
        const distance=glance.orbit(car.position,camera.position,look,camera.up,gap);
        const ref=track.sample(p.s-distance);
        const offset=ref.right.dot(pos.subVectors(camera.position,ref.pos));
        camera.position.addScaledVector(ref.right,safeOffset(offset,8.25)-offset);
        glance.clear(car.position,camera.position,look,camera.up,gap);
        camera.lookAt(look);
        camera.rotateZ(-.006*load);
        fov((low?54:57)+zoom*1.6+3*drift);
      } else {
        world(camera.position,kick,1.50+bob,.77);
        camera.quaternion.copy(car.quaternion);
        camera.rotateX(-.135);
        glance.turn(camera,false);
        fov(68+zoom);
      }
    }
    world(target,0,0,menu||photo.active?0:-profile.radius*.45);
    // Snap the shadow volume to shadow texels to avoid moving edge shimmer.
    const grid=sun.shadow.mapSize.x/(2*profile.radius);
    const lightRotation=sun.shadow.camera.quaternion;
    pos.copy(target).applyQuaternion(lightRotation.clone().invert()).multiplyScalar(grid).round().divideScalar(grid).applyQuaternion(lightRotation);
    sun.target.position.copy(pos);
    sun.position.copy(pos).addScaledVector(wet?NIGHT:direction,170);
    cascades.update(profile,camera);
    if(!wasMenu||!menu||golden) renderer.shadowMap.needsUpdate=true;
    wasMenu=menu;
    camera.updateMatrixWorld();
    const frame={dt,t,camera,models,race,quality,golden,cockpit,menu,behind,post:!!optics&&quality>0};
    if(wet)lightCar(p,track);
    const refresh=glass.due(cockpit,menu,dt,t,profile.mirror,film);
    if(cockpit&&refresh)refreshGlass(world);
    // Only the first hidden cockpit draw supplies a pause. Restore any
    // offscreen target before yielding to the next input sample.
    return pause?pause(afterMirrors):afterMirrors();
    function afterMirrors(){
      // Only allow refraction when looking down a long dry straight.
      if(!wet&&quality>=2&&track.id==='dune'&&!menu&&!behind&&!movingCam&&view!==4){
        const bend=Math.max(...[0,45,90].map(d=>Math.abs(track.curvature(p.s+d))));
        frame.heat=clamp((.004-bend)*320,0,1)*(1-(weather?.cloud||0))*(1-scene.userData.solar.gold.value);
      }
      if(wet||weather&&(weather.rain>0||weather.damp>.001)){
        rain.visible=false;
        if(profile.reflection>0)limitDistance(camera.position,profile.reflection>.6?370:240);
        if(profile.reflection>0&&(wet||weather.damp>.01))reflect.render(camera,p.s,quality);
        restoreDistance();
        rain.update(frame);
        rain.visible=true;
      }
      return pause?pause(forward):forward();
    }
    function forward(){
      // Only the main forward pass gets the lesson. Keep the decal out of
      // the reflection, rear camera, mirrors, previews, replay and photos.
      const guided=!menu&&!behind&&!film&&(racingLine==='Full lap'||racingLine==='Corners');
      if(guided)line.show(racingLine,race.wet,p,race);
      else line.reset();
      const tag=menu?'home':behind?'rear':(film?.kind||'drive')+view+(helmetCam?'helmet':'')+'/'+recovery+(guided?racingLine:'');
      renderFrame(renderer,scene,camera,quality>0?optics:null,dt,settings,tag,cockpit?2.4:view===3?5.9:4.4,frame);
      if(guided)line.hide();
      rain.visible=false;
      track.setReflection(null);
      if(menu&&refresh)refreshGlass(world);
    }
  }
  function warmGarage(){
    if(preview.offGrid)preview.warmGarage();
    else garage.warm();
  }
  function changeCar(){
    // Keyboard repeat and bursts of controller changes coalesce before draw.
    pendingCar=true;
    warmGarage();
  }
  function replaceCar(immediate){
    const next=garage.update(immediate);
    pendingCar=garage.pending;
    repaint(settings.livery);
    if(next===car)return;
    car=models[0]=next;
    car.add(wheel,helmet);
    rear.bind(car);
    glass.reset();
    scene.add(car);
    car.userData.setWet(wet);
    // Mirror target, sky and lens all outlive a change of body.
    wasMenu=false;
    renderer.shadowMap.needsUpdate=true;
  }
  const preview=circuitPreview(renderer,scene,settings,
    ()=>track.id+'-'+(wet?'wet':golden?'golden':'dry'));
  function stopGarage(){
    garage.stop();
    preview.clear();
  }
  const dispose=rendererDisposer(renderer,scene,updateSettings,()=>{
    stopGarage();
    rear.rt.dispose();
    reflect.dispose();
    optics?.dispose();
    cascades.dispose();
    sky.dispose();
  });
  // Compile for the scene's linear target, with the real shadow lights.
  // The first cockpit frame still prepares mirrors, rain and post effects.
  function prepareStart(nextFrame){
    if(!renderer.extensions.has('KHR_parallel_shader_compile'))return;
    cascades.update(profile,camera);
    scene.updateMatrixWorld(true);
    const previous=renderer.getRenderTarget();
    try{
      if(optics&&settings.quality>0)renderer.setRenderTarget(optics.hdr);
      renderer.compile(scene,camera);
    }finally{renderer.setRenderTarget(previous)}
    return waitForPrograms(renderer,nextFrame);
  }
  return {renderer,track,draw,prepareStart,resetLook:()=>glance.reset(),updateSettings,scene,camera,changeCar,warmGarage,stopGarage,preview,dispose};
}
