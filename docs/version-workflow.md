# Developing a playable version of APEX Riviera

Start with the [repository instructions](../AGENTS.md). Use this procedure
once per requested build, including patch versions. The bar for acceptance
is identical for a single version and the last version in a long queue.

| Example request | Response |
| --- | --- |
| Compare two versions, fix a typo or plan the next five | Do the requested work with relevant checks. Leave the queue alone. |
| Implement the next milestone with four features | One fresh team, one full review cycle and one verified build. A Goal is optional. |
| Implement a range with two intermediate patches | One ordered queue including both patches. Use a persistent Goal where supported and authorized. Accept each build separately. |
| Promote an already accepted build | Confirm the exact approved version and scope. Follow the separate [publication boundary](#publication-boundary). |

## Establish scope and continuity

1. Check `git status --short --branch`, `git rev-parse HEAD`, active worktrees,
   local edits, previous approvals, running agents, tests and CI. Verify the
   requested base against the accepted commit. Preserve work in progress.
2. Read the [release plan](../ROADMAP.md#release-plan), version detail,
   [shared engineering commitments](../ROADMAP.md#engineering-and-playtest-commitments),
   [regression checks](../ROADMAP.md#regression-checks-for-later-releases),
   linked playtests and the user's corrections. Include testing and
   infrastructure work. When a plan changes, compare it to the old one
   and reconcile overlapping edits without losing findings or requirements.
3. Record the ordered versions exactly once. Expand requested ranges in
   roadmap order, respect explicit lists and stop at the stated endpoint.
   Assign only the current version. Apply the [finish line](#finish-line)
   to new findings during review. Preserve previously accepted builds.

The coordinator starts or extends **one** matching persistent Codex Goal for
multiple versions when supported and authorized. Follow the client's Goal
rules. Where an explicit request to start or change a Goal is required,
requesting a range of builds alone does not grant it. Check the saved objective
and queue against the request. Extend the actual objective when the user
changes the endpoint. A tracker edit alone cannot do that. Preserve the
current stage and accepted results. Leave unrelated Goals untouched. If
unavailable or unauthorized, disclose that, keep the written queue and
continue permitted work. Never claim unattended persistence without it.

> Complete [ordered builds] through [last] inclusive. Resume [current stage].
> Follow the repository workflow with a fresh team, comparative gameplay,
> independent retests, a separate verified build and a saved decision for
> each version before advancing. Continue without routine prompts. Preserve
> progress at a blocker. Respect [delivery scope and publication limits].
> Stop at [endpoint] and report all results and pending physical checks.

## Start the record before editing

Keep a durable, private handoff outside the tracked source. Reuse existing
records where available. A small directory per version, a queue file such as
`versions.json` and a short `STATE.md` are enough. Make the location known to
the next session. Keep reproducible commands and sanitized playtest notes in
the repo. Exclude credentials, signed URLs, raw scans, save data and session logs.

```text
Checkpoint UTC | requested outcome | authorized destinations | protected refs
Queue / endpoint | accepted versions and evidence | active version / stage
Baseline SHA | branch | source snapshot or Git tree | candidate SHA
Owners and active work | running tests, jobs and attempts | outputs
Required checks and evidence | blockers | deferred reproductions | next action
```

### Finish line

Before assigning the team or changing files for **each** playable version,
write the must-pass list in its version record. Share it with the developer,
tester and independent reviewer. Use the approved scope, player reports,
shared engineering and regression commitments, independent review and
delivery checks. Use one row per requirement, including its failure case and
the evidence needed for a pass. Reuse the existing acceptance table where
available. Identify any human or hardware trials allowed to remain open.
Date agreed scope changes. Never drop a requirement to clear a failure.

| ID and source | What must pass | Baseline and failure case | Check and owner | Result and evidence | Status |
| --- | --- | --- | --- | --- | --- |
| [requirement] | [observable result] | [version and reproduction] | [command or drive] | [candidate and receipt] | pending / pass / fail |

**Hold the handoff if any of these apply.**

1. A required check failed, was skipped or lacks evidence for this candidate.
2. A comparison shows a regression introduced by this version, even if the
   affected behaviour was outside the original feature list.
3. A verified issue materially affects driving, saved data or race results,
   even if it also occurs in the baseline. Examples include lost steering,
   an overwritten ghost or an incorrect finishing order.

For every other finding, record the reproduction and defer the fix. Capture
what was tried if it did not reproduce. An inherited cosmetic flaw with no
required check at stake belongs here. Keep it out of this build and leave
future scheduling to planning. A new cosmetic regression still blocks.
List permitted pending human and hardware trials separately. Never turn a
failed required check into a hardware follow-up.

```text
Finding | build and setup | steps and inputs | expected / actual | baseline
Impact and evidence | blocking reason or why deferred | fix and retest if blocking
```

At handoff, match the list to the final evidence. Record **hold** with the
remaining blockers, or **pass** when all required checks pass, independent
review is complete and no blocker remains. Close only on **pass**.
Carry deferred reproductions forward without reopening accepted builds.

## Assign a fresh team

Give each agent **this version only**, the reference SHA, the complete
applicable requirements, prior player feedback, relevant failure cases,
preservation constraints and evidence locations. Separate edit ownership,
test output and builds. Specialize further when useful for rendering,
handling, sound, accessibility, CI or performance.

| Role | Responsibility |
| --- | --- |
| Coordinator | Own scope, queue, integration, verification and the decision to advance. Inspect evidence personally. |
| Dedicated developer | Reproduce the issue or measure a baseline, implement, add regression coverage, playtest, critique and refine. |
| Gameplay tester | Run comparative sessions, inspect actual pictures, motion and sound, try competing inputs and record what a driver would notice. |
| Independent reviewer | Reconstruct requirements from the sources, inspect the diff and tests, try to disprove claims and independently repeat fixes. Leave game code unchanged. |

Keep the reviewer independent of the implementation. A fresh brief and
separate snapshot help avoid inheriting the developer's assumptions. Use
specialists in parallel within this version. If a role is unavailable,
record the gap and continue other checks. Acceptance waits for the missing
developer, gameplay tester or independent reviewer to complete their work,
including independent retests. Self-review cannot grant approval.

## Measure, implement and challenge

1. **Freeze the comparison.** Record source and build hashes, saved profile,
   session, circuit, weather, camera, field, input sequence, random seed
   where available, clock and viewport. Rebuild references in separate
   directories from their exact commits. Keep immutable originals.
2. **Reproduce and refine.** Capture the original failure or baseline first.
   For a new feature, define the expected outcome and a failure example.
   Make small, separately comparable changes. For refactors, compare the
   behaviour before introducing fixes. Review actual results against the
   brief, identify the weakest case and improve it. Preserve the first failure.
3. **Exercise the game.** Follow [how to judge each build](../ROADMAP.md#how-to-judge-each-build).
   Run the same short session on every circuit with defaults and again with
   Manual and minimal aids, including Direct and Manual approach where
   applicable. Compare fresh and upgraded profiles, remaps, pause, resume,
   restart, replay, results and relaunch. Complete affected races. Check
   held inputs, changing devices, disconnects, focus loss, recovery and
   ordinary routes beside the feature. Repeat the full roadmap pointer
   sweeps and menu silence checks at the stated sizes and volume.
4. **Compare footage.** Use the roadmap reference (currently 4.6), the last
   accepted version and the candidate. Capture the same manoeuvre at matched
   simulation times, plus a sequence that exposes the new feature. Include
   cursor motion, cockpit, replay and audio. Review full-size frames and
   playback across transitions. Align camera, simulation and audio clocks
   separately. Compare multiple frames for effects that update intermittently.
   Preserve playable clips, conditions, hashes and measured differences.
5. **Separate kinds of evidence.** Label substituted renderers, scripted
   inputs, time controls and software WebGL. Exercise the unmodified offline
   build as well as instrumented tests. A headless route can count presses.
   Ask drivers separately to record wrong turns, backtracking, help,
   comfort and unexpected assists without coaching. Keep real devices,
   sustained GPU performance and listening tests distinct.

### Check the tests

Use the [build guide](development.md) and [test inventory](test-inventory.md).
In a clean snapshot use the project Node version, install from the lockfile,
run `node scripts/check-test-inventory.mjs`, `npm test` and `npm run build`.
Set `CHROME` to a WebGL 2 browser for integration tests. Run the relevant
inventory commands, including the full `npm run test:menu` and
`npm run test:preview` journeys for shared menu regressions. Keep real
WebGL separate from shared renderer fixtures. Use the quick commands for
iteration. Preserve the full CI, security and memory checks.

- Check that a test reaches the intended screen, executes the action and
  asserts its effect on the actual grid, car, saved state or result. A
  [weather test](playtests/4.11.4.md#problems-caught-during-review) once
  passed on the wrong conditions. Check the selected weather **and** the
  live grid and tyre choice after detours.
- Demonstrate that new or repaired tests catch the original fault. Use a
  prior build or an isolated, harmless negative control. Keep test changes
  separate from production faults. Compare names, scenarios, assertions,
  counts, skips and timings. Link any retired check to equivalent coverage.
  Update the inventory, controls guide and applicable playtest notes.
- Preserve intermittent failures, exact inputs and load. Repeat unchanged,
  then isolate suspected causes. Explain differences instead of retrying
  until green or relaxing a threshold. Check console errors, lost contexts,
  silence, resource lifetime and performance separately.

## Review and retest

Give the reviewer the original brief, baseline, candidate snapshot, full diff,
test changes and raw evidence. They inspect actual gameplay and visuals,
repeat critical cases independently, test neighbouring paths and check that
each requirement has credible evidence. Challenge passes as well as failures.
Apply the [finish line](#finish-line) to every finding. Return blockers to
the developer. Fix the cause, preserve the reproduction, rerun the affected
and broader regressions, then have the reviewer repeat the case and inspect
the final changes. Keep the independent review and all exact-build Windows
checks in place even when the initial list passes.

```text
Reviewer / date | baseline | reviewed tree and candidate SHA
Criterion | evidence inspected | independent reproduction and result
Blocker | impact | original failing case | correction | independent retest evidence
Deferred finding | reproduction and baseline | impact | evidence and reason
Remaining limitations | decision and reasons | remaining blockers before acceptance
```

For GitHub delivery, check the branch trigger below before freezing the
candidate. Stage only reviewed files. Inspect `git diff --cached` and run
`git diff --cached --check`. Verify documentation links and version metadata.
Run the same local package and security checks where available. Record
`git write-tree` and confirm the reviewed tree equals `git rev-parse HEAD^{tree}`
after committing. Reconcile any later edits and rebind the review. A new
candidate needs its own verification even when the previous run passed.

## Verify the Windows playtest

Make a distinct commit and playable Windows package per version. For local
delivery follow [Windows packaging](development.md#windows-packaging), test
the versioned ZIP and record the files, hash and checks actually run. For
local-only delivery keep the work local and omit the GitHub steps. Distinguish
package inspection from launching the extracted binary on Windows. Mark
unrun Windows and hosted checks as such.

**For authorized GitHub delivery**, complete all four steps below. Local
evidence alone cannot close a required GitHub gate.

1. **Check the destination.** A public branch exposes source. Use only an
   authorized playtest branch. Check the push filters in the
   [Windows workflow](../.github/workflows/windows.yml). Add only the intended
   branch if needed. Keep publication, tag triggers and permissions intact.
   Push just that branch without following tags. Match its remote HEAD to
   the full candidate SHA.
2. **Monitor through completion.** Find the Windows game push run by repo,
   branch and full SHA. Record its ID, attempt and job links. Read the live
   workflow definitions, including [reusable security checks](../.github/workflows/security.yml).
   Require successful dependency and Electron checks, JavaScript and C++
   CodeQL findings checks, regression, package, extracted Windows launch
   and evidence. Inspect the actual logs. Confirm `publish` was skipped.
   An early artifact, a security-only run, a skipped required job or a
   green summary alone cannot establish acceptance.
3. **Bind evidence to the bytes.** Match `windows-game` and `security-checks`
   to the same run and SHA. Record IDs, sizes, outer digests and expiry.
   Verify signed-in retrieval and use the GitHub artifact page link.
   Distinguish GitHub's wrapper from the inner game ZIP. Check the inner
   SHA-256 against its sidecar, the digest verified on Windows and the
   [evidence record](../scripts/release-evidence.mjs). Confirm version,
   filename, commit, run ID, runner, signing status and check outcomes.
   Inspect menu captures where produced. Keep the tested archive unchanged.
4. **Investigate any failure.** Preserve the failed attempt. Fix the cause
   without weakening checks or editing earlier artifacts. Review the delta,
   retest and monitor a new run for the corrected commit. Never mix evidence
   across different commits or substitute a local rebuild for the download.

For an independent recheck, extract the two Actions wrappers into one clean
directory, leave the game ZIP intact and copy `package.json` from the clean
candidate checkout. From that checkout use Bash with `assets` set to the
absolute directory and `run` to the verified Actions ID. The check fails on
a mismatched checksum, record, commit or run.

```sh
set -eu
repo=$(pwd)
sha=$(git rev-parse HEAD)
file="Apex-Riviera-$(node -p "require('./package.json').version")-Windows-x64.zip"
(
  cd "${assets:?set the extracted artifact directory}"
  sha256sum -c "$file.sha256"
  unzip -tq "$file"
  GITHUB_SHA="$sha" GITHUB_RUN_ID="${run:?set the run ID}" \
    node "$repo/scripts/release-evidence.mjs" verify "$file"
)
```

## Record the decision and resume safely

Update the checkpoint after each material change, before a long wait and at
handoff. Use stable relative evidence paths and a manifest of digests.
Do not overwrite a reviewed file when adding a measurement. Keep the prior
receipt and a new one that explains the change.

- Check available storage before large captures. Limit concurrent browsers
  when CPU or memory pressure distorts timings. Deduplicate only verified
  identical, immutable files. Keep editable trees independent. Retain the
  evidence for accepted builds and unresolved issues.
- After interruption, read the checkpoint and verify Git, running processes,
  reviews, remote heads, Actions attempts and saved hashes. Reattach to active
  work before repeating commands or assigning replacements. Reconstruct
  missing state from durable evidence. Record gaps as pending.
- Advance only after matching the review and all required evidence to the
  final candidate, resolving blockers, verifying delivery and recording the
  decision. Keep any permitted [hardware trials](security-and-memory.md#evidence-before-release)
  visibly pending. A missing required check blocks advancement. Preserve the
  work, record the smallest next action and escalate a genuine blocker.
- Start the next version from the accepted commit with a fresh team. Carry
  `AGENTS.md` and `docs/version-workflow.md` forward. Stop after the requested
  endpoint. Verify the Goal and queue before marking completion.

Use one report per build and link each from the final summary.

```text
Version | changes and tradeoffs | baseline → accepted commit | branch
Must-pass list and evidence | gameplay comparisons | test totals | review and retests
Blockers and resolutions | deferred reproductions and impact
Run / attempt and jobs | evidence | Windows ZIP name and SHA-256
Download link | verified access and expiry | extraction and signing notes
Human or hardware checks | status and next opportunity | playtest priorities
Decision and reason | remaining concerns | next authorized step or stop
```

## Publication boundary

A playtest never authorizes a release. Preserve the default branch, public
download, tags and earlier releases. Keep playtest evidence separate from
the stable README and its Security checks link. When specifically authorized to publish
one accepted version, isolate its commit from ongoing development. Check
that the exact version tag is unused, its trigger exists and
`releases/<version>.md` is present on the intended commit. Verify the diff
against the approved source. Rehearse any packaging or workflow changes
on a branch first. When promoting an approved archive, pin its known
SHA-256, test those exact bytes through the release gates and compare the
public download to that digest. A rebuild can have a different ZIP timestamp.

Follow the [security and release checks](security-and-memory.md#github-actions)
and [public download verification](development.md#check-the-published-download)
for that version only. Verify the public ZIP, evidence, notes, README, latest
link and older releases. Keep later work on playtest branches. Include these
instructions when their integration into the default branch is authorized.
