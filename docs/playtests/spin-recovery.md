# Braking after a spin

**4.11.0 → 4.11.1** · Compared [43b0988](https://github.com/Joshbomb75/apex-riviera/commit/43b098886edab415ab1515094a5f058855ca5e41) with the candidate using the same 120 Hz inputs. We reproduced the reported drift without a wall, another car or a camera. In a tail-first stop the car travelled back 2.479 m under braking, in first gear. The candidate kept moving in the incoming direction until it stopped.

## What moved

At 11 m/s the old steering model began aligning travel with the wheels. By 5 m/s it assumed the tyres were rolling straight, even during a spin. The chassis barely turned as the velocity swung around. In the dry 180° case, the first sample below 5 m/s showed −4.94 m/s along the straight. The candidate showed +4.88 m/s. Peak rear slip angle dropped from 0.900 rad to under 0.001 rad.

The fix keeps the existing yaw damping. Tyres now redirect a slide through grip, with a limit on how quickly the rolling model can take over. Braking tapers as each wheel's rolling speed crosses zero in a broadside slide. At rest the car can accelerate in the direction selected by the driver.

| Initial angle | Retreat in 4.11.0 | Retreat in 4.11.1 | Peak lateral movement, before → after | Body rotation, before → after |
| --- | ---: | ---: | ---: | ---: |
| 0° | 0 m | 0 m | <0.001 → <0.001 m | −0.006° → −0.006° |
| 90° | 0.040 m | 0 m | 2.794 → 0.022 m | +1.309° → +0.818° |
| 150° | 2.062 m | 0 m | 1.847 → 0.321 m | +0.569° → +0.693° |
| 180° | 2.479 m | 0 m | 0.660 → <0.001 m | −0.365° → −0.004° |

These are dry, flat, unaided stops with fresh tyre state, 12 m/s initial speed, full brake and no throttle or steering. The initial angle is the difference between body yaw and travel. Retreat measures distance back from the furthest point along the incoming direction. Heading at zero speed is excluded from turn measurements.

## Separate checks

- **Surface and aids.** We repeated all four angles wet and dry, with steering assistance, ABS and traction control together on or off. We used flat ground, uphill and downhill (vertical tangent ±0.10) and both cross slopes (vertical component of track right ±0.05). Of 80 runs, 50 previously retreated by over 1 mm. All 80 now stop without retreat. The largest change in velocity per tick fell from 3.244 to 0.176 m/s. All 20 straight stops retained their distance and time. Holding the brake for another second left the position unchanged.
- **Powered spin.** We induced a wet spin with steering and throttle from 33 m/s, then braked. Both runs entered the low-speed range with 473° of body rotation and 88° of sideslip. Below 11 m/s the maximum deviation from the incoming line fell from 5.637 m to 0.020 m. The velocity turned 6.03° instead of 96.88°.
- **Barrier and recovery.** A tail-first car angled into a wall had the same first impact in each version. Its lateral speed changed from +6.00 to −2.03 m/s. It now settles clear of the wall. The tests also cover a steered restart, manual reverse and the automatic brake-release gesture.

## Camera at rest

On the Port Azur straight, the 4.11.0 Chase camera moved back 2.505 m with the car in the unaided 180° stop. The physics fix alone removed the retreat but left the cockpit looking 5.55° aside at rest. Fading the lateral slip contribution between 11 and 5 m/s reduced that offset to under 0.001°.

Holding the brake after an **assisted** 150° stop exposed a second cause. In the dry, with neutral analogue steering, the steering aid turned the wheels from +0.158 to −0.213 rad over half a second. The car stayed still. In the previous candidate the cockpit followed the wheels from +4.853° to −5.195°. Automatic apex look now eases to zero between 5 m/s and rest, after camera damping. The same two samples measured +0.0034° and less than 0.00001°. The steering model, aim at 5 m/s and above, rear view and right-stick look are unchanged.

We sampled Cockpit and Chase at 30 and 120 Hz with 120 Hz physics. We repeated all four angles wet and dry with assistance on and off. Each stop had a matching run with a simulated right-stick glance while braking and another while parked. Without a glance the largest offset over one second at rest was under 0.007° in Cockpit and 0.014° in Chase. All 64 pairs returned to the same view after release. Position, speed, yaw, heading and steering matched across 8,888 paired samples.

**Limits.** An oblique slide still changes direction under tyre forces. The largest lateral movement was 2.432 m downhill at 150° with aids on in the wet. These are scripted reproductions. The Chromium check measured camera transforms with motion effects off, apex look on and painting skipped. Driver comfort and the exact original incident remain unverified.

## Repeat

Run from the repository root with dependencies installed. Set `CHROME` if Chromium is elsewhere. The optional source directory selects the comparison revision. Set `TRACE=1` to retain each physics tick in the stop probe or each camera sample in the view probe. The current camera probe also runs under `npm run test:look`.

```sh
baseline=$(mktemp -d)
git archive 43b0988 src package.json | tar -xf - -C "$baseline"
node scripts/playtest/4.11.1/spin-stops.mjs "$baseline" > "$baseline/before.json"
node scripts/playtest/4.11.1/spin-stops.mjs > "$baseline/after.json"
node scripts/playtest/4.11.1/spin-camera.mjs "$baseline"
node scripts/playtest/4.11.1/spin-camera.mjs
node --test tests/spin-recovery.mjs tests/free-look.mjs tests/event-camera.mjs
```
