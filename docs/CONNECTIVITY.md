# Weak signal and connectivity

Techs work in basements, attics and homes with one bar. What each part does when the signal is weak or gone:

| Part | No signal | Weak signal | When signal returns |
|---|---|---|---|
| Recording (native app) | Keeps recording; 30 s chunks stay on the phone | Uploads one chunk at a time, backs off up to 2 min | Uploads resume at once (Android network callback) |
| Visit data (answers, transcript, steps) | Kept in the on-phone save queue | Sent in order | Sent at once (online event, screen on) |
| Live view in the leader console | Phone shows "No signal" banner; console marks "Signal lost" after 45 s | Only the newest snapshot is sent, compressed (about 8x smaller); at most every 2 s on 3G or slower | Reconnects at once; console catches up with one snapshot |
| Leader messages, guidance, approvals, live prompts | Kept on the console and resent every 4 s | Same | Phone gets each one exactly once and confirms; console shows "N messages waiting to reach the phone" until then |
| Coach answers | Answered on the phone | Same | |

## Live link details (js/relay.js, shared by both apps)

- **Three paths.** Two public relays, plus (once signed in) a private Supabase Realtime channel for the company, `whlive:<company id>:<hash>`. Only members of that company can join it (migration 0007). The same sealed bytes go over every path, and a message arriving twice is dropped by its id. If both relays are blocked, the live view and leader messages keep working over Realtime.

- **Latest wins.** One snapshot per relay is in flight at a time. Newer snapshots replace the waiting one instead of queueing behind it. The socket buffer is capped at 16 KB (the library default is 512 KB, which let a slow uplink fall minutes behind).
- **Compression.** The console announces it can read gzip (`z:1` in its hello); only then does the phone gzip snapshots before encrypting them. A 12.8 KB snapshot becomes about 1.7 KB.
- **Dead connections.** MQTT keepalive is 10 s. A publish that has not left the phone within 20 s forces a reconnect. Going back online, a Wi-Fi/cell switch, or the screen turning back on reconnects at once.
- **Guaranteed delivery.** `Relay.sendReliable(topic, obj)` keeps the message in local storage and resends every 4 s until the receiver publishes an ack on `<topic>/ack`, for up to 30 minutes (then the console says to call the tech). The phone remembers the last 300 message ids, so a resend after a reload is not applied twice. Live prompts older than 5 minutes are dropped on arrival.
- **Phone banner** (js/net.js): "No signal", "Weak signal: [pod leader] has not seen your visit for N minutes", or "No answer from [pod leader] yet" after 90 s of waiting. Nothing shows on a good connection.

## Measured (tests/browser/live-link-weak-signal.mjs, local broker, 40 s of steady talk)

How many spoken lines the console is behind the phone (one line about every 0.6 s), in Whole-Home Coach's demo visit:

| Uplink | Before (0.10.0) | After |
|---|---|---|
| 100 kbit/s, 400 ms | 3.1 average, 4 max | 1.8 average, 3 max |
| 16 kbit/s, 800 ms | 7.5 average, 13 max | 3.9 average, 5 max |

A visit snapshot is about 14 KB as JSON and about 1.9 KB compressed.

To run it: start a local MQTT-over-WebSocket broker on port 8883 (for example `npm i aedes websocket-stream` and the server in the test's header), serve `field-app` on 8765 and `leader-console` on 8766, then `node tests/browser/live-link-weak-signal.mjs`. Set `UP` (bytes a second) and `LAT` (ms) to change the line. Pass an older `relay.js` path as the argument to compare.
