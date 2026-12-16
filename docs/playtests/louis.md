# Louis playtest · What to change after 4.11

The [release plan](../../ROADMAP.md#release-plan) covers all 20 observations. Start with the points where the game appears to ignore an input, hide information or invalidate a result. Check those again on the last 4.11.x build before changing the handling or the courses.

These checks used [4.11.1 at cbe1c41](https://github.com/Joshbomb75/apex-riviera/tree/cbe1c41b18d22c60b55906119358725578dc1288). Louis's exact build, settings and device are unknown. The browser checks used Linux Chromium, and the driving checks used simulated inputs. Keep Windows performance, physical controls, legibility at speed and listening tests open.

## Starts, menus and instruments

**Countdown and five lights · 4.12.** The [road clock](../../src/session.js) starts at 3.95 seconds and drives five red lights. [Flight](../../src/flight/race.js), [orbit](../../src/orbit/race.js) and [dive](../../src/dive/race.js) start at three seconds with numerical cues. Use the opening film handoff to introduce one red → yellow → green sequence with numbers on every circuit. A skipped film should reach the same first countdown frame.

**Preset arrows · 4.12.1.** In the built offline game at 1280 × 720, choose Low. Click the centre of the left arrow twice without moving the pointer. The result was **Low → Ultra+ → Low**. The expected third value is Ultra. The label grew and moved the arrow 20.4 pixels left, beyond its 12.4 pixel width. The [click handler](../../src/main.js) decrements only inside the first arrow graphic. A click on the label increments. The [preset order](../../src/profile.js) worked in both directions with keyboard taps.

With the [simulated controller fixture](../../tests/gamepad-menu.mjs), the same stationary clicks gave High → Medium → High at 800 × 540, 1280 × 720, 1680 × 720 and 2560 × 1440. Separate D-pad and left-stick taps traversed all five settings correctly at 1280 × 720. Retest holds and quick reversals on a real controller. Check other variable-width options using the same button.

**Navigation and exit · 4.12.1.** The [existing pointer sweeps](4.11.0.md#evidence-from-this-candidate) check stability. They cannot tell us whether someone can find Race setup or predict where Right goes. Test those tasks without coaching after 4.11.4 moves weekends. The [road pause menu](../../src/main.js) and [other four pause menus](../../src/flight/event.js) have separate ways to leave. Exercise both, including exits to a series.

**Manual gear · 4.12.2.** With Manual, telemetry and the HUD on, the [instrument check](../../tests/hud-integration.mjs) was extended locally to inspect first and second gear in both chase cameras, T-cam and rear view. The correct text was in bounds on all seven grids at 800 × 450, 1280 × 720 and 2560 × 1440. At 720p the [road numeral](../../src/style.css) was **52.2 px**. The [other four](../../src/raceHud.css) put the gear in a **12.4 px** caption on pavement. Rendering was simulated. Compare a shared large numeral at normal viewing distance and check again after touchdown.

**Speed and keyboard · 4.12.2.** Several [dashboard](../../src/hud.js) and [approach](../../src/orbit/hud.js) messages include km/h directly. Use one display conversion. The arrows currently duplicate WASD, while [Q/E change roles](../../src/flight/pilotInput.js) after launch. Offer arrow piloting as a choice so an existing throttle binding never silently becomes pitch.

## Steering and braking

**Driver control · 4.12.3.** Deliberately steering into a barrier reproduced the reported loss of control most often with digital input. Each cell counts starts with wall contact out of seven.

| Braking & steering assist | Digital input | Analogue input |
| --- | ---: | ---: |
| On | 0/7 | 3/7, all on the three road circuits |
| Off | 7/7 | 7/7 |

Use a dry solo grid, Automatic, ABS and traction control on. Keep pilot guidance Assisted. Skip the countdown. At 120 Hz hold full throttle for six seconds and add full right lock after two seconds. Stop at the first positive `wallTimer` on the ground car or at launch. Repeat with `digital` true and false, changing only the road assist switch within each pair. Compare the [road correction](../../src/physics.js) with the [launch lane controller](../../src/flight/race.js). The test measures the ability to override the aid on a straight. Test automatic braking into a corner separately.

## Warnings and records

**Wall contact · 4.12.4.** A dry solo Port Azur run produced **one warning and an invalid lap** while at least one wheel centre remained inside the paint. Start a timed run at 130 m, 5 m right of centre, 45 m/s in fourth, with yaw and heading both 0.10 radians. Reset the tyre state, disable aids and coast straight for 1.5 seconds. At the widest point the car centre was 0.735 m beyond the edge.

The [stewards](../../src/stewards.js) can count 0.08 seconds outside the four-wheel limit **or** a recent wall hit with the car centre over 0.15 m beyond the edge. Remove the second trigger. Test a genuine cut that also touches the wall to rule out an accidental exemption. Preserve the physical cost of riding the wall.

**Third warning · 4.12.4.** The road race counter is for track limits. In a controlled sequence of three separate excursions the first two produced warnings and the third added three seconds. The [race result](../../src/session.js) includes that time. The [steward tests](../../tests/stewards.mjs) cover repeated excursions and finishing order. Make the ruling and adjusted time visible even if a lap message arrives on the same frame. Keep proximity arrows, contact and track penalties distinct. Adding another collision penalty could charge the same incident twice.

**Pit stops · 4.12.4 trial, overhaul deferred.** [Rival strategy](../../src/stewards.js), [weather](../../src/weather.js) and [wing repairs](../../src/damage.js) all use service. A short fixed-weather comparison can test whether removing pit decisions makes the race easier to follow. Retain the existing option if the field cannot finish fairly on its starting tyres.

## Cars and circuits

| Playtest | What the source suggests |
| --- | --- |
| 4.13.1 · Brake lights and backfires | The [rear lamps](../../src/car.js) respond to rain. Check actual brake pressure separately. Use the [shift sound](../../src/audio.js) to time a short exhaust flash and verify both effects in replay. |
| 4.13.1 · Front wheels and CPU drivers | The [car](../../src/car.js) already has independent front uprights and wishbones. Find gaps or missing contrast before adding geometry. Compare the simpler rival helmets with the player's visor, seat and canopy at the same distance. |
| 4.13.2 · Streetlights | [Port Azur](../../src/track.js) places 153 pairs. Try about 77, preserving critical corners. Check the [wet reflections](../../src/wetroad.js) and visibility from the driver's seat. |
| 4.13.2 · Bubble sound | The [continuous loop and transition sounds](../../src/dive/audio.js) can be auditioned separately. Compare the mixes on the old route so the course change cannot influence the choice. |
| 4.16 · Borealis Sound | The [course](../../src/dive/course.js) changes depth but has no horizontal bends between 430 and 1,510 m. All three gates are centred. Try the bends first. [Cod, humpbacks](../../src/dive/current.js) and [seals](../../src/dive/seals.js) already move through the scene. Check what drivers actually notice from each channel before adding more animals. |

## Code and test cleanup

**Keep the coverage.** On Node 24.22.3, one Linux run of `npm test` passed 619 tests with no skips in 71.47 seconds. The ten slowest tests took 39.64 seconds in total, including 11.44 seconds for a World Tour standings comparison. One run cannot establish flakiness. The [default command](../../package.json) names 85 of 143 files in `tests/`. The other 58 include browser checks, captures, packaging checks and helpers. A file count alone gives little reason to cut tests.

1. **4.12.** Map each regression risk to its command and where it runs. Include the [Windows](../../.github/workflows/windows.yml) and [security](../../.github/workflows/security.yml) jobs, optional weather and layout checks, the network prototype and the outstanding physical tests. Repeat timings and log intermittent failures. Offer a quick local selection for menu or handling changes while keeping the full suite.
2. **4.12.1–4.12.4.** Thirteen browser fixtures replace the same literal graphics import in the 1,710-line [main module](../../src/main.js). Share renderer setup using the approach in [HUD integration](../../tests/hud-integration.mjs). Keep [real WebGL coverage](../../tests/menu-live.mjs) separate. Capture the failing preset and wall cases in existing suites. Extract menu focus and option handling in small changes, comparing behaviour before each fix.
3. **4.13 review.** Compare run times, failures and covered scenarios with the inventory. Consolidate only cases that exercise the same behaviour and assertions. Link every retired check to its replacement and demonstrate that the original failure is still caught. Keep save migration, timing, recovery, replay, wheel safety, release checks and outstanding hardware trials visible.
