/* =========================================================
   Admin (0.34.0): one place for everything an admin sets up.
   - Home Health checks: show, hide, reorder, reword, rescore, choose who sees each check (technicians,
     comfort consultants or both) and add new checks, section by section.
   - Turnover rules: the age rules and the repair limit (js/turnover-admin.js).
   - Company values (AI guiding principles), approved facts and phrases never used.
   - Bundles and bonuses: projects, prices, free bonuses, rebates and the estimate (js/bundles-admin.js).
   - Lead cards: why homeowners call, for step 1 of The Whole-Home Visit (js/lead-cards-admin.js).
   - The question library.
   Two levels: a platform admin sets the defaults for every company; each company's managers and admins
   adjust their own copy. A company that has not customized follows the platform defaults.
   Signed out (demo), edits stay on this computer and reach demo phones over the pod code.
   ========================================================= */
const ADM = {
  tab: 'company',
  scope: 'company',
  plat: null,
  loaded: false,
  busy: false,
  msg: '',
  sec: 'hvac',
  sel: null,
  remote: { company: null, platform: null, platform_at: null },
  draft: null,
  dirty: false,
  add: false,
  pp: { loaded: false, principles: '', avoid: [], builtin: '', msg: '' },
  co: { draft: null, asks: null, msg: '', busy: false, dirty: false },
};
const ADM_SECS = ['hvac', 'air', 'wh', 'plumb', 'water', 'ins', 'load', 'elec'];
const ADM_ROLES = [
  ['both', 'Everyone'],
  ['tech', 'Technicians'],
  ['sales', 'Comfort consultants'],
];
const ADM_KINDS = [
  ['pf', 'Pass / fail'],
  ['num', 'Reading (number)'],
  ['seg', 'Buttons'],
  ['sel', 'Pick list'],
  ['flags', 'Tap-to-flag findings'],
];
const ADM_PLATFORM_TABS = ['checks', 'turnover', 'bundles', 'leads', 'values']; // the tabs that also hold defaults for every company
const ADM_DEMO = { company: 'whcoach_admin_company', platform: 'whcoach_admin_platform' };
const admClone = x => JSON.parse(JSON.stringify(x == null ? null : x));

function admCanEdit() {
  if (!signedIn()) return true; // demo: edits stay on this computer
  if (ADM.scope === 'platform') return !!ADM.plat;
  return ['manager', 'admin'].includes((Backend.me() || {}).role);
}
function admVisible() {
  return !signedIn() || ['lead', 'manager', 'admin'].includes((Backend.me() || {}).role) || !!ADM.plat;
}

/* ---------- loading ---------- */
async function admLoad() {
  ADM.loaded = true;
  if (!signedIn()) {
    ADM.plat = true;
    ADM.remote = {
      company: Services.store.get(ADM_DEMO.company, null),
      platform: Services.store.get(ADM_DEMO.platform, null),
      platform_at: null,
    };
  } else {
    const db = Backend.db();
    const [p, c] = await Promise.all([db.rpc('is_platform_admin'), db.rpc('hh_catalog')]);
    ADM.plat = !!(p && p.data);
    if (c && c.data)
      ADM.remote = {
        company: c.data.company || null,
        platform: c.data.platform || null,
        platform_at: c.data.platform_at || null,
      };
    else ADM.msg = (c && c.error && c.error.message) || '';
  }
  admStartDraft();
  if (V.view === 'admin') renderAdmin();
}
function admStartDraft() {
  const r = ADM.remote,
    own = ADM.scope === 'platform' ? r.platform : r.company;
  // a company that has not customized starts from what it sees today: the platform defaults
  ADM.draft = admClone(own || (ADM.scope === 'company' ? r.platform : null) || { sections: {} });
  if (!ADM.draft.sections) ADM.draft.sections = {};
  delete ADM.draft.updated_at;
  ADM.dirty = false;
  ADM.sel = null;
  ADM.add = false;
}
function admSec(m) {
  const s = ADM.draft.sections;
  return s[m] || (s[m] = {});
}
function admFo(m, k) {
  const s = admSec(m);
  s.fields = s.fields || {};
  return s.fields[k] || (s.fields[k] = {});
}
function admTouch() {
  ADM.dirty = true;
  ADM.msg = '';
}

/* ---------- the checks as the draft would show them (hidden ones kept, marked) ---------- */
function admFields(m) {
  const base = HH.base()[m],
    c = ADM.draft.sections[m] || {},
    fo = c.fields || {};
  let list = base.fields.map(f => {
    const o = fo[f.k] || {},
      g = admClone(f);
    if (o.l) g.l = o.l;
    if (o.u) g.u = o.u;
    if (o.roles) {
      if (o.roles === 'both') delete g.m;
      else g.m = o.roles;
    }
    if (o.o && g.o)
      g.o.forEach(op => {
        const x = o.o[op.v];
        if (!x) return;
        if (x.l) op.l = x.l;
        if (typeof x.d === 'number') op.d = x.d;
        if (typeof x.t === 'string') op.t = x.t;
      });
    if (Array.isArray(o.rules) && g.rules) g.rules = o.rules;
    g.hidden = o.hide === true;
    g.builtin = true;
    return g;
  });
  (c.custom || []).forEach(x => {
    const f = HH.customField(x);
    if (f) list.push(Object.assign(f, { raw: x }));
  });
  const order = Array.isArray(c.order) ? c.order : null;
  if (order) {
    const at = k => {
      const i = order.indexOf(k);
      return i < 0 ? 1e3 : i;
    };
    list = list
      .map((f, i) => [f, i])
      .sort((a, z) => at(a[0].k) - at(z[0].k) || a[1] - z[1])
      .map(x => x[0]);
  }
  return list;
}
function admSecInfo(m) {
  const b = HH.base()[m],
    c = ADM.draft.sections[m] || {};
  return {
    name: c.name || b.name,
    goal: c.goal || b.goal,
    coach: c.coach || b.coach,
    w: typeof c.w === 'number' ? c.w : b.w,
  };
}

/* ---------- rendering ---------- */
function renderAdmin() {
  if (!ADM.loaded) {
    ADM.loaded = true;
    admLoad();
  }
  const tabs = [
    ['company', 'Company details'],
    ['checks', 'Home Health checks'],
    ['turnover', 'Turnover rules'],
    ['bundles', 'Bundles and bonuses'],
    ['leads', 'Lead cards'],
    ['values', 'Values and phrases'],
    ['questions', 'Question library'],
  ];
  const scope = ADM.plat
    ? `<div class="chips" role="group" aria-label="What you are editing">${[
        ['company', 'This company'],
        ['platform', 'Platform defaults (every company)'],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" class="${ADM.scope === v ? 'on' : ''}" aria-pressed="${ADM.scope === v}" data-act="admscope" data-v="${v}">${l}</button>`
        )
        .join('')}</div>`
    : '';
  $('#app').innerHTML =
    `<div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">${ADM.scope === 'platform' ? 'Platform defaults' : 'Your company'}</span><h2 style="font-size:var(--fs-3xl)">Admin</h2></div>${scope}</div>
    ${
      !admVisible()
        ? '<div class="card"><div class="tip">Admin is for pod leaders, managers and admins.</div></div>'
        : `
    <div class="chips" style="margin-bottom:14px" role="tablist">${tabs
      .filter(t => ADM.scope === 'company' || ADM_PLATFORM_TABS.includes(t[0]))
      .map(
        ([v, l]) =>
          `<button type="button" role="tab" class="${ADM.tab === v ? 'on' : ''}" aria-selected="${ADM.tab === v}" data-act="admtab" data-v="${v}">${l}</button>`
      )
      .join('')}</div>
    <div id="admBody">${admBodyHTML()}</div>`
    }`;
}
function admBodyHTML() {
  if (ADM.tab === 'company' && ADM.scope === 'company') return admCompanyHTML();
  if (ADM.tab === 'turnover') return admTurnoverHTML();
  if (ADM.tab === 'bundles') return admBundlesHTML();
  if (ADM.tab === 'leads') return admLeadsHTML();
  if (ADM.tab === 'values') return admValuesHTML();
  if (ADM.tab === 'questions') return `<div class="ins">${typeof qlibHTML === 'function' ? qlibHTML() : ''}</div>`;
  return admChecksHTML();
}
function admStatus() {
  const r = ADM.remote,
    d = signedIn() ? '' : ' (demo: saved on this computer)';
  if (ADM.scope === 'platform')
    return r.platform
      ? `Every company that has not customized uses these checks${d}.`
      : `No platform defaults yet: companies use the built-in checks${d}.`;
  if (r.company) {
    const newer = r.platform_at && r.company.base_at && new Date(r.platform_at) > new Date(r.company.base_at);
    return `Your company uses its own checks${d}.${newer ? ` The platform defaults changed on ${new Date(r.platform_at).toLocaleDateString()} after you customized. <button class="link" data-act="admreset">Replace yours with the platform defaults</button>` : ''}`;
  }
  return r.platform
    ? `Your company follows the platform defaults${d}. Your first save makes your own copy.`
    : `Your company uses the built-in checks${d}. Your first save makes your own copy.`;
}
function admChecksHTML() {
  if (!ADM.draft) return '<div class="card"><div class="tip">Loading…</div></div>';
  const m = ADM.sec,
    can = admCanEdit(),
    info = admSecInfo(m),
    list = admFields(m),
    calc = HH.CALC[m] || { keys: [], notes: [] };
  const kindName = f =>
    f.custom
      ? (ADM_KINDS.find(k => k[0] === f.kind) || [0, ''])[1]
      : { num: 'Reading (number)', seg: 'Buttons', sel: 'Pick list', flags: 'Tap-to-flag findings' }[f.t];
  const rolePill = f =>
    f.m === 'tech'
      ? '<span class="pill warn">Technicians</span>'
      : f.m === 'sales'
        ? '<span class="pill info">Comfort consultants</span>'
        : '';
  const scored = f =>
    (f.rules && f.rules.length) || (f.o && f.o.some(o => o.d)) ? '<span class="pill plain">Scored</span>' : '';
  const sel = ADM.sel && list.find(f => f.k === ADM.sel);
  return `<div class="card" style="display:grid;gap:10px;margin-bottom:14px"><div class="tip" id="admStatus">${admStatus()}</div>
      <div class="chips" role="tablist" aria-label="Home Health section">${ADM_SECS.map(s => `<button type="button" class="${s === m ? 'on' : ''}" aria-selected="${s === m}" data-act="admsec" data-v="${s}">${esc(admSecInfo(s).name)}</button>`).join('')}</div>
      ${ADM.msg ? `<div class="tip" id="admMsg">${esc(ADM.msg)}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${
        can
          ? `<button class="btn primary" data-act="admsave" ${ADM.busy || !ADM.dirty ? 'disabled' : ''}>Save ${ADM.scope === 'platform' ? 'platform defaults' : 'changes'}</button><button class="btn" data-act="admdiscard" ${ADM.dirty ? '' : 'disabled'}>Discard changes</button>
        ${ADM.scope === 'company' && ADM.remote.company ? '<button class="btn ghost" data-act="admreset">Go back to the platform defaults</button>' : ''}${ADM.scope === 'platform' && ADM.remote.platform ? '<button class="btn ghost" data-act="admreset">Go back to the built-in checks</button>' : ''}`
          : '<span class="tip">Read only: managers and admins make changes.</span>'
      }
        ${ADM.dirty ? '<span class="pill warn" id="admDirty">Unsaved changes</span>' : ''}</div></div>
    <div class="ins">
      <div class="card" style="display:grid;gap:10px;align-content:start">
        <h3>${esc(info.name)}</h3>
        <div class="grid2"><label class="lbl"><span>Section name</span><input class="input" data-adm="sec.name" value="${esc(info.name)}" ${can ? '' : 'disabled'} maxlength="60"></label>
          <label class="lbl"><span>Counts toward the Home Score (weight)</span><input class="input mono" type="number" min="0" max="100" data-adm="sec.w" value="${esc(info.w)}" ${can ? '' : 'disabled'}></label></div>
        <label class="lbl"><span>Goal shown on the iPad</span><textarea class="input" rows="2" data-adm="sec.goal" maxlength="400" ${can ? '' : 'disabled'}>${esc(info.goal)}</textarea></label>
        <label class="lbl"><span>Coach tip</span><textarea class="input" rows="2" data-adm="sec.coach" maxlength="400" ${can ? '' : 'disabled'}>${esc(info.coach)}</textarea></label>
        <span class="eyebrow">Checks, in the order the iPad shows them</span>
        <div class="stlist" id="admList">${list
          .map(
            (
              f,
              i
            ) => `<div class="stitem${f.hidden ? ' off' : ''}" data-k="${f.k}" style="${f.hidden ? 'opacity:.55' : ''}">
            <div style="display:flex;flex-direction:column;gap:2px">${can ? `<button class="btn small ghost" data-act="admmove" data-k="${f.k}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move ${esc(f.l)} up">↑</button><button class="btn small ghost" data-act="admmove" data-k="${f.k}" data-d="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(f.l)} down">↓</button>` : ''}</div>
            <div style="min-width:0"><b style="font-weight:600">${esc(f.l)}</b> ${rolePill(f)} ${scored(f)} ${f.custom ? '<span class="pill pass">Added</span>' : ''} ${f.hidden ? '<span class="pill plain">Hidden</span>' : ''}<small>${esc(kindName(f) || '')}${f.u ? ' · ' + esc(f.u) : ''}${calc.keys.includes(f.k) ? ' · used in a calculation' : ''}</small></div>
            <div style="display:flex;gap:6px">${f.builtin && can ? `<button class="btn small" data-act="admhide" data-k="${f.k}">${f.hidden ? 'Show' : 'Hide'}</button>` : ''}<button class="btn small" data-act="admsel" data-k="${f.k}" aria-pressed="${ADM.sel === f.k}">${can ? 'Edit' : 'View'}</button></div></div>`
          )
          .join('')}</div>
        ${can ? (ADM.add ? admAddHTML() : '<div><button class="btn" data-act="admaddopen">+ Add a check</button></div>') : ''}
        ${calc.notes.length ? `<div class="tip"><b>Calculated from these checks:</b> ${calc.notes.map(esc).join('; ')}. Hiding a check they use switches that calculation off.</div>` : ''}
      </div>
      <div class="card" style="display:grid;gap:10px;align-content:start" id="admEdit">${sel ? admEditHTML(m, sel, can) : '<h3>Edit a check</h3><div class="tip">Pick a check on the left to reword it, change who sees it, or change its points and the finding the homeowner sees.</div>'}</div>
    </div>`;
}
function admEditHTML(m, f, can) {
  const dis = can ? '' : 'disabled',
    k = f.k;
  const roleSel = `<label class="lbl"><span>Who sees it</span><select class="select input" data-adm="f.roles" data-k="${k}" ${dis}>${ADM_ROLES.map(([v, l]) => `<option value="${v}" ${HH.roleOf(f) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const opts =
    f.o && f.kind !== 'pf'
      ? `<span class="eyebrow">${f.t === 'flags' ? 'Findings to tap' : 'Choices'}</span>
      <div style="display:grid;gap:6px">${f.o
        .map(
          (
            o,
            i
          ) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) 74px minmax(0,1.4fr) ${f.custom ? 'auto' : ''};gap:6px;align-items:center">
        <input class="input" data-adm="o.l" data-k="${k}" data-v="${esc(o.v)}" data-i="${i}" value="${esc(o.l)}" aria-label="Choice label" ${dis} maxlength="80">
        <input class="input mono" type="number" min="0" max="100" data-adm="o.d" data-k="${k}" data-v="${esc(o.v)}" data-i="${i}" value="${esc(o.d || 0)}" aria-label="Points off" ${dis}>
        <input class="input" data-adm="o.t" data-k="${k}" data-v="${esc(o.v)}" data-i="${i}" value="${esc(o.t || '')}" placeholder="Finding the homeowner sees" aria-label="Finding text" ${dis} maxlength="200">
        ${f.custom && can ? `<button class="btn small ghost" data-act="admoptdel" data-k="${k}" data-i="${i}" aria-label="Remove choice">✕</button>` : ''}</div>`
        )
        .join('')}</div>
      <div class="tip">Points come off the section's score of 100 when this is picked. 0 = no finding.</div>
      ${f.custom && can ? `<div><button class="btn small" data-act="admoptadd" data-k="${k}">+ Add a choice</button></div>` : ''}`
      : '';
  const fail =
    f.kind === 'pf'
      ? (() => {
          const o = f.o.find(x => x.v === 'fail') || {};
          return `<div class="grid2"><label class="lbl"><span>Points off on a fail</span><input class="input mono" type="number" min="0" max="100" data-adm="pf.d" data-k="${k}" value="${esc(o.d || 0)}" ${dis}></label>
      <label class="lbl"><span>Finding the homeowner sees on a fail</span><input class="input" data-adm="pf.t" data-k="${k}" value="${esc(o.t || '')}" ${dis} maxlength="200"></label></div>`;
        })()
      : '';
  const rules =
    f.t === 'num' && (f.rules || f.custom)
      ? `<span class="eyebrow">Scoring for the reading</span>
      <div style="display:grid;gap:6px">${(f.rules || [])
        .map(
          (
            q,
            i
          ) => `<div style="display:grid;grid-template-columns:70px 90px 74px minmax(0,1fr) auto;gap:6px;align-items:center">
        <select class="select input" data-adm="r.op" data-k="${k}" data-i="${i}" aria-label="Comparison" ${dis}>${['>', '>=', '<', '<='].map(op => `<option ${q[0] === op ? 'selected' : ''}>${op}</option>`).join('')}</select>
        <input class="input mono" type="number" step="any" data-adm="r.v" data-k="${k}" data-i="${i}" value="${esc(q[1])}" aria-label="Value" ${dis}>
        <input class="input mono" type="number" min="0" max="100" data-adm="r.d" data-k="${k}" data-i="${i}" value="${esc(q[2])}" aria-label="Points off" ${dis}>
        <input class="input" data-adm="r.t" data-k="${k}" data-i="${i}" value="${esc(q[3])}" aria-label="Finding text" placeholder="Finding, {v} is the reading" ${dis} maxlength="200">
        ${can ? `<button class="btn small ghost" data-act="admruledel" data-k="${k}" data-i="${i}" aria-label="Remove rule">✕</button>` : ''}</div>`
        )
        .join('')}</div>
      <div class="tip">The first rule that matches the reading counts. Write {v} where the reading should appear, for example "Supply temperature {v}°F, too warm".</div>
      ${can && (f.rules || []).length < 6 ? `<div><button class="btn small" data-act="admruleadd" data-k="${k}">+ Add a rule</button></div>` : ''}`
      : '';
  const calc = (HH.CALC[m] || { keys: [] }).keys.includes(k)
    ? '<div class="cue warn">A calculation uses this check. Hiding it switches that calculation off.</div>'
    : '';
  return `<h3>${esc(f.l)}</h3>${calc}
    <label class="lbl"><span>What the iPad shows</span><input class="input" data-adm="f.l" data-k="${k}" value="${esc(f.l)}" ${dis} maxlength="120"></label>
    <div class="grid2">${roleSel}${f.t === 'num' ? `<label class="lbl"><span>Unit</span><input class="input" data-adm="f.u" data-k="${k}" value="${esc(f.u || '')}" ${dis} maxlength="30"></label>` : '<span></span>'}</div>
    ${fail}${opts}${rules}
    ${f.custom && can ? `<div><button class="btn danger small" data-act="admdel" data-k="${k}">Delete this check</button></div>` : ''}
    ${f.builtin ? '<div class="tip">Built-in check: it can be hidden, reworded and rescored, but not deleted.</div>' : ''}`;
}
function admAddHTML() {
  return `<div class="card" style="display:grid;gap:8px;background:var(--surface-2)"><b>Add a check</b>
    <label class="lbl"><span>What the iPad shows</span><input class="input" id="admNewL" maxlength="120" placeholder="e.g. Condensate drain clear"></label>
    <div class="grid2"><label class="lbl"><span>Kind</span><select class="select input" id="admNewT">${ADM_KINDS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label class="lbl"><span>Who sees it</span><select class="select input" id="admNewR">${ADM_ROLES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label></div>
    <div style="display:flex;gap:8px"><button class="btn primary" data-act="admaddsave">Add check</button><button class="btn" data-act="admaddclose">Cancel</button></div></div>`;
}

/* ---------- edits to the draft ---------- */
function admCustom(m, k) {
  return (admSec(m).custom || []).find(x => x.k === k);
}
function admSetField(m, k, prop, val) {
  const cu = admCustom(m, k);
  if (cu) {
    if (prop === 'l') cu.l = val;
    else if (prop === 'u') cu.u = val;
    else if (prop === 'roles') cu.roles = val;
  } else {
    const o = admFo(m, k);
    if (val === '' || val == null) delete o[prop];
    else o[prop] = val;
  }
  admTouch();
}
function admBaseField(m, k) {
  return HH.base()[m].fields.find(f => f.k === k);
}
function admSetOpt(m, k, v, i, prop, val) {
  const cu = admCustom(m, k);
  if (cu) {
    const o = cu.o[+i];
    if (o) o[prop] = prop === 'd' ? Math.max(0, Math.min(100, +val || 0)) : val;
  } else {
    const fo = admFo(m, k);
    fo.o = fo.o || {};
    const x = fo.o[v] || (fo.o[v] = {});
    x[prop] = prop === 'd' ? Math.max(0, Math.min(100, +val || 0)) : val;
  }
  admTouch();
}
function admRules(m, k) {
  const cu = admCustom(m, k);
  if (cu) return cu.rules || (cu.rules = []);
  const fo = admFo(m, k);
  if (!fo.rules) {
    const b = admBaseField(m, k);
    fo.rules = admClone((b && b.rules) || []);
  }
  return fo.rules;
}
function admOrder(m) {
  const s = admSec(m);
  if (!Array.isArray(s.order)) s.order = admFields(m).map(f => f.k);
  return s.order;
}

function admPayload() {
  // drop empty sections and empty field overrides so the saved document stays small
  const d = admClone(ADM.draft);
  d.sections = d.sections || {};
  Object.keys(d.sections).forEach(m => {
    const s = d.sections[m];
    if (s.fields) {
      Object.keys(s.fields).forEach(k => {
        const o = s.fields[k];
        if (o.o)
          Object.keys(o.o).forEach(v => {
            if (!Object.keys(o.o[v]).length) delete o.o[v];
          });
        if (o.o && !Object.keys(o.o).length) delete o.o;
        if (!Object.keys(o).length) delete s.fields[k];
      });
      if (!Object.keys(s.fields).length) delete s.fields;
    }
    if (s.custom && !s.custom.length) delete s.custom;
    if (!Object.keys(s).length) delete d.sections[m];
  });
  if (ADM.scope === 'company') d.base_at = ADM.remote.platform_at || new Date().toISOString();
  return d;
}
async function admSave(reset) {
  ADM.busy = true;
  renderAdmin();
  const doc = reset ? null : admPayload();
  let data = null,
    error = null;
  if (!signedIn()) {
    Services.store.set(ADM_DEMO[ADM.scope], doc ? Object.assign(doc, { updated_at: new Date().toISOString() }) : null);
    data = doc;
  } else {
    try {
      ({ data, error } =
        ADM.scope === 'platform'
          ? await Backend.db().rpc('set_platform_default', { p_key: 'hh_catalog', p_value: doc })
          : await Backend.db().rpc('set_hh_catalog', { p_doc: doc }));
    } catch (e) {
      error = e;
    }
  }
  ADM.busy = false;
  if (error) {
    ADM.msg = error.message || String(error);
    renderAdmin();
    return;
  }
  ADM.remote[ADM.scope] = data || null;
  if (ADM.scope === 'platform' && !signedIn()) ADM.remote.platform_at = data ? data.updated_at : null;
  // the console and the phones use the result straight away
  const eff = { company: ADM.remote.company, platform: ADM.remote.platform };
  HH.useCatalog(eff);
  if (!signedIn() && window.Relay && Relay.send)
    try {
      Relay.send('hh/catalog', { doc: eff.company || eff.platform || null }, true);
    } catch (e) {}
  admStartDraft();
  ADM.msg = reset
    ? ADM.scope === 'platform'
      ? 'Back to the built-in checks.'
      : 'Back to the platform defaults.'
    : signedIn()
      ? 'Saved. iPads use the new checks from their next sign-in.'
      : 'Saved on this computer and sent to demo phones on your pod code.';
  renderAdmin();
}

/* ---------- values and phrases ---------- */
async function admLoadPP() {
  ADM.pp.loaded = true;
  if (!signedIn()) {
    const s = Services.store.get('whcoach_admin_pp', {});
    Object.assign(ADM.pp, { principles: s.principles || '', avoid: s.avoid || [] });
    if (V.view === 'admin') renderAdmin();
    return;
  }
  const db = Backend.db();
  const [rows, def] = await Promise.all([
    db.from('platform_defaults').select('key, value'),
    db.functions.invoke('followup', { body: { action: 'principles' } }),
  ]);
  (rows.data || []).forEach(r => {
    if (r.key === 'ai_principles') ADM.pp.principles = r.value || '';
    if (r.key === 'ai_avoid_phrases') ADM.pp.avoid = r.value || [];
  });
  ADM.pp.builtin = (def.data && def.data.builtin) || (def.data && def.data.default) || '';
  if (V.view === 'admin') renderAdmin();
}
function admValuesHTML() {
  if (!ADM.pp.loaded) admLoadPP();
  if (ADM.scope === 'company') {
    const plat = ADM.pp.avoid.length
      ? `<div class="card" style="display:grid;gap:6px;grid-column:1/-1"><h3>Phrases never used, for every company</h3><div class="tip">Set by the platform and always applied, together with your own list below: ${ADM.pp.avoid.map(p => `<span class="pill plain">${esc(p)}</span>`).join(' ')}</div></div>`
      : '';
    return `<div class="ins">${plat}${typeof principlesHTML === 'function' && signedIn() ? principlesHTML() : '<div class="card" style="grid-column:1/-1"><div class="tip">Sign in to edit your company values, approved facts and phrases never used. Each company keeps its own.</div></div>'}</div>`;
  }
  const can = admCanEdit();
  return `<div class="ins"><div class="card" style="display:grid;gap:10px;grid-column:1/-1"><h3>Company values for every company (default)</h3>
      <div class="tip">The AI guiding principles every company starts with. A company that writes its own uses those instead. Leave empty to use the built-in principles.</div>
      <textarea class="input" id="admPlatPrin" rows="12" maxlength="12000" ${can ? '' : 'disabled'} placeholder="${esc(ADM.pp.builtin.slice(0, 400))}">${esc(ADM.pp.principles)}</textarea>
      <h3 style="margin-top:6px">Phrases never used, for every company</h3>
      <div class="tip">One per line, up to 100. These always apply, on top of each company's own list.</div>
      <textarea class="input" id="admPlatAvoid" rows="5" ${can ? '' : 'disabled'}>${esc(ADM.pp.avoid.join('\n'))}</textarea>
      ${ADM.pp.msg ? `<div class="tip" id="admPPMsg">${esc(ADM.pp.msg)}</div>` : ''}
      ${can ? '<div><button class="btn primary" data-act="admppsave">Save platform defaults</button></div>' : ''}</div></div>`;
}
async function admSavePP() {
  const principles = ($('#admPlatPrin').value || '').trim(),
    avoid = ($('#admPlatAvoid').value || '')
      .split('\n')
      .map(x => x.trim())
      .filter(Boolean);
  if (avoid.length > 100 || avoid.some(a => a.length > 120)) {
    ADM.pp.msg = 'Up to 100 phrases, each up to 120 characters.';
    renderAdmin();
    return;
  }
  if (!signedIn()) {
    Services.store.set('whcoach_admin_pp', { principles, avoid });
    Object.assign(ADM.pp, { principles, avoid, msg: 'Saved on this computer (demo).' });
    renderAdmin();
    return;
  }
  const db = Backend.db();
  const a = await db.rpc('set_platform_default', { p_key: 'ai_principles', p_value: principles || null });
  const b = await db.rpc('set_platform_default', { p_key: 'ai_avoid_phrases', p_value: avoid.length ? avoid : null });
  const err = a.error || b.error;
  Object.assign(
    ADM.pp,
    err ? { msg: err.message } : { principles, avoid, msg: 'Saved. Every company uses them from its next call.' }
  );
  renderAdmin();
}

/* ---------- company details for templates (Expert in the Room, PR 2) ---------- */
function admCoCanEdit() {
  return !signedIn() || ['manager', 'admin'].includes((Backend.me() || {}).role);
}
function admCoDraft() {
  if (!ADM.co.draft) ADM.co.draft = CompanyProfile.clean(CompanyProfile.get());
  if (ADM.co.asks === null) {
    ADM.co.asks = {};
    CompanyProfile.asks().then(a => {
      ADM.co.asks = a || {};
      if (typeof V !== 'undefined' && V.view === 'admin' && ADM.tab === 'company') renderAdmin();
    });
  }
  return ADM.co.draft;
}
function admCompanyHTML() {
  const d = admCoDraft(),
    can = admCoCanEdit(),
    c = CompanyProfile.count(d),
    asks = ADM.co.asks || {};
  const dis = can ? '' : 'disabled';
  const tag = f =>
    `${CompanyProfile.isFilled(f.key, d) ? '' : '<span class="pill warn">Fill this in</span>'}${asks[f.key] ? `<span class="pill info">Asked for by your team${asks[f.key] > 1 ? ' · ' + asks[f.key] : ''}</span>` : ''}`;
  const used = f => (f.used ? `<span class="co-used">Used in ${esc(f.used.replace(/^Step/, 'step'))}</span>` : '');
  const fieldHTML = f => {
    const empty = !CompanyProfile.isFilled(f.key, d) ? ' empty' : '';
    const head = `<span class="co-l">${esc(f.label)} ${tag(f)}</span>${f.help ? `<span class="co-help">${esc(f.help)}</span>` : ''}`;
    if (f.kind === 'long')
      return `<label class="co-f wide">${head}<textarea class="input${empty}" rows="3" maxlength="${f.max}" data-co="${f.key}" placeholder="${esc(f.placeholder || '')}" ${dis}>${esc(d[f.key] || '')}</textarea>${used(f)}</label>`;
    if (f.kind === 'list' || f.kind === 'sources') {
      const items = d[f.key] || [];
      return `<div class="co-f wide">${head}<div class="co-chips">${items
        .map(
          (x, i) =>
            `<span class="co-chip">${esc(f.kind === 'sources' ? x.name : x)}${f.kind === 'sources' ? `<button type="button" class="co-partner${x.partner ? ' on' : ''}" data-act="copartner" data-k="${f.key}" data-i="${i}" aria-pressed="${!!x.partner}" ${dis}>Partner</button>` : ''}${can ? `<button type="button" class="co-x" data-act="codel" data-k="${f.key}" data-i="${i}" aria-label="Remove ${esc(f.kind === 'sources' ? x.name : x)}">✕</button>` : ''}</span>`
        )
        .join('')}</div>${
        can && items.length < 12
          ? `<div class="co-add"><input class="input" id="coadd-${f.key}" maxlength="${f.max}" placeholder="Add ${esc(f.label.toLowerCase().replace(/s$/, ''))}" aria-label="Add to ${esc(f.label)}"><button type="button" class="btn" data-act="coadd" data-k="${f.key}">Add</button></div>`
          : ''
      }${used(f)}</div>`;
    }
    const wide = f.key === 'office_call_label' ? ' wide' : '';
    const preview =
      f.key === 'office_call_label'
        ? `<span class="co-used">Shows as “Mind if I ${esc(d.office_call_label || 'call the office')} to see what else we might be able to do?”</span>`
        : used(f);
    return `<label class="co-f${wide}">${head}<input class="input${empty}" maxlength="${f.max}" data-co="${f.key}" value="${esc(d[f.key] || '')}" placeholder="${esc(f.placeholder || (f.kind === 'price' ? '$' : ''))}" ${dis}>${preview}</label>`;
  };
  const own = { trades: () => admCoTradesHTML(d, dis, tag, fieldHTML), table: () => admCoTableHTML(d, dis) };
  const groups = CompanyProfile.GROUPS.map(([g, title]) =>
    own[g]
      ? own[g]()
      : `<div class="card co-card"><h3>${esc(title)}</h3><div class="co-grid${g === 'price' ? ' three' : ''}">${CompanyProfile.FIELDS.filter(
          f => f.group === g
        )
          .map(fieldHTML)
          .join('')}</div></div>`
  ).join('');
  return `<div class="co-wrap">
    <div class="card co-sum"><div style="flex:1"><h3>Company details for templates</h3><div class="tip">Fill these in once. Templates like The Expert in the Room use them in what reps say. Anything left empty shows on the iPad as “Fill this in”.</div><div class="tip" id="coAiNote">Name, story, promise and proof points are also used by the AI as approved facts.</div></div>
      <div class="co-count"><b class="num">${c.filled} of ${c.total}</b>${c.missing ? `<span class="pill warn">${c.missing} to fill in</span>` : '<span class="pill pass">All filled in</span>'}</div></div>
    ${groups}
    <div class="co-foot"><span class="tip">${signedIn() ? 'Managers and admins can edit. Everyone in the company can read.' : 'Demo: saved on this computer only.'}</span>${ADM.co.msg ? `<span class="tip" id="coMsg">${esc(ADM.co.msg)}</span>` : ''}${can ? `<button class="btn primary" data-act="cosave" ${ADM.co.busy || !ADM.co.dirty ? 'disabled' : ''}>Save</button>` : ''}</div></div>`;
}
/* The trades everyone names in the introduction of The Whole-Home Visit, and how long its health check takes. */
function admCoTradesHTML(d, dis, tag, fieldHTML) {
  const f = CompanyProfile.field('trades_offered'),
    on = d.trades_offered || [],
    names = CompanyProfile.offeredText(on);
  return `<div class="card co-card" id="coTrades"><h3 class="co-l">Trades you offer ${tag(f)}</h3><div class="tip">Everyone names these in the introduction. Switch off any you don’t do.</div>
    <div class="co-grid">${Object.keys(OFFERED_TRADES)
      .map(t => {
        const name = OFFERED_TRADES[t].charAt(0).toUpperCase() + OFFERED_TRADES[t].slice(1);
        return `<div class="co-switch"><button type="button" class="hh-tog" role="switch" aria-checked="${on.includes(t)}" aria-label="${name}" data-act="cotrade" data-t="${t}" ${dis}></button><b>${name}</b></div>`;
      })
      .join('')}</div>
    <div class="cue"><div><small>What they’ll say</small><div id="coSay">${names ? `“We take care of the whole home: ${esc(names)}.”` : 'Switch on the trades you offer. Until then the iPad shows “Fill this in” instead of guessing.'}</div></div></div>
    <div class="co-grid">${fieldHTML(CompanyProfile.field('health_check_time'))}</div></div>`;
}
/* The table close: how far a price can move, and who approves it. The database checks both (migration 035). */
const admCoTableNote = d => {
  const pct = CompanyProfile.tableClose(d).pct;
  return pct
    ? `On an $18,200 option, that is up to $${Math.round((18200 * pct) / 100).toLocaleString('en-US')}.`
    : 'At 0 percent, no price can move and the table close is off.';
};
function admCoTableHTML(d, dis) {
  const p = CompanyProfile.field('table_close_pct'),
    a = CompanyProfile.field('table_close_approver');
  return `<div class="card co-card" id="coTable"><h3>Table close</h3><div class="tip">The only place a price can move, and only for salespeople. ${d[a.key] === 'lead' ? 'Someone you pick here' : 'A manager'} approves every change, and nobody approves their own.</div>
    <div class="co-grid"><label class="co-f"><span class="co-l">${p.label}</span><input class="input mono" type="number" inputmode="decimal" min="0" max="${p.most}" step="0.5" data-co="${p.key}" value="${esc(d[p.key])}" ${dis}></label>
      <label class="co-f"><span class="co-l">${a.label}</span><select class="select input" data-co="${a.key}" ${dis}>${Object.entries(
        a.options
      )
        .map(([k, l]) => `<option value="${k}" ${d[a.key] === k ? 'selected' : ''}>${esc(l)}</option>`)
        .join('')}</select></label></div>
    <div class="tip" id="coTableNote">${admCoTableNote(d)}</div></div>`;
}
async function admCoSave() {
  const p = CompanyProfile.field('table_close_pct'),
    v = ADM.co.draft[p.key];
  if (String(v).trim() === '' || !(+v >= 0 && +v <= p.most)) {
    ADM.co.msg = `Not saved. The most a price can move goes from 0 to ${p.most} percent.`;
    return renderAdmin();
  }
  ADM.co.busy = true;
  renderAdmin();
  const { data, error } = await CompanyProfile.save(ADM.co.draft);
  ADM.co.busy = false;
  if (error) ADM.co.msg = 'Not saved: ' + (error.message || error);
  else {
    ADM.co.draft = CompanyProfile.clean(data);
    ADM.co.dirty = false;
    ADM.co.asks = signedIn() ? null : ADM.co.asks;
    ADM.co.msg = signedIn() ? 'Saved. Phones use it from their next visit.' : 'Saved on this computer.';
  }
  renderAdmin();
}
function admCoTouch() {
  ADM.co.dirty = true;
  ADM.co.msg = '';
}
// typing in a company detail: change the draft without redrawing (keeps the cursor where it is)
document.addEventListener('input', e => {
  const el = e.target.closest && e.target.closest('[data-co]');
  if (!el || !ADM.co.draft) return;
  ADM.co.draft[el.dataset.co] = el.value;
  admCoTouch();
  el.classList.toggle('empty', !el.value.trim());
  const note = document.getElementById('coTableNote');
  if (note) note.textContent = admCoTableNote(ADM.co.draft);
  const b = document.querySelector('[data-act=cosave]');
  if (b) b.disabled = false;
});
document.addEventListener('keydown', e => {
  const el = e.target;
  if (e.key === 'Enter' && el && el.id && el.id.startsWith('coadd-')) {
    e.preventDefault();
    ACT.coadd({ dataset: { k: el.id.slice(6) } });
  }
});

/* ---------- events ---------- */
Object.assign(ACT, {
  coadd: b => {
    const k = b.dataset.k,
      f = CompanyProfile.field(k),
      el = document.getElementById('coadd-' + k);
    const v = el ? el.value.trim().slice(0, f.max) : '';
    if (!v) return;
    const list = (ADM.co.draft[k] = ADM.co.draft[k] || []);
    if (list.length >= 12) return;
    list.push(f.kind === 'sources' ? { name: v, partner: false } : v);
    admCoTouch();
    renderAdmin();
    const again = document.getElementById('coadd-' + k);
    if (again) again.focus();
  },
  codel: b => {
    ADM.co.draft[b.dataset.k].splice(+b.dataset.i, 1);
    admCoTouch();
    renderAdmin();
  },
  copartner: b => {
    const x = ADM.co.draft[b.dataset.k][+b.dataset.i];
    x.partner = !x.partner;
    admCoTouch();
    renderAdmin();
  },
  cotrade: b => {
    const l = ADM.co.draft.trades_offered || [],
      t = b.dataset.t;
    ADM.co.draft.trades_offered = l.includes(t) ? l.filter(x => x !== t) : l.concat(t);
    admCoTouch();
    renderAdmin();
  },
  cosave: () => admCoSave(),
  admtab: b => {
    ADM.tab = b.dataset.v;
    if (ADM.tab === 'questions') Object.assign(QW, { data: null, error: '', edit: null, done: null }); // a fresh list each time
    renderAdmin();
  },
  admscope: b => {
    if ((ADM.dirty || TADM.dirty || BADM.dirty || LADM.dirty) && !confirmDiscard()) return;
    ADM.scope = b.dataset.v;
    if (ADM.scope === 'platform' && !ADM_PLATFORM_TABS.includes(ADM.tab)) ADM.tab = 'checks';
    admStartDraft();
    admTurnoverStart();
    if (BADM.draft) admBundlesStart();
    if (LADM.draft) admLeadsStart();
    ADM.msg = '';
    renderAdmin();
  },
  admsec: b => {
    ADM.sec = b.dataset.v;
    ADM.sel = null;
    ADM.add = false;
    renderAdmin();
  },
  admsel: b => {
    ADM.sel = ADM.sel === b.dataset.k ? null : b.dataset.k;
    renderAdmin();
    const e = document.getElementById('admEdit');
    if (e && e.scrollIntoView && window.innerWidth < 900) e.scrollIntoView({ block: 'start' });
  },
  admhide: b => {
    const m = ADM.sec,
      o = admFo(m, b.dataset.k);
    if (o.hide) delete o.hide;
    else o.hide = true;
    admTouch();
    renderAdmin();
  },
  admmove: b => {
    const m = ADM.sec,
      ord = admOrder(m),
      k = b.dataset.k,
      i = ord.indexOf(k),
      j = i + +b.dataset.d;
    if (i < 0 || j < 0 || j >= ord.length) return;
    ord.splice(i, 1);
    ord.splice(j, 0, k);
    admTouch();
    renderAdmin();
  },
  admaddopen: () => {
    ADM.add = true;
    renderAdmin();
    const e = document.getElementById('admNewL');
    if (e) e.focus();
  },
  admaddclose: () => {
    ADM.add = false;
    renderAdmin();
  },
  admaddsave: () => {
    const l = ($('#admNewL').value || '').trim(),
      t = $('#admNewT').value,
      roles = $('#admNewR').value;
    if (!l) {
      toast('Give the check a name');
      return;
    }
    const m = ADM.sec,
      s = admSec(m);
    s.custom = s.custom || [];
    if (s.custom.length >= 40) {
      toast('Up to 40 added checks per section');
      return;
    }
    const k = 'c_' + Math.random().toString(36).slice(2, 9);
    const x = { k, l: l.slice(0, 120), t, roles };
    if (t === 'pf') x.o = [{ v: 'fail', l: 'Fail', d: 10, t: l.slice(0, 150) + ': failed' }];
    else if (t === 'num') x.rules = [];
    else
      x.o = [
        { v: 'opt1', l: 'Good', d: 0, t: '' },
        { v: 'opt2', l: 'Needs attention', d: 10, t: l.slice(0, 150) + ': needs attention' },
      ];
    s.custom.push(x);
    if (Array.isArray(s.order)) s.order.push(k);
    ADM.add = false;
    ADM.sel = k;
    admTouch();
    renderAdmin();
  },
  admdel: b => {
    const m = ADM.sec,
      s = admSec(m),
      k = b.dataset.k;
    s.custom = (s.custom || []).filter(x => x.k !== k);
    if (Array.isArray(s.order)) s.order = s.order.filter(x => x !== k);
    ADM.sel = null;
    admTouch();
    renderAdmin();
  },
  admoptadd: b => {
    const cu = admCustom(ADM.sec, b.dataset.k);
    if (!cu) return;
    cu.o = cu.o || [];
    if (cu.o.length >= 20) return;
    cu.o.push({ v: 'opt' + Math.random().toString(36).slice(2, 7), l: 'New choice', d: 0, t: '' });
    admTouch();
    renderAdmin();
  },
  admoptdel: b => {
    const cu = admCustom(ADM.sec, b.dataset.k);
    if (!cu || (cu.o || []).length <= 1) return;
    cu.o.splice(+b.dataset.i, 1);
    admTouch();
    renderAdmin();
  },
  admruleadd: b => {
    const r = admRules(ADM.sec, b.dataset.k);
    if (r.length < 6) r.push(['>', 0, 10, '']);
    admTouch();
    renderAdmin();
  },
  admruledel: b => {
    const r = admRules(ADM.sec, b.dataset.k);
    r.splice(+b.dataset.i, 1);
    admTouch();
    renderAdmin();
  },
  admsave: () => admSave(false),
  admdiscard: () => {
    admStartDraft();
    ADM.msg = 'Changes discarded.';
    renderAdmin();
  },
  admreset: () => {
    if (
      window.confirm(
        ADM.scope === 'platform'
          ? 'Go back to the built-in checks for every company that follows the platform defaults?'
          : "Go back to the platform defaults? Your company's own checks are removed."
      )
    )
      admSave(true);
  },
  admppsave: () => admSavePP(),
});
function confirmDiscard() {
  return window.confirm('Discard your unsaved changes?');
}
// typing: change the draft without redrawing the whole page (keeps the cursor where it is)
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-adm]');
  if (!el || typeof V === 'undefined' || V.view !== 'admin' || !ADM.draft) return;
  const a = el.dataset.adm,
    k = el.dataset.k,
    m = ADM.sec,
    v = el.value;
  if (a === 'sec.name') {
    const t = v.trim();
    if (t) admSec(m).name = t.slice(0, 60);
    else delete admSec(m).name;
    admTouch();
  } else if (a === 'sec.goal' || a === 'sec.coach') {
    const p = a.slice(4),
      t = v.trim();
    if (t) admSec(m)[p] = t.slice(0, 400);
    else delete admSec(m)[p];
    admTouch();
  } else if (a === 'sec.w') {
    const n = Math.max(0, Math.min(100, +v || 0));
    admSec(m).w = n;
    admTouch();
  } else if (a === 'f.l') {
    const t = v.trim();
    if (!t) {
      toast('A check needs a name');
      renderAdmin();
      return;
    }
    admSetField(m, k, 'l', t.slice(0, 120));
  } else if (a === 'f.u') admSetField(m, k, 'u', v.trim().slice(0, 30));
  else if (a === 'f.roles') admSetField(m, k, 'roles', v);
  else if (a === 'o.l' || a === 'o.d' || a === 'o.t')
    admSetOpt(m, k, el.dataset.v, el.dataset.i, a.slice(2), a === 'o.d' ? v : v.slice(0, a === 'o.l' ? 80 : 200));
  else if (a === 'pf.d' || a === 'pf.t') {
    const cu = admCustom(m, k);
    if (cu) {
      cu.o = cu.o && cu.o.length ? cu.o : [{ v: 'fail', l: 'Fail', d: 10, t: '' }];
      const o = cu.o.find(x => x.v === 'fail') || cu.o[0];
      if (a === 'pf.d') o.d = Math.max(0, Math.min(100, +v || 0));
      else o.t = v.slice(0, 200);
      admTouch();
    }
  } else if (a.startsWith('r.')) {
    const r = admRules(m, k)[+el.dataset.i];
    if (r) {
      const p = a.slice(2);
      if (p === 'op') r[0] = v;
      else if (p === 'v') r[1] = +v || 0;
      else if (p === 'd') r[2] = Math.max(0, Math.min(100, +v || 0));
      else r[3] = v.slice(0, 200);
      admTouch();
    }
  }
  renderAdmin();
});
window.addEventListener('beforeunload', e => {
  if (ADM.dirty || TADM.dirty || BADM.dirty || LADM.dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});
