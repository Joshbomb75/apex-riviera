// Approximate surface thermal model. Work at each patch heats a small
// effective tread mass. Pressure is the selected cold pressure in psi.
const {abs, min, max} = Math
export function prepareCompound(car, wet) {
  car.compound ??= wet ? 'Wet' : 'Medium'
  car.temps = Array(4).fill(wet ? 60 : 78)
  car.wear = [0, 0, 0, 0]
  car.water = Array(4).fill(wet ? 1 : 0)
  car.grip = [1, 1, 1, 1]
}

export function compoundGrip(c, i, wet) {
  const soft=c.compound==='Soft', hard=c.compound==='Hard'
  const target = wet ? 71 : soft ? 90 : hard ? 99 : 94
  const delta = c.temps[i] - target
  const range = delta > 0 ? (wet ? 58 : 70) : (wet ? 79 : 103)
  const temp = 1 - min(.32, (delta / range) ** 2)
  const tread = 1 - c.wear[i] * (.14 + .36 * c.wear[i])
  const psi = 1 - .004 * (c.pressure - 23) ** 2
  // Water film, spray and standing puddles reduce the contact area at
  // speed. Wet rubber still trails slicks in a mostly dry groove.
  const water = c.water[i]
  const lift = max(0, water - .9) * min(1, max(0,(c.speed-51)/38) ** 2)
  const film = wet ? 1 + .16 * (1 - water) - .76 * lift : 1
  c.grip[i] = temp * tread * psi * film * (soft ? 1.036 : hard ? .979 : 1)
  return c.grip[i]
}

export function heat(c, i, dt, fx, fy, rolling, lateral, treadSpeed) {
  // Fx, Fy are force / car mass. Include the elastic slip needed to
  // transmit torque when the wheel is below the lock or spin threshold.
  const speed = abs(rolling)
  const deformation = c.loads[i] * speed * .014 * (23 / c.pressure)
  const slip = abs(rolling - treadSpeed) + .019 * speed * min(1, abs(fx) / 4)
  const slidingWork = 800 * (abs(fx) * slip + abs(fy * lateral))
  const water = c.water[i]
  // Grooved wets flex and pump water through the tread.
  const power = deformation * (1 + .33 * water) + .38 * slidingWork
  const ambient = 26 - 5 * water
  const cooling = (.004 + c.speed * .00015 + max(0,c.speed-56)*.00025 + water * .001) * (c.temps[i] - ambient)
  c.temps[i] = min(180, c.temps[i] + dt * (power / 7700 - cooling))
  const abrasion = 1 + max(0, c.temps[i] - (water ? 85 : 110)) * .022
  const wear = (deformation * .21 + .55 * slidingWork) * abrasion
  const rate = c.compound==='Soft' ? 2.52 : c.compound==='Hard' ? 1.24 : c.compound==='Wet' ? 2.55 : 1.92
  c.wear[i] = min(1, c.wear[i] + dt * wear * rate * (c.wearScale ?? 1) / 9000000)
}
