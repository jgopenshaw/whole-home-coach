/* =========================================================
   Field app shell: pages, routing, saved visit, settings, install.
   Views: today | visit | coaching | settings
   ========================================================= */
const FIELD_VIEWS = ['today', 'visit', 'calls', 'coaching', 'settings'];
const PROC = { source: 'built-in template' };
const VISIT_KEY = 'whcoach_visit_in_progress_v1';
function listenMode() {
  return Services.transcription.mode();
}
function techName() {
  return Services.store.get('whcoach_tech_name', CONFIG.TECH_NAME || 'Dylan R.');
}
/* Which track this phone runs: technician diagnostic workflow, or the sales rep track. */
function role() {
  return validTrack(Services.store.get('whcoach_role', 'tech'));
}
const ROLE_LABEL = Object.fromEntries(TRACK_IDS.map(t => [t, ROLES[TRACK_DEFS[t].role].name]));
const ROLE_DESC = {
  tech: 'Diagnostic workflow: tune-up checklist, tests, findings and repair options.',
  sales:
    'Consultative in-home sales track: 8 steps, starting with know your buyer, with checklists, live coach prompts and a 100-point call score.',
  csr: 'Inbound calls: disclosure, safety screen, need, offer, booking. Scored for process compliance.',
  outbound:
    'Outbound lead calls for campaigns: consent and Do Not Call checks, qualify, set the appointment. Scored for compliance.',
};

/* ---- keep the visit if the phone kills the app (iOS does this often) ---- */
function persistVisit() {
  if (!F.job || (F.screen === 'brief' && !F.t0)) {
    return;
  }
  const keep = Object.assign({}, F, {
    timers: [],
    typing: false,
    auto: false,
    coachOpen: false,
    present: false,
    micState: null,
    recOn: false,
    recAsk: false,
    recHelp: false,
  });
  Services.store.set(VISIT_KEY, keep);
}
function restoreVisit() {
  const s = Services.store.get(VISIT_KEY, null);
  if (!s || !s.job) return false;
  F = Object.assign(freshVisit(s.job), s, { timers: [] });
  // lines already heard should not replay
  return true;
}
function clearVisit() {
  try {
    localStorage.removeItem(VISIT_KEY);
  } catch (e) {}
}

/* ---- routing ---- */
function hashView() {
  const h = location.hash.slice(1);
  return FIELD_VIEWS.includes(h) ? h : 'today';
}
function setView(v) {
  if (v === 'visit' && !F.job) v = 'today';
  V.view = v;
  try {
    history.replaceState(null, '', '#' + v);
  } catch (e) {
    location.hash = v;
  }
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => {
  const v = hashView();
  if (v !== V.view) {
    V.view = v;
    render();
  }
});
function refresh() {
  if (V.view === 'visit') {
    renderField._keep = true;
    renderField();
  } else if (F.screen === 'step') playStep();
  if (V.view === 'today') renderToday();
}

function render() {
  const inVisit = V.view === 'visit';
  document.body.classList.toggle('in-visit', inVisit);
  $('#phone').hidden = !inVisit;
  $('#app').hidden = inVisit;
  $('#tabbar').hidden = inVisit;
  document.querySelectorAll('#tabbar button').forEach(b => b.setAttribute('aria-current', b.dataset.v === V.view));
  if (inVisit) {
    renderField._keep = false;
    renderField();
    return;
  }
  $('#phone').innerHTML = '';
  if (window.VS && VS.needsSignIn()) {
    $('#tabbar').hidden = true;
    $('#app').innerHTML = VS.signInHTML();
    return;
  }
  if (V.view === 'calls') renderCalls();
  else if (V.view === 'coaching') renderCoaching();
  else if (V.view === 'settings') renderSettings();
  else renderToday();
}

/* ---- Today ---- */
let JOBS = [];
/* ---- Signed in: the pod leader's real name, the tech's own visits, and the new-visit form ---- */
function applyLeader() {
  if (!REAL()) return;
  const m = Backend.me() || {};
  const n = m.leader && m.leader.full_name ? String(m.leader.full_name).trim() : '';
  LEAD = n ? n.split(/\s+/)[0] : 'your pod leader';
}
const VISIT_TYPES = {
  tech: ['Tune-up', 'Repair call', 'Maintenance plan visit', 'Warranty visit', 'Whole-home check'],
  sales: ['Whole-home consultation', 'Replacement estimate', 'Follow-up visit', 'Second opinion'],
  csr: ['Inbound call'],
  outbound: ['Outbound call'],
};
const US_STATES =
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' '
  );
let MYV = { rows: null, err: '' };
const NV = { open: false, v: {}, err: {} };
async function loadMyVisits() {
  if (!REAL()) return;
  const m = Backend.me();
  try {
    const { data, error } = await Backend.db()
      .from('interactions')
      .select('id,external_job_id,track,kind,status,started_at,ended_at,outcome,location_state,job:field_data->job')
      .eq('member_id', m.id)
      .order('started_at', { ascending: false })
      .limit(25);
    if (error) throw error;
    MYV = { rows: data || [], err: '' };
  } catch (e) {
    MYV = { rows: MYV.rows || [], err: 'Could not load your visits. They are still saved.' };
  }
  if (V.view === 'today') renderToday();
}
function nvValidate(v) {
  const e = {};
  const job = String(v.job || '').trim();
  if (!job) e.job = 'Enter the job number from your field service system.';
  else if (!/^[A-Za-z0-9][A-Za-z0-9 #\-\/.]{0,39}$/.test(job))
    e.job = 'Use letters, numbers and dashes only (up to 40).';
  if (!v.type) e.type = 'Pick the visit type.';
  if (!v.state || !US_STATES.includes(String(v.state).toUpperCase()))
    e.state = 'Pick the state. It sets the recording consent rules.';
  if (v.city && String(v.city).length > 60) e.city = 'City is too long.';
  if (v.last && String(v.last).length > 60) e.last = 'Last name is too long.';
  return e;
}
function nvHTML() {
  const v = NV.v,
    e = NV.err,
    types = VISIT_TYPES[role()] || VISIT_TYPES.tech,
    er = k => (e[k] ? `<div class="nv-err" role="alert">${esc(e[k])}</div>` : '');
  return `<div class="card nv" id="nvCard"><h3 style="margin:0 0 4px">Start a new visit</h3><div class="tip">The job number links this visit to the job in your field service system (for example ServiceTitan). The customer's name stays in a locked customer record and is never saved on the visit.</div>
   <label class="lbl"><span>Job number <span class="star">*</span></span><input class="input mono" id="nvJob" data-nv="job" value="${esc(v.job || '')}" inputmode="text" autocomplete="off" placeholder="e.g. 48213"></label>${er('job')}
   <div class="lbl"><span>Visit type <span class="star">*</span></span><div class="chips" role="radiogroup" aria-label="Visit type">${types.map(t => `<button type="button" role="radio" aria-checked="${v.type === t}" class="${v.type === t ? 'on' : ''}" data-act="nvtype" data-o="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>${er('type')}
   <label class="lbl"><span>Customer last name <span class="muted">(optional)</span></span><input class="input" id="nvLast" data-nv="last" value="${esc(v.last || '')}" autocomplete="off"></label>${er('last')}
   <div class="nv-row"><label class="lbl" style="flex:2"><span>City</span><input class="input" id="nvCity" data-nv="city" value="${esc(v.city || '')}" autocomplete="off"></label>
    <label class="lbl" style="flex:1"><span>State <span class="star">*</span></span><select class="input" id="nvState" data-nv="state"><option value="">State</option>${US_STATES.map(x => `<option ${String(v.state || '').toUpperCase() === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>${er('city')}${er('state')}
   ${v.state && window.VS && VS.ALL_PARTY.includes(String(v.state).toUpperCase()) ? `<div class="tip">${esc(String(v.state).toUpperCase())} requires every person's consent before recording.</div>` : ''}
   <div class="nv-foot"><button class="btn" data-act="nvcancel">Cancel</button><button class="btn primary" data-act="nvstart">Start visit</button></div></div>`;
}
function renderTodayReal() {
  const inProg = F.job && F.job.real && (F.t0 || F.screen !== 'brief');
  const m = Backend.me() || {};
  const team = m.team && m.team.name;
  const h = new Date().getHours();
  const hi = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const rows = (MYV.rows || []).filter(r => !(F.iid && r.id === F.iid));
  const st = r =>
    r.status === 'completed'
      ? r.outcome
        ? esc(r.outcome)
        : 'Finished'
      : r.status === 'in_progress'
        ? 'In progress'
        : esc(r.status);
  $('#app').innerHTML = `<div class="page">
   <header class="pagehead"><div class="brand"><div class="brand-mark">WH</div><div><b>Whole-Home Coach</b></div></div></header>
   <h1 class="hello">${hi}, ${esc(techName().split(' ')[0])}</h1>
   <p class="muted" style="margin:2px 0 16px">${team ? esc(team) + ' · ' : ''}Pod leader: ${esc(LEAD)} · <span class="pill ${role() === 'sales' ? 'ai' : 'plain'}">${ROLE_LABEL[role()]}</span> · ${esc(P.name)} v${P.version}</p>
   ${inProg ? `<div class="banner ai" style="margin-bottom:14px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>Visit in progress:</b> ${esc(F.job.home)} · ${F.screen === 'sync' ? 'wrap-up' : F.screen === 'brief' ? 'not started' : 'step ' + (F.idx + 1)}</span><button class="btn small primary" data-act="resumevisit">Resume</button></div>` : ''}
   ${inProg ? '' : updateBannerHTML()}
   ${NV.open ? nvHTML() : `<button class="btn primary nv-open" data-act="nvopen" ${inProg && F.t0 && F.screen !== 'sync' ? 'disabled title="Finish the visit in progress first"' : ''}>+ Start a new visit</button>`}
   <div class="secthead" style="margin-top:18px"><span>Your visits</span><span>${MYV.rows ? rows.length : ''}</span></div>
   <div class="card" style="padding:6px 14px">${
     MYV.rows === null
       ? '<div class="empty">Loading your visits…</div>'
       : rows.length
         ? rows
             .map(r => {
               const j = r.job || {};
               return `<div class="ins-item"><span><b>Job ${esc(r.external_job_id || '—')}</b> · ${esc(j.booked || r.kind || '')}${j.city ? ' · ' + esc(j.city) : ''}${r.location_state ? ', ' + esc(r.location_state) : ''}</span><span class="src">${r.started_at ? new Date(r.started_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' · ' : ''}${st(r)}</span></div>`;
             })
             .join('')
         : '<div class="empty">No visits yet. Tap "Start a new visit" when you arrive at a job.</div>'
   }
   ${MYV.err ? `<div class="tip" style="color:var(--fail)">${esc(MYV.err)}</div>` : ''}</div>
  </div>`;
}

function renderToday() {
  if (window.VS && VS.needsSignIn()) {
    $('#tabbar').hidden = true;
    $('#app').innerHTML = VS.signInHTML();
    return;
  }
  if (!document.body.classList.contains('in-visit')) $('#tabbar').hidden = false;
  if (REAL()) return renderTodayReal();
  const hist = Services.serviceTitan.history();
  const inProg = F.job && (F.t0 || F.screen !== 'brief');
  const h = new Date().getHours();
  const hi = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  $('#app').innerHTML = `<div class="page">
   <header class="pagehead"><div class="brand"><div class="brand-mark">WH</div><div><b>Whole-Home Coach</b></div></div>${Services.mode === 'mock' ? '<span class="mockflag">Mock data</span>' : ''}</header>
   <h1 class="hello">${hi}, ${esc(techName().split(' ')[0])}</h1>
   <p class="muted" style="margin:2px 0 16px">${LEAD}'s pod · <span class="pill ${role() === 'sales' ? 'ai' : 'plain'}">${ROLE_LABEL[role()]}</span> · ${esc(P.name)} v${P.version} <span class="src">(${esc(PROC.source)})</span></p>
   ${(() => {
     const c = Services.store.get('whcoach_commit', null);
     return c && c.text && role() === 'sales'
       ? `<div class="banner ai" style="margin-bottom:14px"><span>◆</span><span><b>Your focus this week:</b> ${esc(c.text)}</span></div>`
       : '';
   })()}
   ${inProg ? `<div class="banner ai" style="margin-bottom:14px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>Visit in progress:</b> ${esc(F.job.home)} · ${F.screen === 'sync' ? 'wrap-up' : 'step ' + (F.idx + 1)}</span><button class="btn small primary" data-act="resumevisit">Resume</button></div>` : ''}
   <div class="secthead"><span>Today's appointments</span><span>${JOBS.length}</span></div>
   <div class="joblist">${
     JOBS.length
       ? JOBS.map(
           j => `<button class="job" data-act="openjob" data-id="${esc(j.id)}">
     <span class="jtime mono">${esc(j.time)}</span>
     <span class="jmain"><b>${esc(j.home)}</b><span class="muted">${esc(j.booked)}</span><span class="muted" style="font-size:13px">${esc(j.address)}</span></span>
     <span class="pill ${/Hot/.test(j.heat) ? 'fail' : /Cold/.test(j.heat) ? 'plain' : 'warn'}">${esc(j.heat)}</span>
     ${j.demo ? '<span class="pill ai jdemo">Demo conversation</span>' : ''}</button>`
         ).join('')
       : '<div class="empty">Loading…</div>'
   }</div>
   ${
     hist.length
       ? `<div class="secthead" style="margin-top:18px"><span>Recently synced</span></div><div class="card" style="padding:6px 14px">${hist
           .slice(0, 5)
           .map(
             v =>
               `<div class="ins-item"><span><b>${esc((Services.jobs.byId(v.jobId) || {}).home || v.jobId)}</b> · ${esc(v.outcome || '')}</span><span class="src">${new Date(v.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><small>${esc((v.summary || '').slice(0, 140))}${(v.summary || '').length > 140 ? '…' : ''}</small></div>`
           )
           .join('')}</div>`
       : ''
   }
  </div>`;
}

/* ---- Settings ---- */
/* Signed-in account, saving and upload status (real backend) */
function saveStateText(s) {
  return (
    (s.waiting
      ? s.waiting +
        ' update' +
        (s.waiting > 1 ? 's' : '') +
        ' waiting to send. They are kept on this phone until they go.'
      : 'Everything saved') +
    (s.error && s.waiting ? ` <small class="muted">(${esc(s.error.slice(0, 90))})</small>` : '') +
    (s.storageFull
      ? `<div class="banner fail" style="margin-top:6px" role="alert"><span>!</span><span>${esc(s.storageError)}</span></div>`
      : '')
  );
}
/* Rows the database refused, or that failed with an answer 20 times: kept here, never deleted. */
function notSavedHTML(s) {
  const L = Backend.notSaved();
  if (!L.length) return '';
  return `<div class="notsaved" id="notSaved"><b>Not saved (${L.length})</b><div class="tip">The database would not take these. They are kept on this phone. Tell your pod leader if Try again does not clear them.</div>
    ${L.slice(-8)
      .map(
        x =>
          `<div class="ins-item"><span>${esc(x.what)}<small class="muted" style="display:block">${esc(x.error)}</small></span><span class="src">${x.at ? new Date(x.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}</span></div>`
      )
      .join('')}
    <button class="btn small primary" data-act="retrysave">Try again</button></div>`;
}
function accountCard() {
  if (!window.Backend || !Backend.on)
    return `<div class="card set"><h3>Account</h3><div class="tip">Demo mode: visits stay on this phone. The real database is switched on in js/config.js (SUPABASE_URL).</div></div>`;
  const s = Backend.status();
  if (!s.signedIn)
    return `<div class="card set"><h3>Account</h3><div class="tip">Not signed in. Visits are not saved.</div><button class="btn primary" data-act="signout">Sign in</button></div>`;
  const m = s.me;
  const nat = window.Rec && Rec.native;
  if (!accountCard._p) {
    accountCard._p = 1;
    if (window.Rec && Rec.parked)
      Rec.parked().then(n => {
        if (n !== (accountCard.parked || 0)) {
          accountCard.parked = n;
          if (V.view === 'settings') renderSettings();
        }
      });
    if (window.Rec)
      Rec.pending().then(n => {
        accountCard.audio = n;
        accountCard._p = 0;
        const el = document.getElementById('upAudio');
        if (el)
          el.textContent = n ? n + ' audio piece' + (n > 1 ? 's' : '') + ' waiting to upload' : 'All audio uploaded';
      });
  }
  return `<div class="card set"><h3>Account</h3>
    <dl class="kv"><dt>Signed in</dt><dd>${esc(m.full_name)} · ${esc(m.email)}</dd><dt>Company</dt><dd>${esc((m.tenant && m.tenant.name) || '')}</dd><dt>Pod</dt><dd>${esc((m.team && m.team.name) || 'None')}</dd><dt>Role</dt><dd>${esc((ROLES[m.role] || {}).name || m.role)}</dd>
    <dt>Saving</dt><dd id="saveState">${saveStateText(s)}</dd>
    <dt>Audio</dt><dd id="upAudio">${accountCard.audio == null ? 'Checking…' : accountCard.audio ? accountCard.audio + ' audio pieces waiting to upload' : 'All audio uploaded'}</dd>
    ${accountCard.parked ? `<dt>Audio not sent</dt><dd id="audioNotSent"><b style="color:var(--fail)">${accountCard.parked} audio piece${accountCard.parked > 1 ? 's' : ''} the server refused.</b> They are still on this phone. Tap <b>Send audio again</b>. If it keeps failing, tell your pod leader.</dd>` : ''}
    <dt>Recorder</dt><dd>${nat ? 'Phone app: keeps recording with the screen off' : 'Browser: keep the screen on while recording'}</dd></dl>
    ${notSavedHTML(s)}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-act="uploadnow">Send now</button>${accountCard.parked ? '<button class="btn" data-act="retryaudio">Send audio again</button>' : ''}<button class="btn" data-act="signout">Sign out</button></div></div>`;
}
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
    <h3>Demo data</h3>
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

/* ---- live link to the leader console (js/relay.js) ----
   Every second, if anything changed, sends this visit's step, transcript, missed steps and Coach thread
   to the pod leader's console. Messages, guidance and approvals from the leader arrive here instantly. */
const LIVE = {
  state: { connected: 0, of: 0 },
  last: '',
  lastAt: 0,
  consoleAt: 0,
  id: null,
  leaderOnline() {
    return Date.now() - this.consoleAt < 70000 && Relay.connected();
  },
  start() {
    if (!window.Relay) return;
    this.id = Relay.techId(techName());
    Relay.on('console', m => {
      this.consoleAt = Math.min(Date.now(), m.at || 0);
      this.zip = !!m.z && Relay.canZip;
      if (V.view === 'settings') paintLink();
    });
    Relay.on('tech/' + this.id + '/inbox', m => this.inbox(m));
    Relay.on('process', p => this.process(Object.assign({ track: 'tech' }, p))); // consoles older than 0.4
    TRACK_IDS.forEach(t => Relay.on('process/' + t, p => this.process(p)));
    if (window.BSYNC) BSYNC.start();
    Relay.start(st => {
      this.state = st;
      if (V.view === 'settings') paintLink();
      this.last = '';
    }).catch(() => {});
  },
  inbox(m) {
    if (m.type === 'msg') {
      coachPush({ from: 'lead', text: m.text, train: true, cp: m.cp || null });
      if (F.typing === 'lead') F.typing = false;
      F.waitQ = null;
      if (m.discount) {
        F.leadDiscount = m.discount;
        toast(`Discount approved by ${LEAD}. Option 2 updated.`);
      } else toast(`${LEAD}: ${m.text}`);
    } else if (m.type === 'cue') {
      if (m._at && Date.now() - m._at > 5 * 60e3) return; // a live prompt that arrived after a long dead spot is no longer useful
      F.cue = { text: m.text, at: clock(), trig: m.label || '' };
      F.tx.push({ cue: m.text, at: clock() });
      if (m.key && F.fired && F.fired[m.key]) F.fired[m.key].sent = 'console';
      if (!F.coachOpen) toast('Coach: ' + m.text);
    } else if (m.type === 'qe_ask') {
      if (m._at && Date.now() - m._at > 5 * 60e3) return; // Ask this next, from the live monitor (upgrade 31)
      if (window.QEUI && QEUI.leaderAsk(m.text, LEAD)) toast(`${LEAD}: ask this next`);
      else coachPush({ from: 'lead', text: 'Ask: ' + m.text });
    } else if (m.type === 'commit') {
      Services.store.set('whcoach_commit', m);
      toast(`${LEAD} set your focus for the week`);
      if (V.view === 'coaching' || V.view === 'today') render();
      return;
    } else if (m.type === 'guide') {
      F.guide = { sid: m.sid, text: m.text };
      F.guided[m.sid] = 'sent';
      coachPush({ from: 'lead', text: m.text });
      toast(`${LEAD} sent you guidance`);
    }
    persistVisit();
    refresh();
  },
  /* The pod leader published a process in the console */
  process(p) {
    if (!p || !Array.isArray(p.steps)) return;
    const tr = trackOf(p);
    p.track = tr;
    const cur = Services.process.currentPublished(tr);
    if (cur && cur.publishedAt && cur.publishedAt !== p.publishedAt && !Services.process.newer(p, cur)) return; // older than what we have
    if (!(cur && cur.publishedAt === p.publishedAt)) Services.process.importPublished(p, 'live');
    if (tr !== role()) return; // kept for when this phone switches role
    if (P && P.publishedAt === p.publishedAt) return;
    if (visitBusy()) {
      V.pendingProc = true;
      toast(`${LEAD} published "${p.name}" v${p.version}. You get it on your next visit.`);
      return;
    }
    const sw = P && P.id !== p.id;
    useProcess(p);
    toast(sw ? `${LEAD} switched your process to "${p.name}"` : `${LEAD} updated the process to v${p.version}`);
  },
  snapshot() {
    const vs = visibleSteps();
    const s = curStep();
    const miss = liveMissed();
    const j = F.job || {};
    return {
      v: 1,
      iid: F.iid || null,
      tech: techName(),
      job: { id: j.id, home: j.home, people: j.real ? undefined : j.people, booked: j.booked, heat: j.heat },
      screen: F.screen,
      t0: F.t0,
      idx: F.idx,
      of: vs.length,
      stepLabel: F.screen === 'brief' ? 'Not started' : F.screen === 'sync' ? 'Visit complete' : s ? s.title : '',
      steps: vs.map((x, i) => ({
        id: x.id,
        t: x.title,
        st: miss.some(m => m.sid === x.id)
          ? 'm'
          : F.screen === 'sync' || (F.screen === 'step' && i < F.idx)
            ? 'd'
            : F.screen === 'step' && i === F.idx
              ? 'c'
              : '',
      })),
      consent: F.consent,
      listen: F.listen,
      engine: Services.transcription.engine(),
      micState: F.micState || null,
      rec: recState(),
      miss: miss.map(m => ({ sid: m.sid, step: m.step, what: m.what, by: m.by, state: m.state || null })),
      tx: F.tx.slice(-120).map(l =>
        l.cue
          ? { cue: l.cue, at: l.at }
          : {
              at: l.at,
              sp: l.sp,
              text: l.text,
              si: l.si,
              o: { tp: l.o && l.o.tp, tone: l.o && l.o.tone, hl: l.o && l.o.hl },
            }
      ),
      coach: F.coach.slice(-24).map(m => ({ from: m.from, text: m.text, t: m.t, esc: !!m.esc })),
      waiting: F.typing === 'lead',
      safety: !!F.flags.safety,
      signals: F.signals.length,
      discount: F.leadDiscount || 0,
      // the visit's own record, so the console's Call insights and Coaching can work from it (photos stay on the phone)
      proc: {
        id: P.id || null,
        track: trackOf(P),
        name: P.name,
        version: P.version,
        publishedAt: P.publishedAt || null,
      },
      role: role(),
      data: noPhotos(F.data),
      chosen: F.chosen,
      returnIdx: F.returnIdx,
      aiCaught: F.aiCaught,
      guided: F.guided,
      heard: F.heard,
      hh: window.HH ? HH.summary() : null,
      qe: window.QEUI ? QEUI.snap() : null,
      score: F.screen === 'sync' || (F.screen === 'step' && F.idx > 2) ? scoreCard() : null,
    };
  },
  tick(force) {
    if (force) this.lastAt = 0;
    if (!window.Relay || !Relay.connected() || !this.id || !F.job) return;
    if (F.screen === 'brief' && !F.t0) return;
    const snap = this.snapshot();
    const k = JSON.stringify(snap);
    if (k === this.last && Date.now() - this.lastAt < 20000) return;
    // weak or slow connection: send at most every 2 s (the relay also drops copies a newer one replaces)
    if (!force && k !== this.last && Date.now() - this.lastAt < (slowNet() ? 2000 : 400)) return;
    this.last = k;
    this.lastAt = Date.now();
    Relay.send('tech/' + this.id + '/state', Object.assign(snap, { at: Date.now() }), true, { zip: this.zip });
  },
  cleared() {
    if (window.Relay && Relay.connected() && this.id) {
      Relay.send('tech/' + this.id + '/state', { cleared: true, at: Date.now() }, true);
    }
    this.last = '';
  },
};
window.LIVE = LIVE;
setInterval(() => LIVE.tick(), 500);
function slowNet() {
  const c = navigator.connection;
  return !!(c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '')));
}
function noPhotos(d) {
  const o = {};
  for (const k in d) {
    const v = d[k];
    o[k] = Array.isArray(v) && v[0] && typeof v[0] === 'object' && 'name' in v[0] ? v.map(x => ({ name: x.name })) : v;
  }
  return o;
}
function visitBusy() {
  return !!(F.job && F.t0 && F.screen !== 'sync');
}
function useProcess(p) {
  P = p;
  PROC.source = p.via === 'file' ? 'imported file' : 'console (live link)';
  V.pendingProc = false;
  render();
}
function applyPendingProc() {
  if (!V.pendingProc) return;
  const p = Services.process.currentPublished(role());
  if (p && p.steps) useProcess(p);
  V.pendingProc = false;
}
/* Live coach triggers on this phone: kept for the call score. When the leader console is not open, the phone shows the prompts itself. */
function phoneTriggers() {
  if (!F.job || F.screen === 'brief' || !P.steps.some(s => (s.triggers || []).length)) return;
  F.fired = F.fired || {};
  const fresh = trigScan(
    F.fired,
    P,
    { tx: F.tx, data: F.data, screen: F.screen, idx: F.idx, order: visibleSteps().map(s => s.id) },
    clock()
  );
  if (!fresh.length || LIVE.leaderOnline()) return;
  for (const m of fresh) {
    m.sent = 'phone';
    F.tx.push({ cue: m.prompt, at: clock() });
  }
  const m = fresh[fresh.length - 1];
  F.cue = { text: m.prompt, at: clock(), trig: m.label };
  refresh();
}
setInterval(phoneTriggers, 1500);
function linkHTML() {
  if (!window.Relay) return '';
  const st = LIVE.state;
  const code = Relay.code();
  const pill = !code
    ? '<span class="pill warn">No pod code</span>'
    : st.connected
      ? `<span class="pill pass">Connected</span>`
      : '<span class="pill warn">Connecting…</span>';
  const lead = LIVE.leaderOnline()
    ? `<span class="pill pass">${LEAD}'s console is open</span>`
    : '<span class="pill plain">Console not open right now</span>';
  return `<dl class="kv"><dt>Status</dt><dd>${pill}</dd><dt>Leader</dt><dd>${lead}</dd><dt>Pod code</dt><dd class="mono">${esc(code || '—')}</dd><dt>You show as</dt><dd>${esc(techName())}</dd></dl>`;
}
function paintLink() {
  const el = document.getElementById('linkBox');
  if (el) el.innerHTML = linkHTML();
}

/* ---- on-device speech: download and test card (Settings) ---- */
const ASRT = { on: false, state: '', lines: [] };
function asrCard() {
  if (!window.Listen) return '';
  const i = Listen.info();
  const sp = Listen.speed();
  const status = !i.supported
    ? '<span class="pill warn">Not supported here</span>'
    : i.ready && i.ready.model === i.model
      ? '<span class="pill pass">Ready on this phone</span>'
      : '<span class="pill plain">Not downloaded yet</span>';
  return `<div class="card set">
    <h3>Listen on this phone</h3>
    <div class="tip">Do this once on Wi-Fi before the first visit. It downloads the speech model (about ${i.mb} MB) and checks the phone keeps up with live speech.</div>
    ${i.crashed ? `<div class="banner warn"><span>!</span><span>Last time the speech model was loading, the app closed. This phone may not have enough memory for it. Try <b>Faster</b> below, or switch Listening to the backup.</span></div>` : ''}
    <dl class="kv"><dt>Status</dt><dd>${status}</dd><dt>Model</dt><dd>${i.model === 'tiny' ? 'Faster (smaller, less accurate)' : 'Accurate (recommended)'}</dd>${sp != null ? `<dt>Speed</dt><dd>${sp < 1 ? `Keeps up (${(sp * 100).toFixed(0)}% of real time)` : `Falling behind (${(sp * 100).toFixed(0)}% of real time). Use Faster.`}</dd>` : ''}</dl>
    <div class="radios" style="margin-top:8px">
     <label><input type="radio" name="asrm" value="base" ${i.model === 'base' ? 'checked' : ''}> <span><b>Accurate</b><small>About 63 MB. Best for most iPhones from 2021 on.</small></span></label>
     <label><input type="radio" name="asrm" value="tiny" ${i.model === 'tiny' ? 'checked' : ''}> <span><b>Faster</b><small>About 30 MB. For older phones, or if Accurate falls behind.</small></span></label>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${ASRT.on ? '<button class="btn danger" data-act="asrstop">Stop test</button>' : `<button class="btn primary" data-act="asrtest" ${i.supported ? '' : 'disabled'}>Download and test</button>`}</div>
    <div id="asrTest">${asrTestHTML()}</div>
  </div>`;
}
function asrTestHTML() {
  if (!ASRT.on && !ASRT.lines.length && !ASRT.state) return '';
  return `<div class="tip" style="margin-top:10px"><b>${esc(ASRT.state || '')}</b>${ASRT.on && ASRT.state === 'listening' ? " · Talk normally for 20 seconds, from about a table's distance away." : ''}</div>
   <div class="msgs" style="max-height:220px;overflow:auto">${ASRT.lines.map(l => `<div class="tx ho"><span class="sp">${l.tone ? `<span class="tone">${esc(l.tone)}</span>` : ''}</span><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}
function asrTestPaint() {
  const el = document.getElementById('asrTest');
  if (el) el.innerHTML = asrTestHTML();
}
async function copyText(t) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch (e) {}
  try {
    const el = document.createElement('textarea');
    el.value = t;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch (e) {
    return false;
  }
}
Object.assign(ACT, {
  asrtest: () => {
    if (F.screen === 'step' && F.listen === 'mic') {
      toast('Finish the visit in progress first');
      return;
    }
    ASRT.on = true;
    ASRT.lines = [];
    ASRT.state = 'starting';
    renderSettings();
    Listen.start(
      l => {
        ASRT.lines.push(l);
        asrTestPaint();
      },
      st => {
        if (st === 'gap') return;
        ASRT.state = st === 'listening' ? 'listening' : st;
        if (/^(error|stopped)/.test(st)) ASRT.on = false;
        if (st === 'listening' || /^error/.test(st)) renderSettings();
        else asrTestPaint();
      }
    );
  },
  asrstop: () => {
    Listen.stop(true);
    ASRT.on = false;
    ASRT.state = ASRT.lines.length
      ? 'Test finished. If the words above look right, choose "Listen on this phone" above.'
      : 'Test stopped. Nothing was heard: check the microphone permission.';
    renderSettings();
  },
  savecode: () => {
    const v = ($('#podCode').value || '').trim();
    if (v && Relay.normalize(v).length < 8) {
      toast('That code looks too short');
      return;
    }
    Relay.setCode(v || null);
    LIVE.start();
    toast(v ? 'Pod code saved. Connecting…' : 'Pod code removed');
  },
  micresume: () => {
    if (Services.transcription._live === 'device') Listen.resume();
    else startListening();
  },
});

/* ---- actions ---- */
Object.assign(ACT, {
  allowbg: () => {
    Rec.allowBackground().then(() =>
      setTimeout(() => {
        phoneSetupCard.b = undefined;
        if (V.view === 'settings') renderSettings();
      }, 2500)
    );
  },
  appsettings: () => {
    Rec.openAppSettings();
  },
  retryaudio: () => {
    if (window.Rec && Rec.retryParked) Rec.retryParked();
    accountCard.parked = 0;
    toast('Sending the audio again');
    renderSettings();
    setTimeout(() => {
      accountCard._p = 0;
      if (V.view === 'settings') renderSettings();
    }, 2500);
  },
  retrysave: () => {
    const n = Backend.retryNotSaved();
    toast(n ? `Trying ${n} again` : 'Nothing to retry');
    renderSettings();
  },
  nvopen: () => {
    NV.open = true;
    NV.err = {};
    if (!NV.v.state) {
      const b = (Backend.me() || {}).tenant;
      NV.v.state = b && b.states && b.states.length === 1 ? b.states[0] : '';
    }
    renderToday();
    const i = $('#nvJob');
    if (i) i.focus();
  },
  nvcancel: () => {
    NV.open = false;
    NV.err = {};
    renderToday();
  },
  nvtype: a => {
    NV.v.type = a.dataset.o;
    delete NV.err.type;
    renderToday();
  },
  nvstart: () => {
    ['job', 'last', 'city', 'state'].forEach(k => {
      const el = document.querySelector(`[data-nv="${k}"]`);
      if (el) NV.v[k] = el.value.trim();
    });
    NV.err = nvValidate(NV.v);
    if (Object.keys(NV.err).length) {
      renderToday();
      const f = document.querySelector('.nv-err');
      if (f) f.scrollIntoView({ block: 'center' });
      return;
    }
    if (F.job && F.t0 && F.screen !== 'sync') {
      toast('Finish the visit in progress first');
      return;
    }
    const v = NV.v,
      stt = v.state.toUpperCase(),
      now = new Date();
    const job = {
      id: v.job,
      real: true,
      track: role(),
      booked: v.type,
      people: v.last || '',
      city: v.city || '',
      state: stt,
      customerId: 'job:' + v.job,
      home: 'Job ' + v.job + (v.city ? ' · ' + v.city : ''),
      address: (v.city ? v.city + ', ' : '') + stt,
      time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      heat: '',
    };
    F.timers.forEach(clearTimeout);
    stopListening();
    applyPendingProc();
    F = freshVisit(job);
    F.consentState = stt;
    NV.open = false;
    NV.v = { state: stt };
    NV.err = {};
    setView('visit');
  },
  view: a => setView(a.dataset.v),
  tab: a => setView(a.dataset.v),
  home: () => {
    F.coachOpen = false;
    F.present = false;
    persistVisit();
    setView('today');
  },
  openjob: a => {
    const j = JOBS.find(x => x.id === a.dataset.id);
    if (!j) return;
    if (F.job && F.job.id === j.id && (F.t0 || F.screen !== 'brief')) {
      setView('visit');
      return;
    }
    if (F.job && F.t0 && F.screen !== 'sync' && F.job.id !== j.id) {
      toast('Finish or clear the visit in progress first (Settings)');
      return;
    }
    F.timers.forEach(clearTimeout);
    stopListening();
    applyPendingProc();
    F = freshVisit(j);
    setView('visit');
  },
  resumevisit: () => {
    setView('visit');
    if (F.screen === 'step') {
      F.listen = listenMode();
      if (F.listen === 'mic') startListening();
    }
  },
  rec: () => {
    if (F.recOn && recState() !== 'paused' && recState() !== 'blocked' && recState() !== 'error') {
      stopListening();
      F.micState = null;
      toast('Recording off');
      refresh();
      LIVE.tick(true);
      return;
    }
    if (F.consent !== 'yes') {
      F.recAsk = true;
      refresh();
      return;
    }
    recStart();
  },
  recyes: () => {
    if (F.consent !== 'yes' && window.VS) ACT.consent2({ dataset: { o: 'yes' } });
    F.consent = 'yes';
    F.recAsk = false;
    recStart();
  },
  recno: () => {
    F.recAsk = false;
    refresh();
  },
  rechelp: () => {
    F.recHelp = true;
    refresh();
  },
  soundhide: () => {
    F.soundHide = true;
    refresh();
  },
  rechide: () => {
    F.recHelp = false;
    refresh();
  },
  start: () => {
    if (window.BUYERUI) BUYERUI.loadStats();
    if (window.VS && VS.live()) {
      VS.readConsentInputs();
      if (!F.consent) {
        toast('Ask for recording consent first');
        return;
      }
      VS.ensure();
    }
    F.screen = 'step';
    F.idx = 0;
    F.t0 = Date.now();
    startListening();
    renderField();
    if (window.VS) VS.capture();
  },
  back: () => {
    if (F.idx === 0) F.screen = 'brief';
    else F.idx--;
    renderField();
  },
  next: () => {
    const vs = visibleSteps();
    aiCatchMissed(vs[F.idx]);
    if (F.idx < vs.length - 1) F.idx++;
    else {
      F.screen = 'sync';
      stopListening();
    }
    F.coachOpen = false;
    renderField();
    const b = $('.ph-body');
    if (b) b.scrollTop = 0;
  },
  demofill: () => {
    demoFill(curStep());
    renderField._keep = true;
    renderField();
    toast('Filled with demo values (mock)');
  },
  chk: a => {
    const fid = a.dataset.fid,
      r = a.dataset.r;
    const cur = F.data[fid] || {};
    setCheck(fid, { r: cur.r === r ? null : r });
    renderField._keep = true;
    renderField();
  },
  pick: a => {
    const fid = a.dataset.fid;
    F.data[fid] = F.data[fid] === a.dataset.o ? undefined : a.dataset.o;
    renderField._keep = true;
    renderField();
  },
  multi: a => {
    const fid = a.dataset.fid,
      o = a.dataset.o;
    const arr = Array.isArray(F.data[fid]) ? F.data[fid] : [];
    F.data[fid] = arr.includes(o) ? arr.filter(x => x !== o) : arr.concat(o);
    renderField._keep = true;
    renderField();
  },
  mockphoto: a => {
    const fid = a.dataset.fid;
    const arr = Array.isArray(F.data[fid]) ? F.data[fid] : [];
    F.data[fid] = arr.concat({ name: 'IMG_' + (4300 + Math.floor(Math.random() * 600)) + '.jpg' });
    renderField._keep = true;
    renderField();
  },
  choose: a => {
    F.chosen = a.dataset.k;
    renderField._keep = true;
    renderField();
  },
  present: () => {
    F.present = !F.present;
    renderField._keep = true;
    renderField();
  },
  coach: () => {
    F.coachOpen = !F.coachOpen;
    if (F.coachOpen) F.unread = 0;
    renderField._keep = true;
    renderField();
  },
  suggest: a => {
    const sc = scriptsFor()[+a.dataset.i];
    ask(sc.q, sc);
  },
  suggestk: a => {
    const sc = SCRIPTS[a.dataset.k][0];
    ask(sc.q, sc);
  },
  task: a => {
    const fid = a.dataset.fid;
    F.data[fid] = F.data[fid] === 'done' ? undefined : 'done';
    if (window.BUYERUI) BUYERUI.onTask(fid);
    renderField._keep = true;
    renderField();
  },
  sync: () => {
    if (isConv(trackOf(P))) {
      const sales = trackOf(P) === 'sales';
      const items = sales ? salesSyncItems() : convSyncItems();
      const payload = {
        tenantId: Services.tenant.id(),
        jobId: F.job.id,
        track: trackOf(P),
        processVersion: P.version,
        items,
        outcome: F.data.f_outcome || 'Not recorded',
        summary: sales ? salesSummary() : convSummary(),
        compliance: compliance(P, F.data, Object.values(F.fired || {})).pct,
        record: {
          data: noPhotos(F.data),
          fired: Object.values(F.fired || {}),
          transcript: F.tx.filter(l => !l.cue).map(l => ({ at: l.at, sp: l.sp, text: l.text })),
          coach: F.coach,
        },
      };
      if (window.VS) VS.finish(payload);
      F.sync = { done: 0 };
      renderField();
      Services.serviceTitan
        .syncVisit(payload, n => {
          F.sync.done = n;
          renderField();
        })
        .then(r => {
          toast(r && r.simulated ? 'Synced to ServiceTitan (simulated)' : 'Synced to ServiceTitan');
        })
        .catch(() => {
          F.sync = null;
          renderField();
          toast('Sync failed. It will retry when you are back online.');
        });
      return;
    }
    const pr = proposal();
    const ch = allChecks();
    const tested = ch.filter(x => x.d && x.d.r);
    const tier = pr.tiers.find(t => t.key === F.chosen) || pr.tiers[0];
    const outcome = F.data.f_outcome || 'Not recorded';
    const sold = outcome === 'Sold today';
    const photos = Object.keys(F.data)
      .filter(k => Array.isArray(F.data[k]) && F.data[k][0] && F.data[k][0].name)
      .reduce((t, k) => t + F.data[k].length, 0);
    const items = syncItems(pr, tested, tier, sold, photos);
    const payload = {
      jobId: F.job.id,
      processVersion: P.version,
      items,
      outcome,
      summary: summaryText(pr, tested, tier, outcome),
      record: {
        data: F.data,
        chosen: F.chosen,
        tier: tier && { name: tier.name, total: tier.total },
        findings: pr.fs.map(x => ({ item: x.f.label, rec: x.rec, reading: x.d.v, note: x.d.note })),
        transcript: F.tx.filter(l => !l.cue).map(l => ({ at: l.at, sp: l.sp, text: l.text })),
        coach: F.coach,
      },
    };
    if (window.VS) VS.finish(payload);
    F.sync = { done: 0 };
    renderField();
    Services.serviceTitan
      .syncVisit(payload, n => {
        F.sync.done = n;
        renderField();
      })
      .then(r => {
        toast(r && r.simulated ? 'Synced to ServiceTitan (simulated)' : 'Synced to ServiceTitan');
      })
      .catch(() => {
        F.sync = null;
        renderField();
        toast('Sync failed. It will retry when you are back online.');
      });
  },
  finishcopy: async () => {
    const notes = jobNotes();
    const ok = await copyText(notes);
    if (window.VS) VS.finish({ copied: true, notes, outcome: F.data.f_outcome || null });
    F.sync = { done: 1, copied: true };
    renderField();
    toast(ok ? 'Visit saved. Notes copied: paste them into the job.' : 'Visit saved. Copy the notes from the screen.');
  },
  copynotes: async () => {
    toast((await copyText(jobNotes())) ? 'Notes copied.' : 'Select the notes on the screen to copy them.');
  },
  restart: () => {
    if (window.VS && F.iid && F.screen !== 'brief')
      VS.capture({ status: F.sync ? 'completed' : 'abandoned', ended_at: new Date().toISOString() });
    LIVE.cleared();
    F.auto = false;
    F.timers.forEach(clearTimeout);
    stopListening();
    applyPendingProc();
    F = freshVisit();
    clearVisit();
    setView('today');
  },
  coachview: () => setView('coaching'),
  clearproc: () => {
    Services.process.clearImported(role());
    boot(true);
  },
  resetall: () => {
    LIVE.cleared();
    F.timers.forEach(clearTimeout);
    stopListening();
    F = freshVisit();
    clearVisit();
    Services.store.set('whcoach_visits', []);
    toast('Cleared');
    renderSettings();
  },
  install: async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    try {
      await deferredInstall.userChoice;
    } catch (e) {}
    deferredInstall = null;
    $('#installHint').hidden = true;
    if (V.view === 'settings') renderSettings();
  },
  hidehint: () => {
    Services.store.set('whcoach_hint_dismissed', true);
    $('#installHint').hidden = true;
  },
});

/* ---- events ---- */
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.tagName === 'INPUT' && (a.type === 'checkbox' || a.type === 'radio')) return;
  e.preventDefault();
  ACT[a.dataset.act] && ACT[a.dataset.act](a, e);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t && t.dataset && t.dataset.nv) {
    NV.v[t.dataset.nv] = t.value;
    if (NV.err[t.dataset.nv]) {
      delete NV.err[t.dataset.nv];
    }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'lm') {
    const v = t.value;
    if (v === 'device' || v === 'apple') {
      Services.transcription.setEngine(v);
      Services.transcription.setMode('mic');
    } else Services.transcription.setMode(v);
    toast(
      v === 'device'
        ? 'Listening on this phone for your next visit'
        : v === 'apple'
          ? 'Built-in dictation on for your next visit'
          : v === 'type'
            ? 'Listening off'
            : 'Demo conversation on'
    );
    return;
  }
  if (t.name === 'role') {
    if (visitBusy()) {
      toast('Finish the visit in progress first');
      renderSettings();
      return;
    }
    Services.store.set('whcoach_role', t.value);
    if (F.job && (F.job.track || 'tech') !== t.value) {
      F.timers.forEach(clearTimeout);
      F = freshVisit();
      clearVisit();
    }
    boot(true).then(() => {
      toast(ROLE_LABEL[role()] + ': running "' + P.name + '"');
      renderSettings();
    });
    return;
  }
  if (t.name === 'asrm') {
    Listen.setModel(t.value);
    Listen.clearCrash();
    toast(
      t.value === 'tiny' ? 'Faster model selected. Run the test again.' : 'Accurate model selected. Run the test again.'
    );
    renderSettings();
    return;
  }
  if (t.id === 'noiseFilter') {
    Rec.setFilter(t.checked);
    toast(t.checked ? 'Noise filter on for your next recording' : 'Noise filter off for your next recording');
    return;
  }
  if (t.id === 'techName') {
    LIVE.cleared();
    Services.store.set('whcoach_tech_name', t.value.trim() || 'Tech');
    LIVE.start();
    return;
  }
  if (t.id === 'procFile') {
    const file = t.files && t.files[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const p = JSON.parse(r.result);
        Services.process.importPublished(p);
        boot(true);
        toast(`Imported "${p.name}" v${p.version}`);
      } catch (err) {
        toast('That file is not a Whole-Home Coach process');
      }
    };
    r.readAsText(file);
    return;
  }
  if (t.dataset.cv) {
    const fid = t.dataset.cv;
    const fd = fieldById(fid);
    const v = t.value.trim();
    const patch = { v };
    const cur = F.data[fid] || {};
    if (v !== '' && !isNaN(+v)) {
      if (outOfRange(fd.f, v)) {
        patch.r = 'fail';
        if (!cur.note) patch.note = 'Out of range';
      } else if (!cur.r || (cur.r === 'fail' && cur.note === 'Out of range')) {
        patch.r = 'pass';
        if (cur.note === 'Out of range') patch.note = '';
      }
    }
    setCheck(fid, patch);
    renderField._keep = true;
    renderField();
    return;
  }
  if (t.dataset.file) {
    const fid = t.dataset.file;
    const file = t.files && t.files[0];
    if (!file) return;
    shrinkImage(file).then(src => {
      const arr = Array.isArray(F.data[fid]) ? F.data[fid] : [];
      F.data[fid] = arr.concat({ name: file.name, src });
      renderField._keep = true;
      renderField();
    });
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'coachIn') {
    F.draft = t.value;
    return;
  }
  if (t.dataset.fv) {
    F.data[t.dataset.fv] = t.value;
    persistVisit();
    return;
  }
  if (t.dataset.cn) {
    const cur = F.data[t.dataset.cn] || {};
    F.data[t.dataset.cn] = Object.assign({}, cur, { note: t.value });
    persistVisit();
    return;
  }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'composeForm') {
    e.preventDefault();
    const i = $('#coachIn');
    const v = i.value.trim();
    if (v) {
      F.draft = '';
      ask(v);
    }
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (F.present) {
      F.present = false;
      renderField._keep = true;
      renderField();
    } else if (F.coachOpen) {
      F.coachOpen = false;
      renderField._keep = true;
      renderField();
    }
  }
});
setInterval(() => {
  if (V.view === 'visit' && F.screen === 'step' && F.consent === 'yes') {
    const c = document.querySelector('.livebar .mono');
    if (c) c.textContent = clock();
  }
}, 1000);

/* photos: shrink before storing so the saved visit fits on the device */
function shrinkImage(file) {
  return new Promise(res => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const m = 900,
          s = Math.min(1, m / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => res(r.result);
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

/* ---- the brief's note on listening ---- */
function listenNote() {
  const m = listenMode();
  const j = J();
  if (window.VS && VS.live())
    return `<div class="banner ai"><span>◆</span><span>Once everyone agrees, Whole-Home Coach records the whole visit and saves it for you and ${LEAD}. ${window.Rec && Rec.native ? 'It keeps recording with the screen off and in your pocket.' : 'In the browser, keep the screen on and the app open.'} Text shows live while the screen is on; the full transcript with who said what follows after upload.</span></div>`;
  if (m === 'type')
    return `<div class="banner ai"><span>◆</span><span>Listening is off (Settings). Coach works from what you type and tap, and sends anything about discounts, safety or financing to ${LEAD}.</span></div>`;
  if (m === 'mic')
    return `<div class="banner ai"><span>◆</span><span>${Services.transcription.engine() === 'device' ? 'Coach will listen on this phone once the homeowner agrees. The conversation stays on the phone.' : "Coach will listen with the phone's built-in dictation once the homeowner agrees. On iPhone the audio goes to Apple."} Keep the screen on and the app open during the visit.</span></div>`;
  return j.demo
    ? ''
    : `<div class="banner ai"><span>◆</span><span>The demo conversation is recorded for the Alvarez job only. On this job, Coach works from what you type and tap, or switch to the microphone in Settings.</span></div>`;
}

/* ---- boot ---- */
async function boot(reload) {
  if (!reload && window.Backend && Backend.on) {
    try {
      await Backend.init();
      if (Backend.status().signedIn) VS.applyMember();
    } catch (e) {
      console.warn('backend', e);
    }
    Backend.onChange(st => {
      if (V.view !== 'settings') return;
      const el = document.getElementById('saveState');
      const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (typing) {
        if (el) el.innerHTML = saveStateText(st);
        return;
      }
      renderSettings();
    });
  }
  applyLeader();
  const got = await Services.process.getPublished(role());
  P = got.p || seedFor(role());
  PROC.source = got.p ? got.source : 'built-in template';
  if (!reload) {
    restoreVisit();
    V.view = hashView();
    if (V.view === 'visit' && !F.job) V.view = 'today';
  }
  if (REAL()) {
    JOBS = [];
    loadMyVisits();
  } else
    Services.jobs.today(role()).then(j => {
      JOBS = j;
      if (V.view === 'today') renderToday();
    });
  render();
  if (!reload) {
    setTimeout(showInstallHint, 1500);
    LIVE.start();
    setTimeout(checkInterruption, 800);
    setTimeout(checkIn, 3000);
    setTimeout(checkUpdate, 5000);
  }
}
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.POD_NATIVE_BUILD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
boot();
