// Home and the showroom sample one path in car-local metres. A change of
// track changes the basis, never the time, viewing angle or lens.
export function menuCamera(camera,look,time,car){
  const a=time*.19;
  camera.position.set(5.03+.53*Math.sin(a),1.17+.29*Math.sin(.8*a),-6.27+.3*Math.cos(a));
  look.set(.91,.64,.58);
  camera.up.set(0,1,0);
  if(car){
    camera.position.applyQuaternion(car.quaternion).add(car.position);
    look.applyQuaternion(car.quaternion).add(car.position);
    camera.up.applyQuaternion(car.quaternion);
  }else{
    // The showroom floor is one centimetre below the car origin.
    camera.position.y+=.01;
    look.y+=.01;
  }
  camera.lookAt(look);
  camera.fov=Math.max(37,2*Math.atan(.60/camera.aspect)*180/Math.PI);
  camera.updateProjectionMatrix();
}

// One preference drives the grid, selector, Garage and menu transitions.
// Keep the OS signal live without overwriting a saved choice or changing
// the driving camera, replay or in-race warnings.
const system=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const listeners=new Set();
let choice='system',applied;
export const reducedMotion=()=>choice==='system'?!!system?.matches:choice==='reduced';
function syncMotion(){
  const still=reducedMotion();
  if(still===applied)return;
  applied=still;
  const doc=globalThis.document;
  if(doc?.documentElement)doc.documentElement.dataset.menuMotion=still?'reduced':'full';
  if(still){
    // A sheet fade started before a live preference change uses Web Animations.
    for(const effect of doc?.querySelector('#panel .sheet')?.getAnimations()??[])effect.cancel();
    // Returning labels may already target their rest position. Cancel
    // the in-flight transform too, including on the previous selection.
    for(const selector of ['#choices','#still','#recovery']){
      const controls=doc?.querySelector(selector);
      for(const move of controls?.getAnimations({subtree:true})??[]){
        if(move.transitionProperty==='transform'&&move.effect?.target?.matches('button:has(> .menuLabel) > :is(svg,.menuLabel)'))move.cancel();
      }
    }
  }
  for(const notify of listeners)notify(still);
}
export function setMenuMotion(value){
  choice=value==='full'||value==='reduced'?value:'system';
  syncMotion();
}
export function onMenuMotionChange(notify){
  listeners.add(notify);
  return ()=>listeners.delete(notify);
}
system?.addEventListener('change',syncMotion);
export function menuTime(time){
  return reducedMotion()?0:time;
}
