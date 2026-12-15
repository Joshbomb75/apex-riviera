// The road gearbox is independent of retro thrust and waterjet braking.
// Reserve a stopping distance before the hardware starts to move. Clear
// the direction latch on both sides of a pause or device handover.
const stopMargin=10

export function disarmReverse(race){
  const d=race.road.cars[0]
  d.reverseHeld=d.reverseReady=race.player.reverseReady=false
}

export function groundReverse(race,c,d,dt,input,p,deploy,clear){
  if(c.id)return false
  // The drivable stretch wraps through the grid. A car facing the wrong
  // way after a spin can back towards launch instead of towards landing.
  const length=race.road.track.length
  const s=p<=deploy?p+length:p
  const transforming=c.deploy||c.canopy||c.air||c.capture||s<clear
  race.reverseRoom=transforming?0:Math.cos(d.yaw)<0?length+deploy-s:s-clear
  if(race.reverseRoom<=stopMargin){
    race.reverseRoom=0
    disarmReverse(race)
    if(d.gear!==-1)return false
    // Ask the normal reverse solver to brake to a standstill and select
    // first. Never snap the speed or feed this pedal to forward drive.
    input={...input,throttle:1,brake:0}
  }
  const handled=race.road.reverseGround(d,dt,input)
  if(d.gear===-1)race.reverseUsed=true
  return handled
}

export function reverseCue(race){
  const p=race.player
  if(p.air||p.capture||race.countdown||race.finishTime!=null)return
  if(p.gear===-1){
    if(race.reverseRoom<25)return {label:'Reverse limit',guide:race.reverseRoom?'Slow down':'Braking',warn:true}
    return {label:'Gear R',guide:p.speed<=.25?'Throttle for first':'Reversing'}
  }
  if(p.speed>.25||p.ghost&&race.message)return
  if(!race.reverseRoom&&p.brake>.25)return {label:'Transition zone',guide:'Reverse unavailable'}
  if(race.reverseUsed)return
  if(p.reverseReady)return {label:'Reverse ready',guide:'Brake again for R'}
  if(p.brake>.25)return {label:'Release brake',guide:'Then brake again for R'}
}
