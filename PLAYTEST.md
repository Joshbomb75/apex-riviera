# APEX Riviera playtest archive · 3.7 and earlier

[Current Windows download and instructions](README.md) · [All releases](https://github.com/Joshbomb75/apex-riviera/releases)

[3.7 Windows x64 game](https://github.com/Joshbomb75/apex-riviera/releases/download/v3.7.0/Apex-Riviera-3.7.0-Windows-x64.zip) · [Release notes and checksum](https://github.com/Joshbomb75/apex-riviera/releases/tag/v3.7.0) · [3.7 controls](https://github.com/Joshbomb75/apex-riviera/blob/v3.7.0/PLAY.txt)

## 3.7 in motion

[**Watch Full Motion** · 0:25 · MP4](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/Transformations.mp4) · [**Hear the full drop** · 2:58 · MP3](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/05-Night-Ferry-Extended-Medley.mp3)

The film shows the game’s actual moving parts on a studio turntable, with close-up cameras, dedicated lighting and slower pump rotation. **Redline Relay** plays its final sixteen bars. Click any photo to see the full frame.

| 0:00 · Canyon Flight | | |
| --- | --- | --- |
| [![Open wing bay](media/full-motion/bay.jpg)](media/full-motion/bay.jpg) | [![Wing rolling out of its carriage](media/full-motion/unfold.jpg)](media/full-motion/unfold.jpg) | [![Wings at full span](media/full-motion/span.jpg)](media/full-motion/span.jpg) |
| **0:08 · Earthrise** | | |
| [![Pressure canopy over the driver](media/full-motion/seal.jpg)](media/full-motion/seal.jpg) | [![Paired scissor links carrying the jet](media/full-motion/scissors.jpg)](media/full-motion/scissors.jpg) | [![Thrusters firing](media/full-motion/burn.jpg)](media/full-motion/burn.jpg) |
| **0:16 · Borealis Sound** | | |
| [![Front wheel shutter closing](media/full-motion/shutter.jpg)](media/full-motion/shutter.jpg) | [![Pump sitting inside the open bay](media/full-motion/pump.jpg)](media/full-motion/pump.jpg) | [![Deployed waterjet and fin](media/full-motion/fin.jpg)](media/full-motion/fin.jpg) |

Try **Settings → Sound & radio → Menu track**. Leave **Playlist** selected to hear all four songs or switch to a favourite. Look for the title above the volume controls. Leave the menu for a race and come back to hear where you left off.

For a close look at the mechanisms, start a special event, drive past the launch and choose **Pause → Instant replay**. Select quarter speed. Scrub back across the launch, then let it play. At Earthrise and Borealis Sound, follow the two light strips from the side rails to the centre of the roof. On the flight circuits, watch the wing doors clear the carriage before it extends.

### Soundtrack

The 3.6 preview stopped eleven seconds into the replay arrangement. The **extended medley** keeps that arrangement going for all 48 seconds, then brings back the main theme for a final chorus and a closing chord. The first four tracks below play in the game. The medley is a bonus recording for this page.

| Stereo MP3 | Time | Listen for |
| --- | ---: | --- |
| [Night Ferry](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/01-Night-Ferry.mp3) | 2:18 | The original opening, a half-time bridge and a new melody over the returning theme |
| [Coastline Radio](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/02-Coastline-Radio.mp3) | 2:21 | Clavinet on the left, a picked answer on the right and a swinging backbeat |
| [Polar Signal](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/03-Polar-Signal.mp3) | 2:31 | Bells, strings and felt piano trading a rising phrase |
| [Redline Relay](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/04-Redline-Relay.mp3) | 2:16 | A 172 BPM break, a pause for solo keys and one last sprint |
| [Night Ferry · Extended Medley](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/full-motion/05-Night-Ferry-Extended-Medley.mp3) | 2:58 | The menu, circuit browser, garage, introduction, results and replay themes in one take |

### On the circuits

These are 1600 × 900 captures from the game on Ultra+. The studio lights are off.

| Canyon Flight | Frostfjord |
| --- | --- |
| [![Banking by the waterfall](media/full-motion/canyon.jpg)](media/full-motion/canyon.jpg) | [![Crossing the glacier gate](media/full-motion/frostfjord.jpg)](media/full-motion/frostfjord.jpg) |
| **Earthrise** | **Borealis Sound** |
| [![Racing over the night side of Earth](media/full-motion/earthrise.jpg)](media/full-motion/earthrise.jpg) | [![Submerged at the ice slot](media/full-motion/borealis.jpg)](media/full-motion/borealis.jpg) |
| [![Cockpit under the orbital canopy](media/full-motion/earthrise-cockpit.jpg)](media/full-motion/earthrise-cockpit.jpg) | [![Cockpit beneath the ice](media/full-motion/borealis-cockpit.jpg)](media/full-motion/borealis-cockpit.jpg) |

### 3.7 checks

All 357 automated tests passed. A separate browser test checked menu navigation with two simulated controllers and matched the four on-screen titles to the playing songs. The [Windows build](https://github.com/Joshbomb75/apex-riviera/actions/runs/49426387116) checks 1,419 poses across three chassis during deployment, retraction, steering and suspension travel. A second local run with `SAMPLES=800` checked 9,819 poses and 129,557,244 candidate triangle pairs. Neither run found an unexpected intersection among the parts checked.

The clearance tests allow intentional contact at joints and bearings. They sample specific positions and loads, so a brief crossing elsewhere is still possible. The captures use software rendering. They do not measure frame rates on an RTX 5060.

## 3.6 on the starting grid

[Watch the 18-second transformation film](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/night-ferry/Transformations.mp4) · [Listen to Night Ferry](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/night-ferry/Night-Ferry.mp3) · [Changes by version](ROADMAP.md#player-feedback-series)

The short film uses the game’s three mechanical rigs on a studio turntable with close-up cameras and dedicated lighting. The music preview moves from the main menu through the circuit browser, garage, introduction, results and optional replay arrangement. All pictures below are real game renders. Click one for the full frame.

[![Borealis Sound in Aurora conditions with the lit research station and reflections along the grid](media/night-ferry/aurora.jpg)](media/night-ferry/aurora.jpg)

### Borealis Sound before and after

The same start line, entry ramp and Ice Slot, rendered in Aurora conditions at 1600 × 900 on Ultra+. Each pair uses the same camera and route distance. These stills open directly on GitHub.

| 3.1.1 | 3.6 |
| --- | --- |
| [![Original research station](media/night-ferry/grid-before.jpg)](media/night-ferry/grid-before.jpg) | [![New observation tower and aurora on the road](media/night-ferry/aurora.jpg)](media/night-ferry/aurora.jpg) |
| [![Original slipway](media/night-ferry/splash-before.jpg)](media/night-ferry/splash-before.jpg) | [![Refraction and wakes](media/night-ferry/entry.jpg)](media/night-ferry/entry.jpg) |
| [![Original ice channel](media/night-ferry/slot-before.jpg)](media/night-ferry/slot-before.jpg) | [![Underwater lighting and new dive equipment](media/night-ferry/ice-slot.jpg)](media/night-ferry/ice-slot.jpg) |

### Resurface in Direct

Go to **Circuit & car → Borealis Sound → Open event**. Choose **Direct** under **Guidance**. Set **Approach** to **Assist**. The amber panel below came from a scripted drive through the deeper channel using the normal controls and physics. After all three gates, ease the stick towards centre and keep the throttle on. The car helps line up with the slipway. A firm steering or pitch input takes over that axis. Red warns you when the approach becomes unsafe.

[![Cockpit at 13.8 m depth with the slipway assist active 102 m from shore](media/night-ferry/slipway.jpg)](media/night-ferry/slipway.jpg)

| Approach settings | Back on the road |
| --- | --- |
| [![Direct and Approach options](media/night-ferry/assist.png)](media/night-ferry/assist.png) | [![View up through the slipway](media/night-ferry/surfacing.jpg)](media/night-ferry/surfacing.jpg) |

**Manual** is still the default in Direct. **Cues** gives prompts and keeps manual event records. **Assist** records separately. The four special circuits use the same three options. A missed gate still counts as a miss. World Tour rounds that specify Direct stay manual.

### Fly the new approaches

[![Earthrise cockpit with the array supports, satellite and illuminated guide rails](media/night-ferry/earthrise.jpg)](media/night-ferry/earthrise.jpg)

| Canyon Flight | Bridge exit |
| --- | --- |
| [![Canyon wing deployment complete](media/night-ferry/flight.jpg)](media/night-ferry/flight.jpg) | [![Lights and mist near the bridge exit](media/night-ferry/bridge.jpg)](media/night-ferry/bridge.jpg) |
| **Frostfjord at night** | **Touchdown** |
| [![Rain on the Frostfjord flight](media/night-ferry/night-flight.jpg)](media/night-ferry/night-flight.jpg) | [![Wing retraction beside the spruces](media/night-ferry/spruce.jpg)](media/night-ferry/spruce.jpg) |
| **Earthrise docking** | **Circuit browser** |
| [![Range markers at the orbital dock](media/night-ferry/dock.jpg)](media/night-ferry/dock.jpg) | [![Frostfjord with its own route card](media/night-ferry/browser.png)](media/night-ferry/browser.png) |

Choose **Settings → Gamepad** to see which controller is active. With multiple devices attached, press a button on the one you want in a menu or select it explicitly. The game keeps that device while racing. Vibration needs a working dual-rumble actuator. Select **Test vibration** to check it.

### Back on the roads

[![Port Azur straight from the cockpit](media/night-ferry/port-azur.jpg)](media/night-ferry/port-azur.jpg)

| Col du Vent | Sirocco Park |
| --- | --- |
| [![Fir trees, train and braking boards on the mountain circuit](media/night-ferry/vent.jpg)](media/night-ferry/vent.jpg) | [![Sirocco Park under the sails](media/night-ferry/sirocco.jpg)](media/night-ferry/sirocco.jpg) |

The driving views use Ultra+ with scripted positions in WebGL. They cover 3.5 and 3.6. The menu captures use the built interface with simulated controller input. The software renderer cannot predict frame times on a physical RTX 5060.

### 3.6 checks

All 347 tests in `npm test` passed. The additional browser checks use Chromium’s software renderer or Web Audio.

- The [circuit change test](tests/scene-disposal.mjs) completed all seven circuits and returned to Port Azur after preparing the car shaders and Earth atlas. All eight contexts were released and the old renderers and scene graphs were collected.
- [Direct approaches](tests/approach.mjs) cover Canyon, Frostfjord, orbital docking and both dive channels, including overrides, recoveries and record separation. [The slipway camera check](tests/slipway-view.mjs) reproduces the approach above with `DEEP=1`.
- [Two simulated controllers](tests/gamepad-menu.mjs) exercise the browser, both button layouts, B with simultaneous stick input, and a test pulse. Hardware motors need verification on the player’s PC.
- [Shadow sampling](tests/shadow-fade.mjs) measures light across a test roof’s projected shadow. The outer cascade faded without a seam at the join.
- [Flight and orbital sound](tests/replay-audio.mjs), [dive sound](tests/dive-audio.mjs) and the [soundtrack](tests/music-audio.mjs) use Web Audio to measure output, speed changes and silence.
- [Windows verification](https://github.com/Joshbomb75/apex-riviera/actions/runs/49420900303) launches the extracted x64 game. Use the [performance report](#measure-your-own-system) to compare your hardware.

## 3.1 reference views at 1440p

These are in-game captures using **Ultra+**. Open a picture for the full 2560 × 1440 frame. The captures use scripted starting positions to make comparisons repeatable.

[![Follow the grid towards the Ferris wheel at golden hour](media/refinement/port-azur.jpg)](media/refinement/1440/port-azur.jpg)

**Port Azur** is a good first drive. Choose **Golden hour** in Conditions, turn on the cockpit camera and run a Grand Prix. Watch the sunlight slide over the bolts on the cockpit rim as the car turns. Run a wheel along the inside kerb and listen for the impact on that side.

| Col du Vent | Sirocco Park |
| --- | --- |
| [![Alpine trees, gondolas and a train on the viaduct](media/refinement/col-du-vent.jpg)](media/refinement/1440/col-du-vent.jpg) | [![Copper arches and fabric shades over the straight](media/refinement/sirocco-park.jpg)](media/refinement/1440/sirocco-park.jpg) |
| **Canyon Flight** | **Frostfjord** |
| [![Flying between twin waterfalls](media/refinement/canyon.jpg)](media/refinement/1440/canyon.jpg) | [![Banking through the second gate by night. Open for a daylight pass above the ice](media/refinement/frostfjord.jpg)](media/refinement/1440/frostfjord.jpg) |
| **Earthrise** | **Borealis Sound** |
| [![Taking off from the station above city lights](media/refinement/earthrise.jpg)](media/refinement/1440/earthrise.jpg) | [![Deep channel with refracted light and jellyfish at 50 metres](media/refinement/borealis.jpg)](media/refinement/1440/borealis.jpg) |

At Frostfjord the full-size view shows the daylight route. To fly the night approach shown above, select **Canyon Flight → Circuit → Frostfjord** and set **Conditions** to **Night rain**.

## Three details to try

- **Feel the front tyres.** Press **T** on a road circuit. Enter a tight corner a little faster on the next lap and look for the front grip warning. Ease the steering until the car responds again. The front and rear warnings use different motors on compatible controllers.
- **Watch the transformation.** Start Earthrise in Assisted, hold **W** or **RT**, then pause after launch and select **Instant replay**. Press **Enter** or **A** twice for quarter speed, **C** or **Y** to change camera and **H** or **LB** to hide the overlay. At the end, **Space** or **X** plays it again.
- **Take the deep route.** At Borealis Sound, use **Assisted**. Tap **Q** on entry before gate one. Follow the amber Current Channel, look up at the ice and watch the water wash off the canopy as you surface.

![Water bending the view of the signs as the car returns to the road](media/refinement/surfacing.jpg)

## Compare 2.6 with 3.1

![Canyon Flight at gate one in both builds](media/refinement/comparison.jpg)

## Measure your own system

![The performance menu in the offline desktop game](media/refinement/performance.jpg)

Select **Performance test → All seven**. Allow about seven minutes for three road samples and four complete laps. Choose **Export CSV** for seven results and 16 section rows, including takeoff, docking and the dive. A blank GPU time means the driver did not provide that measurement. **Last results** reopens the latest road or comparison report during the current session.

For an RTX 5060 at **2560 × 1440**, try 100% render scale and a 60 FPS target. Look for a 1% low of at least 55 FPS, a GPU p95 below 14 ms and no frames over 33.3 ms. If one section is slow, compare the same run on Ultra and Ultra+ before changing individual options. These are targets. The software renderer used for the images cannot measure performance on your GPU.

## Earlier verification

- In 3.1.1 the [WebGL cleanup test](tests/scene-disposal.mjs) visited all seven circuits and returned to Port Azur, including a weather and chassis change. All eight graphics contexts were released. After garbage collection, no scene or renderer from those visits remained reachable in the test. To repeat the check with Chromium, run `npm run test:disposal`.
- A separate scripted run completed all 21 World Tour laps with the real simulation, controlled inputs and substitute renderers. It checked standings, replays, reloads, restarts and saved progress. A cancellation test counted 14 renderer creations with no more than one active at a time.
- Browser checks covered the six road comparisons, all seven circuits, individual orbital results and CSV downloads. Menu layout checks ran at 800 × 500, 1280 × 720 and 3440 × 1440. The comparison viewer was tested at desktop and phone sizes. A Linux Electron session launched the offline desktop game, ran a quick sample and saved a 27-column CSV.
- [GitHub’s 3.1 Windows checks](https://github.com/Joshbomb75/apex-riviera/actions/runs/49384912890) run a DirectInput self-test and launch the extracted executable with software WebGL. Steering resistance, controller vibration and RTX 5060 frame times still need a physical device.

<details>
<summary>Reproduce the matched images</summary>

Use Node 24 and run `npm ci` in separate checkouts of the 2.6 and 3.1 tags. From each checkout, run the same [capture script](scripts/refinement-views.sh) from the main branch, passing a different absolute output folder each time. Set `CHROME` to a Chromium executable if needed. In the main checkout with dependencies installed, run the [viewer generator](scripts/gallery31.mjs) with both folders and an output name.

```sh
node scripts/gallery31.mjs /path/to/2.6 /path/to/3.1 Riviera-Refinement
```

</details>

---

# APEX Riviera 2.6 playtest

[Windows x64 download](https://github.com/Joshbomb75/apex-riviera/releases/download/v2.6.0/Apex-Riviera-2.6.0-Windows-x64.zip) · [Release notes and checksum](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.6.0) · [Controls](PLAY.txt) · [Compare 16 views offline](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Riviera-Ultra-Comparison.zip)

![Banking above the Mediterranean and approaching the second orbital gate](media/ultra/earthrise.jpg)

### Ultra+ at 2560 × 1440

Open an unscaled 2.6 game capture to inspect the fine details at full resolution.

[Port Azur at golden hour](media/ultra/1440/golden.jpg) · [Canyon gate](media/ultra/1440/canyon.jpg) · [Orbital sunrise](media/ultra/1440/sunrise.jpg) · [Above the Mediterranean](media/ultra/1440/earthrise.jpg) · [Under the ice](media/ultra/1440/channel.jpg)

## Five drives to try

Choose **Settings → Graphics → Preset → Ultra+**. If you already have a save, the game keeps your previous preset until you change it.

| Drive | Try this |
| --- | --- |
| [2.2 · Light and materials](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.2.0) | At Port Azur, cycle Conditions to Sunny day. Compare the palm shadows, road surface and car reflections as you approach the Ferris wheel. Repeat at Golden hour. |
| [2.3 · Driving dynamics](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.3.0) | In a road race, press **T**. Try a hard stop with anti-lock brakes off. Check which wheel locked and whether the tyre developed a flat spot. New tyres remove it. |
| [2.4 · Into the Clouds](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.4.0) | Select **Canyon Flight → Circuit**. Hold **W** or **RT** in Assisted. Press **C** to watch the wings in the turn. Check the landing in the replay. Repeat over Frostfjord in night rain. |
| [2.5 · Beyond Earth](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.5.0) | In Earthrise, select the cockpit and press **H** to hide the HUD. Watch the pressure difference build on the wheel, then listen as the outside sounds drop away. |
| [2.6 · Into the Abyss](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.6.0) | In Borealis Sound, choose Assisted and three laps. Hold **W** or **RT** on lap one. On lap two tap **Q** after entry and before gate one. Watch the depth readout reach 50 metres in the Current Channel, then brake for the [exit ramp](media/ultra/ramp.jpg). |

| Sunny Port Azur | Canyon Flight |
| --- | --- |
| ![Traffic at the Ferris wheel](media/ultra/daylight.jpg) | ![Flying between two waterfalls](media/ultra/canyon.jpg) |
| **Frostfjord** | **Earthrise** |
| ![Gate over the sea ice](media/ultra/fjord.jpg) | ![Jets firing as the eclipse ends](media/ultra/eclipse.jpg) |
| **Orbital instruments** | **Arctic starting grid** |
| ![Pressure and flight data on the steering wheel](media/ultra/instruments.jpg) | ![Aurora above the station](media/ultra/aurora.jpg) |
| **Water entry** | **Current Channel** |
| ![Diving beside a school of cod](media/ultra/entry.jpg) | ![Blue light and glowing jellyfish at 50 metres](media/ultra/channel.jpg) |

## Comparing the graphics

Extract the [comparison ZIP](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Riviera-Ultra-Comparison.zip) and open **Riviera-Ultra-Comparison.html** in a browser. Drag the divider, tap either version for the full view or use the arrow keys to change scenes and adjust the split. Press **F** to enlarge the image. The viewer includes the images and fonts and works offline.

The left side uses 2.1 Ultra. The right side uses Ultra+ from the indicated release, with the same circuit, camera, conditions and distance marker. Handling changes can shift cars and moving objects slightly between captures. These 1280 × 720 images come from the game’s WebGL renderer in Chromium with SwiftShader. The viewer demonstrates the combined change in game version and preset. It cannot predict frame rates.

## Testing on your graphics card

Set your preferred resolution and 100% render scale. Run **Performance test** from the main menu. On the first results screen choose **All seven** for three 20-second road samples and four full laps with traffic. The full laps include deployment, flight or dive, return and the final road section. Press **Esc** to cancel. Choose **All circuits** instead to repeat the original six dry and wet road runs.

Check GPU p95 against the frame budget, then look at the 1% low and the number of frames over 33 ms. At 60 FPS the budget is 16.7 ms. A steady 60 on a 60 Hz display can hide changes in GPU load. A dash means the driver did not supply a GPU timing. Use **Test full lap** in a special event to see individual section timings.

The 1440p 60 FPS Ultra+ target has not been measured on an RTX 5060. If frame times rise, compare Ultra+ with reflections off, then switch to Ultra or the original RTX 5060 preset. The game uses WebGL 2. Screen-space reflections rely on what the camera can see. The wet road and sea also have dedicated reflected views.

## Automated checks

The 2.6 build passed 276 Node tests. The Chromium World Tour test drove all 21 laps with simulated inputs and a controlled clock. It checked standings, replays, reloads and separate saves. A second pass through the menus checked all seven benchmark runs and a cancellation during flight. These exercises stubbed the renderers. Separate real WebGL captures checked the graphics. The audio tests measured engine, jet, water and cabin output and verified silence when muted.

| Circuit | Three-lap simulated race time |
| --- | ---: |
| Port Azur | 172.161 s |
| Col du Vent | 288.950 s |
| Sirocco Park | 281.937 s |
| Canyon Flight | 147.328 s |
| Frostfjord | 202.743 s |
| Earthrise | 144.197 s |
| Borealis Sound | 206.186 s |

The times are regression checks for the scripted driver. Physical steering-wheel feedback and frame pacing need a real device. The Windows workflow tests the executable and the DirectInput helper with software graphics.

## Checking moving parts at 1440p

The motion tests compare moving hardware with a still frame at the same pose, with a separate check that the scenery still blurs. We compared neighbouring pixels inside the visible wing or dive equipment. Edge contrast shows how much of the still frame’s local detail survived motion. The colour difference is the mean absolute change per channel on a scale of 0–255.

| Part | Edge contrast retained | Colour difference |
| --- | ---: | ---: |
| Wings opening | 75.8% | 8.0 |
| Wings in flight | 74.5% | 11.2 |
| Dive equipment deploying | 94.8% | 3.6 |
| Dive equipment underwater | 95.0% | 2.8 |

The tests used Ultra+, temporal anti-aliasing, a 65% shutter and three consecutive frames at a simulated 60 Hz on SwiftShader. They measure a single pose per row. To repeat them in a source checkout, set the environment variables `PROFILE=8` and `WIDTH=2560`, then run `node tests/wing-views.mjs` and `node tests/dive-clarity.mjs`. The default remains Ultra at 1024 × 576 for historical comparisons.

---

## APEX Riviera 2.1 playtest

**[Download 2.1 for Windows x64](https://github.com/Joshbomb75/apex-riviera/releases/download/v2.1.0/Apex-Riviera-2.1.0-Windows-x64.zip)** · [Vehicle transformation with sound](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/v1.9.0/media/Borealis-Transformation.mp4) · [Driving guide](PLAY.txt)

To compare the underwater routes, choose **Borealis Sound → Distance → 3 laps** and stay in Assisted. Hold the throttle for the shallow first lap. On lap two, tap **Q** between water entry and the first gate. Watch the ghost at the split and check the gap again at the merge. The last lap gives you a chance to try your preferred line in traffic.

| Current Channel | Resurfacing |
| --- | --- |
| ![Instrument display at 50 m in the Current Channel](media/current-20.jpg) | ![The braking zone on the exit ramp](media/surface-20.jpg) |

## Racing beneath the ice

[Watch a five-car dive with audio](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Borealis-Sound.mp4). This 12-second gameplay edit cuts between the external and cockpit cameras. It uses the Low preset on a software renderer before the final lighting and sign adjustments. The stills below use the 2.1 release code at 1280 × 720 on Ultra.

| Starting grid | Jet deployment |
| --- | --- |
| ![Five cars on the station straight](media/arctic-grid-21.jpg) | ![A waterjet pivots out of each sidepod](media/arctic-extend-21.jpg) |
| **The fork** | **Ice Slot** |
| ![The beacons split into two routes](media/arctic-fork-21.jpg) | ![Two rivals ahead at the Ice Slot gate](media/arctic-cockpit-21.jpg) |

![The wheels take over on the wet exit ramp](media/arctic-surface-21.jpg)

### Which line pays off?

We repeated the three-lap Aurora race with the same standing start, Assisted controls and full throttle. Only the route choices changed. We tried all eight combinations. The first pass mattered most. The shallow line took 13.770 s from split to merge behind traffic, compared with 13.264 s in the current. In a separate solo run the shallow passage took 13.242 s.

| Laps 1, 2 and 3 | Total time | Finish |
| --- | ---: | ---: |
| Current, Ice, Ice | 205.037 s | P1 |
| Current, Ice, Current | 205.102 s | P1 |
| Current, Current, Ice | 205.102 s | P1 |
| Current, Current, Current | 205.164 s | P1 |
| Ice, Ice, Ice | 205.555 s | P2 |
| Ice, Ice, Current | 205.621 s | P2 |
| Ice, Current, Ice | 205.621 s | P2 |
| Ice, Current, Current | 205.686 s | P2 |

These are simulated race times. They depend on the traffic at the split. To reproduce the route selection, set pitch to −1 from release until the first gate on each Current lap. Leave pitch and steering neutral otherwise.

## What we tested

| Version | Test | Result |
| --- | --- | --- |
| 1.7 | Advance the sun across all three road courses. Run guided laps of Canyon Flight, wet Frostfjord and Earthrise. | Separate Golden Hour times and ghosts. All three guided tests completed with no recovery, including the landing and docking sections. |
| 1.8 | Inject the same front-wing damage into nine-lap runs at Port Azur. Repeat the steering inputs and weather clock. | With a lap-one hit, immediate repair took 599.07 s over the race, waiting for tyres took 603.60 s and keeping the wing took 624.64 s. On lap seven staying out won by 9.07 s. |
| 1.9 | Follow the dive cues with delayed keyboard, gamepad and calibrated paddle inputs in simulation. Scrub the replay through both waterline crossings. | All six Direct runs completed without recovery. Replay preserved the selected line, pressure canopy, jet power and submerged contact. |
| 2.0 | Race three laps in a five-car field on each line. Test the split behind a defender and in clear water. | All five cars completed the dives without recovery. The Ice Slot had a slight advantage in clear water. The Current Channel was faster behind a slower rival. |
| 2.1 | Run all seven events through the menu and reload the game after each finish. | The same five drivers completed the 21-lap calendar. The standings persisted. The original championship, standalone preferences and event records stayed separate. |

The simulation tests advance a fixed 120 Hz physics clock. The menu tests use Chromium with substitute renderers to cover complete races, saves and input. Separate WebGL checks use the real scenery, vehicles and cameras on a software renderer. None of these measure performance on a physical RTX 5060 or steering wheel.

### Motion clarity

In the final 2.1 check at 1024 × 576, Ultra and 65% shutter, moving parts retained 85.6% of the still image’s local edge contrast during jet deployment and 94.0% underwater. The check samples visible opaque surfaces against the same pose, excluding transparent glass, bubbles and water. The background must still show motion. Run `node tests/dive-clarity.mjs` to repeat it.

### Final checks

All 251 automated tests passed. The tour test compared uninterrupted standings with a season reloaded after every race. A separate browser test loaded the complete offline bundle, checked menu boundaries and switched from the road renderer to the Arctic grid. We inspected the [pit crew carrying the front wing](media/repair-21.jpg) after moving the fitters apart at the start of the animation.

### Repeating the checks

From a source checkout with dependencies installed, run `npm test`, then `npm run build`. Set the CHROME environment variable to a Chromium executable for the browser tests.

- `DAMAGE_FULL=1 node --test --test-isolation=none tests/damage.mjs` repeats the six strategy runs.
- `npm run test:flight` checks special-event menus, controls, records, replays and both benchmark modes.
- `npm run test:world` drives all seven rounds with automated inputs and checks save isolation.
- `node tests/dive-views.mjs` renders the actual circuit. Set NIGHT=1 and DEEP=1 for the deep line at night.
- `node tests/dive-audio.mjs` renders the underwater mix offline.

For hardware timing use **Borealis Sound → Conditions → Aurora → Test full lap**. Match the preset, camera, render scale and resolution across runs. Look at GPU p95, 1% lows and frames over 33.3 ms for each section. The older [six-run numbers](ROADMAP.md#six-run-baseline) cover the original road venues in 1.1.

## Windows releases

| Release | Windows x64 | Notes and checksum |
| --- | --- | --- |
| 1.7.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.7.0/Apex-Riviera-1.7.0-Windows-x64.zip) | [Golden Hour](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.7.0) |
| 1.8.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.8.0/Apex-Riviera-1.8.0-Windows-x64.zip) | [Damage and pit decisions](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.8.0) |
| 1.9.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.9.0/Apex-Riviera-1.9.0-Windows-x64.zip) | [First Dive](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.9.0) |
| 2.0.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v2.0.0/Apex-Riviera-2.0.0-Windows-x64.zip) | [Arctic Grand Prix](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.0.0) |
| 2.1.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v2.1.0/Apex-Riviera-2.1.0-Windows-x64.zip) | [Riviera World Tour](https://github.com/Joshbomb75/apex-riviera/releases/tag/v2.1.0) |

---

# APEX Riviera 1.6 playtest

[Watch Earthrise with sound](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Earthrise-16.mp4) · [Watch the wing comparison](https://raw.githubusercontent.com/Joshbomb75/apex-riviera/main/media/Wing-motion-16.mp4)

## Canyon wing clarity

The 1.1 renderer applied the car’s motion to a volume extending 1.08 m on each side. The deployed wings reach 4.6 m on each side. That left much of the wing using the motion of the scenery. The renderer now tracks each panel through deployment, banking and retraction, including its motion in the previous frame. Both temporal anti-aliasing and motion blur use that information.

The comparison shows the same car pose in both renderers. Both use Ultra, temporal AA and a shutter setting of 65%. Each pair of frames uses the 1.6 solo simulation advanced by two physics ticks, or 1/60 second. The video plays these frames at quarter speed and briefly holds the last frame of each shot. The upper image is 1.1.

| Chase view | 1.1 | 1.2 | 1.6 |
| --- | ---: | ---: | ---: |
| Wings extending | 26.4 | 9.8 | 9.6 |
| Flying | 36.1 | 14.0 | 12.7 |

The numbers are mean absolute differences in 8-bit colour levels on the visible wing surface, compared with a still reference at the same pose in each build. Lower is closer to the still image. This measured check uses a 1024 × 576 viewport and each build's own simulation. A separate background sample verifies that the scenery still moves. These numbers describe the sampled images only.

## Driving checks

| Event | Test | Observed result |
| --- | --- | --- |
| Changing skies | Nine laps at Port Azur using the same automated driving inputs and forecast | Switching from Medium to Wet on lap 3 and Soft on lap 6 finished in 576.00 s. Staying on Medium finished in 594.48 s. In the three-lap sprint, staying out was faster. |
| Time trial | Drive two clean laps at different wing settings, open Lap analysis, change sections, toggle the ghost and reload | The graph and prior reference persisted. The sector times add up to the official lap time. |
| Canyon and Frostfjord | Complete direct-control laps in daylight and rain with three simulated input devices | All 12 runs finished without a recovery. Wing contact, wake, missed gates and replay cuts also have separate tests. |
| Earthrise | Play a full guided lap with Ultra rendering, switch views and return to the cockpit for docking | The canopy closed, the jets deployed and the car cleared the three gates, docked and finished with a personal best. |
| Earthrise in Direct | Apply delayed keyboard, gamepad and paddle wheel commands to the simulation | Each input path cleared the flight and docked. Coasting conserved inertial velocity when the nose turned. |
| Menus | Check the Windows layout from 800 × 500 through 3440 × 1440 | The home menu, both event menus, orbital briefing, race weekend and pit controls fit above the footer. |

### Driver’s view

| Flight instruments | Magnetic capture |
| --- | --- |
| ![The steering wheel shows altitude and drift at gate three](media/cockpit-16.jpg) | ![The orbit pilot approaches the capture deck](media/capture-16.jpg) |

[Daytime shower](media/shower-13.jpg) · [Lap analysis](media/lab-14.jpg) · [Ghost lap](media/ghost-14.jpg) · [Frostfjord in rain](media/aurora-15.jpg)

## What the tests measure

The WebGL captures used Chromium with software rendering and a controlled clock. The short Earthrise film uses the Low preset at 720 × 406 and 20 frames per second, with the HUD off and synchronized game audio. The driver’s view captures above use Ultra. Playback speed is independent of render time.

For target hardware, compare the six road tests with the [1.1 baseline](ROADMAP.md#six-run-baseline) at the same preset, camera, render scale and resolution. In each flight menu, select **Test flight** to measure a five-car guided launch. The two-second warm-up precedes a 20-second sample. Check GPU p95 and 1% lows alongside average FPS. The launch sample covers the opening of the course. It does not include Earthrise docking.

These checks leave sustained frame pacing on an RTX 5060, physical pedal calibration and wheel motor behaviour unverified. Force feedback stays off in all three flight events.

## Windows builds

1.6 includes all five updates. Keep the builds in separate folders if comparing them. All share road saves.

| Version | Windows x64 | Release notes and checksum |
| --- | --- | --- |
| 1.2.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.2.0/Apex-Riviera-1.2.0-Windows-x64.zip) | [Daylight and wing clarity](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.2.0) |
| 1.3.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.3.0/Apex-Riviera-1.3.0-Windows-x64.zip) | [Changing skies](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.3.0) |
| 1.4.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.4.0/Apex-Riviera-1.4.0-Windows-x64.zip) | [Ghost laps and coaching](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.4.0) |
| 1.5.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.5.0/Apex-Riviera-1.5.0-Windows-x64.zip) | [Frostfjord](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.5.0) |
| 1.6.0 | [Download ZIP](https://github.com/Joshbomb75/apex-riviera/releases/download/v1.6.0/Apex-Riviera-1.6.0-Windows-x64.zip) | [Earthrise](https://github.com/Joshbomb75/apex-riviera/releases/tag/v1.6.0) |
