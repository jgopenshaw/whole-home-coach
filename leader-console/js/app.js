/* =========================================================
   Leader console shell: routing, settings, events.
   Views: monitor | builder | dash | insights | coaching | settings
   ========================================================= */
const VIEWS = [
  'monitor',
  'visits',
  'turnovers',
  'scoreboard',
  'team',
  'builder',
  'dash',
  'insights',
  'coaching',
  'settings',
  'admin',
];
function hashView() {
  const h = location.hash.slice(1);
  if (/^visit\/[0-9a-f-]{36}$/i.test(h)) {
    window.__openVisit = h.slice(6);
    return 'visits';
  }
  return VIEWS.includes(h) ? h : 'monitor';
} // #visit/<id>: a link from the daily review email
libInit();
V.demoTrack = Services.store.get('whcoach_demo_track', 'tech') === 'sales' ? 'sales' : 'tech';
P = tplActive(V.demoTrack);
V.view = hashView();
V.sel = B.steps[0].id;
function setTrig(tg, key, el) {
  if (key === 'on' || key === 'repeat') {
    tg[key] = el.checked;
    return;
  }
  if (['phrases', 'also', 'unless'].includes(key)) {
    tg[key] = el.value
      .split(',')
      .map(x => x.trim().toLowerCase())
      .filter(Boolean);
    return;
  }
  if (['threshold', 'minWords', 'withinMin'].includes(key)) {
    const v = el.value.trim();
    tg[key] = v === '' || isNaN(+v) ? null : +v;
    return;
  }
  tg[key] = el.value;
}
function setView(v) {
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
  if (v !== V.view || window.__openVisit) {
    V.view = v;
    render();
  }
});
/* The console runs Dylan's demo visit in the background so the monitor has a live tech to follow. */
function renderField() {
  if (F.screen === 'step') playStep();
  if (V.view === 'monitor') renderMonitor();
}
function refresh() {
  if (V.view === 'monitor') renderMonitor();
  else if (V.view === 'insights') renderInsights();
  else if (F.screen === 'step') playStep();
}
function render() {
  VIEWS.forEach(v => {
    const t = document.getElementById('tab-' + v);
    if (t) t.setAttribute('aria-pressed', V.view === v);
  });
  TURNPAGE.badge();
  if (gated()) {
    renderSignIn();
    return;
  }
  if (V.view === 'visits') return renderVisits();
  if (V.view === 'turnovers') return TURNPAGE.render();
  if (V.view === 'scoreboard') return renderScoreboard();
  if (V.view === 'team') return renderTeam();
  if (V.view === 'builder') renderBuilder();
  else if (V.view === 'dash') renderDash();
  else if (V.view === 'insights') renderInsights();
  else if (V.view === 'coaching') renderCoaching();
  else if (V.view === 'settings') renderSettings();
  else if (V.view === 'admin') renderAdmin();
  else {
    $('#app').innerHTML = '';
    renderMonitor();
  }
}

function renderSettings() {
  // the company values, question library and pricing moved to Admin: their own redraws land there
  if (V.view === 'admin' && typeof renderAdmin === 'function') {
    const y = window.scrollY;
    renderAdmin();
    window.scrollTo(0, y);
    return;
  }
  const conn = [
    [
      'ServiceTitan',
      'Reads appointments and price book; writes test results, equipment, estimates, photos, tags and follow-up tasks.',
    ],
    [
      'Live transcription',
      "Free and real today: each tech's phone turns speech to text on the phone itself and flags emphasis (louder or higher phrases) for priority ranking. Speaker labels come later from the AI coach.",
    ],
    [
      'AI coach',
      "Answers techs in the sales lead's style, escalates discounts, safety and financing, learns from each lead reply.",
    ],
    [
      'Field app live feed',
      "Real today: each phone's step, live transcript, missed steps and questions appear on the live monitor within a second, and your messages, guidance and approvals show on the phone right away.",
    ],
    ['Slack and Rilla history', 'Training data for the coach (the service company owns the raw data).'],
  ];
  $('#app').innerHTML =
    `<div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">${LEAD}'s pod</span><h2 style="font-size:var(--fs-3xl)">Settings</h2></div></div>
  <div class="ins">
   ${accountHTML()}
   ${typeof vocabHTML === 'function' ? vocabHTML() : ''}
   <div class="card" style="display:grid;gap:10px;align-content:start"><h3>Moved to Admin</h3>
    <div class="tip">Company values, approved facts, phrases never used, the question library, the Home Health checks, and the bundles and bonuses are now set up in one place.</div>
    <div><button class="btn" data-act="view" data-v="admin">Open Admin</button></div></div>
   ${orgHTML()}
   <div class="card" style="display:grid;gap:12px;align-content:start"><h3>Connections</h3>
    <div class="tip">${Services.mode === 'mock' ? 'Everything below is mocked until the backend is built. Screens already call these through one service layer (js/services.js), so connecting them does not change the screens.' : 'Connected to ' + esc(CONFIG.API_BASE)}</div>
    <div class="stlist">${conn.map(x => `<div class="stitem"><span class="tick" style="border-color:var(--warn)"></span><div><b style="font-weight:600">${x[0]}</b><small>${x[1]}</small></div><span class="pill ${/^(Live transcription|Field app live feed)$/.test(x[0]) || Services.mode !== 'mock' ? 'pass' : 'warn'}">${/^(Live transcription|Field app live feed)$/.test(x[0]) ? 'Real' : Services.mode === 'mock' ? 'Mock' : 'Live'}</span></div>`).join('')}</div></div>
   <div style="display:grid;gap:16px;align-content:start">
    <div class="card" style="display:grid;gap:10px"><h3>Live link to your techs' phones</h3>
     <div class="tip">Phones with the same pod code show up on the live monitor as soon as a visit starts. Everything is encrypted with this code before it leaves the phone or this computer, and goes through two free public relays at once. No account needed.</div>
     <div id="linkBox">${linkHTML()}</div>
     <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input mono" id="podCode" value="${esc(Relay.code())}" autocomplete="off" style="max-width:220px"><button class="btn" data-act="savecode">Save code</button><button class="btn" data-act="newcode">Make a new code</button></div>
     <div class="tip">If you change the code, enter the same code on each phone: field app, Settings, Live link to your pod leader.</div>
     ${window.Backend && Backend.status().on ? '' : `<div class="tip" id="demoPair">Demo: this computer made its own code, so no one else's demo can reach it. To pair a demo phone, type this code in its Settings (Live link to your pod leader).</div>`}</div>
    <div class="card" style="display:grid;gap:10px"><h3>Field app</h3>
     <div class="tip">Techs install the field app on their phone or iPad from Safari: Share, then Add to Home Screen.</div>
     ${CONFIG.FIELD_APP_URL ? `<div><a class="btn primary" href="${esc(CONFIG.FIELD_APP_URL)}" target="_blank" rel="noopener">Open field app ↗</a></div>` : '<div class="tip">Set <span class="mono">FIELD_APP_URL</span> in <span class="mono">js/config.js</span> to link it here.</div>'}</div>
    <div class="card" style="display:grid;gap:10px"><h3>Process templates</h3>
     <dl class="kv" style="grid-template-columns:110px minmax(0,1fr)">${TRACK_IDS.map(tr => {
       const t = tplActive(tr);
       const st = tplState(t);
       return `<dt>${TRACKS[tr].name}</dt><dd>${esc(t.name)} · v${t.version}${st ? ` <span class="pill ${st[0]}">${st[1]}</span>` : ''}</dd>`;
     }).join('')}<dt>Saved</dt><dd>${LIB.list.length} templates</dd></dl>
     <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="view" data-v="builder">Open process builder</button></div></div>
    <div class="card" style="display:grid;gap:10px"><h3>${signedIn() ? 'Templates and version' : 'Demo data'}</h3>
     <div style="display:flex;gap:8px;flex-wrap:wrap">${signedIn() ? '' : '<button class="btn" data-act="restartdemo">Restart Dylan\'s demo visit</button>'}<button class="btn danger" data-act="resetlib">Restore built-in templates</button></div>
     <div class="tip">Console ${esc(CONFIG.APP_VERSION)} · ${signedIn() ? "connected to your company's database" : Services.mode === 'mock' ? 'mock services' : 'API ' + esc(CONFIG.API_BASE)}</div></div>
   </div>
  </div>`;
}

/* ---- company (tenant), teams, roles and data rules: js/tenancy.js ---- */
function orgHTML() {
  const T = Services.tenant.current();
  const L = T.learning || {};
  if (typeof signedIn === 'function' && signedIn()) {
    // a real account: the real company name, no sample teams or settings
    const m = Backend.me && Backend.me();
    return `<div class="card" style="display:grid;gap:12px;grid-column:1/-1"><div><span class="eyebrow">Company account</span><h3>${esc((m && m.tenant && m.tenant.name) || T.name)}</h3></div>
    <div class="tip">Everything in this console belongs to this company only. Other companies on Whole-Home Coach cannot see any of it, and you cannot see theirs.</div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="muted">Your pods, leaders and people are on the Team tab.</span><button class="btn small" data-act="view" data-v="team">Open Team</button></div>
    <h3 style="margin-top:4px">How the AI uses your data</h3>
    <div class="tip">Customer names live in a locked table. Customer words and raw audio are never used to train AI; the system learns only from counts and labels, inside your company.</div>
    <div class="tip">${Object.entries(DATA_CLASSES)
      .map(([k, v]) => `<b>${k} ${esc(v.name)}:</b> ${esc(v.desc)}`)
      .join('<br>')}</div>
  </div>`;
  }
  const yes = b => (b ? '<span class="pill pass">On</span>' : '<span class="pill plain">Off</span>');
  return `<div class="card" style="display:grid;gap:12px;grid-column:1/-1"><div class="rec-top"><div><span class="eyebrow">Company account</span><h3>${esc(T.name)}</h3></div><span class="pill plain">${esc(T.plan || '')} · data in ${esc(T.region || 'US')}</span></div>
    <div class="tip">Everything in this console belongs to this company only. Other companies on Whole-Home Coach cannot see any of it, and you cannot see theirs. ${Services.mode === 'mock' ? 'Sample company and teams until the backend exists.' : ''}</div>
    <div class="tbl-wrap"><table><thead><tr><th>Business unit</th><th>Team</th><th>Leader</th><th>Runs</th><th>Members</th></tr></thead><tbody>
      ${(T.units || []).flatMap(u => u.teams.map(t => `<tr><td>${esc(u.name)}</td><td>${esc(t.name)}</td><td>${esc(t.lead)}</td><td>${t.tracks.map(x => `${esc(TRACK_DEFS[x].name)}: ${esc(tplActive(x).name)}`).join('<br>')}</td><td class="num">${t.members}</td></tr>`)).join('')}
    </tbody></table></div>
    <div class="tbl-wrap"><table><thead><tr><th>Role</th><th>Runs</th><th>Device</th><th>Can</th></tr></thead><tbody>
      ${Object.values(ROLES)
        .map(
          r =>
            `<tr><td><b style="font-weight:600">${esc(r.name)}</b></td><td>${r.track ? esc(TRACK_DEFS[r.track].sub) : '—'}</td><td class="muted">${esc(r.device)}</td><td class="muted">${esc(r.perms.map(p => p.replace(/_/g, ' ')).join(', '))}</td></tr>`
        )
        .join('')}
    </tbody></table></div>
    <h3 style="margin-top:4px">How the AI learns from your data</h3>
    <dl class="kv" style="grid-template-columns:260px minmax(0,1fr)">
      <dt>Your own coach (your style and process)</dt><dd>${yes(L.tenantCoach)} Trained only on your company's data. Never shared.</dd>
      <dt>Shared base model (de-identified)</dt><dd>${yes(L.sharedModel)} Names, numbers, addresses and your company name are removed first. Nothing traceable to you or your customers.</dd>
      <dt>Industry benchmarks</dt><dd>${yes(L.benchmarks)} Only numbers pooled across 5 or more companies.</dd>
      <dt>Consent on file</dt><dd>${esc(L.consentOnFile || 'Not set')}</dd></dl>
    <div class="tip">${Object.entries(DATA_CLASSES)
      .map(([k, v]) => `<b>${k} ${esc(v.name)}:</b> ${esc(v.desc)}`)
      .join('<br>')}</div>
  </div>`;
}

/* ---- live link to the field app phones (js/relay.js) ---- */
const LINK = {
  state: { connected: 0, of: 0 },
  start() {
    Relay.on('tech/+/state', (m, rel) => {
      const id = rel.split('/')[1];
      if (m.cleared) {
        delete REMOTE[id];
        if (V.mon === 'r:' + id) V.mon = null;
      } else {
        if (Date.now() - (m.at || 0) > 12 * 3600e3) return;
        const isNew = !REMOTE[id];
        REMOTE[id] = { s: m, seen: Math.min(Date.now(), m.at || Date.now()) };
        if (isNew && V.view === 'monitor') toast(`${m.tech || 'A tech'} is live from their phone`);
        scanRemote(id);
      }
      if (V.view === 'monitor') {
        const a = document.activeElement;
        if (!(a && a.id === 'monMsg' && a.value)) renderMonitor();
      } else if (V.view === 'insights' && srcId() === id) renderInsights();
    });
    BSYNC.start();
    if (!(window.Backend && Backend.status().on)) Relay.ensureOwnCode(); // demo mode: a private code of its own
    Relay.start(st => {
      this.state = st;
      const el = document.getElementById('linkBox');
      if (el) el.innerHTML = linkHTML();
      if (st.connected) {
        this.hello();
        if (window.Bundles && Bundles.source() === 'local') Bundles.send();
        BSYNC.share();
        if (!this.resent) {
          this.resent = true;
          Services.process.resend();
        }
      }
    }).catch(() => {});
  },
  hello() {
    Relay.send('console', { at: Date.now(), z: Relay.canZip ? 1 : 0 }, true);
  }, // z: phones may send compressed snapshots
};
setInterval(() => {
  if (Relay.connected()) LINK.hello();
}, 20000);
/* ---- Call insights and Coaching can work from a real phone visit ----
   The phone sends its visit record over the live link; these pages swap it in while they draw. */
function srcId() {
  const ids = Object.keys(REMOTE).sort((a, b) => REMOTE[b].seen - REMOTE[a].seen);
  if (V.src === 'demo') return null;
  if (V.src && REMOTE[V.src]) return V.src;
  return ids[0] || null;
}
function remoteVisit(id) {
  const r = REMOTE[id];
  if (!r) return null;
  const s = r.s;
  return Object.assign(freshVisit(s.job), {
    consent: s.consent,
    tx: s.tx || [],
    t0: s.t0,
    screen: s.screen,
    idx: s.idx || 0,
    data: s.data || {},
    coach: s.coach || [],
    chosen: s.chosen || 'recommended',
    leadDiscount: s.discount || 0,
    returnIdx: s.returnIdx == null ? null : s.returnIdx,
    aiCaught: s.aiCaught || {},
    guided: s.guided || {},
    heard: s.heard || {},
    signals: Array(s.signals || 0).fill(''),
    flags: { safety: !!s.safety },
  });
}
function withVisit(fn) {
  const id = srcId();
  const v = id && remoteVisit(id);
  if (!v) {
    window.CUR_FIRED = firedList('demo');
    window.CUR_KEY = 'demo:' + (F.t0 || '');
    window.CUR_REP = 'Dylan R.';
    try {
      return fn();
    } finally {
      window.CUR_FIRED = null;
      window.CUR_KEY = null;
      window.CUR_REP = null;
    }
  }
  const keepF = F,
    keepP = P;
  const pr = REMOTE[id].s.proc || {};
  F = v;
  P = (pr.id && tplById(pr.id)) || tplActive(pr.track || 'tech');
  window.CUR_FIRED = firedList(id);
  window.CUR_REP = REMOTE[id].s.tech;
  window.CUR_KEY = id + ':' + (REMOTE[id].s.t0 || '');
  window.CUR_TECH = id;
  try {
    return fn();
  } finally {
    F = keepF;
    P = keepP;
    window.CUR_FIRED = null;
    window.CUR_REP = null;
    window.CUR_KEY = null;
    window.CUR_TECH = null;
  }
}
function srcBar() {
  const ids = Object.keys(REMOTE);
  if (!ids.length) return;
  const cur = srcId();
  const opts =
    ids
      .map(id => {
        const s = REMOTE[id].s;
        return `<option value="${esc(id)}" ${cur === id ? 'selected' : ''}>${esc(s.tech || id)} · ${esc((s.job && s.job.home) || 'visit')} (live phone)</option>`;
      })
      .join('') + `<option value="demo" ${cur ? '' : 'selected'}>Demo visit (this console)</option>`;
  const el = $('#app');
  if (el && !document.getElementById('srcSel'))
    el.insertAdjacentHTML(
      'afterbegin',
      `<div class="srcbar"><span class="eyebrow">Showing</span><select class="select" id="srcSel" style="width:auto">${opts}</select></div>`
    );
}
const _renderInsights = renderInsights,
  _renderCoaching = renderCoaching;
renderInsights = function () {
  withVisit(_renderInsights);
  srcBar();
};
renderCoaching = function () {
  withVisit(_renderCoaching);
  srcBar();
};
/* Step guidance (PR 4): remember where the caret is in a key line, so "Insert" puts the placeholder there. */
['focusin', 'keyup', 'click'].forEach(ev =>
  document.addEventListener(ev, e => {
    const t = e.target;
    if (t && t.dataset && t.dataset.gkl != null && V.sel)
      V.gkl = { sid: V.sel, i: +t.dataset.gkl, pos: t.selectionStart };
  })
);
/* Finish line (PR 5): which items the app checks, what a pick must be, and where another answer sends the rep. */
document.addEventListener('change', e => {
  const t = e.target,
    d = (t && t.dataset) || {};
  if (!(d.xf || d.xeq || d.xsb)) return;
  const s = bStep(V.sel);
  if (!s) return;
  const x = bExit(s),
    without = (a, id) => (a || []).filter(v => v !== id);
  x.done = x.done || [];
  x.filled = x.filled || [];
  x.equals = x.equals || {};
  if (d.xf) {
    const f = s.fields.find(v => v.id === d.xf);
    if (!f) return;
    x.done = without(x.done, f.id);
    x.filled = without(x.filled, f.id);
    delete x.equals[f.id];
    if (x.sendBack) delete x.sendBack[f.id];
    if (t.checked) (f.type === 'task' ? x.done : x.filled).push(f.id);
  } else if (d.xeq) {
    x.filled = without(x.filled, d.xeq);
    delete x.equals[d.xeq];
    if (x.sendBack) delete x.sendBack[d.xeq];
    if (t.value) x.equals[d.xeq] = t.value;
    else x.filled.push(d.xeq);
  } else {
    x.sendBack = x.sendBack || {};
    const m = Object.assign({}, x.sendBack[d.xsb]);
    if (t.value) m[d.o] = t.value;
    else delete m[d.o];
    x.sendBack[d.xsb] = m;
  }
  bsave();
  renderBuilder();
});
document.addEventListener('change', e => {
  if (e.target && e.target.dataset && e.target.dataset.gins) {
    const k = e.target.value;
    e.target.value = '';
    gInsert(k);
    return;
  }
  if (e.target.id === 'srcSel') {
    V.src = e.target.value;
    render();
  }
});
function linkHTML() {
  const st = LINK.state;
  const n = Object.keys(REMOTE).length;
  return `<dl class="kv" style="grid-template-columns:110px minmax(0,1fr)"><dt>Status</dt><dd>${!Relay.code() ? '<span class="pill warn">No pod code</span>' : st.connected ? `<span class="pill pass">Connected (${st.connected} of ${st.of} relays)</span>` : '<span class="pill warn">Connecting…</span>'}</dd><dt>Pod code</dt><dd class="mono" style="font-size:var(--fs-xl)">${esc(Relay.code() || '—')}</dd><dt>Phones seen</dt><dd>${n || 'None yet'}</dd></dl>`;
}
Object.assign(ACT, {
  cretrysave: () => {
    const n = Backend.retryNotSaved();
    toast(n ? `Trying ${n} again` : 'Nothing to retry');
    if (V.view === 'settings') renderSettings();
  },
  savecode: () => {
    const v = ($('#podCode').value || '').trim();
    if (Relay.normalize(v).length < 8) {
      toast('Use at least 8 letters or numbers');
      return;
    }
    Relay.setCode(v);
    for (const k in REMOTE) delete REMOTE[k];
    LINK.start();
    renderSettings();
    toast('Pod code saved. Enter the same code on each phone.');
  },
  newcode: () => {
    Relay.setCode(Relay.newCode());
    for (const k in REMOTE) delete REMOTE[k];
    LINK.start();
    renderSettings();
    toast('New code made. Enter it on each phone.');
  },
  view: a => setView(a.dataset.v),
  restartdemo: () => {
    F.auto = false;
    F.timers.forEach(clearTimeout);
    F = freshVisit();
    toast('Demo visit reset. Run it from the live monitor.');
    setView('monitor');
  },
  coachview: () => setView('coaching'),
});
ACT.resetlib = () => {
  for (const tr of TRACK_IDS) {
    const fresh = seedFor(tr);
    const cur = tplById(fresh.id);
    if (cur) {
      const keep = { publishedAt: cur.publishedAt, version: Math.max(cur.version, fresh.version) };
      Object.keys(cur).forEach(k => delete cur[k]);
      Object.assign(cur, fresh, keep, { editedAt: Date.now() });
    } else LIB.list.unshift(fresh);
  }
  libSave();
  if (F.screen !== 'step') {
    P = tplActive(V.demoTrack);
    F = freshVisit();
  }
  toast('Built-in templates restored. Publish them to send to phones.');
  render();
};

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.tagName === 'INPUT' && (a.type === 'checkbox' || a.type === 'radio')) return;
  e.preventDefault();
  ACT[a.dataset.act] && ACT[a.dataset.act](a, e);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('input[data-act]')) {
    ACT[t.dataset.act](t);
    return;
  }
  if (t.id === 'procImport') {
    const file = t.files && t.files[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const p = JSON.parse(r.result);
        if (!p || !Array.isArray(p.steps)) throw 0;
        const c = tplCopy(p, p.name || 'Imported template');
        c.track = trackOf(p);
        c.version = p.version || 1;
        LIB.list.push(c);
        B = c;
        LIB.editing = c.id;
        libSave();
        V.sel = B.steps[0].id;
        V.open = null;
        renderBuilder();
        toast(`Imported "${c.name}" as a new ${TRACKS[c.track].person} template`);
      } catch (err) {
        toast('That file is not a Whole-Home Coach process');
      }
    };
    r.readAsText(file);
    return;
  }
  if (t.id === 'trigAuto') {
    Services.store.set('whcoach_trig_auto', t.checked);
    toast(t.checked ? 'Trigger prompts go to phones automatically' : 'Trigger prompts wait for you to send them');
    return;
  }
  if (t.dataset.sadj) {
    scoreAdjust(t.dataset.sadj, t.value);
    return;
  }
  if (t.dataset.tud) {
    const x = bTrig(t.dataset.tid);
    if (!x) return;
    const ud = x.t.unlessDone || [];
    x.t.unlessDone = t.checked ? [...new Set(ud.concat(t.dataset.tud))] : ud.filter(i => i !== t.dataset.tud);
    bsave();
    return;
  }
  if (t.dataset.tb) {
    const x = bTrig(t.dataset.tid);
    if (!x) return;
    setTrig(x.t, t.dataset.tb, t);
    bsave();
    if (['kind', 'on'].includes(t.dataset.tb)) renderBuilder();
    return;
  }
  if (t.dataset.fb) {
    const fd = bField(t.dataset.fid);
    if (!fd) return;
    const key = t.dataset.fb;
    setPath(fd.f, key, parseFieldVal(key, t));
    if (key === 'type') {
      const f = fd.f;
      if ((f.type === 'pick' || f.type === 'multi') && !f.options) f.options = ['Option 1', 'Option 2'];
      if (f.type === 'check' && !f.st) f.st = ST_TEST;
      V.open = f.id;
    }
    bsave();
    if (key === 'type' || key === 'required') renderBuilder();
    return;
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'monMsg') {
    V.msgDraft = t.value;
    return;
  }
  if (t.dataset.b) {
    const s = bStep(V.sel);
    s[t.dataset.b] = t.value;
    bsave();
    if (t.dataset.b === 'title') {
      const el = document.getElementById('lt-' + s.id);
      if (el) el.textContent = t.value;
    }
    return;
  }
  if (t.dataset.x === 'text') {
    const s = bStep(V.sel); // finish line (PR 5)
    if (!s) return;
    bExit(s).text = t.value;
    bsave();
    return;
  }
  if (t.dataset.g || t.dataset.gkl != null || t.dataset.gci || t.dataset.gl) {
    const s = bStep(V.sel); // step guidance (PR 4)
    if (!s) return;
    if (t.dataset.g) s[t.dataset.g] = t.value;
    else if (t.dataset.gkl != null) {
      if (!Array.isArray(s.keyLines)) s.keyLines = [];
      s.keyLines[+t.dataset.gkl] = t.value;
      V.gkl = { sid: s.id, i: +t.dataset.gkl, pos: t.selectionStart };
    } else if (t.dataset.gci) s.checkIn = Object.assign({}, s.checkIn, { [t.dataset.gci]: t.value });
    else s[t.dataset.gl] = GUIDE.fromText(t.value);
    bsave();
    return;
  }
  if (t.id === 'tplName') {
    B.name = t.value;
    bsave();
    const h = document.querySelector('.rail-head h2');
    if (h) h.textContent = t.value;
    const c = document.querySelector('.tpl.cur .tpl-main b');
    if (c) c.textContent = t.value;
    return;
  }
  if (t.dataset.tb && t.tagName !== 'SELECT' && t.type !== 'checkbox') {
    const x = bTrig(t.dataset.tid);
    if (!x) return;
    setTrig(x.t, t.dataset.tb, t);
    bsave();
    return;
  }
  if (t.dataset.fb && t.tagName !== 'SELECT' && t.type !== 'checkbox') {
    const fd = bField(t.dataset.fid);
    if (!fd) return;
    setPath(fd.f, t.dataset.fb, parseFieldVal(t.dataset.fb, t));
    bsave();
    return;
  }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'monForm') {
    e.preventDefault();
    ACT.monmsg();
  }
});
setInterval(() => {
  if (V.view === 'monitor' && !gated()) {
    const a = document.activeElement;
    if (!(a && a.id === 'monMsg' && a.value)) renderMonitor();
  }
}, 1000);
(async () => {
  if (window.Backend && Backend.on) {
    try {
      await Backend.init();
      if (signedIn()) consoleMember();
      if (window.DRAFTS) DRAFTS.pull(true); // the company's template drafts (leaders, managers, admins)
    } catch (e) {
      console.warn('backend', e);
    }
    Backend.onChange(() => {
      if (V.view !== 'settings' || gated()) return;
      const a = document.activeElement;
      if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
      renderSettings();
    });
  }
  render();
  LINK.start();
})();

/* Signed in, Dashboards and Call insights have no real-data version yet: say so plainly and point to where the real
   numbers are, instead of showing the demo's sample data (no made-up data on a real account). Demo mode is unchanged,
   and so is the hosted pitch demo (CONFIG.DEMO_PITCH, set only by demo/console-demo.js), which is all sample data
   under a "Sample data" bar. */
function notOnRealData(v) {
  const t =
    v === 'dash'
      ? [
          'Dashboards',
          'Dashboards on your own data are not built yet. Your real numbers are on the Scoreboard (close rate, average ticket, checklist completion and calls coached, week by week) and in Visits (every call, its score and the review queue).',
        ]
      : [
          'Call insights',
          'Call insights for a real call are on its visit page: what mattered to the homeowner in their words, the questions asked, the summary, the follow-up and the call review.',
        ];
  $('#app').innerHTML =
    `<div class="rec-top" style="margin-bottom:14px"><div><h2 style="font-size:var(--fs-3xl)">${t[0]}</h2></div></div>
  <div class="card" style="display:grid;gap:10px;max-width:720px"><p class="muted" style="margin:0">${t[1]}</p><div style="display:flex;gap:8px;flex-wrap:wrap">${v === 'dash' ? '<button class="btn primary" data-act="view" data-v="scoreboard">Open Scoreboard</button>' : ''}<button class="btn${v === 'dash' ? '' : ' primary'}" data-act="view" data-v="visits">Open Visits</button></div></div>`;
}
for (const [fn, v] of [
  ['renderDash', 'dash'],
  ['renderInsights', 'insights'],
]) {
  const orig = window[fn];
  if (typeof orig !== 'function') continue;
  window[fn] = function () {
    if (typeof signedIn === 'function' && signedIn() && !(window.CONFIG || {}).DEMO_PITCH) {
      if (V.view === v) notOnRealData(v);
      return;
    }
    return orig.apply(this, arguments);
  };
}
