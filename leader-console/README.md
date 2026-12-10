# Whole-Home Coach leader console (pod leaders and admins, computer)

Static site, no build step. Built for a desktop or laptop browser.

## Deploy to Netlify
Netlify > Add new site > Deploy manually, drag this folder (or the unzipped `pod-coach-leader-console.zip`).
Optional: put the field app's Netlify address in `js/config.js` as `FIELD_APP_URL` so the console links to it.

## What is in it
- **Live monitor**: every tech's visit, current step, missed-step alerts (AI caught or process rule), guide a tech back to a step, approve discounts over their authority, message the tech, live transcript, what matters most to the homeowner. "Run demo visit" plays Dylan's Alvarez visit live; the other techs are sample data.
- **Process templates** (0.4): save processes as templates in two sections, Technicians (diagnostic workflows) and Sales reps (consultative sales track); edit, copy, rename, delete, import, and **Use on phones** to switch the active template for a role on every phone.
- **Sales rep track**: the built-in 7-step consultative in-home sales template with rep checklists and live coach triggers (words heard, rep talk ratio, surface-level answers, leaving a step with items open), editable per step. Triggers fire on the live monitor from each phone's transcript and the prompt goes to the rep's phone (automatically or with one tap). "Run sales consult demo" plays one end to end.
- **Coaching (sales reps)**: 100-point call scorecard scored from the checklist, transcript and triggers, every line editable by the leader, tiers and 1 or 2 takeaways with transcript moments, and the 15-minute 1-on-1 script with timer and a 7-day commitment sent to the rep's phone.
- **Process builder**: steps, goals, coach tips, conditional steps by system type, info to capture (checks, readings with pass ranges, pick lists, text, photos), "if failed, recommend" items with prices, ServiceTitan field mapping, publish versions, import and export.
- **Dashboards**: overview, process, objections, reps and coaching, AI coach, follow-up and marketing audiences, dashboard builder (sample data).
- **Call insights**: follow-up actions, communication plan, marketing segments and quotes, sales intelligence.
- **Coaching**: call score, tips, role-play, objection brainstorm that feeds the coach playbook.
- **Settings**: connection status, field app link, process export, demo reset.

## What is mocked
Everything outside the browser runs through `js/services.js` in mock mode while `API_BASE` in `js/config.js` is empty. The live monitor shows real phones over the live link (see below); "Run demo visit" still plays a demo visit when no phone is live. Templates are saved in this browser; if the live link is offline, **Publish** downloads `process.json` / `process-sales.json` for the field app. Dashboards use fictional sample data.

## Live link between phones and console
Real today, free, no account: `js/relay.js` (identical in both apps) sends each phone's visit (step, live transcript, missed steps, the tech's questions to Coach) to the leader console within about a second, and sends the leader's messages, "guide back" requests and discount approvals to the phone. It goes through two free public MQTT relays at once (EMQX and HiveMQ) and everything is encrypted on the device (AES-256-GCM) with the pod code, so the relays only see scrambled data. Both apps ship with the same pod code in `js/config.js` (`POD_CODE`); the console's Settings can make a new one, and each phone enters it under Settings > Live link to your pod leader. When the console is open, a tech's question that needs the leader waits for the leader's real answer instead of the scripted one. Public relays have no uptime promise: fine for demos and a pilot; swap `BROKERS` in `relay.js` for a paid or self-hosted relay later.

What stays in sync over the live link:
- **Process builder**: "Publish version N to phones" in the console sends the process to every phone on the pod code within seconds (also to phones that open later). A tech mid-visit gets it when they start their next visit. If the link is offline, Publish falls back to downloading `process.json`.
- **Live monitor**: phone to console (step, transcript, missed steps, questions); console to phone (messages, guide back, discount approve or decline).
- **Call insights and Coaching (console)**: a "Showing" picker builds these from the real phone visit's transcript and checklist.
- **Objection brainstorm**: ideas, votes and "add to playbook" from any phone or the console show everywhere; the console keeps the full copy for late joiners.
Not synced yet: Dashboards (sample data until a backend stores visit history), role-play practice (personal to each tech).

## 0.5.0 (2026-12-07)

Adds `js/tenancy.js` (shared): company, teams, roles, four process tracks (tech, sales, CSR, outbound call center) and one process compliance score. See ../README.md.
