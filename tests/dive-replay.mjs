import test from 'node:test'
import assert from 'node:assert/strict'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import {FlightReplay} from '../src/flight/replay.js'

test('Dive replay retains the chosen line, panel poses and submerged tyre contact across random seeks',()=>{
  const race=new DiveRace({solo:true}),clip=new FlightReplay()
  const fields=['canopy','covers','jets','fins','wetTyres','y','current','depth','targetDepth','vertical','thrust']
  const keyframes=[]
  let lastAir=false
  for(let i=0;i<10000&&!race.finishTime;i++){
    race.tick(1/120,{throttle:1,pitch:race.player.air&&!race.player.gates?-1:0})
    clip.record(race)
    const p=race.player
    if(p.air!==lastAir||i%127===0)keyframes.push([race.time,{...p}])
    lastAir=p.air
  }
  assert.ok(race.finishTime>0)
  assert.equal(race.player.resets,0)
  assert.ok(keyframes.some(([,p])=>p.route===2&&p.depth>45))
  for(const [t,p] of keyframes.reverse()){
    const frame=clip.at(t),q=frame.player
    assert.equal(frame.course,'dive')
    for(const k of ['route','selection','air','gates','lap'])assert.equal(q[k],p[k],k+' at '+t)
    for(const k of fields)assert.ok(Math.abs(q[k]-p[k])<.07,k+' at '+t+' '+q[k]+' vs '+p[k])
    if(!p.air&&p.y<0)assert.ok(q.y<0)
  }
})

test('All five cars coast to a wheel lock, then spin up only after contact, also between replay samples',()=>{
  const race=new DiveRace(),clip=new FlightReplay(),records=race.cars.map(()=>({}))
  for(let i=0;i<5400&&race.time<36;i++){
    race.tick(1/120,{throttle:1})
    clip.record(race)
    for(const c of race.cars){
      const r=records[c.id]
      if(c.air){
        if(!r.entry){
          r.entry=race.time
          r.initial=c.wheelOmega
          assert.ok(r.initial>50)
        }
        if(race.time-r.entry>.06&&race.time-r.entry<.1)
          assert.ok(c.wheelOmega>0&&c.wheelOmega<.6*r.initial)
        if(race.time-r.entry>.5){
          r.angle??=c.spin
          assert.equal(c.wheelOmega,0)
          assert.equal(c.spin,r.angle)
        }
      }else if(r.entry){
        if(!r.contact){
          r.contact=race.time
          assert.equal(c.wheelOmega,0)
        }
        if(race.time-r.contact>.13)assert.ok(c.wheelOmega>c.speed/.36*.96)
      }
    }
  }
  for(const [i,r] of records.entries()){
    assert.ok(r.contact>r.entry+12)
    for(const t of [r.contact-.001,r.entry+7.018,r.entry+.925]){
      const c=clip.at(t).cars[i]
      assert.ok(c.air&&c.speed>35)
      assert.equal(c.spin,r.angle)
      assert.equal(c.wheelOmega,0)
      assert.ok(c.impeller>0)
    }
    assert.ok(clip.at(r.contact+.12).cars[i].wheelOmega>80)
  }
})

// Delay the throttle to put release and contact in each of the four
// possible phases of a 30 Hz sample. Seek backwards through the clip.
for(const Simulation of [DiveRace,OrbitRace]){
  test(Simulation.name+' jet commands follow the live ticks from launch to tyre contact',()=>{
    const phases=new Set(),landings=new Set()
    for(const delay of [0,1,2,3]){
      const race=new Simulation({solo:true}),clip=new FlightReplay()
      race.countdown=0
      const rows=[]
      let launch,contact
      for(let i=0;i<5400&&!contact;i++){
        const air=race.player.air
        race.tick(1/120,{throttle:+(i>=delay)})
        clip.record(race)
        const p=race.player
        if(!air&&p.air)launch=i+1
        if(air&&!p.air)contact=i+1
        const {thrust,reverse,jetX,jetY,vx,vz,wetTyres,vertical}=p
        rows.push({time:race.time,air:p.air,thrust,reverse,jetX,jetY,vx,vz,wetTyres,vertical})
      }
      assert.ok(launch&&contact&&!race.player.resets)
      phases.add(launch%4)
      landings.add(contact%4)
      for(let i=0;i<5;i++){
        race.tick(1/120,{throttle:1})
        clip.record(race)
      }
      for(const row of rows.reverse()){
        const p=clip.at(row.time).player
        assert.equal(p.air,row.air)
        for(const k of ['thrust','reverse','jetX','jetY'])
          assert.ok(Math.abs(p[k]-row[k])<.004,k+' at '+row.time+' '+p[k]+' vs '+row[k])
        // A rounded velocity can flip a docking prompt or a unit reading.
        assert.equal(p.vx,row.vx)
        assert.equal(p.vz,row.vz)
        if(Simulation===DiveRace){
          assert.ok(Math.abs(p.wetTyres-row.wetTyres)<.002)
          assert.equal(p.vertical,row.vertical)
        }
      }
    }
    assert.equal(phases.size,4)
    assert.equal(landings.size,4)
  })
}

test('Jet replay stays bounded through wrap, skipped samples and a change of course',()=>{
  const clip=new FlightReplay()
  for(const Simulation of [DiveRace,OrbitRace]){
    const race=new Simulation()
    race.player.shiftDenied=.15
    clip.record(race)
    const bytes=[...Object.values(clip),...Object.values(clip.impacts)]
      .reduce((n,a)=>n+(a?.byteLength??0),0)
    assert.ok(bytes<(Simulation===DiveRace?24:18)*1e6)
    const wrap=clip.times.length*4
    const push=(tick,active)=>{
      race.time=tick/120
      for(const c of race.cars){
        c.air=true
        c.thrust=active?(c.id+1)*.15:0
        c.jetX=active?-.77:0
        c.vz=active?-62:0
        const crossing=(wrap-10.5+c.id)/120
        if(race.time>=crossing)c.finishTime=crossing
      }
      clip.record(race)
    }
    for(let tick=1;tick<=wrap;tick++)push(tick,tick<wrap)
    push(wrap+3,true)
    push(wrap+4,false)
    assert.ok(clip.start>0)
    clip.record(race)
    for(const c of race.cars){
      assert.equal(clip.at(c.finishTime-.001).cars[c.id].finishTime,null)
      assert.equal(clip.at(c.finishTime).cars[c.id].finishTime,c.finishTime)
    }
    for(const c of clip.at((wrap+3.75)/120).cars){
      assert.ok(Math.abs(c.thrust-(c.id+1)*.15)<.002)
      assert.ok(Math.abs(c.jetX+.77)<.004)
      assert.equal(c.vz,-62)
    }
    // Two absent ticks interpolate between silent endpoints. No old burn
    // from the first lap should be left in their circular buffer slots.
    for(const c of clip.at((wrap+2)/120).cars)
      assert.deepEqual([c.thrust,c.jetX,c.vz],[0,0,0])
    clip.record(new Simulation())
    assert.ok(clip.at(0).cars.every(c=>c.finishTime===null))
  }
})

test('a long-running clock still records four ticks per pose after a rewind',()=>{
  const clip=new FlightReplay()
  // Accumulating the live dt for 52 minutes used to miss the first
  // tick of a new pose and overwrite both commands and rejected shifts.
  const dt=1/120
  let clock=0
  for(let i=0;i<52*60*120;i++)clock+=dt
  for(const phase of [3,2,1,0]){
    const race=new DiveRace({solo:true}),p=race.player
    race.time=clock+phase*dt
    p.air=true
    const times=[]
    for(let i=phase;i<=120;i++){
      const pulse=i>=40&&i<=47&&i%2===0
      p.shiftDenied=pulse?.5:0
      p.thrust=+pulse
      p.vz=pulse?-50:0
      times.push([race.time,pulse])
      clip.record(race)
      race.time+=dt
    }
    assert.equal(clip.start,times[0][0])
    assert.equal(clip.end,times.at(-1)[0])
    for(const [time,pulse] of times.reverse()){
      const c=clip.at(time).player
      assert.equal(c.thrust,+pulse)
      assert.equal(c.vz,pulse?-50:0)
      assert.equal(c.shiftDenied,pulse?.5:0)
    }
  }
})
