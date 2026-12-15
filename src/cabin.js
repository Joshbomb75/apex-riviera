// Keep the annunciator tied to the pose. A seek, reset or skipped frame
// always gives the same result for the same car on the same side of the gate.
export function cabinState(stroke,returning=false){
  if(!(stroke>0))return 'Open'
  if(stroke>=.985)return 'Secure'
  if(stroke>=.9)return returning?'Venting':'Pressurizing'
  return returning?'Opening':'Sealing'
}

// Latch and release are edge triggered so an interrupted replay cannot
// queue extra locks. Each audio driver discards discontinuous samples.
export function pinStrike(before,now){
  if(before<.985&&now>=.985)return 1
  if(before>=.985&&now<.985)return -1
  return 0
}

export function seatLoad(stroke){
  // Narrow pressure pulse between the last few centimetres of travel
  // and the regulator reaching its set point.
  const t=Math.min(1,Math.max(0,(stroke-.88)/.12))
  return 4*t*(1-t)
}
