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

const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const reducedMotion=()=>!!motion?.matches;
export function menuTime(time){
  return reducedMotion()?0:time;
}
