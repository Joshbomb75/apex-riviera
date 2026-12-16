# Build and test APEX Riviera

[Player guide](../README.md) · [Cloud setup](../CLOUD.md) · [Original simulation notes](simulation-2.1.md) · [Windows builds](https://github.com/Joshbomb75/apex-riviera/actions/workflows/windows.yml)

## Source build

Use Node.js 24 and npm. Run these commands from the repository root, then open `dist/index.html` in a WebGL 2 browser. The game includes all models, textures and audio needed for offline play.

```sh
npm ci
npm test
npm run build
```

For a quick local pass use `npm run quick:menu` or `npm run quick:handling`. Both run selected files from `npm test`. The [test inventory](test-inventory.md) maps regression risks to the full suite, optional runs, browser checks, CI jobs, packaging and outstanding hardware trials.

## 4.12.0 race films and lights

Set `CHROME` to a Chromium executable after building. Run these checks alongside the field and season runs below. The [playtest report](playtests/4.12.0.md) separates software tests, rendered footage and driver checks.

- `npm test` includes [opening cameras and fanfares](../tests/opening.mjs), [grid timing](../tests/countdown.mjs) and [finish shots](../tests/finish412.mjs). The camera and fanfare share a [four-second clock](../src/openingTime.js). The last part uses the regular driving camera with one temporary picture of the outgoing view.
- `node tests/opening-browser.mjs` drives fresh starts and skips at 30 and 60 Hz. It checks held keys, triggers and paddles, race setup, Series, fast retries, device changes and interruptions. `node tests/countdown-play.mjs` checks the five lamps, text, launch hint and tones against the existing release ticks.
- `node tests/finish412-sound.mjs` exercises real race audio and manual replay around the flag on all seven circuits. Set `AUDIO_DIR` for captured samples. The browser checks above use a controlled clock and replace 3D rendering. They cannot establish image quality or physical input latency.
- For the picture, run the offline build in a WebGL 2 browser, then inspect the [opening, countdown and finish routes](playtests/4.12.0.md). Check the last aerial frame, the transition, the first grid frame and the crossing at full size. Check a low and a high preset. Repeat with night lighting, an exterior view, an offset qualifying position and a window resize during the transition.

## 4.11.4 field and season checks

After building, set `CHROME` to a Chromium executable. Run these from the repository root.

- `npm test` checks [field labels and wrapping](../tests/paddock-unit.mjs), save validation, [event records](../tests/field-records.mjs), ghost keys, guidance, handling and replay.
- `npm run test:field` runs all 38 grids in [simulation](../tests/field-race.mjs) and [Chromium](../tests/field-play.mjs), plus [manual and assisted landings](../tests/field-landings.mjs). Set `FIELD_REPORT=1` for the measured crossing times, spacing and landing diagnostics. The browser uses a controlled clock and substitute renderers to drive complete races, check map dots and standings and start rematches.
- `node tests/menu-layout.mjs` checks the dry and wet round layouts, standings and season replacement prompt. It measures the instructions under each action and repeats the compact screens at 800×450. `npm run test:season` checks the archive at that size after finishing six rounds.
- `npm run test:season`, `node tests/strategy-play.mjs`, `node tests/preview-grid.mjs`, `npm run test:world` and `npm run test:flight` check three- and six-round calendars, weather, saved grids, series rules, old records and relaunch. The [Windows workflow](../.github/workflows/windows.yml) runs the field matrix before packaging and checks reduced and full grids in the extracted app on a Windows runner.

The [playtest notes](playtests/4.11.4.md) include the driver routes and remaining physical checks. The [field selector](../src/field.js) uses total cars including the player. The road simulation takes a rival count. The event record key keeps 0 for the original five-car grid and 1 for Solo, with 2 through 4 for the new fields.

## 4.10.2 menu continuity

Home, Race and Garage share the same camera path in car coordinates and one animation clock. The Home circuit keeps its live grid when the light matches. For other views, the game prepares images and models during idle time. The current scene keeps moving while the next image decodes. A 280 ms blend changes lighting and scenery. The moving grid and preview align during their overlap. The car then banks, floats or dips, using the race equipment for that event.

After `npm run build`, set `CHROME` to a WebGL 2 browser. Keep the camera and the front wing in view when inspecting captures.

- Run `npm test` for the camera path at 9,600 samples, rapid reversals, real wing and pressure kit transforms, reduced motion and texture lifetimes through 300 interrupted weather changes.
- Run `npm run test:menu` for pointer, keyboard, controller and offline HTML checks. Inspect the wet Port Azur ↔ Earthrise frames under `dist/menu-live/`. Check that the front wing has one outline, the tyres line up and the camera keeps moving. Walk diagonally to Garage, enter Car setup and return with B or Esc. Check Browse and Ready separately.
- Run `npm run test:preview` to match 19 previews to their first race frame and exercise all 16 lighting combinations on Low and Ultra+. Leave the selector for Home, then open Series to release the warm scene. Test delayed images, missing images and rapid selection without save writes.
- With FFmpeg installed, run `PRESET=0 npm run test:menu-motion` and `PRESET=8 FPS=24 npm run test:menu-motion`. Each run records Home → Race → all seven circuits → Home, including a livery edit in Earthrise and another Garage visit after confirming Borealis. See `dist/menu-motion/<preset>/` for the MP4, individual frames and the JSON report with the HTML hash and timings. The capture advances the game and interface clocks together. Playback speed cannot establish hardware performance.

The local Linux checks used Chromium and SwiftShader. Layout covered five widths from 800 to 2560. The pointer sweep covered 11,440 moves across 22 screens at four sizes. All 19 starts matched. Both presets held 384 geometries and 37 textures across three rapid passes in the isolated selector. Opening Series reduced those counts to 1 and 15.

The packaged game archive also ran in Linux Electron with a copy of a 4.9.1 profile. It kept the manual gearbox, disabled assists, paint and Col du Vent in night rain across both Garage visits. A simulated graphics interruption offered a return to Home and the game reloaded successfully.

The earlier 50-cycle results below belong to 4.10.0. Repeat the longer run and measure first entry, returning to Home and paint changes on a Windows GPU before release.

## 4.10.1 security and memory stability

See the [local evidence and remaining checks](security-and-memory.md). Keep the published download and README on the last verified release until a candidate has passed the release process.

- Run `npm test` for the 300-cycle shadow test, direct graphics downgrade, stalled laps and query cleanup, 5,000-lap histories, saved progress, wheel consent, helper identity and release checks. The local menu checks require `npm run build` first.
- With `CHROME` set to a WebGL 2 browser, run `npm run test:disposal`, `npm run test:recovery`, `node tests/race-retention.mjs`, `node tests/photo-play.mjs`, `node tests/audio-idle.mjs` and `npm run test:wheel`. The recovery fixture uses real WebGL loss events with small test renderers. The disposal and restart tests create game scenes and force garbage collection. Run `node tests/shadow-fade.mjs` and `node tests/transport-play.mjs` for the rendered preset comparisons.
- Run `node scripts/security-check.mjs audit` with access to the npm registry. Use Node’s `--use-env-proxy` option when required by the environment. This covers both the lockfile and the separate Electron runtime. The hosted workflow also evaluates JavaScript and C++ CodeQL findings. An unavailable scanner, incomplete inventory or reported security finding prevents release.
- On Windows, extract the exact candidate into a fresh folder. Test a clean profile and an upgrade from 4.9.1. Check focus and confirmation on a real DirectInput device. Test unplugging, sleep, graphics interruption and quit. Record a 60-minute session with hardware counters as described in the [hardware checklist](security-and-memory.md#evidence-before-release). Keep simulated and physical results separate.

The branch workflow runs security checks alongside packaging. Only the tested ZIP can proceed through the Windows job and evidence checks. Tagged releases additionally attest the ZIP and checks record. The record is outside the ZIP. Keep signing credentials outside untrusted jobs and update the signature expectations when a publisher identity is configured.

After publishing a candidate, download the three assets into the release checkout. Run `node scripts/release-evidence.mjs report Apex-Riviera-4.10.1-Windows-x64.zip` with the release version substituted as needed. Review the output against that run, put it under `releases/checks/<version>.md`, and link it from the release notes. Add one plain **Security checks** link on the README line under the matching download. Keep any additional hardware notes dated. Run `node scripts/check-download.mjs` to cross-check the public bytes, hash and report.

## 4.10 live circuit selection

After building, set `CHROME` to your Chrome or Chromium executable. Use a WebGL 2 browser for the selector tests.

- `npm run test:menu` checks the real offline HTML and the input paths. The mixed-device test holds a controller direction across confirmation, Back, keyboard moves and a pointer over Conditions. Inspect the Browse, Ready and reselect frames under `dist/menu-live/`.
- `node tests/preview-grid.mjs` starts 19 races with the real menus, settings and simulation. Test doubles for the expensive world renderers report the first race frame. The test checks the course, lighting, field, Garage edits, forecast and last start.
- `node tests/preview-play.mjs` draws the real selector on Low and Ultra+ in isolation. It compares the image bound to the scene, equipment, paint, camera trajectory and clock. A deliberately late underwater view and failed orbital view exercise recovery. Check the frames and measurements under `dist/preview/`. `CYCLES=50` runs the full 700 rapid selections. The frame timings include a blocking pixel read on software WebGL. They do not estimate Windows gaming performance.
- `node scripts/road-views.mjs` and `node scripts/special-views.mjs` regenerate the car-free scenery under `media/preview/`. Both scripts use the in-game camera at 45° vertical field of view. Keep the 4.6 stills under `media/venues/` as independent fallbacks. In 4.10.0 the selector borrowed the current context, kept one texture per circuit and released its scene when leaving the picker.
- `npm run test:lan` covers the independent [two-player prototype](../prototype/lan/README.md), including the optional private relay. The Windows build has no relay or network dependency.

### Selector playtest results

The 4.10.0 Linux run used Chromium and SwiftShader. The pointer sweep passed 11,360 trusted moves in total across 22 screens at four window sizes. Layout checks covered five widths from 800 to 2560. The selector and first race frame agreed on all 19 starts, including changing weather on every road.

Run `WIDTH=960 STRESS_WIDTH=384 CYCLES=50 node tests/preview-play.mjs` to repeat the captures at 960 × 540 and the rapid passes at 384 × 216. Both presets visited all 16 lighting combinations slowly and in quick succession before the stress run. All 350 paired selections matched on course, animation time, camera position and orientation. Neither preset wrote to the save during browsing, lost a context or reported a WebGL error.

| Preset | Full cycles | JS heap at first and last cycle | Median selection time | 95th percentile |
| --- | ---: | ---: | ---: | ---: |
| Low | 50 | 20.25 → 20.53 MB | 1,105 ms | 1,801 ms |
| Ultra+ | 50 | 20.32 → 20.61 MB | 793 ms | 1,257 ms |

Both runs held 389 geometries and 38 textures at each sample from cycle 1 through 50. The isolated renderer kept one geometry and 15 shared textures after closing the selector. The timings include software rasterization and a synchronous GPU readback. Other tests shared the CPU during part of the Low run. Repeat on a Windows GPU before drawing conclusions about frame pacing or comparing presets.

## 4.9.1 circuit selection and Earthrise

- Run `npm run test:menu` after a build. The simulated gamepad traverses all seven circuits, confirms, backs out to the same row and exits on a separate press. The live test checks the shipped HTML. Keep the packaged Windows checks in sync with both states.
- Run `node --test tests/orbit-steering.mjs tests/orbit-retry.mjs tests/orbit.mjs` for jet direction, coasting, recovery, landing speed, the transition to road physics and replay. Add `ORBIT_LAYOUT=1 node --test tests/orbit-guidance.mjs` for the approach display. The airborne cues and the Turn 1 braking reference have separate tests.
- Compare both ends of the capture window. Manual and Cues preserve forward speed from 187 through 378 km/h in the test cases. The flight path still has the same three rings. In the scripted 378 km/h approach, wheel contact left about 299 m to the bend.
- In a paired simulation against 4.9 commit `f351446`, 27,042 samples of motion, controls and contact state matched at 120 Hz. This covered manual Canyon Flight and Frostfjord landings in dry and wet conditions and 20 Port Azur incidents. Repeat the tap, rear quarter, squeeze, pileup and wall brush with damage on and off in each weather condition. Retest feel separately on physical devices.

## 4.9 contact and visibility

- `npm test` covers the barrier response, shared car impulses, replay, recovery, free look and 24 pairs of sector runs. Run `node --test tests/handling.mjs` for the comparison alone. Both drivers start 95 m before turn-in at 71 m/s dry or 57 m/s wet in the same lane and gear. One brakes normally. The other holds the throttle and aims for the outside wall until two or more glances, then uses the same steering and pedal controller as the clean driver. Both must cross the mark 10 m before the next corner. Compare interpolated elapsed time without penalties.
- `npm run test:handling` repeats the original Port Azur throttle-only exploit for ten simulated minutes per condition. It also measures assisted braking, sideslip and steering recovery and repeats the manual run with the left stick held 65% to the right from 219 m.
- After building, `npm run test:look` runs paired controller inputs from the grid on all seven courses. It compares every sampled physics step with free look active and idle. Set `COURSE=canyon SHOTS=dist/glances` to render matching views for a single course. For interactive feel, retest a physical controller at low and high frame rates.
- `npm run test:contact-views` renders the Port Azur incident fixtures. For the two-second sequences use `REEL=1 FPS=10 WIDTH=512 npm run test:contact-views`. The files under `dist/contact/` include both views, telemetry and stereo sound. See the script header for replaying the same inputs against earlier builds.
- `npm run test:lan` exercises two clients on one host. See the [private LAN prototype](../prototype/lan/README.md) for separate browser inputs and two-PC verification. The offline build excludes this prototype.

### 4.9.0 playtest results

The following runs used fixed inputs and the 120 Hz simulation. Treat controller feel, braking confidence and comfort during head movement as separate driver checks.

| Check | Observation |
| --- | --- |
| Port Azur Grand Prix, throttle held, default assists | 4.8.1 completed three invalid laps in the dry in 312.41 s before penalties. In 4.9.0 the four keyboard and gamepad runs stopped within Turn 1, 344–360 m from the grid in ten minutes. All six opponents finished each time. |
| Steer clear after four seconds against the wall | Back inside 5.5 m from the centreline in 1.27–1.47 s. The steered keyboard trials at four decisions per second completed three valid laps in the dry and in night rain. |
| Clean line against repeated shallow contact | The clean car reached the next braking zone 1.18–4.00 s earlier in the 24 scripted pairs across Port Azur T1, Col du Vent T2 and Sirocco Park T5. |
| Port Azur straight, 58 m/s, 0.18 rad entry | At impact the old body angle jumped from +10.3° to −1.8° in one step. The new angle stayed at +10.3° on that step and reached −4.5° half a second later. |
| Rear tap, rear quarter, squeeze and pileup | Both cars reacted. An off-centre hit can require opposite lock, especially on wet tyres with the aids off. With corrective steering the cars were clear of the walls after three seconds. |
| Right stick | All 9,501 paired step samples matched between idle and active look. Repeated Canyon Flight on a steep bank after correcting screen-relative pitch and moving unsupported sandstone back onto the plateau. |
| Two drivers | Two local HTTP clients finished in each order with matching times. Two browser contexts showed separate controls, cameras and HUDs. A second physical PC and a private network are still required for the LAN check. |

Retest with physical controls and a novice driver. On the target PC check audio at the flag, force feedback, rumble and frame pacing. Keep multiplayer contact disabled during the two-PC test.

## Browser checks

Build first, then set `CHROME` to the Chromium executable if it differs from `/usr/bin/chromium`. Software rendering can take several minutes and cannot predict performance on a gaming GPU.

| Command | Coverage |
| --- | --- |
| `npm run test:menu` | Layout, repeated pointer sweeps, preset arrows, controller focus, exit confirmation, condition previews, quiet menus and the live grid |
| `npm run test:reverse` | Keyboard, simulated gamepad and calibrated wheel inputs, shift protection, pausing and crossing the timing line |
| `npm run test:hud` | Race displays, maps, warnings and replay views. Run `ORBIT_LAYOUT=1 node --test tests/orbit-guidance.mjs` to check the docking display. |
| `npm run test:play` | Headless playthrough with software rendering |
| `npm run test:render` | Deterministic race, camera and quality checks, with images in `/tmp/` |
| `node tests/paddock.mjs` | Circuit selection, car changes, sessions and pit stops |
| `npm run test:wheel` | Simulated devices, menus and disconnection |
| `npm run test:season` | Championship menus and sessions with rendering disabled |
| `npm run test:landscapes` | WebGL weather, motion and quality captures in `dist/views` |
| `npm run test:flight` | Flight, orbit and dive controls, legacy guidance choices, record isolation and return to manual road gears with a simulated clock |
| `node tests/finish-sound.mjs` | Compare the engine and music channels during the final straight, automatic film, skip, standings, manual replay and next start. Repeat in rain with Films off. |
| `npm run test:approaches` | Fly from the grid on scripted Direct + Manual controls. Inspect dry Canyon, wet Frostfjord and Earthrise captures in `dist/approaches`. Use `COURSE=fjord WET=0` for a dry run or `COURSE=orbit GRID=all` for both views at all five grid positions. |
| `npm run test:canyon` | Flight cameras, rain and replays. Set `COURSE=fjord` for Frostfjord |
| `node tests/orbit-views.mjs` and `node tests/orbit-audio.mjs` | Earthrise cameras and sound |
| `node tests/driver-views.mjs` | HUD and menus with WebGL and a controlled clock |

The live menu check compares visible pixels around the car across time, weather changes and visits to the Garage. Review `dist/menu-live` for captures. The separate layout checks in `dist/menu` intentionally leave the live area blank. To compare with a 4.2 build, run `LEGACY=1 HTML=/path/to/4.2.html OUT=dist/menu-reference node tests/menu-live.mjs`.

The coastline mask, shaded relief and city locations in `src/orbit/` use public-domain [Natural Earth](https://www.naturalearthdata.com/) data. The atmosphere, clouds, weather and star field are generated locally.

Use `WIDTH=1600` for larger render captures and `PROFILE=8` with the landscape, canyon, orbit or dive capture scripts to select Ultra+. `node tests/transport-play.mjs` checks screen-space lighting against a controlled WebGL scene. To build an offline comparison, pass `node scripts/gallery22.mjs manifest.json comparison.html` a JSON array of entries with `name`, `location`, `caption`, `before`, `after` and `afterVersion`. The two image fields are JPEG paths relative to the manifest.

## Reproduce the checks and previews

Run `node tests/mechanical-clearance.mjs` to check the moving parts against the car meshes on an assisted run. The Windows workflow repeats this with `CHASSIS` set to 0, 1 and 2. Increase `SAMPLES` for a finer sweep. The check allows fixed joints and pin seats, and samples selected loads and control positions.

Run `node scripts/studio.mjs` to render the three mechanical sequences in `dist/studio`. The studio uses the same parts and poses as the game, with a separate turntable, cameras and lighting. Run `node scripts/export-music.mjs` to render the ten offline arrangements to stereo 24-bit WAV in `dist/soundtrack`.

## Windows packaging

On Linux or WSL, install `zip`, `unzip`, `curl` and the MinGW-w64 x64 C++ compiler. On Ubuntu the compiler package is `g++-mingw-w64-x86-64-posix`. Set `MINGW_CXX` to override the compiler executable. The packaging script verifies the Electron archive against `runtime/SHASUMS256.txt` before use.

```sh
curl -fL https://github.com/electron/electron/releases/download/v45.7.0/electron-v45.7.0-win32-x64.zip -o runtime/electron-v45.7.0-win32-x64.zip
npm run package
version=$(node -p "require('./package.json').version")
unzip -tq "Apex-Riviera-$version-Windows-x64.zip"
node tests/package.mjs "Apex-Riviera-$version-Windows-x64.zip"
```

The unsigned launcher includes the ASAR header digest and disables the Node inspector, environment options and RunAsNode. Electron’s file handler is needed to load the local game from the archive. The Windows test connects to a loopback-only renderer session with a temporary profile. The packaged game does not enable debugging for ordinary launches.

Each package gets a clean staging directory and a checked ZIP manifest. The optional desktop and benchmark checks use the matching Linux Electron runtime under `runtime/linux/` and `dist/app.asar` from `npm run package`.

```sh
node tests/desktop.mjs
node tests/benchmark.mjs
```

On release tags, GitHub Actions packages the game, checks the archive, then launches the extracted executable on a Windows runner using software rendering. You can also extract the Windows ZIP to windows-check and run `node tests/windows.mjs` there from the project root on Windows.

## Check the published download

After the Windows job publishes a release, use the ZIP and matching `.sha256` from that GitHub release, plus the accompanying `.checks.json` starting with 4.10.1. A local build can have a different checksum. Update the [front page](../README.md) with the published version, filenames, links and SHA-256. Keep the latest release link separate.

Run `node scripts/check-download.mjs` from the repository root. It streams both public assets from the links in the README and compares the archive digest with the checksum file and the printed hash. If you already downloaded the release assets, run `node scripts/check-download.mjs /path/to/downloads` for the same check offline.

## Where to make changes

- src/circuits.js defines the route polygons and road elevations. src/landscapes.js builds alpine and desert settings. src/paddock.js surveys the routes for the selector.
- src/highlands.js and src/vegetation.js handle terrain materials, cast shadows and planting. src/alpine.js and src/sirocco.js add venue landmarks.
- src/championship.js handles the calendar, scoring and save validation. src/seasonMenu.js displays the calendar, standings and round archive.
- src/constructor.js holds the chassis, body and livery options.
- src/physics.js, src/tyres.js, src/compound.js and src/transmission.js implement the driving model, traffic and contact logic. src/suspension.js handles ride and helmet movement. src/feedback.js provides gamepad vibration and tyre telemetry.
- src/session.js, src/stewards.js and src/weekend.js handle sessions, pit service, track limits and race classification. src/racecraft.js handles driving styles, overtaking, DRS and energy use.
- src/graphics.js handles rendering, lighting and cameras. src/profile.js sets pixel budgets and graphics presets.
- src/film.js stores the last 30 seconds of road racing and provides director camera paths. src/opening.js controls the flyover and transition. src/finishCamera.js frames the crossing. src/finish.js generates the celebration.
- src/reflection.js, src/wetroad.js, src/rain.js, src/visor.js and src/optics.js handle road reflections, precipitation, spray, visor water, tone mapping and speed blur.
- src/track.js and src/scenery.js create the circuit and surroundings. src/surface.js tracks water and rubber. src/temporal.js handles motion vectors and temporal filtering.
- src/car.js and src/wheel.js build the car, driver and instruments.
- src/audio.js synthesizes sounds using Web Audio. src/engineer.js selects timed captions. src/coastal.js supplies the new themes and reprises.
- src/main.js and src/raceMenu.js handle navigation and race selection. src/raceMap.js shares course geometry with the picker. src/hud.js and src/eventHud.js use src/raceHud.css for the race display.
- src/benchmark.js and src/report.js drive the automatic performance test and present the results.
- src/drivingWheel.js and src/wheelInput.js handle wheel setup and input. native/wheel.cpp reads DirectInput and sends bounded effects. wheel-bridge.cjs and preload.cjs connect it to the game.
- desktop.cjs is the Electron main process. The renderer is sandboxed with Node integration disabled. A hash-based content security policy protects the bundled script.
