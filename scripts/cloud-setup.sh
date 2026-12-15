#!/usr/bin/env bash
# Run from any working directory in a Linux development environment.
# Use the same dependency set and Chromium flags as the Windows build.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  --system)
    packages=(ffmpeg curl unzip zip g++-mingw-w64-x86-64-posix)
    if ! command -v chromium >/dev/null && ! command -v google-chrome >/dev/null && [[ ! -x "${CHROME:-}" ]]; then
      packages+=(chromium)
    fi
    as_root=()
    if [[ $EUID != 0 ]]; then as_root=(sudo -n); fi
    manager=/usr/local/bin/cloud-agent-packages
    if [[ -x "$manager" ]]; then
      "${as_root[@]}" "$manager" update
      "${as_root[@]}" "$manager" install "${packages[@]}"
    else
      "${as_root[@]}" apt-get update -qq
      "${as_root[@]}" apt-get install -y --no-install-recommends "${packages[@]}"
    fi
    ;;
  ""|--check) ;;
  *) echo 'Usage: bash scripts/cloud-setup.sh [--system|--check]' >&2; exit 2;;
esac
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" != 24 ]]; then
  echo 'Select Node.js 24 for this project.' >&2; exit 1
fi
export CHROME="${CHROME:-$(command -v chromium || command -v google-chrome || true)}"
if [[ ! -x "$CHROME" ]]; then echo 'Set CHROME to an installed Chromium executable.' >&2; exit 1; fi
for tool in npm curl ffmpeg zip unzip "${MINGW_CXX:-x86_64-w64-mingw32-g++-posix}"; do
  command -v "$tool" || { echo "Missing tool: $tool" >&2; exit 1; }
done
"$CHROME" --version
if [[ "${1:-}" != --check ]]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
npm run build
node tests/gamepad-menu.mjs
printf 'Setup passed. Use CHROME=%q for browser tests.\n' "$CHROME"
