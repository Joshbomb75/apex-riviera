# APEX Riviera roadmap

The [studio development plan](docs/plan/README.md) explores how to build and test the next season. Its milestone dates are estimates. The release plan below sets the playtest order.

## Release plan

[4.16.2](releases/4.16.2.md) is the stable Windows release. It brings new landmarks to three road circuits and lets you visit Garage before choosing a course. The public game remains offline. The [two-PC connection trial](docs/plan/Apex-Riviera-Development-Plan.md#p14) is separate.

**[4.16.2 Brake by the scenery](docs/playtests/4.16.2.md).** Learn the harbour turn, the alpine descent and the entrance to the desert infield using the scenery. Repeat in the rain and in traffic. Keep all three layouts, handling, times and ghosts intact.

**[4.16.1 Choosing a race](docs/playtests/4.16.1.md).** Browse down to Garage before choosing a circuit. Keep the preview visible, change paint and return to the same course. Ask a new driver and a returning driver to try the four tasks without hints. A race should start only after a separate press.

**[4.16.0 Borealis Sound](docs/playtests/4.16.0.md).** The Narrows layout links three bends under the ice. Turn in early on the shallow line or use the deep current to set up a pass before the merge. The original dive, times and ghosts stay with the earlier layout.

**[4.15.0 Earthrise Arc](docs/playtests/4.15.0.md).** Fly five alternating bends through three offset rings. The lap measures 6.79 km, with 871 m to line up for magnetic capture before the banked station return. The original Earthrise and its times stay in 4.14.0.

[4.14.0](releases/4.14.0.md) introduced the Ridge layout, a new descent, a bridge straight and a tightening climb. The original route and its records remain playable in [4.13.2](releases/4.13.2.md), which combined updated suspension and rear lights with night lighting and underwater sound changes. [4.13.0](releases/4.13.0.md) added an optional racing line for Practice and Time trial on all three road circuits. [4.12.0](releases/4.12.0.md) added opening and finish films, shared driving settings and a choice of field sizes across all seven circuits. [4.10.2](releases/4.10.2.md) brought [live circuit previews](releases/4.10.0.md) into Garage and included the [4.10.1 security and memory fixes](docs/security-and-memory.md). [4.9.1](releases/4.9.1.md) also remains available. Playtest notes cover 4.11 through the [combined 4.13.2 trial](docs/playtests/4.13.2.md).

**First, make the same car feel familiar on all seven grids.** The [4.10.2 playtest assessment](docs/playtests/4.10.2.md) confirms that four circuits handle driver preferences and ground contact differently. Fix the controls before judging difficulty. Tune contact and rivals on the familiar layouts before changing grid sizes or moving corners.

Each row normally gets a separate playtest build. The [4.13.2 trial](docs/playtests/4.13.2.md) combines the 4.13.1 car and 4.13.2 environment comparisons in one build, with a separate checkpoint for each row. Keep the stable download available while collecting feedback. Compared with the [previous roadmap](https://github.com/Joshbomb75/apex-riviera/blob/1d8c3115004b7d2a399e05738fc1279cd58b038f/ROADMAP.md#release-plan), the original 4.11 field selector moves to 4.11.4. The 4.12 openings and finishes, 4.13 practice lines and 5.0 private racing keep their versions. Canyon and Earthrise gain separate route tests before 5.0. Record replay cuts, Garage changes, water entry and the Earthrise finish on 4.10.2 so we can compare the same moments later.

**Louis playtest.** Keep every milestone, fix and check in the [4.11.1 plan](https://github.com/Joshbomb75/apex-riviera/blob/cbe1c41b18d22c60b55906119358725578dc1288/ROADMAP.md#release-plan). The [new work](docs/playtests/louis.md) starts with a shared countdown in 4.12. Fix menu errors and driving controls before judging the practice lines. Test the car and lighting on familiar routes before moving corners. Run the [code and test cleanup](docs/playtests/louis.md#code-and-test-cleanup) alongside 4.12–4.13. Keep the pit overhaul and the Borealis layout trial independent of the private racing schedule.

| Build | What changes for drivers | What earns the next playtest |
| --- | --- | --- |
| **4.11** | All seven races are Grands Prix. One driver profile and Pause → Settings everywhere. Choose menu motion independently of Windows and start replays in steady Chase. | The gearbox, aids and view match the driver's choices at launch, after a transformation, in a Tour round and after restarting the game. |
| **4.11.1** | Tyre display, quick rear view, underwater reverse and predictable stops after a spin. | Use the same controls on every circuit. Hold the brake through a spin without sliding into reverse or snapping sideways. |
| **4.11.2** | Smoother Garage changes, water entry and replay cameras. Investigate the flash near the Earthrise line. | Compare frame times on Windows, replay the same high-speed pass and inspect matching frames on each lap. |
| **4.11.3** | Consistent impacts on pavement and faster zero-G rivals. | Film both cars, compare wall riding with clean braking and time the run from launch to docking. |
| **4.11.4** | Choose the field and find multi-race weekends in Series. | Run each grid size through replay and rematch. Resume a saved season and start a quick race without extra steps. |
| **4.12** | Seven skippable openings, a cleaner finish and a separate opening music trial. | Compare two shorter Port Azur cuts, listen at the flag and keep the default menus quiet. |
| **4.12.1** | Predictable menu navigation, reliable preset arrows and a chance to cancel leaving a race. | Change graphics and race settings without help. Cancel an exit and resume the same lap. |
| **4.12.2** | A clear manual gear display, km/h or mph and optional keyboard piloting with arrows. | Call out the gear in every driving view. Fly, dive and land without a stray shift or brake input. |
| **4.12.3** | Lighter steering and braking assistance. | A novice can still learn a bend. A deliberate steering input can take the car all the way to the barrier. |
| **4.12.4** | Clear track limits, fair personal bests and a short race trial without pit stops. | Save a legal lap after a scrape. Show where the third warning changes the result. Check longer race strategy still works. |
| **4.13** | Optional practice and time trial racing lines. | Compare quick legal laps in rain and dry conditions with identical physics and timing. |
| **4.13.1** | Brake lights, exhaust flashes, front suspension and rival drivers. | Read a rival's braking point and inspect both cars at full steering lock in replay. |
| **4.13.2** | Fewer streetlights and quieter water. | Compare night braking references and listen for the jets through a full dive. |
| **4.14** | Canyon Flight gets a new return through the ridge. | Keep the manual landing and test two distinct places to pass. |
| **4.15** | Earthrise gets a new orbital arc and station approach. | Fly all three gates, dock cleanly at racing speed and verify the level grid. |
| **4.16** | Borealis Sound gets underwater bends and more visible sea life. | Race both channels, pass before the merge and recover at every gate. Keep the original until the new route passes. |
| **5.0** | Private two-player racing with both live cars in the lobby. | Swap hosts, finish in both orders and rematch on two Windows PCs. Verify separate households before advertising internet play. |

### Decisions to test with drivers

- **Preferences.** A driver who chooses Manual and low assistance should see those choices on the next grid. Keep gearbox, braking and steering, ABS, traction control and approach guidance individually understandable. A change made in a race should survive a restart. A temporary race rule or benchmark must never overwrite it.
- **Browse.** Move the preview with the stick, D-pad, arrows or pointer. Keep Start and Race setup dimmed and disabled. Right cannot bypass confirmation. Press A, Enter or click to choose a circuit. Keep Garage and Back available.
- **Ready.** Keep the selected row green and checked. Dim the other rows and restrict focus to actions. Hover, clicks and stick movement cannot change the circuit. Give Start Grand Prix a separate focus outline and require a fresh press to launch. Ease the button fades when motion is enabled.
- **Return.** Setup returns to its action in Ready. Open Garage in either phase and return to the same circuit, phase and focus. B, Esc or Back from Ready returns to the chosen row in Browse. A second Back goes Home. Keep camera motion, poses and weather continuous. Browsing, confirming and backing out must leave the last race shortcut unchanged.
- **Feel.** Keep the smooth opening, variety, quick starts, road handling, tyre marks, landing X, right-stick camera control and the way a rear hit underwater can affect a turn. Capture these before and after each relevant change. Keep menu navigation silent.
- **Network play.** Keep both cars and ready states readable even with matching paint. Keep solo play fully offline and multiplayer results separate from offline records and seasons.

### Engineering and playtest commitments

- **4.8 preview prototype.** The original 4.8 test called for Port Azur → Earthrise → Borealis Sound in one lightweight scene. In that comparison, keep the car animated and the camera fixed while the scenery and equipment change. Check rapid switching on Low and Ultra+. Keep the prototype separate from the landing candidate. The selector shipped in 4.10 and the continuous menu camera followed in 4.10.2.
- **4.9 network prototype.** Separate player input from car number. Give each PC a local camera, HUD and immediate control response, then reconcile positions with the host’s simulation. On two PCs over a local network, run a dry Port Azur sprint with equal cars. Both drivers must finish independently before enabling multiplayer contact.
- **4.10 connection test.** The end-of-4.10 target for two physical PCs is overdue. Only the single-machine direct and relay trials have run. Keep the [prototype](prototype/lan/README.md#evidence-and-remaining-tests) separate from the offline game. Private racing remains scheduled for 5.0.

#### Outstanding checks for the 4.11 playtest

| Check | Evidence still needed |
| --- | --- |
| Windows and wheel | Run the extracted build for 60 minutes on a gaming GPU. Compare memory, frame times, handles and audio at repeated returns Home. Check a physical wheel during reconnects, focus loss, graphics interruptions and shutdown. Confirm force stays off until the driver consents again. Follow the [hardware procedure](docs/security-and-memory.md#evidence-before-release). |
| Two PCs | In parallel with 4.11, repeat the live throttle test, then a direct LAN race with equal cars, both finishing orders and a host swap. Record both screens. Keep multiplayer contact disabled until both drivers can finish independently. |
| Two homes | After the LAN test, run a private invitation over a trusted private network, test direct joining where available and force the relay. Log each route, both finish times, latency, corrections and a mid-lap rejoin. Resolve operator, cost and maintenance before committing to a hosted service. Apply the [security checks](docs/security-and-memory.md#before-wider-multiplayer-tests) before any wider trials. |

Record pass, failure or pending for each check at the 4.11 review. If hardware is unavailable, keep the item open with the next test opportunity. A single-machine simulation cannot close a physical test. These network trials can proceed separately from offline releases.

#### Earlier builds and regression checks

| Version | Driver experience | What to verify |
| --- | --- | --- |
| **4.8.1** | Follow road assist preferences in unconfigured special events. Keep explicit overrides. Fade the engine and rivals at the flag and remove the automatic finish music. | Drive Col du Vent with manual gears and aids off, enter Borealis Sound, relaunch and return. Check a fresh and upgraded save. Record the final straight through standings, then replay and race again. |
| **4.9** | Angle-dependent wall and car contact, a speed cost for wall riding and right-stick look. | Clean braking beats wall riding before penalties on all three roads. Both cars react and recover. Looking around leaves steering, shifting and flight inputs unchanged. |
| **4.9.1** | Return to the chosen circuit with B. Turn in zero-g with the left stick alone and carry speed through a clean Earthrise landing. | Test A → B → B on all seven courses, steering with both triggers released and aligned approaches at up to full racing speed. Preserve manual landings in Canyon Flight and Frostfjord. |
| **4.10** | Add continuous live previews and refine the transitions between Browse and Ready. | Retest 4.9.1 navigation with held inputs and mixed devices. Cycle through all seven courses and 16 lighting variants without stale scenery or camera resets. |
| **[4.10.1](docs/security-and-memory.md)** | Protect the Windows download and wheel settings. Fix memory growth when switching graphics presets, keep long sessions bounded and recover safely from graphics interruptions. | Reproduce each issue before patching. Test 300 Ultra+ ↔ Low cycles, stalled laps, repeated exports, device disconnects and a 60-minute Windows session on a real GPU. |
| **[4.10.2](releases/4.10.2.md)** | Keep the Home camera moving through Race and Garage. Ease the car into each discipline and let players edit it while browsing. | Review the first click, rapid reversals and both routes into Garage on Low and Ultra+. Check weather, focus and the next grid. |

**Guidance history.** In 4.7, turning off assistance at Col du Vent could still leave a first visit to Borealis on Assisted. After manually selecting Direct, both choices survived a reload. Use these saves as migration cases in 4.11. For an unconfigured flight, orbit or dive, derive guidance from the shared braking and steering preference. With it off, start in Direct with Manual approach. With it on, start Assisted. Keep deliberate Direct, Cues and Assist choices available during migration, including the old shared flight setting. Ask once about ambiguous overrides. Changing gearbox alone must never change assistance.

#### 4.9 · Handling and visibility

Compare clean braking with shallow wall riding at matched entry speeds through the next straight on all three roads. Clean runs must win on elapsed time before penalties, dry and wet, with assists and damage on and off. **A throttle-only run must no longer complete the Port Azur Grand Prix.** Repeat the original test with default assists. Finishing with three invalid laps still fails this check.

Film a rear tap, rear-quarter hit, squeeze and pile-up from both cars. Check that both rotate and move appropriately, recover without wedging against a wall and avoid repeated impacts. Review braking and stability separately with a novice driving a clean lap. Use right-stick look on all seven courses while shifting and flying where applicable. Identical inputs with and without free look must produce the same trajectory.

**4.9 evidence.** [Repeat the tests](docs/development.md#49-contact-and-visibility). The 24 timed comparisons cover Port Azur T1, Col du Vent T2 and Sirocco Park T5. The first-turn throttle-only check includes both keyboard and controller in dry and wet races with six opponents. Keep human impressions of braking and stability separate from simulated steering. The [two-client trial](prototype/lan/README.md) runs outside the game. Two physical PCs and a real network remain outstanding.

#### 4.9.1 · Circuit selection and Earthrise

**Choose circuit.** In 4.9, B after confirmation went straight Home on all seven courses. The controller test used D-pad Up to return to the list. The two navigation states originally planned for 4.10 are now in 4.9.1. Test A → B → B and picking a different circuit after B on every course. Check that holding a button or switching devices cannot start a race, skip a screen or steal focus. Setup and Garage should return to the right action in Ready. Keep the chosen format, conditions and actual last race.

**Steer while coasting.** Compare neutral, half and full steering with both triggers released. Measure the flight path as well as nose angle. Centre the stick, countersteer, apply and release each trigger mid-turn, then fly the bend on controller, keyboard and wheel. Compare visible jets, instruments, sound and replay. Check Direct with Manual and Cues, Assist override and fully Assisted flight.

**Carry speed onto the deck.** A centred 4.9 approach at 237 km/h landed at 187 km/h. At 238 km/h the same approach triggered a retry. Bypassing the cutoff alone left a late arrival at 378 km/h, 7 m high and climbing at 7 m/s, still 4.36 m above the road one step before contact. The longer bank of coils now takes up to 132 m of the straight. The original three rings stay in place.

Test both ends of the 10 m capture window at 187, 237, 238, 300 and 378 km/h. Check the last few frames before wheel contact, speed on the first road tick and room to brake before the banked right. Repeat side by side and in replay. Miss the last ring, approach off-centre and try excess drift, height and vertical speed. Look for one specific correction and the right retry position. Repeat in assisted three-lap races.

**Preserve handling.** Keep 4.9 road impacts and the manual landings in Canyon Flight and Frostfjord as reference runs. Repeat the [uncoached approach checks](#48--landings-and-checkpoints) on all three courses, using the new Earthrise speed criteria. See the [automated comparisons](docs/development.md#491-circuit-selection-and-earthrise).

#### 4.10 · Live circuit selection

Have both drivers pick a circuit, change their mind, adjust conditions and start without coaching. Repeat the [menu stability checks](#regression-checks-for-later-releases) in Browse and Ready. Include held A, B with the stick tilted, Nintendo layout, keyboard, a parked pointer, touch and mixed input. Check Start and setup stay disabled until confirmation even with motion reduced.

Record slow and rapid passes across all seven circuits and 16 lighting variants. Check the changing forecast separately. Repeat 50 full list cycles on Low and Ultra+. Inspect frame times and memory. Compare frames for changes in camera angle, distance, framing, animation time, paint and equipment. Force late and failed loads to verify stale scenery is discarded and the correct 4.6 still appears on failure. Browsing must never start a race or write a save. Match the confirmed preview to the starting grid.

**4.10 checks.** [Repeat the selector tests](docs/development.md#410-live-circuit-selection). The live foreground uses the saved chassis and paint with the race equipment for each discipline. The car-free scenery comes from the actual circuits. The [connection trial](prototype/lan/README.md) is separate from the game. Direct and forced-relay races have run on one machine. Two physical PCs, separate home networks and a decision about service ownership remain open.

#### 4.10.1 · Security and memory stability

The changes shipped in 4.10.2 address the six [memory findings](docs/security-and-memory.md), wheel confirmation and shutdown, package integrity, idle audio and graphics recovery. Check every interrupted run for a safe return home without restoring wheel force. Verify saves, handling, replay and offline play against 4.9.1 and 4.10.

**Local results.** The shadow test held one light and one pair of cache records through 300 preset changes. Eight scene visits released all eight renderers and scene graphs. The restart check covered 20 retries on one renderer. Time Trial and Practice each kept 64 recent results across 5,000 simulated laps. Separate browser checks recovered from WebGL loss in the selector and on all seven courses.

**Release checks.** The [4.10.2 results](releases/checks/4.10.2.md) cover the exact ZIP launched on Windows. The [GitHub Actions workflow](docs/security-and-memory.md#github-actions) repeats the automated checks for release tags and scans for new advisories weekly.

**Pending.** Test force feedback with a physical wheel and record 60 minutes of mixed play on a gaming GPU. The game and helper are unsigned. Publisher signing and timestamping remain open. Review the [pending physical checks](#outstanding-checks-for-the-411-playtest) during 4.11.

#### 4.10.2 · One continuous menu camera

Follow the same car from Home to Race, across all seven circuits and into Garage. Watch for a pause on first entry, a jump in lens or camera speed, a second silhouette, or a flash of the fallback picture. Interrupt the wing, orbital and dive transitions. Check both slow hovering and fast scrolling. Open Garage with the pointer, G and Y before and after confirmation, change the car and check the first race frame.

Repeat the [capture and input checks](docs/development.md#4102-menu-continuity) on Low and Ultra+. Measure cold entry, warm entry and paint changes on a Windows GPU as well as reviewing the controlled recordings. Carry forward the 4.10.1 release checks.

#### 4.10.2 follow-up · Menu motion restored

The driver confirmed that turning on Windows Animation effects restored the menu transitions. We reproduced the same behaviour with a fresh profile and a 4.9.1 test save. The [motion check](docs/playtests/4.10.2.md#missing-menu-motion) is closed for this report. The separate delay when changing paint or chassis stays in 4.11.2.

#### 4.11 · One Grand Prix on every circuit

[4.11.0 playtest notes and remaining checks](docs/playtests/4.11.0.md) cover the shared profile, controls and record classes. The public stable release remains 4.10.2.

**What the driver sees.** Replace the Special Event label with Grand Prix on every circuit, from Choose circuit and Start Grand Prix through race setup, pause, results, last race, help and the controls guide. Keep Road, Flight, Zero-G and Dive as descriptions of the course. Use one set of shared controls and settings across standalone races, weekends and series, including every World Tour round. Keep weather, lap count and series progress with the race. Preserve the live car in Race setup on each circuit, including the four that currently switch to a still image.

**One profile.** Make gearbox, steering and braking assistance, ABS, traction control, bindings, camera (including high chase), seat, field of view, motion, HUD and telemetry preferences follow the driver. Audit setup, audio, graphics and every other shared option from save through the simulation, including after landing. Carry over approach guidance wherever relevant. Show guidance separately from transmission. On old saves, preserve records and an untouched copy of the previous choices. Explain conflicting explicit selections once, let the driver choose the common preference and never silently enable an aid. Keep wheel force confirmation per session. Performance tests, replay and series rules must leave the profile alone.

**Pause → Settings.** Share the settings screen with the four circuits that lack it. Allow manual ↔ automatic and aid changes immediately, even mid-lap. Freeze the timer and simulation, mute engines and stop wheel force. Keep the checkpoint and resume in a safe gear for the current speed. Clear held shift or reverse inputs. Update feedback and HUD immediately. Track assistance used for each lap and for the full race, including Assist on lap one followed by Direct on laps two and three, so switching off an aid just before the line cannot earn an unassisted record.

**Transformations.** Before launch, show the active gearbox, guidance and approach in setup and repeat them in pause. Explain which controls take over in flight or underwater. Borealis should show the driver's chosen gearbox on pavement, how to control depth and when shifting resumes. This replaces the old automatic-only briefing. Check keyboard Q/E, pad B/A and sticks, remapped keys and wheel paddles during takeoff, touchdown, reset and pause. A single press must never trigger both actions.

**Upgrade check.** In the Windows package, leave Col du Vent with Manual and aids off, drive through the Borealis dive and return to pavement. Quit, relaunch and return to the mountain. Compare the actual controls with setup and pause. Repeat with fresh, 4.7 and 4.9.1 profiles, a deliberate Assisted choice, a World Tour round and a benchmark. Before changing guidance defaults, run the [uncoached landing checks](#48--landings-and-checkpoints) on the stable build. Record the effective Guidance and Approach before each attempt, then compare the candidate.

**Menu motion.** Offer System (default), Full and Reduced. Show the effective choice when following Windows. Keep the driving camera settings independent. Check Home → Race → Sirocco Park → Canyon Flight → Earthrise → Garage with each choice on both system settings. Compare a live preference change and a restart. Reduced must still show the correct car, equipment, livery and conditions instantly. Test the image fallback separately by simulating a failed preview.

**Replay comfort.** Make a steady Chase view easy to select before replay starts. Remember this independently of the driving camera. Keep it through seeks and restarts. Do not require a driver to sit through a disorienting shot to escape it.

**Proof.** Replace the blanket test for suppressing shifts with separate checks on pavement and in flight. Repeat the [three-second launch](docs/playtests/4.10.2.md#what-the-simulation-showed) on all seven. Inspect actual gear and assists as well as displayed values. Verify that the simulation receives the selected chassis, tyre pressure, wing settings, brake bias and spring stiffness before adding the tyre display. Drive Col du Vent → Borealis Sound → Canyon Flight → Earthrise → Port Azur with Manual, minimal aids and high chase. Include Sirocco Park and Frostfjord on the way back. Repeat all seven with defaults. Change one option in pause, resume, reset, retry, complete a Tour round, relaunch and check an upgraded and fresh save. Test a held input across every transition.

#### 4.11.1 · Controls and recovery

[4.11.1 playtest notes](docs/playtests/4.11.1.md) cover the controls, checkpoints, [spin measurements](docs/playtests/spin-recovery.md) and open hardware checks.

- **T / D-pad Down.** Put the same panel in the same place on all seven circuits. Keep load, temperature, wear and brake information readable where simulated. Distinguish the cold pressure set in Garage from any live measurement. Mark unloaded tyres clearly and add useful approach, drift or depth data during a transformation. Restore tyre data on contact. Keep gate, landing and recovery cues visible.
- **Space / LB.** Hold for a direct rear view in every driving phase. Release to the saved view. Keep right-stick look, steering, pitch, depth and replay bindings independent. Check the stick dead zone, pitch limits and smooth return to centre. Clear look input on pause, focus loss and disconnect. Compare trajectories with and without looking back.
- **Borealis reverse.** Brake to a stop underwater, release, then brake again for slow, steerable reverse thrust. Indicate direction and let forward input cancel safely. Preserve manual R and automatic reverse on pavement. Test both channels, walls, gates, resurfacing, reverse crossings, retries and replay. Prevent extra checkpoint or lap credit.
- **After a spin.** Compare a clean stop with 90°, 150° and 180° slides. Record tyre slip, velocity, body orientation, car position and camera separately through walking speed. Check low-speed tyre blending, wall separation and camera recentering one at a time. Repeat on flat ground and slopes, wet and dry, with and without aids. Braking alone on a flat, empty road must settle the car without an unexplained change of travel direction. Preserve genuine momentum, steering recovery, slope behaviour and deliberate reverse.

#### 4.11.2 · Garage, water entry and camera comfort

[4.11.2 playtest notes](docs/playtests/4.11.2.md) cover the four comparisons, reproduction steps and the remaining hardware checks.

**Garage.** Compare a first paint change, repeat paint, first chassis change and rapid reversals through all three chassis and eight liveries from Home, Browse and Ready. Time input to visible change, frame gaps, CPU and GPU cost, memory and disposal. Try material-only colour changes. Prepare the next model while the current car stays visible, swap when ready and discard stale requests. Keep the cache bounded. Require uninterrupted camera motion, one car, the last selection on the grid and no growth after repeated visits.

**Borealis.** Capture the first splash, repeated entry, underwater traffic and exit in cockpit and chase. Isolate first texture use, shader compilation, reflection passes, particles and audio. Preload only work shown to stall. Compare cold and warm runs on Low and Ultra+. On RTX 5060 at 1440p Ultra, repeat three times at fixed render scale. Keep the 60 fps target, 1% lows above 55 fps, GPU p95 below 14 ms where available and zero frames over 33.3 ms. Report the worst run. Keep cockpit clarity and gate cues.

**Instant replay.** Log the displayed camera, lap distance and elapsed time. Compare Director, Trackside, Flyby, Mechanism and driving cameras where available at 0.25×, 0.5×, 1× and 2×. Repeat at different car speeds to separate distance-based cuts from timed shots. Test longer holds at high speed, limits on rotation and zoom, and a steady fallback for obstructions. Inspect seeks and loops. Compare with Chase and require comfortable playback without changing the recorded trajectory.

**Earthrise finish.** Compare solo and traffic, ordinary crossings and the chequered flag, cockpit and chase, live and replay. Step through the same frames on Low and Ultra+. Isolate line markings, deck seams, lighting, shadows and actual effects before changing assets. Resolve unintended flashes and preserve deliberate contact cues.

#### 4.11.3 · Contact and zero-G pace

[4.11.3 playtest notes](docs/playtests/4.11.3.md) cover both cars in contact, the braking comparisons, Earthrise flight times and the remaining driver and hardware checks.

**Pavement.** Bring 4.9 barrier response, rotational impacts, friction and repeated-contact protection to the ground sections of Canyon, Frostfjord, Earthrise and Borealis. Separate the contact logic from the switch that also changes tyres and suspension. Preserve the feel of flight, orbital and underwater contact. Repeat the [4.9 handling checks](#49--handling-and-visibility), including the Port Azur throttle-only run. On each new stretch of pavement, repeat the offset hit, rear tap, squeeze and pile-up. Compare matched-speed wall riding against clean braking through the next straight. Verify controlled landings in traffic.

**Impact feel.** With camera shake off, distinguish a brush, a square hit and a side impact by angle and closing speed. A brush should preserve momentum. Sustained wall pressure should cost speed and grip even with steering help. Film both cars, including the rival recovering and rejoining. Match sound, rumble and restrained camera movement to impact strength. Reject repeated impulses from one scrape.

**Earthrise.** Use matched starts to compare the four rivals with Direct and Assisted runs at launch, mid-bend, the last ring and capture. Tune steering lines, thrust and braking by skill. Compare five clean runs per driver and guidance mode. Aim for the fastest clean rival to finish the flight within one second of the scripted Direct reference, then have both drivers judge whether the pace feels fair. Require valid rings, no resets, credible overtaking and room to brake after capture. Keep the same physical limits for everyone and retain clean 378 km/h docking. Avoid catch-up boosts or slowing down the player.

#### 4.11.4 · Choose the field and plan a season

[4.11.4 playtest notes](docs/playtests/4.11.4.md) cover all 38 grids, single weekends, season detours and the remaining driver and hardware checks.

**Field.** Use one selector across all seven Grands Prix. Count the player, so a duel reads “2 cars · 1 rival”. Deliver the original range of two through seven on roads and Solo through five on the four transforming courses. Keep seven and five as the respective defaults. Keep those maximums for 4.11.4. A later trial of six or seven cars on the four transforming circuits would need to demonstrate safe launches, gate recovery and landings first. Keep solo practice, Time Trial, qualifying, series, weekends and benchmarks unchanged.

Start and finish a race at every supported size. Match the count in setup, on the grid, in the HUD, on the map, in results, in replay and at rematch. Check spacing, AI, contact, overtakes, gate recovery and standings. Reject missing or extra cars. Reload 4.7 and current saves with Solo and five-car records. Check that the field choice survives a series detour and relaunch. Preserve existing ghosts and personal bests. Give each new field size on a transforming circuit its own records.

**Race Weekend.** Keep Race quick. Remove Weekend from the list of individual race types. Put the multi-race experience under Series → Championship, using the existing three- or six-round calendar of weekends. Preview practice → qualifying → race, points and the next round. Retain a single weekend under road Race setup → Sessions. Preserve Riviera Cup, World Tour, qualifying grids, saved seasons and last-race shortcuts. Have each driver find a sprint, a one-off weekend and a season without help. Keep the Home menu the same size.

#### 4.12 · Seven openings and a better finish

[4.12.0 playtest notes and remaining driver checks](docs/playtests/4.12.0.md) · [Test inventory](docs/test-inventory.md)

Compare 3.5 and 4 seconds with the current 6.6-second Port Azur introduction before making the other six. Reveal the harbour, trim the lingering close-up and retime any retained audio cue. Match the final shot to the first playable frame in the chosen seat, helmet, field of view or external camera. Frame the Col du Vent ridge, Sirocco skyline, Canyon bridge, Frostfjord glacier, Earthrise spaceport doors and Borealis ice channel with the actual grid and chosen weather.

**Starts.** Play on fresh starts, including series races. Allow immediate skip, ignore the held Skip input until release and honour Films off. Keep retries, Race again, practice, qualifying, time trials and benchmarks fast. On all seven circuits at 30 and 60 fps, test first starts and skips, night rain where available and off-centre grid slots. Reject clipping, camera jumps and lights or timing starting before the driver has control.

**Countdown.** Once the driving camera is ready, put five lights at the top of the screen on every grid. Show a large **3, 2** in red, **1** in yellow and **GO** in green, with all five lights changing together. Use the final three seconds of the existing start clock. Match the launch prompt, tones and any trackside lights to it. Green must coincide with release for everyone. Check a muted start, HUD off, pause and resume, skip, restart and Race again. A first-time driver should know when to go without relying on colour, sound or a view of the gantry.

**Finish and audio.** Follow the player across the line from a low trackside three-quarter angle. Widen to show the gap. Film a solo leader, a close second and a pack finish at both frame rates. Fall back to Chase if traffic or a wall blocks the view. Record sound from the final straight through standings to the next start. Try skip, Films off, Replay music on and off, and Race again. Fade the player and rivals quickly after the flag. Reject sustained revs, an automatic results tune, pops or a muted next start. Preserve normal driving audio and optional manual replay music.

**Opening music trial.** Compare a short, understated instrumental on Home with the silent opening in a separate listening test. Keep silence as the default. Consider an opt-in only if the drivers want it. Keep selection sounds off, avoid chip tunes and leave the flag and standings quiet.

#### 4.12.1 · Menus and leaving a race

[4.12.1 playtest notes and remaining driver checks](docs/playtests/4.12.1.md) · [Test inventory](docs/test-inventory.md)

**Find and change a setting.** Map where each D-pad and left-stick direction, Select and Back go on Home, Series, Browse, Ready, Race setup, Garage, Settings, pause and results. Skip hidden and disabled options. Ask each driver to change a preset, edit conditions and field size, find a weekend, change an aid mid-race and return. Compare presses, backtracking, wrong turns and requests for help with 4.11.4. Remove repeated choices. Keep Browse confirmation, quick starts and silent navigation. Restore focus to the action that opened each screen. Repeat the [menu stability checks](#regression-checks-for-later-releases), including diagonal stick travel, held buttons and device changes.

**Graphics.** Keep both arrow targets wide and stationary as labels change. Two clicks in the same spot on the left arrow must give High → Medium → Low. Cycle all five presets both ways with pointer, keys, D-pad and stick. Check one change per tap, controlled repeat, reversal, focus, pause and reload. Preserve legacy overrides until the driver changes preset. Check the saved value against the applied graphics on the next load.

**Leave race?** Before abandoning an unfinished race for Main menu or a series screen, name the destination and explain which progress will be lost. Default to Stay. Back, Esc or Cancel returns to the same paused selection with time and wheel force stopped. Require a fresh confirmation to leave. Test both race menus, held inputs, saved grids and Tour points. Keep ordinary Back and completed results free of this prompt.

#### 4.12.2 · Instruments and keyboard controls

[4.12.2 playtest notes and remaining driver checks](docs/playtests/4.12.2.md) · [Test inventory](docs/test-inventory.md)

**Gear and speed.** Show the engaged gear, including R, prominently beside speed in Low chase, T-cam, High chase and rear view on all seven circuits. Check Manual at speed with telemetry on and off, from 800 × 450 to ultrawide. Verify a rejected shift, a camera change and the first frame back on tyres. Show the active flight, jet or dive controls while shifting is unavailable. Preserve cockpit instruments and the driver's HUD choice.

Add **Settings → Speed units**. Save km/h by default or mph by choice. Switch during pause and relaunch. Check the wheel, HUD, pit limit, launch and docking advice, help, replay and lap comparison. A 60 km/h limit reads 37 mph. Keep the underlying speed, thresholds, timing, records and export units unchanged.

**Arrow keys.** Offer a piloting layout with ↑/↓ for pitch or depth and ←/→ for yaw, bank or steering as appropriate. Use W/S or their remaps for power and braking. Preserve the existing arrow driving layout on upgrade. Show the active bindings in setup and help. Ignore held keys until release when their role changes at takeoff, landing, pause or recovery. Verify Q/E shifts, custom bindings, menu navigation, replay seeking and right-stick look independently.

#### 4.12.3 · Driver control with aids on

[4.12.3 playtest notes and remaining driver checks](docs/playtests/4.12.3.md) · [Test inventory](docs/test-inventory.md)

Repeat the [seven starts](docs/playtests/louis.md#steering-and-braking) on the completed 4.11.x contact model. Reduce steering correction as the driver holds a deliberate input. Tune automatic braking separately against early and late braking into the same bend. Compare requested and applied steering, throttle and brake, line and stopping distance. Have a new driver try small corrections and an experienced driver deliberately miss the apex on keyboard, pad and wheel, dry and wet.

Keep ABS, traction control, pilot guidance and final approach choices independent. Check the aid history for records and compare aids-off runs with identical inputs. Retain the [throttle-only, wall-riding and recovery checks](#49--handling-and-visibility). Recheck landings, post-spin braking and deliberate reverse.

#### 4.12.4 · Warnings, lap times and pit stops

[4.12.4 playtest notes and remaining driver checks](docs/playtests/4.12.4.md) · [Test inventory](docs/test-inventory.md#4124-coverage)

**Contact and track limits.** A wall hit alone must leave a lap eligible for a personal best. Keep the physical speed loss and damage. Suppress repeated alerts during a scrape. Separate proximity arrows and impact cues from track rulings. Count a sustained four-wheel excursion once, then wait for a clean rejoin. Show the reason, **1/3**, then **2/3 · next +3 s**. On the third race offence show **+3 s applied**, restart the count and carry the time into classification exactly once. Compare raw and adjusted times in a close finish. In solo driving explain any invalid lap without a race penalty.

Save and reload a faster legal lap and ghost after a brush or a short reverse. A real cut, a cut followed by contact, recovery or pit service must still prevent a new best. Verify the same ruling in qualifying. Preserve gate and retry rules, previous bests and assistance classes. Check a second warning cycle, a lap boundary and a finish where the penalty changes position.

**Pit trial.** Compare service on and off only in standalone three-lap road races with fixed weather and damage off. When off, hide strategy and requests, suppress radio calls and keep rivals out too. Check tyre wear and results before adopting the change. Retain service for long races, changing weather, repairs, weekends and series. Defer the full overhaul to a separate playtest covering call and cancel, safe entry, queuing, tyres and repairs, release into traffic, a single timing crossing and saved results.

#### 4.13 · Practice lines

[4.13.0 playtest notes and remaining driver checks](docs/playtests/4.13.0.md) · [Test inventory](docs/test-inventory.md#413-coverage)

Offer Off, Corners and Full lap in Practice and Time Trial on all three roads. Default to Off. Indicate braking, coasting and acceleration with both shape and colour. Calibrate legal entry, apex and exit paths against quick valid laps in dry and wet conditions, with different tyres and grip. Have each driver follow the line for a full lap on every road in both dry and wet conditions. Check track limits, the finish seam, braking distances and readability. Replaying identical inputs with the line on and off must preserve physics, timing and record eligibility.

#### 4.13.1 · Reading the cars

Light the rear lamps under braking and dim them on release. Keep the rain signal distinct. Give a loaded gear change or backfire one brief flame at the exhaust, timed to the sound. Check rejected shifts, reverse, jet propulsion and replay seeks for false flashes. Follow the player and rivals on dry and wet pavement, live and at quarter speed.

Inspect the connection from each front hub to the chassis on all three cars. Make the uprights and wishbones visible through full lock, suspension travel and transformation. Check Garage and chase views. Refine rival helmets, visors, livery colours and seating under the canopy. Inspect the closest replay angle and a full grid on Low and Ultra+.

#### 4.13.2 · Streetlights and underwater sound

Compare current spacing with roughly half as many streetlights on busy night stretches. Match poles, light pools, rain and reflections. Keep the braking boards, apexes, rival silhouettes and start lights readable. Compare the same cockpit passes and frame times before choosing spacing per circuit.

At Borealis, compare muting the continuous bubble sound with short, quieter bursts at entry and exit. Listen through both channels, in traffic, in reverse and in replay. Keep waterjet, wake and current cues audible. Repeat the 4.11.2 splash and frame-time checks.

#### 4.14 · Canyon Flight

Keep the two flight gates, projected landing X, target and 110 m margin to the cutoff. Preserve at least the present 250 m of braking room after the cutoff. Change the return leg first. Try linked ridge bends, a bridge straight long enough to pass and a tightening uphill hairpin with a late apex back to the grid. Compare overtaking after touchdown and before the hairpin in daylight and night rain. Leave Frostfjord's route and handling intact.

#### 4.15 · Earthrise

Open right, sweep left through the first ring and take the long rising right through the second. Reverse left then right on the descent to the third ring. Keep all three gates offset. Line up early on a long, clear docking straight. Add a banked left-right section through the station, returning to level ground before the last grid slot. Compare pilot sightlines, coasting with the stick alone, rival pace, two-wide capture, first braking point and the line crossing. Repeat the [4.9.1 docking checks](#491--circuit-selection-and-earthrise) up to 378 km/h.

**Both layouts.** Prototype each route with simple geometry before detailing it. Compare the old and new laps with both drivers. Check that each new bend creates a decision about line, speed or passing. Verify metre distances, world-to-course projection, scenery, collisions, every gate and retry, AI, map, preview, cameras, replays, timing, weekend or Tour progress and performance. Give each new layout a separate record identity. Keep old times and ghosts archived and never run them against different geometry.

Repeat the [uncoached approaches](#48--landings-and-checkpoints). After a warm-up, each driver gets five Direct + Manual attempts per course. Aim for at least three clean landings per driver with every miss explained. Repeat with guidance and with traffic. Retain the old layout until the new one passes.

#### 4.16 · Borealis Sound

Prototype linked underwater bends between the slipways. Give the shallow Ice Slot an early turn-in and the deeper Current Channel a sweeping approach that sets up a pass before the merge. Keep both depth choices, three gates and room to resurface. Race each route alone and in traffic, Direct and Assisted. Compare line choice, split times, overtakes and sightlines against the original before adding scenery.

Stage small shoals close to the car and larger fish farther beyond the bends. Use the existing wildlife to judge scale and motion at race speed. Keep gates, rivals and the exit clear in daylight and Aurora. Repeat the 4.14–4.15 layout checks, including AI, map, previews, replay and Tour progress. Test reverse crossings, every retry, ghost splits and wet braking after resurfacing. Check the 4.11.2 performance targets. Give the layout its own record identity and keep existing times and ghosts with the original course.

#### 5.0 · Private racing

**Lobby.** Start with a dry Port Azur sprint. Check compatible versions before the guest joins. Show the host's car beside an empty guest spot, then bring in the guest's actual car. Use a front three-quarter view and stagger the cars by about half a car length. Show both noses, chassis, liveries, names, Host / Guest and Ready in the same order on both screens. Check matching paint and leave room for race settings. Synchronise car changes and clear readiness when race settings change. Start the shared countdown only after both drivers confirm.

**Race and recovery.** Keep the camera, controls and HUD local. The host settles positions, penalties, finishing order and times. Test a guest disconnect and mid-lap rejoin, host departure and timeout separately. Explain what happened to each driver and verify which options to rejoin or rematch remain available. Run a solo race with the service unavailable and verify that it starts, finishes and saves. Keep multiplayer results out of offline records and seasons.

**Scope.** Expand to other roads once Port Azur is reliable. Defer public matchmaking, larger online fields and online racing on transforming circuits. The Grand Prix naming change does not expand the initial network trial.

Keep the network prototype outside the offline build. Complete the [private connection checks](docs/security-and-memory.md#before-wider-multiplayer-tests) before expanding beyond trusted test networks. Secure invitations, authenticate and encrypt connections, and close idle sessions on direct and relayed routes.

Run the packaged build on two Windows PCs. Swap hosts, change liveries, join and leave, and inspect both screens from Low at 720p through ultrawide. Race door to door, switch windows, finish in both orders, disconnect and rematch. Repeat with 100 ms round-trip latency and 2% packet loss. Require matching penalties and results, no duplicate impacts and no frozen host simulation. Demonstrate a full race across two home networks before advertising internet play.

### How to judge each build

- **Drivers.** Run the same short session with defaults, then with manual gears and minimal aids. In the air, use Direct + Manual. Collect each driver's impressions separately. Log the device, conditions, unexpected assistance, recovery time, unexplained resets and every point where someone needed help.
- **Evidence.** Keep matching clips from 4.6, the previous build and the candidate. Include cursor motion, cockpit view, replay and audio. Compare the same manoeuvre, weather and camera side by side.
- **Hardware.** Check new and upgraded saves, packaged Windows startup, controller and wheel behaviour, audio and frame times on a gaming PC alongside automated tests. Record which checks still need hardware or a second player.
- **Release evidence.** Repeat the [security and memory checks](docs/security-and-memory.md#github-actions) for the exact Windows ZIP. Update the single [Security checks link](docs/security-and-memory.md#public-results-for-players) with build-specific results, checksum, run and outstanding limitations. Keep the earlier reports and follow the [distribution checks](#regression-checks-for-later-releases), including preservation of 3.7.

## [4.8 · Landings and checkpoints](releases/4.8.0.md)

- **Canyon Flight and Frostfjord.** Compare daylight and night rain from the same final-ring positions as 4.6. From the last ring, show the distance to the red cutoff, 110 m beyond the mint target. Keep the gate message clear of that readout. Touch down just before and just after the cutoff. Check braking room for the first corner and a specific reason for each miss. If drivers still lack time, move the final ring earlier or extend the runway, then repeat the test.
- **Earthrise.** Check every grid slot from cockpit and chase. Keep the grid level and the bend banked. From the final ring, check projected drift, deck alignment, speed band and early brake cue. Try fast, slow, high and off-centre docking and both edges of the capture window. Verify one clear correction per miss and distinct Manual, Cues and Assist behaviour.
- **Recovery.** Miss each ring in turn and repeat with a manual reset (**R / X**), including lap two and a Tour round. Return to launch only before the first ring. Restore a safe heading, altitude, speed and vehicle configuration at the last cleared ring with room to correct the next manoeuvre. Check brief protection from traffic. Preserve clock, lap, gate order and record invalidation. Repeated retries must give no extra speed or gate credit. Retest Borealis Sound recovery.

After a warm-up, give each of two drivers five uncoached Direct + Manual approaches per course on Canyon Flight, Frostfjord and Earthrise. Aim for at least three successes out of five per driver per course, with every miss explained. Keep manual control throughout. Recheck assisted runs and retain the candidate for comparison.

## [4.7 · Quiet menus and reverse](releases/4.7.0.md)

- Sweep from World Tour to Back and back again. The buttons stay still. Check mouse, keyboard and controller navigation with the master volume up. Race and replay sound should still work.
- Move across Earthrise on the way to Start. The preview returns to your chosen course. Start an orbital event, then look for Last race on Home and Grand Prix beside the previous road in Choose circuit.
- Back out of a wall on the flat and on a hill. In manual, downshift from first at a stop. In automatic, brake to a stop, release and brake again. Test with default assists and with the aids off.
- Try the same manoeuvre on open tarmac at each special event. Check the warning near the deployment area and the return to normal flight, docking and dive controls.

### Regression checks for later releases

- **First-time navigation.** Test every new or changed menu from a fresh profile using only a controller, then a keyboard. Reach each visible action, back out, and return without a focus trap. Keep focus visible and distinct from the saved choice. Selecting in place keeps the cursor on that row. Restore the originating control on return. Check both directions with optional rows present and absent, then switch to pointer input. Include a first-time drive without prior knowledge of shortcuts. Repeat on a returning profile.

- **Menu stability.** On Home, Series, Choose circuit, setup, Garage, Settings, pause and results, reserve space for empty and wrapping help text. Sweep each pointer path 20 times in both directions at 800 × 540, 1280 × 720, 1680 × 720 and 2560 × 1440. Include the path between World Tour and Back, edges and corners. Click, hold, back out and switch between mouse, keyboard and controller. Require zero layout jumps, stray activations or navigation sounds, even with the master volume up. Keep menu music off. Verify race starts, engines and optional replay music separately. Keep the audio tests and controls guide current.
- **Race memory.** Start a fresh profile on Port Azur and check the remembered road on an upgraded profile. Repeat a special event on each. Cross Earthrise, leave the list, back out, visit Tour, run a benchmark and relaunch. Compare the Home label, last road, chosen format, weather and actual grid. Hover must never change the saved race.
- **Reverse.** With keyboard, controller and wheel, back out after a spin and a nose-first stop on flat and sloped roads. In manual, downshift at rest and upshift to leave R. In automatic, stop, release and brake again. Check the first-use hint, speed cap, shift lockout, reset button, lights, pits and special-event transitions. Crossing the line backwards must never earn extra lap credit.
- **Distribution.** Have a newcomer find, download and start the actual Windows ZIP without coaching. Verify its checksum and the [latest release](https://github.com/Joshbomb75/apex-riviera/releases/latest) link before updating the download link. Keep the default branch aligned with the tested release. Keep the prominent Windows x64 download, screenshot, three launch steps, unsigned-build guidance, controls and issue link current. Archive old material, check references before deleting assets and preserve old tags, galleries and downloads, including 3.7.

## Development builds after 4.2

Each version has its own build. The [4.2](https://github.com/Joshbomb75/apex-riviera/releases/tag/v4.2.0) and [3.7](https://github.com/Joshbomb75/apex-riviera/releases/tag/v3.7.0) releases remain available separately.

| Version | What to try |
| --- | --- |
| [4.3 · Paddock](releases/4.3.0.md) | Choose a circuit from Race, start it, then reopen Race. Check the saved selection and both new canopy photographs. Try a low tracking view of the moving lift gear. |
| [4.4 · Race display](releases/4.4.0.md) | Follow the same map and cue layout through all seven events. Try the two channels at Borealis Sound, then scrub through the fork in replay. |
| [4.5 · Coastal Run](releases/4.5.0.md) | Compare the opening track with its arcade arrangement, try the caption-only engineer, pass through the Earthrise launch doors and visit Sirocco Park at night. |
| [4.6 · Menu restoration](releases/4.6.0.md) | Check the live grid and livery, preview every condition and use the controller to repeat a race. |

### Playtest priorities

- Run **Settings → Graphics → Performance test → All seven** at the same resolution and preset as the earlier build. Compare first and repeated runs, especially frames over 33.3 ms at water entry and launch. Software rendering cannot predict frame times on a gaming GPU.
- Check the curved pressure shells in cockpit and chase views. Watch for clipped sightlines and sudden changes where the glass meets the side rails.
- Compare the 4.2 and 4.6 Home cameras with the same save. Change paint, cycle all road lighting options, switch quickly between events and verify the actual race matches the preview.
- In 4.6, a quiet tick accompanied each new highlight. The 4.7 menus are silent. Test the master mute, cinematic cues and replay music separately.
- Check wheel calibration and force feedback on a physical device. Keep each build in its own folder. The normal desktop builds share progress.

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
