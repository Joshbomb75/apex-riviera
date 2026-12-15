import {resetTyres} from '../src/tyres.js'

// Identical standing assumptions for the rendered clips and numeric checks.
// Each run joins a rolling field on the Port Azur start straight. Only the
// player's inputs are scripted. The other drivers retain their normal AI.
export const scenarios = ['tap','quarter','squeeze','pileup']

export function contactScene(name,race) {
  const place = (id,s,x,speed,yaw=0) => {
    const c = race.cars[id]
    const gear = speed < 43 ? 2 : speed < 54 ? 3 : 4
    Object.assign(c,{s,x,lane:x,gridLane:x,speed,gear,heading:yaw,yaw})
    resetTyres(c)
  }
  if (name==='tap') {
    place(0,12,-.35,46)
    place(1,20,0,39)
  } else if (name==='quarter') {
    place(0,12,-3.7,49,.18)
    place(1,18.5,1.3,40)
  } else if (name==='squeeze') {
    place(0,12,3.1,43,.14)
    place(1,15,7.7,41)
  } else if (name==='pileup') {
    place(0,12,-.3,64)
    place(1,26,0,34)
    place(2,31.75,-.15,34)
    place(3,37.5,.25,32.5)
  } else throw new Error('Unknown contact scenario '+name)
  const steer = name==='squeeze' ? -.24 : name==='quarter' ? -.12 : 0
  return {throttle:.22,brake:0,steer,assist:false}
}
