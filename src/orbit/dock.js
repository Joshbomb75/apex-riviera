import {dock,touchdown} from './course.js'

// Limits in the rotating deck frame, in metres, seconds and radians.
// The pilot display, Cues and capture solver use the same tests.
const {abs}=Math
// Reference pace for assisted final approaches and AI pilots only.
export const dockSpeed=52
export const dockLimits={
  minSpeed:20,maxOffset:8,maxDrift:8,maxHeading:.26,
  minHeight:-.7,maxHeight:7,maxVertical:7,window:10
}

// The first coils and the three rings stay fixed. Use more of the straight
// at racing speed so even a late capture has about a second to settle.
// Once latched, deck-relative forward speed is constant. This makes the
// release point reproducible from a replay without storing a new channel.
export const coilLength=132
export function captureEnd(c){
  return Math.max(touchdown,dock+Math.min(coilLength,1.15*c.vz))
}

// The inbound deck faces +Z, so positive world X is drift to the left.
// Report one cause using the same component limits as the instruments.
export function dockIssue(c){
  const d=dockLimits
  if(c.vz<d.minSpeed)return 'Too slow'
  if(abs(c.vx)>d.maxDrift)return c.vx>0?'Drifting left':'Drifting right'
  if(abs(c.x)>d.maxOffset)return c.x<0?'Left of deck':'Right of deck'
  if(c.y>d.maxHeight)return 'Too high'
  if(c.y<d.minHeight)return 'Too low'
  if(abs(c.vertical)>d.maxVertical)return c.vertical<0?'Descending too fast':'Climbing too fast'
  if(abs(c.heading)>d.maxHeading)return c.heading<0?'Nose left':'Nose right'
  return ''
}

// Leave a narrow opportunity to correct drift or add thrust. There
// is no magnetic force until the pilot actually meets every capture limit.
export function borderline(c){
  const d=dockLimits
  return c.vz>=d.minSpeed-4 &&
    abs(c.vx)<=d.maxDrift+2 && abs(c.x)<=d.maxOffset+1.5 &&
    c.y>=d.minHeight && c.y<=d.maxHeight+1.5 &&
    abs(c.vertical)<=d.maxVertical+2 && abs(c.heading)<=d.maxHeading+.07
}
