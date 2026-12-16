# 4.10.1 · Security and memory stability

**Planned patch between [4.10 and 4.11](../ROADMAP.md).** Keep the Windows game portable and offline. Preserve saves, wheel calibration, controller mappings, race handling, timing and replay. Keep 4.9.1 available while testing. This plan records the work to do. The 4.10 playtest does not contain these fixes.

## What the reviews established

The *APEX Riviera 4.9.1 Security and memory assessment* examined release commit `10cf19c` and the Windows ZIP. The *APEX Riviera Codebase Audit* examined `aa75b08`, which changed only the README. Neither reported a critical or high severity issue. On 16 December 2026, npm returned no known advisories for the 31 locked dependencies in 4.10 or in a separate query for Electron 45.7.0. Recheck at build time because advisory databases change.

The table separates the findings by trigger. We rechecked the affected paths against 4.10 playtest `ac017ae`. The memory checks used isolated simulations or browser fixtures. The restart callback was reviewed in source. Windows hardware measurements remain open.

| Case | Evidence | Patch and pass condition |
| --- | --- | --- |
| Shadow presets · M1 | In one scene, 300 Ultra+ → Low cycles left 300 light and 300 shadow uniform records in the Three.js cache. Releasing the cache cleared them. The old light objects were collected. | Reuse the outer light in `src/cascades.js`, detach it and release its targets when disabled. After warm-up, check for stable IDs and record counts at 100, 200 and 300 cycles without replacing the scene. Verify shadows visually on return to Ultra+. |
| Graphics storage · M2 | With a simulated 4K display, a 1920 × 1080 target stayed allocated on a direct switch to Low. Visiting Medium released it. This was one retained target. | Release unused transport storage and clear texture bindings during the settings change in `src/optics.js` and `src/transport.js`. Require a disposal event on the direct switch, even when Low skips the next effects pass. |
| Previous race · M3 | After eight solo HUD updates the wet championship still held 1.5 MiB of surface buffers. A separate replay check held 2 MiB. These can overlap. Replacing the relevant view released the references. The restart callback also captures the prior session. | Clear caches on exit. Keep only display values, identifiers and the settings needed to restart. In one renderer, switch from a wet championship to solo, replay, restart and Home. Verify that obsolete sessions and surface buffers become collectible while active replays still work. |
| Stalled benchmark · M4 | A simulated stationary lap retained 150,000 frame intervals and threw a `RangeError` during aggregation. Normal auto laps completed. | Bound elapsed time, samples and time without progress in `src/flight/lapTest.js`. Aggregate incrementally. Abort with an incomplete result and release GPU queries on cancellation or stall. Exclude incomplete runs from recommendations. Compare normal sector totals before and after. |
| Unlimited sessions · M5 | In both Time Trial and Practice, 5,000 simulated crossings retained every lap time and validity flag. | Keep a total lap counter, best time and bounded recent history. After 5,000 laps, verify totals, invalid laps, timing, notifications, records and ghost updates across the history limit. Preserve qualifying and finite results. |
| PNG exports · M6 | A delayed encoder left five jobs pending across five Photo mode openings. Duplicate presses inside one opening were already suppressed. | Keep one job across reopenings in `src/photo.js`. Bound outstanding download bytes and release URLs. Repeat with delayed, failed and successful jobs. Require a usable Save button after completion and no stale status messages. |

**What already passed on 4.10.** The [selector test](development.md#410-live-circuit-selection) changed circuits at a fixed preset. Both 50-cycle runs had stable resource counts. In a separate Chromium run with software rendering, `npm run test:disposal` visited all seven courses and returned to Port Azur. All eight WebGL contexts were released and all eight renderers and scene graphs were collected. Peak GPU memory during swaps still needs measurement on hardware. Keep both tests alongside the new preset check. Retain the existing bounded replay buffers and test that their capacity stays fixed.

## Patch sequence

### 1. Protect wheel users and the Windows package

- **Wheel consent.** Make the Electron main process own the confirmation and maximum force for the current device connection. Verify zero before consent and enforce Off, 2.5%, 5% and 10% limits independently of the renderer. Revoke on blur, disconnect, navigation, graphics loss or quit. Preserve the native cap, finite effects, input freshness checks and watchdogs. Never restore motor consent from a save.
- **Native shutdown.** Stop force first. Verify that the writer exits before closing handles it uses. Bound helper shutdown even when output stalls. Test repeated connection, stalled writes, unplugging, focus changes and quit. Confirm that no child process, handles or listeners accumulate.
- **Native protections.** Validate device names consistently, verify DirectInput loads from the system directory and check compiler support for stack protection. Inspect the emitted binary in CI. The local 4.10 helper already has the `DYNAMIC_BASE`, `HIGH_ENTROPY_VA` and `NX_COMPAT` flags.
- **Build integrity.** Stage every ZIP in a new directory and check its file list against a manifest. Run two builds with an obsolete fixture in the first tree. Pin third-party Actions in both workflows to reviewed commits, record toolchain versions, isolate temporary output and check npm and the separately pinned Electron runtime for advisories. Keep the upstream runtime checksum check.
- **Application integrity.** Package the app in a verified ASAR archive, restrict Electron to it and disable unused runtime, environment and debugging options. Update paths in the desktop entry point, wheel bridge, workflows and tests (`desktop.mjs`, `benchmark.mjs`, `windows.mjs`) together. Verify the external helper against a digest stored in the protected app before use. If verification fails, leave the helper off and keep keyboard and gamepad play available.
- **Test what ships.** The current Playwright Electron launcher relies on the inspector. Prepare an independent Windows launch check before changing the inspector setting. Verify the exact final ZIP on a clean machine and with a 4.9.1 save. Check fullscreen, saved preferences, progress, offline startup, helper identity and safe handling of a failed integrity check.
- **Publisher decision.** Choose the publisher identity, certificate or signing service, budget and credential custodian before enabling signing. Sign and timestamp the final helper before binding its digest into the app. Finalize archive integrity and Electron settings before signing the launcher. Verify both signatures, then generate the ZIP checksum and provenance tied to the tested commit. Continue other fixes while that decision is open. Describe unsigned playtests accurately.

### 2. Fix retention and test interruption recovery

Start with M1 and M4, then finish M2, M3, M5 and M6. Pair each fix with a regression test that exposes the original behavior.

- **Graphics.** Give each renderer explicit cleanup for its own mirrors, lighting probes, shadow maps, reflections, post-processing, temporal history and preview resources. Preserve shared Garage assets. The release tests collected scenes after intentional context loss. Measure peak graphics memory separately during swaps.
- **Recovery.** Exercise unexpected context loss and restoration on roads, flight, Earthrise, Borealis and in the selector. Pause physics and wheel output, show a recovery message and restore or offer a safe return to Home. Distinguish deliberate scene disposal. Never restart an old input loop or reapply force automatically.
- **Audio.** Measure active contexts while moving between road races, menus, special events and replays. Suspend idle work after fades and resume cleanly. Check quiet menus, working replay music and no duplicate engines. The muted road graph was observed running. Simultaneous active graphs depend on the selected cues.
- **Saves and permissions.** Bound each local slot before parsing. Validate shapes, copy accepted fields and display dynamic text safely. Test oversized, malformed and older saves without overwriting recoverable progress. Restrict permissions to the expected local document, keep fullscreen working, block embedded webviews and tighten the document policy for base URLs and form submission.

## Evidence before release

1. **Automated checks.** Run the full suite, wheel simulations and [menu checks](development.md#410-live-circuit-selection). Add the existing scene-disposal test and the new retention tests to CI. Repeat 20 restarts and all seven courses back to Port Azur. Track obsolete objects, listener counts, render targets and pending queries after warm-up.
2. **Windows hardware.** Run the extracted candidate for 60 minutes on a real GPU. Mix wet and dry races, graphics changes, Garage visits, flight, space, dive, replay seeks and photos. Repeat wheel reconnects with a physical device. Sample process private bytes, dedicated GPU memory, handles, threads and audio activity at comparable returns to Home. Record hardware, driver, build and frame times.
3. **Decision.** Compare with the warm baseline. Investigate persistent growth by resource owner. Require bounded histories, safe force behavior and recoverable graphics interruptions. Keep hardware checks marked pending until performed. Record the exact archive tested, its verification results and any outstanding signing decision.

## GitHub Actions

Extend the existing Windows build and public download workflows. They already test the game, check the ZIP on Windows and compare the published file with its checksum. The additional checks below are planned for 4.10.1.

| When | Automated checks | What happens on failure |
| --- | --- | --- |
| Pull requests and development pushes | Run the lockfile audit and a separate advisory check for the pinned Electron version. Use GitHub CodeQL for JavaScript and the native C++ helper. Check dependency changes, save validation, wheel simulations and fast memory regressions. | Show the failing check on the commit. Require a passing run before merging. |
| Weekly and on demand | Rescan the current release and development branch for new advisories. Run extended preset, restart, context recovery and scene disposal tests. Use Dependabot for npm and Actions update proposals. | Flag the affected version for review. Keep dated release results separate from current alerts. |
| Windows release candidate | Repeat required checks at the release commit. Verify the archive manifest, Electron settings, helper protections, integrity checks and expected signing status. Check the checksum and launch the exact extracted game on Windows. Run the full memory suite. | Block publication if required evidence is missing, stale or failed. Rebuild and retest after any binary change. |
| After publication | Download the public ZIP, compare its SHA-256 to the tested file, then verify that the README and results page refer to that version. | Flag the mismatch and withhold the success claim until resolved. |

Configure required checks for protected branches and make the release job depend on the same policy at the tagged commit. Evaluate the scan findings explicitly. A completed scan can still contain alerts. Block unresolved high or critical findings and require a documented decision on remaining alerts.

Save a small machine-readable record with the commit, test date, runner, check outcomes, archive name and SHA-256. Generate the player summary from that record after review. Only include hardware observations tied to the same candidate. A timeout, skipped check or unavailable advisory service must not produce a pass. Keep the record outside the ZIP so reporting cannot change the bytes players download.

Keep untrusted builds read-only and separate from credentials. Limit code scanning, signing and release permissions to the jobs that need them. Do not publish raw findings in workflow logs, artifacts or generated issues. Test enforcement with harmless fixtures for stale files, mismatched checksums and missing results. Confirm the release job stays blocked in each case.

## Public results for players

Publish the results only after testing the fixes and verifying the public Windows ZIP against the tested archive. Keep the 4.9.1 page unchanged in the meantime.

**One link in the README.** Append a plain “Security checks” link to the existing size, offline and controls line below the download. Keep the game and download prominent. Skip badges, scores, safety claims and extra sections. Point to a short, versioned page such as `releases/checks/4.10.1.md`. Link that page from the GitHub release notes too. Keep the publisher warning accurate and the PowerShell instructions in the existing disclosure. Check the layout on mobile and desktop.

**What players see on the page**

- Lead with the exact version, Windows x64 filename, test date, who ran the checks and the signing status of both the game and wheel helper. Explain any Windows publisher warning in plain language.
- Use a short table with one row each for download integrity, offline operation and permissions, wheel safety, and long-session stability. Support every result with a measurement or a link to the check for that build. Label pending checks and limitations explicitly. Separate simulated tests from physical devices.
- Link to the release, matching SHA-256, source commit and build run. Include provenance if available. Summarize fixes in player terms. Keep raw reviews, private device details and unresolved security specifics out of the page. A matching checksum establishes file identity. It does not certify safety or identify the publisher.

**Keep the evidence current.** Extend `scripts/check-download.mjs` and its workflow to verify that the linked results exist and match the README version, filename and published digest. Include results changes in the workflow triggers. Test missing and mismatched records. Keep older reports available. Update the link with every stable release, and never carry forward a previous build's verdict.

## Before wider multiplayer tests

Apply the [connection trial](../prototype/lan/README.md) checks to the host, guest and the new 4.10 relay. Keep the prototype separate from the offline game. Clear invitation fragments after use, expire and rotate credentials, use constant-time comparisons, bound sequence advances and streamed bytes, and rate-limit requests. Stop polling and remove listeners when a client exits or encounters a terminal error. Stop the host clock when idle or after both drivers finish. Preserve reconnection, results and rematches.

Require authenticated, encrypted transport for wider use. Verify direct joining on two PCs, then private invitations across two households with forced relay, both finishing orders, host swaps, latency and loss. Confirm that neither route changes offline records. Resolve service ownership, cost and maintenance before offering hosted play.
