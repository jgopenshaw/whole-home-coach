# Whole-Home Coach field app for iPhone and Android

The field app (`../field-app`) wrapped as a real phone app with Capacitor 9, plus our own native recorder (`plugins/pod-recorder`) so it **keeps recording with the screen off**:

- **iPhone**: AVAudioEngine with the "audio" background mode. Records with the screen locked and the phone in a pocket; iOS shows the red recording indicator. Resumes by itself after a phone call and logs the gap.
- **Android**: a foreground service (type microphone) with a "Whole-Home Coach is recording" notification and a partial wake lock. Logs gaps when a call takes the microphone.
- Both: AAC-LC 16 kHz mono at 32 kbps in 30-second pieces (ADTS framing, so pieces join byte for byte), saved on the phone, uploaded in order with retries, deleted only after the server confirms. Recordings interrupted by a crash or restart finish uploading the next time the app opens. While the screen is on, the audio also goes to the on-device speech model for live text.

The web code is not duplicated: `npm run web` copies `../field-app` into `www/`.

## Build

Needs Node 24. GitHub builds both apps on every pull request (`.github/workflows/build.yml`): the Android debug APK is downloadable from the run's Artifacts; iOS is compiled for the simulator.

```
cd mobile
npm ci
npm run sync          # copy the web app in, update native projects
npm run patch         # microphone text + background audio (safe to re-run)
npx cap open ios      # Xcode on a Mac
npx cap open android  # Android Studio
```

## Getting it on the pods' phones

| | iPhone | Android |
|---|---|---|
| Account (Garrett) | Apple Developer Program, $99/year. Enroll as the company (needs a D-U-N-S number) so the app shows the company name, or as an individual to start faster | Google Play Console, $25 once |
| Pilot install | TestFlight: invite each person by email, they install the TestFlight app and tap Accept. Up to 100 internal testers, no App Store review for internal testers | Play Console internal testing link, or send the APK directly |
| Later | App Store review (explain the background audio use: recording customer visits with consent) | Play review (declare the microphone foreground service and the recording disclosure) |

Building and signing for iPhone needs a Mac with Xcode, or a cloud Mac: the plan is GitHub Actions macOS runners with the Apple signing certificate and an App Store Connect API key stored as repository secrets, so Claude can produce TestFlight builds without a Mac on your side.

## Identifiers to decide

- App ID `com.wholehomecoach.field` (in `capacitor.config.json`): should be a domain you own, reversed, e.g. `com.yourcompany.podcoach`. Cannot change after the first store upload.
- App name on the home screen: "Whole-Home Coach".
- The scorecard PDF uses `@capacitor/filesystem` and `@capacitor/share`. Before the first App Store upload, add a `PrivacyInfo.xcprivacy` file with `NSPrivacyAccessedAPICategoryFileTimestamp`, reason `C617.1` (Apple asks for it because of the filesystem plugin).
- App icon: uses the field app icon; a 1024×1024 version is needed for the App Store.
