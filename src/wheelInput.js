// Native DirectInput and non-standard browser pads both supply a snapshot
// with normalized axes and Boolean buttons. Force feedback can be inactive
// while the axes are live (including during calibration).
const {abs, exp, max, min, sign, sin, sqrt, atan, PI} = Math
const finite = Number.isFinite
const clamp = (v, lo = 0, hi = 1) => max(lo, min(hi, v))
const stages = ['neutral', 'left', 'right', 'throttle', 'brake', 'upshift', 'downshift', 'done']
const minSpan = .23
const axisValue = x => finite(x) && abs(x) <= 1
const index = (n, size) => Number.isInteger(n) && n >= 0 && n < size
const deviceName = s => typeof s === 'string' && s.length <= 260 &&
  !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s) ? s.trim() : ''

function validDevice(d) {
  return d && deviceName(d.name) && Number.isInteger(d.axes) && d.axes >= 2 && d.axes <= 64 &&
    Number.isInteger(d.buttons) && d.buttons >= 0 && d.buttons <= 256
}
function validFrame(f) {
  if (!f || f.connected !== true || !Array.isArray(f.axes) || !Array.isArray(f.buttons) ||
      !validDevice({name:f.name, axes:f.axes.length, buttons:f.buttons.length})) return false
  for (const a of f.axes) if (!axisValue(a)) return false
  for (const b of f.buttons) if (typeof b !== 'boolean') return false
  return true
}
function sameDevice(d, f) {
  return deviceName(f.name) === deviceName(d.name) && d.axes === f.axes.length && d.buttons === f.buttons.length
}
function validProfile(p) {
  if (!validDevice(p) || p.version !== 1) return false
  const {steer, throttle, brake, upshift, downshift} = p
  if (!steer || !index(steer.axis, p.axes) || !axisValue(steer.center) ||
      !axisValue(steer.left) || !axisValue(steer.right)) return false
  const left = steer.left - steer.center, right = steer.right - steer.center
  if (min(abs(left), abs(right)) < minSpan || left * right >= 0) return false
  for (const pedal of [throttle, brake]) {
    if (!pedal || !index(pedal.axis, p.axes) || pedal.axis === steer.axis ||
        !axisValue(pedal.rest) || !axisValue(pedal.full) || abs(pedal.full - pedal.rest) < minSpan) return false
  }
  if (throttle.axis === brake.axis && (throttle.rest !== brake.rest ||
      (throttle.full - throttle.rest) * (brake.full - brake.rest) >= 0)) return false
  return (upshift === null || index(upshift, p.buttons)) &&
    (downshift === null || (index(downshift, p.buttons) && downshift !== upshift))
}

// Rebuild from a whitelist. A saved profile describes only the controls.
// Importing or recalibrating a device must never enable the motor.
export function sanitizeWheel(p) {
  if (!validProfile(p)) return null
  const pedal = ({axis, rest, full}) => ({axis, rest, full})
  const {axis, center, left, right} = p.steer
  return {
    version:1, name:deviceName(p.name), axes:p.axes, buttons:p.buttons,
    steer:{axis, center, left, right},
    throttle:pedal(p.throttle), brake:pedal(p.brake),
    upshift:p.upshift, downshift:p.downshift
  }
}

export function wheelMatches(profile, frame) {
  return !!(validProfile(profile) && validFrame(frame) && sameDevice(profile, frame))
}

// Find a single deliberate movement relative to the hands-off snapshot.
// Reject ambiguous axes so a second pedal or moving shifter can't silently
// replace the requested control. The wheel may remain turned during pedals.
function movedAxis(axes, rest, ignore = -1) {
  let best = 0, next = 0, axis = -1
  for (let i = 0; i < axes.length; i++) {
    if (i === ignore) continue
    const delta = abs(axes[i] - rest[i])
    if (delta > best) {
      next = best
      best = delta
      axis = i
    } else next = max(next, delta)
  }
  if (best < minSpan) return -1
  return next > .55 * best && next >= minSpan ? -2 : axis
}

export class WheelCalibration {
  constructor(frame) {
    this.index = 0
    this.error = ''
    this.result = null
    this.profile = null
    if (validFrame(frame)) this.select(frame)
  }
  get stage() { return stages[this.index] }
  select(frame) {
    this.profile = {
      version:1, name:deviceName(frame.name), axes:frame.axes.length, buttons:frame.buttons.length,
      upshift:null, downshift:null
    }
  }
  fail(message) {
    this.error = message
    return false
  }
  advance() {
    this.error = ''
    this.index++
    if (this.stage === 'done') this.result = sanitizeWheel(this.profile)
    return true
  }
  skip() {
    if (this.stage !== 'upshift' && this.stage !== 'downshift') return false
    return this.advance()
  }
  capture(frame) {
    const stage = this.stage
    if (stage === 'done') return false
    if (!validFrame(frame)) return this.fail('Connect a wheel with steering and pedal axes.')
    if (!this.profile) this.select(frame)
    const p = this.profile
    if (!sameDevice(p, frame)) return this.fail('Reconnect the same wheel or restart calibration.')
    const {axes, buttons} = frame
    if (stage === 'neutral') {
      // Some drivers reuse and mutate the same array on every poll.
      this.rest = axes.slice()
      this.held = buttons.slice()
    } else if (stage === 'upshift' || stage === 'downshift') {
      let chosen = null
      for (let i = 0; i < buttons.length; i++) {
        if (!buttons[i] || this.held[i]) continue
        if (chosen !== null) return this.fail('Hold just one paddle.')
        chosen = i
      }
      if (chosen === null) return this.fail('Hold a paddle or skip this binding.')
      if (chosen === p.upshift) return this.fail('Use a different paddle for downshifts.')
      p[stage] = chosen
    } else {
      const pedal = stage === 'throttle' || stage === 'brake'
      const axis = movedAxis(axes, this.rest, pedal ? p.steer.axis : -1)
      if (axis === -2) return this.fail('Move only the requested control.')
      if (axis < 0) return this.fail(pedal ? 'Press the pedal fully and hold.' : 'Turn the wheel to full lock and hold.')
      const rest = this.rest[axis], value = axes[axis]
      if (stage === 'left') {
        if (1 - abs(rest) < minSpan) return this.fail('Restart calibration with the steering centered.')
        p.steer = {axis, center:rest, left:value}
      } else if (stage === 'right') {
        if (axis !== p.steer.axis || (p.steer.left-rest)*(value-rest) >= 0)
          return this.fail('Turn the same wheel to the opposite lock.')
        p.steer.right = value
      } else {
        if (stage === 'brake') {
          const t = p.throttle
          const throttle = (axes[t.axis] - t.rest) / (t.full - t.rest)
          // A shared sensor must move through its rest point. Otherwise
          // a slightly held accelerator could be mistaken for a second pedal.
          if (throttle > .12 || (t.axis === axis && throttle >= 0))
            return this.fail('Release the accelerator before pressing the brake.')
        }
        p[stage] = {axis, rest, full:value}
      }
    }
    return this.advance()
  }
}

// Normalize each half of the wheel separately. Reversed sensors, off-centre
// racks, inverted pedals and shared accelerator/brake axes use the same math.
export function readWheel(profile, frame, deadzone = .02) {
  if (!wheelMatches(profile, frame)) return null
  const {steer, throttle, brake, upshift, downshift} = profile
  const delta = frame.axes[steer.axis] - steer.center
  const toRight = delta / (steer.right - steer.center)
  const position = toRight >= 0 ? toRight : -delta / (steer.left - steer.center)
  const zone = finite(deadzone) ? clamp(deadzone, 0, .25) : .02
  function pedal({axis, rest, full}) {
    const raw = (frame.axes[axis] - rest) / (full - rest)
    // Leave small margins at both mechanical stops to reject sensor noise.
    return clamp((raw - .02) / .96)
  }
  return {
    steer:abs(position) <= zone ? 0 : sign(position) * clamp((abs(position) - zone) / (1 - zone)),
    throttle:pedal(throttle), brake:pedal(brake),
    upshift:upshift !== null && frame.buttons[upshift],
    downshift:downshift !== null && frame.buttons[downshift]
  }
}

// Signed rack torque, positive to the right, normalized to the user's chosen
// strength. Input is wheel position, not the car's speed-limited road angle.
// The caller also stops the hardware on pause, loss of focus and disconnect.
export class WheelTorque {
  constructor() { this.reset() }
  reset() {
    this.previous = null
    this.rate = this.force = this.absPhase = 0
    return 0
  }
  step(car, controls, dt, strength = 0) {
    if (!finite(strength) || strength <= 0 || !finite(dt) || dt <= 0 || dt > .1 ||
        !finite(car?.speed) || car.speed <= .5 || car.pitting || !finite(controls?.steer) ||
        !finite(car.slipFront)) return this.reset()
    const wheel = clamp(controls.steer, -1, 1)
    const velocity = this.previous === null ? 0 : (wheel - this.previous) / dt
    this.previous = wheel
    this.rate += (clamp(velocity, -6, 6) - this.rate) * (1 - exp(-24 * dt))

    // Use the front tyre model's slip curve. Pneumatic trail falls as the
    // contact patch slides, even before the front axle loses lateral force.
    const slip = car.slipFront
    const front = (car.loads?.[0] ?? 1766) + (car.loads?.[1] ?? 1766)
    const load = sqrt(clamp(front / 3532, 0, 4))
    const trail = 1 / (1 + (slip / .135) ** 2)
    const grip = clamp(1 - .68*(car.understeer ?? 0) - .57*(car.lockup ?? 0), .12, 1)
    // The road solver integrates left and right trail independently.
    // Normalise its moment by the approximate front acceleration at 1 g.
    const align = car.brakeTemp && finite(car.rack)
      ? -.48 * car.rack / (8.46 * Math.max(.5,load)) * grip
      : -.48 * load * sin(1.45 * atan(18 * slip)) * trail * grip
    const caster = -.13 * wheel * (.65 + .35 * load)
    const damping = -.029 * this.rate

    // Suspension samples each front contact at the hub. Fade the repeating
    // ridges as we approach one metre per output sample, so they cannot
    // alias into a slow pull on a long kerb. The actual spring kick remains.
    const bump = ((car.roadReaction?.[0] ?? 0) - (car.roadReaction?.[1] ?? 0)) / 1800
    const ridge = car.kerbRack ?? (clamp(car.curb ?? 0) * sin(PI * (car.s ?? 0)) * sign(car.x ?? 1))
    const kerb = ridge * clamp(4*(1-car.speed*dt))
    const flat = (car.thump?.[0]??0)-(car.thump?.[1]??0)
    // Hydraulic pulses run on a clock even as the car slows.
    this.absPhase = car.absActive ? (this.absPhase+12*dt)%1 : 0
    const pulse = .047*sin(2*PI*this.absPhase)*clamp((1-24*dt)*3)
    const road = .105 * clamp(bump, -1, 1) + .135 * kerb + .22*flat + pulse

    const fade = clamp((car.speed - .5) / 10)
    const cap = clamp(strength) * fade * fade * (3 - 2 * fade)
    const target = cap * clamp(align + caster + damping + road, -1, 1)
    if (!finite(target)) return this.reset()
    // Filtering and slew limits are in seconds. Lowering the strength cap
    // and stopping the motor take precedence over the normal output ramp.
    const change = (target - this.force) * (1 - exp(-40 * dt))
    const limit = 5 * dt
    this.force = clamp(this.force + clamp(change, -limit, limit), -cap, cap)
    return this.force
  }
}
