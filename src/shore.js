import {fillMotor} from './audio.js';

// One scripted pass around the waterfront bend. These are listening cues,
// independent of the race gearbox. Each point gives time, exit rpm, load
// and (until the apex) the lower approach rpm at the same instant.
const corner = [
  [0, 9500, .56, 5400], [2.25, 14800, 1, 8200],         // fifth, approach
  [2.44, 14100, .22, 7850], [2.92, 11600, .12, 6050],
  [3.00, 13700, .98, 9300], [3.11, 13000, .24, 7960],     // fourth, rev match
  [3.58, 10800, .12, 6250], [3.66, 13500, .96, 9690], [3.77, 12500, .20, 8100],
  [4.28, 10100, .10, 6800], [4.37, 13600, .98, 11200], [4.49, 12400, .19, 10100],
  [5.04, 9280, .13, 9280], [5.31, 9700, .52], [5.57, 10800, .92], // second, apex
  [6.38, 14900, 1], [6.46, 11920, 1],                     // third
  [7.43, 14850, 1], [7.51, 12565, 1],                     // fourth
  [8.67, 14750, 1], [8.75, 12955, 1], [10.6, 14500, .94]  // fifth
];

// Diffuse surf and breeze, with one car heard across the water.
export function shore(left, right, rate) {
  const tau = 2 * Math.PI;
  const coefficient = (frequency) => 1 - Math.exp(-tau * frequency / rate);
  const smooth = (a, b, x) => {
    const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  let seed = 0x7cecdc31;
  const noise = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2147483648 - 1;
  };
  const slow = coefficient(1.6);
  const swell = coefficient(135);
  const water = coefficient(780);
  const spray = coefficient(2350);
  const drift = coefficient(440);
  const sideHigh = coefficient(1750);
  const exhaust = new Float32Array(96000), intake = new Float32Array(96000);
  fillMotor(exhaust, true, noise);
  fillMotor(intake, false, noise);
  const road = coefficient(1800);
  let motion = 0, deep = 0, foam = 0, mist = 0;
  let side = 0, sideMist = 0, roadMid = 0;
  const echo = Math.round(rate * 0.193);
  // Each performance needs its own phase and echo. The exit keeps running
  // under the approach so it reaches the apex with exactly its original sound.
  function voice(braking) {
    let position = 0, motor = 0;
    const reflections = new Float32Array(echo);
    return function sample(i, rpm, load, doppler, vicinity, gain, cut, hiss) {
      position += 48000 / rate * rpm / 9000 * doppler;
      // Keep the half-rate overrun continuous through two revolutions of the loop.
      if (position >= 2 * exhaust.length) position -= 2 * exhaust.length;
      const index = Math.floor(position), a = index % exhaust.length;
      const b = (a + 1) % exhaust.length, blend = position - index;
      const power = exhaust[a] + blend * (exhaust[b] - exhaust[a]);
      const induction = intake[a] + blend * (intake[b] - intake[a]);
      const half = index >> 1;
      const overrun = exhaust[half] + (position * .5 - half)
        * (exhaust[(half + 1) % exhaust.length] - exhaust[half]);
      const engine = (.32 + .22 * load) * power + .17 * induction
        + (braking ? .32 : .2) * (1 - load) * overrun + .05 * roadMid;
      const cutoff = braking
        ? 620 + (900 + 1100 * load) * vicinity
        : 850 + (1300 + 1750 * load) * vicinity;
      motor += coefficient(cutoff) * (engine - motor);
      const direct = .47 * gain * (motor * (1 - .83 * cut) + .16 * roadMid * hiss);
      const reflected = reflections[i % echo];
      reflections[i % echo] = direct + 0.31 * reflected;
      return {direct, reflected};
    };
  }
  const approach = voice(true), exit = voice(false);
  const join = 5.02; // Finish the crossfade before the apex, including ear delay.
  let segment = 0;
  const head = .00048 * rate;
  const delay = new Float32Array(Math.ceil(head) + 2);
  function ear(i, lag) {
    const at = i - lag, first = Math.floor(at), k = (first + delay.length) % delay.length;
    return delay[k] + (delay[(k + 1) % delay.length] - delay[k]) * (at - first);
  }

  for (let i = 0; i < left.length; i++) {
    const t = i / rate;
    const n = noise();
    const s = noise();
    const r = noise();
    motion += slow * (n - motion);
    deep += swell * (n - deep);
    foam += water * (n - foam);
    mist += spray * (n - mist);
    side += drift * (s - side);
    sideMist += sideHigh * (s - sideMist);
    const wash = 0.78 + 0.15 * Math.sin(tau * (0.185 * t + 0.06))
      + 0.08 * Math.sin(tau * (0.37 * t + 0.62)) + 2.0 * motion;
    const coast = wash * (0.17 * deep + 0.056 * foam + 0.008 * (mist - foam));
    const air = 0.034 * side + 0.011 * (sideMist - side);

    // The car slows as it turns across the listener, then opens up to the right.
    const turn = t - 5.35, span = Math.abs(turn);
    const x = turn * (27 + 4.6 * span), y = 48 + 1.65 * turn * turn;
    const distance = Math.hypot(x, y), direction = x / distance;
    const radial = (x * (27 + 9.2 * span) + y * 3.3 * turn) / distance;
    const vicinity = 48 / distance, doppler = 343 / (343 + radial);
    const gain = Math.pow(vicinity, 1.25 - .28 * smooth(6.5, 8.7, t)) * smooth(.32, 2.32, t);
    while (segment < corner.length - 2 && t >= corner[segment + 1][0]) segment++;
    const from = corner[segment], to = corner[segment + 1];
    const u = smooth(from[0], to[0], t);
    const rpm = from[1] + (to[1] - from[1]) * u;
    const load = from[2] + (to[2] - from[2]) * u;
    roadMid += road * (r - roadMid);
    // A short torque cut and release of air on each upshift.
    const since = t - (t < 7.3 ? 6.38 : t < 8.54 ? 7.43 : 8.67);
    const cut = smooth(-.018, 0, since) * (1 - smooth(.046, .095, since));
    const hiss = smooth(0, .014, since) * (1 - smooth(.014, .16, since));
    let {direct, reflected} = exit(i, rpm, load, doppler, vicinity, gain, cut, hiss);
    if (t < join) {
      const low = from[3] + (to[3] - from[3]) * u;
      const entry = approach(i, low, load, doppler, vicinity, gain, cut, hiss);
      const mix = smooth(4.89, join, t) * Math.PI / 2;
      const a = Math.cos(mix), b = Math.sin(mix);
      direct = entry.direct * a + direct * b;
      reflected = entry.reflected * a + reflected * b;
    }
    // The near ear hears the car first. Keep the reflections wider and
    // less directional than the engine so the pass also folds down to mono.
    delay[i % delay.length] = direct;
    const pan = .56 * direction;
    const l = ear(i, head * Math.max(0, direction)) * (1 - pan) + .21 * reflected;
    const rPass = ear(i, head * Math.max(0, -direction)) * (1 + pan) + .21 * reflected;
    const fade = smooth(0, 0.12, t) * (1 - smooth(8, 10.5, t));
    left[i] = fade * (coast + air + l);
    right[i] = fade * (coast - air + rPass);
  }
}
