// From the repository root, run node scripts/playtest/4.10.2/contact.mjs
// v4.10.2. Reuse the positive-offset tap from tests/contact.mjs. Call the
// ground solver once per pairing, before vehicle integration or rendering.
// This isolates the car-to-car impulse. No wall, air or water contacts.
import {pathToFileURL} from 'node:url'
const {Race} = await import(pathToFileURL('src/physics.js'))
const {CanyonRace} = await import(pathToFileURL('src/flight/race.js'))
const {OrbitRace} = await import(pathToFileURL('src/orbit/race.js'))
const {DiveRace} = await import(pathToFileURL('src/dive/race.js'))
const straight = {width:14,length:2000,curvature:()=>0}
const roads = {
  'Road control':new Race(straight,1),
  Canyon:new CanyonRace().road,
  Fjord:new CanyonRace({course:'fjord'}).road,
  Earthrise:new OrbitRace().road,
  Borealis:new DiveRace().road
}
const round = n => +n.toFixed(4)
console.table(Object.entries(roads).map(([course,race])=>{
  const [a,b]=race.cars
  Object.assign(a,{x:0,s:100,speed:47})
  Object.assign(b,{x:.85,s:105.4,speed:42})
  race.contact(a,b)
  return {course, roadSpec:!!a.roadSpec, rear_m_s:round(a.speed), front_m_s:round(b.speed),
    rear_yaw_rad_s:round(a.yawRate), front_yaw_rad_s:round(b.yawRate)}
}))
