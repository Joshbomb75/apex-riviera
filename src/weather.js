// A repeatable front passes over the circuit in simulation time. Its scale
// follows a representative flying lap, never the player's actual progress.
// Losing time at a stop changes which conditions the driver encounters.
const {min,max,round,ceil,floor}=Math
function ramp(t,start,end){
  const x=min(1,max(0,(t-start)/(end-start)))
  return x*x*(3-2*x)
}
function span(t){
  const n=max(1,ceil(t))
  return n>=60 ? floor(n/60)+'m '+String(n%60).padStart(2,'0')+'s' : n+' s'
}
const rainStart=.24, easing=.47, rainEnd=.59, dryLine=.74
const dampAt=t=>ramp(t,.25,.37)*(1-ramp(t,.56,.84))
export function rainfall(w,time){
  const t=time/w.duration
  return ramp(t,rainStart,.32)*(1-ramp(t,easing,rainEnd))
}

export function weatherAt(w,time){
  const t=time/w.duration
  w.rain=rainfall(w,time)
  w.damp=dampAt(t)
  w.cloud=ramp(t,.07,.29)*(1-ramp(t,.56,.82))
  w.trackTemp=round(w.sunTemp-8*w.cloud-9*w.damp-2*ramp(t,.6,.8))
  w.drsOff=w.rain>.06||w.damp>.22
  w.phase=w.rain>.7?'Heavy rain':w.rain>0?'Showers':w.damp>.2?'Drying':
    t<rainStart?(w.cloud>.08?'Clouding':'Sunny'):w.cloud>.02?'Clearing':'Sunny'
  // Only the countdown is quantised. The forces and lighting stay smooth.
  const tick=floor(time*4)
  if(tick===w.tick)return
  w.tick=tick
  w.rainETA=w.duration*rainStart-time
  w.forecast=t<rainStart?'Rain in '+span(w.rainETA):
    t<easing?'Easing in '+span(w.duration*easing-time):
    t<rainEnd?'Rain ends in '+span(w.duration*rainEnd-time):
    t<dryLine?'Dry line in '+span(w.duration*dryLine-time):'Clear to finish'
}

export function createWeather(id,lapTime,laps){
  const sunTemp=id==='dune'?48:id==='summit'?34:41
  const w={lapTime,sunTemp,duration:4+1.08*lapTime*laps}
  weatherAt(w,0)
  return w
}

// Compare the expected film at pit exit and during the next lap. A grooved
// tyre earns its time in standing water but loses it on a warm, dry road.
// Crossover hysteresis and staggered risk thresholds prevent stop oscillation.
export function forecastStop(c,race,lap,eta=0){
  const w=race.surface.weather
  const left=race.totalLaps-lap
  if(left<=0)return null
  const exit=race.time+eta+14
  const rainAt=f=>dampAt((exit+f*w.lapTime)/w.duration)
  const moisture=.45*rainAt(0)+.35*rainAt(.36)+.20*rainAt(.72)
  const worn=max(...c.wear)
  const remaining=left*race.track.length
  const onWets=c.compound==='Wet'
  const crossover=.51+(c.id?(c.id%3-1)*.07:0)
  const wets=moisture>crossover+(onWets?-.085:.06)
  // A second trip through the single service box costs more than one
  // short closing lap on used wets. Allow rivals to disagree on the gamble.
  if(onWets&&!wets&&left===1&&w.lapTime<80&&worn<.45&&c.id%3!==2)return null
  if(onWets===wets&&worn<.55&&!(remaining>4500&&worn>.46))return null
  return wets?'Wet':remaining<10600?'Soft':remaining<15800?'Medium':'Hard'
}

export function updateStrategy(s,gate){
  const w=s.weather,c=s.player
  const lap=max(1,ceil((c.s-gate)/s.track.length))
  const eta=max(0,lap*s.track.length+gate-c.s)/s.track.length*w.lapTime
  const option=forecastStop(c,s.race,lap,eta)
  w.pitLap=lap<s.totalLaps?lap:null
  w.pitETA=eta
  w.recommended=option||c.compound
  if(!c.pitRequested&&!c.pitting&&!s.manualPit)s.nextCompound=w.recommended
  w.advice=c.pitting?'Service · '+c.replacement:c.pitRequested?'Box lap '+c.pitLap+' · '+s.nextCompound:
    lap>=s.totalLaps?'No stops left':option?'Box lap '+lap+' · '+option:'Stay out · '+c.compound
}
