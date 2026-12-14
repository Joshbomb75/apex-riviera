// The driving ribbon and flight corridor share one metre scale. Distances
// always increase through the gap, even while a car is above the deck.
import {lip} from './path.js'

const {sin, cos, atan, PI} = Math
export const radius = 110, width = 20
export const launch = 360, landing = 980, touchdown = 1040
export const north = 1400, south = north + PI * radius + 1460
export const length = south + PI * radius + 60
const slope = 6 / 59
export const distance = s => s - Math.floor(s / length) * length

export function rampAngle(s) {
  const d = launch - distance(s)
  return d >= 0 && d < 59 ? atan(slope * (1 - d / 59)) : 0
}

// Desired flight line only. The roll and elevator servos can follow it,
// but the rendered car always uses its integrated position and attitude.
export function reference(s) {
  const p = distance(s)
  if (p <= launch) return {x:0, y:lip(launch - p)}
  if (p >= touchdown) return {x:0, y:0}
  const u = (p - launch) / (touchdown - launch)
  const v = Math.min(1, (p - launch) / (landing - launch))
  // Hermite curve with an exact ramp tangent and shallow final descent.
  const y = 3 * (1 - u*u*(3 - 2*u)) + 8 * sin(PI*u)**2 +
    (touchdown - launch) * u * (1-u) * (slope * (1-u) + .028 * u)
  return {x:v<1 ? 16 * sin(2*PI*v) * sin(PI*v) : 0, y}
}

export const gates = [550, 780].map(s => ({s, ...reference(s), radius:14}))

export function curvature(s) {
  const p = distance(s)
  return (p >= north && p < north + PI*radius) ||
    (p >= south && p < south + PI*radius) ? 1/radius : 0
}

// Three.js convention, forward is local -Z. Positive lateral displacement
// adds (cos(yaw), 0, -sin(yaw)) times the offset to this centre point.
export function sample(s) {
  const p = distance(s)
  if (p < north) return {x:0, y:p < landing ? reference(p).y : 0, z:launch-p, yaw:0, curvature:0}
  if (p < north + PI*radius) {
    const a = (p-north)/radius
    return {x:radius*(1-cos(a)), y:0, z:-1040-radius*sin(a), yaw:-a, curvature:1/radius}
  }
  if (p < south) return {x:2*radius, y:0, z:420+p-south, yaw:-PI, curvature:0}
  if (p < south + PI*radius) {
    const a = (p-south)/radius
    return {x:radius*(1+cos(a)), y:0, z:420+radius*sin(a), yaw:-PI-a, curvature:1/radius}
  }
  return {x:0, y:0, z:360+length-p, yaw:0, curvature:0}
}
