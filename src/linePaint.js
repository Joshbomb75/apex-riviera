import {BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial} from 'three'
import {brakeWarning,nextCorner} from './coach.js'
import {createLine} from './practiceLine.js'

// A tile spans four asphalt sections. Sample the actual road cross-sections
// (including bank and elevation), lifting the decal just clear of grid paint.
// Duplicate a short head so one draw range also covers a lap crossing.
const sections = 4, vertices = (sections+1)*2, indices = sections*6, windowTiles = 32

function ribbon(track, line, count) {
  const position = [], uv = [], faces = []
  for (let i = 0; i < count+windowTiles; i++) {
    for (let j = 0; j <= sections; j++) {
      const s = ((i+j/sections)%count)*track.length/count
      const {pos, right, up} = track.sample(s)
      const x = line.offset(s)
      const a = position.length/3
      for (const side of [-1,1]) {
        const point = pos.clone().addScaledVector(right, x+.85*side).addScaledVector(up, .018)
        position.push(point.x, point.y, point.z)
        uv.push(side, j/sections)
      }
      if (j) faces.push(a-2,a-1,a+1, a-2,a+1,a)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setIndex(faces)
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  const cues = new BufferAttribute(new Uint8Array((count+windowTiles)*vertices), 1)
  geometry.setAttribute('cue', cues.setUsage(DynamicDrawUsage))
  return geometry
}

function paint() {
  return new ShaderMaterial({
    transparent:true, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    vertexShader:`
      attribute float cue;
      varying vec2 mark;
      varying float action, fade;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * eye;
        mark = uv;
        action = cue;
        fade = 1. - smoothstep(110.,210.,-eye.z);
      }`,
    fragmentShader:`
      varying vec2 mark;
      varying float action, fade;
      void main() {
        if (action < .5 || fade <= 0.) discard;
        float x = abs(mark.x), y = mark.y-.5;
        // Forward chevron, diamond and two transverse bars. Longitudinal
        // stretch compensates for the low eye point in the cockpit.
        float d = max(abs(y-.23+.46*x)-.13, .44*(x-.86));
        vec3 ink = vec3(.012,1.08,.58);
        if (action > 2.5) {
          d = max(abs(abs(y)-.17)-.095, .44*(x-.9));
          ink = vec3(1.5,.047,.028);
        } else if (action > 1.5) {
          d = abs(y)+.42*x-.35;
          ink = vec3(1.42,.66,.025);
        }
        // A dark keyline separates the paint from the sun and wet road.
        // At subpixel scale blend towards a narrow continuous guide.
        float aa = clamp(.5*fwidth(d),.003,.16);
        float farMix = smoothstep(.14,.6,fwidth(y));
        float shape = 1.-smoothstep(-aa,aa,d);
        float rim = 1.-smoothstep(.04-aa,.04+aa,d);
        float spine = 1.-smoothstep(.07,.16,x);
        float fill = mix(max(shape,.34*spine), .81, farMix);
        float alpha = mix(max(rim,.66*spine),1.-smoothstep(.42,.97,x),farMix);
        gl_FragColor = vec4(mix(vec3(.003,.009,.014),ink,fill), .85*alpha*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

// Lazily allocate one mesh for a road. Weather changes can alter the path.
// The ordinary renderer disposer owns its geometry and material thereafter.
export function linePaint(scene, track) {
  const count = Math.ceil(track.length/16)*2
  const stride = track.length/count
  const visible = new Uint8Array(windowTiles)
  const brake = 1, released = 2
  const warningHistory = new Uint8Array(windowTiles)
  let mesh, line, rain, lastMode, previous, lastTime, lastS, clearSince
  function reset() { lastMode = null; clearSince = lastTime = lastS = undefined }
  function show(mode, wet, p, race) {
    if (!line || rain !== wet) {
      reset()
      rain = wet
      line = createLine(track, wet)
      const geometry = ribbon(track, line, count)
      if (!mesh) {
        mesh = new Mesh(geometry, paint())
        mesh.name = 'Racing line'
        mesh.renderOrder = -1
        mesh.frustumCulled = false
        scene.add(mesh)
      } else {
        mesh.geometry.dispose()
        mesh.geometry = geometry
      }
    }
    const grip = Math.min(...p.grip)
    const start = Math.floor(p.s/stride)-2
    const now = race?.time
    if (lastMode !== mode || start < previous || now < lastTime) reset()
    const warning = brakeWarning(p, p.stability)
    // Wait a full guide refresh with both sampled warnings clear.
    // A brake squeeze can suppress the instant warning while the
    // corner still calls for braking. At least one intermediate draw
    // must confirm clearance. Keep the hold on reversals and long gaps.
    const manual = Number.isFinite(now) && !p.stability && !p.pitting && p.gear > 0
    const braking = warning || p.brake >= .36 || (manual && nextCorner(track,race,p)?.brake)
    const clear = manual && !braking && p.speed <= p.targetSpeed
    if (!clear || p.s < lastS) clearSince = undefined
    else if (clearSince === undefined || now-lastTime >= .05-1e-9) clearSince = now
    const free = clearSince !== undefined && now-clearSince >= .05-1e-9
    lastTime = now
    lastS = p.s
    const first = (start%count+count)%count
    const {geometry} = mesh, {cue} = geometry.attributes
    let changed = false
    for (let i = first; i < first+windowTiles; i++) {
      const tile = start+i-first
      const station = (tile+.5)*stride
      const {action, corner} = line.at(station, grip, p.speed, station-p.s)
      const planned = !corner && mode === 'Corners' ? 0 :
        action === 'brake' ? 3 : action === 'coast' ? 2 : 1
      // Keep the strongest planned mark across grip fluctuations and
      // the lap seam. Track immediate speed warnings separately, on the
      // same painted tiles and with the same reach as the original HUD.
      const slot = (tile%windowTiles+windowTiles)%windowTiles
      const known = lastMode === mode && tile < previous+windowTiles
      visible[slot] = known ? Math.max(planned, visible[slot]) : planned
      let state = known ? warningHistory[slot] : 0
      if (planned && warning && station-p.s < Math.max(18,p.speed*.4)) state = brake
      // A renewed warning can fall between draws. On a previously
      // warned tile, restore the bars as soon as the driver brakes.
      if (state === released && (braking || visible[slot] > 1)) state = brake
      if (state === brake && free && planned === 1 && visible[slot] === 1) {
        const s = (station%track.length+track.length)%track.length
        // Only restore an acceleration arrow at a corner exit. Never
        // downgrade a planned brake, a coast mark or an approach.
        if (track.turns.some(t => s >= (t.start+t.end)/2 && s <= t.end+48)) state = released
      }
      warningHistory[slot] = state
      const code = state === brake ? 3 : visible[slot]
      if (cue.getX(i*vertices) === code) continue
      cue.array.fill(code, i*vertices, (i+1)*vertices)
      changed = true
    }
    if (changed) {
      cue.clearUpdateRanges()
      cue.addUpdateRange(first*vertices, windowTiles*vertices)
      cue.needsUpdate = true
    }
    previous = start
    lastMode = mode
    geometry.setDrawRange(first*indices, windowTiles*indices)
    mesh.visible = true
  }
  return {show, reset, hide(){if (mesh) mesh.visible = false}}
}
