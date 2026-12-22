// Adds what the native projects need for screen-off recording. Safe to run again.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// iOS: microphone purpose text + "audio" background mode (keeps recording with the screen locked)
const plist = join(root, 'ios/App/App/Info.plist');
if (existsSync(plist)) {
  let s = readFileSync(plist, 'utf8');
  const add = (key, xml) => {
    if (!s.includes(`<key>${key}</key>`)) s = s.replace(/<dict>/, `<dict>\n\t<key>${key}</key>\n\t${xml}`);
  };
  add(
    'NSMicrophoneUsageDescription',
    '<string>Whole-Home Coach records your conversation with the customer, after they agree, so your pod leader can coach you and the visit is saved.</string>'
  );
  add('UIBackgroundModes', '<array>\n\t\t<string>audio</string>\n\t</array>');
  add('ITSAppUsesNonExemptEncryption', '<false/>');
  writeFileSync(plist, s);
  console.log('iOS Info.plist patched');
}

// Android: permissions come from the plugin's manifest (merged at build). Keep the screen-off service from being
// killed by battery savers: nothing to add here; foreground service + wake lock are in the plugin.
const gradle = join(root, 'android/variables.gradle');
if (existsSync(gradle)) {
  let s = readFileSync(gradle, 'utf8');
  if (!/androidxCoreVersion/.test(s)) s = s.replace(/ext \{/, "ext {\n    androidxCoreVersion = '1.16.0'");
  writeFileSync(gradle, s);
  console.log('Android variables.gradle checked');
}
