// Distance along the road in metres, speed in m/s. These are flying-lap
// references, independent of timing, driver aids, ghosts and input devices.
export const racingLines = ['Off', 'Corners', 'Full lap']

export function activeLine(session, setting, benchmark) {
  return !benchmark && session.solo && (!session.stage || session.stage === 'practice') &&
    (setting === 'Corners' || setting === 'Full lap') ? setting : 'Off'
}

// Per turn: approach speed, brake distance before the bend, apex speed.
// Rounded from clean 120 Hz laps on Medium and Wet (see 4.13 playtest
// notes). Zero marks a bend taken on power or with a lift at this grip.
// Keep the linked sections together, e.g. braking for Sirocco T4 begins
// while still rounding T3.
const references = {
  azur: [
    [88,66,53, 81,100,42], [66,29,51, 57,40,40], [71,57,42, 63,70,34],
    [47,14,38, 40,17,31], [55,29,39, 48,35,32], [51,0,51, 40,0,40],
    [65,65,32, 56,71,26], [63,21,52, 55,34,41], [57,46,32, 48,48,27],
    [74,73,37, 67,92,30], [64,13,56, 55,27,43], [60,17,50, 50,22,40]
  ],
  summit: [
    [97,12,87, 91,77,61], [90,86,48, 73,91,39], [71,79,32, 64,94,27],
    [77,34,59, 71,63,46], [72,23,60, 62,37,46], [83,0,83, 70,12,63],
    [88,58,59, 75,80,45], [78,55,50, 72,83,40], [63,39,44, 54,44,36],
    [55,14,46, 46,17,37], [70,14,61, 63,37,47], [74,61,44, 66,78,36],
    [60,22,48, 51,28,38]
  ],
  dune: [
    [97,0,96, 95,54,70], [96,0,93, 85,0,83], [97,0,95, 90,0,87],
    [95,133,32, 87,169,25], [73,54,46, 65,79,36], [73,22,60, 64,46,45],
    [65,44,42, 50,39,34], [55,38,35, 46,38,29], [46,22,33, 40,23,28],
    [53,20,41, 45,22,34], [78,33,60, 72,66,47], [67,3,63, 54,8,49],
    [79,39,59, 70,64,46], [77,7,71, 68,36,53], [79,4,75, 68,28,55]
  ]
}

const {min, max, sqrt, floor} = Math
const wrap = (s, length) => s - length*floor(s/length)

// Join the inside of each bend to the next with half cosines. Unwind to
// the outside on long exits. Through a close left/right pair keep the
// first inside as the approach to the second, avoiding a second weave.
function path(track, wet) {
  const {turns, length} = track
  const nodes = []
  for (const [i, t] of turns.entries()) {
    const arc = t.end - t.start
    const next = turns[(i+1)%turns.length]
    const gap = next.start + (i+1 === turns.length ? length : 0) - t.end
    const side = t.dir*(wet ? 3.1 : 3.5)*min(1, .1+130/t.r)
    nodes.push([t.start + arc*.51, side])
    if (next.dir === t.dir) {
      const run = min(gap*.5, 40)
      nodes.push([t.end+run, -side*min(1, gap/48)])
      if (gap > 2*run) nodes.push([t.end+gap-run, -side])
    } else if (gap > 135) {
      nodes.push([t.end+24, -.7*side], [t.end+gap-24, .9*side])
    } else if (gap > 70) {
      nodes.push([t.end+min(40, gap*.5), .5*side])
    }
  }
  // A turn-in on the pit straight can lie beyond the lap origin.
  for (const node of nodes) node[0] = wrap(node[0], length)
  nodes.sort((a,b) => a[0]-b[0])
  nodes.unshift([nodes.at(-1)[0]-length, nodes.at(-1)[1]])
  nodes.push([nodes[1][0]+length, nodes[1][1]])
  return s => {
    const u = wrap(s, length)
    let i = 1
    while (nodes[i][0] < u) i++
    const [a, x] = nodes[i-1], [b, y] = nodes[i]
    return x + (y-x)*.5*(1-Math.cos(Math.PI*(u-a)/(b-a)))
  }
}

export function createLine(track, wet) {
  const {length} = track
  const offset = path(track, wet)
  const turns = track.turns.map((t, i) => {
    const [peak, brake, apex] = references[track.id][i].slice(wet ? 3 : 0)
    const arc = t.end - t.start
    const release = min(18, arc*.24)
    // Long sweepers need a short lift followed by maintenance throttle.
    // Give the slowest corners a later return to power.
    const coast = min(arc*.65, release + .59*apex)
    const exit = arc - min(24, .27*arc)
    const decel = (wet ? .74 : 1)*(20 + .0058*peak**2)*.66
    const slope = brake ? (peak**2-apex**2)/(brake+release) : 2*decel
    return {start:t.start, arc, peak, brake, apex, release, coast, exit, decel, slope}
  })
  // Grip is the current weakest contact patch. The wet tyre model's
  // base friction is already reflected in its own lap, so apply only
  // the change from normal working grip here.
  const normal = wet ? 1 : track.id === 'azur' ? .96 : .94
  function at(s, grip = 1, speed = 0, ahead = 0) {
    const mu = max(.46, min(1.08, grip/normal))
    const scale = sqrt(mu)
    let limit = 97, corner = false, braking = false, coasting = false
    for (const t of turns) {
      const d = wrap(t.start - s + t.arc + 420, length) - t.arc - 420
      if (d > 560) continue
      const target = min(97, t.apex*scale)
      // After the apex a second envelope opens progressively. The lower
      // of exit and entry limits wins where the bends overlap.
      if (d < -t.exit) {
        if (d >= -t.arc-48) corner = true
        limit = min(limit, sqrt(target**2 + 24*(-d-t.exit)))
        continue
      }
      // Adjust the measured braking run by the change in kinetic energy
      // to shed, including extra speed carried in from a faster approach.
      // Allow time to react and taper off as lateral load builds.
      // A distant mark is reached after slowing for intervening bends.
      const projected = sqrt(max(0, speed**2-2*t.decel*mu*max(0, ahead)))
      const entry = max(projected, t.peak)
      const extra = ((entry**2-target**2)/mu - (t.peak**2-t.apex**2))/(2*t.decel)
      const lead = max(0, t.brake + extra) + .2*entry
      if (d <= lead+70) corner = true
      const room = max(0, d+t.release)
      limit = min(limit, sqrt(target**2 + t.slope*mu*room))
      if (d > lead) continue
      if (room > 0 && (t.brake || extra > 8)) braking = true
      else if (d > -t.coast || projected > target+1.5) coasting = true
    }
    return {x:offset(s), speed:limit, corner, action:braking ? 'brake' : coasting ? 'coast' : 'accelerate'}
  }
  return {at, offset}
}
