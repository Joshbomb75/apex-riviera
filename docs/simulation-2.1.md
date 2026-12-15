# APEX Riviera 2.1

The design goal is a legible, immersive driver's view at speed. Port Azur, Col du Vent and Sirocco Park are original circuits with fictional teams, cars and branding. Its night racing and moving cameras were inspired by the [Astra announcement](https://openai.com/index/introducing-gpt-6-3-astra/).

See the [roadmap](../ROADMAP.md) for circuit graphics and flight development.

## Borealis Sound and World Tour

The same 120 Hz clock drives tyre contact on the submerged slipways and waterjet thrust, drag, buoyancy and steering between them. The course uses a shared longitudinal coordinate for both lines. Reference depths set the guide and gate centres. Direct controls use velocity and fin input. Only final ramp capture helps align the car. Underwater handling is a game model tuned for the route.

The World Tour is a separate seven-round championship. Each event uses the same five driver IDs and awards 25, 18, 15, 12 and 10 points. The player must cross the line to save a round. At that instant drivers still on course are ranked by progress. The dive comparison stores its own timed segment, keyed by mode, conditions, guidance, field and distance.

See [playtest notes](../PLAYTEST.md) for the automated inputs, graphics checks and Windows links.

## Earthrise

The orbital course combines the road solver with free motion relative to a rotating frame. Test lateral drift with thrust off, vertical impulses, a three-lap run in traffic, an off-centre approach and magnetic capture. Check the canopy, jets, auxiliary thrusters and wheel in live and replay views. The simulation has a designed corridor, simplified rotation and guided docking. The gate layout and controls are tuned for an approximately 50-second lap.

## Canyon Flight and Frostfjord

Test a 3-lap event in rain. Hold throttle with neutral steering and pitch in Assisted. Confirm all cars extend their wings, clear every gate, settle on their suspension and fold the wings. Use the replay to compare the cockpit and flyby views through a gate. In Direct try an early descent and a hard touchdown, then check the approach reset, timer and record eligibility. Verify that your championship grid, road records and selected road weather survive a return to the main menu.

The standalone event uses a standard flight setup for the selected car, two-axis guidance and a simplified lift and drag model. Opponents manage airborne spacing. Airborne contact uses separate approximations for the wings and body. Follow a rival through the same gate to feel downwash and roll. Flight recordings hold up to five minutes and omit audio. Wheel force feedback is disabled for the event.

## Changing skies and coaching

Choose a nine-lap race in Changing conditions. Compare staying out against following the pit advice. Check that traffic displaces water, the forecast changes with simulation time and radio prompts match tyre decisions. Verify that fixed weather records remain intact.

In Time trial, compare two clean laps in the same chassis, changing the front wing setting before the second lap. Check sector totals and the largest loss on the graph, quit, reload and confirm persistence. Invalidate the next lap and verify the reference stays put.

## Road release

Run the six three-lap events with the same benchmark inputs. Check whether traffic touches repeatedly, how rivals share an entry and whether a recovery puts the player in front of incoming cars. Try the optional guide on dry and wet tyres. Test a conflicting keyboard binding, restart and reload a saved custom key. Verify a corrupt preferences field cannot take out an otherwise valid season.

## Circuit comparison

Run the six-sample cockpit test at 2560 × 1440 on Ultra. Compare the two conditions within each circuit and retest the slowest one. Use npm run test:landscapes to reproduce matched camera checks. Software rendering verifies geometry and shader compatibility. Actual frame budgets require the target GPU.

## Championship testing

Start the mixed six-round season and save a qualifying grid. Quit and reopen the game. Begin the race, call for service, then check the stored grid, finish, best lap, stops, penalties and points. Enter a replay and return to the results. Confirm the same race is scored once. Check the provisional title rank against the current race order and completed rounds. A recovery or track penalty may change the official result. Returning to the standalone Race weekend and the Riviera Cup should leave their earlier records intact.

## Wheel testing

Use a dry solo session. Verify neutral, both lock positions, pedal endpoints and paddle edges with force disabled. Check steering on the same bend with assists enabled and disabled. On a secured, compatible DirectInput wheel, start at 2.5% nominal force. Test the centering direction, front-end washout, kerbs, pit handover and pause. Unplugging should pause play and revoke motor permission. Verify reconnect, focus loss, restart and keyboard fallback. The driver and motor behaviour require physical testing.

## Circuit and car testing

The circuit selector reads the same centreline and DRS detection zones as the race. Change from Port Azur to Col du Vent, try the descent on cold tyres and then on warm tyres, and test high-speed braking in Sirocco Park. Switch from the low-drag Kestrel to the higher-downforce Manta and compare the same two corners. The AX-27 is the original neutral setup. All cars share the same power unit and seven-driver grid. The Cup is a short three-round competition with saved points.

## Race testing

Use Practice to learn the circuit. In Qualifying, compare a valid lap against the six simulated reference laps. Race from the resulting grid. Watch the DRS indicator on the longest straights from lap two in dry weather. Deploy energy, observe recovery under braking, request a stop and choose a replacement tyre compound. Watch the service crew in replay. The pit limiter, steering and tyre service are automatic. The race ends when you finish. Rival positions still on track are provisional at that time.

## What to test

**Driving.** At 120 Hz the simulation estimates each contact patch's slip, temperature, tread wear and load. Vertical wheel motion affects contact and downforce. A car ahead can reduce front grip even while the slipstream helps straight-line speed. With assists off, a power slide can become a complete spin. The car can finish facing up the track. Press R to recover, retaining tyre wear and heat. Compare cold and warm tyres in a dry time trial. Try a lower gear on corner entry and check that unsafe downshifts are rejected.

**Surface and rendering.** A 128 × 2048 map holds the water displaced by tyres and the rubber they leave. The contact model and shaders share track coordinates and drainage. In Night rain, the scripted shower reaches a lull around 98 seconds and builds again near 195 seconds. Compare the grip on a repeatedly swept path with the puddles beside it. Temporal anti-aliasing uses depth, camera and vehicle motion and rejects history on cuts. Inspect the sidewalls, mirrors, distant buildings, moving observation wheel and nearby rivals at speed.

**Cockpit.** A helmet perspective follows the driver's head and includes a lens rim. Shift paddles and fingers move with gear changes. The four wheel readouts show temperature and remaining tyre life. T opens an overlay with percent wear, which increases as the remaining-life bars shorten. H hides the HUD. Press V to pull a visor tear-off on Medium or higher. Check that the shift lights and gauges stay visible at your preferred seat position.

**Audio.** Synthetic engine harmonics, intake, turbo, gearbox, road, air, rain and tyre slip mix with nearby cars, Doppler effects and reflections. The English engineer lines were rendered offline with CMU Flite and stored as narrowband audio. Try listening for the pitch change during an upshift and the tyres starting to slide before you see the car push wide.

**Performance.** On one user's machine the stable 0.3 RTX 5060 preset in a 2560 × 1440 wet cockpit run averaged 59.9 FPS, with a 58.9 FPS 1% low and 6.8 ms mean GPU time. The 0.4 preset raises reflection scale from 41.5% to 55%, shadow resolution from 2048 to 3072 and the mirror target from 24 to 40 Hz. Repeat the same two-second warmup and 20-second sample. Compare average and 1% low FPS, hitches and available GPU timings. P95 GPU time is the 95th percentile of the GPU samples, taken on every fourth render when the driver exposes a timer. Changing the scoring target does not change VSync. The reported 0.6 Ultra sample at 2560 × 1440, 100% scale in Port Azur, Night rain, Cockpit recorded 59.9 FPS average and 58.8 FPS 1% low. Of 1,199 frames, zero exceeded 33.3 ms. Mean GPU time was 6.7 ms and p95 was 8.1 ms against 16.7 ms for 60 FPS. Preserve the Ultra preset as a baseline. The result suggests GPU headroom in this scenario. The refresh cap and short sample leave uncapped throughput and performance on other tracks open for testing.

## Limits

The physics model uses circuit coordinates and simplified contact and aero estimates. The handling and steering forces have no calibration against a real car's telemetry. Optional road damage models front-wing impacts and replacement. The rest of the car remains mechanically intact. Track water is a normalized film estimate. Road replays retain 30 seconds with vehicles sampled at 30 Hz and track condition at 1 Hz. Visor water is recreated on seek. Temporal reconstruction uses approximate vehicle bounds and may leave trails. Reflections approximate local road grade. The unsigned Windows build uses Electron and WebGL 2.
