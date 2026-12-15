import {Color,Group} from 'three';
import {createCar,createHelmet} from './car.js';
import {getChassis,getLivery} from './constructor.js';
import {createWings} from './flight/wings.js';
import {createOrbitalKit} from './orbit/kit.js';
import {createDiveKit} from './dive/kit.js';

const {sin,cos}=Math;
const airborneTravel=[-.03,-.03,-.03,-.03];
const kits={canyon:'flight',fjord:'flight',orbit:'orbit',dive:'dive'};

// Sidepods, pressure collars and intakes are built into the race geometry.
// Keep one car per distinct body, all owned by the same disposable scene.
export function createPreviewCar(settings){
  const {chassis,livery}=settings;
  const {primary}=getLivery(livery);
  const root=new Group(),cars=new Map();
  let current,wet;

  function prepare(id){
    const kit=kits[id]??null;
    if(cars.has(kit))return cars.get(kit).model;
    const model=createCar(primary,true,0,chassis,livery,kit);
    const helmet=createHelmet(livery,kit==='orbit'||kit==='dive');
    let pose;
    if(kit==='flight'){
      const wings=createWings(model,{
        body:model,color:'#'+new Color(primary).getHexString(),
        number:model.name.split('#').pop(),model:getChassis(chassis).code,
        scale:settings.quality>1?1:.5
      });
      pose=(state,t)=>wings(1,state.bank,t,state);
    }else if(kit==='orbit')pose=createOrbitalKit(model,primary);
    else if(kit==='dive')pose=createDiveKit(model,primary);
    if(kit)model.traverse(node=>{if(node.renderOrder===-1)node.visible=false});
    model.userData.haloPost.opacity=1;
    model.add(helmet);
    model.visible=false;
    root.add(model);
    cars.set(kit,{model,helmet,pose});
    return model;
  }

  // Every pose samples the same menu clock, including on a first visit.
  // Hidden bodies need no simulation, timers or remembered race progress.
  const state={air:true,canopy:1,jets:1,covers:1,fins:1,reverse:0,speed:32,y:-15};
  const driver={};
  function update(id,lighting,t){
    const kit=kits[id]??null;
    const model=prepare(id);
    const rain=lighting==='wet';
    if(model!==current||rain!==wet){
      if(current)current.visible=false;
      current=model;
      current.visible=true;
      wet=rain;
      model.userData.setWet(wet);
    }
    const {helmet,pose}=cars.get(kit);
    const sway=sin(.82*t),trim=cos(.73*t);
    driver.steer=.093*sway+.037*sin(t*1.52);
    driver.longG=.73*trim;
    driver.latG=.77*sway;
    // The nod and glance are already eased. Seek the helmet directly so
    // returning to a previously hidden chassis cannot replay an old pose.
    helmet.userData.update(driver,Infinity);
    if(kit){
      state.bank=kit==='flight'?-.12+.041*sway:.039*sway;
      state.pitch=.022*trim;
      state.climb=state.pitch-.016;
      state.alpha=.071+.032*trim;
      state.aileron=.19*cos(.82*t);
      state.flex=.73+.36*sin(1.86*t);
      state.thrust=.55+.12*sin(1.63*t);
      state.jetX=-.16*sway;
      state.jetY=.13*trim;
      state.impeller=36*t;
      model.position.y=.01+.041*sin(1.29*t);
      model.rotation.set(state.pitch,0,state.bank,'YXZ');
      model.userData.update(0,kit==='dive'?0:2.4*t,t,null,airborneTravel);
      pose(state,t);
    }else{
      model.position.y=.01;
      model.userData.update(.28*driver.steer,0,t);
    }
    return model;
  }

  // Rubber, carbon and rain-light materials are shared with the road
  // renderer. Hand them back in its actual weather when the picker closes.
  function restore(roadWet=settings.wet){
    current?.userData.setWet(!!roadWet);
    wet=undefined;
  }
  return {root,prepare,update,restore};
}
