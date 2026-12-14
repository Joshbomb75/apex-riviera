# APEX Riviera roadmap

The 1.1 game includes all three road circuits and a separate Canyon Flight event. The first priority after 1.1 is **daylight driving**. The stages below are proposals, with a driving test for each. Version numbers indicate sequence. Dates and performance on specific hardware remain open.

## 1.2 wing clarity

In 1.1 the velocity pass stopped at the body even when the wings reached 4.6 m on either side. The 1.2 pass tracks the hinge angle and extension of each wing for motion blur and temporal history. Run `node tests/wing-views.mjs` for the moving versus still comparison and a scenery control. [Matched captures](media/wing-motion-12.jpg) show 1.1 above 1.2.

## Release sequence

| Version | Focus | What the driver should notice | How to check it |
| --- | --- | --- | --- |
| **1.2** | Daylight and materials | Read the road and rivals in full sun, deep shade and glare. See the local landscape reflected in the paint. | Repeat the matched views and six road benchmarks. Repeat the Canyon launch, bridge and landing in both conditions. |
| **1.3** | Changing skies and race strategy | Start on a warm track, see a shower coming, then choose when to switch tyres as grip changes. | Use a repeatable weather sequence for two strategies over nine laps. Check AI pit choices, radio calls and the wet line against actual grip. |
| **1.4** | Driver coaching and comparison | Save a clean ghost, compare sectors and inspect throttle, braking and steering at the same place on a lap. | Run the same corner with two setups. Check timing against the official result and keep incomparable conditions out of the same ranking. |
| **1.5** | Canyon traffic and a second air course | Fly in gusts, encounter another car’s wake and race a second route with a different approach and landing. | Test wing clearance, close formation passes and airborne contact in Canyon Flight before adding the route. Prove a complete direct-control lap on keyboard, gamepad and a physical wheel. |
| **1.6** | [Earthrise](#16-earthrise) | Race along an orbital station, seal the cockpit, then use jets to fly a zero-g sector against the curve of Earth. | Carry speed through launch and docking. Verify the transformation, line of sight and control in both directions of the transition. |

### 1.3 strategy check

Use `WEATHER_FULL=1 node --test tests/weather.mjs` for two nine-lap strategies on the same weather clock. In one assisted simulation at Port Azur, a switch to Wet at lap three and Soft at lap six yielded 576.00 seconds against 594.48 seconds staying on Medium. The three-lap sprint favoured staying out. Traffic, wear and your own pace affect the result.

### 1.2 daylight plan

[Download the 0.8 and 1.1 daylight comparison](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Riviera-11-Daylight.zip). Extract and open the HTML file. Drag the divider to compare the same Ultra, 1280 × 720 frame, with the same rivals, sun, car and camera. This is a visual reference. It cannot measure frame pacing.

1. **Light in shade.** Start with the faces of buildings and trees at Port Azur. Preserve blue skylight in shade, add warm light reflected from nearby surfaces and keep the wheel display readable. Test rapid shade-to-sun transitions for exposure changes that distract from braking.
2. **Dry asphalt and paint.** Vary reflection strength with surface angle, rough aggregate, smooth rubber and livery finish. Blend local reflections as a car passes a wall or moves out of a covered section. Keep wet highlights distinct. Check small glints on fencing for flicker at speed.
3. **Depth at each venue.** Separate near firs from distant snow at Col du Vent with soft cloud shadows. Use suspended dust and low-angle light at Sirocco. Give the canyon floor and bridge towers different levels of haze. Preserve distant braking boards, crests, gate edges and the landing stripe.
4. **Measure on the target card.** Keep the existing presets. Repeat the six-run comparison three times per build at 2560 × 1440, Ultra and Cockpit. Record the render scale and use the same one for both builds. Compare the median and worst run for each condition. Aim for 60 FPS, 1% lows above 55 FPS, GPU p95 under 14 ms where available and zero frames over 33.3 ms per sample. These are proposed targets. Check lower tiers and keep the current night-rain lighting as a regression reference.

#### Six-run baseline

One RTX 5060 comparison at 2560 × 1440, Ultra, cockpit, targeting 60 FPS. Each of the six 20-second samples averaged **59.9 FPS**, showed **16.8 ms** frame p99 and recorded **zero frames over 33.3 ms**. The screenshot did not show the render scale.

| Circuit | Sunny GPU p95 | Night rain GPU p95 | Sunny 1% low | Night rain 1% low |
| --- | ---: | ---: | ---: | ---: |
| Port Azur | 10.2 ms | 7.1 ms | 59.5 FPS | 59.2 FPS |
| Col du Vent | 7.5 ms | 7.8 ms | 59.5 FPS | 59.3 FPS |
| Sirocco Park | 8.3 ms | 7.2 ms | 59.5 FPS | 59.5 FPS |

**Test sunny Port Azur first.** Its GPU p95 was 3.8 ms below the proposed 14 ms target. Start by allowing about 2 ms of additional GPU time for daylight effects there, then measure the combined cost with all six runs. Keep the current wet-night look as a reference. The 60 FPS cap and short samples leave uncapped performance and full-race pacing open. Benchmark Canyon Flight and Earthrise separately.

### 1.6 Earthrise

**Proposed standalone circuit · Working title.** The first view of Earth should come from the driver's seat. On the final straight inside the station, the cockpit seals. The exit fills the view with stars. As the car clears the structure, Earth's blue horizon rises beside the front wheel. The driver keeps control throughout.

![Earthrise concept map. A station road links the launch and recovery decks. A zero-g route through three gates crosses open space above Earth.](media/earthrise-concept.svg)

1. **Station run.** Start on the inner road of a rotating station. Use the banked curve to build speed. Light strips on the approach mark the point where the car begins to transform.
2. **Seal and launch.** Transparent panels unfold from the cockpit sides and latch over the halo. Twin propulsion jets swing out of the sidepods and smaller thrusters open at the corners. Give the driver a clear view of the next gate as the tyres leave the deck. Preserve the car's velocity through release.
3. **Zero-g sector.** Coast with the jets off. Turning the nose changes where the car points. Firing the jets changes where it travels. Show both directions on the canopy so the driver can line up a burn, drift past the station's solar arrays and brake for the return. Offer optional drift correction. Keep Earth and the stars visible in peripheral vision. Fade tyre and wind noise into cabin vibration, thruster pulses and radio.
4. **Dock and rejoin.** Match the moving deck's direction and speed using reverse thrust and alignment lights. Let the suspension take the load before the jets retract and the canopy folds away. Carry the race clock through the transition and offer a safe retry after a missed approach.

**First playable check.** Complete an uninterrupted lap from the cockpit with assistance on and off. Test a side-by-side launch, missed gate and off-centre docking. In chase view and replay, check that both the player's car and rivals transform without clipping. Verify steering, thrust and braking on keyboard, gamepad and wheel. Keep orbital times separate from Canyon Flight and the road championship.

## Released versions

| Version | Focus | Scope |
| --- | --- | --- |
| 0.4 | Simulation and immersion | Tyre behaviour, changing wet surfaces, cockpit, audio and graphics |
| 0.5 | Race weekends | AI, qualifying, pit strategy, DRS, hybrid power and penalties |
| 0.6 | Circuits and cars | Three venues, chassis and liveries, plus the short Riviera Cup |
| 0.7 | Wheel support | Wheel and pedal calibration, paddle bindings and opt-in Windows force feedback |
| 0.8 | Championship and scenery | Full weekends, live title positions, saved results and the first scenery upgrades for both new venues |
| 0.9 | Circuit graphics | Further detail and lighting work on the Alpine and desert circuits, plus performance testing across all three venues |
| 1.0 | Road racing release | Handling, opponent behaviour, performance, usability and reliability across the full game |
| 1.1 | Canyon Flight | A new circuit combining racing on the ground and piloted flight over a canyon |

[Windows releases and checksums](https://github.com/Joshbomb75/apex-riviera/releases)

## Circuit graphics

**In 0.8** the Alpine valley has glacial ridges, forest stands, a working railway viaduct, retaining walls and rockfall nets. The desert has weathered sandstone, date palms, a terraced resort and shaded hospitality areas. Each venue has its own daylight, haze and indirect lighting. Both still use the original racing lines and braking distances.

**In 0.9** the priority is what a driver sees while approaching, turning and accelerating out of a corner. Check the same locations from the cockpit, the mirrors and the replay cameras.

| Area | Graphics changes | Check in the car |
| --- | --- | --- |
| Col du Vent | Refine near rock faces, snow transitions, distant tree coverage and local cloud shadows | Keep the crest, hairpin exits and downhill braking boards legible against the peaks |
| Sirocco Park | Refine dune ripples, sandy runoff, glass reflections, horizon haze and localized heat shimmer on dry straights | Check that shimmering never obscures apexes or cars and disappears in the rain |
| Both venues | Improve close-up barrier and kerb wear, crowd movement, surface transitions, wet signs and track lighting | Compare the first and last laps from the same seat and check stability at speed |
| All three venues | Tune detail levels, shadows, mirrors and reflection cost with matched test runs | Compare GPU p95, 1% lows and hitches at 1440p in both weather settings |

A 20-second Ultra run in 0.6 at Port Azur in night rain reported 59.9 FPS average, 58.8 FPS 1% low and 8.1 ms GPU p95. See the [six-run baseline](#six-run-baseline) for the later comparison across the three road circuits.

## Canyon Flight

Choose **Canyon Flight → Start event** in [1.1](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.1.0). For an assisted first lap, hold the throttle and keep the steering and pitch neutral. The wings unfold automatically. Select Direct to fly your own line. See the [controls](PLAY.txt).

![A five-car flight over the river in the playable event](media/canyon-flight-11.jpg)

### Original 0.7 concept

[Watch the 15-second concept film](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.mp4) · [Download the interactive 3D preview](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.html)

From the approach straight the driver can see two gates hanging over the canyon. Wing sections slide out of both sidepods and pivot into place before the ramp. The car leaves the cliff, banks across the river, flies through the gates, and touches down on the opposite plateau. The wings fold away as the suspension settles. In the preview, scrub from 1.25 to 3.95 seconds to see how the hinge and telescoping sections move.

The film and the standalone viewer use a scripted path and the game's AX-27 model. The playable 1.1 event uses a separate simulation, a 3.61 km course, two scored gates, a landing strip and a suspension bridge. These are the driving checks for that event.

- Keep speed and momentum continuous through launch. Give the driver a clear cue before deployment. Allow room for the full wingspan and handle two cars reaching the ramp together.
- Map steering to bank and provide pitch control and optional flight assistance. Model lift, drag, stall recovery and changes to the sound of the car. Enable keyboard, gamepad and wheel users to complete a lap.
- Make the route legible from the cockpit as well as chase cameras. Animate the wings on rivals, include the deployment in replays, and keep camera changes optional.
- Let the player line up the landing. Ground contact should load the suspension before the wings retract. Provide safe resets for a missed gate, slow takeoff or failed landing.
- Test the entire lap with traffic, race timing, replays, high and low frame rates, and a wet approach. Keep the original road-only rules and records separate.

## Reproduce the film

Run `npm ci` and `npm run preview:flight` to generate a standalone viewer in `dist/Canyon-Flight.html` and stereo audio in `dist/canyon.wav`. The viewer uses WebGL 2, starts muted and includes a time slider. Press **Space** to pause, **C** for the camera or **M** for sound.

With Chromium and FFmpeg installed, set CHROME to your Chromium executable if needed and use an empty frame directory for a new render.

```sh
FRAMES=dist/frames WIDTH=1024 FPS=24 node scripts/canyon-preview.mjs --render
ffmpeg -framerate 24 -i dist/frames/%04d.jpg -i dist/canyon.wav -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 224k -shortest dist/Canyon-Flight.mp4
```
