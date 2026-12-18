// Fixed full-throttle Direct inputs from the normal grid. Time from
// release in seconds. Keep the original 4.11.3 comparison reproducible.
export function directFlight(route,s,t){
  if(!route.stationBends){
    const d=route.dock-s
    return {steer:s<route.turnIn?.015:s<route.turnOut?.833:.006,
      pitch:t<.5?1:t>=7.5&&t<8?-1:t>=16&&t<16.75?-1:d<70&&d>10?1:0,throttle:1}
  }
  // Counter station rotation at cruising speed and hold each signed
  // turn. Three pitch pulses climb, reverse the climb and level out.
  const rotation=2*route.spinRate/105
  const steer=(route.curvature(s)+rotation)/(1.2*(1/route.radius+rotation))
  // Two small opposing inputs straighten the launch lane drift.
  const trim=s<route.turnOut?0:s<route.dock-435?-.0175:.0095
  const tick=Math.round(t*120)
  const pitch=tick<46?1:tick>=2400&&tick<2486?-1:tick>=5180&&tick<5220?1:0
  return {steer:steer+trim,pitch,throttle:1}
}
