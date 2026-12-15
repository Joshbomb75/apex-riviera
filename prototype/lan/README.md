# Port Azur connection trial

The 4.10 prototype runs separately from the offline game. Two browser clients share one dry standing-start lap. Both use the AX-27, Medium tyres, automatic gears and road assists. Each driver sees their own car in papaya and the other car in teal. Cars pass through each other without draft or contact. The trial saves no lap times, preferences or series progress.

## Direct join

The host needs Node.js 24 and this checkout. Run `npm ci --ignore-scripts` once at the repository root if dependencies are missing. Both drivers need a recent Chrome or Edge browser with WebGL 2.

1. Start `node prototype/lan/host.mjs` for a same-machine test. For two PCs on a trusted LAN, append the host’s assigned private IPv4 address, for example `node prototype/lan/host.mjs 192.168.1.42`. The host listens only on the chosen interface at TCP 3019.
2. Open the left grid link and privately share the full right grid link with the second driver. Keep the fragment beginning with `#`. Each link controls one seat. Use one focused tab per seat. Both headers should read **DIRECT**.
3. Press **Enter** on each PC once the grid appears. Wait for the three-second countdown. Use **W/S** for throttle and brake, **A/D** for steering, **R** to recover and **C** to change only your camera. Recoveries have no penalty in this test. Drive past the stripe, complete one lap, then cross again. The clock starts at green.
4. Keep the winner’s page open until the other driver finishes. Compare times and positions on both screens. Stop the host with **Ctrl+C** and restart for a rematch with fresh links.

## Force the private relay

This is a manual fallback. The host and guest each make outbound requests to one trusted relay. Use the same checkout and Node setup on the relay machine. The guest only needs their browser. For a test on one machine, use these steps in two terminals.

1. Run `node prototype/lan/relay.mjs`. The relay prints a **host-only key**. Keep it private. It authorizes a single race on this relay.
2. In the host terminal, set `RIVIERA_RELAY` to that full key, including its fragment. In PowerShell, run `$env:RIVIERA_RELAY = Read-Host "Paste host key"`. In Bash, run `read -rs RIVIERA_RELAY` then `export RIVIERA_RELAY` after pasting the key. Run `node prototype/lan/host.mjs`.
3. Open the normal left link and send the **Right grid via relay** link to the guest. Confirm **DIRECT** on the left and **RELAY** on the right. The relay invitation works even when the host listens only on loopback. A guest switching from direct to relay should close the direct tab first. The new tab syncs the same car and input sequence. Press **Enter** again if still on the grid.
4. Stop both processes after the race. A fresh host needs a fresh relay. Close the terminal or clear the host variable with `Remove-Item Env:RIVIERA_RELAY` in PowerShell or `unset RIVIERA_RELAY` in Bash for direct-only use.

For separate machines, append the relay’s assigned private IPv4 address to its command. Both PCs need a route to TCP 3020 on that address. Only the relay needs to be reachable by the guest. For a cross-household trial, use an existing encrypted private network with trusted endpoints and reachable RFC 1918 addresses. These tools use plain HTTP and bearer keys. Anyone controlling the relay can see the guest traffic and drive the right car. Keep keys out of screenshots, logs and public messages. Keep both ports closed to the internet. No public server, NAT traversal or matchmaking service is included.

## Evidence and remaining tests

The 4.10 loopback checks passed both finishing orders. The direct and forced-relay runs produced identical left and right times of 60.409 and 64.163 seconds with the left driver leading, then 63.411 and 61.159 seconds with the right driver leading. The browser check reached independent cameras and confirmed each route. The live throttle check remains open.

- `npm run test:lan` runs two clients through HTTP on loopback. The host clock advances in 30-tick steps between inputs. Each route runs a full sprint with each driver leading once. Both clients must agree on the times and only the left driver should reach the host directly in the relay test. Other checks cover seat isolation, direct-to-relay handoff, stale input, reconciliation, ghost overlap and a lost heartbeat.
- `CHROME=/usr/bin/chromium node prototype/lan/browser.mjs` exercises two isolated browser contexts against the real-time host. Add `--relay` to block guest access to the host origin and force the relay invitation. Check the route labels, grid sides, independent cameras, HUD and throttle inputs. Set `CAPTURES` to an existing directory to save both views.
- **Still needed on two PCs.** Use a trusted LAN first. Run in both finishing orders and swap hosts. Compare both displays at the first braking zone, mid-lap and at the flag. Repeat across two homes over a private network, first joining directly where routing allows, then forcing relay with the host bound to loopback. Also disconnect and rejoin mid-lap. Record route labels, round-trip latency, visible corrections, stalls and both finish times. The loopback checks cannot establish home-network reachability, latency tolerance or internet readiness.

The host advances two separate human-controlled simulations at 120 Hz. Only button state, readiness and a sequence number travel upstream. The browser predicts for at most 200 ms, restores each authoritative snapshot, then replays newer local inputs. Short position corrections blend in the renderer. A lost heartbeat clears controls after 600 ms. The relay accepts one guest request at a time and never queues inputs while the host is absent. Only the host awards finishes. Keep multiplayer contact disabled pending the two-PC test.

## Hosting decision

Direct play needs no hosted service. For this trial the person running the relay supplies the machine, private network, bandwidth and maintenance. No hosting spend is authorized. A hosted release would need a named operator to cover compute and egress, patch and monitor the service, manage encryption and key expiry, limit abuse, and respond to outages. No provider, payer or operator has been selected.

Loopback sprint snapshots averaged about 7,000 bytes per guest response. At an illustrative 20 responses per second, that is **0.50 GB of outbound snapshots per relayed racing hour**. A thousand such hours would send roughly 500 GB before accounting for headers, controls, client downloads or retries. Budget for the provider’s actual egress rate and compute costs after measuring field traffic. This HTTP prototype is single-race and trusts the relay. Public hosting needs a separate security and operating plan.
