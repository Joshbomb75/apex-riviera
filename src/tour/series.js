// The same five driver IDs and scoring schedule follow the player through
// seven Grands Prix. The seven-car championship is independent.
import {fieldStandings, racePoints} from '../weekend.js'
import {Session} from '../session.js'
import {layouts} from '../flight/layout.js'
import {approachValues} from '../driverProfile.js'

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
// Older games drop or reject unknown layout identifiers. Copy one
// calendar in full, then keep progress independent in each game.
export const previousTourKey = 'riviera-world-tour-21'
export const ridgeTourKey = 'riviera-world-tour-ridge-414'
export const arcTourKey = 'riviera-world-tour-arc-415'
export const tourKey = 'riviera-world-tour-narrows-416'
export const standings = tour => fieldStandings(tour.results.map(r=>r.order), schedule.length, points)
export const startTour = () => ({version:1, assist:true, followProfile:true, results:[]})
export const next = tour => schedule[tour.results.length]
const time = t => Number.isFinite(t) && t>0 && Number.isSafeInteger(Math.round(t*1000))

// Never use a serialized driver name, markup or points tally. Reconstruct
// the table from complete grids in calendar order and reject shifted rounds.
function clean(record,event) {
  if(!event || record?.course!==event.course) return null
  const {order,times,assist,approach}=record
  if(event.type==='road'?assist!==null:typeof assist!=='boolean')return null
  if(approach!==undefined&&(assist!==false||!approachValues.includes(approach)))return null
  if(!Array.isArray(order) || order.length!==points.length ||
      !points.every((_,id)=>order.includes(id)) || !Array.isArray(times) ||
      times.length!==points.length || !time(times[0]))return null
  let last=0
  for(const id of order){
    const t=times[id]
    if(t!==null && (!time(t)||t<last))return null
    last=t??Infinity
  }
  const result={course:event.course,assist,order:order.slice(),times:times.slice()}
  if(approach!==undefined)result.approach=approach
  // A missing layout denotes a finish on the original course.
  if(record.layout!==undefined){
    if(record.layout!==layouts[event.course]?.id)return null
    result.layout=record.layout
  }
  // Older archives only have the adjusted finish. Retain that order
  // even when the optional road penalty detail is absent or malformed.
  const {penalty}=record
  if(event.type==='road'&&Number.isSafeInteger(penalty)&&penalty>0&&penalty<times[0])result.penalty=penalty
  return result
}
export function restoreTour(value) {
  if(value?.version!==1||typeof value.assist!=='boolean'||!Array.isArray(value.results)||
    value.results.length>schedule.length||
    value.followProfile!==undefined&&typeof value.followProfile!=='boolean')return null
  const tour=startTour()
  tour.assist=value.assist
  // Earlier versions wrote Assisted even before the Guidance row existed.
  // A saved Direct was deliberate. From Canyon onward an old Assisted
  // value can be either an override or a default, so preserve the ambiguity.
  if(value.followProfile!==undefined)tour.followProfile=value.followProfile
  else if(!value.assist)tour.followProfile=false
  else if(value.results.length>=schedule.findIndex(e=>e.type!=='road'))delete tour.followProfile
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
export function score(tour,round,s,classification) {
  // Snapshot once at the flag. Late replay callbacks, restarts and
  // incomplete events must never award points for a subsequent round.
  const event=next(tour)
  if(!event||tour.results.length!==round||s.totalLaps!==laps||s.laps.length!==laps||
    !time(s.finishTime)||s.lap!==laps)return false
  const road=event.type==='road',race=road?s.race:s
  if(!race||race.cars.length!==points.length||race.wet!==event.wet||
    race.cars.some((c,id)=>c.id!==id)||s.player!==race.cars[0])return false
  if(road){
    if(s.stage!=='world'||s.worldRound!==round||s.track.id!==event.course||s.solo)return false
  }else{
    if(s.course!==event.course)return false
    // Only a real Tour launch can supply the highest assistance used
    // across laps, which may differ from the setting at the flag.
    if(s.tourRound||classification!==undefined){
      if(!s.tourRound||typeof classification?.assist!=='boolean'||
        !approachValues.includes(classification.approach)||
        classification.assist&&classification.approach!=='manual')return false
    }else if(s.assist!==tour.assist||s.approach==='assist')return false
  }
  const pilot=classification??s
  const result=clean({
    course:event.course, layout:layouts[event.course]?.id,
    assist:road?null:pilot.assist,
    approach:!road&&!pilot.assist?pilot.approach:undefined, order:s.order.map(c=>c.id),
    penalty:road?s.finishPenalty(s.player):undefined,
    times:race.cars.map(c=>road?s.results.get(c)??null:c.finishTime)
  },event)
  if(!result||result.times[0]!==s.finishTime)return false
  tour.results.push(result)
  return true
}
