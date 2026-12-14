#!/usr/bin/env bash
# Run once from each version’s root, with npm ci completed.
set -eu
export PROFILE=8 WIDTH=1024
root=${1:?Specify an output directory for the 15 JPEG files}
mkdir -p "$root"
export CHROME=${CHROME:-/usr/bin/chromium}
if [ "${2:-}" != special ]; then
 SHOTS="$root" SHOT_TYPES=cockpit node tests/landscapes.mjs
 SHOTS="$root" SHOT_TYPES=golden,rain VENUES=azur node tests/landscapes.mjs
fi
if [ "${2:-}" != road ]; then
 SHOTS="$root/canyon" MATCH='^sun-(gate|bridge)$' node tests/canyon-views.mjs
 SHOTS="$root/fjord" COURSE=fjord MATCH='^(sun-gate|rain-cockpit)$' node tests/canyon-views.mjs
 SHOTS="$root/orbit" MATCH='^(burn|earth|dock)$' node tests/orbit-views.mjs
 SHOTS="$root/dive" DEEP=1 MATCH='^(entry|cockpit|surface)$' node tests/dive-views.mjs
fi
