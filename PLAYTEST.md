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
