# APEX · Riviera Grand Prix

## Version 0.2

The goal is a playable original single-seater race on a Mediterranean street circuit, with the driver's seat as the primary view. The [Astra announcement](https://openai.com/index/introducing-gpt-6-3-astra/) inspired the night lighting, rain and moving cameras. The environment, race rules, camera choreography and vehicles were built specifically for this game.

- **Conditions.** Start with a wet night Grand Prix. A main menu switch brings back the dry afternoon race and time trial. Best times are kept separately. On the same local profile, a best time from 0.1 is credited to the dry track.
- **Handling.** Physics runs at 120 Hz. The car has aerodynamic grip, drag, drafting, tyre response, a shared braking and turning limit, kerbs and wall contact. Rain adds water drag and reduces grip. The braking preview, driver aids and all six opponents use the selected tyre model. An unassisted full stop from 200 km/h on the straight in the simulation takes about 75 m wet and 56 m dry.
- **Graphics.** Three.js renders to WebGL 2. A local reflection camera follows road grade and banking. Water distorts the reflection of the cars and 153 pairs of light banks. The camera integrates highlights, bloom and shutter blur. The wet track has passing tyre spray, helmet droplets, a lit marina and matching generated sound.
- **Cameras.** Four driving views include cockpit, low chase, T-cam and high chase. An optional flyover introduces the starting grid. The finish film uses the actual last seconds of the race. The replay records vehicle state at 30 Hz for up to 30 seconds. It interpolates on playback and offers two additional views, Director and Trackside.
- **Delivery.** The game runs locally inside a portable Electron app for Windows x64. It needs no online service, account or extra installation.

## Testing on the RTX 5060

The cloud computer can package the Windows app, simulate full races and run the rendering and desktop tests on Linux. It does not have the user's Windows driver or an RTX 5060. A physical gamepad, sound mix and actual frame rates need to be evaluated on the intended machine.

1. Start on High at 1920 × 1080 or 2560 × 1440. Select Night rain, then Performance test. It measures frame intervals for 20 seconds after a two-second warm-up. Use the same camera and display settings for comparisons.
2. Aim for a steady 60 frames per second and review the 1% low result. The app measures frame intervals, including the display refresh limit. This is a target, not a measured result on the 5060.
3. If High stutters, try Medium. If it feels smooth, compare Ultra. Reflection resolution, shadows and antialiasing all affect performance. Low uses procedural highlights in place of a reflected view.
4. Try two laps per weather condition and compare visibility, braking distance and steering corrections. Start with assist on. A controller enables progressive steering, braking and throttle.

## Limitations and next development

The simulation uses circuit-relative motion and simplified tyre forces with automatic gears and limited spin angles. Real telemetry, separate wheel loads, more detailed tyre slip and hardware testing would help calibrate a more demanding simulator. The reflected camera approximates the road surface locally, so distant reflections can shift over crests. Replays stay in memory. Physical racing wheels and force feedback are outside this build.
