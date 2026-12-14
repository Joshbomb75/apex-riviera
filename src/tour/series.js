// The same five driver IDs and scoring schedule follow the player between
// the road and special events. The seven-car championship is independent.
import {fieldStandings, racePoints} from '../weekend.js'
import {Session} from '../session.js'

export const schedule = [
  {course:'azur', name:'Port Azur', type:'road', sky:'Sunny day', wet:false},
  {course:'summit', name:'Col du Vent', type:'road', sky:'Night rain', wet:true},
  {course:'dune', name:'Sirocco Park', type:'road', sky:'Golden hour', wet:false, golden:true},
  {course:'canyon', name:'Canyon Flight', type:'air', sky:'Sunny day', wet:false},
  {course:'fjord', name:'Frostfjord', type:'air', sky:'Night rain', wet:true},
  {course:'orbit', name:'Earthrise', type:'orbit', sky:'Low orbit', wet:false},
  {course:'dive', name:'Borealis Sound', type:'dive', sky:'Aurora', wet:true}
]
export const points = racePoints.slice(0,5)
export const laps = 3
export const tourKey = 'riviera-world-tour-21'
export const standings = tour => fieldStandings(tour.results.map(r=>r.order), schedule.length, points)
export const startTour = () => ({version:1, assist:true, results:[]})
export const next = tour => schedule[tour.results.length]
const time = t => Number.isFinite(t) && t>0 && Number.isSafeInteger(Math.round(t*1000))

// Never use a serialized driver name, markup or points tally. Reconstruct
// the table from complete grids in calendar order and reject shifted rounds.
function clean(record,event) {
  if(!event || record?.course!==event.course) return null
  const {order,times,assist}=record
  if(event.type==='road'?assist!==null:typeof assist!=='boolean')return null
  if(!Array.isArray(order) || order.length!==points.length ||
      !points.every((_,id)=>order.includes(id)) || !Array.isArray(times) ||
      times.length!==points.length || !time(times[0]))return null
  let last=0
  for(const id of order){
    const t=times[id]
    if(t!==null && (!time(t)||t<last))return null
    last=t??Infinity
  }
  return {course:event.course,assist,order:order.slice(),times:times.slice()}
}
export function restoreTour(value) {
  if(value?.version!==1||typeof value.assist!=='boolean'||!Array.isArray(value.results)||
    value.results.length>schedule.length)return null
  const tour=startTour()
  tour.assist=value.assist
  for(const record of value.results){
    const result=clean(record,next(tour))
    if(!result)return null
    tour.results.push(result)
  }
  return tour
}
export function roadRound(tour,track) {
  const event=next(tour)
  if(event?.type!=='road'||event.course!==track.id)throw Error('Unexpected World Tour circuit')
  const s=new Session(track,false,event.wet,laps,points.length-1)
  s.stage='world'
  s.worldRound=tour.results.length
  return s
}
export function score(tour,round,s) {
  // Snapshot once at the flag. Late replay callbacks, restarts and
  // incomplete events must never award points for a subsequent round.
  const event=next(tour)
  if(!event||tour.results.length!==round||s.totalLaps!==laps||s.laps.length!==laps||
    !time(s.finishTime)||s.lap!==laps)return false
  const road=event.type==='road',race=road?s.race:s
  if(!race||race.cars.length!==points.length||race.wet!==event.wet||
    race.cars.some((c,id)=>c.id!==id)||s.player!==race.cars[0])return false
  if(road?(s.stage!=='world'||s.worldRound!==round||s.track.id!==event.course||s.solo):
    (s.course!==event.course||s.assist!==tour.assist||s.approach==='assist'))return false
  const result=clean({
    course:event.course, assist:road?null:s.assist, order:s.order.map(c=>c.id),
    times:race.cars.map(c=>road?s.results.get(c)??null:c.finishTime)
  },event)
  if(!result||result.times[0]!==s.finishTime)return false
  tour.results.push(result)
  return true
}
