import test from 'node:test'
import assert from 'node:assert/strict'
import {CanyonRace} from '../src/flight/race.js'
import {resetTyres} from '../src/tyres.js'
import {sector} from './pavement-scenes.mjs'
import {landing} from '../scripts/playtest/4.11.3/pavement.mjs'

const {abs,sin,cos,PI}=Math
const dt=1/120

function place(r,id,s,x,speed,heading=0){
  const c=r.cars[id],d=r.road.cars[id]
  const gear=speed>82?7:speed>74?6:speed>65?5:speed>55?4:speed>44?3:speed>31?2:1
  Object.assign(c,{s,x,speed,heading,gear,gates:2})
  Object.assign(d,{s,x,speed,heading,gear,yaw:heading})
  resetTyres(d)
}

// Check the body normal against both road tangents. Body pitch alone
// cannot keep the wheels planted after a spin across a steep grade.
function checkPose(r,c){
  const d=r.road.cars[c.id],{route}=r
  const pitch=c.pitch-d.pitch,bank=c.bank-d.roll
  const right=-sin(bank),aft=sin(pitch)*cos(bank)
  const x=right*cos(c.heading)-aft*sin(c.heading)
  const z=right*sin(c.heading)+aft*cos(c.heading)
  const y=cos(pitch)*cos(bank),grade=route.rampAngle(c.s)
  assert.equal(c.y,route.sample(c.s).y)
  assert.ok(y>.98&&abs(x)<1e-9)
  assert.ok(abs(y*sin(grade)-z*(cos(grade)-c.x*route.curvature(c.s)))<1e-9)
}

test('Canyon follows the deck through a spin, road recovery and reverse on both slopes',()=>{
  for(const wet of [false,true])for(const manual of [false,true])for(const uphill of [false,true]){
    const r=new CanyonRace({solo:true,wet,assist:!manual})
    const q=r.route,p=r.player,d=r.road.cars[0]
    const s=uphill?q.south+100:q.turns[2].start+15
    const input={manual,assist:!manual,abs:!manual,tc:!manual}
    const step=controls=>{r.tick(dt,{...input,...controls});checkPose(r,p)}
    r.countdown=0
    for(const angle of [0,PI/2,PI*5/6,PI]){
      // Body rotated across momentum, still travelling down the road.
      place(r,0,s,3,12,angle)
      d.heading=0
      d.beta=angle
      d.brake=p.brake=1
      for(let i=0;i<240&&p.speed;i++){
        const before=p.s
        step({brake:1})
        assert.ok(p.s>=before-1e-6&&!p.impact)
      }
      assert.equal(p.speed,0)
      assert.ok(uphill?d.grade<-.1:d.grade>.1)
    }
    const stopped=p.s
    assert.ok(stopped>s+2&&r.recover())
    checkPose(r,p)
    assert.equal(p.s,stopped)
    assert.equal(p.x,0)
    for(let i=0;i<24;i++)step({brake:1})
    assert.equal(p.gear,1)
    step({})
    if(manual)step({shift:-1})
    for(let i=0;i<180;i++)step(manual?{throttle:1}:{brake:1})
    assert.ok(p.gear===-1&&p.s<stopped-3&&p.speed>3&&p.speed<=8)
    assert.ok(p.gates===2&&!p.air&&!p.deploy&&!d.wallTimer)
    assert.deepEqual(r.laps,[])
    assert.equal(p.resets,1)
  }
})

test('Canyon recomputes both cars’ heights after a shunt on the uphill approach',()=>{
  for(const wet of [false,true]){
    const r=new CanyonRace({cars:2,assist:false,wet})
    const s=r.route.south+90
    r.countdown=0
    r.time=5
    place(r,0,s,-3,47)
    place(r,1,s+5,-3,34)
    r.tick(dt,{throttle:.25,assist:false})
    for(const c of r.cars){
      assert.ok(c.impact>0)
      checkPose(r,c)
    }
    assert.ok(r.cars[1].s-r.player.s>5)
  }
})

test('Canyon rivals keep their line through braking, with room to pass on the bridge',()=>{
  const r=new CanyonRace({cars:2})
  const q=r.route,bot=r.cars[1]
  const lane=(s,speed)=>{
    place(r,1,s,-3,72)
    place(r,0,s+24,-3,speed)
    return r.traffic(bot,-3)
  }
  assert.equal(lane(q.bridge.start+100,56).lane,4)
  assert.equal(lane(q.south-100,56).lane,-3)
  assert.equal(lane(q.turns[2].start+15,0).lane,4)
  for(const wet of [false,true]){
    const race=new CanyonRace({wet,cars:5})
    for(let i=0;i<120*75&&!race.finishTime;i++){
      race.tick(dt,{throttle:1})
      for(const d of race.road.cars)if(d.contactRecovery||d.wallTimer)
        assert.fail('Unexpected contact at '+d.s+' m for car '+d.id)
    }
    assert.ok(race.finishTime)
    for(const c of race.cars)assert.ok(!c.resets&&c.gates===2&&c.s>q.south)
  }
})

// Same launch and contact samples as 4.13.2 at 120 Hz. Even a small
// tyre-life change from the new lap length alters speed before takeoff.
test('Canyon preserves the original Direct Manual takeoff and touchdown on both surfaces',()=>{
  const source={create:(course,options)=>new CanyonRace({course,...options})}
  for(const [wet,speed,station] of [
    [false,78.7894611763,1031.000296203],
    [true,76.8065849253,1032.818864800]
  ]){
    const {launch,contact,post,resets}=landing(source,'canyon',wet,true,true)
    assert.equal(resets,0)
    assert.ok(abs(launch.speed-speed)<1e-8&&abs(contact.s-station)<1e-7)
    assert.equal(contact.gates,2)
    assert.ok(post.manual&&!post.assist&&!post.abs&&!post.tc)
  }
})

// Rolling starts. The pursuer carries 7 m/s more from landing or from
// the last ridge bend. From here the rival drives itself and the only
// player inputs are full throttle and a third of the steering travel.
test('Canyon has room for a clean pass after landing and along the bridge in both conditions',()=>{
  for(const wet of [false,true])for(const runway of [false,true]){
    const r=new CanyonRace({cars:2,wet,laps:3}),q=r.route
    const [p,other]=r.cars
    const start=runway?q.cutoff:q.bridge.start
    const turn=runway?q.north:q.south
    const end=runway?q.turns[0].end+40:q.length
    const speed=runway?(wet?84:86):(wet?59:72)
    r.countdown=0
    r.time=20
    place(r,0,start,runway?2:0,speed)
    place(r,1,start+9,runway?-3.95:-3,speed-7)
    if(runway)p.deploy=other.deploy=.38
    let ahead,clear,braked=false
    for(let i=0;i<120*30&&p.s<end;i++){
      r.tick(dt,{throttle:1,steer:p.s<turn+45?1/3:0})
      const gap=p.s-other.s
      if(!ahead&&gap>0)ahead=p.s
      if(!clear&&gap>6)clear=p.s
      if(abs(gap)<6){
        const span=2.05+3.6*(p.deploy+other.deploy)
        assert.ok(abs(p.x-other.x)>span+1)
      }
      if(p.brake>.1)braked=true
      for(const c of r.cars){
        const d=r.road.cars[c.id]
        assert.ok(!c.resets&&!c.impact&&!d.contactRecovery&&!d.wallTimer)
        assert.ok(d.wall-abs(c.x)>1)
      }
    }
    assert.ok(ahead>start&&ahead<(runway?turn-75:q.bridge.end))
    assert.ok(clear>ahead&&clear<(runway?turn+30:q.bridge.end))
    assert.ok(braked&&p.s>=end&&p.s-other.s>6)
  }
})

function pressurePair(wet,aids,entry,steep=false){
  const run=attack=>{
    const r=new CanyonRace({solo:true,wet,laps:3,assist:false})
    return sector(r,'out',attack,aids,entry)
  }
  const clean=run(false),ride=run(true)
  for(const row of [clean,ride]){
    assert.ok(row.reached&&row.clear&&!row.air&&!row.resets)
    assert.ok(row.maxYaw<.4&&row.slowest>15)
  }
  assert.ok(!clean.loadedTicks&&clean.brake>.1)
  assert.ok(ride.first>0&&ride.hits>=2&&ride.contact>=.45)
  assert.ok(steep?ride.firstAngle>=8:ride.firstAngle<8)
  assert.ok(ride.loadedTicks>=42&&ride.pressureTicks>=60&&ride.peakLoad>.3)
  assert.ok(ride.slowest<clean.slowest&&clean.time<ride.time)
  return {clean,ride}
}

// Reuse the pressure test with the speeds seen 95 m before the climb
// on a standing Solo lap. Check the fastest times as well as each pair.
test('Canyon brakes from bridge speed through all three arcs faster than riding the wall',()=>{
  for(const wet of [false,true])for(const aids of [false,true]){
    const speed=wet?78.94:93.29
    let fastest=Infinity,loaded=Infinity
    for(const pace of [1,1.02,1.04,1.06]){
      const {clean,ride}=pressurePair(wet,aids,{speed,pace})
      fastest=Math.min(fastest,clean.time)
      loaded=Math.min(loaded,ride.time)
    }
    assert.ok(fastest+.2<loaded)
  }
})

// Stay on the power well beyond the wet brake cue. A shallow attack
// here could be faster than clean braking with ABS and TC switched on.
test('Canyon late wet braking beats shallow pressure on the uphill outside wall',()=>{
  for(const [speed,aimAt,over,pace] of [
    [91,72,.25,1],[91,72,.25,1.02],[91,62,.25,1],
    [85,72,.25,1],[95,72,.25,1],[89.69,60,.20,1]
  ]){
    pressurePair(true,true,{speed,aimAt,pace,over})
  }
})

// A later turn into the rail can rotate the rear against it while
// the front wheels unwind. Check these separately from shallow rubs.
for(const [speed,aimAt,over] of [
  [92.494,36.51,.382],[92.025,38.492,.508],
  [92.508,33.006,.471],[93.156,32.822,.472],[92.313,35.637,.419],[93.022,33.279,.429]
]){
  test(`Canyon hard wet impacts at ${speed} m/s lose to late braking`,()=>{
    pressurePair(true,true,{speed,aimAt,over,pace:1},true)
  })
}
