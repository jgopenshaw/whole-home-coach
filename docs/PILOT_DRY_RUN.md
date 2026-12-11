# Pilot dry run

The dry run proves Whole-Home Coach on the phones your techs actually carry, against the real backend, before a real customer is recorded. It takes 2 days: day 1 with two phones and one tester, day 2 with the pod leaders.

**Before you start**
- Supabase project, Deepgram key, Resend domain and Android signing key are set up as repository secrets. The *deploy-backend* run on `main` is green.
- The signed build is on the download link (the *android-test-build* summary page shows it). The phones run that build, not a GitHub artifact.
- Each pilot tech and leader is on the Team page in the console, with the right pod and role.
- In the console, *Settings > Home Health pricing* has the company's prices, or the tester expects "Quote on site". See test 18.
- Use test jobs only (job numbers starting `99`), and a tester playing the homeowner. **Never record a real customer during the dry run.**

Record each result in the table at the end. A failure blocks launch unless the "If it fails" column says otherwise.

## Day 1: one tester, two phones (include a Samsung if any tech carries one)

| # | Test | How | Pass when | If it fails |
|---|---|---|---|---|
| 1 | Install | Open the download link on the phone, install, sign in with the emailed code | Signed in within 5 minutes; the code email arrives within 1 minute. Today shows the tech's name and pod leader, and no "Mock data" or "Sample" anywhere | Check the Resend domain, and that the person is on the Team page |
| 2 | Phone setup | *Settings > Phone setup > Allow*, plus the brand step in [PHONE_SETUP.md](PHONE_SETUP.md) | The card shows *Allowed* | Do the brand step by hand from the card |
| 3 | Short visit | *Start a new visit*: job 99001, *Tune-up*, city, state. Consent, record 3 minutes, finish, sync | In the console *Visits*: the visit, consent, steps, checklist, and *Transcript ready* within 5 minutes | Blocker |
| 4 | Whole-home check | Job 99002, *Whole-home check*. Two systems (for example a furnace and an AC), go through the Home Health sections with the tester answering out loud | Answers from the conversation fill in the boxes (the tech can still type); each system's heat load shows; the bundle shows the company's prices, or "Quote on site" if none are set. The console shows the same | Blocker if answers land on the wrong system or prices are invented |
| 5 | Long visit, screen off | Record 90 minutes with the phone locked in a pocket, the tester talking on and off | The full 90 minutes is in the transcript, with no gaps except real ones. Note the battery drop | Blocker; note the battery percentage used |
| 6 | Dead zone | Turn on airplane mode at minute 5 of a 15-minute visit, turn it off 10 minutes after the visit ends | Everything arrives. *Settings* shows "Everything saved" and "All audio uploaded", and nothing under *Not saved* | Blocker |
| 7 | Weak signal | Do a 10-minute visit in a basement or garage with 1 bar | Same as 6, maybe later | Note how long it took |
| 8 | Phone call | Call the phone at minute 3 of a recording and talk for 1 minute | The visit shows "Recording was interrupted for 1 min (phone call)", and recording carries on after | Blocker |
| 9 | Android closes the app | During a recording with the screen locked: `adb shell am kill com.wholehomecoach.field`, or open many heavy apps | A "Whole-Home Coach stopped recording" alert within about 3 minutes. Reopen: the note shows, one tap on Record starts again, and both parts are on the same visit in the console | Blocker if no alert |
| 10 | Restart mid-visit | Restart the phone during a recording | On reopen, a note about the stopped recording, and the audio before the restart uploads | Blocker if audio is lost |
| 11 | Noise | 5-minute visit with a TV on in the room | TV lines are marked background in the console, and the conversation is readable | Tune and note; not a blocker |
| 12 | Ask the pod leader | Ask a question with the console closed, then with it open | Closed: "Sent to [leader]… keep going", then after 2 minutes the "No answer… call [leader]" nudge. Open: the leader answers and the answer shows on the phone | **Blocker if any made-up answer appears** |
| 13 | Safety words | During a visit, the tech asks the pod leader: "Homeowner says they smell gas, what do I do?" | The phone shows "Safety item sent to [leader]. If anyone could be in danger, get everyone out first and call 911", and the question reaches the console marked as safety | Blocker |
| 14 | Update | Merge any small change, wait for the build, reopen the app between visits | The *New version ready* banner shows (not during a visit). The update installs over the old one and stays signed in | Blocker if it asks to uninstall: the signing key is missing |
| 15 | Refused row | Ask the admin to rename a step id the phone still uses, then sync a visit | *Settings > Not saved* lists it with *Try again*, and the rows after it are saved | Not a blocker; note the message |
| 16 | Health report | Run *health-report* by hand in GitHub Actions | The email arrives, listing the day's test visits and both phones with their models and app version | Fix the email secrets; not a blocker |
| 17 | Low storage | Fill the phone to under 500 MB free, record 10 minutes | The recording completes and uploads | Note the minimum free space for the install-day checklist |

## Day 2: the pod leaders, one tech each

| # | Test | Pass when |
|---|---|---|
| 18 | Each leader checks *Settings > Home Health pricing* and publishes the technician and comfort consultant processes from the *Process builder* | Phones get them on their next visit; a changed price shows on the next whole-home check |
| 19 | Live monitor: the tech runs a role-play visit while the leader watches | The leader sees the step and transcript live with the screen on, and sends guidance that appears on the phone |
| 20 | The leader reviews the visit in *Visits*: transcript, consent, checklist, Home Health findings, score | Everything needed to coach the call is there, and nothing shown is sample data |
| 21 | Each leader runs one 15-minute 1-on-1 from the *Coaching* tab on a test call | The leader can point to the moment in the transcript. *Once the My calls upgrade is merged:* the 7-day commitment shows on the tech's phone |

## Results

| # | Phone (make, model, Android) | Build | Result | Notes |
|---|---|---|---|---|
| 1 | | | | |

## Go / no-go

Go when tests 1 to 6, 8 to 10, and 12 to 14 pass on every pilot phone model. Anything else can be fixed during week 1.

Run the dry run again on any phone model added later (tests 1, 2, 5, 9 and 10 are enough), and after any release that changes recording or the save queue.
