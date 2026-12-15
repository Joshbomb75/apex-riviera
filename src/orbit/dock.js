// Limits in the rotating deck frame, in metres, seconds and radians.
// The pilot display, Cues and capture solver use the same tests.
const {abs}=Math
export const dockSpeed=52
export const dockLimits={
  minSpeed:20,maxSpeed:66,maxOffset:8,maxDrift:8,maxHeading:.26,
  minHeight:-.7,maxHeight:7,maxVertical:7,window:10
}

// The inbound deck faces +Z, so positive world X is drift to the left.
// Report one cause using the same component limits as the instruments.
export function dockIssue(c){
  const d=dockLimits
  if(c.vz>d.maxSpeed)return 'Too fast'
  if(c.vz<d.minSpeed)return 'Too slow'
  if(abs(c.vx)>d.maxDrift)return c.vx>0?'Drifting left':'Drifting right'
  if(abs(c.x)>d.maxOffset)return c.x<0?'Left of deck':'Right of deck'
  if(c.y>d.maxHeight)return 'Too high'
  if(c.y<d.minHeight)return 'Too low'
  if(abs(c.vertical)>d.maxVertical)return c.vertical<0?'Descending too fast':'Climbing too fast'
  if(abs(c.heading)>d.maxHeading)return c.heading<0?'Nose left':'Nose right'
  return ''
}

// Leave a narrow opportunity to finish braking or correcting drift. There
// is no magnetic force until the pilot actually meets every capture limit.
export function borderline(c){
  const d=dockLimits
  return c.vz>=d.minSpeed-4 && c.vz<=d.maxSpeed+4 &&
    abs(c.vx)<=d.maxDrift+2 && abs(c.x)<=d.maxOffset+1.5 &&
    c.y>=d.minHeight && c.y<=d.maxHeight+1.5 &&
    abs(c.vertical)<=d.maxVertical+2 && abs(c.heading)<=d.maxHeading+.07
}
