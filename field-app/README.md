# Whole-Home Coach field app (techs, phone and iPad)

Static site, no build step. Installable from the browser as a home screen app (PWA).

## Deploy to Netlify
1. Netlify > Add new site > Deploy manually, drag this folder (or `pod-coach-field-app.zip` unzipped).
2. Open the site on an iPhone or iPad in **Safari**: Share > **Add to Home Screen**. On Android Chrome: menu > **Install app**.
3. It opens full screen from the icon and keeps working with a weak signal (service worker caches the app).

When you change any file, bump `VERSION` in `sw.js` so installed copies pick up the update (they update on the next launch after that).

## What is in it
- **Today**: the tech's appointments (sample data), resume a visit in progress.
- **Visit**: brief and recording consent, every process step with pass/fail checks, readings with ranges, photos (camera upload), conditional heat pump and gas steps, live listening bar and transcript, Coach cues, missed-step catch, guidance from the sales lead, priorities ranked from what the homeowner repeats, findings review, three priced options, homeowner presentation view, close, and ServiceTitan sync.
- **Coaching**: post-call score, strengths and opportunities, role-play, shared objection brainstorm.
- **Sales rep track** (0.4): set the role to Sales rep in Settings and the phone runs the 7-step consultative in-home sales template instead of the technician workflow: checklist ticks per step, info to capture, live coach prompts (from the console, or from the phone itself when the console is not open), a wrap-up for ServiceTitan, and a 100-point call score with 1 or 2 takeaways and the leader's weekly focus.
- **Settings**: role (technician or sales rep), tech name, listening mode, process version and import, connection status, install steps.
- A visit in progress is saved on the device, so it survives the phone closing the app.

## Listening modes (Settings)
- **Listen on this phone (recommended)**: free speech to text that runs on the phone itself (open Moonshine model, MIT license, through Transformers.js on WebAssembly). The audio never leaves the phone, there is no per-minute fee and no account, and it works without signal once the model is downloaded. Each phrase is also measured for loudness and pitch, so phrases said louder or higher than usual are tagged "emphatic" or "raised pitch" and weigh more in the priority ranking. Settings > **Download and test** downloads the model once (about 63 MB "Accurate", or 30 MB "Faster") and shows whether the phone keeps up.
- **Backup: the phone's built-in dictation**: the browser's own speech recognition. Free, but on iPhone the audio goes to Apple, it needs signal, gives no tone, and Safari can stop it on its own (the app restarts it).
- **Demo conversation**: scripted Alvarez conversation shows Coach working.
- **Off**: type and tap only.

Limits of both microphone options in a browser app: no speaker labels yet (lines show as "Live mic"; the AI coach can work out who said what from context once it is connected), English only, and listening stops if the screen locks or the app goes to the background. The app keeps the screen awake while listening (iOS 18.4 or later), restarts the mic when the tech comes back, and notes the gap in the transcript. If the speech model ever crashes the app while loading, the app remembers and suggests the Faster model or the backup.

Files: `js/listen.js` (mic, voice detection, loudness and pitch, screen awake), `js/asr-worker.js` (speech model in a background worker). The speech library loads from cdn.jsdelivr.net and the model from huggingface.co the first time; both are then cached on the phone.

## What is mocked
All outside services go through `js/services.js` and run in mock mode while `API_BASE` in `js/config.js` is empty:
ServiceTitan sync (simulated progress, nothing sent), appointments (sample), AI coach (scripted answers in the lead's style, escalation to the lead). The live link to the console is real (see below).

## Getting the pod leader's process
The leader console keeps a library of templates and one active template per role. **Publish** or **Use on phones** sends it to every phone over the live link (topics `process/tech` and `process/sales`); each phone uses the one for its role. Fallback if the link is down: the console downloads `process.json` (technicians) or `process-sales.json` (sales reps); drop it into this folder and redeploy, or send it to import under Settings.

## Files
`index.html` shell · `css/app.css` · `js/config.js` settings · `js/services.js` service layer · `js/listen.js` + `js/asr-worker.js` on-device listening · `js/sales.js` sales rep template, live coach trigger engine and 100-point scorecard (shared) · `js/core.js` process engine, proposal builder, coach rules, conversation and priority detection (shared with the console) · `js/field.js` visit screens · `js/coaching.js` coaching (shared) · `js/app.js` pages, routing, install · `sw.js` offline cache · `manifest.webmanifest` + `icons/`

## Live link between phones and console
Real today, free, no account: `js/relay.js` (identical in both apps) sends each phone's visit (step, live transcript, missed steps, the tech's questions to Coach) to the leader console within about a second, and sends the leader's messages, "guide back" requests and discount approvals to the phone. It goes through two free public MQTT relays at once (EMQX and HiveMQ) and everything is encrypted on the device (AES-256-GCM) with the pod code, so the relays only see scrambled data. Both apps ship with the same pod code in `js/config.js` (`POD_CODE`); the console's Settings can make a new one, and each phone enters it under Settings > Live link to your pod leader. When the console is open, a tech's question that needs the leader waits for the leader's real answer instead of the scripted one. Public relays have no uptime promise: fine for demos and a pilot; swap `BROKERS` in `relay.js` for a paid or self-hosted relay later.

What stays in sync over the live link:
- **Process builder**: "Publish version N to phones" in the console sends the process to every phone on the pod code within seconds (also to phones that open later). A tech mid-visit gets it when they start their next visit. If the link is offline, Publish falls back to downloading `process.json`.
- **Live monitor**: phone to console (step, transcript, missed steps, questions); console to phone (messages, guide back, discount approve or decline).
- **Call insights and Coaching (console)**: a "Showing" picker builds these from the real phone visit's transcript and checklist.
- **Objection brainstorm**: ideas, votes and "add to playbook" from any phone or the console show everywhere; the console keeps the full copy for late joiners.
Not synced yet: Dashboards (sample data until a backend stores visit history), role-play practice (personal to each tech).

## Recording switch
On every step screen, a large on/off switch sits under the step title. One tap on: confirms the homeowner agreed (asks only if consent was marked declined), switches from the demo to the real microphone if needed, asks the phone for microphone permission, downloads the speech model the first time, starts listening, keeps the screen awake, and sends the text to the leader console as it is heard. One tap off stops the microphone. If the phone blocked the microphone, the app shows step-by-step directions for iPhone (Settings › Apps › Safari › Microphone › Allow) or Android Chrome. The console shows each phone's state: Recording, Mic starting, Recording paused, Mic blocked on phone, or Recording off.

## 0.5.0 (2026-12-07)

Adds `js/tenancy.js` (shared): company, teams, roles, four process tracks (tech, sales, CSR, outbound call center) and one process compliance score. See ../README.md.
