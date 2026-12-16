// Compare every attribute, index and transform on the assembled car with a
// fresh 4.11.1 build. Only the canvas painter is substituted. Use the
// separate garage-wings and full Garage captures for rendered comparisons.
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {createCar} from '../../../src/car.js'
import {garageCars} from '../../../src/garage.js'

assert.ok(process.argv[2],'supply the 4.11.1 source root')
const old=await import(pathToFileURL(resolve(process.argv[2],'src/car.js')))
const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
globalThis.Path2D=class{}
globalThis.document={createElement(){
  const canvas={}
  const ctx=new Proxy({canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h)},
    {get:(o,k)=>k in o?o[k]:()=>ctx})
  canvas.getContext=()=>ctx
  return canvas
}}

function digest(model){
  const hash=createHash('sha256')
  model.traverse(({name,geometry,position,rotation,scale})=>{
    hash.update(JSON.stringify({name,position,rotation,scale}))
    if(geometry){
      if(geometry.index)hash.update(geometry.index.array)
      for(const key of Object.keys(geometry.attributes).sort())hash.update(geometry.attributes[key].array)
    }
  })
  return hash.digest('hex')
}

for(const kit of [null,'flight','orbit','dive']){
  const settings={chassis:0,livery:0}
  const bank=garageCars(settings,kit)
  for(let i=0;i<3;i++){
    settings.chassis=i
    for(const j of [0,7,2,1,5,4,6,3]){
      settings.livery=j
      const model=bank.update(true)
      const reference=old.createCar(0,true,0,i,j,kit)
      for(const wear of [0,.4]){
        const status={wingLeft:wear,wingRight:wear}
        for(const car of [reference,model])car.userData.update(.064,.03,3,status)
        const expected=digest(reference)
        assert.equal(digest(model),expected,kit+' '+i+' '+j+' '+wear)
        console.log(kit??'road',i,j,wear,expected.slice(0,16))
      }
    }
  }
}
for(const i of [1,2,3,4,5,6])assert.equal(digest(createCar(0xffaa22,false,i)),digest(old.createCar(0xffaa22,false,i)))
console.log('All 192 body comparisons and all 6 rivals matched.')
