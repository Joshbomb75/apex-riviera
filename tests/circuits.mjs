import test from 'node:test'
import assert from 'node:assert/strict'
import {circuits,elevation} from '../src/circuits.js'
import {Group,MeshLambertMaterial} from 'three'
import {createTrack,pitDividers} from '../src/track.js'
import {resetTyres} from '../src/tyres.js'
import {Recorder} from '../src/film.js'
import {Session,step} from '../src/session.js'
import {Benchmark} from '../src/benchmark.js'

test('circuit IDs are unique and default to Port Azur',()=>{
  assert.deepEqual(circuits.map(c=>c.id),['azur','summit','dune'])
  assert.equal(createTrack().name,'Port Azur')
  assert.equal(createTrack(null,'unknown').id,'azur')
})

test('both pit openings show the road limit and clear the car during live stops and replay seeks',()=>{
  for(const {id} of circuits){
    const scene=new Group(),track=createTrack(null,id)
    const update=pitDividers(scene,track,new MeshLambertMaterial({vertexColors:true}))
    update([])
    const [panels]=scene.children
    assert.equal(scene.children.length,1)
    assert.ok(panels.isInstancedMesh)
    panels.geometry.computeBoundingBox()
    const {min,max}=panels.geometry.boundingBox
    const matrix=panels.instanceMatrix.array
    const stations=Array.from({length:panels.count},(_,i)=>-matrix[16*i+14])
    const raised=matrix.slice()
    const height=i=>matrix[i*16+13]+max.y-4
    const at=z=>height(stations.findIndex(s=>Math.abs(s-z)<1.1))
    for(const [lo,hi] of [[-104,-52],[70,126]]){
      for(let z=lo;z<=hi;z++){
        const i=stations.findIndex(s=>Math.abs(z-s)<=max.z+.02)
        assert.ok(i>=0&&height(i)>.5,'visible at '+z)
        assert.equal(matrix[i*16+12]+min.x,9)
      }
    }
    update([{s:85,pitRequested:true,pitting:false}])
    assert.deepEqual(matrix,raised)
    update([{s:track.length+20,pitting:true}])
    assert.deepEqual(matrix,raised,'service must not open either divider')
    for(const [z,opening,other] of [[-104,-94,93],[72,82,-82]]){
      update([{s:track.length+z,pitting:true}])
      assert.ok(at(opening)>0&&at(opening)<.5,'gradual lowering')
      assert.ok(at(other)>.5,'other opening stays closed')
    }
    // A rival committing to a stop previously hid the wall from cars
    // running 20 m ahead or behind on the main straight.
    for(const [rival,driver] of [[-97,-75],[-75,-94],[82,104],[104,82]]){
      update([{s:track.length+driver},{s:track.length+rival,pitting:true}])
      assert.ok(at(rival)<0&&at(driver)>.5,'limit visible past rival')
    }
    function check(cars){
      update(cars)
      const p=cars[0],s=p.s-track.length
      // Padded envelope includes the front wing and rear crash structure.
      const dx=1.15*Math.abs(Math.cos(p.yaw))+2.9*Math.abs(Math.sin(p.yaw))
      if(!p.pitting||p.x+dx<9||p.x-dx>9+max.x)return
      let clear=0
      for(let i=0;i<stations.length;i++){
        if(Math.abs(s-stations[i])>3.15+max.z)continue
        assert.ok(height(i)<0,'divider intrudes at '+s)
        clear++
      }
      assert.ok(clear>=3)
      return s<0?'entry':'exit'
    }
    const session=new Session(track,false,id==='summit',3,0)
    session.countdown=0
    session.start=0
    Object.assign(session.player,{s:track.length-165.1,speed:79,gear:6})
    assert.ok(session.requestPit())
    const tape=new Recorder(session.race),times={}
    for(let i=0;i<30/step;i++){
      session.tick({assist:true,steer:0,throttle:0,brake:0})
      tape.record(session.race)
      const crossing=check(session.race.cars)
      if(crossing)times[crossing]??=session.race.time
      if(session.player.stops&&!session.player.pitting)break
    }
    assert.equal(session.player.stops,1)
    assert.deepEqual(matrix,raised)
    for(const phase of ['exit','entry','exit']){
      assert.ok(times[phase])
      assert.equal(check(tape.at(times[phase]).cars),phase)
    }
    // Different laps, one car entering while the other rejoins.
    update([{s:track.length-82,pitting:true},{s:track.length*2+93,pitting:true}])
    for(const z of [-82,93])assert.ok(at(z)<0)
    update(tape.at(0).cars)
    assert.deepEqual(matrix,raised)
    panels.dispose()
    panels.material.dispose()
    panels.geometry.dispose()
  }
})

test('pit release yields to a late lane change, a blocked exit and a car pulling away',()=>{
  const track=createTrack(null,'azur')
  const z=c=>c.s-track.length
  // Compare oriented car footprints on the straight, including the
  // front wing. A centre distance alone misses a crossing at an angle.
  function clear(a,b){
    const ds=a.s-b.s,dx=a.x-b.x
    if(Math.abs(ds)>6)return true
    const sin=Math.abs(Math.sin(a.yaw-b.yaw)),cos=Math.abs(Math.cos(a.yaw-b.yaw))
    const length=2.71*(1+cos)+1.015*sin,width=1.015*(1+cos)+2.71*sin
    return [a.yaw,b.yaw].some(yaw=>
      Math.abs(ds*Math.cos(yaw)+dx*Math.sin(yaw))>=length||
      Math.abs(dx*Math.cos(yaw)-ds*Math.sin(yaw))>=width)
  }
  // Let a real rival enter and take service. Stage the other driver
  // by station, lane and speed when the rival leaves the box.
  for(const [scenario,start,x,speed] of [
    ['crossing',-131,0,47],['stopped',102,7.2,0],['line',87.99,7.985,0],
    ['restart',43,6.8,17],['rejoin',-11,6.8,35],['dry',-11,7.2,35],
    ['pullout',84.99,7.985,0],['blocked',30,-4,0],['late',30,-4,0],
    ['clear',52,-4,60],['beside',92,5,0],['passing',84,7.2,0],['distant',-300,3,0]
  ]){
    const s=new Session(track,false,scenario!=='dry',3,1),[p,q]=s.race.cars
    s.countdown=0
    s.start=0
    s.race.time=50
    Object.assign(q,{s:track.length-165.1,x:-2.5,speed:60,gear:5})
    resetTyres(q)
    q.wear.fill(.75)
    const input={throttle:0,brake:1,steer:0,assist:true,digital:true,tc:true,abs:true}
    for(let i=0;i<24/step&&z(q)<38;i++)s.tick(input)
    assert.ok(q.pitting&&q.stops===1&&z(q)>=38)
    const parked=scenario==='stopped'||scenario==='line'
    const braking=['restart','rejoin','dry'].includes(scenario)
    const outside=['beside','passing','distant'].includes(scenario)
    const obstacle=scenario==='blocked'||scenario==='late'
    const place=(station,lane,v)=>{
      Object.assign(p,{s:track.length+station,x:lane,speed:v,gear:v>40?5:v?4:1})
      resetTyres(p)
    }
    s.lap=2
    place(start,x,speed)
    if(braking||scenario==='pullout'){
      input.digital=false
      input.assist=scenario==='restart'||scenario==='pullout'
    }
    let waited=false,stopped=false,blocked=false,turn=false
    for(let i=1;i<=15/step&&q.pitting;i++){
      if(scenario==='blocked'&&!blocked&&z(q)>=74){
        place(123,5,0)
        blocked=true
      }
      // A new obstruction just before the line leaves too little
      // braking distance to stop at 70 m. Use the remaining apron.
      if(scenario==='late'&&!blocked&&z(q)>=69.6){
        assert.ok(q.speed>16&&z(q)<70)
        place(102,7.2,0)
        blocked=true
      }
      const hold=outside||parked&&i<=520||braking&&z(p)>=67&&i<=580||
        obstacle&&i<=900||scenario==='pullout'&&i<=260
      if(scenario==='crossing'&&z(p)>=36)turn=true
      const before=q.speed
      s.tick({...input,throttle:hold?0:1,brake:hold?1:0,steer:turn?1:0})
      if(braking&&i===580)assert.ok(p.speed<.1&&z(p)>84&&z(p)<95,scenario)
      if(q.pitting)assert.ok(before-q.speed<.25,scenario+' sudden brake')
      waited||=q.pitWaiting
      stopped||=q.speed<.1
      assert.ok(clear(q,p),scenario+' at step '+i)
      if(parked&&i===520)assert.ok(q.speed<.1&&z(q)<=70)
      if(scenario==='late'&&i===900)
        assert.ok(blocked&&q.speed<.1&&z(q)>70&&z(q)<85.5&&q.x>10.5)
      if(scenario==='blocked'&&i===900)assert.ok(blocked&&q.speed<.1&&z(q)<117)
    }
    assert.ok(!q.pitting&&q.stops===1&&z(q)>=128,scenario)
    if(outside||scenario==='clear')assert.ok(!waited&&!stopped,scenario)
    if(scenario==='crossing')assert.ok(waited&&turn)
    if(parked||obstacle)assert.ok(stopped)
  }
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
