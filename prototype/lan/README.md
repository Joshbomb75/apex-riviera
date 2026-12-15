# Two-driver Port Azur trial

This 4.9 engineering prototype runs separately from the offline game. Two browser clients share a dry, one-lap standing start. Both use the standard AX-27, Medium tyres, automatic gears and road assists. Each driver sees their car in papaya and the other in teal. Cars pass through each other with no draft or contact. No lap times, preferences or series progress are saved.

## Run on a trusted LAN

The host needs Node.js 24 and this checkout. From the repository root, run `npm ci --ignore-scripts` once if dependencies are missing. Both drivers need a recent Chrome or Edge browser with WebGL 2.

1. Start `node prototype/lan/host.mjs` for a same-machine test. For two PCs append the host's private IPv4 address, for example `node prototype/lan/host.mjs 192.168.1.42`. The server listens only on the chosen interface at TCP 3019.
2. Open the left grid link on the host and privately share the entire right grid link with the second driver. Keep the part beginning with `#`. Each link controls one seat. Use one tab per seat and leave it in focus. Reload the same link to reconnect.
3. Press **Enter** on each PC once Port Azur appears. Wait for the three-second countdown. Use **W/S** for throttle and brake, **A/D** for steering, **R** to recover and **C** to change only your camera. Recoveries have no time penalty in this test. Drive past the stripe, complete one lap, then cross again. The clock starts at green.
4. Leave the winner's page open while the second driver finishes. Compare both sets of times and positions. Use **Ctrl+C** on the host to stop, then start a new host for a rematch with fresh links.

The links act as seat keys. This test uses plain HTTP on a trusted private network. Keep the links private and the port closed to the internet. There is no relay, account service or remote matchmaking.

## Engineering checks

- `node --test prototype/lan/test.mjs` runs two HTTP clients against a loopback host, with the host clock accelerated. The drivers steer independently at 4 Hz. Both must finish in each order and agree on both times. Further checks cover overlapping ghosts, stale messages, seat isolation, unacknowledged steering, reconciliation and loss of input.
- `CHROME=/usr/bin/chromium node prototype/lan/browser.mjs` uses two isolated browser contexts against the real-time host. It checks distinct grid sides, independent cameras, speed displays and separate throttle inputs. Set `CAPTURES` to an existing directory to save both views.
- On two physical PCs, check the same sequence by hand. Start the left car first, then repeat with the right car leading. Watch each car continue independently after the other finishes. Compare at the first braking zone, mid-lap and at the flag. Record visible corrections, stalls and any disagreement between results. Repeat after swapping hosts.

The host advances two separate human-controlled road simulations at 120 Hz. Only button state, readiness and a sequence number travel upstream. The browser renders the local seat first regardless of its grid side. It predicts both cars for at most 200 ms, restores each authoritative snapshot, then replays any newer local inputs. Short position corrections blend in the renderer. Only the host can award finishes. Keep multiplayer contact off pending the two-PC check.
