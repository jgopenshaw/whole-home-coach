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
/* Leave the current step for the next one (or the end of the visit). */
function advanceStep() {
  const vs = visibleSteps();
  if (P.visit && F.idx === vs.length - 1 && TURNUI.stop()) return; // a water call without a test (js/turnover-ui.js)
  aiCatchMissed(vs[F.idx]);
  if (F.idx < vs.length - 1) F.idx++;
  else {
    F.screen = 'sync';
    stopListening();
  }
  F.coachOpen = false;
  F.fillin = null;
  renderField();
  const b = $('.ph-body');
  if (b) b.scrollTop = 0;
}
/* Note the step's finish line with the visit (field_data.exits): reached, moved on with a reason, or sent back. */
function exitNote(s, extra) {
  if (!window.EXIT || !EXIT.isOn(s)) return;
  const prev = (F.exits || {})[s.id] || {};
  F.exits = Object.assign({}, F.exits, {
    [s.id]: EXIT.record(s, visibleSteps().indexOf(s) + 1, F.data, Object.assign({ sentBack: prev.sentBack }, extra)),
  });
  persistVisit();
}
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
  if (window.HOMES) HOMES.keepDemo();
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
  TURNS.load(true);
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
  if (v.before && !/^[A-Za-z0-9][A-Za-z0-9 #\-\/.]{0,39}$/.test(v.before))
    e.before = 'Use letters, numbers and dashes only (up to 40).';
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
   ${P.visit ? `<label class="lbl"><span>Last job number at this home <span class="muted">(if they know it)</span></span><input class="input mono" id="nvBefore" data-nv="before" value="${esc(v.before || '')}" autocomplete="off"></label>${er('before')}` : ''}
   ${v.state && window.VS && VS.ALL_PARTY.includes(String(v.state).toUpperCase()) ? `<div class="tip">${esc(String(v.state).toUpperCase())} requires every person's consent before recording.</div>` : ''}
   <div class="nv-foot"><button class="btn" data-act="nvcancel">Cancel</button><button class="btn primary" data-act="nvstart">Start visit</button></div></div>`;
}
/** Opens a new visit on this job (from the new-visit form, once js/homes.js has checked the home). */
function beginVisit(job) {
  F.timers.forEach(clearTimeout);
  stopListening();
  F = freshVisit(job);
  F.consentState = job.state;
  NV.open = false;
  NV.v = { state: job.state };
  NV.err = {};
  setView('visit');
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
   <header class="pagehead"><span class="eyebrow">${esc(todayLabel())}${team ? ' · ' + esc(team) : ''} · Pod leader ${esc(LEAD)}</span></header>
   <h1 class="hello">${hi}, ${esc(techName().split(' ')[0])}</h1>
   ${inProg ? `<div class="banner ai" style="margin-bottom:20px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>Visit in progress:</b> ${esc(F.job.home)} · ${F.screen === 'sync' ? 'wrap-up' : F.screen === 'brief' ? 'not started' : 'step ' + (F.idx + 1)}</span><button class="btn small primary" data-act="resumevisit">Resume</button></div>` : ''}
   ${inProg ? '' : updateBannerHTML()}
   ${window.HOMES && HOMES.asking() ? HOMES.askHTML() : NV.open ? nvHTML() : `<button class="btn primary nv-open" data-act="nvopen" ${inProg && F.t0 && F.screen !== 'sync' ? 'disabled title="Finish the visit in progress first"' : ''}>+ Start a new visit</button>`}
   ${TURNUI.todayHTML()}
   <div class="secthead" style="margin-top:28px"><span>Your visits</span><span>${MYV.rows ? rows.length : ''}</span></div>
   <div class="card visitlist">${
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

function todayLabel() {
  return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}
function renderToday() {
  if (window.VS && VS.needsSignIn()) {
    $('#tabbar').hidden = true;
    $('#app').innerHTML = VS.signInHTML();
    return;
  }
  if (!document.body.classList.contains('in-visit')) $('#tabbar').hidden = false;
  if (TURNUI.handoffOpen()) return TURNUI.renderHandoff();
  if (REAL()) return renderTodayReal();
  const hist = Services.serviceTitan.history();
  const inProg = F.job && (F.t0 || F.screen !== 'brief');
  const h = new Date().getHours();
  const hi = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const [next, ...later] = JOBS;
  const heat = j =>
    `<span class="pill ${/Hot/.test(j.heat) ? 'fail' : /Cold/.test(j.heat) ? 'plain' : 'warn'}">${esc(j.heat)}</span>`;
  $('#app').innerHTML = `<div class="page">
   <header class="pagehead"><span class="eyebrow">${esc(todayLabel())}</span>${Services.mode === 'mock' ? '<span class="mockflag">Demo data</span>' : ''}</header>
   <h1 class="hello">${hi}, ${esc(techName().split(' ')[0])}</h1>
   ${(() => {
     const c = Services.store.get('whcoach_commit', null);
     return c && c.text && role() === 'sales'
       ? `<div class="banner ai" style="margin-bottom:20px"><span>◆</span><span><b>Your focus this week:</b> ${esc(c.text)}</span></div>`
       : '';
   })()}
   ${inProg ? `<div class="banner ai" style="margin-bottom:20px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>Visit in progress:</b> ${esc(F.job.home)} · ${F.screen === 'sync' ? 'wrap-up' : 'step ' + (F.idx + 1)}</span><button class="btn small primary" data-act="resumevisit">Resume</button></div>` : ''}
   ${
     next
       ? `<div class="secthead"><span>Next up</span></div>
   <div class="nextjob">
     <div class="nj-top"><div class="nj-main"><span class="nj-time">${esc(next.time)}</span><b>${esc(next.home)}</b><span>${esc(next.booked)}</span><span class="muted">${esc(next.address)}</span></div>${heat(next)}</div>
     ${next.demo ? '<span class="pill ai">Demo conversation</span>' : ''}
     <button class="btn primary nj-go" data-act="openjob" data-id="${esc(next.id)}">Open visit</button>
   </div>`
       : '<div class="empty">Loading…</div>'
   }
   ${
     later.length
       ? `<div class="secthead" style="margin-top:28px"><span>Later</span></div>
   <div class="joblist">${later
     .map(
       j => `<button class="job" data-act="openjob" data-id="${esc(j.id)}">
     <span class="jtime">${esc(j.time)}</span>
     <span class="jmain"><b>${esc(j.home)}</b><span class="muted">${esc(j.booked)}</span></span>
     ${heat(j)}</button>`
     )
     .join('')}</div>`
       : ''
   }
   ${TURNUI.todayHTML()}
   ${
     hist.length
       ? `<div class="secthead" style="margin-top:28px"><span>Recently synced</span></div><div class="card" style="padding:6px 14px">${hist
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
    <dl class="kv"><dt>Signed in</dt><dd>${esc(m.full_name)} · ${esc(m.email)}</dd><dt>Company</dt><dd>${esc((m.tenant && m.tenant.name) || '')}</dd><dt>Pod</dt><dd>${esc((m.team && m.team.name) || 'None')}</dd><dt>Role</dt><dd>${esc((ROLES[m.role] || {}).name || m.role)}</dd>${Trades.of(m) ? `<dt>${m.role === 'tech' ? 'Trade' : 'Can sell'}</dt><dd>${esc(Trades.text(Trades.of(m)))}</dd>` : ''}
    <dt>Saving</dt><dd id="saveState">${saveStateText(s)}</dd>
    <dt>Audio</dt><dd id="upAudio">${accountCard.audio == null ? 'Checking…' : accountCard.audio ? accountCard.audio + ' audio pieces waiting to upload' : 'All audio uploaded'}</dd>
    ${accountCard.parked ? `<dt>Audio not sent</dt><dd id="audioNotSent"><b style="color:var(--fail)">${accountCard.parked} audio piece${accountCard.parked > 1 ? 's' : ''} the server refused.</b> They are still on this phone. Tap <b>Send audio again</b>. If it keeps failing, tell your pod leader.</dd>` : ''}
    <dt>Recorder</dt><dd>${nat ? 'Phone app: keeps recording with the screen off' : 'Browser: keep the screen on while recording'}</dd></dl>
    ${notSavedHTML(s)}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-act="uploadnow">Send now</button>${accountCard.parked ? '<button class="btn" data-act="retryaudio">Send audio again</button>' : ''}<button class="btn" data-act="signout">Sign out</button></div></div>`;
}
/* The phone itself (setup, microphone, recording, updates): js/app-device.js. The live link: js/app-live.js. */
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
    ['job', 'last', 'city', 'state', 'before'].forEach(k => {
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
    applyPendingProc();
    HOMES.start(job, v.before); // asks if we have been here before, then beginVisit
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
    if (!F.t0) F.person = Trades.mine(); // their trades stay with the visit (going back to the brief does not start it again)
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
    const vs = visibleSteps(),
      s = vs[F.idx];
    // the finish line (PR 5): not reached, ask first; reached, note it with the visit
    if (window.EXIT && s && EXIT.isOn(s)) {
      if (!EXIT.met(s, F.data)) {
        F.gate = { sid: s.id, mode: 'check', reason: null, note: '' };
        renderField._keep = true;
        renderField();
        return;
      }
      exitNote(s, {});
    }
    advanceStep();
  },
  gatefinish: () => {
    const s = curStep(),
      first = window.EXIT && s ? EXIT.open(s, F.data)[0] : null;
    F.gate = null;
    renderField._keep = true;
    renderField();
    const el = first && document.querySelector(`[data-fv="${first.id}"], [data-fid="${first.id}"]`);
    if (el) el.scrollIntoView({ block: 'center' });
  },
  gatemove: () => {
    if (!F.gate) return;
    F.gate.mode = 'reason';
    renderField._keep = true;
    renderField();
  },
  gatereason: a => {
    if (!F.gate) return;
    F.gate.reason = a.dataset.r;
    renderField._keep = true;
    renderField();
  },
  gateback: () => {
    if (!F.gate) return;
    F.gate.mode = 'check';
    renderField._keep = true;
    renderField();
  },
  gatego: () => {
    const g = F.gate,
      s = curStep();
    if (!g || !s || g.sid !== s.id || !EXIT.reasonOk(g.reason, g.note)) return;
    exitNote(s, { reason: g.reason, reasonLabel: EXIT.reason(g.reason).label, note: String(g.note || '').trim() });
    F.gate = null;
    advanceStep();
  },
  sendback: a => {
    const s = curStep(),
      sb = window.EXIT && s ? EXIT.sendBack(s, F.data) : null,
      vs = visibleSteps(),
      i = vs.findIndex(x => x.id === a.dataset.to);
    if (!sb || i < 0) return;
    const prev = (F.exits || {})[s.id] || {};
    exitNote(s, { sentBack: (prev.sentBack || []).concat({ to: vs[i].title, answer: sb.answer }) });
    delete F.data[sb.field]; // they are asked again when the rep comes back
    F.idx = i;
    F.fillin = null;
    renderField();
    const b = $('.ph-body');
    if (b) b.scrollTop = 0;
  },
  sbstay: () => {
    const s = curStep(),
      sb = window.EXIT && s ? EXIT.sendBack(s, F.data) : null;
    if (sb) F.sbStay = s.id + '|' + sb.field + '|' + sb.answer;
    renderField._keep = true;
    renderField();
  },
  fillin: a => {
    F.fillin = a.dataset.k; // explain where this company detail comes from
    renderField._keep = true;
    renderField();
  },
  whytoggle: () => {
    F.whyOpen = !F.whyOpen; // "Why this step works": stays open or closed for the rest of the visit
    renderField._keep = true;
    renderField();
  },
  fillinok: () => {
    F.fillin = null;
    renderField._keep = true;
    renderField();
  },
  fillinremind: async a => {
    const k = a.dataset.k;
    F.fillin = null;
    renderField._keep = true;
    renderField();
    const r = window.CompanyProfile ? await CompanyProfile.remind(k) : { error: 'off' };
    toast(
      r.error ? 'Could not send the reminder. Try again later.' : 'Your manager will see it in Admin › Company details.'
    );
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
    if (F.openChecks) delete F.openChecks[fid]; // answered: fold it again
    renderField._keep = true;
    renderField();
  },
  chkopen: a => {
    F.openChecks = F.openChecks || {};
    F.openChecks[a.dataset.fid] = true;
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
    if (window.CAPS) CAPS.onTask(fid);
    renderField._keep = true;
    renderField();
  },
  sync: () => {
    if (isConv(trackOf(P)) || P.visit) {
      const sales = trackOf(P) === 'sales';
      const items = P.visit ? VISITUI.syncItems() : sales ? salesSyncItems() : convSyncItems();
      const payload = {
        tenantId: Services.tenant.id(),
        jobId: F.job.id,
        track: trackOf(P),
        processVersion: P.version,
        items,
        outcome: F.data.f_outcome || 'Not recorded',
        summary: P.visit ? VISITUI.summary() : sales ? salesSummary() : convSummary(),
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
  if (t.name === 'dtrade' || t.name === 'dsell') {
    if (visitBusy()) toast('Finish the visit in progress first');
    else if (t.name === 'dtrade') Trades.setDemo({ trade: t.value });
    else Trades.setDemo({ sell_trades: [...document.querySelectorAll('[name=dsell]:checked')].map(x => x.value) });
    renderSettings();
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
  if (t.dataset.gnote && F.gate) {
    F.gate.note = t.value; // the reason sheet's few words; Move on wakes up once "Something else" has some
    const go = document.querySelector('[data-act=gatego]');
    if (go) go.disabled = !EXIT.reasonOk(F.gate.reason, F.gate.note);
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
function shrinkImage(file, max) {
  return new Promise(res => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const m = max || 900,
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
