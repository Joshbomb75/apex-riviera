// Run from the APEX Riviera 4.10.2 repository with dependencies installed:
// node scripts/playtest/4.10.2/trackside.mjs
// Geometric estimate only. This does not render a replay or test other cameras.
// Port Azur centre line, no suspension travel or body rotations relative to
// the road, 300 km/h, 1x playback, 60 fps. Each pair of frames straddles one
// camera change symmetrically. Count boundaries in [0, lap length).
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { createTrack } = await import(pathToFileURL(resolve(process.cwd(), 'src/track.js')));
const track = createTrack(null, 'azur');
const speed = 300 / 3.6, fps = 60;
const halfStep = speed / fps / 2;

function view(s) {
  // Mirrors the view===4 branch in v4.10.2 src/graphics.js.
  const post = (Math.floor((s + 18) / 54) + .39) * 54;
  const f = track.sample(post), k = track.curvature(post);
  const side = Math.abs(k) > .001 ? -Math.sign(k) : Math.sign(Math.cos(post));
  const camera = f.pos.addScaledVector(f.up, 4.48).addScaledVector(f.right, side * 8.44);
  const car = track.sample(s);
  // Car base 0.010 m above the road. Local -Z is track forward.
  const look = car.pos.addScaledVector(car.up, .010 + .66).addScaledVector(car.forward, .5);
  const direction = look.sub(camera);
  const fov = Math.max(18, Math.min(64, 13 + 266 / (direction.length() + 1)));
  return { direction, fov };
}

const cuts = [];
for (let s = 54 - 18; s < track.length; s += 54) {
  const a = view(s - halfStep), b = view(s + halfStep);
  cuts.push({
    metres: s,
    directionChangeDeg: +(a.direction.angleTo(b.direction) * 180 / Math.PI).toFixed(2),
    absoluteFovChangeDeg: +Math.abs(a.fov - b.fov).toFixed(2)
  });
}
console.log('Port Azur Trackside | 300 km/h | 60 fps | ideal centre line');
console.log(cuts.length, 'post boundaries on lap 1 |', (54 / speed).toFixed(3), 'seconds apart');
console.table(cuts.slice(0, 3));
