import {test} from 'node:test'
import assert from 'node:assert/strict'
import {roadProximity} from '../src/roadProximity.js'

function car(x=0,s=0){
  return {s,x,heading:0,yaw:0,gear:4,speed:50}
}

function grid(){
  const p=car(),q=car(-3)
  const race={time:0,cars:[p,q],track:{curvature:()=>0},gap(a,b){
    const d=b.s-a.s
    return d-1000*Math.round(d/1000)
  }}
  const read=roadProximity()
  let ms=0
  function draw(visible=true,dt=1/60,elapsed=1000*dt){
    race.time+=dt
    ms+=elapsed
    return read(race,p,visible,ms)
  }
  return {race,p,q,draw,read}
}

test('A close car on either side stays lit over the forward and lateral thresholds, then clears',()=>{
  for(const side of [-1,1]){
    const {draw,q}=grid()
    const bit=side<0?1:2
    q.x=side*4.5
    assert.equal(draw(),bit)
    q.s=3.6
    assert.equal(draw(),bit)
    q.s=1.6
    q.x=side*5.2
    assert.equal(draw(),bit)
    q.x=side*6
    assert.equal(draw(),0)
    q.x=side*5.2
    assert.equal(draw(),0)
  }
})

test('A closing front quarter can light before 3 m without a previous warning',()=>{
  const {race,p,q,draw}=grid()
  q.s=5.05
  q.x=-3
  q.speed=46
  assert.equal(draw(),0)
  assert.equal(draw(),0)
  p.heading=.08
  assert.equal(draw(),0)
  p.heading=-.08
  q.speed=53
  assert.equal(draw(),0)
  q.speed=46
  const before=structuredClone(race.cars)
  assert.equal(draw(),1)
  assert.deepEqual(race.cars,before)
  q.s=5.5
  assert.equal(draw(),0)
  q.s=4
  q.x=-.8
  assert.equal(draw(),0)
})

test('Use the short gap for lapped cars and the curved, common road frame on a turn',()=>{
  const {race,p,q,draw}=grid()
  p.s=999
  p.x=2.75
  p.heading=-.08
  p.speed=49.5
  q.s=3004.44
  q.x=0
  race.track.curvature=()=>.01
  p.yaw=.0272
  q.yaw=-.0272
  assert.equal(draw(),0)
  assert.equal(draw(),1)
  race.track.curvature=()=>-.01
  assert.equal(draw(),0)
  q.s=1993.01
  assert.equal(draw(),1)
  q.s=1993
  assert.equal(draw(),0)
})

test('A fresh rival on the same side cannot inherit another driver’s warning',()=>{
  const {race,q,draw}=grid()
  const next=car(-3,4),other=car(3)
  race.cars.push(next,other)
  assert.equal(draw(),3)
  q.s=10
  assert.equal(draw(),2)
  other.x=-5.2
  assert.equal(draw(),0)
  q.s=1
  assert.equal(draw(),1)
  race.cars.splice(1,1)
  assert.equal(draw(),0)
  q.s=4
  race.cars.push(q)
  assert.equal(draw(),0)
})

test('A changed view, time gap, recovery, pit control or reverse breaks the extension',()=>{
  for(const stop of [
    g=>g.draw(false),g=>g.draw(true,.125,16),g=>g.draw(true,.02,250),
    g=>g.draw(true,-.1,16),g=>g.draw(true,.02,-20),
    g=>{g.race.recoveryTime=g.race.time;return g.draw()},
    g=>{g.read.reset();return g.draw()},
    ...['p','q'].flatMap(id=>[
      g=>{g[id].pitting=true;return g.draw()},
      g=>{g[id].gear=-1;return g.draw()}
    ])
  ]){
    const g=grid()
    assert.equal(g.draw(),1)
    g.q.s=4
    assert.equal(g.draw(),1)
    assert.equal(g.draw(true,0,4),1)
    assert.equal(stop(g),0)
    for(const c of g.race.cars){c.pitting=false;c.gear=4}
    assert.equal(g.draw(),0)
  }
})

test('Stock side cues survive guided travel, looking back and reverse',()=>{
  const {p,q,draw}=grid()
  p.pitting=true
  assert.equal(draw(),1)
  p.pitting=false
  q.pitting=true
  q.x=3
  assert.equal(draw(),2)
  q.pitting=false
  p.gear=-1
  assert.equal(draw(false),2)
  assert.equal(draw(),2)
  q.s=3
  assert.equal(draw(),0)
})

test('Only extend on the same side of the driver and while both projected bodies overlap',()=>{
  const {abs,cos,sin}=Math
  const corners=(d,x,yaw)=>[-2.71,2.71].flatMap(s=>[-1.015,1.015].map(w=>
    [d+s*cos(yaw)-w*sin(yaw),x+s*sin(yaw)+w*cos(yaw)]))
  const interval=(pts,yaw)=>{
    const along=pts.map(([s,w])=>s*cos(yaw)+w*sin(yaw))
    return [Math.min(...along),Math.max(...along)]
  }
  for(const k of [-.012,0,.012])for(const a of [-.9,-.2,0,.2,.9])
    for(const b of [-.5,0,.5])for(const x of [-5.3,-3,-1.6,1.6,3,5.3])
      for(const d of [3.2,4.15,5.25,5.72]){
        const {race,p,q,draw}=grid()
        p.speed=60
        q.speed=20
        q.x=Math.sign(x)*3
        draw()
        race.track.curvature=()=>k
        p.yaw=a+k*d/2
        q.yaw=b-k*d/2
        q.s=d
        q.x=x
        const ds=d*(1-k*x/2)
        const adjacent=[a,b].every(yaw=>{
          const u=interval(corners(0,0,a),yaw),v=interval(corners(ds,x,b),yaw)
          return u[0]<v[1]&&v[0]<u[1]
        })
        const agrees=Math.sign(x)*(x*cos(a)-ds*sin(a))>=1.015
        assert.equal(draw(),adjacent&&agrees&&abs(x)<6?(x<0?1:2):0)
      }
})

test('Twelve physics steps are continuous at exactly 10 Hz, a longer gap still breaks the hold',()=>{
  for(const time of [0,5,65,300]){
    const {race,p,q,read}=grid()
    race.time=time
    let ms=3990.9999
    assert.equal(read(race,p,true,ms),1)
    q.s=4
    for(let i=0;i<10;i++){
      for(let tick=0;tick<12;tick++)race.time+=1/120
      ms+=100
      assert.equal(read(race,p,true,ms),1)
    }
    assert.equal(read(race,p,true,ms+100.01),0)
  }
  const {draw,q}=grid()
  assert.equal(draw(),1)
  q.s=4
  assert.equal(draw(true,13/120,100),0)
})
