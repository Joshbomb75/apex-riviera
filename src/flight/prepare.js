// The initial grid hides the transformation hardware. Compile the whole
// player car (including closed bays) with the circuit's real light setup.
// Avoid compiling an extra copy of every scenery shader for the backbuffer.
export async function prepareCar(renderer,scene,camera,car,sky){
  await sky?.prepare?.();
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
  await renderer.compileAsync(car,camera,scene);
}
