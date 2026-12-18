import test from 'node:test'
import assert from 'node:assert/strict'
import {courses,loadSource,incident,landing,turningDive} from '../scripts/playtest/4.11.3/pavement.mjs'
import {sector,setupIncident} from './pavement-scenes.mjs'
import {scenarios} from './contact-scenes.mjs'
import {dock,stationBends} from '../src/orbit/course.js'
import {reference,landing as slipway} from '../src/dive/course.js'
import {strikeBarrier} from '../src/barrier.js'
import {resetTyres,tyreForces} from '../src/tyres.js'

const source=await loadSource()
const dt=1/120
for(const course of courses){
  const start=options=>source.create(course,options)
  const flight=course==='canyon'||course==='fjord'
  // Aurora changes the lighting, the ramp supplies the water. The
  // station has one dry surface. Do not count either as a rain trial.
  const conditions=flight?[false,true]:[false]
  test(course+' · clean braking beats a loaded wall through the following straight',t=>{
    for(const wet of conditions)for(const stretch of course==='orbit'?['out','middle','back']:['out','back'])for(const aids of [false,true]){
      const run=ride=>sector(start({solo:true,laps:3,wet,assist:false}),stretch,ride,aids)
      const clean=run(false),ride=run(true)
      const label=[stretch,wet?'rain':'dry',aids?'ABS + TC':'aids off'].join(' / ')
      for(const r of [clean,ride]){
        assert.ok(r.reached&&r.clear&&!r.air&&!r.resets,label)
        assert.ok(r.maxYaw<.4&&r.slowest>15,label)
      }
      for(const key of ['entrance','speed','finish'])assert.equal(ride[key],clean[key])
      assert.ok(ride.first>0&&ride.firstAngle<8&&ride.hits>=2&&ride.contact>=.45,label)
      assert.ok(ride.loadedTicks*dt>=.35&&ride.pressureTicks*dt>=.50&&ride.peakLoad>.3&&ride.slowest<clean.slowest,label)
      assert.ok(!clean.loadedTicks&&clean.brake>.1,label)
      t.diagnostic([label,clean.time.toFixed(3),ride.time.toFixed(3),
        '+'+(ride.time-clean.time).toFixed(3)+' s'].join(' / '))
      assert.ok(clean.time<ride.time,label)
    }
  })

  test(course+' · both cars react and rejoin on both sides of the transformation',()=>{
    for(const wet of [false,true])for(const stretch of ['out','back'])for(const name of scenarios){
      const r=start({wet,assist:false})
      const reports=incident(r,stretch,name)
      assert.equal(r.road.time,r.time)
      assert.equal(reports.length,name==='pileup'?4:2)
      for(const [id,{hits,peakYaw,end,touches,load,slowest}] of reports.entries()){
        const c=r.road.cars[id]
        assert.ok(!c.roadSpec&&!r.cars[id].air)
        assert.ok(hits.length>0&&hits.length<=(name==='pileup'?2:1))
        assert.ok(hits[0].tick>10&&hits[0].tick<45&&hits[0].strength>.2)
        if(name==='tap')assert.ok(Math.abs(hits[0].rate)<.01)
        if(name==='quarter')assert.ok(hits[0].rate<-.45)
        if(name==='squeeze'){
          assert.ok(hits[0].rate>1)
          if(id===1)assert.ok(c.stability&&touches>1&&load>.2&&slowest<40)
        }
        assert.ok(peakYaw<.4&&end.speed>30&&end.clear&&!end.resets)
        assert.ok(Math.abs(end.beta)<.02&&Math.abs(end.rate)<.2&&Math.abs(end.x)<5.5)
      }
      const [a,b]=reports.map(row=>row.hits[0])
      if(name==='tap'||name==='quarter'){
        assert.ok(a.speed<49&&b.speed>43&&b.s-a.s>=5.4)
      }
    }
  })

  test(course+' · sustained pressure costs grip with steering help and rearms only after clearance',()=>{
    for(const side of [-1,1])for(const assist of [false,true]){
      const r=start({solo:true,assist})
      r.countdown=0
      const d=r.road.cars[0]
      r.road.configureCar(d,{assist})
      const wall=flight?8.95:r.road.wall
      Object.assign(d,{x:side*wall,s:20,speed:55,gear:4,heading:.05*side,yaw:0,power:12})
      resetTyres(d)
      strikeBarrier(r.road,d,side,dt)
      assert.ok(d.impact>0&&d.wallLoad===0)
      const afterBrush=d.speed
      // A varying squeeze can briefly unload a wheel. Elapsed time
      // alone cannot restart impact feedback before actual separation.
      for(let i=0;i<24;i++){
        Object.assign(d,{heading:side*(i%8?.004:.08),impact:0,wallTimer:i%8?.22:0})
        strikeBarrier(r.road,d,side,dt)
        assert.equal(d.impact,0)
      }
      assert.ok(d.speed<afterBrush-5&&d.wallLoad>.9)
      const grip=load=>{
        const probe=structuredClone(d)
        Object.assign(probe,{steer:.08*side,wallLoad:load,yawRate:0,beta:0})
        tyreForces(probe,r.road.playerTyres,false,dt)
        return Math.abs(probe.lateral)
      }
      assert.ok(grip(d.wallLoad)<grip(0))
      assert.equal(d.stability,assist)
      Object.assign(r.player,{s:20,x:0,speed:40})
      r.tick(dt,{assist})
      assert.equal(d.wallSide,0)
      d.heading=.08*side
      strikeBarrier(r.road,d,side,dt)
      assert.ok(d.impact>.15)
      assert.ok(r.recover())
      assert.equal(d.scrape+d.wallTimer+d.wallLoad+d.contactRecovery,0)
      assert.equal(r.player.scrape,0)
    }
  })

  test(course+' · independent pile-up latches clear only for the recovering car',()=>{
    const race=start({assist:false})
    const drive=setupIncident(race,'out','pileup')
    for(let i=0;i<36;i++)race.tick(dt,drive(i))
    const pairs=race.road.touches
    assert.ok(pairs[1]&&pairs[5])
    assert.ok(race.recover())
    assert.ok(!pairs[1]&&pairs[5])
  })

  test(course+' · steering help lets a squeezed player rejoin from either side',()=>{
    for(const wet of conditions)for(const back of [false,true])for(const side of [-1,1]){
      const race=start({assist:true,wet})
      const road=race.road,wall=flight?race.route.width/2-1.05:road.wall
      const s=back?({canyon:1150,fjord:1650,orbit:dock+166,dive:slipway+20})[course]:24
      const rival=side>0?2:1
      race.countdown=0
      race.time=5
      for(const c of race.cars.slice(1))if(c.id!==rival)c.finishTime=0
      function place(id,pos,x,speed,heading){
        const c=race.cars[id],d=road.cars[id]
        Object.assign(c,{s:pos,x,speed,gear:3,heading,gates:back?(race.route?.gates.length??3):0})
        if(course==='dive'&&back)Object.assign(c,{wetTyres:.98,y:reference(pos).y})
        Object.assign(d,{s:pos,x,speed,gear:3,heading,yaw:heading,lane:x,gridLane:x})
        resetTyres(d)
      }
      place(0,s+3,side*(wall-.21),42,0)
      place(rival,s,side*(wall-3.4),44,side*.17)
      const d=road.cars[0]
      let hits=0,load=0,slowest=42
      for(let i=0;i<420;i++){
        race.tick(dt,{assist:true,tc:true,abs:true,steer:i<75?side:0,throttle:i<90?.25:.92})
        if(d.wallTimer===.24)hits++
        load=Math.max(load,d.wallLoad)
        slowest=Math.min(slowest,d.speed)
      }
      assert.ok(d.stability&&hits>=3&&load>.2&&slowest<41)
      for(const id of [0,rival]){
        const c=race.cars[id]
        assert.ok(!c.resets&&!c.air&&!road.cars[id].wallTimer)
        assert.ok(c.speed>30&&Math.abs(c.x)<5&&Math.abs(c.heading)<.15)
      }
    }
  })

  test(course+' · five-car landings keep the chosen controls through first wheel contact',()=>{
    for(const wet of conditions)for(const manual of [false,true]){
      const {launch,contact,post,field}=landing(source,course,wet,manual)
      assert.ok(launch&&contact&&post)
      assert.equal(field.length,5)
      for(const c of field)assert.ok(c.start&&c.end&&!c.resets&&!c.impact)
      assert.equal(post.gates,course==='canyon'?2:3)
      assert.equal(post.manual,manual)
      for(const key of ['assist','abs','tc'])assert.equal(post[key],!manual)
      assert.ok(post.s>contact.s&&!post.wall&&!post.scrape)
      assert.ok(Math.abs(post.speed-contact.speed)<.5&&contact.gear===post.gear)
      if(course==='dive')assert.equal(post.wetTyres,1)
    }
  })
}

test('Borealis · braking beats pressure at the measured ramp exits and faster staged starts',()=>{
  // Measured at 95 m before the bend on both channels. Keep the
  // artificially fast rolling starts that exposed the same exploit.
  const entries=[
    {speed:58.04,wetTyres:.8772,aimAt:55,over:.3},
    {speed:58.55,wetTyres:.8754,aimAt:55,over:.4},
    {speed:64,wetTyres:.82,over:.25},
    {speed:69,wetTyres:.876,over:.25}
  ]
  for(const entry of entries)for(const aids of [false,true]){
    const run=ride=>sector(source.create('dive',{solo:true,laps:3,assist:false}),'back',ride,aids,entry)
    const clean=run(false),ride=run(true)
    assert.ok(clean.reached&&!clean.loadedTicks&&clean.brake>.1)
    assert.ok(ride.reached&&ride.clear&&ride.first>=0&&ride.firstAngle<8)
    assert.ok(ride.loadedTicks>=42&&ride.pressureTicks>=60)
    assert.ok(clean.time<ride.time)
  }
})

test('Borealis · braking beats early rail pressure from both live water exits',()=>{
  for(const channel of [1,2])for(const [pace,apex] of [[1,1],[1.07,3.8]]){
    const run=(ride,aimAt)=>sector(source.create('dive',{solo:true,assist:true}),'back',ride,false,
      {channel,aimAt,over:2.5,pace,apex})
    const clean=run(false,0)
    assert.ok(clean.reached&&!clean.hits&&!clean.resets&&clean.brake>0)
    for(const aimAt of [74,77]){
      const rail=run(true,aimAt)
      assert.ok(rail.reached&&rail.first<0&&rail.pressureTicks>0&&!rail.resets&&rail.clear)
      assert.ok(rail.time>clean.time,JSON.stringify({channel,pace,aimAt,clean,rail}))
    }
  }
})

test('Borealis · a submerged rear hit still changes a turn, without the road contact solver',()=>{
  const run=name=>turningDive(source,name).history
  const hit=run('rear'),miss=run('clear')
  const turn=hit[2].cars[0],free=miss[2].cars[0]
  assert.ok(hit[0].cars.every(c=>c[9]>0))
  assert.ok(miss[0].cars.every(c=>!c[9]))
  assert.ok(Math.abs(turn[0]-806.3654288181144)<1e-6)
  assert.ok(Math.abs(turn[3]-.1585564521752829)<1e-6)
  assert.ok(turn[0]-free[0]>5&&Math.abs(turn[3]-free[3])>.01)
})

test('Earthrise · a light touch preserves excess speed carried through capture',()=>{
  for(const side of [-1,1])for(const speed of [97,98,101,105])for(const other of [97,speed]){
    const race=source.create('orbit',{assist:false})
    const [p,q]=race.cars
    const place=(c,x,v,heading)=>{
      Object.assign(c,{gates:3,s:dock+132,x,speed:v,heading})
      Object.assign(race.road.cars[c.id],{s:c.s,x,speed:v,heading,yaw:heading})
    }
    place(p,0,speed,.001*side)
    place(q,side*2.03171,other,0)
    race.contacts()
    assert.ok(p.impact>0&&p.impact<.03)
    assert.ok(speed-p.speed>=0&&speed-p.speed<.1)
    assert.ok(other-q.speed>=0&&other-q.speed<.1)
    const d=race.road.cars[0]
    Object.assign(d,{speed,heading:.001*side,yaw:.001*side,yawRate:0})
    strikeBarrier(race.road,d,side,dt)
    assert.ok(d.speed<speed&&speed-d.speed<.1)
  }
})

for(const [x,angle,progress] of [[8.8,1.15,.35],[9.5,178*Math.PI/180,.65]]){
  test('a rival pinned nose-first at '+x+' m can reverse off either rail and rejoin without a reset',()=>{
    for(const bend of stationBends)for(const side of [-1,1]){
      const r=source.create('orbit',{cars:2,laps:3})
      const c=r.cars[1],d=r.road.cars[1]
      r.time=5
      r.countdown=0
      const s=bend.start+progress*(bend.end-bend.start)
      Object.assign(c,{s,x:x*side,gates:3,gear:1,heading:side*angle})
      r.attach(c)
      d.yaw=d.heading=c.heading
      let backed=false
      for(let i=0;i<8/dt;i++){
        const speed=c.speed
        r.tick(dt)
        if(c.gear<0){
          if(!backed)assert.ok(speed<=.25)
          assert.ok(c.speed<=8)
          backed=true
        }
        assert.ok(!c.resets&&!c.ghost)
      }
      assert.ok(backed&&c.gear>0&&c.s>s+40&&!d.wallTimer)
      assert.ok(Math.abs(c.x)<5.5&&Math.abs(c.heading)<.2)
    }
  })
}
