import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {resetTyres,inertia} from '../src/tyres.js'
import {Race} from '../src/physics.js'
import {Recorder} from '../src/film.js'
import {contacts} from '../src/audio.js'
import {strikeBarrier} from '../src/barrier.js'

const {abs,max,min}=Math
const clamp=(v,a=0,b=1)=>max(a,min(b,v))
const straight={width:14,length:3000,curvature:()=>0}
const coast={steer:0,brake:0,throttle:.22}

test('a glancing hit rebounds, rotates over time and settles without spinning',()=>{
  for(const side of [-1,1])for(const angle of [.07,.10,.18,.28]){
    const race=new Race(straight,0), p=race.cars[0]
    Object.assign(p,{s:12,x:3*side,speed:58,gear:4,yaw:side*angle,heading:side*angle})
    resetTyres(p)
    let hit=0, strongest=0
    for(let i=0;i<4/step;i++){
      const oldYaw=p.yaw,oldSpeed=p.speed
      race.step(step,coast)
      if(!hit && p.wallTimer){
        assert.ok(p.speed<oldSpeed && p.heading*side<0)
        assert.ok(p.yawRate*side<0 && abs(oldYaw-p.yaw)<.005)
        hit=i
      }
      strongest=max(strongest,p.impact)
      if(hit && i-hit>1.5/step)break
    }
    assert.ok(hit && strongest>.18 && abs(p.yaw)<.2 && p.speed>30)
    assert.ok(p.x*side<7 && p.x*side>0 && abs(p.yawRate)<.1)
  }
})

test('a turning corner cannot extract kinetic energy from a barrier',()=>{
  for(const side of [-1,1])for(const yaw of [-2.1,-.7,-.08,0,.02,.08,.7,1.57,2.1]){
    for(const yawRate of [-2,0,2])for(const heading of [-.3,-.02,.02,.3,1.4]){
      const car={yaw,yawRate,heading,speed:52,wallTimer:0,impact:0,scrape:0}
      const energy=()=>car.speed**2+inertia*car.yawRate**2
      const before=energy()
      strikeBarrier({},car,side,step)
      assert.ok(energy()<=before+1e-8 && car.yaw===yaw)
    }
  }
})

test('loaded contact costs speed, fades after release and replays on the right side',()=>{
  const race=new Race(straight,0),p=race.cars[0]
  const film=new Recorder(race)
  Object.assign(p,{x:race.wall,heading:.012,yaw:.012,speed:55})
  strikeBarrier(race,p,1,step)
  const first=55-p.speed
  assert.ok(first<.5)
  p.heading=.012
  strikeBarrier(race,p,1,step)
  assert.ok(55-first-p.speed>first)
  race.time=4*step
  film.record(race,true)
  const replay=film.at(film.end).cars[0]
  assert.ok(replay.scrape>.9 && contacts(replay).pan>.6)
  assert.ok(contacts(replay).joint>contacts({...replay,scrape:0}).joint)
  assert.equal(contacts({...replay,speed:0}).scrape,0)
  p.x=0
  for(let i=0;i<60;i++)race.step(step,coast)
  assert.equal(p.scrape,0)
  p.scrape=1
  assert.ok(race.recover() && p.scrape===0)
})

// Time from the same braking marker to 10 m before the following corner.
// Only send wheel and pedal commands after placing the car. The second
// driver holds the throttle down, aims just outside the barrier, then
// returns to the same controller after two or more glancing contacts.
function sector(track,n,wet,assist,damage,ride) {
  const session=new Session(track,false,wet,3,0)
  const {race,player:p}=session
  session.countdown=0
  if(damage)race.enableDamage()
  assert.equal(race.damageEnabled,damage)
  const {start,end,dir}=track.turns[n]
  const finish=track.turns[n+1].start-10
  Object.assign(p,{s:start-95,x:-dir*4,speed:wet?57:71,gear:wet?5:6})
  resetTyres(p)
  let touches=0,contact=0,firstAngle,brake=0,before
  const {steeringLock,peakBraking}=race.tyres
  while(p.s<finish && race.time<24){
    const {s,speed:v,x,heading}=p
    const attack=ride && contact<.45
    const aim=attack?-dir*(s<start-40?4:8.95):0
    const look=max(13,.47*v)
    const turn=track.curvature(s+.11*v)
    const command=turn/(1-x*turn)+2*(aim-x)/look**2-2.25*heading/look
    const counter=assist?0:3.6*(p.beta-2.5*turn)+.45*(p.yawRate-turn*v)
    const steer=clamp(command/steeringLock(v)-counter,-1,1)
    const target=.91*race.speedLimit(s)
    const next=.91*race.speedLimit(s+3)
    const accel=(target-v)*3+(next**2-target**2)/6+.001*v*v
    const prev=p.wallTimer
    before=s
    session.tick({assist,wheel:true,steer,throttle:attack?1:clamp(accel/10),
      brake:attack?0:clamp(-accel/peakBraking(v))})
    if(p.wallTimer>prev){
      if(!touches) {
        firstAngle=abs(heading)*180/Math.PI
        assert.ok(p.s>=start && p.s<=end,'initial contact must be within the bend')
      }
      touches++
    }
    if(p.wallTimer)contact+=step
    brake=max(brake,p.brake)
  }
  assert.ok(p.s>=finish,'both runs must complete the next straight')
  if(ride)assert.ok(touches>=2 && firstAngle<8 && contact>=.45)
  else assert.ok(!touches && brake>.2 && !p.warnings)
  return race.time-step*(p.s-finish)/(p.s-before)
}

for(const [id,n] of [['azur',0],['summit',1],['dune',4]]){
  const track=createTrack(null,id)
  test(track.name+' T'+(n+1)+' · clean braking beats a shallow wall ride before penalties',t=>{
    for(const wet of [false,true])for(const assist of [false,true])for(const damage of [false,true]){
      const run=ride=>sector(track,n,wet,assist,damage,ride)
      const clean=run(false),ride=run(true)
      t.diagnostic([wet?'wet':'dry',assist?'assisted':'aids off',damage?'damage':'no damage',
        clean.toFixed(3),ride.toFixed(3),'+'+(ride-clean).toFixed(3)+' s'].join(' / '))
      assert.ok(clean<ride)
    }
  })
}
