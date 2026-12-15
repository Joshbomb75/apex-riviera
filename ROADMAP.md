# APEX Riviera roadmap

## Proposed releases after 4.2

The goal is to learn the game once. Pick any of the seven circuits from the same screen, find the next turn or gate in the same place, and get back to the last race quickly. The versions below are proposals. Keep 3.7 and 4.2 available separately.

### 4.3 · One way to start a race

**Home** offers **Race**, **Series**, **Garage** and **Settings**. Keep Quit in the desktop footer. Show saved season progress on the Series row. Keep the four destinations stable as progress changes.

| Destination | What the player finds |
| --- | --- |
| Race | One seven-circuit picker with the last race selected and Start in focus. Press Race, then Start to repeat it. Browse the cards without loading each circuit. |
| Series | Riviera Cup, Championship and World Tour, including their saved progress. |
| Garage | Chassis, livery and setup, with a shortcut back to the selected race. |
| Settings | Controls, driving aids, camera, sound, graphics and performance tests. |

- Reuse the existing **Circuit & car** picker. Keep Canyon Flight and Frostfjord separate in that list and remove the circuit-specific Home buttons. Replace the two different confirmation paths with one Start action. Show Grand Prix, Time trial and Race weekend on road circuits. On the other four, offer a race or solo run with the applicable field, distance, conditions, guidance and approach options. Keep each mode's records and rules intact.
- Give the selected course one clear picture, its outline, distance, conditions and best time. Use a consistent type scale and text-safe area. Review all seven crops at small and ultrawide sizes. Recapture outdated cars and scenery with the current builds. Back returns to the same row. Browsing never replaces the saved race.
- Start with Low, Medium, High, Ultra and Ultra+. Put individual effects under Advanced. Map old preset IDs and individual overrides before retiring labels. Move **Quick sample**, **All seven**, focused retests, last results and CSV export into **Settings → Graphics → Performance test**. Keep the road comparison available there until its wet and dry coverage is accounted for. Audit old hints, shortcuts, screenshots and controls documentation too.
- **Wing clarity is the first visual fix.** Film the underside of the wings at quarter, half and full extension on Canyon Flight and Frostfjord. Compare the same frames paused and moving, switching temporal AA and shutter blur independently. Inspect the exposed lift rams, rails and moving flaps for missing motion tracking. If still frames are soft, check filtering and lighting. Keep background motion intact.
- Include the split-bubble canopy and shader preparation from the preview after the cockpit and transition checks. Try two short musical arrangements early so the menu design and soundtrack can develop together.

**Ready when** a new player can launch any circuit without knowing its discipline, repeat the last race in two confirmations, and back out without losing a save or focus. Check keyboard, controller and wheel navigation, old graphics saves, wing close-ups and matched Ultra+ runs. Compare first and repeat launches at 1440p, including the worst frame and count over 33.3 ms at water entry and on the launch deck.

### 4.4 · One race display on all seven circuits

| Position | Always in the same place |
| --- | --- |
| Upper left | Position and lap, or solo status |
| Beside the lap display | One priority cue for the next corner, gate, approach or flag. Keep the centre clear for the track. |
| Upper right | Timing and relevant delta |
| Lower left | Fixed-orientation mini-map, start line, player arrow and rival dots |
| Lower right | Speed and gear, with compact altitude, drift or depth details when relevant. Avoid duplicating cockpit instruments. |

Build one map renderer from the course samples already used for the picker. Cache the outline and update positions at the road HUD's existing 30 Hz. Highlight the airborne, orbital or underwater stretch and mark its gates. Show landing and docking points. Borealis Sound's channels overlap from above, so label **Shallow** or **Deep** and show depth through the split and merge. Keep steering cues clear of the driving line.

**Ready when** all seven maps agree with the picker, lap line and car positions through recovery and replay seeks. Check both dive channels, solo and full grids, cockpit and chase views, HUD off and clean photo exports. Compare 800 × 540, 1080p, 1440p and ultrawide captures for clipping, legibility and frame pacing.

### 4.5 · Music, radio and circuit character

- Compare two equal-volume versions of the same hook against the new menu and a replay. One uses warm bass, live-sounding drums and wide synths. The other uses an upbeat arcade rhythm and a short, bright chip-synth melody. Choose by listening through several menu loops, then apply the chosen sound to the main theme, results and replay transitions. Preserve saved favourites, shuffle, volume and mute. Keep driving audio clear.
- Default Grand Prix engineer messages to captions with an Off option. Only bring speech back if natural, well-timed recordings pass a listening test over engine noise. Verify that tyre, weather and damage information stays available without speech.
- Open a large Earthrise spaceport door ahead of the fastest approaching car. Keep it clear for the field, recovery and replay. Give Sirocco Park towers depth with recessed windows, lit floors and detailed roofs, using simpler distant models.

**Ready when** the theme loops without an obvious seam, race cues remain audible, the door never blocks a car or gate, and the skyline holds up in motion without new frame spikes. If scenery needs longer, ship the sound changes independently.

## Engineering & Atmosphere

The [4.2 Windows release](releases/4.2.0.md) combines five development milestones. The [3.7 build](https://github.com/Joshbomb75/apex-riviera/releases/tag/v3.7.0) remains available separately.

| Milestone | What to inspect |
| --- | --- |
| 3.8 · Pressure Shell | Check the front, roof and aft window on Earthrise and Borealis Sound. The pins seat before the lock lights turn blue. |
| 3.9 · Mechanical Detail | Use quarter speed while the hydraulic rams, service hoses and locking rings move. |
| 4.0 · Behind the Wheel | Shift in cockpit view, feel the kerbs on a dual-rumble pad and look at the wheel lamps under slip. |
| 4.1 · Living Environments | Look for track crews, harbour traffic, moving ice, seals and drifting station components. |
| 4.2 · Soundtrack & Photography | Save a photo in Instant replay. Select Shuffle or build a Favourites collection in Sound & radio. |

## Player feedback series

| Version | Focus | What to try |
| --- | --- | --- |
| [3.2](releases/3.2.0.md) | Mechanical transformations | Watch a launch in chase view, then replay it at quarter speed to see each mechanism lock. |
| [3.3](releases/3.3.0.md) | Driver controls | Try Direct with Approach set to Assist at Borealis Sound. Clear the last gate, ease off the stick and let the fins guide you up the slipway. |
| [3.4](releases/3.4.0.md) | Borealis Sound | Choose Aurora, start in cockpit view, then switch to chase on the slipway to see the wakes fan out behind the field. |
| [3.5](releases/3.5.0.md) | Long views | Watch the shadows on the Port Azur straight, then approach the end of the Canyon bridge in cockpit view. On Earthrise, follow the illuminated rails into the final braking zone. |
| [3.6](releases/3.6.0.md) | Night Ferry | Open Settings → Sound & radio to adjust Music volume and Replay music. Start a replay, press A to change speed and use the D-pad to seek. |
| [3.7](releases/3.7.0.md) | Full Motion | Open Settings → Sound & radio → Menu track to play all four songs or repeat a favourite. Try a launch and a return in Instant replay at quarter speed. |
<!-- guide -->

## Refinement series

Start with [3.1.1 for Windows](https://github.com/Joshbomb75/apex-riviera/releases/tag/v3.1.1) for the full series. These builds keep your existing local records, championship saves and graphics preset.

| Version | Focus | What to try |
| --- | --- | --- |
| [2.7](releases/2.7.0.md) | Race fixes | Request a late stop, recover in a replay, reconnect a gamepad and check the Cup standings after a finish. |
| [2.8](releases/2.8.0.md) | Road circuits | Follow the fence line past the marina at Port Azur, look up at the gondolas on Col du Vent and pass under the sails at Sirocco Park. |
| [2.9](releases/2.9.0.md) | Air, orbit and ice | Cross the waterfalls and frozen fjord, check the station trusses on approach and follow the light across the deep channel. |
| [3.0](releases/3.0.0.md) | Driving | Ease the stick into a hairpin. Check front and rear grip with **T**. Listen to an inside kerb, a car behind and the pressure seal closing. |
| [3.1](releases/3.1.0.md) | Everyday use | Jump straight into **Performance test → All seven**, export the results and try quarter-speed replay with the HUD off. |

[Patch 3.1.1](releases/3.1.1.md) fixes memory retention when moving between circuits.

At 2560 × 1440 with a 60 FPS target, look for a 1% low of at least 55 FPS, a GPU p95 below 14 ms and no frames over 33.3 ms. The older measurements below predate the new geometry and lighting. The seven-circuit CSV includes section timings to help isolate a slow stretch.

## Graphics and simulation

All five milestones are included in **2.6**. The same offline game and save files work across the series. See the [in-game views and playtest notes](PLAYTEST.md) or browse the [release list](https://github.com/Joshbomb75/apex-riviera/releases).

| Version | Focus | What to try |
| --- | --- | --- |
| 2.2 | Light and materials | Compare sunny Port Azur on Ultra and Ultra+. Look at the edge of the shadow under a rival and the asphalt in a low sun. Run the new seven-course comparison. |
| 2.3 | Driving dynamics | Brake hard with ABS off, feel a locking wheel and try another lap with warm brakes. Check the tyres and steering after a hit. |
| 2.4 | Into the Clouds | Deploy over the canyon, fly through mist, then try the glacial route in crosswind. Watch the wings under load and replay the landing. |
| 2.5 | Beyond Earth | Watch the planet turn beneath the station, coast between orbital gates and use small thrust corrections to line up for capture. |
| 2.6 | Into the Abyss | Compare the shallow and deep channels under the ice. Follow a rival through the wake and watch the light change on resurfacing. |

The RTX 5060 development targets are 120 FPS at 1080p on Performance, 90 FPS at 1440p on Balanced, 60 FPS at 1440p on High, Ultra and Ultra+, and 45–60 FPS at 1440p on Cinematic. The 1.1 comparison below predates these changes. Collect new timings on the target hardware before judging the headroom.

## Previous milestones from 1.7 through 2.1

The five milestones below are included in 2.1. See the [driving checks and release downloads](PLAYTEST.md) for results. The diagram shows the original concept for the seventh circuit. In the game, amber beacons mark the deep route.

### 1.7 · Golden hour

Race from late afternoon into sunset on all three road circuits. Long shadows creep across braking zones, clouds move through the reflections and your view adjusts as the car emerges from deep shade. Keep fixed lighting available for comparable time trials.

**Driving check.** Repeat the run down the Port Azur pit straight into turn one at noon and sunset. Check that the braking boards, rival silhouettes and wheel display stay legible through the transition. Add a full-lap benchmark alongside the launch test so we can measure landings in rain and Earthrise docking separately.

### 1.8 · Damage and pit decisions

Make front-wing damage optional in road races. A clipped endplate costs front grip in fast corners. Feel the car run wide, hear the engineer estimate the time lost per lap and decide whether to stop now or combine a replacement with the next tyre change. Rivals face the same choice.

**Driving check.** Run the same nine-lap forecast with early and late contact. Compare staying out, repairing immediately and waiting for rain tyres. Verify that fitting a fresh wing restores turn-in with the same tyres and setup.

### 1.9 · First dive

Try a solo run from the research station down a flooded slipway. The canopy locks, fairings fold over the wheels and twin waterjets slide out of the sidepods. Fins deploy as the tyres lift off. Stay in the cockpit for the entire transition or watch the mechanism in chase view and replay.

![Side view of Borealis Sound showing the shallow Ice Slot, the deeper Current Channel and three stages of the car’s transformation](media/borealis-sound.svg)

Keep the same steering, throttle and brake controls. In **Assisted**, the car follows the depth profile. In **Direct**, use E/Q, the stick or calibrated paddles to climb and dive. Water drag slows a coasting car, gentle buoyancy pulls it towards the surface and a trail of bubbles reveals the current. The wheel shows depth and vertical speed with the HUD off.

**Driving check.** Enter slowly, at racing speed and off-centre. Test both control modes through resurfacing on keyboard, gamepad and wheel. Compare moving panels against still frames using the [wing clarity test](PLAYTEST.md#canyon-wing-clarity). Check for steering jumps when the tyres regain contact.

### 2.0 · Borealis Sound Grand Prix

Race four rivals past the glowing windows of an Arctic research station, in polar daylight or under the aurora. As the car submerges, tyre noise gives way to the hum of the jets. Light filters through cracks in the ice. Watch the car ahead before choosing a line.

- **Ice Slot** is short, shallow and narrow. Lead into the gap and defend it.
- **Current Channel** takes a deeper arc. Catch a following current and pull alongside before the routes merge.

The water streams off the canopy on the climb back to shore. The fins and jets retract, the wheels uncover and wet tyres make the first hairpin a second chance to pass.

**Driving check.** Run three laps in traffic on each line. Compare clear-water and blocked runs so the best choice depends on the rival ahead. Check merge priority, recovery on both sides of the waterline and visibility of the first braking board through spray.

### 2.1 · Riviera World Tour

Start a separate seven-round championship across Port Azur, Col du Vent, Sirocco Park, Canyon Flight, Frostfjord, Earthrise and Borealis Sound. Keep the same five drivers and points table throughout. Save standings after every round. Compare ghost times at the underwater split and merge to see where a pass paid off.

**Driving check.** Quit and resume after each round, then compare the final table with an uninterrupted tour. Check ties and restarts. Protect existing road seasons and keep Assisted and Direct records separate.

### Performance targets

The [six-run baseline](#six-run-baseline) covers the 1.1 road circuits. The heaviest sample was sunny Port Azur at 10.2 ms GPU p95. The 60 FPS cap limits what we can infer about spare capacity. The new events still need hardware measurements.

On an RTX 5060 at 2560 × 1440, Ultra, cockpit, record the render scale and hold it constant across three runs. Aim for **60 FPS**, **1% lows above 55 FPS**, **GPU p95 below 14 ms** where available and **zero frames over 33.3 ms** per sample. Report entry, underwater traffic and resurfacing separately. If a segment runs long, scale reflections, light shafts and bubbles first. Preserve cockpit clarity, route cues and physics.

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

### 1.2 daylight checks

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

**Playable from the main menu.** Start on the launch deck in cockpit view, seal the canopy and complete the 4.03 km lap via three orbital gates and the banked station road. [See the launch](media/burn-16.jpg) and [the approach](media/dock-16.jpg). The original concept and driving checks follow.

![Earthrise concept map. A station road links the launch and recovery decks. A zero-g route through three gates crosses open space above Earth.](media/earthrise-concept.svg)

1. **Station run.** Start on the inner road of a rotating station. Use the banked curve to build speed. Light strips on the approach mark the point where the car begins to transform.
2. **Seal and launch.** Transparent panels unfold from the cockpit sides and latch over the halo. Twin propulsion jets swing out of the sidepods and smaller thrusters open at the corners. Give the driver a clear view of the next gate as the tyres leave the deck. Preserve the car's velocity through release.
3. **Zero-g sector.** Coast with the jets off. Turning the nose changes where the car points. Firing the jets changes where it travels. Show both directions on the canopy so the driver can line up a burn, drift past the station's solar arrays and brake for the return. Offer optional drift correction. Keep Earth and the stars visible in peripheral vision. Fade tyre and wind noise into cabin vibration, thruster pulses and docking tones.
4. **Dock and rejoin.** Match the moving deck's direction and speed using reverse thrust and alignment lights. Let the suspension take the load before the jets retract and the canopy folds away. Carry the race clock through the transition and offer a safe retry after a missed approach.

**First playable check.** Complete an uninterrupted lap from the cockpit with assistance on and off. Test a side-by-side launch, missed gate and off-centre docking. In chase view and replay, check that both the player's car and rivals transform without clipping. Verify steering, thrust and braking on keyboard, gamepad and wheel. Keep orbital times separate from Canyon Flight and the road championship.

## Earlier releases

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
