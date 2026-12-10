# Background noise and other voices

Goal: the record, the coaching and the AI training hold the conversation between the tech and
the household, not the TV, the radio, music or people in another room. The pilot uses the
phone's own microphone, so this works in layers. Raw audio is always kept as recorded
(nothing is cut out), so any layer can be improved later and re-run on old visits.

| Layer | Where | What it does |
|---|---|---|
| 1. Phone placement | field app (`js/sound.js`) | Tips in Settings and before recording: shirt pocket with the charging port up, or face up on the table between tech and customer; never a back pocket. |
| 2. Sound check | field app | The first 20 s of every recording are measured. Faint voices or a loud background show a warning on the step screen while it can still be fixed. |
| 3. Noise filter | phone recorder plugin | iPhone: Apple voice processing (the FaceTime speakerphone path: noise reduction + automatic gain). Android: voice-call mic source + NoiseSuppressor + AutomaticGainControl. On by default; Settings > Noise filter turns it off for the next recording. |
| 4. Loudness record | phone recorder plugin | One byte per 100 ms (dB below full scale) saved next to each 30 s chunk and uploaded with it (`x-levels` header, `audio_chunks.levels`). |
| 5. Speaker filter | `recording` function (`lib.ts classifySpeakers`) | After diarization, each speaker is compared with the tech: 14 dB+ quieter, rarely talking right before or after the tech, or low word confidence. Two of three signs = `background` (speaker set to `other`). A voice that answers the tech at least half the time is always kept. |
| 6. AI cleanup (optional) | `recording` function (`ai_cleanup.ts`) | With `ANTHROPIC_API_KEY` set, Claude reads the remaining lines and marks broadcast speech, lyrics, the far side of a phone call or side talk as `off_topic`. Tech lines are never marked. The transcript text goes to Anthropic when this is on. Cost: roughly $0.05-0.10 for an hour-long visit at Claude Opus 5.5 list prices. |
| 7. Leader correction | console, Visits | Set-aside lines are hidden; "Show them" lists them with a button to move a line back (or set one aside). Saved with `relevance_by = 'leader'`. |

Who uses what: the learning export (training data) takes only `relevance = 'conversation'` lines.
`interaction_bundle()` returns every line with its `relevance`; AI consumers should filter on it.

Limits to know:
- If the speech engine gives the TV and the customer the same speaker label, layer 5 cannot separate them; layer 6 catches most of that.
- Live text on the phone and the per-chunk server text (`device_live`, `server_live`) are not filtered; the full transcript (`server_final`) is the record of truth.
- Thresholds (`FILTER` in lib.ts, `SoundCheck.T` in sound.js) are starting points. Tune them with the first real visits.
- A clip-on mic (USB-C or Lightning receiver) is used automatically when plugged in and helps most, but it is not required.
