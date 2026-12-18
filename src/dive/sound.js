import {polarLamps} from './polar-light.js';
import {polarWeather} from './polar.js';
import {causticTexture,projector} from './refraction.js';
import {bloom} from './bloom.js';
import {current} from './current.js';
import {sea} from './ocean.js';
import {coast} from './coast.js';
import {guidance} from './guidance.js';
import {shelf,shafts} from './shelf.js';
import * as T from 'three';
import {noiseTexture} from '../flight/canyon.js';
import {station} from './station.js';

const {smoothstep,lerp}=T.MathUtils;
export function createSound(scene,night,quality,sky,detail=quality,reflection=0){
  const grain=noiseTexture(),clock=sky.wind;
  const dome=scene.children.find(o=>o.renderOrder===900);
  scene.background=scene.fog.color;
  const road=new T.Group();
  scene.add(road);
  station(road,grain,night,clock);
  const surface=new T.Group(),ocean=new T.Group();scene.add(surface,ocean);
  coast(surface,grain,clock,night,quality);
  polarWeather(surface,clock,grain,night,detail);
  const focus=causticTexture(),flecks=detail>=2?projector(scene,focus,night):null;
  const shoreMap=shelf(scene,grain,clock,night,focus,detail,ocean);
  const waves=sea(scene,grain,clock,night,detail,reflection,shoreMap,focus);
  guidance(ocean);shafts(ocean,grain,clock,detail,night);
  bloom(ocean,clock,detail);
  const drift=current(ocean,clock,detail,grain);
  const hemi=scene.children.find(o=>o.isHemisphereLight);
  const lamps=scene.children.filter(o=>o.isPointLight);
  const shore=new T.Color(night?0x162942:0xc4e5eb);
  const shallows=new T.Color(night?0x053656:0x04577b),deep=new T.Color(0x02102a);
  const sun=new T.Color(night?0xb1ceff:0xffead7),dapple=new T.Color(0x60eaff);
  const air=new T.Color(night?0xb4caed:0xb5dbff),water=new T.Color(0x66cbff);
  const land=new T.Color(night?0x466093:0xa2c0d3),bed=new T.Color(0x17528e);
  const update=(t,camera,models,cars)=>{
    const p=camera.position;
    drift(t,models,p);
    waves.wakes(models,cars);
    ocean.visible=p.y<1.36;
    // Even at the clearest depth, rays to the slipways are completely
    // attenuated in the middle of the strait.
    road.visible=p.y>-1.5||p.z>-648||p.z<-1292;
    surface.visible=p.y>-1.68;
    if(dome)dome.visible=surface.visible;
    // Under the ice, extinction hides geometry beyond 220 metres. Shorten
    // the far plane after the sky and mountain silhouettes have faded.
    const far=lerp(4300,225,smoothstep(-p.y,.51,1.76));
    if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix()}
    const immersion=smoothstep(-p.y,-.7,1.42),depth=smoothstep(-p.y,13,58);
    scene.fog.color.copy(shore).lerp(shallows,immersion).lerp(deep,depth);
    scene.fog.density=lerp(night?.00078:.00065,.0112+depth*.0012,immersion);
    hemi.color.copy(air).lerp(water,immersion);
    hemi.groundColor.copy(land).lerp(bed,immersion);
    hemi.intensity=lerp(night?.61:1.58,2.5,immersion);
    sky.light.color.copy(sun).lerp(dapple,immersion);
    sky.light.intensity=lerp(night?.57:3.53,2.35-.8*depth,immersion);
    scene.environmentIntensity=lerp(night?.38:.58,night?.77:.32,immersion);
    const car=models[0];
    flecks?.(t,car,immersion,depth);
    lamps.forEach((l,i)=>{
      l.position.set(i?4:-4,4.3,-3.5).applyQuaternion(car.quaternion).add(car.position);
      l.color.setHex(i?0x67dfff:0xffb990);
      l.intensity=lerp(night?29:0,58,immersion);
    });
    if(night)polarLamps(hemi,sky.light,lamps,car,t,immersion);
  };
  update.ocean=ocean;
  update.grain=grain;
  update.prepareReflection=waves.prepare;
  update.reflect=waves.reflect;
  update.dispose=()=>{waves.dispose();shoreMap.dispose();grain.dispose();focus.dispose()};
  return update;
}
