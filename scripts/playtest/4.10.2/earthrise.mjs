// From the repository root, run node scripts/playtest/4.10.2/earthrise.mjs
// v4.10.2. Two five-car starts, first lap, 120 Hz. Time first airborne tick
// to first magnetic capture per car. No interpolation. Record at capture, before touchdown.
// Hold throttle in both runs. For Direct, sample only the in-game HUD steering
// and pitch cues at 150 ms intervals and delay each by 150 ms. No simulated
// button mapping, manual shift inputs, or path/position edits. Inspired by
// tests/orbit.mjs. The pilot is scripted and does not represent a human average.
import {pathToFileURL} from 'node:url'
const {OrbitRace} = await import(pathToFileURL('src/orbit/race.js'))
const {turnIn,turnOut} = await import(pathToFileURL('src/orbit/course.js'))
const {burnCue} = await import(pathToFileURL('src/orbit/hud.js'))
const round = n => +n.toFixed(3)
function run(assist) {
  const race=new OrbitRace({assist}), launch=[], results=[], mid=[], queue=[]
  let cmd={throttle:1}
  for(let i=0;i<120*50;i++){
    const p=race.player
    if(!assist && p.air && i%18===0){
      const {steer,pitch}=burnCue(p)
      cmd={throttle:1,steer,pitch}
    }
    queue.push(cmd)
    race.tick(1/120,queue.length>18?queue.shift():{throttle:1})
    for(const c of race.cars){
      const id=c.id
      if(c.air) launch[id] ??= race.time
      if(c.s>(turnIn+turnOut)/2) mid[id] ??= c.speed*3.6
      if(c.capture && !results[id]) results[id]={
        car:id?'CPU '+id:assist?'Assisted':'Direct',
        flight_s:round(race.time-launch[id]), mid_bend_kmh:round(mid[id]),
        capture_kmh:round(c.speed*3.6), gates:c.gates, resets:c.resets
      }
    }
    if(results.filter(Boolean).length===race.cars.length) return results
  }
  throw Error('At least one car did not reach capture within 50 seconds')
}
for(const assist of [true,false]) console.table(run(assist))
