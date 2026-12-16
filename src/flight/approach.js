// Direct controls remain unchanged through the last hoop. Cues shares
// Manual's controls and records. Assist has its own event times.
import {dockIssue} from '../orbit/dock.js'
import {dockCorrection} from '../orbit/guidance.js'
import {eventSize} from '../field.js'

export const approaches=['manual','cues','assist']
export const approachMode=({assist,approach})=>
  !assist&&approaches.includes(approach)?approach:'manual'
export function eventKey(config){
  const {course,wet,assist,laps}=config
  // The original solo bit used 0 for five cars and 1 for Solo.
  // Keep both keys intact and use 2, 3 and 4 for the new fields.
  const cars=eventSize(config)
  return (course==='fjord'?'fjord-':'')+[+wet,+assist,cars===5?0:cars,laps].join('')+
    (approachMode(config)==='assist'?'-land':'')
}

const {min,max,abs}=Math
function ease(v){
  const u=min(1,max(0,v))
  return u*u*(3-2*u)
}
function final(c,s,gates){
  return c.air&&!c.capture&&!c.id&&!c.aided&&c.gates===gates.length&&s>=gates.at(-1).s
}

// The two runway marks are information for every driver, independent of
// control assistance. A positive distance must never round down to zero.
export function landingDistances({route,player},s=route.distance(player.s)){
  if(!player.air||player.gates!==route.gates.length||s<route.gates.at(-1).s)return null
  return {
    ideal:s>route.touchdown?null:Math.ceil(route.touchdown-s),
    limit:max(0,Math.ceil(route.cutoff-s))
  }
}

// Ease in over the first quarter of the final straight. Use the scored
// gate count, never proximity alone. A full stick takes back that axis
// without dropping the other axis or turning off the alert.
export function approachBlend(race,c,s,gates,end,input){
  if(race.approach!=='assist'||c.id)return null
  if(!final(c,s,gates)){
    race.overriding=false
    return null
  }
  const from=gates.at(-1).s
  const blend=ease(4*(s-from)/(end-from))
  const authority=axis=>blend*(1-ease((abs(axis)-.1)/.72))
  race.overriding=max(abs(input.steer),abs(input.pitch))>=.82
  return {blend,x:authority(input.steer),y:authority(input.pitch)}
}

export function approachCue(race,s,gates,end,normalCue){
  const p=race.player
  if(!race.approach||race.approach==='manual'||!final(p,s,gates)||p.stall)return null
  // Flight and orbit show the reason in a separate row while retrying.
  // Keep the current approach guidance active as soon as control returns.
  if((race.course==='dive'&&p.ghost>0&&race.message)||race.message==='Air contact')return null
  const assist=race.approach==='assist'
  const remaining=max(0,end-s)
  let target,guide=normalCue,warn=false
  if(race.course==='orbit'){
    target='Dock'
    const issue=dockIssue(p)
    warn=remaining<90&&!!issue
    if(warn)guide=dockCorrection[issue]??issue
    else if(assist)guide='Aligning jets'
  }else if(race.course==='dive'){
    target='Slipway'
    warn=remaining<110&&(abs(p.x)>7||abs(p.y+p.targetDepth)>5)
    if(assist)guide=warn?'Centre on ramp':'Rising to ramp'
  }else{
    target='Landing'
    const {route}=race
    const aim=route.reference(min(route.touchdown,s+p.speed*.44))
    const dx=aim.x-p.x-.44*p.speed*Math.sin(p.heading)
    const dy=aim.y-p.y-.44*p.vertical
    const late=remaining<95
    // Allow the normal roll-out over the runway threshold before warning.
    const banked=remaining<40&&abs(p.bank)>.24
    warn=banked||late&&(abs(p.x)>5.4||p.vertical < -8.5||abs(dy)>4)
    const side=abs(dx)>2?(dx>0?'Right':'Left'):''
    const height=(p.vertical < -8.5&&late)||dy>1.5?'Raise nose':dy < -1.5?'Descend':late?'Flare':'Hold glide'
    guide=assist&&!warn?(late?'Flaring':'Lining up'):banked?'Level wings':(side?side+' · ':'')+height
  }
  if(assist&&race.overriding&&!warn)guide='Stick override'
  const label=target+(assist?' assist':' cues')
  // Flight shows both distances in the instrument, even in Manual mode.
  return {label:target==='Landing'?label:label+'  /  '+Math.ceil(remaining)+' m',guide,warn}
}
