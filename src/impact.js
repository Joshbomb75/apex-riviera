// The strongest contact in a physics step sets both the magnitude and
// the point of arrival. Project the normal onto each car's own right axis.
// Landing and airborne cues use their existing non-directional envelopes.
export function recordImpact(car, strength, side) {
  if (strength > car.impact) {
    car.impact = strength
    car.impactSide = Math.max(-1, Math.min(1, side))
  }
}

// One short motor pulse per rise. The camera can follow the full decaying
// envelope, but feeding it to the motors every poll would repeat the hit.
// A loaded wall keeps just the light motor running as a continuous rasp.
export function roadRumble(car, previous=0) {
  const hit = car.impact > previous + .025 ? car.impact : 0
  const side = Math.abs(car.impactSide || 0)
  const scrape = (car.scrape || 0) * Math.min(1, (car.speed || 0) / 12)
  return {
    strong: hit * (1 - .38 * side),
    weak: Math.max(.28 * scrape, hit * (.14 + .69 * side))
  }
}

// Replay poses sample at 30 Hz. Several cars can strike one chassis
// between poses, or a wall brush can precede launch by a single tick.
// Keep all four physics ticks for these three cues, a byte each between
// exact pose samples. Tag each group of four ticks and reserve direction
// 255 for missing ticks so skips and wraps cannot replay stale impacts.
export class ImpactHistory {
  constructor(capacity, count) {
    this.stride = 3*count
    this.groups = new Int32Array(capacity).fill(-1)
    this.states = new Uint8Array(capacity*4*this.stride)
  }
  record(race, tick=Math.round(race.time*120)) {
    const group = Math.floor(tick/4)
    const slot = group % this.groups.length
    const start = slot*4*this.stride
    if (this.groups[slot]!==group) {
      this.groups[slot] = group
      this.states.fill(255, start, start+4*this.stride)
    }
    let i = start+(tick%4)*this.stride
    for (const car of race.cars) {
      this.states[i++] = Math.round(car.impact*255)
      this.states[i++] = Math.round(car.impactSide*127)+127
      this.states[i++] = Math.round(car.scrape*255)
    }
  }
  read(car, index, t, from) {
    // Anchor to the actual preceding pose. Repeatedly adding 1/120 over
    // an hour drifts enough to put a boundary in the preceding tick.
    // Only tolerate rounding of the few additions since that pose.
    const epsilon = 4 * Number.EPSILON * Math.max(1,t)
    const elapsed = Math.floor((t-from+epsilon)*120)
    this.readTick(car,index,Math.round(from*120)+elapsed)
  }
  readTick(car, index, tick) {
    const group = Math.floor(tick/4)
    const slot = group % this.groups.length
    const i = (slot*4+tick%4)*this.stride + 3*index
    if (this.groups[slot]!==group || this.states[i+1]===255) return
    car.impact = this.states[i]/255
    car.impactSide = (this.states[i+1]-127)/127
    car.scrape = this.states[i+2]/255
  }
}
