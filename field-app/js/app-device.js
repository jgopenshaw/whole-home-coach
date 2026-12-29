/* Whole-Home Coach field app: the phone itself (field app only).
   Android battery setup, the install prompt, the microphone, health check-ins, app updates and the recording switch.
   Loaded before js/app.js, which starts the app. */
/* ---- Android phone setup: keep Android from closing Whole-Home Coach while it records ---- */
const BRAND_TIPS = {
  samsung:
    'Samsung: Settings > Battery > Background usage limits > Never sleeping apps > add Whole-Home Coach. Also turn off "Put unused apps to sleep".',
  xiaomi:
    'Xiaomi / Redmi / Poco: Settings > Apps > Whole-Home Coach > Autostart on, and Battery saver > No restrictions.',
  oneplus: "OnePlus: Settings > Battery > Battery optimization > Whole-Home Coach > Don't optimize.",
  oppo: 'Oppo / Realme: Settings > Battery > Whole-Home Coach > Allow background activity.',
  huawei: 'Huawei: Settings > Battery > App launch > Whole-Home Coach > Manage manually, all switches on.',
  motorola: 'Motorola: Settings > Apps > Whole-Home Coach > Battery > Unrestricted.',
  google: 'Pixel: Settings > Apps > Whole-Home Coach > App battery usage > Unrestricted.',
};
function brandTip(m) {
  m = String(m || '').toLowerCase();
  const k = Object.keys(BRAND_TIPS).find(
    b => m.includes(b) || (b === 'xiaomi' && /redmi|poco/.test(m)) || (b === 'oppo' && m.includes('realme'))
  );
  return BRAND_TIPS[k] || 'Settings > Apps > Whole-Home Coach > Battery > Unrestricted.';
}
function phoneSetupCard() {
  if (!window.Rec || !Rec.battery) return '';
  if (phoneSetupCard.b === undefined) {
    phoneSetupCard.b = null;
    Rec.battery().then(b => {
      phoneSetupCard.b = b || false;
      if (V.view === 'settings') renderSettings();
    });
  }
  const b = phoneSetupCard.b;
  if (!b) return '';
  const ok = b.ignoring && !b.restricted;
  return `<div class="card set" id="phoneSetup"><h3>Phone setup</h3>
    <dl class="kv"><dt>Background recording</dt><dd>${ok ? '<span class="pill pass">Allowed</span>' : '<span class="pill fail">Not allowed yet</span>'}</dd><dt>Phone</dt><dd>${esc(String(b.manufacturer || '').replace(/^./, c => c.toUpperCase()))} ${esc(b.model || '')}</dd></dl>
    <div class="tip">${ok ? 'Android will leave Whole-Home Coach running while it records with the screen off.' : 'Android may close Whole-Home Coach in your pocket and stop the recording. Tap <b>Allow</b> and choose <b>Allow</b> on the next screen.'}</div>
    <div class="tip" style="margin-top:6px"><b>On this phone:</b> ${esc(brandTip(b.manufacturer))}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${ok ? '' : '<button class="btn primary" data-act="allowbg">Allow</button>'}<button class="btn" data-act="appsettings">Open app settings</button></div></div>`;
}
async function batteryNudge() {
  // once a day, when recording starts on a phone that may close the app in the background
  if (!window.Rec || !Rec.battery) return;
  const b = await Rec.battery();
  if (!b || (b.ignoring && !b.restricted)) return;
  const day = new Date().toDateString();
  if (Services.store.get('whcoach_bg_nudge', '') === day) return;
  Services.store.set('whcoach_bg_nudge', day);
  toast('Allow Whole-Home Coach to run in the background so recording does not stop');
  setTimeout(() => Rec.allowBackground(), 1200);
}
/* Demo only: try each trade. Signed in, a manager or admin sets them on the console's Team page. */
function demoTradesCard() {
  const p = Backend.me() ? null : Trades.mine();
  if (!p) return '';
  const box = (type, name, value, on, title, sub) =>
    `<label><input type="${type}" name="${name}" value="${value}" ${on ? 'checked' : ''}> <span><b>${esc(title)}</b><small>${esc(sub)}</small></span></label>`;
  return p.role === 'tech'
    ? `<div class="card set" id="demoTrades"><h3>Your trade</h3><div class="tip">Demo: pick one to see that person's visit. In a real company, a manager or admin sets it on the Team page.</div><div class="radios">${Object.entries(
        TECH_TRADES
      )
        .map(([t, x]) => box('radio', 'dtrade', t, p.trade === t, Trades.name(t), x.checks))
        .join('')}</div></div>`
    : `<div class="card set" id="demoTrades"><h3>Trades you can sell</h3><div class="tip">Demo: pick some to see the bundle hold back the rest. With none picked, nothing is held back. In a real company, a manager or admin sets them on the Team page.</div><div class="radios">${Object.entries(
        TRADES
      )
        .map(([t, x]) => box('checkbox', 'dsell', t, p.sells.includes(t), x.name, x.covers))
        .join('')}</div></div>`;
}
function renderSettings() {
  if (window.Rec && Rec.micInfo && !renderSettings._m) {
    renderSettings._m = 1;
    Rec.micInfo().then(m => {
      const n = m && m.external ? m.input : '';
      if (n !== (renderSettings.mic || '')) {
        renderSettings.mic = n;
        if (V.view === 'settings') renderSettings();
      }
    });
  }
  const m = listenMode();
  const sup = Services.transcription.browserSupported;
  const dev = Services.transcription.deviceSupported();
  const eng = Services.transcription.engine();
  const standalone = isStandalone();
  $('#app').innerHTML = `<div class="page">
   <header class="pagehead"><h1 class="hello" style="margin:0">Settings</h1></header>
   ${accountCard()}
   ${phoneSetupCard()}
   ${window.SoundCheck ? SoundCheck.cardHTML(renderSettings.mic) : ''}
   ${window.AutoFill ? AutoFill.modeHTML() : ''}
   <div class="card set">
    <h3>You</h3>
    <label class="lbl"><span>Your name</span><input class="input" id="techName" value="${esc(techName())}" autocomplete="name"></label>
   </div>
   <div class="card set">
    <h3>Your role</h3>
    <div class="tip">Decides which process this phone runs. Your leader keeps one active template for each role and can switch it from the console. Company: ${esc(Services.tenant.current().name)}.</div>
    <div class="radios">
     ${TRACK_IDS.map(t => `<label><input type="radio" name="role" value="${t}" ${role() === t ? 'checked' : ''}> <span><b>${esc(ROLE_LABEL[t])}</b><small>${esc(ROLE_DESC[t])}</small></span></label>`).join('')}
    </div>
   </div>
   ${demoTradesCard()}
   <div class="card set">
    <h3>Listening</h3>
    <div class="tip">How Coach hears the conversation. Always ask the homeowner first.</div>
    <div class="radios">
     ${REAL() ? '' : `<label><input type="radio" name="lm" value="demo" ${m === 'demo' ? 'checked' : ''}> <span><b>Demo conversation</b><small>Plays a scripted conversation on the Alvarez job so you can see Coach work.</small></span></label>`}
     <label><input type="radio" name="lm" value="device" ${m === 'mic' && eng === 'device' ? 'checked' : ''} ${dev ? '' : 'disabled'}> <span><b>Listen on this phone (recommended)</b><small>${dev ? 'Free. A speech model runs on the phone itself, so the conversation never leaves it and it works without signal. Also notices when the homeowner gets louder or higher on a topic. Download and test it below first.' : 'Not available in this browser.'}</small></span></label>
     <label><input type="radio" name="lm" value="apple" ${m === 'mic' && eng === 'apple' ? 'checked' : ''} ${sup ? '' : 'disabled'}> <span><b>Backup: the phone's built-in dictation</b><small>${sup ? "Free. Uses the browser's own speech recognition, which on iPhone sends the audio to Apple. Needs signal, no tone, and can stop on its own. Use only if the option above will not run." : 'Not available in this browser.'}</small></span></label>
     <label><input type="radio" name="lm" value="type" ${m === 'type' ? 'checked' : ''}> <span><b>Off: type only</b><small>Coach works from what you type and tap.</small></span></label>
    </div>
    <div class="tip">Both microphone options stop if the screen locks: that is true of every app run from the browser on iPhone. Whole-Home Coach keeps the screen awake while it listens; do not press the side button during a visit.</div>
   </div>
   ${asrCard()}
   <div class="card set">
    <h3>Live link to your pod leader</h3>
    <div class="tip">Sends your step, the live transcript and missed steps to ${LEAD}'s console as you go, and shows his messages and approvals here right away. Encrypted with your pod code. Works on any signal; nothing to sign in to.</div>
    ${window.Backend && Backend.status().on ? '' : `<div class="tip" id="demoPair">Demo: this device made its own code, so no one else's demo can reach it. To pair it with a demo console, type the code shown in the console's Settings here and tap Save.</div>`}
    <div id="linkBox">${linkHTML()}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><input class="input mono" id="podCode" placeholder="Pod code from the console" value="${esc(window.Relay ? Relay.code() : '')}" autocomplete="off" autocapitalize="characters" style="max-width:220px"><button class="btn" data-act="savecode">Save code</button></div>
   </div>
   <div class="card set">
    <h3>Sales process</h3>
    <dl class="kv"><dt>Role</dt><dd>${ROLE_LABEL[role()]}</dd><dt>Process</dt><dd>${esc(P.name)}</dd><dt>Version</dt><dd>v${P.version}</dd><dt>Loaded from</dt><dd>${esc(PROC.source)}</dd><dt>Steps</dt><dd>${P.steps.length} steps · ${P.steps.reduce((t, x) => t + x.fields.length, 0)} items</dd></dl>
    <div class="tip">Your pod leader builds the process in the leader console. When they publish, it arrives here by itself over the live link${V.pendingProc ? '. <b>A new version is waiting: you get it on your next visit.</b>' : '.'} If the link is ever down, they can send you a <span class="mono">process.json</span> file to import.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn" for="procFile" style="cursor:pointer">Import process file</label><input class="filehide" type="file" id="procFile" accept=".json,application/json">
     ${PROC.source === 'imported file' || PROC.source === 'console (live link)' ? '<button class="btn" data-act="clearproc">Use built-in template</button>' : ''}</div>
   </div>
   <div class="card set">
    <h3>Connections</h3>
    <div class="stlist">${[
      ['ServiceTitan', 'Test results, equipment, estimates, photos and follow-up tasks'],
      ['Live transcription', 'On this phone, free (speaker labels come later from the AI coach)'],
      ['AI coach', 'Answers in ' + LEAD + "'s style, escalates what it cannot answer"],
      ['Pod leader live feed', 'Your progress on ' + LEAD + "'s monitor, and their replies here"],
    ]
      .map(
        x =>
          `<div class="stitem"><span class="tick" style="border-color:var(--warn)"></span><div><b style="font-weight:600">${x[0]}</b><small>${x[1]}</small></div><span class="pill ${x[0] === 'Live transcription' || x[0] === 'Pod leader live feed' || Services.mode !== 'mock' ? 'pass' : 'warn'}">${x[0] === 'Live transcription' || x[0] === 'Pod leader live feed' ? 'Real' : Services.mode === 'mock' ? 'Mock' : 'Live'}</span></div>`
      )
      .join('')}</div>
   </div>
   <div class="card set">
    <h3>Install on your phone or iPad</h3>
    ${standalone ? '<div class="banner pass">Installed. You are running Whole-Home Coach from your home screen.</div>' : `<ol class="steps"><li>Open this page in <b>Safari</b> (iPhone, iPad) or <b>Chrome</b> (Android).</li><li>Tap <b>Share</b> <span aria-hidden="true">⎋</span> then <b>Add to Home Screen</b>. On Android tap the menu, then <b>Install app</b>.</li><li>Open Whole-Home Coach from the new icon. It runs full screen and works with a weak signal.</li></ol>`}
    ${deferredInstall ? '<button class="btn primary" data-act="install">Install Whole-Home Coach</button>' : ''}
   </div>
   <div class="card set">
    <h3>This device</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn danger" data-act="resetall">Clear visit in progress and history</button></div>
    <div class="tip">App ${esc(CONFIG.APP_VERSION)} · ${Services.mode === 'mock' ? 'mock services' : 'API ' + esc(CONFIG.API_BASE)}</div>
   </div>
  </div>`;
}

/* ---- install prompt ---- */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  if (V.view === 'settings') renderSettings();
  showInstallHint();
});
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
function isIOS() {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}
function showInstallHint() {
  if (isStandalone() || window.POD_NATIVE_BUILD) return;
  let dismissed = Services.store.get('whcoach_hint_dismissed', false);
  if (dismissed) return;
  const el = $('#installHint');
  if (isIOS())
    el.innerHTML = `<span>Install Whole-Home Coach: tap <b>Share</b> then <b>Add to Home Screen</b>.</span><button class="iconbtn" data-act="hidehint" aria-label="Dismiss">✕</button>`;
  else if (deferredInstall)
    el.innerHTML = `<span>Install Whole-Home Coach on this device for full screen use.</span><button class="btn small primary" data-act="install">Install</button><button class="iconbtn" data-act="hidehint" aria-label="Dismiss">✕</button>`;
  else return;
  el.hidden = false;
}

/* ---- mic wiring ---- */
function startListening() {
  F.listen = listenMode();
  if (F.listen === 'mic' && F.consent === 'yes') {
    F.recOn = true;
    F.recHelp = false;
    const native = window.Rec && Rec.native;
    if (window.ScreenAwake && !native) ScreenAwake.on();
    const mins = x => (x >= 60 ? Math.round(x / 60) + ' min' : x + ' s');
    const onLine = l => {
      micLine(l.text, l);
    };
    const onState = (st, x) => {
      // the recorder keeps going even if live text on the phone fails (the server transcribes the audio)
      if (window.Rec && Rec.active() && /^error/.test(st) && !/blocked/.test(st)) {
        F.textErr = st;
        F.micState = 'listening';
        refresh();
        LIVE.tick(true);
        return;
      }
      if (st === 'gap') {
        F.tx.push({
          cue: `Listening paused for ${mins(x)} while the screen was off or the app was in the background. Anything said then was missed.`,
          at: clock(),
        });
        refresh();
        return;
      }
      if (st === 'gap-bg') {
        F.tx.push({
          cue: `Screen was off for ${mins(x)}. Recording continued; the text for that part is added after the audio uploads.`,
          at: clock(),
        });
        refresh();
        return;
      }
      F.micState = st;
      if (recState() === 'blocked') F.recHelp = true;
      refresh();
      LIVE.tick(true);
    };
    // Signed in: record the whole conversation (native app: also with the screen off) and save it
    if (window.VS && VS.live() && window.Rec && Rec.available()) {
      F.micState = 'Starting the recorder';
      const recState_ = (st, x) => {
        if (st === 'gap') {
          F.tx.push({
            cue: `Recording was interrupted for ${mins(Math.round(((x && x.ms) || 0) / 1000))} (${(x && x.reason) || 'phone call or another app'}).`,
            at: clock(),
          });
          refresh();
          return;
        }
        if (st === 'interrupted') {
          F.micState = 'paused: interrupted by a call or another app. It resumes by itself.';
          refresh();
          LIVE.tick(true);
          return;
        }
        if (st === 'recording') {
          if (/^paused: interrupted/.test(F.micState || '')) F.micState = 'listening';
          refresh();
          return;
        }
        if (st === 'stopped') {
          recStoppedNote(x && x.message);
          Backend.report('recording_stopped', (x && x.message) || 'stopped', {
            recording_id: (x && x.recordingId) || null,
          });
          return;
        }
        if (st === 'error') {
          F.micState = 'error: ' + ((x && x.message) || 'recorder stopped');
          refresh();
          LIVE.tick(true);
        }
      };
      if (native) batteryNudge();
      VS.startRecording(recState_, native ? b64 => Listen.pushPcm(b64) : null)
        .then(() => {
          // 20-second sound check: faint voices or a loud TV get a tip while it can still be fixed
          if (window.SoundCheck)
            SoundCheck.begin(r => {
              F.sound = r;
              F.tx.push({ cue: r.text, at: clock(), sound: r.status });
              refresh();
              LIVE.tick(true);
            });
          return Services.transcription.start(onLine, onState, { external: native });
        })
        .catch(e => {
          F.micState =
            e && e.blocked
              ? 'error: microphone blocked'
              : 'error: ' + ((e && e.message) || 'could not start recording');
          if (e && e.blocked) F.recHelp = true;
          refresh();
          LIVE.tick(true);
        });
      return;
    }
    Services.transcription.start(onLine, onState);
  }
}
/* The phone stopped the recording without the tech pressing Stop (Android closed the app, the microphone failed).
   What was recorded is kept and uploads; the tech is told plainly and turns Record back on (a fresh recording, same visit). */
function recStoppedNote(reason, at) {
  const t = new Date(at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); // time of day, not the visit timer
  F.micState = 'error: recording stopped';
  F.recStoppedAt = t;
  F.tx.push({
    cue: `Recording stopped at ${t}${reason ? ' (' + reason + ')' : ''}. What was recorded before that is saved. Turn Record back on to keep recording this visit.`,
    at: clock(),
  });
  toast('Recording stopped. Turn Record back on.');
  refresh();
  LIVE.tick(true);
}
/* ---- health: report problems and check in (signed in only; see backend.js report / checkIn) ---- */
window.addEventListener('error', e => {
  if (window.Backend && REAL())
    Backend.report(
      'js_error',
      (e.message || 'error') + (e.filename ? ' @' + String(e.filename).split('/').pop() + ':' + e.lineno : ''),
      { view: V.view, screen: F.screen || null }
    );
});
window.addEventListener('unhandledrejection', e => {
  if (window.Backend && REAL())
    Backend.report('js_error', 'unhandled: ' + String((e.reason && e.reason.message) || e.reason).slice(0, 300), {
      view: V.view,
    });
});
async function checkIn() {
  if (!window.Backend || !REAL()) return;
  const d = { platform: window.Capacitor && Capacitor.getPlatform ? Capacitor.getPlatform() : 'web' };
  try {
    if (window.Rec && Rec.native) {
      d.audio_waiting = await Rec.pending();
      d.audio_refused = Rec.parked ? await Rec.parked() : 0;
      const b = Rec.battery ? await Rec.battery() : null;
      if (b) {
        d.model = ((b.manufacturer || '') + ' ' + (b.model || '')).trim();
        d.background_ok = !!(b.ignoring && !b.restricted);
      }
    }
  } catch (e) {}
  if (!d.model) d.model = navigator.userAgent.slice(0, 120);
  Backend.checkIn(d);
}
setInterval(checkIn, 10 * 60000);
/* ---- app updates (Android pilot build, installed from a link) ----
   The build workflow uploads each release with latest.json to Supabase Storage; the app compares its own
   build number and offers the new one on the Today screen (never while a visit is in progress). Checked at
   start and when the app comes back, at most every 3 hours. No backend settings (demo) or not Android: off. */
const UPD = { info: null, checkedAt: 0 };
async function checkUpdate() {
  const C_ = window.CONFIG || {};
  const App_ = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
  if (!C_.SUPABASE_URL || !App_ || !(Capacitor.getPlatform && Capacitor.getPlatform() === 'android')) return;
  if (Date.now() - UPD.checkedAt < (window.WHC_UPDATE_EVERY_MS || 3 * 3600000)) return;
  UPD.checkedAt = Date.now();
  try {
    const [mine, r] = await Promise.all([
      App_.getInfo(),
      fetch(C_.SUPABASE_URL.replace(/\/$/, '') + '/storage/v1/object/public/app/latest.json?t=' + Date.now(), {
        cache: 'no-store',
      }),
    ]);
    if (!r.ok) return;
    const l = await r.json();
    const fresh = l && l.code && +l.code > +(mine.build || 0) && /^https:\/\//.test(l.url || '') ? l : null;
    if (!!fresh !== !!UPD.info || (fresh && UPD.info && fresh.code !== UPD.info.code)) {
      UPD.info = fresh;
      if (V.view === 'today' && !document.body.classList.contains('in-visit')) renderToday();
    }
  } catch (e) {}
}
function updateBannerHTML() {
  const u = UPD.info;
  if (!u) return '';
  return `<div class="banner ai" id="updBanner" style="margin-bottom:14px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>New version ready</b> (${esc(u.version)}). Install it between visits: tap Download, then open the file and tap Update.</span><a class="btn small primary" href="${esc(u.url)}" target="_blank" rel="noopener">Download</a></div>`;
}
/* When the app opens or comes back: did the phone stop a recording while we were away? */
async function checkInterruption() {
  if (!window.Rec || !Rec.native || !REAL() || !Rec.lastInterruption) return;
  const n = await Rec.lastInterruption();
  if (!n) return;
  Backend.report('recording_stopped', n.reason || 'stopped', { recording_id: n.recordingId || null, at: n.at || null });
  if (F.job && F.screen !== 'brief') {
    if (!F.recOn) F.recOn = true;
    recStoppedNote(n.reason, n.at);
  } else toast('A recording stopped early (' + (n.reason || 'the phone closed the app') + '). Its audio is saved.');
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    checkInterruption();
    checkIn();
    checkUpdate();
    if (V.view === 'settings' && phoneSetupCard.b !== undefined) {
      phoneSetupCard.b = undefined;
      renderSettings();
    }
  }
});
function stopListening() {
  F.recOn = false;
  if (window.SoundCheck) SoundCheck.reset();
  Services.transcription.stop();
  if (window.ScreenAwake) ScreenAwake.off();
  if (window.VS) VS.stopRecording();
}

/* ---- Recording switch: one tap does everything ----
   On: confirms consent, switches from the demo to the real microphone if needed, asks iOS/Android for the
   microphone, downloads the speech model the first time, starts listening, keeps the screen awake,
   and the text goes to the leader console as it is heard. Off: stops the microphone. */
function recState() {
  if (!F.recOn) return 'off';
  const m = F.micState || '';
  if (/blocked|not-allowed|service-not-allowed|NotAllowed/i.test(m)) return 'blocked';
  if (m === 'listening') return 'on';
  if (/^paused/.test(m)) return 'paused';
  if (/^(error|unsupported)/.test(m)) return 'error';
  return 'starting';
}
function recBarHTML() {
  const st = recState();
  const declined = F.consent === 'no';
  const label = {
    off: 'Recording off',
    on: 'Recording',
    starting: 'Starting…',
    paused: 'Paused',
    blocked: 'Microphone blocked',
    error: 'Not recording',
  }[st];
  const sub =
    st === 'off'
      ? declined
        ? 'Homeowner declined. Tap only if they change their mind.'
        : F.listen === 'demo' && F.consent === 'yes'
          ? 'Demo conversation playing. Tap to record for real.'
          : 'Tap to start. Text goes to ' + LEAD + ' live.'
      : st === 'on'
        ? F.textErr && window.Rec && Rec.active()
          ? `${clock()} · live text off on this phone; the full transcript comes after upload`
          : `${clock()} · ${window.Rec && Rec.native ? 'keeps recording with the screen off · ' : ''}${LEAD} sees the text live`
        : st === 'starting'
          ? esc(F.micState || 'Asking for the microphone')
          : st === 'paused'
            ? /interrupted/.test(F.micState || '')
              ? 'Interrupted by a call. It resumes by itself.'
              : 'Screen was off. Tap to start again.'
            : st === 'blocked'
              ? 'Tap for how to allow it'
              : F.micState === 'error: recording stopped'
                ? 'Stopped at ' + esc(F.recStoppedAt || '') + '. Tap to turn it back on.'
                : esc(F.micState || '');
  const on = st === 'on' || st === 'starting' || st === 'paused';
  return `<div class="recbar ${st}">
    <button class="recsw ${on ? 'on' : ''}" data-act="rec" role="switch" aria-checked="${on}" aria-label="Recording ${on ? 'on' : 'off'}"><span class="knob"></span></button>
    <button class="recinfo" data-act="${F.micState === 'error: recording stopped' ? 'rec' : st === 'blocked' || st === 'error' ? 'rechelp' : st === 'paused' ? 'rec' : 'openlive'}"><b>${st === 'on' ? '<span class="rec"></span> ' : ''}${label}</b><small>${sub}</small></button>
  </div>${st === 'on' || (F.listen === 'demo' && F.consent === 'yes' && !F.recOn) ? liveBarHTML() : ''}`;
}
function recPanelHTML() {
  // sound check said voices are faint or the background is loud: show it on the step screen until dismissed
  const sw =
    F.sound && F.sound.status !== 'good' && !F.soundHide && F.recOn
      ? `<div class="cue warn"><div class="cue-h"><span>${F.sound.status === 'faint' ? 'Voices are faint' : 'Loud background'}</span><button data-act="soundhide" aria-label="Close">✕</button></div><div>${esc(F.sound.text)}</div></div>`
      : '';
  return sw + recPanelInner();
}
function recPanelInner() {
  const cb = window.VS ? VS.consentBarHTML() : '';
  if (cb && !F.recAsk && !(F.recHelp && (recState() === 'blocked' || recState() === 'error'))) return cb;
  if (F.recAsk)
    return `<div class="cue"><div class="cue-h"><span>Before you record</span></div>
    <div>Has the homeowner agreed to the app listening? Recording without consent is illegal in many states.</div>
    <div class="tip" style="margin-top:6px">Phone placement: shirt pocket with the charging port facing up, or face up on the table between you and the customer. Not in a back pocket.</div>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn primary small" data-act="recyes">Yes, they agreed. Start recording</button><button class="btn small" data-act="recno">Cancel</button></div></div>`;
  if (F.recHelp && (recState() === 'blocked' || recState() === 'error'))
    return `<div class="cue warn"><div class="cue-h"><span>Let Whole-Home Coach use the microphone</span><button data-act="rechide" aria-label="Close">✕</button></div>
    ${
      isIOS()
        ? `<ol class="steps" style="margin:6px 0 0">
      <li>Open the iPhone <b>Settings</b> app (the gray gear).</li>
      <li>Tap <b>Apps</b>, then <b>Safari</b>. On older iPhones, scroll down and tap <b>Safari</b>.</li>
      <li>Tap <b>Microphone</b> and choose <b>Allow</b>.</li>
      <li>Come back to Whole-Home Coach, swipe it closed, open it again, and tap the switch.</li>
      <li>Still blocked? In Settings tap <b>Screen Time</b> › <b>Content &amp; Privacy Restrictions</b> › <b>Microphone</b> › <b>Allow Changes</b>.</li></ol>`
        : `<ol class="steps" style="margin:6px 0 0">
      <li>In Chrome, tap the icon left of the web address (or the menu ⋮ › <b>Site settings</b> in the installed app).</li>
      <li>Tap <b>Permissions</b> › <b>Microphone</b> › <b>Allow</b>.</li>
      <li>Come back and tap the switch again.</li></ol>`
    }
    <div class="tip" style="margin-top:6px">${esc(F.micState || '')}</div></div>`;
  return '';
}
function recStart() {
  const t = Services.transcription;
  if (listenMode() !== 'mic') {
    t.setEngine(t.deviceSupported() ? 'device' : 'apple');
    t.setMode('mic');
    toast("Recording with this phone's microphone");
  }
  F.timers.forEach(clearTimeout);
  F.timers = [];
  startListening();
  refresh();
}
