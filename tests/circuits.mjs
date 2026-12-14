import test from 'node:test'
import assert from 'node:assert/strict'
import {circuits,elevation} from '../src/circuits.js'
import {createTrack} from '../src/track.js'
import {Session,step} from '../src/session.js'
import {Benchmark} from '../src/benchmark.js'

test('circuit IDs are unique and default to Port Azur',()=>{
  assert.deepEqual(circuits.map(c=>c.id),['azur','summit','dune'])
  assert.equal(createTrack().name,'Port Azur')
  assert.equal(createTrack(null,'unknown').id,'azur')
})

for(const circuit of circuits){
  const t=createTrack(null,circuit.id)
  test(t.name+' has a continuous, non-intersecting racing surface and flat grid',()=>{
    assert.equal(t.name,circuit.name)
    assert.equal(t.turns.length,circuit.layout.length)
    assert.equal(t.sample(-.42).pos.distanceTo(t.sample(t.length-.42).pos),0)
    const points=[]
    let low=Infinity,high=-Infinity
    for(let s=0;s<t.length;s+=8){
      const {pos,forward,right,up}=t.sample(s)
      const {x,y,z}=pos
      assert.ok(Math.abs(y-elevation(t.id,x,z))<.001)
      assert.ok(x>=t.bounds.minX&&x<=t.bounds.maxX&&z>=t.bounds.minZ&&z<=t.bounds.maxZ)
      assert.ok(Math.abs(forward.y)<.13&&Math.abs(right.y)<.09&&up.y>.98)
      assert.ok(Math.abs(forward.dot(right))<.0001)
      assert.ok(Math.abs(t.curvature(s))<1/45)
      // Leave room for both road widths and scenery between distant straights.
      for(let i=0;i<points.length;i++){
        const ds=s-i*8
        if(ds>45&&t.length-ds>45)
          assert.ok((points[i].x-x)**2+(points[i].z-z)**2>25**2)
      }
      points.push(pos)
      low=Math.min(low,y)
      high=Math.max(high,y)
    }
    if(t.id==='summit')assert.ok(high-low>70)
    if(t.id==='dune')assert.ok(t.turns[0].start+t.length-t.turns.at(-1).end>1000)
    const classic=t.id==='azur'
    for(let s=classic?-105:-155;s<=(classic?128:220);s+=1){
      const {x,y,z}=t.sample(s).pos
      assert.ok(Math.hypot(x,y-4,z+s)<.001)
      assert.equal(t.elevation(16.5,-s),4)
    }
  })
  if(t.id==='azur')continue
  for(const wet of [false,true])test(t.name+' completes three laps with seven cars in '+(wet?'rain':'dry conditions'),()=>{
    const session=new Session(t,false,wet),pilot=new Benchmark(),race=session.race
    const finished=new Set()
    let top=0
    // Advance beyond the player's flag to check the back of the field too.
    while(race.time<490&&finished.size<race.cars.length){
      race.step(step,pilot.control(session))
      race.surface.step(race.cars,step)
      for(const c of race.cars)if(c.s>=session.finish)finished.add(c.id)
      top=Math.max(top,session.player.speed)
    }
    assert.equal(finished.size,7)
    assert.ok(top>80)
    for(const c of race.cars)assert.ok(Number.isFinite(c.s+c.speed+c.x))
  })
}
