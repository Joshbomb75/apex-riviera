import test from 'node:test'
import assert from 'node:assert/strict'
import {courseCard} from '../src/courseCards.js'
import {coursePlot} from '../src/raceMap.js'
import {divePage} from '../src/dive/kit.js'
import * as route from '../src/dive/course.js'

test('Borealis · the picker, depth profile and timing map follow both real channels',()=>{
  const plot=coursePlot(route),card=courseCard('dive')
  assert.equal(card.length,route.length)
  assert.ok(card.text.includes('4.47 km'))
  assert.equal(plot.channels.length,2)
  const gate=route.gates[1]
  assert.deepEqual(plot.gates[1],plot.point(gate.s,gate.x))
  assert.deepEqual(plot.lower,plot.point(gate.s,gate.x2))
  assert.ok(Math.abs(plot.lower.y-plot.gates[1].y)>2)
  for(const [k,line] of plot.channels.entries()){
    assert.ok(card.outline.includes('points="'+line.join(' ')+'"'))
    for(const [i,point] of line.entries()){
      const s=route.split+(route.merge-route.split)*i/(line.length-1)
      const {x,y}=plot.point(s,route.reference(s,k+1).x)
      assert.deepEqual(point,[x.toFixed(1),y.toFixed(1)])
    }
  }
  const profile=card.text.split('aria-label="Elevation profile"')[1]
  const paths=[...profile.matchAll(/<polyline points="([^"]+)"/g)]
    .map(m=>m[1].split(' ').map(pair=>pair.split(',').map(Number)))
  assert.equal(paths.length,2)
  const [upper,lower]=paths
  assert.equal(Math.max(...lower.map(p=>p[1])),47)
  assert.ok(Math.max(...upper.map(p=>p[1]))<30)
  assert.ok(Math.abs(lower[0][0]-380*route.split/route.length)<1)
  assert.ok(Math.abs(lower.at(-1)[0]-380*route.merge/route.length)<1)
})

test('Borealis · the wheel can request each steering direction separately from depth',()=>{
  for(const [x,arrow] of [[-5,'→'],[20,'←']]){
    const c={s:route.gates[1].s,route:1,gates:1,air:true,vz:-42,vx:0,x,y:-11,
      vertical:0,depth:11,targetDepth:18}
    const read=edits=>{
      const lines=[]
      divePage({fillText(v){lines.push(v)},fillRect(){}},{...c,...edits},152,1)
      return lines
    }
    const labels=read({})
    assert.ok(labels.includes(arrow)&&labels.includes('↓ DIVE'))
    for(const edits of [{aided:true},{waterReverse:true},{capture:true},{vz:0}])
      assert.ok(!read(edits).some(v=>v==='←'||v==='→'))
  }
})
