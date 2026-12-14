# APEX · Riviera Grand Prix 0.3

The goal is a playable original single-seater race on a Mediterranean street circuit, with the driver's seat as the primary view. The [Astra announcement](https://openai.com/index/introducing-gpt-6-3-astra/) inspired the night lighting, rain and moving cameras. The track, car, crew, signage, teams and camera choreography were created for this game.

## What changed in 0.3

**Driving.** At 120 simulation steps per second, the model estimates the vertical load at all four contact patches. Braking shifts load forward and cornering loads the outer wheels. Speed increases downforce, while steering, braking and driving torque compete for grip at each tyre. One wheel can lock before its neighbour. Rear wheelspin and tyre saturation affect the car's rotation. Grade, banking, kerbs and wet conditions alter the response. Braking and steering assistance, ABS and traction control are separate switches. Press T for live tyre loads and slip warnings.

**Cockpit.** Four damped springs use the wheel loads and the ground height beneath each wheel. Front and rear impacts are separated by the wheelbase. The wheel hubs, suspension links, car body, driver's head and mirrors move in response. The steering wheel displays speed, gear, revs, pedal inputs and grip warnings. Settings > Camera & seat previews changes to seat height, reach, field of view, halo, head movement and corner look-ahead. Gamepads with a compatible vibration actuator can signal kerbs, tyre slip and contact.

**Graphics.** Three.js renders the scene in WebGL 2. The wet surface reflects the cars, painted kerbs and light banks, with moving raindrop rings. Light shafts, spray, haze, bloom, speed blur and separate daylight and night colour grading add depth. Visor beads refract the scene, respond to airflow and merge as they move. The marina includes animated spectators and flags, garage crews and yacht interiors. The simulation has a wet night and a dry afternoon.

**Performance.** The RTX 5060 preset caps the 3D view at 2560 × 1440. It uses a 2048-pixel shadow map, reduced-resolution wet reflections, shorter visibility ranges in secondary views and a 24 Hz mirror refresh target. Render scale goes from 70% to 100% in 10% steps and leaves the interface at display resolution. The preset is available on any compatible GPU. It does not detect the installed card or require NVIDIA software.

## Driving and review

Grand Prix has six opponents, three laps, a grid flyover and a finish sequence. Time trial has unlimited solo laps. The game saves separate dry and wet records for 0.3. An existing profile can carry its preferences forward while retaining older lap records separately.

The replay samples all seven cars at 30 Hz and retains up to 30 seconds in memory. Each wheel's rotation, travel and load are interpolated independently. Cycle through Director, Cockpit, Low chase, T-cam, High chase and Trackside. Droplets are simulated again on a seek. The live session stays paused.

## Test plan for the Windows PC

The development environment can package the Windows x64 application, run full simulated races, check software-rendered frames in Chromium and exercise the bundled game using the matching Linux Electron runtime. Physical gamepad vibration, audio balance, Windows launch and actual RTX 5060 frame rates still need a hardware test.

1. Set Night rain, Cockpit and the RTX 5060 preset at 100% scale. Run Performance test. It warms up for two seconds before measuring the next 20 seconds. Resizing the window restarts the test.
2. Aim for steady 60 FPS. Check the displayed render size, the graph, 1% low, 95th and 99th percentile frame times and the number of frames exceeding 33.3 ms. GPU timing appears when available. The refresh rate, compositor and background tasks affect the result.
3. For inconsistent pacing, try 90% scale and repeat with the same weather, camera and display. Try Medium if necessary. If the baseline is smooth, compare High for higher-resolution reflections and shadows.
4. Start a dry Time trial. Switch off Braking & steering assist, leaving ABS and traction control on. Try several laps, then disable each remaining aid individually. Compare front locking, rear traction and stopping points. Repeat in Night rain. In the simulation, a straight stop from 200 km/h with the aids off takes about 58 m dry and 74 m wet.

## Model limits

This is an original racing game with estimated tyre and aero response. The forces have yet to be calibrated against real car telemetry. Motion is circuit-relative with automatic gears and sideslip limited to about 22 degrees. Racing wheels and steering force feedback are unsupported. Road reflections approximate the local grade and can shift on distant crests. The desktop build is unsigned.
