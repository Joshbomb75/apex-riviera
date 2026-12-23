import {waitForPrograms} from '../loadingSteps.js';
import {sceneCurrent} from '../recovery.js';

// The initial grid hides the transformation hardware. Compile the whole
// player car (including closed bays) with the circuit's real light setup.
// Avoid compiling an extra copy of every scenery shader for the backbuffer.
export async function prepareCar(renderer,scene,camera,car,sky,{cascades,budget,optics,current}={}){
  const active=sceneCurrent(renderer,current);
  if(!active())return false;
  await sky?.prepare?.(active);
  if(!active())return false;
  // Three keys programs on the light count. Include the outer Ultra+
  // shadow light before compiling even though the first draw is pending.
  cascades?.update(budget,camera);
  scene.updateMatrixWorld(true);
  const uploads=new Set();
  car.traverse(node=>{
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
      if(!m)continue;
      for(const texture of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.emissiveMap,m.alphaMap]){
        if(texture?.isTexture&&!texture.isRenderTargetTexture&&texture.image)uploads.add(texture);
      }
    }
  });
  for(const texture of uploads)renderer.initTexture(texture);
  // Match the linear scene pass. Compiling for the display would prepare
  // an unused tone-mapped variant for every hidden piece of hardware.
  const target=optics&&renderer.getRenderTarget();
  try{
    if(optics)renderer.setRenderTarget(optics.hdr);
    renderer.compile(car,camera,scene);
  }finally{
    if(optics)renderer.setRenderTarget(target);
  }
  // Keep polls on our frame loop. Without parallel completion queries,
  // still give the driver a turn before the first draw.
  async function nextFrame(){
    await new Promise(requestAnimationFrame);
    return active();
  }
  if(!active())return false;
  if(!renderer.extensions.has('KHR_parallel_shader_compile'))return nextFrame();
  return await waitForPrograms(renderer,nextFrame)&&active();
}
