import {stationBends} from './course.js'

// Metres per second. Carry the established 89 m/s pace through the
// left-right. Leave more grip for a correction on the tight exit.
export const targets=[89,89,68]
export const deckLock=Math.max(...stationBends.map(b=>1/Math.abs(b.radius)))+.00015

// Give the driver 450 ms to react, then brake at 22 m/s². Ignore small
// variations in speed so the cue stays quiet at the desired pace.
export function brakeDistance(v,index=0){
  const target=targets[index]
  return v>target+1?.45*v+(v*v-target*target)/44:0
}

// Pilots can modulate the brakes continuously. Plan each approach at
// 30 m/s², settling 18 metres early before turning in on the bank.
export function stationPace(s,factor){
  let speed=97
  for(const [i,bend] of stationBends.entries()){
    if(s>=bend.end)continue
    const entry=targets[i]*factor
    speed=Math.min(speed,Math.sqrt(entry*entry+60*Math.max(0,bend.start-s-18)))
  }
  return speed
}
