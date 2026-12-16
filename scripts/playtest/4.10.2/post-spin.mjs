// From the repository root, run node scripts/playtest/4.10.2/post-spin.mjs
// v4.10.2. Synthetic initial states, flat and dry, solo, far from walls, no rendering.
// A skid angle here is body yaw minus initial direction of travel. We seed the
// end of a spin, not a full spin history. Tyre and suspension state start fresh.
import {pathToFileURL} from 'node:url'
const {Race} = await import(pathToFileURL('src/physics.js'))
const flat = {length:2000, width:150, curvature:()=>0}
const input = {throttle:0, steer:0, brake:1, assist:false, manual:true}
const round = n => +n.toFixed(3)
function stop(angle) {
  const race = new Race(flat,0), car = race.cars[0]
  const yaw = angle*Math.PI/180
  Object.assign(car,{s:100,x:0,speed:12,heading:0,yaw,beta:yaw,brake:1})
  let peak=car.s, steps=0, reversed=false
  while(steps<240 && car.speed>0) {
    race.step(1/120,input)
    peak=Math.max(peak,car.s)
    reversed ||= car.gear<0
    steps++
  }
  if(car.speed!==0) throw Error('Car did not stop within 2 seconds')
  return {
    skid_deg:angle, stop_s:round(steps/120), max_advance_m:round(peak-100),
    retreat_from_peak_m:round(peak-car.s), final_lateral_m:round(car.x),
    final_travel_deg:round(car.heading*180/Math.PI),
    body_change_deg:round(Math.atan2(Math.sin(car.yaw-yaw),Math.cos(car.yaw-yaw))*180/Math.PI),
    reverse_selected:reversed
  }
}
console.table([0,90,150,180].map(stop))
