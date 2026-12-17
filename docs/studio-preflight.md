# Studio checks before a playtest

Run these checks on a clean game snapshot to catch failures early. The [test inventory](test-inventory.md), full default suite, comparative driving, independent review and verification of the exact Windows package still apply. A successful run does not accept a build or start another milestone.

## Run on Linux

Use Node 24, Git and the `flock` utility from util-linux. Install the game dependencies from the lockfile with `npm ci` in a full checkout. Use a trusted checkout as the runner executes its tests. Record the accepted commit separately and compare it with `git rev-parse HEAD` before collecting a reference.

From the game root, choose a private parent directory outside all repositories. Have every specialist on the same machine use that same parent. Give each independent comparison a new directory under it.

```sh
mkdir -p -m 700 "$HOME/riviera-checks"
run="$HOME/riviera-checks/reference-01"
tool="$PWD/scripts/studio-preflight.mjs"
node "$tool" --jobs 2 --visual "$run"
node "$tool" --status "$run"
```

If the game branch predates this tool, point `tool` to the absolute path of the runner in a separate checkout. Keep the working directory at the game root. The game provides all test modules, its own inventory and its own rendering script. No files need to be copied into a candidate.

1. Check the inventory against the default suite. Refuse an unknown quick command or a repeated test file.
2. Run the quick handling and menu selections and two groups of vehicle and environment tests. The worker limit is one to three, capped at the CPU allocation. Failed, missing, skipped, cancelled and pending TAP results hold the run.
3. With `--visual`, wait for all CPU workers to finish. Use the existing [studio renderer](../scripts/studio.mjs) to capture three poses each for flight, orbit and dive at 1280 × 720. Set `CHROME` if Chromium lives outside `/usr/bin/chromium`. Inspect the images at full size. They establish geometry references only. Check moving effects, audio, replay, weather and hardware performance separately.
4. Read the private `run.json`. Each attempt has an output log and timestamps. Completed attempts include SHA-256 hashes of their logs and frames. For a fresh timing comparison use a new run, never a resumed attempt.

## Interruption and recovery

```sh
node "$tool" --status "$run"
node "$tool" --jobs 2 --visual --resume "$run"
```

Status shows the last record, which may predate an interruption. Check existing processes and the coordinator's handoff first. A file lock under the shared parent excludes other instances there while this runner or its Node workers are active. It cannot reserve the machine against unrelated commands, another parent directory or another host. Coordinate those separately.

Resume with the same visual setting. A failed or incomplete attempt gets a new log. Unchanged successful attempts are reused after verifying their hashes. If the commit, checkout path, tool, test plan, Node version, dependency record or visual browser identity changes, keep the earlier record and start fresh. Use a new run after changing any other input, including local environment settings or installed dependency contents. The checks assume a frozen checkout. They cannot detect edits made and reverted between observations.

The runner checks for 2 GiB free before starting each task. This is a minimum for these small probes. Budget separately for captures, extracted packages and build outputs. No cleanup runs automatically. A full disk, stale lock holder or failed check calls for inspection before more work.

## Compare parallelism

Repeat the same commit with `--jobs 1`, `--jobs 2` and `--jobs 3`. Rotate the order and run each three times. Compare the test names, outcomes and median wall time. Keep graphics and unrelated loads out of the CPU comparison. To evaluate development speed, measure elapsed time through acceptance plus later fixes and retests in the [trial log](plan/README.md#using-the-workbook).

Run the tooling tests independently with `node --test scripts/studio-preflight.test.mjs`. They exercise lock exclusion, disk limits, incomplete reports, failed work, changed evidence and resuming across a commit change.
