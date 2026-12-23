# APEX Riviera test inventory

[Build and test guide](development.md) · [Windows CI](../.github/workflows/windows.yml) · [Security CI](../.github/workflows/security.yml) · [Playtest commitments](playtests/louis.md#code-and-test-cleanup)

## Choose a local check

Use Node.js 24 and run `npm ci` from the project root. These two shortcuts run complete files from the [default suite](#default-node-suite) without a build or browser. They are for local feedback only. Run `npm test` before review and keep the separate checks below for the areas you changed.

| Change | First pass | Follow up |
| --- | --- | --- |
| Menu | `npm run quick:menu` covers remapping, arrow roles, speed units, pads, event selection, preset cycles, saved preferences, music, menu camera and preview loading | Check Garage models and poses with `node --test tests/garage.mjs tests/preview-poses.mjs`. After building, use `node tests/gamepad-menu.mjs` for buttons, focus and graphics presets and `node tests/leave-race.mjs` for paused exits. For layout, actual pointer moves, menu motion and WebGL, use `npm run test:menu` and `npm run test:preview`. |
| Handling | `npm run quick:handling` covers tyres, seven assisted starts, brake markers, impact and recovery, 24 clean versus wall-riding pairs, spins and reverse | Run `node --test tests/physics.mjs tests/pavement.mjs` for full road races and contact across transformations, `npm run test:handling` for long throttle-only runs and `npm run test:look` for controller input isolation. |

For browser work, run `npm run build` after source changes and set `CHROME` to a Chromium executable with WebGL 2. Commands use Bash syntax. See the [cloud setup](../CLOUD.md) for Linux prerequisites. Use an ordinary display and real devices for the [physical checks](#still-open-on-hardware).

## Default Node suite

Every row runs in `npm test` locally and in the **regression** job of Security CI. Run a single file with `node --test tests/handling.mjs`, substituting the linked file. The full command in [package.json](../package.json) uses one shared process. The [optional runs](#optional-runs) add cases to some of the same files.

| Regression risk | Test modules |
| --- | --- |
| Road landmarks hide the next turn, move during replay or disrupt the original scenery | [promenade](../tests/promenade.mjs), [village](../tests/village.mjs), [sail](../tests/sail.mjs) |
| Legacy or corrupt saves overwrite progress, settings or backups | [saves](../tests/saves.mjs), [driver-profile](../tests/driver-profile.mjs), [guidance](../tests/guidance.mjs) |
| A changed field or assistance setting admits the wrong ghost, record or Tour result | [field-records](../tests/field-records.mjs), [assist-history](../tests/assist-history.mjs), [approach](../tests/approach.mjs) |
| Conflicting bindings, diagonal jitter, repeated Select after reconnect or regaining focus or a menu showing the wrong event, field or weather | [controls](../tests/controls.mjs), [gamepads](../tests/gamepads.mjs), [paddock-unit](../tests/paddock-unit.mjs) |
| A stale image, camera jump, second car or leaked Garage model during rapid changes | [menu-continuity](../tests/menu-continuity.mjs), [preview-images](../tests/preview-images.mjs), [preview-poses](../tests/preview-poses.mjs), [garage](../tests/garage.mjs) |
| Late crossings change penalties, final order or the frozen race | [late-results](../tests/late-results.mjs) |
| Banked pitch or yaw, Canyon line sensitivity, gate recovery heading, pilot trim or approach override regresses | [banked-flight](../tests/banked-flight.mjs) |
| Returning to circuit selection shows the wrong vehicle or folded wings | [preview-return](../tests/preview-return.mjs) |
| Held arrows, remapped controls or shifts cross into a new role | [pilot-arrows](../tests/pilot-arrows.mjs) |
| Display conversion changes a limit or alters speed and record data | [speed-units](../tests/speed-units.mjs) |
| Wrong landmark, opening fanfare length or camera jump at handoff | [opening](../tests/opening.mjs) |
| Incorrect signal, tone, gantry or release tick for any car | [countdown](../tests/countdown.mjs) |
| Lost sightlines, wrong fallback or altered race and replay state at the flag | [finish412](../tests/finish412.mjs) |
| Incorrect lap, classification or benchmark timing, forward and reverse crossings | [session](../tests/session.mjs), [reverse](../tests/reverse.mjs) |
| Road joins, visible pit boundaries and safe merges, opponent races, launch, assist authority and wet handling | [circuits](../tests/circuits.mjs), [physics](../tests/physics.mjs) |
| Transmission, brake heat, grip, tyre contact, suspension, feedback and instrument readings | [dynamics](../tests/dynamics.mjs), [ride](../tests/ride.mjs) |
| A wet or rubbered line resets, a forecast diverges or sunset aliases a timed record | [surface](../tests/surface.mjs), [weather](../tests/weather.mjs), [golden](../tests/golden.mjs) |
| A held turn blocked by lane guidance, overbraking, barrier gains, bad glances, pair impulses, squeezes, pileups or unsafe recoveries | [handling](../tests/handling.mjs), [contact](../tests/contact.mjs), [sport10](../tests/sport10.mjs), [spin-recovery](../tests/spin-recovery.mjs) |
| Draft, overtakes, DRS, hybrid energy, wing damage, traffic at pit entry, service, warnings and time penalties | [racecraft](../tests/racecraft.mjs), [damage](../tests/damage.mjs), [stewards](../tests/stewards.mjs) |
| Practice and qualifying eligibility, wrong grid or season, interrupted Tour scoring and standings | [weekend](../tests/weekend.mjs), [championship](../tests/championship.mjs), [world-tour](../tests/world-tour.mjs) |
| First Drive, mountain duel, close losses, ties, pending results, rematches, free driving and independent campaign saves | [campaign](../tests/campaign.mjs) |
| Cockpit controls lose a glove, obscure the dial or move at the wrong time during launch, recovery, reverse, replay or reduced motion | [cockpit-transform](../tests/cockpit-transform.mjs) |
| Side warning drops beside a rival, follows the wrong car or persists across a change of view, reversal or pit stop | [road proximity](../tests/road-proximity.mjs) |
| Recovering rivals and control of the pit exit during service | [rival recovery](../tests/rival-recovery.mjs), [service bay](../tests/service-bay.mjs) |
| Rear brake and rain lamps, loaded shifts and recorded exhaust timing on pavement and through transformations | [rear-signals](../tests/rear-signals.mjs) |
| Racing line scope, tyre grip, legal entry and exit, braking cues, lap seam and record integrity | [practice-line](../tests/practice-line.mjs) |
| Time trial sector totals, sampled losses through the last 120 m, stale ghosts, setup changes on the crossing step, weather comparisons or unbounded history | [lab](../tests/lab.mjs) |
| Venue timing, route eligibility and record separation | [trial-circuits](../tests/trial-circuits.mjs) |
| Canyon flying laps, recovery, split rounding and assistance or storage isolation | [trial-pilot](../tests/trial-pilot.mjs) |
| A safe manual gear is lost or an unsafe ratio retained at contact speed after a clean flight or retry, braking, tyre or steering choices change at launch or touchdown, a rejected shift disappears on replay, or pavement contact breaks on a special course | [transform-driving](../tests/transform-driving.mjs), [special-reverse](../tests/special-reverse.mjs), [pavement](../tests/pavement.mjs) |
| Ridge grades, field lines and two-wide passes, or a new Canyon time replaces an original result | [canyon-driving](../tests/canyon-driving.mjs), [canyon-records](../tests/canyon-records.mjs) |
| A gate, landing mark, approach cue or retry on Canyon or Frostfjord is wrong, or a rival blocks recovery or Resume changes the selected gear after a saved gate | [canyon](../tests/canyon.mjs), [aero15](../tests/aero15.mjs), [landing-guidance](../tests/landing-guidance.mjs), [flight-retry](../tests/flight-retry.mjs) |
| A ring or bank is out of place, a sign is hidden, or a new Earthrise finish overwrites an earlier time or Tour result | [orbit-geometry](../tests/orbit-geometry.mjs), [orbit-art](../tests/orbit-art.mjs), [orbit-records](../tests/orbit-records.mjs) |
| Hidden cockpit mirrors, Earthrise grid tilt, finish seam, coasting, drifting or unreachable rival pace | [grid-orbit](../tests/grid-orbit.mjs), [orbit-finish](../tests/orbit-finish.mjs), [orbit](../tests/orbit.mjs), [orbit-steering](../tests/orbit-steering.mjs), [orbit-pace](../tests/orbit-pace.mjs) |
| Wrong docking speed, retry, guidance or recovery in traffic | [orbit-guidance](../tests/orbit-guidance.mjs), [orbit-retry](../tests/orbit-retry.mjs) |
| Narrows bends, channel gates, course maps, wheel cues, records and ghost timing | [dive-geometry](../tests/dive-geometry.mjs), [narrows-map](../tests/narrows-map.mjs), [sound](../tests/sound.mjs), [dive-records](../tests/dive-records.mjs) |
| Borealis slipways, fork choice, jet thrust, hydrodynamics, recovery or reverse | [dive](../tests/dive.mjs), [dive-race](../tests/dive-race.mjs), [abyss](../tests/abyss.mjs), [dive-reverse](../tests/dive-reverse.mjs) |
| Last airborne pose, landing, replay wrap, seek, teleport, gear, jet timing, moving parts or recorded result changes | [film](../tests/film.mjs), [flight-replay](../tests/flight-replay.mjs), [orbit-replay](../tests/orbit-replay.mjs), [dive-replay](../tests/dive-replay.mjs) |
| Driving and replay cameras confused, look changes control, a cut obscures the car or photo focus drifts | [event-camera](../tests/event-camera.mjs), [free-look](../tests/free-look.mjs), [replay-camera](../tests/replay-camera.mjs), [photo](../tests/photo.mjs) |
| Effects, radio, replay music, muted scenes or rumble behave at the wrong time | [audio](../tests/audio.mjs), [music](../tests/music.mjs), [tactile](../tests/tactile.mjs), [deployment](../tests/deployment.mjs) |
| Wrong wheel units, car, service pose, linkage, glove or canopy position, overlapping cockpit rail surfaces | [chassis](../tests/chassis.mjs), [mechanisms39](../tests/mechanisms39.mjs), [gloves](../tests/gloves.mjs), [canopy](../tests/canopy.mjs), [cabin](../tests/cabin.mjs), [pressure-shell](../tests/pressure-shell.mjs) |
| Folding, sealing, motion vectors or control surfaces fail under load | [wings](../tests/wings.mjs), [wing-motion](../tests/wing-motion.mjs), [clouds24](../tests/clouds24.mjs), [dive-kit](../tests/dive-kit.mjs) |
| Terrain interferes with a route, sky or foliage flickers, lighting or traffic fails to rewind | [terrain29](../tests/terrain29.mjs), [roadside](../tests/roadside.mjs), [coverage](../tests/coverage.mjs), [living](../tests/living.mjs), [materials22](../tests/materials22.mjs) |
| Missing atlas, discontinuous eclipse, starfield, jets or orbital hardware | [orbit25](../tests/orbit25.mjs), [orbit29](../tests/orbit29.mjs) |
| Shadow or optical resources grow across preset changes, reproject incorrectly or leak on exit | [cascades](../tests/cascades.mjs), [optics](../tests/optics.mjs) |
| Benchmark voice retirement and public graphics tiers | [benchmark-audio](../tests/benchmark-audio.mjs), [neutral-presets](../tests/neutral-presets.mjs) |
| A stalled performance test, timer leak, poor preset advice, incorrect CSV or lost race state | [lap-test](../tests/lap-test.mjs), [telemetry](../tests/telemetry.mjs), [alpha](../tests/alpha.mjs), [refinement](../tests/refinement.mjs) |
| Wheel calibration, consent, focus, disconnect, helper identity and desktop navigation restrictions | [wheelInput](../tests/wheelInput.mjs), [driving-wheel](../tests/driving-wheel.mjs), [wheel-bridge](../tests/wheel-bridge.mjs), [desktop-policy](../tests/desktop-policy.mjs) |
| Audit, CodeQL, release evidence or download verification accepts an incomplete or mismatched result | [security-automation](../tests/security-automation.mjs) |

Run `node --test tests/stewards.mjs` to reproduce the [130 m Port Azur wall brush](playtests/louis.md#warnings-and-records) on either side, then check the [4.12.4 comparisons](playtests/4.12.4.md).

## Optional runs

These switches add cases that do **not** run in plain `npm test`. Set them only for the command shown. An omitted conditional test does not appear in Node’s skipped count.

| Risk | Command | Where |
| --- | --- | --- |
| Losing the nine-lap storm strategy comparison, radio, tyre sequence or rival stops | `WEATHER_FULL=1 node --test tests/weather.mjs` | Local |
| Early versus late wing damage, skipping service, stopping now or waiting in a nine-lap storm | `DAMAGE_FULL=1 node --test tests/damage.mjs` | Local |
| Qualifying references diverge or a rival strikes a wall in clear air | `RETIME=1 node --test tests/weekend.mjs` | Local |
| Docking, retries or turn speed advice overlaps in cockpit, Chase or T-cam | `ORBIT_LAYOUT=1 node --test tests/orbit-guidance.mjs` with Chromium | Local and package CI |

## Other test commands

**Package** means the Linux `package` job in Windows CI. **Regression** means the Linux `regression` job in Security CI. Both are reproducible locally with the same dependencies. **Windows** means the extracted game on the Windows runner. **Local** means outside those jobs. A successful run of a capture script still requires inspection of the images, film or sound.

### Starts, sessions and controls

| Risk | Local command | Where | Modules |
| --- | --- | --- | --- |
| Opening playback, skip, first frame, held input, series, offset grid, resize or context loss | `node tests/opening-browser.mjs` | Package | [opening-browser](../tests/opening-browser.mjs) |
| Two official results, finish films, mirrored Skip and Back, replay and Photo return, standing and rolling practice, reconnect without a launch, session-only saves and returning drivers | `node tests/campaign-play.mjs` | Local sandboxed browser after `node build.mjs --first-five`. Private comparison with simulated inputs and road renderer fixture. | [campaign-play](../tests/campaign-play.mjs) |
| Grid prompt, lights, tones, sealed cabin levels, pause or restart diverge from the countdown clock | `node tests/countdown-play.mjs` | Package | [countdown-play](../tests/countdown-play.mjs) |
| A held input abandons an unfinished race, Stay loses the paused selection, or cancelling changes time, wheel force, grid or points | `npm run test:menu` | Package runs `node tests/leave-race.mjs` | [leave-race](../tests/leave-race.mjs) |
| Circuit labels, controls or hints clip or overlap when browsing and confirming at narrow sizes | `node tests/picker-trial-play.mjs` | Offline Chromium after build | [picker-trial-play](../tests/picker-trial-play.mjs) |
| Clipped controls, moving arrow targets, preset cycles, applied and saved graphics, focus, held inputs, menu sound or unwanted motion | `npm run test:menu` | Package runs individual files. Gamepad runs through `bash scripts/cloud-setup.sh --check` | [menu-layout](../tests/menu-layout.mjs), [menu-pointer](../tests/menu-pointer.mjs), [gamepad-menu](../tests/gamepad-menu.mjs), [motion-preference](../tests/motion-preference.mjs) |
| Shipped HTML fails to load, live grid stalls or weather and Garage changes never draw | `npm run test:menu` | Package runs `WIDTH=960 SCALE=.7 node tests/menu-live.mjs` | [menu-live](../tests/menu-live.mjs) |
| Preview and grid differ, unused preview programs are freed too soon, stale scene retained or failed image displaces current selection | `npm run test:preview` | Package. Controlled grid starts plus real WebGL selector on Low and Ultra+ | [preview-grid](../tests/preview-grid.mjs), [preview-play](../tests/preview-play.mjs) |
| HUD, maps, gear, telemetry or replay information missing on real DOM, including controlled draws, right-stick look at the flag, racing line selection, mounted tyre, restart, replay and session scope | `npm run test:hud` | Package | [race-hud](../tests/race-hud.mjs), [hud-integration](../tests/hud-integration.mjs), [telemetry-play](../tests/telemetry-play.mjs) |
| Gear obscured, wrong after a rejected shift or stale on touchdown, pilot controls missing | `npm run test:hud` | Package | [hud-gears](../tests/hud-gears.mjs) |
| Arrows change an upgraded layout, operate the wrong control or leak across a transition | `npm run test:hud` | Package | [pilot-layout](../tests/pilot-layout.mjs) |
| Changed units missing on the HUD, in advice, replay or lap analysis | `npm run test:hud` | Package | [speed-play](../tests/speed-play.mjs) |
| Free look changes physics or spin camera becomes unstable | `npm run test:look` | Package. Includes [spin-camera](../scripts/playtest/4.11.1/spin-camera.mjs) | [look-play](../tests/look-play.mjs) |
| Reverse bypasses shift, pause or timing protections with keyboard, pad or wheel | `npm run test:reverse` | Package | [reverse-play](../tests/reverse-play.mjs) |
| Simulated wheel setup, menus or disconnection leave force armed | `npm run test:wheel` | Regression | [wheel-menu](../tests/wheel-menu.mjs) |
| Throttle-only wall ride wins, player cannot recover or rivals stall | `npm run test:handling` | Package, Node only | [wall-play](../tests/wall-play.mjs) |
| Source timing, wet pit crossing and synthetic menu input after the Windows archive check | `node tests/late-results-profile.mjs` | Local Node and Windows | [late-results-profile](../tests/late-results-profile.mjs) |
| Missing rival times or stale results after film, replay or rematch | `npm run test:late-results` | Local browser | [late-results-play](../tests/late-results-play.mjs) |
| Broken fields, standings, landings, map or rematches across 38 grids | `npm run test:field` | Package. Node and browser, `FIELD_REPORT=1` adds diagnostics | [field-race](../tests/field-race.mjs), [field-landings](../tests/field-landings.mjs), [field-play](../tests/field-play.mjs) |
| Incorrect guidance, records, transitions, replays or manual gear return on four special courses | `npm run test:flight` | Package | [flight-play](../tests/flight-play.mjs) |
| Seven Solo previews, both setup paths, pause Controls, return focus and held Select, quick launch, focus, last start and cold shared driver decisions via three race paths | `npm run test:trial-menu` | Local browser | [trial-menu-play](../tests/trial-menu-play.mjs) |
| All transforming trials, setup, HUD, laps, replay, retry, Controls and direct results exits | `npm run test:trial-circuits` | Local browser | [trial-circuits-play](../tests/trial-circuits-play.mjs) |
| Ridge trial navigation, records, split comparisons and road Inspect maps | `npm run test:trial-pilot` | Local | [trial-pilot-play](../tests/trial-pilot-play.mjs) |
| Standalone road to Ridge trial, version and setup return | `npm run test:combined` | Local browser | [combined-play](../tests/combined-play.mjs) |
| Calendar, scoring, restore or archive failures | `npm run test:season` | Package | [season-play](../tests/season-play.mjs) |
| Lost Tour progress, wrong record or player settings | `npm run test:world` | Package | [world-tour-play](../tests/world-tour-play.mjs) |
| Weekend weather, pit calls, tyre choice or repairs | `node tests/strategy-play.mjs` | Package | [strategy-play](../tests/strategy-play.mjs) |
| Two timed laps compared against the wrong setup or ghost | `node tests/lab-play.mjs` | Package | [lab-play](../tests/lab-play.mjs) |
| Sound during circuit loads, cancellation and repeat | `npm run test:benchmark-audio` | Local browser | [benchmark-audio-play](../tests/benchmark-audio-play.mjs) |
| Performance test menus, CSV, preset and binding changes corrupt race settings | `node tests/tour.mjs` | Package | [tour](../tests/tour.mjs) |
| Offline race, settings, replay and time trial | `npm run test:play` | Local | [play](../tests/play.mjs) |
| Distribution loses car edits, pit request, weekend, time trial or Cup | `node tests/paddock.mjs` | Local | [paddock](../tests/paddock.mjs) |
| Offline WebGL context swap, dive grid or pause screen fails | `node tests/dive-play.mjs` | Local. Repeat with `NIGHT=1` | [dive-play](../tests/dive-play.mjs) |

### Audio, rendering and resource lifetime

| Risk | Local command | Where | Modules |
| --- | --- | --- | --- |
| Mute, deployment, landing or propulsion mix | `node tests/flight-audio.mjs` | Package | [flight-audio](../tests/flight-audio.mjs) |
| Orbital and deck sound | `node tests/orbit-audio.mjs` | Package | [orbit-audio](../tests/orbit-audio.mjs) |
| Underwater sound and transitions | `node tests/dive-audio.mjs` | Package | [dive-audio](../tests/dive-audio.mjs) |
| Replay playback, speed or levels | `node tests/replay-audio.mjs` | Package | [replay-audio](../tests/replay-audio.mjs) |
| Music playback, arrangement, levels and transitions | `node tests/music-audio.mjs` | Package | [music-audio](../tests/music-audio.mjs) |
| Persistent engine or music after flag, manual replay or muted next start | `node tests/finish-sound.mjs` | Package | [finish-sound](../tests/finish-sound.mjs) |
| Finish fade, transients, replay settings and restart in the real Web Audio graph | `node tests/finish412-sound.mjs`, set `AUDIO_DIR` to keep the stereo PCM | Package | [finish412-sound](../tests/finish412-sound.mjs) |
| Race audio graph at fixed times | `node tests/render-audio.mjs` | Local | [render-audio](../tests/render-audio.mjs) |
| Idle audio stays active | `node tests/audio-idle.mjs` | Regression | [audio-idle](../tests/audio-idle.mjs) |
| Scene or renderer survives disposal | `npm run test:disposal` | Regression | [scene-disposal](../tests/scene-disposal.mjs) |
| Restarts retain races, renderers or long histories | `node tests/race-retention.mjs` | Regression | [race-retention](../tests/race-retention.mjs) |
| Context loss in selector or race leaves an unsafe session | `npm run test:recovery` | Regression. Real loss events with small renderers | [recovery](../tests/recovery.mjs) |
| Photo controls, capture or repeated exports | `node tests/photo-play.mjs` | Package | [photo-play](../tests/photo-play.mjs) |
| Lighting transport or preset changes | `node tests/transport-play.mjs` | Package | [transport-play](../tests/transport-play.mjs) |
| Shadow transition artifacts | `node tests/shadow-fade.mjs` | Package | [shadow-fade](../tests/shadow-fade.mjs) |
| Moving parts intersect under load | `node tests/mechanical-clearance.mjs` | Package runs with `CHASSIS=0`, `1`, `2`. Leave `REPORT` and `MATCH` unset | [mechanical-clearance](../tests/mechanical-clearance.mjs) |
| Cold or missing deployment materials | `node tests/prewarm.mjs` | Local | [prewarm](../tests/prewarm.mjs) |

### Controlled captures and WebGL review

| Risk | Local command | Where | Modules |
| --- | --- | --- | --- |
| Camera jumps between Home, Race, circuits and Garage | `npm run test:menu-motion` with FFmpeg, `PRESET=0` then `PRESET=8` | Local | [menu-motion](../tests/menu-motion.mjs) |
| Wrong viewpoint, pose or sound during a road incident | `npm run test:contact-views` with `REEL=1` for sequences | Local | [contact-views](../tests/contact-views.mjs) |
| Incorrect road views, stripe crossing, post-flag motion or quality settings | `npm run test:render` | Local, also Extras in dry conditions | [render](../tests/render.mjs) |
| Road weather, scenery, motion and presets | `npm run test:landscapes` | Local | [landscapes](../tests/landscapes.mjs) |
| HUD framing and controls in real scenes | `node tests/driver-views.mjs` | Local | [driver-views](../tests/driver-views.mjs) |
| Canyon and Frostfjord cameras, rain and replays | `npm run test:canyon` then repeat with `COURSE=fjord` | Local | [canyon-views](../tests/canyon-views.mjs) |
| Direct approaches, dry and wet captures, all five Earthrise slots | `npm run test:approaches` then repeat with `COURSE=orbit GRID=all` | Local | [approach-views](../tests/approach-views.mjs) |
| Wing appearance and temporal artifacts | `node tests/wing-views.mjs` | Local | [wing-views](../tests/wing-views.mjs) |
| Underside visibility during deployment | `node tests/wing-underside.mjs` | Local | [wing-underside](../tests/wing-underside.mjs) |
| Orbital cameras, approach and burns | `node tests/orbit-views.mjs` | Local, selected shots in Extras | [orbit-views](../tests/orbit-views.mjs) |
| Dive cameras and light, both routes | `node tests/dive-views.mjs` with `NIGHT=1` or `DEEP=1` for alternatives | Local, selected shots in Extras | [dive-views](../tests/dive-views.mjs) |
| Underwater visibility | `node tests/dive-clarity.mjs` | Local | [dive-clarity](../tests/dive-clarity.mjs) |
| Water entry, exit, restart or preset change | `node tests/dive-entry.mjs` then `SWITCH=1` and `SWITCH=wet` | Local | [dive-entry](../tests/dive-entry.mjs) |
| Wrong gate credit, route or ramp cue | `node tests/slipway-view.mjs` then repeat with `DEEP=1` | Local | [slipway-view](../tests/slipway-view.mjs) |

For extended selector stress run `WIDTH=960 STRESS_WIDTH=384 CYCLES=50 node tests/preview-play.mjs`. The ordinary run makes seven visits per preset. This extended command makes 350 visits per preset. Keep both presets and inspect the results beside the actual game in `dist/menu-live/`. The [controlled entry and camera comparisons](playtests/4.11.2.md) include the before/after commands and renderer requirements.

### Packaged applications

| Risk | Local command | Where | Modules |
| --- | --- | --- | --- |
| Stale PLAY.txt edition, unexpected ZIP content, unsafe Electron settings, changed ASAR or wheel helper | `node tests/package.mjs` after `npm run package` | Package, with explicit ZIP path | [package](../tests/package.mjs) |
| Wrong game or exact title version, browser-only features, unreachable Garage, overlapping Enter and Space launching a race, broken Stay or Leave actions or lost settings in the actual Windows build | `node tests/windows.mjs` on Windows after extraction into `windows-check` | Windows | [windows](../tests/windows.mjs) |
| Linux Electron, fullscreen, start, skip or pause fails | `node tests/desktop.mjs` | Local with matching `runtime/linux/electron` and `dist/app.asar` | [desktop](../tests/desktop.mjs) |
| Performance test cannot complete, display results or return Home | `node tests/benchmark.mjs` | Local, same Linux Electron prerequisites | [benchmark](../tests/benchmark.mjs) |

## Fixtures and comparison scripts

These helpers are imported by their callers. Running a helper alone does not exercise the scenario.

| Fixture | Exercise through |
| --- | --- |
| [contact-scenes](../tests/contact-scenes.mjs) | `npm test` for road and transformed contacts, `npm run test:contact-views` for road footage |
| [pavement-scenes](../tests/pavement-scenes.mjs), [dive-incident-scenes](../tests/dive-incident-scenes.mjs) | `npm test` through the pavement tests and the [4.11.3 incident film](playtests/4.11.3-film.md) for the matching visual cases |
| [browser-renderer](../tests/browser-renderer.mjs) | Browser fixtures for menus, presets, wheel, strategy, time trials, season, benchmarks, reverse, preview, camera, audio, HUD, flight, telemetry, Tour and recovery. See the renderer checks below. |
| [pause-exit](../tests/pause-exit.mjs) | Openings, countdown, HUD, telemetry, grid previews, fields, flight, season, Tour, strategy, benchmark follow-up races, offline play, paddock and Windows. Each paused exit checks Stay, restored focus, destination and fresh confirmation. |
| [hud-browser](../tests/hud-browser.mjs) | `npm run test:hud`, `npm run test:field`, `node tests/opening-browser.mjs`, `node tests/countdown-play.mjs`, `node tests/leave-race.mjs` and `node tests/finish412-sound.mjs` for DOM, maps, simulated drawing and clock |
| [launch-archive](../tests/launch-archive.mjs) | `node tests/windows.mjs` for the extracted launcher, temporary profile and loopback connection |

### Menu regression checks

- The leave-race journey imports the [Garage records fixture](../tests/garage-records.mjs) and [qualifying fixture](../tests/qualifying-journey.mjs) to exercise real timing beams, ghosts and saved grids.

- Run `node tests/menu-pointer.mjs` for stationary clicks on both preset arrows at 800 × 540, 1280 × 720, 1680 × 720 and 2560 × 1440. It also holds a press across a one-pixel resize, checks other changing labels and sweeps through the new Stay and Leave actions.
- In the same pointer test, sweep each way 20 times. Direct movement between circuits must update every preview, even with one pixel of jitter. Diagonal moves from Col du Vent to Garage must preserve that circuit over 3, 4, 6, 8, 12 or 36 pointer steps. Ten presses held across Browse and Ready at each size must leave the new screen unchanged. Scroll past the last circuit with the mouse button held, release on that row and check that Garage still has focus. Scroll again in Ready and check that Start stays focused. Check Race again from results.
- Run `node tests/menu-layout.mjs` and inspect Garage below Borealis Sound. The preview should keep the circuit name and conditions with no check mark. Press Up to return to that preview or Down again to wrap. The picker case in `npm run quick:menu` checks both arrow keys and W/S. In `npm run test:preview`, the grid test checks Garage changes in both phases, the next race and the shortcut on relaunch. The live selector includes the Garage stop and all seven circuit changes per cycle.
- Hold Down past Borealis Sound. Focus should stop at Garage until a new press, even on the diagonal. Reconnect with A held, then release it. Check that it takes a new press to enter Garage. Hold A while confirming with Enter and reverse the order. Releasing only one control and clicking Start must leave you in Ready. Repeat once with Enter and Space. Try both controller layouts, two pads together, a disconnect, and focus loss with Select held. Test a click and a complete Enter tap between polls. Each must leave Start waiting for a fresh press. On both layouts in Manual, repeat the overlaps at Start and Resume. Check that the opening plays and first gear holds. Fresh A and B presses must still change gear. Release B and press Start between polls, then reverse the order. Leave replay with B held, open Camera & seat and press Escape twice to return to Pause.
- Run `node tests/gamepad-menu.mjs` for held input on connection, release and a fresh one-frame step, simulated D-pad and stick input, keys, holds, reversal, diagonal motion, switching away and back with buttons held, restored focus and silent navigation. Compare the applied graphics budget and save during pause and after reloading, including an upgraded profile.
- The same gamepad journey checks the direct Race screen with the stick and D-pad. Down from Borealis Sound visits Format, Garage and Start in order. Up from Start returns to Format. It also enables the private studio opening in a fresh profile and checks both orders of a mirrored controller and key press, a held key through the natural ending and the next fresh Campaign launch.
- Run `node tests/leave-race.mjs` for the two pause menus. Use `npm run test:season` and `npm run test:world` to check saved results and nested navigation between standings and individual rounds. Check completed results and benchmark cancellation return directly.

### Renderer checks

The shared esbuild fixture selects the road renderer by module and importer. It replaces the three event renderers only when a test supplies an event probe. A missing replacement fails the build. The ordinary stand-in uses the real circuit without a WebGL scene. The HUD fixture adds its controlled clock, map and frame observations. These checks can expose a changed setting or a wrong car count even when no 3D frame is drawn.

Run `npm run test:preview` for both grid probes and the live WebGL selector. The selector reads GPU textures and errors. The look check keeps the game cameras and uses the real renderer for requested shots. Recovery triggers actual WebGL context loss on lightweight scenes. Separately run `node tests/menu-live.mjs` for the shipped HTML, shaders, lighting, Garage and saved settings. That check uses no replacement renderer. Software WebGL leaves [gaming GPU performance](#still-open-on-hardware) open.

### Comparison scripts

The following command paths are relative to [scripts/playtest/](../scripts/playtest/). Keep reference and candidate output separate, with the same inputs, hardware, renderer and settings. These historical probes run locally unless specified above.

- For the [4.10.2 baseline](../scripts/playtest/4.10.2/README.md), use the documented `launch`, `post-spin`, `contact`, `earthrise` and `trackside` probes against that source.
- Run `node scripts/playtest/4.11.1/spin-stops.mjs` for stopping distance through a spin. `spin-camera.mjs` runs in `test:look`.
- For [4.11.2](playtests/4.11.2.md), use `garage-mesh.mjs`, `garage-wings.mjs`, `garage.mjs` and `garage-report.mjs` for meshes, paint and switching, `replay-camera.mjs` for matched shots and `orbit-finish.mjs` followed by `orbit-finish-motion.mjs` for line flicker.
- For [4.11.3](playtests/4.11.3.md), use `pavement.mjs`, `wall-sweep.mjs` and `impact.mjs` for contacts, steering, effects and sound. `incident-film.mjs` uses `incident-render.js`. Use `landing-views.mjs` to inspect traffic at touchdown and `orbit-trials.mjs` followed by `orbit-views.mjs` for rivals from launch through capture.

Other local comparison tools generate assets for inspection. `bash scripts/refinement-views.sh <directory>` on each checkout supplies the views for `node scripts/gallery31.mjs <before> <after>`. The older [daylight](../scripts/daylight.mjs) and [gallery](../scripts/gallery22.mjs) tools use their own inputs. See the [studio and music exports](development.md#reproduce-the-checks-and-previews), [preview scenery](development.md#410-live-circuit-selection) and [Canyon preview](../scripts/canyon-preview.mjs) with its [own score](../scripts/canyon-audio.mjs). Changes to these exports need visual or listening review.

## Separate network prototype

Use [the private LAN instructions](../prototype/lan/README.md) on trusted endpoints only. These checks are separate from the offline game.

| Risk | Command | Where |
| --- | --- | --- |
| Seat mix-up, lost heartbeat, stale inputs, reconciliation or disagreement about results | `npm run test:lan` runs [loopback tests](../prototype/lan/test.mjs) with both finishing orders, direct and forced relay | Local and Package |
| Cameras, HUD, input or connection route belong to the wrong seat | `node prototype/lan/browser.mjs` then repeat with `--relay` | Local, two browser contexts on one machine |
| Live control, latency, rejoin or reachability fails on distinct machines | `node prototype/lan/host.mjs` and optional `node prototype/lan/relay.mjs` per the private instructions | Physical trials pending |

## CI and delivery checks

[Windows CI](../.github/workflows/windows.yml) runs on listed development branches and listed release tags. It calls [Security CI](../.github/workflows/security.yml) alongside packaging. Security also runs on pull requests, main pushes, Tuesdays and manual dispatch. [Dependabot](../.github/dependabot.yml) checks npm and Actions updates weekly. Check job results against the same commit and ZIP digest. A map of the checks cannot certify that they passed.

| Job | Risk and required evidence |
| --- | --- |
| Security · dependencies | `node scripts/security-check.mjs audit` checks the lockfile and separate Electron version against registry advisories. On schedules and dispatch it checks the current public release manifests again with `audit stable`. Network access required. |
| Security · source | CodeQL analyses JavaScript/TypeScript on Linux and C/C++ on Windows, excluding `tests/`. `node scripts/security-check.mjs codeql <scan-directory> js` or `cpp` checks the reports. Incomplete scans and findings fail the job. |
| Security · regression | `npm test` and a fresh build, followed by the wheel, disposal, recovery, race retention and idle audio commands above. |
| Windows · package | On Ubuntu, check the inventory, build, run the Package checks above and the LAN prototype. Verify the Electron download, cross-compile, check the ZIP manifest and contents, run `unzip -tq`, compute SHA-256 and upload the tested files. See [local packaging](development.md#windows-packaging). |
| Windows · windows | After Security and Package pass, check the downloaded SHA-256, extract, check launcher and helper signatures (both expected unsigned), and run the Windows test on the actual executable with software graphics. Check first gear in Borealis rear view, switch from km/h to mph and select Piloting during pause. Verify mph on the grid and both saved choices in the menus after graphics recovery. |
| Windows · evidence | `node scripts/release-evidence.mjs record <ZIP>` binds successful prerequisite jobs, Windows digest, runner, signature states and commit to the external `.checks.json` record. |
| Windows · publish | Eligible release tags in the upstream repository only. `node scripts/release-evidence.mjs verify <ZIP>` precedes attestation of ZIP and record, publication and byte comparisons after download. Development branch playtests do not publish. |
| Windows · extras | Only on `engineering-atmosphere`. `bash scripts/release-media.sh photos` and `bash scripts/release-media.sh music` render and decode optional media. |
| [Public download · download](../.github/workflows/windows-release.yml) | Selected main-branch changes or manual dispatch. `node scripts/check-download.mjs` checks the README, release assets and evidence. See [offline verification](development.md#check-the-published-download) and the [report procedure](development.md#4101-security-and-memory-stability). |

## Still open on hardware

Record pass, failure or pending with the exact build, device, settings and evidence at the next applicable session. Hosted Windows and software WebGL leave the physical questions open.

- **Windows gaming GPU.** Follow the [60-minute procedure](security-and-memory.md#evidence-before-release) on a fresh profile and an upgrade. Sample frame times, private bytes, GPU memory, handles, threads and audio at comparable returns Home. Check cold and warm selection, paint changes, water entry, Earthrise line, interrupted graphics, preset changes, replay seeks, exports and all seven circuits. Publisher signing and timestamping remain open.
- **Wheel and controller.** Test a real DirectInput wheel, pedals and paddles through calibration, reconnect, focus loss, interruption, sleep and quit. Verify that force stays off until fresh consent. Repeat with physical gamepads for rumble, stick and trigger behavior, held presses, rapid reversals and mixed input at different frame rates.
- **Driver judgement.** Repeat [navigation, saved race, reverse and distribution checks](../ROADMAP.md#regression-checks-for-later-releases) without coaching. Test a novice and an experienced driver for braking, spins, impact recovery, manual approaches, gear and tyre readability at speed, contact, passing and camera comfort.
- **Practice lines.** Both drivers independently find all three settings, read cues by shape and drive a full timed lap on every road, dry and wet. Compare braking points, missed turns, visibility and comfort in Practice and Time trial with default and Manual minimal aids.
- **Opening and finish.** Compare first-start and skip at 30 and 60 fps across all grids, views, weather and field positions. Can a new driver identify release without colour, sound or a gantry view? Inspect solo, close second and pack finishes. Listen through skip, flag, standings, replay and next start on speakers and headphones. Compare the separate Home music trial with silence. Keep navigation quiet.
- **Two PCs, then two homes.** Repeat live throttle on a trusted LAN, swap hosts and finish in both orders with contact off. Record both screens. On a private network between homes test direct and forced relay, latency, visible corrections, both results and a mid-lap rejoin. Review [security and operation](security-and-memory.md#before-wider-multiplayer-tests) before wider testing. Loopback cannot establish network readiness. Hosting, costs and maintenance remain open.

## 4.12 measurement record

The [4.11.1 observation](playtests/louis.md#code-and-test-cleanup) was one run. For a repeatable baseline we used [4.11.4 at 8b424d4](https://github.com/Joshbomb75/apex-riviera/tree/8b424d4e1c32184beb5266eeb55b9e5d9b069ad0). It had 156 modules under `tests/`, 91 in the default command. The 4.12.0 checkpoint added three default files and three browser checks, bringing those counts to 162 and 94. No test file was retired.

Each row uses one frozen set of inputs, three fresh processes in sequence and a wall clock in seconds. The 4.11.4 shortcut rows ran the same explicit Node file selections before the aliases existed. Machine limits were four shared CPUs and 16 GiB on Debian 13 x86-64, Node 24.22.3 and npm 11.19.1. Other rendering work varied throughout. Compare scenarios and failures before interpreting differences in elapsed time.

| Revision and command | Cases per run | First | Second | Third | Median |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4.11.4 · `npm test` | 684 | 137.60 | 187.28 | 180.43 | 180.43 |
| 4.11.4 · menu selection | 56 | 4.15 | 4.13 | 3.38 | 4.13 |
| 4.11.4 · handling selection | 62 | 14.13 | 11.10 | 9.47 | 11.10 |
| 4.12.0 · `npm test` | 715 | 520.79 | 477.12 | 557.18 | 520.79 |
| 4.12.0 · `npm run quick:menu` | 56 | 8.07 | 12.31 | 11.61 | 11.61 |
| 4.12.0 · `npm run quick:handling` | 62 | 23.52 | 24.49 | 23.43 | 23.52 |
| 4.12.0 · `npm run test:lan` | 8 | 67.62 | 67.42 | 44.55 | 67.42 |

All runs in this table passed with no cancellations or skips. The default command retained all 684 earlier test names and added 31. The 4.12.0 timing snapshot (source manifest SHA-256 prefix `2d9da5b2`) predates final camera, audio and browser refinements. Check the final commit separately in CI. The shared Linux cgroup reported CPU throttling in 98.8–99.5% of scheduling periods during the three full 4.12.0 runs, compared with 29.7–91.0% for the baseline. This sample cannot isolate the cost of the changes.

The interrupted seven-round Tour standings comparison alone took 15.67, 30.80 and 22.72 seconds on 4.11.4, then 56.90, 48.28 and 68.53 seconds at the 4.12.0 checkpoint. Retain it for the resumed versus continuous standings check. A first draft of the menu shortcut spent most of its time constructing Garage geometry. Moving that work to the explicit Garage follow-up and keeping it in the full suite made room in the shortcut for preset cycling, migration and silent music checks.

Each extended Node command also passed once on the 4.12.0 checkpoint. The weather file ran 7 cases in 79.25 s, damage 8 in 284.49 s and qualifying references 10 in 31.42 s. Each total includes the ordinary cases in that file. The same nine-lap storm took 572.77 simulated seconds with weather stops and 595.51 staying out.

The later 4.12.0 snapshot (offline HTML SHA-256 prefix `82d0640e`) added the wide-straight finish comparison. The three new Node files then passed 32 cases together. Three independent `ORBIT_LAYOUT=1` runs with Chromium 156 passed all 6 cases in 13.90, 13.18 and 16.70 s.

### 4.12.1 coverage

The [final 4.12.0 revision](https://github.com/Joshbomb75/apex-riviera/tree/4caa2016b3b217b4eeb62d6b5d0e4110f424ce83) passed 716 default tests. One complete `npm test` run on the 4.12.1 candidate with offline HTML SHA-256 prefix `47f76fd4` retained every name, including repeat counts, in the same 94 default modules. Four new controller cases cover diagonal turns, reconnects, switching pads and regaining focus. All 720 passed without skips or cancellations in 720.99 s of wall time on the shared machine. Concurrent browser runs make this unsuitable for a speed comparison.

The inventory grew to 165 modules with the pause confirmation test and two shared browser helpers. The renderer helper replaces 13 literal import substitutions and six separate loaders. The real WebGL checks remain separate. See the [4.12.1 playtest notes](playtests/4.12.1.md) for the menu results and remaining device checks.

### 4.12.2 coverage

The [4.12.1 baseline](https://github.com/Joshbomb75/apex-riviera/tree/5cf257b85385eda2162f46862e78a242f0bd2d93) passed 720 default cases. A comparison of names and repeat counts retained all 720. The 16 additions cover the wheel and saved profile, five keyboard cases, four speed and lap cases and five replay checks. The inventory now lists 170 modules, including 96 in the default command. The three new browser journeys reuse the shared HUD fixture.

On Node 24.22.3 the 4.12.2 candidate with offline HTML SHA-256 prefix `6d49cb7f` passed all 736 cases without skips or cancellations in 395.70 s of wall time. The longest case compared interrupted and continuous World Tour standings at 34.20 s. The menu selection passed 70 cases in 4.10 s and handling passed 62 in 13.47 s. The six browser modules in `npm run test:hud` passed in 359.35 s. These runs shared the machine with other tests.

An earlier candidate failed three replay comparisons because the event wheel could show a denied shift that replay had lost. All five new warning checks failed on that candidate, as did the long-key layout check. The optional Earthrise layout check also caught the word “brake” in the permanent key legend. It now verifies that exact label and still rejects any further brake prompt during a fast approach. Adding a false prompt in a test copy triggered the failure again. The corrected optional run passed all six cases in 12.71 s. See the [playtest notes](playtests/4.12.2.md) for driving routes and open device checks.

### 4.12.3 coverage

Run `node --test tests/handling.mjs tests/dive.mjs tests/lab.mjs` for the [driving comparisons](playtests/4.12.3.md). The [original full-lock starts](playtests/louis.md#steering-and-braking) now run in handling alongside both directions, quarter-second taps, device changes, an analogue pressure sweep and Port Azur braking markers. Keep `npm run test:handling` for the ten-minute throttle-only Grand Prix and `npm run test:field` for complete grids and replay.

The old Borealis entry used a continuous full-right command to get five metres off centre at low speed. The dive suite keeps that command as a separate wall check. The original transition case uses a smaller steering request, checks for contact all the way to immersion and keeps the speed, offset, route and continuity assertions. The time trial tests reload the lap after switching assistance in either direction on the final tick. They also cover changes undone before resuming.

Use `node --test tests/canyon.mjs tests/dive-replay.mjs tests/dive-reverse.mjs tests/orbit-replay.mjs tests/orbit-retry.mjs` to check nearly level cars on the launch straights, jet timing through random seeks, reverse cues, capture speed, late-clock drift and five-car replay memory. The full four-car Frostfjord repeat runs with `npm run test:field`. The circuits suite checks the visible pit openings with a stopping car, a rival and a replay.

Run `node --test tests/stewards.mjs tests/circuits.mjs` to reproduce traffic conflicts and clear approaches at the pits. The 13 exit scenarios check both car footprints through the merge, speed changes under braking and whether a clear lane stays open. Run `WEATHER_FULL=1 node --test tests/weather.mjs` for the nine-lap strategy comparison. Use `npm run test:preview` after building to check the graphics driver calls when a race starts without drawing the prepared circuit.

On Node 24.22.3, the first 4.12.3 candidate with offline HTML SHA-256 prefix `bf668cff` passed all 760 default cases in 354.00 s with no skips or cancellations. Comparing names and repeat counts retained all 736 cases from 4.12.2 and identified 24 additions. The longest case compared interrupted and continuous seven-round World Tour results in 45.19 s. The menu shortcut passed 70 cases in 5.02 s, the handling shortcut passed 72 in 23.37 s and the extended handling suite passed 12 in 62.65 s. These wall times include other tests running on the same machine.

Two earlier candidates each failed an existing replay check. The first showed a burn too soon on the Borealis slipway. The second rounded the pilot's speed at magnetic capture on Earthrise. A separate full-field check caught both leaders braking behind each other before a wet Frostfjord launch. The original checks still run alongside the new cases. The [playtest notes](playtests/4.12.3.md#traffic-at-the-pits) distinguish overlaps during automatic pit control from physical impacts on the road after control returns.

The first candidate passed direct seeks but missed short burns when the display and simulation clocks accumulated different rounding errors. Run `node --test tests/dive-replay.mjs tests/tactile.mjs` for [paced playback](playtests/4.12.3.md#checking-a-short-burn-in-replay) at 30, 60 and 120 Hz, speed changes, three-second seeks and the first retained frame of a five-minute clip. A direct lookup uses the recorded instant. Only the player clock aligns a frame due on a simulation step with that step's recorded time.

Keep the browser checks alongside the direct seeks. In the first replay timing fix, the recorded position was correct but the HUD and camera used the recording timestamp as the requested position. The paused three-second seek in `npm run test:hud` returned 2.999999999999992 seconds. The nine-second seek in `npm run test:flight` also failed. Both checks still require exact times. The HUD and renderer now show the requested position while the pose, sound and touchdown effects use the actual recorded instant. The tactile checks follow both clocks through Photo, speed changes, a jump back from 16 to 13 seconds, a five-minute wrap and a restart. Between simulation steps, retain the requested fraction.

### 4.12.4 coverage

- Run `node --test tests/stewards.mjs tests/lab.mjs` for contact, painted edges, rejoining, lap and finish crossings, projected penalties, service eligibility and saved ghosts. The prior 7.95 m straight-car fixture stays in the suite as an on-paint check. The inside front centre is at 7.111 m. The same sustained-cut and penalty assertions now run at 7.99 m, with that centre at 7.151 m. The outer paint edge is at 7.14 m.
- Use `node --test tests/reverse.mjs tests/special-reverse.mjs tests/dive-reverse.mjs` to compare driving in R with a stationary shift, a short pedal input, a rival pushing the car, gate retries and underwater reverse. Run `node --test tests/championship.mjs tests/world-tour.mjs` for scoring and saved classifications.
- Run `node --test tests/film.mjs` for impact timing, immediate replay, seeks and recovery cuts. Compare the 40 Hz sample at step 453 with the post-contact speed at the wheel. Keep `npm run quick:handling` and `npm run test:handling` for the clean and wall-riding comparisons.
- After building, use `node tests/race-hud.mjs` for simultaneous notices and `node tests/hud-integration.mjs` for the saved sprint preference, a last-step ruling through film and results, and a reversing driver with blocked storage. Both retain their original checks. The latter uses the shared controlled clock and replacement renderers. Repeat starts, collisions, replays and the pit toggle in the offline game with WebGL. Keep `npm run test:hud`, `node tests/strategy-play.mjs` and the full handling and pit checks above.

### Intermittent observations

- **4.12.0 finish audio.** With Chromium 156 and PCM capture enabled, `node tests/finish412-sound.mjs` completed Canyon, then exceeded the 30 s page load timeout before Frostfjord. The machine was busy and the process ran at reduced priority. An independent run on the same game, test and HTML (SHA-256 prefix `291926a7`) at normal priority passed all seven routes in 303.19 s. The newer build `82d0640e` also passed all seven. The cause remains unconfirmed. The timeout and assertions stayed unchanged.
- **4.11.4 resize.** Two earlier preset probes missed a step after resizing. Repeats with event logging or a settled viewport passed. Resizing between press and release can remove the clicked button, but the original probes did not record the device. Keep that cause unconfirmed. Track the reproducible [stationary arrow error](playtests/louis.md#starts-menus-and-instruments) separately. The quick menu selection checks preset order and save logic. It cannot reproduce a pointer miss in the browser.

## 4.13 coverage

### Louis’s test review

The [original review](playtests/louis.md#code-and-test-cleanup) timed 619 cases once in 71.47 s. The [4.12.3 measurement](#4123-coverage) used an early build with 760 cases. That release reached 765, then [4.12.4](https://github.com/Joshbomb75/apex-riviera/tree/0f92ab55a3fdd641797a489dd4a01178f9d23cf7) added 29.

These are wall seconds including npm startup. Each row uses three fresh processes in sequence on fixed inputs. Both builds used Debian 13 x86-64, Node 24.22.3, npm 11.19.1, the same locked dependencies and no optional switches. The offline HTML SHA-256 prefixes were `37483b9f` and `bfab31e3` at the two timing checkpoints. The final column gives mean busy CPUs across all work on a machine sharing four CPUs and 16 GiB with scripted drives and software rendering.

| Revision and command | Cases each | First | Second | Third | Median | Busy CPUs |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 4.12.4 · `npm test` | 794 | 142.32 | 143.87 | 173.82 | 143.87 | 1.82 / 2.31 / 3.46 |
| 4.12.4 · `npm run quick:menu` | 70 | 2.03 | 1.95 | 1.65 | 1.95 | 3.55 / 3.51 / 3.71 |
| 4.12.4 · `npm run quick:handling` | 73 | 6.80 | 10.53 | 10.67 | 10.53 | 3.31 / 3.94 / 4.00 |
| 4.13.0 · `npm test` | 803 | 220.25 | 257.31 | 138.41 | 220.25 | 3.90 / 3.89 / 1.87 |
| 4.13.0 · `npm run quick:menu` | 70 | 1.38 | 1.56 | 1.42 | 1.42 | 1.67 / 1.42 / 1.50 |
| 4.13.0 · `npm run quick:handling` | 73 | 7.01 | 8.02 | 7.20 | 7.20 | 2.05 / 2.86 / 2.28 |

All 18 runs passed without skips or cancellations. The nine new cases together took 2.01, 0.90, 1.04 s in the full runs. The shared CPU quota throttled work in 3.30% / 20.99% / 34.64% of scheduling periods during the full suite on 4.12.4, then 80.57% / 85.43% / 2.46% on 4.13.0. The two runs closest in load took 142.32 s and 138.41 s. These timings cannot isolate the cost of the changes.

The ten slowest tests per run took 64.05, 59.51, 72.80 s on 4.12.4 and 99.96, 110.11, 63.25 s on 4.13.0. The interrupted World Tour alone took 12.78, 16.96, 15.97 s and 34.19, 19.69, 14.41 s respectively. Keep it to compare saved standings against continuous play after each of seven rounds and reject double scoring. The seven-car Port Azur races in `alpha.mjs` track tyres and wall contact through the rivals’ finishes. The wet race in `film.mjs` seeks backwards through 30 seconds of replay and checks the live result stays frozen.

### Which checks to keep

All 96 previous default test files were unchanged. The 794 cases ran in the same order with the same repeat counts. The inventory grew from 170 to 171 modules, 97 in `npm test`. Two existing browser files changed. The shared HUD fixture records the requested line, and `hud-integration.mjs` adds a driving sequence and restores the previous save. The old assertions remain. No checks were retired.

- Run `node --test tests/practice-line.mjs` for the additions. Early drafts jumped sideways at the track wrap, flashed between power and braking in wet Port Azur and showed power arrows during a Brake warning in Sirocco. Check both the wrap and the separate 85 m timing beam. Compare grip, braking lead, line shape, mesh reuse and the exact trajectory, splits and saved ghost during a wet lap.
- Run `npm run test:hud` after building. Check the live session, mounted tyres and guide through reload, wet Practice, qualifying, Championship Practice, racing and replay. The HUD fixture uses a controlled clock and replacement renderers. Repeat with WebGL in the offline game and keep the [human laps](#still-open-on-hardware) open.
- The menu shortcut checks preset order. Keep `npm run test:menu` for two clicks without moving at High and Low, a one-pixel resize during a press and saved versus applied graphics after reload. Keep the 300 shadow allocation cycles in `cascades.mjs`, direct graphics downgrade in `optics.mjs` and WebGL shadow fade check.
- The handling shortcut compares clean driving with wall riding through the following straight. All 24 printed time margins matched, from 0.971 to 2.432 s. Keep `npm run test:handling` for ten minutes at full throttle while six rivals finish. The [130 m brush](playtests/louis.md#warnings-and-records) in `stewards.mjs` checks speed and the ruling. The laps in `lab.mjs` check that a legal brush can replace a ghost while a cut against the same wall cannot.

### Failure checks

Each new case caught a deliberate fault in a private copy. Twenty separate changes included lost settings, a guide leaking into qualifying, omitted coasting and extra tyre wear that changed lap time by just 68 microseconds. Four older cases still rejected reversed preset cycling, a false wall warning, a leaked shadow target and a lost pit-service replay frame.

One 4.12.4 draft overwrote consecutive service frames. Another let a Race setup hint overlap the footer in night rain at 1280 × 720. Keep the unchanged checks alongside uneven captures, wheel seeks and the pit toggle at 510 and 511 px high. Two separate 4.12.4 pit probes timed out before assertions, in Golden hour and at 20 psi. Both passed on retry, the latter with a longer page load limit. Retain those timeouts and the [earlier intermittent observations](#intermittent-observations).

### Results camera retest

The 4.13.0 timings above use the first candidate. That build could leave the results view turned sideways if the driver held or just released the right stick at the flag. The corrected final draw centres the view. All files in the three timed Node commands are unchanged.

After building, run `node tests/hud-integration.mjs`. With Race cinematics off, repeat both stick inputs at the end of a Grand Prix and in qualifying. The HUD test checks the session, the look input before and at the flag, and that a saved Full lap guide stays hidden. Check the camera view in the [offline game](playtests/4.13.0.md#repeat-the-checks) too.

## Combined 4.13.2 playtest

The [driver route](playtests/4.13.2.md) covers both 4.13.1 and 4.13.2. Retain the 97 default files from 4.13.0 and both quick selections. The following checks complement each other.

- Run `node --test --test-isolation=none tests/chassis.mjs tests/rear-signals.mjs`. Check for gaps with the chassis on all three cars and with the wheels at both limits. A duplicate helmet or a frozen head on a reverse seek must fail. Check that rival visors and contact shadows reuse the body and rear glow shaders in mirrors. Compare first passes in night rain through Col du Vent turn 2 and Sirocco Park turn 4 with an overtake. Check program creation as well as the image. Swap the braking car and repeat in rain. Keep full pedal precision near the lamp threshold. Include a rejected shift, reverse, jet propulsion, a landing and two downshifts close enough to merge into one flash.
- Run `node --test --test-isolation=none tests/film.mjs tests/flight-replay.mjs tests/orbit-replay.mjs tests/dive-replay.mjs` for the recording windows, memory limits, contacts and control transitions. The new per-tick checks include a single replay interval containing both a gear change on landing and a subsequent upshift.
- After building, run `node tests/countdown-play.mjs` to compare the grid sequence, paired lights, rain, material uniforms and bridge stations. Run `node tests/dive-audio.mjs` to check the bow and two drain sounds, silence and replay behaviour in the rendered mix. These browser checks run in the package job. Repeat the moving night views, both dive routes and stereo listening separately.

## Keeping the inventory current

Run `node scripts/check-test-inventory.mjs` after adding, moving or changing test entry points. The package job also runs this [check](../scripts/check-test-inventory.mjs). Link each `tests/` module once in its primary table. For additional entry points, put the executable command first in the command column. Name the risk, variants and actual job, or mark it local. Check helpers against their callers. Review workflow changes separately, including setup scripts and conditional cases.

For comparisons, use an unchanged checkout with locked dependencies. Record revision or input digest, Node and browser versions, machine limits, competing work and environment switches. Rebuild browser inputs once and keep the HTML digest. Even changes to npm commands can alter the bundled package metadata. Keep each full log, wall time, exit code, test totals and slow cases. Record failures even after a passing rerun. Repeat identical inputs before varying one condition. Separate test fixture errors, product failures and infrastructure interruptions.

This Bash example keeps all three attempts and returns a failure if any command failed. Use a clean checkout. For another case, change the command list and record any environment switches with the results.

```bash
(
  out=$(mktemp -d) || exit 1
  echo "Logs in $out"
  git rev-parse HEAD > "$out/revision"
  node --version > "$out/node"
  status=0
  for check in test quick:menu quick:handling
  do
    for attempt in 1 2 3
    do
      result=0
      (time npm run "$check") > "$out/$check-$attempt.log" 2>&1 || result=$?
      echo "$check $attempt $result" >> "$out/status"
      if [ "$result" -ne 0 ]
      then
        status=1
      fi
    done
  done
  exit "$status"
)
```

At the [coverage review](playtests/louis.md#code-and-test-cleanup), compare the same scenarios, assertions, timings and failures against this record. Require a link from each proposed retirement to its replacement and show the replacement still catches the original failure. Preserve real WebGL alongside simulated drawing. Keep the migration, timing, recovery, replay, wheel safety, security, delivery and physical checks visible.
