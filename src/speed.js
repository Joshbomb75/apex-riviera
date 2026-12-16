// Keep physics, replay samples, lap data and exports in their original units.
// Only the last step of a readout converts raw m/s. Round minimum targets
// up so following the displayed instruction can clear the actual threshold.
export const speedUnit=settings=>settings?.speedUnits==='mph'?'mph':'km/h'
export const speedValue=(mps,settings,round=Math.round)=>
  round(speedUnit(settings)==='mph'?mps/.44704:mps*3.6)
export const speedText=(mps,settings,round)=>speedValue(mps,settings,round)+' '+speedUnit(settings)

// Notices survive pause. Bind their units when displaying the message.
export const pitSpeed=60/3.6
export const pitLimit=settings=>speedText(pitSpeed,settings)
export const pitControl='Pit control'
export const launchRetry='Launch straight above'
export const launchMessage=(message,minimum,settings)=>
  message===launchRetry?message+' '+speedText(minimum,settings,Math.ceil):message
