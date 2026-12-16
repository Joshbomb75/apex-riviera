import {cachedCarAssets} from './car.js'
import {retireCanvas} from './recovery.js'

// Stop resizing first. Release off-scene targets and scene assets while
// Three still owns its context. An interrupted transition may exit twice.
export function rendererDisposer(renderer,scene,resize,releaseTargets){
  let disposed=false
  return function dispose(){
    if(disposed)return
    disposed=true
    removeEventListener('resize',resize)
    releaseTargets()
    releaseScene(scene)
    renderer.dispose()
    retireCanvas(renderer.domElement)
    renderer.forceContextLoss()
  }
}

// Three attaches per-renderer disposal listeners to materials, textures and
// geometry. The garage keeps some of those objects for the next circuit.
// Notify them while the outgoing renderer still has a valid context so the
// cached objects cannot keep its listeners alive. A later render uploads
// the same CPU-side assets into the new context.
function sceneResources(root,extra=[]){
  const resources=new Set()
  function addMaterial(material){
    if(!material||resources.has(material))return
    resources.add(material)
    for(const uniform of Object.values(material.uniforms??{})){
      const texture=uniform.value
      if(texture?.isTexture&&!texture.isRenderTargetTexture)resources.add(texture)
    }
    for(const map of Object.values(material)){
      if(map?.isTexture&&!map.isRenderTargetTexture)resources.add(map)
    }
  }
  root.traverse(obj=>{
    if(obj.geometry)resources.add(obj.geometry)
    if(obj.isInstancedMesh)resources.add(obj)
    if(Array.isArray(obj.material))obj.material.forEach(addMaterial)
    else addMaterial(obj.material)
  })
  for(const item of extra){
    if(item.isMaterial)addMaterial(item)
    else resources.add(item)
  }
  return resources
}

export function releaseScene(root,keep){
  const cached=cachedCarAssets()
  const retained=keep&&sceneResources(keep,cached)
  for(const resource of sceneResources(root,keep?[]:cached)){
    if(!retained?.has(resource))resource.dispose()
  }
}
