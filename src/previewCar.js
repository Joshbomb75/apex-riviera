import {Group,MathUtils} from 'three';
import {createHelmet} from './car.js';
import {garageCars,channels,paintwork} from './garage.js';
import {getChassis,getLivery} from './constructor.js';
import {createWings} from './flight/wings.js';
import {createOrbitalKit} from './orbit/kit.js';
import {createDiveKit} from './dive/kit.js';
import {blendSeconds} from './menuBlend.js';

const {sin,cos,PI}=Math;
const {lerp,smoothstep}=MathUtils;
const kits={canyon:'flight',fjord:'flight',orbit:'orbit',dive:'dive'};

// Sidepods and pressure collars differ between disciplines. Retract the
// actual mechanisms through their compact pose before changing bodies.
// Even a full fold + unfold fits in one scenery blend. Reversing direction
// never queues a second animation or restarts from a hidden car's old pose.
function advance(m,target,dt){
  if(target!==m.target){
    m.target=target;
    m.startLift=m.lift;
    m.startWing=m.wing;
    m.startDive=m.dive;
    m.startSpin=m.spin;
    m.phase=0;
    m.stroke=target&&target!==m.kit?1+m.open:1;
  }
  const step=dt===undefined?1:Math.max(0,dt)/blendSeconds;
  m.phase+=step;
  if(m.phase>=1-1e-9){
    m.phase=1;
    m.kit=target;
    m.open=target?1:0;
  }else if(m.kit!==target){
    m.open-=step*m.stroke;
    if(m.open<=0){
      m.kit=target;
      m.open=target&&m.open<0?-m.open:0;
    }
  }else if(target)m.open=Math.min(1,m.open+step*m.stroke);

  // Body attitude blends independently. Crossing between two airborne
  // courses should never drop the car onto an imaginary runway halfway.
  const mix=smoothstep(m.phase,0,1);
  m.lift=lerp(m.startLift,target?1:0,mix);
  m.wing=lerp(m.startWing,target==='flight'?1:0,mix);
  m.dive=lerp(m.startDive,target==='dive'?1:0,mix);
  // The airborne tyres coast. Ease the lettering back into the orientation
  // used on Home over the shortest arc, regardless of time spent browsing.
  if(dt===undefined)m.spin=0;
  else if(!target||target==='dive')m.spin=m.startSpin*(1-mix);
  else m.spin=(m.spin+2.4*dt*(m.lift-m.dive)+PI)%(2*PI)-PI;
}

function parked(){
  return {
    target:null,kit:null,phase:1,open:0,stroke:1,
    lift:0,wing:0,dive:0,spin:0,startLift:0,startWing:0,startDive:0,startSpin:0
  };
}

// Each discipline keeps its own equipment on a common moving mount. The
// current pose survives a chassis swap, including interrupted transitions.
export function createPreviewCar(settings,previous){
  let motion=previous?.snapshot()??parked();
  const root=new Group(),cars=new Map();
  let current,wet;

  function body(kit){
    if(cars.has(kit))return cars.get(kit);
    const {chassis,livery}=settings;
    const garage=garageCars(settings,kit);
    const model=garage.update();
    const equipment=new Group();
    const helmet=createHelmet(livery,kit==='orbit'||kit==='dive',channels);
    equipment.add(helmet);
    let pose;
    if(kit==='flight'){
      const wings=createWings(equipment,{
        body:equipment,color:getLivery(livery).primary,palette:channels,
        number:model.name.split('#').pop(),model:getChassis(chassis).code,
        scale:settings.quality>1?1:.5
      });
      pose=(state,t)=>wings(state.deploy,state.bank,t,state);
    }else if(kit==='orbit')pose=createOrbitalKit(equipment,channels.primary,channels.trim);
    else if(kit==='dive'){
      equipment.userData.chassisRoot=()=>equipment.parent;
      pose=createDiveKit(equipment,channels.primary);
    }
    const paint=paintwork(equipment,livery);
    model.add(equipment);
    model.userData.haloPost.opacity=1;
    model.visible=false;
    root.add(model,garage.cache);
    const entry={model,helmet,pose,equipment,garage,paint,code:getChassis(chassis).code};
    cars.set(kit,entry);
    return entry;
  }

  const state={reverse:0,speed:32,y:-15},travel=[0,0,0,0],driver={};
  function update(id,lighting,t,dt,still=false,gridWeight=0){
    if(still)t=0;
    advance(motion,kits[id]??null,still?undefined:dt);
    const {kit,open}=motion;
    // Align the nose, tyres and halo with the parked car while the live
    // grid is visible. The hinges can still move as the car takes off.
    // This is a presentation weight, so an interrupted move is reversible.
    const free=1-smoothstep(gridWeight,0,.52);
    const lift=free*motion.lift,wing=free*motion.wing,dive=free*motion.dive,spin=free*motion.spin;
    const entry=body(kit);
    const {helmet,pose,equipment,garage,paint}=entry;
    // Only the body on screen may stand in for a pending Garage edit.
    // A previously prepared kit can still hold the chassis from an older
    // visit. Match the selection before its first visible frame, including
    // both layers of a blend with the live grid.
    const model=garage.update(still||gridWeight>0||entry.model!==current);
    if(model!==entry.model){
      entry.model=model;
      entry.code=getChassis(settings.chassis).code;
      model.userData.haloPost.opacity=1;
      model.add(equipment);
      root.add(model);
    }
    paint(settings.livery);
    equipment.userData.wingPaint?.(getLivery(settings.livery),entry.code);
    const rain=lighting==='wet';
    if(model!==current||rain!==wet){
      if(current)current.visible=false;
      current=model;
      current.visible=true;
      wet=rain;
      model.userData.setWet(wet);
    }
    const sway=sin(.82*t),trim=cos(.73*t);
    driver.steer=lift*(.093*sway+.037*sin(t*1.52));
    driver.longG=lift*.73*trim;
    driver.latG=lift*.77*sway;
    helmet.userData.update(driver,Infinity);

    // Local metres relative to the same tyre contact patch as Home.
    // Canyon banks, Earthrise floats level and Borealis dips nose first.
    model.position.y=.01+lift*(.096+.033*sin(1.29*t))+.053*wing-.14*dive;
    state.bank=lift*.036*sway-.105*wing-.013*dive;
    state.pitch=lift*(.012+.019*trim)+.008*wing-.036*dive;
    model.rotation.set(state.pitch,0,state.bank,'YXZ');
    model.userData.update(0,spin,t,null,travel.fill(-.03*lift));
    if(pose){
      // Don't fire a jet or spin up a pump inside a closing sidepod.
      const power=smoothstep(open,.83,1);
      state.air=kit==='flight'||power>0;
      state.deploy=state.canopy=state.jets=state.covers=open;
      state.fins=smoothstep(open,.68,1);
      state.climb=state.pitch-.016*power;
      state.alpha=.071+.032*trim;
      state.aileron=.19*cos(.82*t);
      state.flex=.73+.36*sin(1.86*t);
      state.thrust=power*(.55+.12*sin(1.63*t));
      state.jetX=-.16*sway*power;
      state.jetY=.13*trim*power;
      state.impeller=36*t;
      pose(state,t);
      if(kit==='flight')model.userData.wingMotion=equipment.userData.wingMotion;
    }
    return model;
  }

  function prepare(id){return body(kits[id]??null).model}
  // Rubber, carbon and rain-light materials are shared with the road
  // renderer. Hand them back in its actual weather when the picker closes.
  function restore(roadWet=settings.wet){
    current?.userData.setWet(!!roadWet);
    wet=undefined;
  }
  // A fast return Home can finish the grid blend before the last kit
  // closes. Begin the next visit parked, without rebuilding any meshes.
  function park(){
    if(wet!==undefined)restore();
    if(current)current.visible=false;
    current=null;
    motion=parked();
  }
  function stop(){for(const {garage} of cars.values())garage.stop()}
  function warmGarage(){cars.get(motion.kit)?.garage.warm()}
  return {root,prepare,update,restore,park,stop,warmGarage,
    get settled(){return motion.phase===1&&!cars.get(motion.kit)?.garage.pending},
    snapshot:()=>({...motion})};
}
