import assert from 'node:assert/strict'
import test from 'node:test'
import {Feedback} from '../src/feedback.js'
import {EventRumble} from '../src/flight/rumble.js'

function recorder(){
  const pulses=[]
  return {index:0,pulses,vibrationActuator:{playEffect(type,p){
    assert.equal(type,'dual-rumble')
    pulses.push(p)
  }}}
}
test('gear changes differ in character and do not fire on re-entry',()=>{
  const pad=recorder(),motor=new Feedback()
  const car={s:0,gear:3,speed:60,oversteer:0,understeer:0,impact:0,shock:0,lockup:0,wheelspin:0,curb:0}
  for(const [i,g] of [3,4,4,3].entries()){
    car.gear=g
    motor.update(pad,car,100*i,.5)
  }
  assert.equal(pad.pulses.length,2)
  const [a,b]=pad.pulses
  assert.ok(a.strongMagnitude>b.strongMagnitude)
  assert.ok(b.weakMagnitude>a.weakMagnitude)
  motor.stop()
  car.gear=1
  motor.update(pad,car,500,.5)
  assert.equal(pad.pulses.length,2)
  car.curb=1
  motor.update(pad,car,600,.5)
  assert.ok(pad.pulses.at(-1).weakMagnitude>0)
})
test('a moving roof is distinguishable from the lock, shutter and fin',()=>{
  const pad=recorder(),motor=new EventRumble()
  const car={air:false,deploy:0}
  for(const [i,values] of [{},{canopy:.65},{canopy:1},{covers:1},{fins:1},{}].entries())
    motor.update(pad,Object.assign(car,values),i*100,1)
  const [slide,lock,shutter,fin]=pad.pulses
  assert.equal(pad.pulses.length,4)
  assert.ok(lock.strongMagnitude>slide.strongMagnitude)
  assert.ok(shutter.weakMagnitude>fin.weakMagnitude)
  assert.ok(fin.weakMagnitude>slide.weakMagnitude)
  motor.update(pad,{...car,air:true},999,0)
  assert.equal(pad.pulses.length,4)
})
