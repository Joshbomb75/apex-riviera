# APEX Riviera development plan

[Illustrated plan (PDF, 30 pages)](Apex-Riviera-Development-Plan.pdf) · [Read on GitHub](Apex-Riviera-Development-Plan.md) · [Schedule and trial log (Excel)](Apex-Riviera-Schedule.xlsx)

**17 December 2026 edition** · Based on the [4.12.4 playtest](https://github.com/Joshbomb75/apex-riviera/tree/0f92ab55a3fdd641797a489dd4a01178f9d23cf7). The plan explores polished courses, private racing and an offline career. Its dates are review targets. The [release plan](../../ROADMAP.md#release-plan) and the approved scope on each development branch govern the work.

## Where to start

| Question | Pages | What to try |
| --- | --- | --- |
| What can run at the same time? | [3–4](Apex-Riviera-Development-Plan.md#p03) | Follow the two paths from P1. Private racing and course work meet again at C3. |
| How do we finish 4.16? | [5–8](Apex-Riviera-Development-Plan.md#p05) | Compare the same approach before and after each route change. Keep a separate verified build for each requested version. |
| How would three specialists share a build? | [9–12](Apex-Riviera-Development-Plan.md#p09) | Use the Canyon Flight trial to test whether a driver can choose the circuit, find the landing and understand a miss. |
| What should drivers test together? | [13–15](Apex-Riviera-Development-Plan.md#p13) | Test navigation, then a dry Port Azur sprint on two Windows PCs. Reserve the two-home session once the secured prototype is ready. |
| What makes each circuit distinctive? | [16–20](Apex-Riviera-Development-Plan.md#p16) | Compare the artwork at racing speed and check what the driver sees before braking. |
| What makes another run worth playing? | [21–24](Apex-Riviera-Development-Plan.md#p21) | Try two story chapters, an earned cosmetic and a first purchase before building the rest. |
| When do we accept a build? | [25–30](Apex-Riviera-Development-Plan.md#p25) | Inspect the exact package, record open tests and count repairs when comparing delivery times. |

## One coordinator at a time

The [studio checks guide](../studio-preflight.md) explains how to run focused tests in parallel, capture vehicle poses and recover an interrupted run.

Keep the active queue and acceptance decisions with one coordinator. At a handoff, record the last accepted commit, current branch, unfinished edits, active jobs, evidence, blockers and next action. Resume existing jobs before starting replacements. Keep private logs and access details out of Git.

For the proposed P1 trial after 4.16, agree on one playable update with three internal checkpoints. Assign navigation, course art and driving tests to separate authors. Integrate one change at a time. A gameplay tester and an independent reviewer check the combined result. A required test that fails or lacks evidence keeps the build open.

## Using the workbook

Download a working copy. In **Schedule**, choose a scenario in C4, adjust the yellow estimates and enter the actual acceptance date only when a milestone passes. The dependent dates recalculate. In **Trials**, compare three similar earlier builds with P1, W1 and W2 after a week of follow-up each. Include fixes and review waits when deciding whether to expand the team.

The workbook is a planning template. It does not start jobs or track live builds. Keep this edition as a dated reference when the schedule changes.
