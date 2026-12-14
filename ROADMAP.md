# APEX Riviera roadmap

The next goal is a championship that carries a season from one race weekend to the next. The road racing milestones come first. Canyon Flight follows the 1.0 release as an optional event.

| Version | Focus | Scope |
| --- | --- | --- |
| 0.4 | Simulation and immersion | Tyre behaviour, changing wet surfaces, cockpit, audio and graphics |
| 0.5 | Race weekends | AI, qualifying, pit strategy, DRS, hybrid power and penalties |
| 0.6 | Circuits and cars | Three venues, chassis and liveries, plus the short Riviera Cup |
| 0.7 | Wheel support | Wheel and pedal calibration, paddle bindings and opt-in Windows force feedback |
| 0.8 | Expanded championship | A season built from full weekends, saved standings and round-by-round results |
| 1.0 | Road racing release | Handling, opponent behaviour, performance, usability and reliability across the full game |
| 1.1 | Canyon Flight | A new circuit combining racing on the ground and piloted flight over a canyon |

Future version numbers describe the intended order. The 1.1 number is provisional.

## Canyon Flight

[Watch the 15-second concept film](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.mp4) · [Download the interactive 3D preview](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.html)

[![Papaya AX-27 in the air over the river](media/canyon-flight.jpg)](https://github.com/Joshbomb75/apex-riviera/releases/download/v0.7.0/Canyon-Flight.mp4)

From the approach straight the driver can see two gates hanging over the canyon. Wing sections slide out of both sidepods and pivot into place before the ramp. The car leaves the cliff, banks across the river, flies through the gates, and touches down on the opposite plateau. The wings fold away as the suspension settles. In the preview, scrub from 1.25 to 3.95 seconds to see how the hinge and telescoping sections move.

The film and the standalone viewer use a scripted path and the game's AX-27 model. The 0.7 racing game has three road circuits. The following work belongs to the future playable event.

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
