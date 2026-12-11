# Phone setup (Android)

Do this once per phone on install day, with the tech. It takes about 5 minutes.

Android closes apps that run in the background to save battery, and Samsung, Xiaomi and Motorola phones do it most. If Android closes Whole-Home Coach in the tech's pocket, the recording stops. The app alerts the tech within about 3 minutes, but it's better if it never happens.

## Checklist

1. **Install.** On the phone, open the download link: `https://<project>.supabase.co/storage/v1/object/public/app/whole-home-coach-field.apk`. Each build's link is also on the Android build's summary page in GitHub Actions. Tap the downloaded file, allow installs from Chrome when Android asks, then tap Install. The app id is `com.wholehomecoach.field`, so it installs next to Pod Coach without replacing it. Later versions show a **New version ready** banner on the Today screen between visits: tap Download, then Update. Sign-in and settings are kept, because every build uses the same signing key.
2. **Open Whole-Home Coach and sign in** with the work email and the 6-digit code.
3. **Allow the microphone and notifications** when asked. Without notifications, the tech can't see the "Whole-Home Coach stopped recording" alert.
4. **Settings > Phone setup > Allow.** Pick *Allow* on Android's "Let app always run in background?" screen. The card should then say *Allowed*.
5. **Brand-specific step.** The Phone setup card shows the step for that phone:
   - Samsung: Settings > Battery > Background usage limits > *Never sleeping apps* > add Whole-Home Coach. Turn off *Put unused apps to sleep*.
   - Pixel: Settings > Apps > Whole-Home Coach > App battery usage > *Unrestricted*.
   - Motorola: Settings > Apps > Whole-Home Coach > Battery > *Unrestricted*.
   - Xiaomi, Redmi and Poco: Apps > Whole-Home Coach > *Autostart* on, and Battery saver > *No restrictions*.
   - OnePlus: Battery > Battery optimization > Whole-Home Coach > *Don't optimize*.
   - Oppo and Realme: Battery > Whole-Home Coach > *Allow background activity*.
   - Huawei: Battery > App launch > Whole-Home Coach > *Manage manually*, all switches on.
6. **Practice visit.**
   1. Tap *Start a new visit* and enter a test job number (for example `TEST-1`).
   2. Record 2 minutes with the screen locked and the phone in a pocket, then stop.
   3. In Settings, *Audio* should show *All audio uploaded* within a minute when there is signal.
7. **Write down** the phone make, model and Android version for the pilot log.

## If a recording stops

The tech gets a "Whole-Home Coach stopped recording" alert. The audio up to that point is saved and still uploads. Open Whole-Home Coach and turn Record back on, and recording continues for the same visit. Report the phone model to the pod leader, and recheck step 5.

## iPhone

There's nothing to set up for battery. iOS keeps a recording app running while the microphone is in use. Allow the microphone when asked.
