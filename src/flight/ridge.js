// Lay out bends in plan, then measure stations on the 3D centreline.
// A pair of equal circular arcs in elevation joins level decks. Grade
// changes continuously from zero to its peak halfway and back to zero.
const {sin, cos, atan, asin, PI} = Math

function transition(run, rise) {
  const r = (run*run+rise*rise)/(4*rise)
  const length = 4*r*atan(rise/run)
  const grade = s => Math.min(s,length-s)/r
  const station = d => d<run/2 ? r*asin(d/r) : length-r*asin((run-d)/r)
  function profile(s) {
    const angle = grade(s)
    const y = r*(1-cos(angle)), d = r*sin(angle)
    return s<length/2 ? {d,y} : {d:run-d,y:rise-y}
  }
  return {length,grade,station,profile}
}

export function canyonReturn(north, radius, launch) {
  const exit = north+PI*radius, northZ = launch-north
  const turns = [{start:north, end:exit, radius, dir:1}]

  // L–R–L around the ridge, with a hundred metres to move across on
  // exit from the north turn. Symmetry keeps both original tower axes.
  const bridgeZ = -670, span = 720, drop = 18
  const outer = 145, inner = 115, sweep = PI/6
  const extra = 2*(inner+outer)*(sweep-sin(sweep))
  const descent = transition(bridgeZ-northZ+extra,-drop)
  const start = exit+descent.length
  const bridge = {start,end:start+span,x:2*radius,y:-drop}

  // Start climbing before turn-in. Three 60° arcs cover half the entry
  // radius, then a full middle radius, then half the last radius across
  // the course. The tightest arc starts nearly 75% of the way round.
  const southZ = 420, lead = 60
  const first = 136, last = 2*radius-first
  const climb = transition(lead+PI*radius,drop)
  const foot = bridge.end+southZ-(bridgeZ+span)-lead
  const south = foot+climb.station(lead)
  const summit = foot+climb.length
  const length = summit+southZ-launch+(first-last)*sin(PI/3)

  // Store a tangent point and heading for each arc so the simulation
  // and every camera can sample the same ribbon in either direction.
  const arcs = []
  function series(start, slope, z, lead, bends) {
    let x = bridge.x, d = lead, yaw = -PI
    z += lead
    for (const [r,angle] of bends) {
      const next = d+Math.abs(r)*angle
      const turn = {start:start+slope.station(d),end:start+slope.station(next),
        dir:Math.sign(r),radius:Math.abs(r)}
      turns.push(turn)
      arcs.push({turn,x,z,yaw,d,r})
      const end = yaw-turn.dir*angle
      x += r*(cos(yaw)-cos(end))
      z += r*(sin(end)-sin(yaw))
      d = next
      yaw = end
    }
  }
  series(exit,descent,northZ,100,[[-outer,sweep],[inner,2*sweep],[-outer,sweep]])
  series(foot,climb,southZ-lead,lead,[[first,PI/3],[radius,PI/3],[last,PI/3]])

  function grade(s) {
    if (s>=exit && s<bridge.start) return descent.grade(s-exit)
    if (s>=foot && s<summit) return climb.grade(s-foot)
    return 0
  }

  // Heading changes per driven metre. The horizontal component of a
  // metre on the slope is cos(grade) metres in the plan above.
  function curvature(s) {
    if (s<north) return 0
    for (const t of turns) if (s>=t.start && s<t.end) return t.dir*cos(grade(s))/t.radius
    return 0
  }

  function sample(s) {
    if (s<exit) {
      const a = (s-north)/radius
      return {x:radius*(1-cos(a)), y:0, z:northZ-radius*sin(a), yaw:-a, curvature:1/radius}
    }
    if (s>=summit) return {x:0, y:0, z:launch+length-s, yaw:0, curvature:0}
    if (s>=bridge.start && s<foot)
      return {x:bridge.x, y:bridge.y, z:bridgeZ+(s-bridge.start), yaw:-PI, curvature:0}
    const down = s<bridge.start
    const p = down ? descent.profile(s-exit) : climb.profile(s-foot)
    const y = down ? p.y : p.y-drop
    for (const a of arcs) {
      if (s<a.turn.start || s>=a.turn.end) continue
      const yaw = a.yaw-(p.d-a.d)/a.r
      return {x:a.x+a.r*(cos(a.yaw)-cos(yaw)), y, z:a.z+a.r*(sin(yaw)-sin(a.yaw)),
        yaw, curvature:cos(grade(s))/a.r}
    }
    const origin = down ? northZ-(s>=turns[3].end ? extra : 0) : southZ-lead
    return {x:bridge.x, y, z:origin+p.d, yaw:-PI, curvature:0}
  }
  return {length,turns,south,bridge,grade,curvature,sample}
}
