import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {pavementMap} from '../src/pavement.js'
import {aerialUniforms,cloudVolume,configureAir,updateAir} from '../src/daylight.js'
import {drySurface,rainSurface,wetEnamel} from '../src/wetroad.js'

test('pavement has repeatable stone normals, sparse tar patches and a shared rain/dry texture',()=>{
  const track={length:2890,lampSpacing:27,lampOffset:9}
  const rain=rainSurface(track,null)
  const stone=rain.userData.road.pavement.value
  assert.deepEqual(stone.image.data,pavementMap().image.data)
  assert.ok(stone.generateMipmaps)
  let x=0,y=0,sealed=0
  const pixels=stone.image.data
  for(let i=0;i<pixels.length;i+=4){
    x+=pixels[i];y+=pixels[i+1]
    if(pixels[i+3]>50)sealed++
  }
  const count=pixels.length/4
  assert.ok(Math.abs(x/count-128)<2&&Math.abs(y/count-128)<2)
  assert.ok(sealed/count>.01&&sealed/count<.3)
  for(const mat of [rain,drySurface(null,rain),wetEnamel(new T.MeshLambertMaterial(),rain)]){
    const shader={uniforms:{},vertexShader:'',fragmentShader:''}
    mat.onBeforeCompile(shader)
    assert.equal(shader.uniforms.pavement.value,stone)
  }
})

test('cumulus density is cached, periodic, single-channel and filtered',()=>{
  const volume=cloudVolume()
  assert.equal(cloudVolume(),volume)
  assert.equal(volume.wrapR,T.RepeatWrapping)
  assert.equal(volume.format,T.RedFormat)
  assert.equal(volume.image.data.length,64**3)
  assert.ok(volume.image.data.some(v=>v>195))
  assert.ok(volume.image.data.some(v=>v<47))
})

test('sunlight scattering traces the active view and drops stale shadow maps at night or in orbit',()=>{
  const camera=new T.PerspectiveCamera()
  camera.position.set(185,3,-214)
  camera.updateMatrixWorld()
  const scene=new T.Scene()
  const light=new T.DirectionalLight()
  light.shadow.map=new T.WebGLRenderTarget(32,32)
  light.shadow.matrix.makeScale(.01,.01,.01)
  const sky={night:{value:false},gold:{value:.2},front:{value:0},wind:{value:1},sun:{value:new T.Vector3(0,1,0)}}
  scene.userData.atmosphere={light,sky,venue:'azur'}
  sky.cloudSteps={value:0}
  configureAir(scene,{quality:3,preset:8})
  assert.equal(sky.cloudSteps.value,10)
  configureAir(scene,{quality:1,preset:8})
  assert.equal(sky.cloudSteps.value,0)
  const u=aerialUniforms()
  updateAir(u,scene,camera)
  assert.ok(u.air.value.x>0)
  assert.equal(u.sunShadows.value,light.shadow.map.texture)
  assert.ok(Math.abs(u.viewToSun.value.elements[12]-1.85)<1e-6)
  configureAir(scene,{quality:3,preset:4},0)
  camera.position.y=-2
  updateAir(u,scene,camera)
  assert.deepEqual(u.air.value.toArray(),[0,0,0,0])
  camera.position.y=1.5
  sky.night.value=true
  updateAir(u,scene,camera)
  assert.equal(u.air.value.x,0)
  assert.equal(u.sunShadows.value,null)
  updateAir(u,new T.Scene(),camera)
  assert.deepEqual(u.air.value.toArray(),[0,0,0,0])
})
