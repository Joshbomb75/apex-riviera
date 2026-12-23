import {flightCourse} from './course.js'
import * as orbit from '../orbit/course.js'
import * as dive from '../dive/course.js'

const canyon=flightCourse('canyon'),fjord=flightCourse('fjord')
export function trialRoute(course){
  switch(course){
    case 'canyon':return canyon
    case 'fjord':return fjord
    case 'orbit':return orbit
    case 'dive':return dive
    default:throw Error('Unknown trial course')
  }
}

// Fixed planes after the flight, crest or merge keep splits comparable
// even as the contact station changes with speed and approach angle.
export function trialSections(route=canyon){
  const {north,south,bridge,length}=route
  const [first,a,second,b,last]=route===orbit?
    ['Ascent',orbit.gates[1].s,'Docking',orbit.ring,'Station']:
    route===dive?['Channel',dive.merge,'Slipway',dive.hairpin,'Return']:
    route===fjord?['Flight',north,'Coast',south,'Return']:
    ['Flight',north,'Descent',bridge.start,'Return']
  return [
    {name:first,start:0,end:a},
    {name:second,start:a,end:b},
    {name:last,start:b,end:length}
  ]
}

// Observe transitions scored by the live solver. A checkpoint may restore
// a gate count or place the car in flight but cannot supply a crossing.
export function traversal(route,origin){
  let launched=false,gates=0,captured=false,landed=false
  const capture=route===orbit||route===dive
  return {
    observe(lap,p,before,air,wasCaptured,previous,time){
      if(!air&&p.air&&before<origin+route.launch&&p.s>=origin+route.launch)launched=true
      const gate=route.gates[gates]
      if(launched&&air&&gate&&previous===gates&&p.gates===gates+1&&
          before<=origin+gate.s&&p.s>=origin+gate.s){
        gates++
        if(route===dive&&gates===1)lap.channel=p.route
      }
      if(route===dive&&gates&&p.s<origin+route.length&&lap.channel!==p.route)
        lap.invalid||='Channel changed'
      if(!air||gates!==route.gates.length)return
      if(capture&&!wasCaptured&&p.capture)captured=true
      if(!p.air&&p.s>=origin+route.landing){
        landed=capture?captured&&wasCaptured&&!p.capture:p.contactTime===time
      }
    },
    complete(lap,p,before){
      const line=lap.lap*route.length
      return landed&&!p.air&&before<line&&p.s>=line&&
        (route!==dive||lap.channel===1||lap.channel===2)
    }
  }
}
