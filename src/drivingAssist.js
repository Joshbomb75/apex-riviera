const {abs,max,min,sign}=Math
const clamp=value=>max(0,min(1,value))
function ramp(value){
  const t=clamp(value)
  return t*t*(3-2*t)
}

// A key tap and a full turn start with exactly the same request. Build
// authority on the physics clock only while pressure stays on one side.
// The usual steering rack still limits how fast the wheels can turn.
export function driverTurn(car,input,dt,direct,guided,k,lock){
  if(car.id)return guided
  const force=ramp((abs(input.steer)-.2)/.65)
  const side=sign(input.steer)
  const device=input.digital?'keys':input.wheel?'wheel':'pad'
  const held=device===car.steerDevice?max(0,side*car.steerHold):0
  car.steerDevice=device
  let rate=1
  if(input.digital){
    // A key is also held through a long arc or when returning to the
    // road. Build more slowly there than when aiming past the inside.
    const bend=ramp(side*k/lock/.24)
    const outward=side*car.x
    rate=.06+.94*ramp((outward+2)/4)*(1-bend*(1-ramp((outward-3.3)/2)))
  }
  const time=min(.8*force,held+rate*force*dt)
  car.steerHold=side*time
  const weight=ramp((time-.21)/.58)
  return guided+(direct-guided)*weight
}

// Ease off on routine corner braking. Demand for a slower car ahead
// stays independent of this margin and the driver can always add more.
export function brakeHelp(car,requested,accel,drag,peak,target,trafficAccel){
  const demand=clamp((-accel-drag)/peak)
  if(car.id)return demand
  const urgency=ramp((car.speed-target-2)/6)
  const traffic=clamp((-trafficAccel-drag)/peak)
  return max(requested,traffic,demand*(.78+.22*urgency))
}
