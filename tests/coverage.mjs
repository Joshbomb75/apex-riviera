import test from 'node:test'
import assert from 'node:assert/strict'
import {correctCoverage} from '../src/coverage.js'
import {rainSurface,drySurface,wetEnamel} from '../src/wetroad.js'

test('distant branches recover their coverage without recolouring adjacent atlas entries',()=>{
  const pixels=Uint8ClampedArray.from([0,76,101,200,211,219,0,0].flatMap(a=>[52,83,29,a]))
  const previous=pixels.slice()
  const measure=()=>correctCoverage(pixels,4,0,0,2,2,88)
  assert.equal(measure(),.5)
  correctCoverage(pixels,4,0,0,2,2,88,.75)
  assert.equal(measure(),.75)
  assert.equal(pixels[3],0)
  for(let i=0;i<pixels.length;i++){
    if(i%4!==3 || (i>>2)%4>=2) assert.equal(pixels[i],previous[i])
  }
})

test('thin cutouts stay bounded when the whole silhouette is subpixel',()=>{
  const pixels=Uint8ClampedArray.from([0,1,2,3].flatMap(a=>[22,43,33,a]))
  correctCoverage(pixels,2,0,0,2,2,84,.75)
  assert.equal(pixels[3],0)
  assert.ok(pixels[15]<=5)
})

test('dry, wet and painted surfaces share an extended approach at high settings on road circuits only',()=>{
  for(const id of ['azur','summit','dune','canyon','fjord',undefined]) {
    const track={id,length:4000,lampOffset:2,lampSpacing:20}
    const wet=rainSurface(track,null)
    const range=wet.userData.road.approachRange
    for(const material of [wet,drySurface(null,wet),wetEnamel({},wet)]){
      const shader={uniforms:{},vertexShader:'',fragmentShader:''}
      material.onBeforeCompile(shader)
      assert.equal(shader.uniforms.approachRange,range)
    }
    const road=['azur','summit','dune'].includes(id)
    for(const level of [0,1,2,3,1]){
      track.setQuality(level)
      assert.equal(range.value,road ? [1,1,1.31,1.8][level] : 1)
    }
  }
})
