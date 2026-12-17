# Apex Riviera development plan

**17 December 2026**

From the 4.13 playtest to private racing, seven polished circuits and an offline career.

**Base review targets** &nbsp; [30 December · 4.16](#p08)  /  [25 January · 5.0](#p15)  /  [9 March · Complete candidate](#p25)

[Milestone calendar](#p03)  ·  [Forecast](#p04)  ·  [Working brief](#p27)  ·  [References](#p30)

<a id="p02"></a>

## 02 · What we are building

*Direction · THE DECISION*

One car should feel familiar on the harbour wall, above a canyon and under the ice. Each place should teach a move worth practising and give two friends a reason to race again.

*Reference · [Port Azur  /  A fixed landmark can teach a turn even after the guide line disappears.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/port-azur.jpg)*

### Keep the next six builds intact

Finish the active 4.13 draft and the ordered work through 4.16. Preserve the existing checkpoints, acceptance criteria and separate verified packages. After 4.16, test a different production method on one expressly scoped update.

### Fund the second pass

Plan for three parallel assignments with one integration owner. Spend the first time saved on a second drive, an independent review and the weakest scene. The calendar assumes work can overlap after the trial. It gives no credit for a further 2x gain.

### Make a season worth returning to

The first long-term target is a private Port Azur rematch, seven polished circuits and a complete offline career. Keep all existing circuits, chassis and paints available. A new player can race immediately and discover the campaign later.

### Sections

- [03 · Dates and forecast](#p03)
- [05 · Roadmap through 4.16](#p05)
- [09 · Studio and quality](#p09)
- [13 · Menus and multiplayer](#p13)
- [16 · Seven art briefs](#p16)
- [21 · Story and rewards](#p21)
- [25 · Acceptance and risks](#p25)
- [27 · Working templates](#p27)
- [28 · Saving time in 4.x](#p28)
- [29 · What 2x requires](#p29)

> **Starting position**
>
> 17 December 2026. The stable Windows download is 4.12.0. The last accepted development build is 4.12.4. The 4.13 work is provisional. This proposal changes no active goal or release.

[Back to milestones](#p03)

<a id="p03"></a>

## 03 · Milestone calendar

*Calendar · DEC 2026 / MAY 2027*

Read down through P1, then follow networking and world development in parallel. They meet at C3. Each review date is a target decision. A missing test keeps that milestone open.

| ID | Milestone | Blocks | Start | Ready | Review | Rework | Page |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | 4.13  Practice lines | 2 | 17 Dec | 17 Dec | 17 Dec | 18 Dec | [5](#p05) |
| A2 | 4.13.1  Cars and rivals | 2 | 18 Dec | 18 Dec | 18 Dec | 20 Dec | [5](#p05) |
| A3 | 4.13.2  Light and sound | 2 | 19 Dec | 19 Dec | 19 Dec | 22 Dec | [5](#p05) |
| A4 | 4.14  Canyon Flight | 4 | 20 Dec | 21 Dec | 22 Dec | 26 Dec | [6](#p06) |
| A5 | 4.15  Earthrise | 5 | 23 Dec | 25 Dec | 26 Dec | 31 Dec | [7](#p07) |
| A6 | 4.16  Borealis Sound | 6 | 27 Dec | 29 Dec | 30 Dec | 6 Jan | [8](#p08) |
| P1 | Studio trial | 6 | 31 Dec | 2 Jan | 3 Jan | 12 Jan | [9](#p09) |
| N1 | Two PCs on a LAN | 4 | 4 Jan | 5 Jan | 7 Jan | 19 Jan | [14](#p14) |
| N2 | Secure invitations | 8 | 8 Jan | 11 Jan | 11 Jan | 25 Jan | [14](#p14) |
| N3 | Lobby and race recovery | 12 | 12 Jan | 17 Jan | 18 Jan | 4 Feb | [15](#p15) |
| N4 | 5.0  Private racing | 8 | 19 Jan | 22 Jan | 25 Jan | 15 Feb | [15](#p15) |
| W1 | Menu navigation | 8 | 4 Jan | 7 Jan | 8 Jan | 19 Jan | [13](#p13) |
| W2 | Canyon art trial | 6 | 9 Jan | 11 Jan | 12 Jan | 25 Jan | [16](#p16) |
| W3 | Three road circuits | 14 | 13 Jan | 19 Jan | 20 Jan | 5 Feb | [17](#p17) |
| W4 | Two flight circuits | 10 | 21 Jan | 25 Jan | 26 Jan | 13 Feb | [18](#p18) |
| W5 | Orbit and ice | 12 | 27 Jan | 1 Feb | 2 Feb | 23 Feb | [19](#p19) |
| W6 | Seven circuit review | 6 | 3 Feb | 5 Feb | 6 Feb | 1 Mar | [20](#p20) |
| C1 | Story and Garage trial | 12 | 7 Feb | 12 Feb | 13 Feb | 11 Mar | [21](#p21) |
| C2 | Seven chapter career | 20 | 14 Feb | 23 Feb | 25 Feb | 27 Mar | [22](#p22) |
| C3 | Practice and rematch | 8 | 26 Feb | 1 Mar | 2 Mar | 3 Apr | [24](#p24) |
| F1 | Full game candidate | 10 | 3 Mar | 7 Mar | 9 Mar | 12 Apr | [25](#p25) |

| ID | Owner | Requires | Review days | Key result |
| --- | --- | --- | --- | --- |
| A1 | Driving | — | 0 | All three roads in dry and wet, identical physics |
| A2 | Vehicles | A1 | 0 | Readable brakes and correct suspension travel |
| A3 | Art and audio | A2 | 0 | Night landmarks and dive cues stay clear |
| A4 | Level design | A3 | 1 | Two passing choices and a safe landing |
| A5 | Level design | A4 | 1 | Three gates and a fair two-wide approach |
| A6 | Level design | A5 | 1 | Both routes work and old records survive |
| P1 | Integration | A6 | 1 | Three changes reviewed in one Windows build |
| N1 | Network | P1 | 2 | Both finish orders and a host swap |
| N2 | Network | N1 | 0 | Expired invites fail and sessions close |
| N3 | Multiplayer | N2 | 1 | Matching results after rejoin and rematch |
| N4 | QA lead | N3 | 3 | Two homes and offline fallback verified |
| W1 | UX | P1 | 1 | Focus returns correctly on every device |
| W2 | World art | W1 | 1 | Drivers prefer the pass and see the landing |
| W3 | World art | W2 | 1 | Three distinct roads with legible brake cues |
| W4 | World art | W3 | 1 | Two different skies and clear approaches |
| W5 | World art | W4 | 1 | Docking and resurfacing remain readable |
| W6 | QA lead | W5 | 1 | All seven venues pass a matched full tour |
| C1 | Game design | W6 | 1 | Two missions and one first purchase survive restart |
| C2 | Game design | C1 | 2 | All chapters work with assists and old saves |
| C3 | Driving and UX | C2 N4 | 1 | Quick retry and private best of three |
| F1 | Integration | C3 | 2 | Clean install, upgrades and final driver review |

*December dates are in 2026. January onward is 2027. Ready means ready for the named test. Review means the planned acceptance decision. Rework shows the later scenario on page 4. Select a row to open its brief.*

> **Why the blocks differ**
>
> Allow two blocks for a focused change and verification. A route gets four to six for rough geometry, a drive, revision and regression tests. A multi-course art pass gets ten to fourteen. C2 reserves twenty for writing, five new chapters and full runs. Re-estimate from actuals after A6.

[Back to milestones](#p03)

<a id="p04"></a>

## 04 · How much time to allow

*Calendar · CAPACITY*

Reserve two 7.5-hour development blocks per active stream per calendar day. This leaves nine hours for handoffs, machine contention, downtime and work that overruns. Treat these as planning allowances.

| Work | Start | Review |
| --- | --- | --- |
| Ordered 4.x playtests | 17 Dec | 30 Dec |
| Studio trial | 31 Dec | 3 Jan |
| Private racing | 4 Jan | 25 Jan |
| Navigation and art | 4 Jan | 6 Feb |
| Career | 7 Feb | 25 Feb |
| Final integration | 26 Feb | 9 Mar |

| Decision | Base | More rework | One block daily |
| --- | --- | --- | --- |
| 4.16 decision | 30 Dec | 6 Jan | 9 Jan |
| Private racing | 25 Jan | 15 Feb | 23 Feb |
| All seven circuits | 6 Feb | 1 Mar | 19 Mar |
| Full career | 25 Feb | 27 Mar | 23 Apr |
| Complete candidate | 9 Mar | 12 Apr | 14 May |

### What the dates include

Each stream gets the blocks on page 3, rounded up to whole days, plus explicit review days. A block is elapsed time for an assignment, even when several specialists contribute. A normal driver session fits inside a working day. Reserve 30 to 45 minutes most days and longer hardware sessions by appointment.

### Where the estimate can move

The rework case adds 35% to block demand before rounding and two more days at each two-PC appointment. The slower case assumes one block daily with normal review access. Neither is a confidence interval. Change the calendar after A6, P1 and the first network test.

> **Reading the forecast**
>
> The dated plan is most useful through A6. Allow late January to mid-February for 5.0 and March to mid-April for the full candidate at the requested pace. A failed technical trial can move these windows further.

[Back to milestones](#p03)

<a id="p05"></a>

## 05 · The next three playtests

*Current roadmap · A1 - A3 / 17 - 19 DEC*

Begin with the active 4.13 candidate. Keep the three versions separate so we can tell whether a change in how the road reads comes from the line, the car or the lighting.

*Reference · [Col du Vent  /  Night rain is the test for competing light sources.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/summit-wet.jpg)*

### A1 · 17 Dec · Practice and Time Trial

Finish Off, Corners and Full lap on all three roads. Keep Off as the default. Use shape and colour to distinguish brake, coast and accelerate. Calibrate against quick legal dry and wet laps over different grip and tyre states. Reproduce any provisional test on the final candidate.

### A2 · 18 Dec · Read the car ahead

Separate brake and rain lamps. Time one exhaust flash to the loaded shift or backfire. Seek the replay through reverse, rejected shifts and jet mode. Inspect the front suspension through steering lock and transformation on each chassis. Check rival seating and visors on Low and Ultra+.

### A3 · 19 Dec · Light and sound

Compare existing night lighting with roughly half the streetlights on busy sections. Retain brake references, reflections and rival silhouettes. Compare silent bubbles with short entry and exit bursts at Borealis. Listen for jets and currents in traffic, reverse and replay.

### Driver assignment

Have each driver follow the line for a complete dry and wet lap per road. Then remove it. Ask which reference they used to brake. Watch a close rival live and in quarter-speed replay. Log the first cue they missed before suggesting a fix.

> **Hold the handoff**
>
> Identical inputs must keep physics, timing and record eligibility unchanged. Hold for a lost preference, false flash, unreadable braking point, hidden waterjet cue or missing required evidence. Keep individual signed-off results for A1, A2 and A3.

[Back to milestones](#p03)

<a id="p06"></a>

## 06 · Canyon Flight

*Current roadmap · A4 / 20 DEC - 22 DEC*

After the landing, a driver should have a choice. Use the bridge to complete a pass now, or protect the inside of the tightening uphill hairpin and take it on exit.

*Reference · [Current Canyon Flight  /  Keep the familiar flight sector and change the return first.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/canyon-day.jpg)*

### 01 · Record the old lap

Capture a matched approach, landing, first braking point and return in daylight and night rain. Record field, aids, camera, lap distance and faults. Save an existing best time and a Frostfjord control run.

### 02 · Build the road with simple geometry

Try linked ridge bends, a passing straight over the bridge and a late apex to the grid. Keep both rings, the projected landing X, the target and 110 m to the cutoff. Preserve at least 250 m of braking room after the cutoff.

### 03 · Test the pass before detailing the bridge

Put the rival ahead by the same gap. Try the move after touchdown and again before the hairpin. Compare overtakes, forced contact, exit speed and available braking room. Reject a bend if it only adds steering input.

### Protect the other course

Canyon and Frostfjord share a course module. Compare the old and new Frostfjord centreline, gates and recorded inputs. Confirm its handling and record eligibility survive the Canyon work.

> **Decision on 22 Dec**
>
> Use the approach protocol on page 7 and the layout checks on page 8. Keep the original if either passing choice fails or the extra scenery hides the landing reference. Save the approved route before commissioning the detailed art pass.

[Back to milestones](#p03)

<a id="p07"></a>

## 07 · Earthrise

*Current roadmap · A5 / 23 DEC - 26 DEC*

The outer arc should reward an early line through three offset rings. The player needs enough time to see the deck, settle the car and race another driver into the station.

*Reference · [Earthrise  /  Use the bright rim of the planet for scale. Keep the final approach visually quiet.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/earthrise.jpg)*

### 01 · Set the geometry

Try a shallow dogleg and rising outer arc. Follow the third ring with an unobstructed docking straight. Add a banked left-right through the station, returning to level ground before the last grid slot.

### 02 · Challenge the docking model

Coast with the stick alone. Compare centre and edge captures, two-wide arrivals and clean approaches up to 378 km/h. Check first braking distance and rival pace. Seek through touchdown and the finish to isolate any flash.

### 03 · Compare uncoached attempts

For Canyon and Earthrise, give each of two drivers a warm-up and five Direct plus Manual attempts per course. Aim for at least three clean landings each. Explain every miss and repeat with guidance and traffic. Record each driver separately.

### If the approach fails

First move the obstruction or improve the early sightline. Retest with the original controls. Only reopen guidance or handling when a replay shows a physical cause. Keep a comparison clip of the failed approach.

> **Decision on 26 Dec**
>
> Accept when the last gate sets up the dock, both cars can arrive fairly and all layout checks pass. Preserve previous record identities. Move the human session if holiday availability changes.

[Back to milestones](#p03)

<a id="p08"></a>

## 08 · Borealis Sound

*Current roadmap · A6 / 27 DEC - 30 DEC*

Make the two channels genuinely different. The shallow route asks for early turn-in. The deeper sweep should let a patient driver set up a pass just before the merge.

*Reference · [Borealis Sound  /  Stage movement outside the line connecting the car, gate and exit ramp.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/borealis.jpg)*

### Prove both lines before adding wildlife

Prototype linked bends between the slipways. Keep both depths, three gates and room to surface. Compare split times, sightlines and passes alone and in traffic with Direct and Assisted controls. Try reverse crossings, every retry and braking on wet tyres after resurfacing.

### Build the scene around the winning geometry

Use small shoals close to the edge and bigger fish farther beyond the turn. Inspect both channels in daylight and Aurora. Test the deepest car and the widest camera. Reject an effect that hides a rival or stutters at first entry.

| All three new layouts | Required comparison before replacing the original |
| --- | --- |
| Route and rules | Measure length, projection, collision, gates, retries, AI and both passing lines. A reverse crossing cannot award extra progress. |
| Presentation | Rebuild the map and preview. Verify every opening, moving camera, replay seek, sightline and the actual finish. |
| Saved history | Use a new layout identity. Keep legacy times and ghosts with their geometry. Resume an old Tour and check new results after restart. |
| Performance | Run matched conditions and compare the worst pass. Apply the specific Borealis hardware targets on page 20. |

> **Decision on 30 Dec**
>
> Record separate verdicts on Canyon, Earthrise and Borealis. Leave failed replacements inactive. Preserve the accepted playtests and open hardware list. The studio experiment starts at the next clean checkpoint.

[Back to milestones](#p03)

<a id="p09"></a>

## 09 · The first parallel build

*Studio · P1 / 31 DEC - 3 JAN*

Use one small, visible improvement to test the studio. Give three specialists the same question. Can a new driver select Canyon Flight, identify the landing and understand a missed attempt?

### Agree on the unit of delivery

At the clean checkpoint after A6, record one proposed Windows playtest with three internal checkpoints. Keep the same individual failure cases and independent review. This changes the number of intermediate downloadable packages. It requires an explicit change to future scope if the queue still calls for separate playable versions.

| Assignment | Own these files or decisions | Promise to the other two |
| --- | --- | --- |
| Navigation | Separate the picker focus helper from the course card generator. Preserve the visible behaviour. | Deliver a focus trace for Browse, Ready, Garage and Back. Avoid edits to rendering. |
| Art | Compare two treatments of mist near the second Canyon gate, using the accepted layout. | Keep the cue and camera fixed. Provide the current pass, alternatives and their worst frames. |
| Driving | Build replayable tests of a clean and a missed approach. Use a read-only record of driver inputs and outcome. | Supply gate and touchdown events to testers. Preserve the physics, assists and retry rules. |

### 1-2 · 31 Dec · Establish the baseline

Record a complete run and agree on edited files. Start the three assignments in independent working copies. Each should expose a failure against a control or explain the behaviour it preserves.

### 3-4 · 1 Jan · Integrate early

The coordinator brings in one reviewed change at a time. After each, run a quick navigation check, launch Canyon and inspect the replay. Keep each checkpoint runnable. Test the combined candidate before investing in more visual detail.

### 5-6 · 2 Jan · Verify one package

Freeze the combined source, run the full applicable suite and compare recordings. Give reviewers the original brief. Verify the exact Windows download. On 3 Jan, collect driver feedback and decide whether this workflow deserves a second trial.

> **If the three changes interfere**
>
> The coordinator returns to one change at a time. Keep both independent checks. Let other authors explore alternatives in isolation. Restart parallel integration only after reproducing the conflict, assigning one owner and testing the fix. Replan both streams if they must run in sequence.

[Back to milestones](#p03)

<a id="p10"></a>

## 10 · Who owns the game

*Studio · STAFFING*

Give each discipline a continuing backlog and each milestone an owner who stays with the experience from its first rough version through the final drive. Rotate the authors when the work changes.

| Active role | Authority and limits |
| --- | --- |
| Creative director | The project owner chooses the player experience, approves scope changes and decides on publication. Review short paired clips and try the build before signing off. |
| Coordinator | One person or agent owns the queue, integration, shared files, estimates, evidence and final handoff. Protect existing branches and preserve progress on interruption. |
| Three authors | Each owns a bounded change, its failure case, local tests and a critique of the weakest result. Work from an agreed base. Request a shared change from the coordinator. |
| Gameplay tester | Drive the unchanged baseline and the candidate. Inspect actual picture, audio and controls, including interactions between features. Keep evidence separate from the authors. |
| Independent reviewer | Reconstruct the requirement, examine the diff, challenge passing tests, reproduce reported faults and retest the correction. Leave implementation to the authors. |
| Seventh slot | Use a specialist for a blocking diagnosis, performance capture or a fourth isolated task. Leave it free when review or compute is saturated. |

### How the assignments rotate

For A4 to A6, assign layout, course-specific art and tests within the active version. After P1, reserve one author for networking and two for the offline group. UX can pair with world art or vehicle engineering. Once N4 passes, return the network slot to offline testing or tools.

### One queue for combined changes

Give the more fragile change first access to the shared tester. Queue the second if both need the same machine. During 24 to 26 January, prioritize the two-home N4 test. W4 can prepare footage on separate compute and finish review afterward.

> **The staffing limit**
>
> Three authors, a coordinator, a gameplay tester and a reviewer use six concurrent agent roles. The human creative director is separate. This assumes one shared review team. Additional self-contained teams need their own compute and independent reviewers.

[Back to milestones](#p03)

<a id="p11"></a>

## 11 · Where to refactor first

*Studio · ENGINEERING*

The 4.12.4 scan found 184 reachable JavaScript modules and 535 import links with no cycles. Eight of the last nine development steps touched both main.js and flight/event.js. Start with those coordination points.

### 01 · Before a new route · Version the layout

Keep course ID separate from geometry revision. Expose length, sampling, gates and recovery markers. Preserve special functions for docking and depth. Use a legacy save fixture to prove old ghosts cannot race new geometry. Include only the minimum needed in A4.

### 02 · P1 and W1 · Separate screen decisions

Give the picker a course count or lightweight catalogue. Calculate phase, selected row and next action independently of loading a preview or saving state. Leave input devices and the live camera in the game. Migrate one flow at a time.

### 03 · W2 · Give art an isolated scene

The Frostfjord and Borealis renderers use a noise texture from Canyon. Move that helper only when shared edits would interfere. Capture all three before and after. Reuse the game renderer for the preview and keep disposal tests for repeated visits.

### 04 · N3 and C1 · Publish the final race result once

Have the owner of classification produce an immutable result with run ID, mode, layout, assists, retries, penalties and finishing order. Keep private races separate. Let career read eligible offline finishes. A replay cannot create a new result.

### First file assignments

Give menuFocus.js to UX, flight/canyon.js to art and the input fixtures to driving. Reserve main.js and flight/event.js for integration. Keep changes to flight/course.js with level design. Exercise the shared texture in flight/fjord.js and dive/sound.js.

### Where the evidence stops

In an isolated check, replacing the picker’s course models with an empty list of the same length matched all 2,704 simulated navigation cases. The menu and handling shortcuts also passed 70 and 73 checks. Real focus, camera timing and physical controls remain separate tests.

> **A limit on architecture work**
>
> Freeze player behaviour for each extraction. Match a before-and-after trace and name the independent task it enables. Stop the extraction if it grows into a general engine rewrite or offers no measurable coordination benefit.

[Back to milestones](#p03)

<a id="p12"></a>

## 12 · How we will measure speed

*Studio · MEASUREMENT*

Use elapsed time to reach an independently accepted result, including repairs discovered in the following week. Keep the feature list and test coverage visible so smaller jobs cannot masquerade as faster development.

### What we know today

The gap between the 4.12.1 and 4.12.4 evidence finishes was about 10 h 21 min. The three later successful Windows runs occupied about 77 minutes. Overlap and unobserved attempts limit attribution. The draft CI trial saved 4 min 47 s on average in two paired runs and consumed more runner time.

| Measure | How to record it | Action |
| --- | --- | --- |
| Elapsed time | For a comparable scope, time the brief through acceptance. Add subsequent repair time once. Track integration waits separately. | Divide the prior median time by the trial median. A 2x gain means half the elapsed time. |
| Rework | Log each return after first review, its cause and the minutes to fix and retest. Count new defects found in seven days. | If severity or rework increases, fix the cause before expanding the team. |
| Quality | Track missed regressions, coverage changes, uncoached failures, frame-time regressions and approval of the visual pass. | Any new regression or missing required proof holds the candidate. |
| Capacity | Record runner minutes, concurrent browsers, throttling, queue time and the slowest review. | Add a fourth author only when reviewers and hardware have headroom. |

### Run a fair experiment

Log A1 to A6 now. Use the three closest earlier packages for comparison only when risk and scope match. Compare three combined trials at P1, W1 and W2. If earlier tasks differ too much, repeat a representative change privately in both workflows. Report raw times alongside any ratio.

### Know when to expand

After three trials and a week of follow-up per trial, require no new escaped material defects, no increase in typical repair time or review wait, and faster acceptance. Then try a fourth assignment for one cycle. Revert if these conditions fail.

> **Overnight target**
>
> A hypothetical 18-hour task needs 2.25x speed to fit eight hours. The observed 18 hours was an unfinished run. Treat twofold speed as an experiment and threefold speed as a stretch goal. Never use the clock to waive a failed check.

[Back to milestones](#p03)

<a id="p13"></a>

## 13 · One menu journey at a time

*Player experience · W1 / 4 JAN - 8 JAN*

A driver can choose a different circuit, try a livery and come back to the exact decision they left. Starting a race always takes a fresh, intentional press.

*Reference · [Port Azur  /  Keep the selected car and conditions continuous from the picker to the grid.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/azur-golden.jpg)*

| Journey | Expected result | Try to break it |
| --- | --- | --- |
| Race and Browse | Moving focus changes the preview. Start remains unavailable until confirmation. | Hold a stick diagonally, switch to mouse, move over a dimmed row and press Right. |
| Ready and Garage | The confirmed circuit stays fixed. Returning restores the right focus, sky, paint and setup. | Reverse changes quickly. Finish loading an old preview after the new one. |
| Pause and Back | An unfinished race explains the loss and defaults to Stay. Cancelling preserves the same lap. | Open Settings from every discipline, change an aid, disconnect a pad and return. |
| Results and rematch | Repeat the actual event with one intentional choice. Series and practice keep the last race shortcut intact. | Enter a weekend, leave early and reopen Race with a different device. |

### Run the usability session

Give a first-time driver and a returning driver the same tasks without hints. Ask them to change weather, find a weekend and change the field. Log wrong turns, presses, time and questions. Repeat on keyboard, mouse, pad and wheel, with reduced motion and from 720p to ultrawide.

> **Acceptance on 8 Jan**
>
> Both drivers should complete the three tasks unaided with no new wrong turns relative to baseline. Any accidental launch or discarded progress blocks acceptance. Keep silent navigation and recheck the exact path after relaunch.

[Back to milestones](#p03)

<a id="p14"></a>

## 14 · Two drivers on real hardware

*Private racing · N1 AND N2 / 4 - 11 JAN*

Begin with a single dry Port Azur sprint in the separate prototype. The same-machine experiment proved useful behaviour, but the first important result is both physical drivers finishing independently.

*Reference · [Port Azur  /  Keep the first network race dry, familiar and mechanically equal.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/azur-dry.jpg)*

### N1 · 4 to 5 Jan · Rehearse the two-PC test

Repeat live throttle and host movement. Check the input sequence at the host and both local cameras. Use equal AX-27s, Medium tyres and the same aids. Keep contact off. Use only a trusted private network while the prototype lacks wider security protections.

### 6 or 7 Jan · Reserve 60 minutes

Allow ten minutes for matching versions, input and clocks. Race twice with opposite finishing orders. Swap the host, repeat and interrupt one guest. Capture both screens, route, latency, corrections, stalls and classifications. Redact invite details. A host that stops when a guest fails is a blocker.

### N2 · 8 to 11 Jan · Protect private invitations

Require authenticated, encrypted connections before wider trials. Verify invitations expire, seats cannot be reused improperly and late traffic cannot control a car. Bound traffic and session life. Check that direct and relayed sessions close when idle or finished.

### Decide who runs a relay

Default to a controlled test with no public hosting commitment. Before offering a hosted service, document who pays, who patches and monitors it, how an outage is handled and what the measured traffic costs. Keep the offline game fully functional with the network unavailable.

> **If the session is unavailable**
>
> Hold N1 and shift the network dates. Keep the offline schedule moving. A replacement single-machine test can help diagnose behaviour but cannot count as the two-driver result.

[Back to milestones](#p03)

<a id="p15"></a>

## 15 · From invitation to rematch

*Private racing · N3 AND N4 / 12 - 25 JAN*

The first multiplayer build succeeds when two friends can find each other, finish in either order, recover from an interruption and immediately want another race.

| Window | Build in this order | What must be true |
| --- | --- | --- |
| 12 to 14 Jan | Lobby and identity | Show an empty guest slot. Check versions before joining. Stagger the cars by half a length. Show both noses, names, roles, chassis, paint and readiness, even with matching liveries. |
| 15 to 17 Jan | Start, finish and recovery | Invalidate readiness on race changes. Require both confirmations. Keep the camera, HUD and response local. The host decides penalties, times and order. Check both screens from Low at 720p through ultrawide. |
| 18 Jan | Review the failure paths | Exercise a guest rejoin, host departure, timeout and window switch separately. Explain the next action on both PCs. Repeat after a rematch. |
| 19 to 22 Jan | Freeze the Windows candidate | Test the actual package on separate PCs. Run the healthy connection and an impaired run at 100 ms round trip with 2% loss. Compare corrections and finishes. |
| 23 to 25 Jan | Two homes and a retest | Use the secured private route. Try direct where available and force relay. Swap hosts, finish in both orders and reconnect mid-lap. Repeat a full race after any fix. |

### Book a 90-minute appointment and a fallback

Allow 15 minutes for both installs, 25 for normal races, 25 for interruptions and relay, then 25 to compare evidence and retry. Keep the other two days for diagnosis or a second appointment. These slots are proposals and have not been booked.

### Keep the private race fair

Introduce contact only after clean independent finishes. Check for duplicate impacts and a frozen host. Two players must see the same classification. Then disconnect the service and start, finish, save and reload a solo race. Multiplayer must leave offline records and seasons untouched.

> **5.0 decision on 25 Jan**
>
> Hold any claim about internet play until the cross-home race passes. Leave public matchmaking, larger grids and transforming circuits for a separate decision. If a public relay is infeasible, document exactly which private connections were proven.

[Back to milestones](#p03)

<a id="p16"></a>

## 16 · A repeatable art review

*World art · W2 / 9 JAN - 12 JAN*

Aim for believable surfaces, vivid colour and architectural variety. At racing speed the driver should recognize the course before reading its name. A braking board must always be easier to find than a decorative light.

*Reference · [Canyon Flight  /  The second gate through touchdown becomes the first reference sequence.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/canyon-wet.jpg)*

### 01 · 9 Jan · Record the original

Lock the approved geometry, camera, seed, clock, field, weather, speed and graphics preset. Capture opening, cockpit, chase, replay and preview. Use a separate clean pass for performance. Keep the originals and their hashes.

### 02 · 10 Jan · Explore ten inexpensive treatments

Try a small set of silhouette, mist, material and lighting variations, changing one factor per comparison. Automatically flag hidden cues, broken timing, missed gates, stutters and missing resources. An artist inspects the flagged frames and the full pass.

### 03 · 11 to 12 Jan · Shortlist two and drive them

Show the control and two finalists without labels. Alternate order between drivers. Ask when they first spotted the landing X and which pass they want again. Keep the original if neither improves the experience. Repeat the winner in rain, traffic and the low preset.

> **What would justify tenfold exploration**
>
> Compare viable alternatives per elapsed hour and compute cost with the previous art method. Count only treatments that survive the driving tests. Ten variants in a batch is a starting experiment. It does not establish a tenfold improvement.

[Back to milestones](#p03)

<a id="p17"></a>

## 17 · Three roads in distinct light

*World art · W3 / 13 JAN - 20 JAN*

Protect the braking references first. Give each road a memorable reveal and a material that belongs to its setting. Spend the final pass on the places where a driver needs to see another car.

### 13 to 14 Jan · [Port Azur](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/azur-golden.jpg)

Open a cool street onto warm water. Place a moving ferry beyond the Ferris wheel and catch sunset on teak and chrome. Use a fixed wall seam as the repeatable reference.

In rain, watch the rear lamps against the reflections. Remove the glint if the lamps disappear.

### 15 to 16 Jan · [Col du Vent](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/summit-dry.jpg)

Layer the valley with mist, leaving the limestone ridge sharply lit. Reveal a rival on the lower switchback through a gap in the trees.

Brake into the descent in both directions of camera travel. Keep fog below the sightline from the board to the apex.

### 17 to 18 Jan · [Sirocco Park](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/dune-golden.jpg)

Let a solar canopy throw broad shade onto terracotta concrete. Give the technical infield a band of turquoise tile. Place heat shimmer beyond the racing surface.

Inspect the fastest straight at low resolution. Slow the rhythm of the shadows if they flicker across the cockpit.

> **19 to 20 Jan · Choose what stays**
>
> Compare the three roads in day, golden hour and night rain. Repeat the same brake inputs with the practice line off. Name each course from an unlabeled two-second clip. Refresh menus, preview backdrops and fallback images only after art approval.

[Back to milestones](#p03)

<a id="p18"></a>

## 18 · Two ways to read the air

*World art · W4 / 21 JAN - 26 JAN*

Canyon should teach height through light and shadow. Frostfjord should teach wind through motion. Both need an unmistakable landing reference. Keep the two approved flight models unchanged.

*References · [Warm stone and spray at Canyon Flight](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/canyon-day.jpg) and [Dark basalt and blue ice at Frostfjord](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/fjord-wet.jpg)*

### 21 to 22 Jan · Canyon Flight

Frame the suspension bridge through the second gate so the road is familiar when the car returns. Give the rival a readable silhouette in deep shade. Keep spray on the edge and let the landing X occupy clean space. Bring back tyre noise at contact, then test the pass before the uphill hairpin.

### 23 to 24 Jan · Frostfjord

Open a blue ice wall onto warm windows beneath the viaduct. Let fine snow trace the direction of the actual wind. When the wind changes, the visible cue should change with it. Keep the approach lights steady against dark basalt. Preserve the distinct third gate and route.

| Comparison | Look for this in the recording |
| --- | --- |
| First attempt | The driver spots the landing early enough to correct. Compare the moment of recognition, direction of input and remaining distance. |
| Guidance and traffic | Compare manual and guided flights behind a rival. Neither weather nor a wing may hide a gate long enough to force a retry. |
| Shared assets | Check both flights and the Borealis surface after a shared texture change. Repeat camera cuts and rapid menu switches on Low and Ultra+. |

> **25 to 26 Jan · Decide together**
>
> Use a fresh independent replay while the 5.0 appointment has priority. Retain an effect only when it improves the scene and preserves approach success. A rendering delay moves W4 rather than borrowing the network test results.

[Back to milestones](#p03)

<a id="p19"></a>

## 19 · Orbit and ice

*World art · W5 / 27 JAN - 2 FEB*

Use the biggest reveals when the driver has room to look. Let the world go quiet just before docking or breaking the surface. The car and the next target must still be clear.

*References · [Earthrise above the city lights](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/earthrise.jpg) and [Borealis under the aurora](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/dive-aurora.jpg)*

### 27 to 28 Jan · Earthrise

Use a station truss to mask part of the planet. Reveal its bright rim and a coastline of city lights as the outer arc opens. Reduce surrounding movement along the docking straight. Test the horizon from both cars in a two-wide capture. Verify that the station bank returns to level before the grid.

### 29 to 30 Jan · Borealis Sound

Give the Ice Slot a pale jade ceiling and the Current Channel an ink-blue sweep. Distinguish them by shape and depth even with colour removed. Place a turning shoal beyond the merge. Surface into the aurora, with droplets clearing before the first braking cue.

### 31 Jan · Listen through the transition

Compare the mix from the cockpit and chase cameras. Jet pitch and docking contact should locate the Earthrise touchdown. Waterjet, current and tyre sound should mark the three stages of the dive. Compare replay against the original at full speed before slowing it down.

### 1 Feb · Check the worst frame

Trigger the first visit on a cold launch, then repeat under heavy traffic. Compare texture upload, shader warm-up and particles to a warm pass. Inspect the worst frame manually. A smooth replay cannot clear a stutter in live driving.

> **2 Feb · Decide on the final scenes**
>
> Keep both routes readable from a small screen and at high speed. Recheck lighting in previews and the finish film. Drop individual effects before accepting poorer frame pacing or a harder-to-see gate.

[Back to milestones](#p03)

<a id="p20"></a>

## 20 · A full tour before signoff

*World art · W6 / 3 FEB - 6 FEB*

Drive all seven circuits in sequence. A scene that works on its own can still leave the next one with missing audio, a stale forecast or too little graphics memory.

*Reference · [Sirocco Park  /  Repeated arch shadows make a useful test for shimmer and cockpit contrast.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/sirocco-park.jpg)*

### 01 · 3 Feb · Fresh start and upgrade

Open one new profile and one upgraded profile. Cycle all seven previews and 16 lighting variants. Change paint, chassis and settings rapidly. Check the last car and weather selected against the next grid. Preserve the last standalone shortcut through a Tour detour.

### 02 · 4 Feb · Tour and replay

Drive the same short route with defaults and with Manual plus minimal aids. Use Direct and Manual approach where relevant. Compare supported night conditions. Interrupt a Tour, resume and compare standings with a continuous run. Inspect camera cuts, audio and results.

### 03 · 5 Feb · Physical checks

Reserve 60 minutes for the Windows gaming GPU session. Log frame times, memory, handles and audio after each return Home. Reconnect a physical wheel, switch focus and interrupt graphics. Force stays off until fresh consent. Record hardware and driver versions.

### The Borealis performance target

Use RTX 5060, 1440p Ultra and fixed render scale. Repeat three times and report the worst run. Target 60 fps, 1% lows above 55 fps, GPU p95 below 14 ms where available and no frames over 33.3 ms. Keep unavailable measurements open. These numbers apply to the documented Borealis trial.

> **6 Feb · Review all seven**
>
> Keep the accepted artwork, rejected treatments and reasons in a short venue record. Verify the combined candidate against every active requirement. If hardware is unavailable, distinguish a software pass from hardware validation and move the affected decision.

[Back to milestones](#p03)

<a id="p21"></a>

## 21 · The reserve seat

*Career · C1 / 7 FEB - 13 FEB*

A team offers you one drive at Port Azur. The team’s regular driver has left notes in the cockpit. The rival who passes you at the harbour turns out to be the person who can teach you how to beat them.

*Reference · [Port Azur  /  A familiar waterfront becomes the opening chapter of a private rivalry.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/azur-wet.jpg)*

### 7 to 8 Feb · One invitation

Put Story in Series with a clear Continue action. The first note reads, “Watch the harbour wall. When the shade ends, look for the gap.” Finish the sprint to earn the Canyon invitation. Offer a Ferris wheel emblem for an optional clean pass. Keep all seven circuits open in Race and World Tour.

### 9 to 10 Feb · One rematch

At Canyon the rival takes the safe landing. Give the player room to carry speed onto the bridge. Finish after clearing the gates to progress. Award a copper wing motif for a first-try clean landing using any permitted guidance. Keep the earlier lesson available for practice.

### 11 to 12 Feb · One meaningful choice

Show a short results breakdown and let the driver choose a paint in Garage. Restart the game, retry a chapter, lose storage access and recover. Verify ownership, guidance, the actual equipped paint and chapter progress. Keep the alternative finish visible before spending.

> **13 Feb · Decide whether to build five more**
>
> Test with one new and one returning driver. Each should explain the unlock, buy and equip an item unaided, then resume. Watch whether either voluntarily retries. If both rush past the rivalry, revise the race or note before funding more chapters.

[Back to milestones](#p03)

<a id="p22"></a>

## 22 · Seven chapters and a rematch

*Career · C2 / 14 FEB - 25 FEB*

A finish earns the next invitation. A second, optional objective gives returning players a reason to master a place. The same rival should feel recognizable from the first corner to the final dock.

| Chapter | What changes in the rivalry | Optional mastery reward |
| --- | --- | --- |
| 01  Port Azur | The reserve earns a seat. Finish the harbour sprint to open Canyon. | Pass cleanly in the waterfront sector for the wheel emblem. |
| 02  Canyon Flight | Follow the rival through both rings. Learn why the safe landing leaves room on the bridge. | Land cleanly without retry for copper wing markings. |
| 03  Col du Vent | The rival brakes late on the descent. Use the view of the next switchback to plan an earlier turn. | Finish a legal downhill sector with no recovery for an alpine helmet. |
| 04  Sirocco Park | An old setup note favours the straight. Find out what that costs in the shaded infield. | Improve a personal clean infield split for a ceramic blue trim. |
| 05  Frostfjord | The rival misreads a gust. Read the snow, hold the line and finish the three-gate course. | Clear all gates on the first attempt for a frost visor. |
| 06  Borealis Sound | The rival stays shallow. Choose your channel and meet at the merge. Either route advances the story. | Beat the reference split in both channels across attempts for aurora paint. |
| 07  Earthrise | The former reserve takes the final seat. A side-by-side docking run resolves the season. Finish to see the ending. | Beat the rival on adjusted time for an orbital suit. |

### Production order

14 to 16 Feb, write short skippable notes and freeze the seven finish rules. From 17 to 21 Feb, add the remaining chapters with existing circuits and validate each objective against a failure. Use 22 to 23 Feb for an uninterrupted campaign and a save after every chapter.

> **24 to 25 Feb · Completion test**
>
> Complete the season with guidance on and again with manual approaches. Verify every invitation, optional retry, unlock and resume path. The ending must remain accessible without a podium, a purchase or a specific control device.

[Back to milestones](#p03)

<a id="p23"></a>

## 23 · Credits and earned cosmetics

*Career · C1 AND C2 / ECONOMY*

An earned emblem tells another driver what you did. Credits let you decide how the car looks. Leave performance, assistance, existing paints and track access independent of spending.

### Start with a price a player can understand

These are proposed playtest values. Pay 100 credits for a standard three-lap offline sprint and 200 extra for the first clear of each chapter. Use 35 for a one-lap finish. Reward eligible play in Race and Story. Practice, replay, private racing and benchmark runs pay zero in the trial.

| Example player action | Change | Balance | What the player sees |
| --- | --- | --- | --- |
| Finish the first three-lap mission | +300 | 300 | 100 for finishing and 200 for the first clear. |
| Choose the harbour paint | -300 | 0 | Permanent ownership and an immediate preview. |
| Retry the same sprint | +100 | 100 | The first-clear bonus stays claimed. |
| Watch the replay twice | 0 | 100 | The wallet and career remain unchanged. |
| Complete another three-lap mission | +300 | 400 | Keep saving or spend 150 on a trim. |

### Keep spending safe

Display the price, remaining balance and car preview before confirmation. Re-equipping an owned finish is free. A signature item shows its objective instead of a price. Use stable item IDs and preserve all eight existing paints and their original indices on the three chassis.

### Give each result one identity

Record the finalized race, first-clear flag, balance and ownership in one versioned profile update. Ignore a repeated result ID and never grant a second bonus for a fresh retry. Validate before replacement. If storage fails, report unsaved progress and offer a safe retry without duplicating payment.

> **Economy review**
>
> Try double confirmation, insufficient funds, a corrupt profile, an older save, close during purchase and a restart after the flag. The balance must never go negative. Keep credits separate from championship points. Adjust prices only after observing the first choice.

[Back to milestones](#p03)

<a id="p24"></a>

## 24 · A reason for one more attempt

*Practice and multiplayer · C3 / 26 FEB - 2 MAR*

Return a driver to the precise moment they want to practise. Give two friends a quick way to settle a close finish. Keep these shortcuts separate from the competitive record book.

*Reference · [Frostfjord  /  A player can rehearse the approach without repeating the whole lap.](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues/fjord-day.jpg)*

### 01 · 26 Feb · Choose the approach

Offer one repeatable practice start before the Canyon landing, Earthrise dock and Borealis split. Restore speed, attitude, guidance, camera and control state from a known setup. Give enough lead-in to regain control. Explain that the run is practice.

### 02 · 27 Feb · Retry without side effects

Keep retry fast. Show the first missed gate or a simple comparison with the previous practice attempt. A repeated segment must never create a best lap, credit, story clear or championship result. Leave to the original screen with the original preferences.

### 03 · 28 Feb to 1 Mar · Private best of three

After both players opt in, run consecutive dry Port Azur sprints under unchanged settings. Use the host’s official result. The first two wins decide the set. A tie repeats the round. Resolve a mid-set departure explicitly. Clear both ready states on any rules change.

### Dependency decision

The practice prototype can proceed while network testing is delayed. The combined C3 check waits for C2 and N4. If private racing stays blocked, approve a separate offline scope before moving any of these features into a candidate.

> **2 Mar · Review**
>
> Try a clean two-race sweep, a three-race comeback, a tied result and a guest interruption. Each screen should agree on the set and next action. After leaving, confirm the offline profile and the next practice start are unchanged.

[Back to milestones](#p03)

<a id="p25"></a>

## 25 · The complete Windows candidate

*Acceptance · F1 / 3 MAR - 9 MAR*

Combine only reviewed work. Keep one exact candidate and a traceable record of what was tested, what changed and what the team still cannot claim.

| Day | Owner | Evidence needed |
| --- | --- | --- |
| 3 Mar | Coordinator | List included commitments and accepted versions. Compare the final tree to the reviewed changes. Preserve known-good Windows packages and the previous stable link. |
| 4 Mar | Authors and tester | Run the complete inventory, build and relevant browser and gameplay checks. Check fresh, upgraded and interrupted saves, all courses, the campaign, private races and offline fallback. |
| 5 Mar | Independent reviewer | Repeat failures, inspect actual frames and sound and try neighbouring paths. Review the tests themselves. Compare counts, scenarios and skips. Record the reason for every deferral. |
| 6 to 7 Mar | Build engineer | Freeze the candidate commit. Review dependency, security and memory results. Verify the extracted Windows game, evidence record, archive integrity, run, attempt and SHA-256. Retest any replacement. |
| 8 to 9 Mar | Drivers and director | Run the real devices and final two-PC regression, compare the approved visuals and complete the novice route. Reconcile the brief against evidence and sign the decision. |

### When to hold

Hold for missing required evidence, an introduced regression or a verified problem materially affecting driving, saves or results. Preserve a reproduction for inherited minor issues outside the brief. Identify permitted open physical tests explicitly. Never relabel a failed check as pending hardware.

### Separate public release decision

Only after explicit approval of a specific candidate, reserve one to two additional days for release preparation, provenance and download verification. Confirm the posted bytes against the approved ZIP and preserve previous releases. Publish accurate signing, checksum and outstanding hardware information.

> **Forecast boundary**
>
> 9 March is the base review target for this defined scope. Publication depends on approval and verification. A defect found on the last day returns the candidate to review and moves the calendar.

[Back to milestones](#p03)

<a id="p26"></a>

## 26 · What moves when work slips

*Contingencies · DECISION RULES*

Keep the last accepted experience available. Record what failed, identify which other work depends on it and move only the dates that actually rely on that result.

| Trigger | Immediate response | Owner and next decision |
| --- | --- | --- |
| A layout loses a familiar skill | Keep the original. Replay matched controls, remove the latest geometry change and compare again. | Level design retries the failing sector. Preserve legacy records and the rest of the route. |
| Art passes in stills but fails at speed | Turn off one effect at a time. Compare sightlines and the slowest frame at the same settings. | Art and QA keep the last readable pass. Revisit the effect after measuring cost. |
| Two PCs are unavailable | Move the N1 or N4 appointment. Continue the W and offline C work using the agreed resource allocation. | Network lead holds the related claim. C3 waits for N4. Move F1 if the delay reaches it. |
| Two teams need the same file | Name one editor. Provide the second team a stable input and a test fixture. Reintegrate in small commits. | Coordinator narrows work in progress if review or merge waits grow. |
| A reward repeats or a save breaks | Stop career progression on the new build. Restore a copy of the affected profile and retain the exact action sequence. | Save owner proves recovery and replay safety. Reviewer repeats from the old profile. |
| A verification run fails late | Preserve the logs and failed package privately. Fix the cause and rebuild from the new reviewed commit. | Build owner reruns the required checks. Never combine receipts from different candidates. |

### How to revise the forecast

Enter the acceptance date only after the owner signs off. For an open item, update its total blocks from the planned start or increase its review days. Check the next three dependent dates. If a date moves twice, separate the technical proof from the content pass.

### A late multiplayer test

If N4 passes on 1 February instead of 25 January, the final date stays put. C3 already waits for C2 on 25 February. If N4 passes on 3 March, C3 starts on 4 March and F1 moves six days to 15 March. This assumes the delay leaves the offline team free.

> **Scope to protect**
>
> Keep all seven existing courses, quick starts, offline saves, safe wheel behaviour and private race integrity. Defer extra paint variants, elaborate story scenes and additional online formats before reducing verification or shipping a visibly unfinished course.

[Back to milestones](#p03)

<a id="p27"></a>

## 27 · The working brief

*Field guide · REUSABLE TEMPLATE*

Copy this structure into each milestone record. Use one short brief for the author, tester and reviewer. Give the reviewer independent access to the original problem and the unedited comparison.

| Record | Complete before assigning work |
| --- | --- |
| Outcome | A new driver can select Canyon Flight, enter Garage and return to the same confirmed race. |
| Starting point | Accepted commit and package hash, profile version, device, viewport, quality, route and lighting. Attach a recording of the original behaviour. |
| Ownership | Name the author, gameplay tester, independent reviewer and integration owner. List editable files, shared interfaces and the one person who can change each. |
| Failure example | Hold Right during a return, move the pointer across the old row and let a delayed preview finish. Wrong focus, stale paint or an accidental launch fails. |
| Evidence | Record matched steps, expected and actual focus, button count, screenshots and the state after restart. Include the adjacent Garage path from Browse. |
| Decision | List each requirement, result and evidence location. Mark hold or pass, owner, open hardware and exact next action. Separate rejected alternatives from unresolved defects. |

### Daily driver session

Spend five minutes on the previous version, ten on an uncoached attempt and ten repeating the hardest case. Use the final ten minutes to compare clips and record the decision. Ask what the driver expected, when they first saw the cue and what they would try again.

### Before the overnight handoff

Save the queue, branch, commit, uncommitted files, active tests and attempt IDs, approved destinations, evidence paths, blockers and next action. On resume, reconnect to running work before starting another copy. Keep private logs outside tracked source.

### A 7.5-hour trial for three small changes after P1

Use 30 minutes to agree on scope and failure cases, three hours to build in parallel, 90 minutes to integrate and challenge the changes, then 2.5 hours to verify one build. If the last step needs more time, continue it. Count a required morning drive in the actual elapsed time.

> **Morning report**
>
> State what changed for the driver, which package was tested, what passed, what still needs a person and what remains on hold. Include the fastest way to try the change. Offer the last accepted download if the new one failed.

[Back to milestones](#p03)

<a id="p28"></a>

## 28 · Where to save time in 4.x

*Field guide · FIRST ACTIONS*

The current version can move faster even while the six Windows packages stay separate. Start each experiment within the active version. Stop at its acceptance decision before assigning the next one.

### 01 · At the next handoff · Start a time log

Record the first brief, first playable change, first review, last fix, package start, completed evidence and actual acceptance. Mark waiting for a person, a machine or a decision. Preserve overlaps. A tester and developer working the same hour cost one hour of elapsed time.

### 02 · While the author works · Exercise the original

Give the fresh gameplay tester the original brief and previous build. Match 4.6 clips where required. Save the inputs and pick one difficult test the author has not seen. Have the reviewer check the test plan and prepare an independent failure case. Repeat on the final candidate.

### 03 · Before the expensive checks · Catch cheap failures

Run focused navigation and handling checks in separate output directories when they apply. Use the existing studio script to compare transformation poses at fixed frames. Check a brake flash in motion as well. Give performance tests exclusive access to the machine.

### 04 · During verification · Prepare the decision

Keep a draft evidence record with the required test, owner and expected result for every row. Fill it from the actual jobs as they finish. Confirm each result against the final commit, attempt, archive and extracted game. Reopen affected checks after a change.

### What carries forward

Keep the input recipe, the comparison camera, the failure and a small test that exposes it. Reuse these across fresh teams. Recreate the proof for every new candidate. Reject a shortcut if the two workflows disagree on what was exercised.

> **First review of the process**
>
> After A3, rank elapsed delays and repeated fixes. At A6 compare the proposed saving with the time actually recovered. If waiting for a driver dominates, arrange the next test window earlier. If rework dominates, move the failure example into the brief.

[Back to milestones](#p03)

<a id="p29"></a>

## 29 · Can three authors reach 2x?

*Field guide · SPEED MODEL*

Three people can finish three independent tasks together. The total saving depends on what one coordinator, one machine or one driver still has to do in sequence. Measure that share before adding a fourth author.

| Illustrative 18-hour job | Hours in sequence | Hours split evenly | Best time | Gain |
| --- | --- | --- | --- | --- |
| Three authors | 9 | 9 across 3 | 12 h | 1.50x |
| Three authors | 6 | 12 across 3 | 10 h | 1.80x |
| Three authors | 4.5 | 13.5 across 3 | 9 h | 2.00x |
| Three authors | 3 | 15 across 3 | 8 h | 2.25x |
| Four authors | 3 | 15 across 4 | 6 h 45 min | 2.67x |
| Four authors | 2 | 16 across 4 | 6 h | 3.00x |

*Ideal times assume equal tasks, spare compute and zero coordination overhead. Add real merge, queue and repair time once. The 18 hours are a worked example. The observed run was still in progress.*

### A more useful first target

With six sequential hours and twelve divisible hours, the fourth author buys only one hour. If preparing evidence during verification and finding defects earlier recover two hours, three authors can reach eight. Test where those two hours could actually come from.

### How to use AI on the expensive decisions

Give independent reviewers the same unlabelled drives. Ask one to predict which braking point a new player will miss and another to find the worst frame. Compare both with a real driver. Save the successful prediction as a regression case and record false alarms.

### How an art team can test ten ideas

Use separate venue assets, recorded runs and independent capture workers. These borrow from the production practices linked on page 30. Compare viable alternatives per hour, compute spent and the share retained after a week. Keep a few scenes unseen until final review.

> **When to add another author**
>
> Use the Trials sheet after P1, W1 and W2. Try four authors only if both elapsed time and quality support it and a reviewer can still start immediately. An extra author who waits for the same machine cannot shorten that part of the job.

[Back to milestones](#p03)

<a id="p30"></a>

## 30 · What comes after the first season

*Planning notes · AFTER F1*

The first season ends with a complete seven-chapter campaign and a private rivalry. Use the following month to decide what deserves a second season. Keep one experiment active at a time.

### First week after acceptance

Replay the first weekend of feedback. Rank reproducible faults by loss of control, lost progress and failed connections. Fix those before adding content. Compare repair time against the parallel trial and retire any workflow that repeatedly created expensive rework.

### Weeks two to four

Choose one extension. If friends are rematching, prove a second road in private racing. If drivers repeat approach drills, build a short mastery series. If a circuit is repeatedly skipped, spend the cycle on its weakest section. Give the winning option a one-week prototype and up to two weeks of refinement and review.

### Second season decision

Continue only when the prototype passes its driving and quality criteria and players choose it again. Keep the larger pit overhaul, public matchmaking, bigger online fields and new transforming venues as separate proposals with their own cost and security review.

### Evidence and reference material

- [Playtest roadmap](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/ROADMAP.md)
- [Version workflow](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/docs/version-workflow.md)
- [Test inventory](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/docs/test-inventory.md)
- [Hardware and security](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/docs/security-and-memory.md)
- [Private racing prototype](https://github.com/Joshbomb75/apex-riviera/blob/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/prototype/lan/README.md)
- [CI timing experiment](https://github.com/Joshbomb75/apex-riviera/pull/2)
- [4.12.1 Windows run](https://github.com/Joshbomb75/apex-riviera/actions/runs/49845721535)
- [4.12.2 Windows run](https://github.com/Joshbomb75/apex-riviera/actions/runs/49873214784)
- [4.12.3 Windows run](https://github.com/Joshbomb75/apex-riviera/actions/runs/49930129427)
- [4.12.4 Windows run](https://github.com/Joshbomb75/apex-riviera/actions/runs/49962187182)
- [Game source at 0f92ab5](https://github.com/Joshbomb75/apex-riviera/tree/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/src)
- [Riviera venue artwork](https://github.com/Joshbomb75/apex-riviera/tree/0f92ab55a3fdd641797a489dd4a01178f9d23cf7/media/venues)
- [Epic / One File Per Actor](https://dev.epicgames.com/documentation/en-us/unreal-engine/one-file-per-actor-in-unreal-engine)
- [Epic / Gauntlet automation](https://dev.epicgames.com/documentation/en-us/unreal-engine/gauntlet-automation-framework-in-unreal-engine)
- [Epic / Horde build tools](https://dev.epicgames.com/documentation/en-us/unreal-engine/horde-in-unreal-engine)

All artwork is from the game repository at 4.12.4 and illustrates the starting point. Future art, scope after 5.0, team size, effort allowances and dates are proposals.

> **How to keep this plan current**
>
> Use the calendar as a dated proposal. The editable schedule recalculates after pace, block, review or acceptance changes. Update the plan at the next passed checkpoint. No appointment, publication, infrastructure purchase or change to the active queue is implied.

[Back to milestones](#p03)
