# Reproduce the 4.10.2 comparisons

These read-only Node.js probes describe [the starting point for the next roadmap](../../../docs/playtests/4.10.2.md#what-the-simulation-showed). Run from the repository root with the [development dependencies](../../../docs/development.md) installed. The recorded results used Node.js 24.22.3 and the source from v4.10.2. This directory was added after the tag. To compare with a separate checkout, run Node there and supply the absolute path to each script here.

```sh
node scripts/playtest/4.10.2/launch.mjs
node scripts/playtest/4.10.2/contact.mjs
node scripts/playtest/4.10.2/earthrise.mjs
node scripts/playtest/4.10.2/post-spin.mjs
node scripts/playtest/4.10.2/trackside.mjs
```

Each script imports the game from the current working directory. The launch, contact and Earthrise scripts sample the actual simulation. The skid starts from a synthetic state. Trackside mirrors the old camera calculation for comparison and must not be used to certify new camera code. No script reads player saves, opens the game or simulates an entire human session. Convert the intended behaviours into regression tests as each change lands.
