import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTrack} from '../../src/track.js'
import {Client,finish,keys,Sprint} from './sprint.mjs'
import {host} from './host.mjs'

const track=createTrack(null,'azur')
const frames=(s,n)=>{for(let i=0;i<n;i++)s.advance()}
const input=(seq,buttons=0)=>({seq,ready:true,buttons})
const packet=(s,i)=>structuredClone(s.snapshot(i))

test('one local driver per seat, immediate input, correction and stale snapshots',()=>{
  const s=new Sprint(track)
  s.receive(0,input(1))
  frames(s,400)
  assert.equal(s.tick,-360,'no race with an empty seat')
  for(let i=0;i<12;i++){
    for(const j of [0,1])s.receive(j,input(i+2))
    frames(s,30)
  }
  assert.equal(s.tick,0)
  const client=new Client(track,1)
  const old=packet(s,1)
  client.reconcile(old)
  for(let i=0;i<12;i++)client.advance(keys.gas|keys.left)
  assert.ok(client.frame(1/60).cars[0].speed>0)
  assert.ok(client.race.cars[0].steer<0)
  assert.equal(s.drivers[1].race.cars[0].speed,0)
  frames(s,6)
  s.receive(1,input(20,keys.gas|keys.left))
  client.reconcile(packet(s,1))
  assert.equal(client.tick,12,'retained six ticks of pending input')
  frames(s,6)
  assert.deepEqual(client.lanes[1].cars[0],s.drivers[1].race.cars[0])
  client.reconcile(old)
  client.reconcile(packet(s,0))
  assert.equal(client.tick,12)
  frames(s,85)
  assert.equal(s.drivers[1].buttons,0,'loss of heartbeat clears held throttle')
  assert.equal(s.drivers[0].race.cars[0].s,0)
})

test('overlapping ghosts cannot push or tow one another',()=>{
  const s=new Sprint(track)
  s.tick=0
  const [a,b]=s.drivers.map(d=>d.race.cars[0])
  a.x=b.x=0
  a.speed=24
  for(let i=0;i<2;i++)s.receive(i,input(1))
  frames(s,45)
  assert.ok(a.s>b.s+5)
  assert.equal(b.speed,0)
  assert.equal(a.draft+a.impact+b.impact,0)
})

function post(link,data,headers={}){
  const {origin,hash}=new URL(link)
  return fetch(origin+'/input',{method:'POST',headers:{
    'Content-Type':'application/json',Origin:origin,Authorization:'Bearer '+hash.slice(1),...headers
  },body:JSON.stringify(data)})
}

test('private links control only their own seat, with no client-selected state',async t=>{
  await assert.rejects(host({ip:'0.0.0.0'}),/private IPv4/)
  const {links,server,sprint}=await host({port:0,manual:true})
  t.after(()=>server.close())
  const [a,b]=links
  assert.equal((await post(a,input(1),{Authorization:''})).status,403)
  assert.equal((await post(b,input(1),{Origin:'https://example.org'})).status,403)
  assert.equal((await post(a,{...input(1),index:1,s:finish(track)})).status,400)
  assert.equal((await post(a,input(1,32))).status,400)
  assert.equal((await post(a,input(2,keys.gas))).status,200)
  assert.equal((await post(a,input(1,0))).status,409)
  assert.equal(sprint.drivers[0].buttons,keys.gas)
  assert.equal(sprint.drivers[1].seq,0)
})

// Reuse the assisted digital steering exercise from tests/physics.mjs. Inputs
// travel over HTTP. Only the host clock is accelerated to keep this test short.
function driver(car){
  const bend=track.curvature(car.s+.22*car.speed)
  const error=car.x+.3*car.speed*car.heading
  const steer=Math.abs(error)>3.5?-Math.sign(error):Math.abs(bend)>.004?Math.sign(bend):0
  return keys.gas|(steer<0?keys.left:steer>0?keys.right:0)
}

for(const first of [0,1])test('two loopback clients finish independently, lead seat '+first,async t=>{
  const {links,server,sprint}=await host({port:0,manual:true})
  t.after(()=>server.close())
  const clients=links.map((_,i)=>new Client(track,i))
  let firstAt=null,complete=false
  for(let n=1;n<720;n++){
    const states=await Promise.all(clients.map(async(c,i)=>{
      const buttons=n>12+(i===first?0:12)?driver(c.lanes[i].cars[0]):0
      const reply=await post(links[i],input(n,buttons))
      assert.equal(reply.status,200)
      const snap=await reply.json()
      assert.equal(snap.index,i)
      c.reconcile(snap)
      assert.equal(c.frame(.25).cars[0].s,sprint.drivers[i].race.cars[0].s)
      return snap.cars.map(d=>d.time)
    }))
    assert.deepEqual(states[0],states[1])
    const times=states[0]
    if(times[first]!==null){
      firstAt??=times[first]
      assert.equal(times[first],firstAt,'winner time must not drift')
    }
    if(times[1-first]!==null){
      assert.ok(firstAt&&times[1-first]>firstAt)
      assert.ok(sprint.drivers.every(d=>d.race.cars[0].s>=finish(track)))
      t.diagnostic('Left / right in seconds  '+times.map(v=>v.toFixed(3)).join(' / '))
      complete=true
      break
    }
    frames(sprint,30)
  }
  assert.equal(complete,true)
})
