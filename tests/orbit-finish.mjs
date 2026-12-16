import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Scene,Vector2} from 'three'
import {dock,length,sample,width} from '../src/orbit/course.js'
import {createStation} from '../src/orbit/station.js'
import {releaseScene} from '../src/sceneResources.js'

// Paint is checked separately in WebGL. Inspect the actual collision-free
// corridor here, including surfaces below the old 60 mm clearance test.
function station(t,preset){
  const previous=globalThis.document
  t.after(()=>{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  })
  globalThis.document={createElement(){
    const strokes=[]
    const context=new Proxy({
      createLinearGradient:()=>({addColorStop(){}}),
      moveTo(x,y){strokes.push([x,y])},
      lineTo(x,y){strokes.at(-1)?.push(x,y,this.lineWidth)}
    },{get:(target,key)=>target[key]??(()=>{})})
    return {strokes,getContext:()=>context}
  }}
  const scene=new Scene()
  createStation(scene,{quality:preset?3:0,preset})
  return scene
}

for(const preset of [0,8]){
  test('Earthrise finish and launch markers lie flush with the deck on '+(preset?'Ultra+':'Low'),t=>{
    const scene=station(t,preset)
    const line=sample(length).z
    const matrix=new Matrix4()
    let raised=0,lamps=0
    for(const part of scene.children){
      if(part.name!=='Station steelwork')continue
      for(let i=0;i<part.count;i++){
        part.getMatrixAt(i,matrix)
        const [x,y,z]=matrix.elements.slice(12)
        if(Math.abs(x)<width/2&&z>=line&&z<=line+1&&y>0&&y<.06)raised++
        if(Math.abs(x)<10&&z>line-290&&z<line-60&&y>0&&y<.06)lamps++
      }
    }
    assert.deepEqual({raised,lamps},{raised:0,lamps:0})
    const deck=scene.getObjectByName('Magnetic deck')
    const markers=deck.material.emissiveMap
    assert.ok(markers?.generateMipmaps,'Launch lights need filtered coverage')
    const strokes=markers.image.strokes
    for(const sign of [-1,1]){
      assert.deepEqual(strokes.filter(([x])=>x*sign>0),[
        [sign*8.93,0,sign*8.93,4,.22],
        ...[0,1,2].map(j=>[sign*8.4,2+j,sign*7.13,2.69+j,.23])
      ])
    }
    // Each luminous strip starts on the same 8 m bank as before.
    markers.updateMatrix()
    for(let s=dock;s<length+286;s+=8){
      if(s<length+63)continue
      const uv=new Vector2(.5,(s-length+2)/24)
      markers.transformUv(uv)
      assert.ok(Math.abs(uv.y-.75)<1e-8)
    }
    let disposed=0
    markers.addEventListener('dispose',()=>disposed++)
    releaseScene(scene,new Scene())
    assert.equal(disposed,1)
  })
}
