# Recording and consent

## How a visit is recorded

1. **Ask first (not recording).** On the visit brief the tech reads the disclosure out loud to everyone present:
   > "Before we get started: I use an app that records our conversation, so my coach can help me get everything right for you, and so we keep an accurate record of what we found. Is it okay with you, and everyone here, if I record today's visit?"

   The tech picks the customer's state, types the first names of who agreed, and taps **Everyone agreed** or **Someone said no: don't record**. The visit cannot start until one is chosen (when signed in).
2. **Confirm on the recording.** Recording starts with the visit. The app asks the tech to say: *"Just so it's on the recording: you're okay with me recording our visit today?"* and tap **They said yes**. Consent is now on the audio itself, with its position in the recording.
3. **People who join later.** **Someone joined** logs another person's consent.
4. **Stopping.** **Customer asked to stop** stops the recording at once. What was recorded before stays (consent was valid until then); nothing after is recorded.
5. **Declined.** Nothing is recorded; Coach works from what the tech types and taps.

Every one of these is a row in `consent_events` (append-only: nobody can edit or delete one from the apps), with the exact words shown, the state, the names, the time and the place in the recording. The leader console shows them on each visit and flags visits with no consent.

## The rule we follow

Whole-Home Coach asks **everyone in every state**. That is stricter than the law in one-party consent states, and it is what the law requires in all-party states. The app labels visits in these states as all-party for the audit trail: CA, CT, DE, FL, IL, MD, MA, MI, MT, NV, NH, OR, PA, WA. Some of these apply only to phone calls or only to in-person conversations, and the details change: **have counsel review the disclosure text and this list before the pilot.**

Other things to settle with counsel before the pilot:
- The employee side: the techs and reps are recorded too. Get written acknowledgment from each person in the pods (employment policy).
- Retention: audio is kept 730 days by default (`tenants.retention_days_audio`); decide the real number.
- Who may listen: the employee, their pod leader, and company managers/admins (enforced by the database). Platform staff only with the company admin's time-boxed approval.
- Customer requests to delete a recording.

## Screen off

- **iPhone app**: records with the screen locked and the phone in a pocket (iOS "audio" background mode; the red recording indicator shows). A phone call or Siri pauses it; it resumes on its own afterwards and logs the gap.
- **Android app**: records in a foreground service with a "Whole-Home Coach is recording" notification, screen off included. A phone call silences the microphone; the gap is logged.
- **Browser version**: must keep the screen on (browsers stop the microphone on lock). For testing only.

Audio is cut into 30-second pieces, each saved on the phone first and uploaded when there is signal, with retries. A piece is deleted from the phone only after the server confirmed it. If the app is closed or the phone restarts, the remaining pieces upload the next time the app opens.
