# APEX Riviera development environment

Use a dedicated environment for `Joshbomb75/apex-riviera` on Debian Linux x64 with Node.js 24. Mount the repository at its default location and run setup from the checkout. Four or more CPU cores help the software renderer. Give the build room for the Electron runtime, extracted game, WAVs and captures. The game runs offline.

### Setup

If the image already has Chromium, FFmpeg, zip, unzip, curl and the MinGW-w64 POSIX C++ cross-compiler, use the first command. On Debian, use the second **instead** for a new image with package installation enabled.

```sh
bash scripts/cloud-setup.sh
bash scripts/cloud-setup.sh --system
```

Set `CHROME` in the environment to the full Chromium or Google Chrome path printed by the script. The script checks tools, installs pinned JavaScript dependencies, builds the offline app and navigates its menus with two simulated controllers. Use `--check` to rerun those checks with dependencies already installed. Keep game saves and personal performance logs outside version control.

Allow npm dependency downloads and repository access for setup. Debian package mirrors are needed only when installing system packages. The Windows job downloads the official Electron archive and validates its digest in `build.mjs`. No game-specific secrets are needed.

### Development checks

```sh
npm test
npm run build
node tests/music-audio.mjs
node tests/prewarm.mjs
for n in 0 1 2; do CHASSIS=$n node tests/mechanical-clearance.mjs; done
```

For a close-up of the pressure cars, run `CANOPY=1 node scripts/studio.mjs`. The 240 frames in `dist/canopy` show the Earthrise and Borealis Sound canopies closing and reopening at 24 fps. The encoding command is in the script header. Use `node tests/orbit-views.mjs` and `node tests/dive-views.mjs` for the in-game cameras.

Use GitHub Actions to verify packaging and launch on Windows. Check real controller feel, frame pacing and GPU time on the target computer. Software rendering can test camera placement and mesh motion, but does not predict performance on an RTX 5060.
