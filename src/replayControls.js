// Use the same speed sequence, end point and button labels across all courses.
const rates=[1,.5,.25,2]
export const nextSpeed=rate=>rates[(rates.indexOf(rate)+1)%rates.length]
export function playLabel(paused,t,end){
  return !paused?'Pause':t>=end?'Replay':'Play'
}
export function specialHelp({paused,time,clip},pad){
  const label=playLabel(paused,time,clip.end)
  return pad?'X   '+label+'     Y   Camera     ← →   Seek     A   Speed     LB   HUD     RB   Photo     B   Exit':
    'Space   '+label+'     C   Camera     ← →   Seek     Enter   Speed     H   HUD     F   Photo     Esc   Exit'
}
