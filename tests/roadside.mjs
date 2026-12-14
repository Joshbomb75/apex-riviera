import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Vector3} from 'three'
import {roadsideTree,palmSkirt,foliageLight} from '../src/roadside.js'

function tree(x,kind,near){
  const poles=[],quads=[]
  const wood={pole(...args){poles.push(args)}}
  const leaves={quad(...args){quads.push(args)}}
  roadsideTree(wood,leaves,x,2,11,13,kind,.7,new Color(0xf4f8c7),near)
  return {poles,quads}
}

test('roadside branches are stable at a site and vary between neighbouring trees',()=>{
  const a=tree(15,0,true),b=tree(15,0,true)
  assert.deepEqual(a,b)
  assert.notEqual(a.quads[2][0].y,tree(25,0,true).quads[2][0].y)
  assert.ok(a.poles.length>10)
  const crown=new Set(a.quads.map(([p,q])=>(p.x+q.x)/2))
  assert.ok(crown.size>=7)
  const triangles=2*a.quads.length+a.poles.reduce((n,p)=>n+p[4]*2,0)
  assert.ok(triangles<=180)
})

test('distant trees use a pair of cutouts and every branch samples a single atlas tile',()=>{
  for(const kind of [0,1])for(const near of [false,true]){
    const {poles,quads}=tree(41,kind,near)
    if(!near){
      assert.equal(poles.length,0)
      assert.equal(quads.length,2)
    }
    for(const [a,b,c,d,color,u,v,U,V] of quads){
      for(const p of [a,b,c,d])assert.ok(p.toArray().every(Number.isFinite))
      assert.ok(color.toArray().every(Number.isFinite))
      assert.equal(Math.floor(2*u),Math.floor(2*U))
      assert.equal(Math.floor(2*v),Math.floor(2*V))
      assert.ok(Math.min(u,v,U,V)>0&&Math.max(u,v,U,V)<1)
    }
  }
})

test('palm skirts are attached below the live crown, never extending into the road',()=>{
  const p=new Vector3(21,10,-18),strip=[],tips=[]
  palmSkirt({quad(...q){strip.push(q)},tri(...t){tips.push(t)}},p,2.4)
  assert.ok(strip.length>12)
  for(const [a,b,c,d] of strip){
    assert.ok(a.distanceTo(p)<.3&&b.distanceTo(p)<.3)
    assert.ok(c.y<a.y&&d.y<b.y)
  }
  for(const [a,b,t] of tips){
    assert.ok(t.y<a.y&&t.y<b.y)
    assert.ok(Math.hypot(t.x-p.x,t.z-p.z)<1.1)
  }
})

test('foliage translucency follows the same moving sun and night switch as the rest of the circuit',()=>{
  const solar={sun:{value:new Vector3(0,1,0)}},night={value:0}
  const shader={uniforms:{},fragmentShader:'#include <normal_fragment_begin>\n#include <emissivemap_fragment>'}
  foliageLight(shader,solar,night)
  assert.equal(shader.uniforms.leafSun,solar.sun)
  assert.equal(shader.uniforms.leafDusk,night)
  assert.match(shader.fragmentShader,/transmission/)
  assert.match(shader.fragmentShader,/#include <emissivemap_fragment>/)
})
