# APEX · Riviera Grand Prix

The first goal is a complete, repeatable race from the driver's seat. The setting is a fictional Mediterranean street circuit. I used your description of the cockpit, speed, handling and scenery as the brief. I didn't have the trailer clip to compare against.

## First playable build

1. **Driving feel.** Run the simulation 120 times per second independently of drawing the scene. Vary grip with speed, share it between steering and braking, and include aerodynamic drag, drafting, kerbs and contact. Provide analog steering and triggers plus a gentler keyboard response. Leave braking and steering assistance on for the first lap, with an off switch in Settings.
2. **Driver's view.** Model the car, steering wheel, mirrors, suspension and animated hands in 3D. Put speed, gear and engine revs on the wheel. Link the camera to acceleration and kerbs and let the driver adjust movement, field of view and halo visibility. Add chase and overhead car cameras.
3. **Race.** Build one 2.805 km course with 12 corners, elevation, a marina, a grandstand and an uphill city section. Start seventh in a three-lap race, or practice alone with a saved personal best. Generate engine, shift, tyre, kerb, wind and rival sounds during play.
4. **Windows delivery.** Bundle the WebGL 2 renderer and its local assets in a portable Electron x64 app. Keep the simulation and game data on the PC. Provide four graphics settings and a repeatable performance test.

## Testing on the RTX 5060

The cloud computer can build the Windows package and run simulation, rendering and desktop checks on Linux. It has no NVIDIA graphics device. Testing the exact Windows executable, graphics driver, physical gamepad and speaker mix needs a Windows computer. Your existing system is enough for that step.

- Start with High at 1920 × 1080 or 2560 × 1440. Select Performance Test from the main menu. It drives automatically, allows two seconds for warm-up and measures the next 20 seconds. Keep the same camera and display settings when comparing runs.
- Aim initially for 60 frames per second with consistent frame times. Check the average and the slowest 1% of frames. The test measures application frame intervals, including any display refresh cap. This target is unverified on the 5060.
- If the average falls below 60 or the game stutters, try Medium. If High feels smooth, compare Ultra. Render width and shadow detail are the main costs. A faster display or higher target frame rate makes these trade-offs more noticeable.
- Compare two laps with assist on and two with it off. Check steering corrections, braking distance and visibility through tight turns. Review audio balance, trigger range, and camera movement before changing handling.

## Where to invest next

Prioritize the Windows test results and driver feedback. A matching clip would help tune lighting, camera position and the impression of speed. The current handling model follows a circuit-relative path with simplified lateral dynamics, automatic gears and limited spin angles. A more demanding simulator would need independent wheel loads, tyre slip curves and calibration against real telemetry. A wheel and pedals would be useful for developing force feedback. No extra cloud service is required for this single-player build.
