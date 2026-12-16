import test from 'node:test'
import assert from 'node:assert/strict'
import {WheelCalibration, WheelTorque, readWheel, sanitizeWheel, wheelMatches} from '../src/wheelInput.js'
import {Race} from '../src/physics.js'

const frame = (axes = [.09,-1,1,0], buttons = [false,false,false]) =>
  ({name:'Test wheel', connected:true, axes, buttons, ffb:true, active:false})
const near = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual-expected) < tolerance, actual+' should be near '+expected)
const neutral = {steer:0, throttle:0, brake:0, upshift:false, downshift:false}

function calibrate() {
  const c = new WheelCalibration(frame())
  const samples = [
    frame(), frame([.97,-1,.995,0]), frame([-.89,-1,1,.01]),
    frame([.08,-1,-.92,0]), frame([.09,1,1,0]),
    frame(undefined,[true,false,false]), frame(undefined,[false,false,true])
  ]
  const stages = ['neutral','left','right','throttle','brake','upshift','downshift']
  for (const [i,sample] of samples.entries()) {
    assert.equal(c.stage, stages[i])
    assert.equal(c.index, i)
    assert.equal(c.result, null)
    assert.ok(c.capture(sample), c.error)
  }
  assert.equal(c.stage, 'done')
  assert.equal(c.index, 7)
  assert.ok(c.result)
  assert.ok(!c.capture(frame()) && !c.skip())
  return c.result
}

test('inverted steering, unequal stops, independent pedals and both paddles', () => {
  const profile = calibrate()
  assert.deepEqual(readWheel(profile,frame()),neutral)
  assert.deepEqual(readWheel(profile,frame([1,1,-1,0],[true,false,false])),
    {...neutral,steer:-1,throttle:1,brake:1,upshift:true})
  assert.deepEqual(readWheel(profile,frame([-1,-1,1,0],[false,false,true])),
    {...neutral,steer:1,downshift:true})
  const inputs = readWheel(profile,frame([.53,0,.04,0]),0)
  near(inputs.steer,-.5)
  near(inputs.throttle,.5)
  near(inputs.brake,.5)
  near(readWheel(profile,frame([-.40,-1,1,0]),0).steer,.5)
})

test('native eight-axis snapshot keeps high slider and button indices through JSON', () => {
  const f=frame([0,0,0,0,0,0,1,-1],Array(128).fill(false))
  const c=new WheelCalibration(f)
  function capture() { assert.ok(c.capture(JSON.parse(JSON.stringify(f))),c.error) }
  capture()
  f.axes[0]=-1
  capture()
  f.axes[0]=1
  capture()
  f.axes[0]=0
  f.axes[6]=-1
  capture()
  f.axes[6]=1
  f.axes[7]=1
  capture()
  f.axes[7]=-1
  f.buttons[126]=true
  capture()
  f.buttons[126]=false
  f.buttons[127]=true
  capture()
  const p=sanitizeWheel(JSON.parse(JSON.stringify(c.result)))
  assert.equal(p.throttle.axis,6)
  assert.equal(p.brake.axis,7)
  assert.deepEqual(readWheel(p,f),{...neutral,downshift:true})
})

test('neutral jitter is quiet, steering deadzone is adjustable and preserves lock', () => {
  const profile = calibrate()
  assert.deepEqual(readWheel(profile,frame([.10,-.995,.986,.01])),neutral)
  const raw = frame([.13,-1,1,0])
  assert.equal(readWheel(profile,raw,.05).steer,0)
  assert.ok(readWheel(profile,raw,0).steer < readWheel(profile,raw,.02).steer)
  assert.equal(readWheel(profile,frame([.97,-1,1,0]),.05).steer,-1)
  assert.equal(readWheel(profile,raw,NaN).steer,readWheel(profile,raw).steer)
})

test('combined pedals sharing an off-center axis never apply both at once', () => {
  for (const side of [-1,1]) {
    const f = frame([.04,0],[])
    const c = new WheelCalibration(f)
    // Simulate a native poller mutating one buffer instead of creating frames.
    for (const [a,b] of [[.04,0],[.04,-1],[.04,1],[.04+.9*side,1],[.04-.8*side,0]]) {
      f.axes[0] = a
      f.axes[1] = b
      assert.ok(c.capture(f),c.error)
    }
    assert.ok(c.skip() && c.skip())
    const p = c.result
    assert.equal(p.throttle.axis,p.brake.axis)
    assert.equal(p.upshift,null)
    assert.equal(p.downshift,null)
    assert.deepEqual(readWheel(p,frame([.04,0],[])),neutral)
    near(readWheel(p,frame([.04+.45*side,0],[])).throttle,.5)
    near(readWheel(p,frame([.04-.4*side,0],[])).brake,.5)
    for (let i=-100;i<=100;i++) {
      const v = readWheel(p,frame([i/100,0],[]))
      assert.equal(v.throttle*v.brake,0)
      assert.ok(v.throttle>=0 && v.throttle<=1 && v.brake>=0 && v.brake<=1)
    }
  }
})

test('bad captures can be retried without advancing or replacing the selected device', () => {
  const c = new WheelCalibration(null)
  const reject = f => {
    const before = c.stage
    assert.equal(c.capture(f),false)
    assert.equal(c.stage,before)
    assert.ok(c.error)
    assert.equal(c.result,null)
  }
  assert.equal(c.skip(),false)
  reject(null)
  assert.ok(c.capture(frame()))
  reject(frame())
  reject({...frame(),connected:false})
  reject({...frame(),name:'Different wheel'})
  reject(frame([1,-1,1]))
  reject(frame([1,0,1,0]))
  assert.ok(c.capture(frame([1,-1,1,0])))
  reject(frame([.8,-1,1,0]))
  reject(frame([.09,1,1,0]))
  assert.ok(c.capture(frame([-1,-1,1,0])))
  reject(frame([-1,-1,1,0]))
  assert.ok(c.capture(frame([.09,-1,-1,0])))
  reject(frame([.09,-1,-1,0]))
  reject(frame([.09,1,-1,0]))
  reject(frame([.09,-1,.77,0]))
  assert.ok(c.capture(frame([.09,1,1,0])))
  reject(frame())
  reject(frame(undefined,[true,true,false]))
  assert.ok(c.capture(frame(undefined,[true,false,false])))
  reject(frame(undefined,[true,false,false]))
  assert.ok(c.skip())
  assert.equal(c.error,'')
  assert.ok(readWheel(c.result,frame(undefined,[true,false,false])).upshift)
})

test('held switches are ignored and either paddle can be left unbound', () => {
  const f = frame([0,0],[false,true])
  const c = new WheelCalibration(f)
  for (const axes of [[0,0],[-1,0],[1,0],[0,1],[0,-1]]) {
    f.axes = axes
    assert.ok(c.capture(f))
  }
  assert.equal(c.capture(f),false)
  assert.ok(c.skip())
  f.buttons[0] = true
  assert.ok(c.capture(f))
  assert.equal(c.result.upshift,null)
  assert.equal(c.result.downshift,0)
})

test('disconnects, invalid snapshots and mismatched devices never produce driving commands', () => {
  const p = calibrate()
  for (const f of [null,{}, {...frame(),connected:false}, {...frame(),name:'Wheel B'},
    frame([0,0,0]), frame([0,0,0,0],[]), frame([0,NaN,0,0]), frame([0,0,2,0]),
    frame([0,,0,0]), frame(undefined,[0,false,false])]) {
    assert.equal(wheelMatches(p,f),false)
    assert.equal(readWheel(p,f),null)
  }
  assert.ok(wheelMatches(p,{...frame(),active:true}))
  assert.ok(wheelMatches(p,{...frame(),ffb:false}))
  assert.deepEqual(readWheel(p,frame()),neutral)
})

test('saved profiles are rebuilt from known fields with no force feedback permissions', () => {
  const p = calibrate()
  const raw = JSON.parse(JSON.stringify({...p,active:true,strength:1,ffb:true}))
  raw.steer.extra = 'untrusted'
  const clean = sanitizeWheel(raw)
  assert.deepEqual(clean,p)
  raw.steer.left = 0
  assert.deepEqual(clean,p)
  for (const bad of [null, {}, false, {...p,version:2}, {...p,name:'  '}, {...p,name:'Wheel\0'}, {...p,axes:1},
    {...p,name:'Wheel\x7f'}, {...p,name:'Wheel\x84'}, {...p,name:'Wheel\u202e'}, {...p,name:'Wheel\u2066'},
    {...p,steer:null}, {...p,steer:{...p.steer,axis:4}}, {...p,steer:{...p.steer,center:Infinity}},
    {...p,steer:{...p.steer,right:.85}}, {...p,steer:{...p.steer,left:.11}},
    {...p,brake:p.throttle}, {...p,brake:{...p.brake,axis:p.steer.axis}},
    {...p,throttle:{...p.throttle,full:1}}, {...p,buttons:512},
    {...p,downshift:p.upshift}, {...p,upshift:'1'}, {...p,upshift:-1}]) {
    assert.equal(sanitizeWheel(bad),null)
    assert.equal(readWheel(bad,frame()),null)
  }
})

const running = {speed:46,slipFront:.055,loads:[2800,3400],understeer:0,lockup:0}
const input = {steer:.48}
function settled(overrides={},steer=input.steer,hz=120) {
  const f = new WheelTorque()
  let torque = 0
  for (let i=0;i<hz;i++) torque=f.step({...running,...overrides},{steer},1/hz,1)
  return torque
}

test('torque follows slip direction and front load and falls away at lockup and understeer', () => {
  const right = settled()
  assert.ok(right<-.2)
  near(settled({slipFront:-running.slipFront},-input.steer),-right)
  assert.ok(settled({loads:[5000,5000]})<right)
  assert.ok(settled({slipFront:.27})>right)
  assert.ok(settled({understeer:1})>right)
  assert.ok(settled({lockup:1})>right)
  assert.ok(Math.abs(settled({speed:2}))<Math.abs(right)*.1)
  near(settled({},input.steer,60),right)
})

test('wheel damping resists a rapid input and front suspension and kerbs kick the rack', () => {
  const flat={...running,slipFront:0}
  const t=new WheelTorque()
  t.step(flat,{steer:0},1/120,1)
  const damping=t.step(flat,{steer:.02},1/120,1)
  assert.ok(damping<settled(flat,.02))
  const kerb = settled({...flat,curb:1,x:7.5,s:.5},0)
  assert.ok(kerb>0)
  near(settled({...flat,curb:1,x:7.5,s:1.5},0),-kerb)
  assert.ok(settled({...flat,roadReaction:[0,650]},0)<0)
})

test('feedback is opt-in, slew limited, and stops immediately for stale or absent data', () => {
  const f = new WheelTorque(), dt = 1/120
  assert.equal(f.step(running,input,dt),0)
  let last = 0
  for (let i=0;i<400;i++) {
    const direction = i%64<32 ? 1 : -1
    const v=f.step({...running,slipFront:.05*direction},{steer:direction},dt,.48)
    assert.ok(Math.abs(v)<=.48)
    assert.ok(Math.abs(v-last)<=5*dt+1e-8)
    last=v
  }
  for (const args of [[running,input,dt,0],[running,input,dt,Infinity],[null,input,dt,1],
      [running,null,dt,1],[running,input,0,1],[running,input,.24,1],[running,{steer:NaN},dt,1],
      [{...running,speed:0},input,dt,1],[{...running,pitting:true},input,dt,1],
      [{...running,slipFront:NaN},input,dt,1]]) {
    assert.ok(f.step(running,input,dt,1)!==0)
    assert.equal(f.step(...args),0)
  }
  assert.equal(f.reset(),0)
})

test('the calibrated analogue wheel and live tyre model generate opposing force in a right turn', () => {
  const p = calibrate()
  const race = new Race({length:2000,width:16,curvature:()=>0},0)
  const car=race.cars[0]
  const f=new WheelTorque()
  let v=0
  for(let i=0;i<420;i++) {
    const mapped=readWheel(p,frame([i<400?.09:-.29,-1,-1,0]))
    race.step(1/120,{...mapped,digital:false,assist:false})
    v=f.step(car,mapped,1/120,.5)
  }
  assert.ok(car.speed>35 && car.steer>0 && car.slipFront>0)
  assert.ok(v<0 && v>=-.5)
})

test('steering feedback suppresses aliased ridges but keeps the physical spring kick',()=>{
  const fast={...running,speed:80,slipFront:0,kerbRack:.9}
  near(settled(fast,0,60),0)
  assert.ok(settled(fast,0,120)>.1)
  assert.ok(settled({...fast,roadReaction:[800,0]},0,60)>.03)
})

test('ABS pulses keep time through deceleration and stop on reset',()=>{
  const a=new WheelTorque(),b=new WheelTorque()
  const car={...running,slipFront:0,absActive:true}
  let pos=0,neg=0
  for(let n=0;n<120;n++){
    const moving={...car,s:n*.25,speed:70-n*.4}
    const torque=a.step(car,neutral,1/120,1)
    near(torque,b.step(moving,neutral,1/120,1))
    if(torque>.01)pos++
    if(torque<-.01)neg++
  }
  assert.ok(pos>20&&neg>20)
  a.reset()
  assert.equal(a.step({...car,absActive:false},neutral,1/120,1),0)
})
