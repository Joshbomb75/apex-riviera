// Keep old dry and wet slots intact. A golden-hour lap has a separate
// reference because moving shade changes the driver's visual braking cues.
export const roadLabel=s=>s.wet?'Night rain':s.golden?'Golden hour':'Sunny day'
export const roadKey=s=>s.wet?'wet':s.golden?'golden':'dry'

export function cycleConditions(s,dir=1,weekend=false){
  const order=weekend?['wet','dry','changing','golden']:['wet','dry','golden']
  const current=weekend&&s.dynamic&&!s.wet?'changing':roadKey(s)
  const next=order[(order.indexOf(current)+dir+order.length)%order.length]
  s.wet=next==='wet'
  s.dynamic=next==='changing'
  s.golden=next==='golden'
}

// Drive the sun from the replayable simulation clock. A stop costs daylight.
// The finish of a typical race coincides with the last light on the horizon.
const lapSeconds={azur:56,summit:78,dune:92}
export function sunsetPhase(seconds,venue,laps=3){
  const t=Math.max(0,Math.min(1,seconds/((lapSeconds[venue]||56)*laps)))
  return t*(1.4-.4*t)
}
export function solarDirection(out,phase,alpine){
  const bearing=.52-.29*phase
  const altitude=(alpine?.37:.27)*(1-phase)+(alpine?.13:.045)*phase
  return out.set(-Math.sin(bearing),Math.tan(altitude),-Math.cos(bearing)).normalize()
}
