import {arrival} from './openingTime.js';
import {shot} from './film.js';

export function openingCamera(camera,car,course,film){
  const [x,y,z,ax,ay,az,fov]=shot('intro',film.time,course);
  const local=(v,x,y,z)=>v.set(x,y,z).applyQuaternion(car.quaternion).add(car.position);
  local(camera.position,x,y,z);
  camera.up.set(0,1,0).applyQuaternion(car.quaternion);
  camera.lookAt(local(camera.position.clone(),ax,ay,az));
  camera.rotateZ(.042*Math.sin(film.time*1.2));
  camera.fov=fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// The flyover settles into the *live* driving view. Copy its last outgoing
// frame once, while the WebGL drawing buffer is still valid. This avoids a
// second scene, a second render pass or a camera path through the roll hoop.
const smooth=x=>{
  const u=Math.min(1,Math.max(0,x));
  return u*u*(3-2*u);
};
export function endOpening(film){
  if(!film?.plate)return;
  film.plate.remove();
  film.plate.width=film.plate.height=0;
  film.plate=null;
}
export function drawOpening(film,draw){
  const remaining=film.length-film.time;
  const caption=document.getElementById('film');
  // Clear the title and the bars *before* the grid appears. Use film
  // time so low frame rates, pause and focus changes cannot desync a CSS timer.
  caption.style.opacity=smooth((remaining-.48)/.4);
  if(!film.seated){
    draw(film);
    if(film.time+1e-8<arrival)return;
    film.seated=true;
    const world=document.getElementById('world');
    const plate=document.createElement('canvas');
    const scale=Math.min(1,1280/world.width,720/world.height);
    plate.width=Math.round(world.width*scale);
    plate.height=Math.round(world.height*scale);
    const ctx=plate.getContext('2d');
    if(ctx&&plate.width&&plate.height){
      ctx.drawImage(world,0,0,plate.width,plate.height);
      plate.setAttribute('aria-hidden','true');
      plate.id='gridFade';
      caption.before(plate);
      film.plate=plate;
      film.cut=remaining;
    }
  }else{
    draw(null);
    if(film.plate){
      const opacity=smooth((remaining-.18)/(film.cut-.18));
      if(opacity)film.plate.style.opacity=opacity;
      else endOpening(film);
    }
  }
}
