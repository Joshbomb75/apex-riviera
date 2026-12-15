# APEX · Riviera Grand Prix 4.6

Race through the streets of Port Azur, climb Col du Vent and slipstream down the long straight at Sirocco Park. Fly over a canyon or a glacier, then take a jet-powered car into orbit. Dive beneath Arctic ice at Borealis Sound. Seven original courses, playable offline.

**[Published build · Download APEX Riviera 4.5.0 for Windows x64](https://github.com/Joshbomb75/apex-riviera/releases/download/v4.5.0/Apex-Riviera-4.5.0-Windows-x64.zip)** · [Release notes and checksum](https://github.com/Joshbomb75/apex-riviera/releases/tag/v4.5.0)

Extract the **entire ZIP** into a fresh folder, then open **Apex Riviera.exe**. The Windows build is unsigned. GitHub’s source archives omit the executable.

[New music and photos](releases/4.2.0.md) · [Full controls](PLAY.txt) · [3.7 gallery](PLAYTEST.md) · [Cloud development](CLOUD.md)

[![Earthrise jet assembly on the studio turntable. Watch the 3.7 film.](media/full-motion/burn.jpg)](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/Transformations.mp4)

## Play the 4.6 development build

- **Home** shows your selected chassis and paint on the live grid. Use **Conditions** to see night rain, bright daylight or golden hour on a road circuit.
- **Race → Start** repeats your last standalone event. Press **Up** to browse the seven circuits, then **Enter / A** to choose one. **Right** on Start moves to **Race setup**. Use **Format** and **Conditions** in the picker to change the event before starting.
- **Series** holds Riviera Cup, Championship and World Tour. **Garage** holds chassis, livery and car setup.
- **Settings → Graphics** has five presets from Low to Ultra+. Open **Advanced** to tune individual effects. **Performance test** contains Quick sample, All seven, Road comparison and Circuit test.
- Try a low chase camera on the Canyon Flight ramp. Watch the lift gear beneath the wings, then switch to Earthrise or Borealis Sound and follow the two curved canopy shells up from the sides.
- **Read the race** in the same place on all seven circuits. Position, lap and the next cue sit at the upper left, timing at the upper right. The lower-left map follows you through turns, gates, recovery and replay. At Borealis Sound it distinguishes the overlapping channels by name and depth.
- **Sound & radio** controls the menu clicks through Master volume. Menus are music-free. Cinematics and optional replay music keep their own volume setting. Engineer updates appear as captions.
- **Earthrise** opens a pair of launch doors for the approaching field. **Sirocco Park** has new recessed windows, lit lobby floors and rooftop details.

[4.6 notes](releases/4.6.0.md) · [4.5 notes](releases/4.5.0.md) · [4.4 notes](releases/4.4.0.md) · [4.3 notes](releases/4.3.0.md) · [Build and test](#source-build)

## Features introduced in 4.2

- **Take a photograph.** Open Instant replay and press **F / RB** on any circuit. For a close-up on a special circuit, first cycle to Mechanism with **C / Y**. Photo mode keeps that framing. Orbit with the arrows or left stick, reset with **R / Y**, save a clean PNG with **Enter / A**, or return to paused replay with **Esc / B**.
- **Watch the steering wheel.** Shift up and down with the cockpit camera active. Look for fingers following each paddle and the small shift in the wheel when you ride one kerb.
- **Look beyond the road.** Watch for passing water taxis at Port Azur and the ice breaking off the glacier at Frostfjord.

- **Watch the roof close.** Switch to an external camera at Earthrise or Borealis Sound. The two seals roll up the sides of the cockpit and meet above the halo. They change from amber to blue on contact.
- **Follow a wing into its bay.** Try Canyon Flight or Frostfjord. Start a replay just after landing and slow it down to see the panels nest before the doors close.

- **Use your preferred controller.** Press a button on that pad in a menu. Select **Settings → Gamepad** to lock a device, match Xbox or Nintendo labels, see the sticks and test the motors. **A** selects and **B** goes back.
- **Keep control until final approach.** Set **Guidance** to **Direct**, then set **Approach** to **Assist**. Clear the last gate and ease the stick towards centre. The car helps you land, dock or resurface. A firm input overrides the correction on that axis. **Cues** leaves the whole manoeuvre to you. Assist has separate event times.
- **Listen in slow motion.** Pause after a launch, select **Instant replay** and press **A** or **Enter** twice. At quarter speed you can hear the latches engage as the wings move into place. Under **Settings → Sound & radio**, adjust the original score or opt into music during replays.

See the [3.2–3.7 release notes](ROADMAP.md#player-feedback-series) for what changed on the road, in the air, underwater and in orbit. The [Windows build checks](https://github.com/Joshbomb75/apex-riviera/actions/workflows/windows.yml) cover packaging and an extracted executable.

### Reproduce the checks and previews

See [the dedicated development setup](CLOUD.md). After installing the dependencies, set `CHROME` to a local Chromium executable if needed. Run `node tests/mechanical-clearance.mjs` to check the moving parts against the car meshes on an assisted run. The Windows workflow repeats this with `CHASSIS` set to 0, 1 and 2. Increase `SAMPLES` for a finer sweep. The check allows fixed joints and pin seats, and samples selected loads and control positions.

Run `node scripts/studio.mjs` to render the three mechanical sequences in `dist/studio`. The studio uses the same parts and poses as the game, with a separate turntable, cameras and lighting. Run `node scripts/export-music.mjs` to render the ten offline arrangements to stereo 24-bit WAV in `dist/soundtrack`.

## Earlier releases

**3.1.1** releases old graphics and race radio references when you switch circuits. Extract the ZIP into a new folder. The game reads your existing local save.

**3.1 · The refinement series** Select **Settings → Graphics → Performance test → All seven** to drive the full comparison from Graphics. Choose **Export CSV** to keep every sample, including the four special circuits’ sector times. **Last results** keeps your most recent road or comparison report until you quit.

Menus remember your place and ask before resetting controls or settings. Replays now share the same speeds, HUD switch and end-of-clip controls. Press **H** or **LB** to hide the overlay, **Enter** or **A** to cycle speeds, and **Space** or **X** to play again at the end.

This build includes the race fixes, seven circuit upgrades and driver refinements from 2.7 through 3.0. Existing records and championship progress carry over.

<details>
<summary>What changed in 2.7 through 3.0</summary>

**2.7 · Race fixes** Pit strategy now shows the next available stop or tells you when the window is closed. The crew checks for a car alongside even on a slow entry and for cars moving towards the exit lane.

Riviera Cup saves at the flag, before the finish film. A controller disconnect pauses play and a held button on reconnection cannot resume it. Road replays cut across recoveries without sliding through other cars. In standalone flight, orbital and diving events the clock and pause screen flag a recovery that rules out a record. World Tour points are unaffected.

**2.8 · Circuit craftsmanship** Drive towards the Ferris wheel at Port Azur in daylight. Look for branching pines, layered palm crowns, awnings, planters and the teak decks in the harbour. Climb Col du Vent past weathered viaducts and swaying gondolas. Textile sails stretch between copper arches above Sirocco Park.

The three road circuits have new fence edges and worn barrier panels. Nearby trees carry more geometry than distant ones. The timing lines, driving surface and saves are unchanged. Includes the 2.7 pit, recovery and Cup fixes.

**2.9 · Air, orbit and ice** Look down into the spray at Canyon Flight, then follow the broken ice and foaming water of Frostfjord. Earthrise gets rounder pinpricks of starlight, cloud shadows on Earth, station trusses and detailed jet collars.

Dive through a sheet of water in Borealis Sound. New rock ledges, gravel, wildlife, bubbles and rippling light fill the channel beneath the ice. The cockpit seal catches light as the canopy closes. The original gates, course times and records carry over.

**3.0 · From the driver’s seat** Turn into a slow corner with a stick or wheel. Steering stays consistent as speed falls and wheelspin eases away progressively. Press **T** to see which axle is running out of grip. Compatible controllers distinguish a light front warning from a deeper rear warning.

Look closely at the carbon weave, stitched trim and instrument lights. The driver’s hands turn with the wheel and the helmet picks up fine vibration under load. Listen for kerbs on the correct side, clutch engagement, rivals passing behind you and the cabin sound changing as the canopy seals.

</details>

**2.6 · Into the Abyss** Start with **Settings → Graphics → Preset → Ultra+**, then **Borealis Sound → Start event**. Choose Assisted and hold **W** or **RT**. Try the shallow Ice Slot first. On your next lap, tap **Q** between the splash and gate one to dive to 50 metres in the Current Channel. Switch to chase view with **C** to see the jets at work.

Waves reflect the station at the slipways. Foam follows the fractured edge of the ice and water washes across the canopy in both directions. Under the shelf, refracted light crosses the car and seabed. Fish scatter from approaching cars. Look for the humpbacks and the glowing jellyfish in the deep channel. Try **Conditions → Aurora** for a night run.

Depth changes buoyancy and cavitation. Drifting sideways increases drag, and a rival’s jet wake can unsettle the car. The pressure model also drives the sound and bubble trails.

This download includes the 2.2 lighting and materials, 2.3 road physics, 2.4 flight courses and 2.5 Earthrise overhaul. Your existing graphics preset is preserved. Run **Settings → Graphics → Performance test → All seven** to check your preferred settings. The 1440p 60 FPS target for Ultra+ still needs physical hardware testing.

![The 50-metre route under the ice in Borealis Sound](media/ultra/channel.jpg)

**2.5 · Beyond Earth** Select **Earthrise → Start event**. Use the cockpit to watch the sun break over Earth as you leave the station. The sky now combines a 6144 × 3072 relief map, city lights, weather casting shadows on the planet, ocean glints, aurora and the Milky Way. The 49-second lighting cycle deliberately compresses the orbit so the eclipse ends near launch.

Look for moving station equipment, orbital traffic, paired attitude jets and the changing exhaust. The cockpit seals against the vacuum, outside sounds fade and the steering wheel shows cabin pressure difference, jet activity, gates and docking information even with the HUD hidden.

In Direct, use short bursts to correct your flight path. Angular momentum takes time to arrest. Centre over the deck at or below 187 km/h and watch the magnets progressively take the load.

The terrain and city positions use public-domain [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) data bundled with the game. Clouds and illumination are simulated.

**2.4 · Into the Clouds** Choose **Canyon Flight → Circuit** to fly over the canyon or Frostfjord. Switch to chase view with **C** to see the wings flex under load, the control surfaces move and condensation stream off the tips. Hold **W** or **RT** in Assisted for a guided lap.

Two waterfalls feed the river between the sandstone walls. Look for soaring birds, shifting light and the bridge cables on the way back. Frostfjord adds fractured glacier faces, drifting sea ice, snow and glacial water under the aurora at night.

In Direct, watch for rising air and short rolling gusts. Fly through a cloud bank after the last gate, then level out in ground effect over the runway. Tyre smoke and skid sparks respond to touchdown and follow the replay clock.

![Canyon Flight banking through the first gate](media/ultra/canyon.jpg)

**2.3 · Driving dynamics** Try a dry road race and press **T** to monitor tyre loads and all four brake temperatures. Repeated heavy braking can make the discs glow and reduce stopping power. Switch ABS off in **Settings → Driving aids**, lock a front wheel and listen for the rhythmic thump. Fresh tyres remove the flat spot. The recovery key leaves wear and damage intact.

Steering now responds to tyre deformation, combined cornering and braking, ride height and the wake of the car ahead. The driver braces under load and the steering wheel responds to rack forces. High revs, gear changes and tyre scrub have new audio cues. Compatible wheels and gamepads transmit steering and tyre vibration.

Enable **Collision damage** in a road race to risk bent suspension as well as front-wing damage. Check the wheel and tyre display after a heavy side impact. A tyre stop corrects the alignment. Front-wing replacement is still optional. Flight, orbit and dive retain their own handling.

**2.2 · Light and materials** Select **Settings → Graphics → Preset → Ultra+**. Try sunny Port Azur first and watch the low sun filter through the palm crowns at Golden hour. Two overlapping sun shadow maps keep cockpit detail sharp while distant buildings cast longer shadows. Screen-space ambient occlusion and reflections add contact and reflected colour in the cockpit and on the road. Volumetric clouds, a new asphalt grain, tar repairs, tyre rubber and lacquer respond to the light.

Choose **Settings → Graphics → Performance test → All seven** from the main menu. The game runs three 20-second road samples and four complete five-car laps including launch, landing, docking and the dive. The report identifies the slowest transformation course section by frame p99. **Road comparison** keeps the original six road tests for comparison.

Ultra+ targets 60 FPS at 1440p. Performance depends on the driver, hardware and circuit. High uses the original default graphics budget. This is WebGL 2 with screen-space effects, so reflections use the existing environment and planar views when a screen ray misses.

**2.1 · Riviera World Tour** Choose **World Tour → Start round** for 21 laps across all seven circuits. Take on the same four rivals from sunny Port Azur to the Arctic finale. Each finish saves the standings and round results separately from the road championship. Choose Assisted or Direct for the special events.

A clean underwater run now leaves a ghost from the slipway to the merge. Compare your times at the split and merge to see whether the deep current paid off. Press **H** to hide the HUD and ghost together. Tour and standalone records stay separate.

To try the Arctic circuit right away, choose **Borealis Sound → Start event**. Hold **W** or **RT** in Assisted. After the waterjets deploy, tap **Q** underwater before the first gate to take the deeper route.

[Watch the five-car dive with sound](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Borealis-Sound.mp4) · [Watch the car transform](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/v1.9.0/media/Borealis-Transformation.mp4) · [Final round](media/tour-21.jpg) · [Tour results](media/champion-21.jpg) · [Playtest notes](PLAYTEST.md)

![The Ice Slot from the cockpit at 18 metres in the five-car race](media/arctic-cockpit-21.jpg)

[Tour calendar](media/calendar-21.jpg) · [Waterjets unfolding](media/arctic-extend-21.jpg) · [Underwater fork](media/arctic-fork-21.jpg) · [Surfacing in traffic](media/arctic-surface-21.jpg)

**2.0 · Arctic Grand Prix** Choose **Borealis Sound → Field → 5 cars** for the Arctic Grand Prix. Set **Distance** to three laps and **Conditions** to Aurora to race at night. Rivals react to traffic at the underwater fork. Watch for a car coming up from below as you merge.

The narrow **Ice Slot** protects a lead. Tap **Q** underwater before gate one in Assisted to take the **Current Channel**, where a following current helps you pass. The tyres pick up water on the exit ramp, so brake early before the hairpin.

![Borealis Sound under the aurora from the cockpit](media/aurora-20.jpg)

| Waterjets deployed | Current Channel at 50 m |
| --- | --- |
| ![Two routes under the ice](media/dive-20.jpg) | ![Looking through the pressure canopy](media/current-20.jpg) |

[Rejoining the pack](media/merge-20.jpg) · [Resurfacing at the station](media/surface-20.jpg)

**1.9 · First Dive** Select **Solo** in the Borealis Sound menu to practise. Hold **W** or **RT** for an assisted solo lap. Press **C** to see the car transform. The canopy seals, wheel fairings fold over the tyres, waterjets extend and the fins open as you enter the water.

Stay shallow for the mint **Ice Slot**. Tap **Q** underwater before the first gate for the deeper amber **Current Channel**. In Direct, dive at the first gate and use **E** to climb. Watch the depth and vertical speed on the wheel. **Test full lap** measures water entry, submerged driving, resurfacing and the coast road.

[Watch the nine-second transformation in the vehicle studio with game audio](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/v1.9.0/media/Borealis-Transformation.mp4)

![Ice Slot from the cockpit with depth and speed on the wheel](media/slot-19.jpg)

[Chase camera under the ice](media/borealis-19.jpg)

**1.8 · Damage and pit decisions** Switch on **Collision damage** in **Race weekend** or **Settings → Driving aids**. Contact can bend one or both endplates and reduce front grip at speed. Listen for the engineer’s estimate, then open **Esc → Pit strategy → Front wing**. A replacement adds four seconds to a tyre stop. Rivals make the same decision. The option starts off and time trials stay damage-free.

![Wing inspection and replacement choice in the pit strategy menu](media/repairs-18.jpg)

[The pit crew lifting the wing away in rain](media/wing-change-18.jpg)

**1.7 · Golden Hour** Select **Conditions → Golden hour** for a dry race that runs from afternoon into sunset. Watch the sunlight change on the buildings, bodywork and track. Sunny day remains available for fixed lighting.

In **Canyon Flight** or **Earthrise**, choose **Test full lap** to measure a complete five-car run. The report separates the launch, flight, landing or docking, and road sections. The shorter **Test flight** is still available. Both tests leave records alone.

![Braking for the Port Azur waterfront at sunset](media/golden-17.jpg)

[Port Azur chase view](media/sunset-17.jpg) · [Col du Vent](media/alpine-17.jpg) · [Sirocco Park](media/dunes-17.jpg)

**1.6 · Earthrise** Choose **Earthrise → Start event**. Leave **Assisted** on, hold **W** or **RT**, and keep steering and pitch neutral for a guided lap. Watch the canopy close, fly through three gates and match the rotating deck for magnetic capture. Press **C** to see the jets in chase view. In **Direct**, steer under power, coast between burns and brake for a 187 km/h approach. The **Test flight** option measures a five-car launch in any of the three flight events without touching records.

[Watch the launch and orbital turn with game audio](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/v1.6.0/media/Earthrise-16.mp4) · [View the cockpit](media/cockpit-16.jpg) · [Magnetic capture](media/capture-16.jpg) · [Playtest results](PLAYTEST.md)

![Jets firing as five cars depart the station](media/burn-16.jpg)

| Orbital turn | Docking approach |
| --- | --- |
| ![Race over Earth](media/earthrise-16.jpg) | ![The three gates lead back to the station](media/dock-16.jpg) |

### Direct flight

- The white chevron marks the nose. The mint circle shows your velocity. **A / D** aims the car. Hold **W** to turn under power, release to coast, and use **S** for reverse thrust.
- **E / Q** applies vertical thrust. Tap the opposite direction to arrest a climb or descent. A controller uses the left stick and triggers. Steering wheel paddles control vertical thrust.
- Follow the guidance through three gates, hold right through the bend and line up for capture. **R** retries a missed approach. **H** hides the overlay. The wheel itself shows the next gate and flight data.
- Press **Esc → Instant replay** to watch the transformation from four angles. Each event saves its own best times. [Full controls](PLAY.txt)

### Also in this build

**1.2 · Daylight and wing clarity** Wing lettering stays sharp as the panels swing out and pivot in flight. Temporal AA and shutter blur now follow each panel. High and Ultra pick up local colour on the bodywork, and all three road circuits gain softer skylight, shade and more varied dry asphalt. The six-run comparison now identifies the highest GPU p95 and shows render scale.

![Canyon wing comparison](media/wing-motion-12.jpg)

[Watch the quarter-speed comparison](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Wing-motion-16.mp4) showing 1.1 and 1.6. The stills above show deployment and flight. Top row 1.1, bottom row 1.2. [Port Azur](media/azur-12.jpg) · [Col du Vent](media/summit-12.jpg) · [Sirocco Park](media/dune-12.jpg)

**1.3 · Changing skies** Select **Race weekend → Race weather → Changing** for a dry start, a shower and a drying racing line. Try nine laps for a full tyre strategy. Follow the forecast and radio, press **X** or **D-pad right** to request the recommended set, or choose tyres in **Pause → Pit strategy**. Rivals evaluate their own stops. Changing races have separate timing from fixed-weather records.

**1.4 · Ghost laps and coaching** Choose **Time trial**, complete a clean lap, then press **Esc → Lap analysis**. Compare your last clean lap with the prior best by sector, turn or metre. Inspect speed, brake, throttle, steering and setup, or toggle the ghost and live delta. References are saved locally by circuit, conditions and chassis. Your original road records remain available.

[Open the lap comparison](media/lab-14.jpg) · [Daytime shower at Port Azur](media/shower-13.jpg)

**1.5 · Frostfjord and closer racing** Open **Canyon Flight → Circuit → Frostfjord**. The 4.72 km course takes you over glacial water through three offset gates and back across a curved viaduct. Gusts, the wake of a car ahead and wing contact affect both circuits. Watch the wind cue and leave room for your wing tips. Each course has its own event records.

![Over the ice at Frostfjord](media/fjord-15.jpg)

[Gate two from the cockpit](media/fjord-seat-15.jpg) · [Aurora over the grid](media/aurora-15.jpg) · [Ghost at Port Azur](media/ghost-14.jpg)

Use the [road-only 1.0 release](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.0.0) for comparison. Keep the two builds in separate folders.

![Canyon Flight in the playable 1.1 event](media/canyon-flight-11.jpg)

### Take your first flight

Select **Canyon Flight → Start event**. Hold **W** or **RT**. The wings extend on the way to the ramp. For the first lap leave **Assisted** on and keep steering and pitch neutral. Switch to **Direct** for full responsibility over your line, climb, landing and braking. Choose solo or four rivals, one or three laps, daylight or night rain. Switch **Circuit** to **Frostfjord** for the longer flight.

| Launch | Through the gates |
| --- | --- |
| ![Extending wings](media/canyon-launch-11.jpg) | ![Banking through the second gate](media/canyon-cockpit-11.jpg) |
| ![Night flight](media/canyon-rain-11.jpg) | ![Suspension bridge in the rain](media/canyon-bridge-11.jpg) |

- **A / D** or steering input banks the car. **E / Q** climbs or descends. On a gamepad pull the left stick back to climb and push forward to descend. Calibrated shift paddles also control pitch. The event uses automatic gears and the wheel motor stays off.
- **C** cycles cameras, **R** recovers and **Esc** pauses. Use **Instant replay** or **Watch replay** to see wing deployment from four angles. Replays keep up to five minutes.
- Both wing tips must fit through the rings. Align over the centreline and soften the descent before touching down. A recovery keeps the clock running and removes eligibility for a personal best. Flight times and settings have their own save.

### Road racing

![Cockpit at Port Azur in afternoon sun](media/port-azur-09.jpg)

**Road handling.** Cars take their angle into account when touching a wall or another car. Opponents anticipate slower traffic and leave room for passing. The recovery system waits for a clear spot. A revised timing and penalties system decides close finishes. Change fourteen driving controls in **Settings → Keyboard**, or turn on **Corner guide** in **Settings → Driving aids**. The guide displays approach distance, side and suggested speed for the next corner.

| Col du Vent | Sirocco Park |
| --- | --- |
| ![Alpine daylight](media/summit-day.jpg) | ![Desert daylight](media/dune-day.jpg) |
| ![Alpine night rain](media/summit-night.jpg) | ![Desert night rain](media/dune-night.jpg) |

[Compare daylight in 0.8 and 1.1](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Riviera-11-Daylight.zip) · [1.2–1.6 release history](ROADMAP.md#release-sequence) · [Earthrise design and testing](ROADMAP.md#16-earthrise)

Extract the comparison ZIP and open the HTML file. Drag the divider across each cockpit or chase view to compare the same corner in the two releases. It runs offline. The two directories passed to `node scripts/daylight.mjs BEFORE AFTER` should contain the three circuits' cockpit and chase JPEGs produced by `WIDTH=1280 VENUES=azur,summit,dune npm run test:landscapes` in the respective checkouts.

**Compare the three circuits.** Choose **Settings → Graphics → Performance test → Road comparison**. Allow about three minutes. The game runs each circuit from the cockpit in daylight and in night rain at your current graphics settings. The report compares average FPS, 1% lows, GPU p95 when available, frame p99 and hitches. Esc cancels and restores the original conditions. A resize restarts the series.

[Download the 0.7 and 0.8 comparison viewer](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Riviera-08-Circuit-Comparison.zip). Extract the ZIP and open the HTML file in a browser. Drag the divider or use the arrow keys. All eight pairs of screenshots were captured from matched positions with the same car, weather, camera and Ultra preset. This offline viewer uses stills and requires no game installation.

### Play on Windows

1. Download the Windows ZIP above. GitHub’s green **Code** button downloads the source files, which omit the executable.
2. Right-click the ZIP in File Explorer and choose **Extract All**. Use a new folder.
3. Open **Apex Riviera.exe** in the extracted folder. If extensions are hidden, look for **Apex Riviera** with type **Application**. Keep the other files next to it.

The app is unsigned. Windows may display a publisher warning. No separate installation or developer tools are needed.

Use **W A S D** or a standard gamepad to drive. Press **C** to change cameras, **T** for tyre data and **Esc** to pause. See [PLAY.txt](PLAY.txt) for all controls and [PLAN.md](PLAN.md) for simulation details, limitations and testing goals.

### Championship

Choose **Series → Championship → Start season → Race weekend**. The default six-round calendar visits each road circuit in daylight and again in night rain. Choose a three-round calendar for a shorter season. Each race runs for three or nine laps.

- Practice freely, try a single flying qualifying lap or start at the back. A qualifying retry replaces the previous attempt, even if you invalidate the new lap.
- **Live title** shows your projected championship rank and points from the current running order. Your result saves at the flag, before the finish film.
- Review the grid, final order, times, pit stops and penalties in **Round results**. **Standings** tracks points, wins, podiums and poles. If you leave a race early you can restart that weekend's race from the saved grid.
- **Riviera Cup** remains a separate sprint series. The current build shares road progress with versions from 0.8 onward. First launch reads your previous preferences, wheel calibration, Cup results, standalone qualifying grids and lap records when available. Keep 0.7 in a separate folder if you want to return to it.

![The six-round mixed-weather calendar](media/championship-08.jpg)

### Steering wheels

In **Settings → Steering wheel** choose **DirectInput** and select **Calibrate**. Cycle both pedals once and release them before capturing neutral. Check the live meters before leaving this screen. For paddle shifts, set **Driving aids → Gearbox → Manual**. Use one device for the wheel and pedals. A shared pedal axis and reversed sensors are supported.

Start with feedback off. If your Windows wheel supports constant force on the steering axis, secure it and start at 2.5% with a low driver setting. The command limit is 10% of nominal force. Pause if the motor pulls the wrong way. See [PLAY.txt](PLAY.txt) for setup and precautions. Gamepad API is an input-only fallback for non-standard controllers. Individual hardware and driver compatibility still need real-device testing.

### Original Canyon Flight concept

[Watch the animated wing deployment](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.mp4) or [download the standalone 3D viewer](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.html). These early previews follow a scripted path. The playable 1.1 event uses the flight model and driver inputs. See the [roadmap](ROADMAP.md).

### Race and Garage

Open **Race** to preview each layout. Select a course and choose **Race setup** for format, weather and guidance where available. **Garage** changes your chassis and paint across the game.

| Special course | Distance | Gates | First drive |
| --- | --- | --- | --- |
| Canyon Flight | 3.61 km | 2 | Chase view for the first wing deployment |
| Frostfjord | 4.72 km | 3 | Sunny day for the glacier and viaduct |
| Earthrise | 4.03 km | 3 | Cockpit for jet alignment on the dock |
| Borealis Sound | 4.37 km | 3 | Aurora for the reflections as you resurface |

Select a road venue and choose **Start**. In **Series → Riviera Cup**, sprint through all three road circuits for points. The game saves the standings after each round.

| Venue | Distance | Turns | First drive |
| --- | --- | --- | --- |
| Port Azur | 2.81 km | 12 | Balanced AX-27 in Night rain |
| Col du Vent | 4.60 km | 13 | Higher-downforce RX-8 Manta in Sunny day |
| Sirocco Park | 5.96 km | 15 | Low-drag VX-12 Kestrel in Sunny day |

At Col du Vent, look for the red train crossing the viaduct below the gondolas and the glacial peaks. At Sirocco Park, drive through the illuminated arches toward the new terraced resort. See the [circuit graphics roadmap](ROADMAP.md#circuit-graphics) for the details.

![Driving toward the Sirocco resort in the rain](media/sirocco-park-08.jpg)

### Race weekend

In **Race → Race setup → Race weekend** on any road circuit, take practice laps, set a flying qualifying lap against six reference times, then race for three or nine laps. Choose a dry compound, use **Shift** or **RB** to deploy energy, and press **X** or **D-pad right** to ask for a stop. **Pause → Pit strategy** changes the next set of tyres. Pits are automated after the entry point. The results include time penalties.

### Try the new driving model

- Start in Night rain. Follow a car and watch the wake and water readings with **T**. Follow the tyre tracks through standing water as rain eases. Your tyres heat up, wear and displace water at the contact patches.
- In Settings, try **Camera & seat → Perspective → Helmet**. Press **V** to pull a visor tear-off. Watch for engineer captions or turn them off in **Sound & radio**.
- Try manual gears in **Driving aids**. Press **Q / E** or **B / A** to shift down / up. Watch the wheel for shift lights, tyre temperatures and the remaining tread. Use **Car setup** to change brake bias, wings, pressure and springs.
- The High preset adds temporal anti-aliasing and higher detail for shadows, reflections and mirrors. Run **Settings → Graphics → Performance test** in the same weather and camera view to compare versions.

### Source history

The earlier game snapshots are tagged [v0.1.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.1.0), [v0.2.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.2.0), [v0.3.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.3.0), [v0.4.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.4.0), [v0.5.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.5.0), [v0.6.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.6.0) and [v0.7.0](https://github.com/Joshbomb75/apex-riviera/tree/v0.7.0).

### Source build

Use Node.js 24 and npm. The Windows packaging step uses the command line tools zip, unzip and the MinGW-w64 x64 C++ compiler on Linux or WSL. On Ubuntu install the package `g++-mingw-w64-x86-64-posix`. Set MINGW_CXX to override the compiler executable. No external model or texture downloads are required. The game creates its tracks, vehicles and audio locally and includes the Earth data in the source tree.

```sh
npm ci
npm test
npm run build
```

After building, run `npm run test:menu` and `npm run test:hud` in Chromium. The menu checks verify layout, weather images, saved selections and controller input. The live check uses the built HTML and WebGL to compare visible pixels around the car across time, conditions and Garage changes. Review the captures in `dist/menu-live`. The separate layout checks in `dist/menu` stub the road renderer so the live area there will be blank. For a matched 4.2 run, set `LEGACY=1 HTML=/path/to/4.2.html OUT=dist/menu-reference` when running `node tests/menu-live.mjs`.

Open dist/index.html in a WebGL 2 browser to play locally. On systems with Chromium installed, set CHROME to the browser executable path and run npm run test:play for an optional headless software-rendering test. This can take several minutes. The default browser executable is /usr/bin/chromium. Run npm run test:render for deterministic race, camera and quality checks and JPEG output under /tmp/.

`npm test` covers driving physics, race timing, recording, suspension, head movement, visor simulation, gamepad feedback, profile scaling and benchmark measurements. Set WIDTH=1600 for larger render captures. Run `node tests/paddock.mjs` after building to check the selector, live car changes, session flow, pit stops and venue switching in Chromium. Run `npm run test:wheel` after building for simulated device, menu and disconnect tests. Run `npm run test:season` to drive the real season menus and sessions in Chromium with rendering stubbed out. Run `npm run test:landscapes` for WebGL captures under dist/views including both weather settings, motion and low quality. Use `npm run test:flight` for the full event and control flow with a simulated clock and `npm run test:canyon` for WebGL views including wet flight and replays. Set `COURSE=fjord` to repeat the camera tests on the ice course. Run `node tests/orbit-views.mjs` for the orbital camera sweep, `node tests/orbit-audio.mjs` for audio, and `node tests/driver-views.mjs` after building to play through the HUD and menus with real WebGL and a controlled clock. These tests do not measure RTX 5060 performance.

The coastline mask, shaded relief and city locations in `src/orbit/` use public-domain [Natural Earth](https://www.naturalearthdata.com/) data. The atmosphere, clouds, weather and star field are generated locally.

Use `PROFILE=8` with the landscape, canyon, orbit or dive capture scripts to select Ultra+. `node tests/transport-play.mjs` checks screen-space lighting against a controlled WebGL scene. To build an offline comparison, pass `node scripts/gallery22.mjs manifest.json comparison.html` a JSON array of entries with `name`, `location`, `caption`, `before`, `after` and `afterVersion`. The two image fields are JPEG paths relative to the manifest.

### Windows packaging

Place the official Electron 45.7.0 x64 runtime archive in runtime/ beside SHASUMS256.txt from this source archive. The packaging script checks SHA-256 before use.

```sh
curl -fL https://github.com/electron/electron/releases/download/v45.7.0/electron-v45.7.0-win32-x64.zip -o runtime/electron-v45.7.0-win32-x64.zip
npm run package
unzip -tq Apex-Riviera-4.6.0-Windows-x64.zip
```

The portable build uses an unmodified runtime executable with a new filename. The game itself is unsigned. The Linux desktop and benchmark smoke tests in tests/ are optional. They expect the matching Electron Linux x64 archive extracted under runtime/linux/ and the unpacked app directory from npm run package.

```sh
node tests/desktop.mjs
node tests/benchmark.mjs
```

On release tags, GitHub Actions packages the game, checks the archive, then launches the extracted executable on a Windows runner using software rendering. You can also extract the Windows ZIP to windows-check and run `node tests/windows.mjs` there from the project root on Windows.

### Where to make changes

- src/circuits.js defines the route polygons and road elevations. src/landscapes.js builds alpine and desert settings. src/paddock.js surveys the routes for the selector.
- src/highlands.js and src/vegetation.js handle terrain materials, cast shadows and planting. src/alpine.js and src/sirocco.js add venue landmarks.
- src/championship.js handles the calendar, scoring and save validation. src/seasonMenu.js displays the calendar, standings and round archive.
- src/constructor.js holds the chassis, body and livery options.
- src/physics.js, src/tyres.js, src/compound.js and src/transmission.js implement the driving model, traffic and contact logic. src/suspension.js handles ride and helmet movement. src/feedback.js provides gamepad vibration and tyre telemetry.
- src/session.js, src/stewards.js and src/weekend.js handle sessions, pit service, track limits and race classification. src/racecraft.js handles driving styles, overtaking, DRS and energy use.
- src/graphics.js handles rendering, lighting and cameras. src/profile.js sets pixel budgets and graphics presets.
- src/film.js stores the last 30 seconds and provides director camera paths. src/finish.js generates the celebration.
- src/reflection.js, src/wetroad.js, src/rain.js, src/visor.js and src/optics.js handle road reflections, precipitation, spray, visor water, tone mapping and speed blur.
- src/track.js and src/scenery.js create the circuit and surroundings. src/surface.js tracks water and rubber. src/temporal.js handles motion vectors and temporal filtering.
- src/car.js and src/wheel.js build the car, driver and instruments.
- src/audio.js synthesizes sounds using Web Audio. src/engineer.js selects timed captions. src/coastal.js supplies the new themes and reprises.
- src/main.js and src/raceMenu.js handle navigation and race selection. src/raceMap.js shares course geometry with the picker. src/hud.js and src/eventHud.js use src/raceHud.css for the race display.
- src/benchmark.js and src/report.js drive the automatic performance test and present the results.
- src/drivingWheel.js and src/wheelInput.js handle wheel setup and input. native/wheel.cpp reads DirectInput and sends bounded effects. wheel-bridge.cjs and preload.cjs connect it to the game.
- desktop.cjs is the Electron main process. The renderer is sandboxed with Node integration disabled. A hash-based content security policy protects the bundled script.
