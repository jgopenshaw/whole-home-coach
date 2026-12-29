/* =========================================================
   Admin › Turnover rules (0.47.0): from which age a system is never rated better than a chosen rating, and which
   repairs go to a salesperson. The rules themselves are in js/turnover-rules.js; the look and the two levels
   (this company, platform defaults) are the Admin console's (js/admin.js).
   ========================================================= */
const TADM = {
  loaded: false,
  remote: { company: null, platform: null },
  draft: null,
  dirty: false,
  busy: false,
  msg: '',
};
const TADM_DEMO = { company: 'whcoach_admin_turnover_company', platform: 'whcoach_admin_turnover_platform' };

/* A company without its own rules starts from what it follows today: the platform's, else the built-in ones. */
function admTurnoverStart() {
  const r = TADM.remote;
  TADM.draft = admClone(TurnoverRules.norm(ADM.scope === 'platform' ? r.platform : r.company || r.platform));
  TADM.dirty = false;
  TADM.msg = '';
}
async function admTurnoverLoad() {
  TADM.loaded = true;
  let error = null;
  if (!signedIn())
    TADM.remote = {
      company: Services.store.get(TADM_DEMO.company, null),
      platform: Services.store.get(TADM_DEMO.platform, null),
    };
  else {
    const r = await Backend.db()
      .rpc('turnover_rules')
      .then(
        x => x,
        e => ({ error: e })
      );
    if (r && r.data) TADM.remote = { company: r.data.company || null, platform: r.data.platform || null };
    else error = (r && r.error && r.error.message) || 'no answer from the server';
  }
  // never show (or save over) rules that could not be read
  if (error) Object.assign(TADM, { draft: null, msg: 'The rules could not be loaded: ' + error });
  else admTurnoverStart();
  if (V.view === 'admin' && ADM.tab === 'turnover') renderAdmin();
}
function admTurnoverStatus() {
  const own = TADM.remote[ADM.scope],
    demo = signedIn() ? '' : ' (demo: saved on this computer)';
  if (ADM.scope === 'platform')
    return own
      ? `Every company without its own rules uses these${demo}.`
      : `No platform rules yet: companies use the standard rules below${demo}.`;
  if (own) return `Your company uses its own rules${demo}.`;
  return `Your company follows the standard rules${demo}. Your first save makes your own copy.`;
}
function admTurnoverHTML() {
  if (!TADM.loaded) admTurnoverLoad();
  if (!TADM.draft)
    return `<div class="card"><div class="tip" id="tadmMsg">${esc(TADM.msg || 'Loading…')}</div>${TADM.msg ? '<div><button class="btn" data-act="toreload">Try again</button></div>' : ''}</div>`;
  const d = TADM.draft,
    can = admCanEdit(),
    dis = can ? '' : 'disabled';
  const row = ({ key, name }) => {
    const r = d.systems[key];
    return `<div class="to-row"><b>${esc(name)}</b><label>From <input class="input mono" type="number" inputmode="numeric" min="1" max="${TurnoverRules.MAX_AGE}" step="1" value="${r.age}" data-to="age" data-k="${key}" aria-label="${esc(name)}: age in years" ${dis}> years</label>
      <label>rate it at least <select class="select input" data-to="rating" data-k="${key}" aria-label="${esc(name)}: lowest rating" ${dis}>${RATINGS.filter(
        x => x.key === 'eye' || x.key === 'plan'
      )
        .map(x => `<option value="${x.key}" ${r.rating === x.key ? 'selected' : ''}>${x.name}</option>`)
        .join('')}</select></label></div>`;
  };
  const per = (v, label) =>
    `<button type="button" class="${d.limit_per === v ? 'on' : ''}" aria-pressed="${d.limit_per === v}" data-act="toper" data-v="${v}" ${dis}>${label}</button>`;
  return `<div class="co-wrap"><div class="tip" id="tadmStatus">${admTurnoverStatus()}</div>
    <div class="card co-card"><h3>When age starts the conversation</h3>
      <div class="tip">From this age, a system is never rated better than you choose here, even when it works well. Age is a sign of wear and a higher risk of failure.</div>
      <div class="to-rows">${TURNOVER_SYSTEMS.map(row).join('')}</div>
      <div class="tip">“Plan for it” also suggests the replacement in the Home Health bundle (the bundle has no electrical panel). A low score can still rate a system worse than its age does.</div></div>
    <div class="card co-card"><h3>Repairs that go to a salesperson</h3>
      <label class="to-limit">Repairs of this much or more <span>$ <input class="input mono" type="number" inputmode="numeric" min="1" max="${TurnoverRules.MAX_LIMIT}" step="1" value="${d.repair_limit}" data-to="limit" aria-label="Repair limit in dollars" ${dis}></span></label>
      <div class="chips" role="group" aria-label="What counts toward the limit">${per('repair', 'Count one repair')}${per('trade', 'Count all repairs in that trade on the visit')}</div>
      <div class="tip">At this price or more, a technician, plumber or electrician sees the repair price, but turning it over is the main button. “They want it fixed today” stays as the smaller one, and the Turnovers page lists each time it was used.</div></div>
    ${TADM.msg ? `<div class="tip" id="tadmMsg" role="status">${esc(TADM.msg)}</div>` : ''}
    <div class="co-foot">${
      can
        ? `<span class="pill warn" id="tadmDirty" ${TADM.dirty ? '' : 'hidden'}>Unsaved changes</span>${TADM.remote[ADM.scope] ? '<button class="btn ghost" data-act="toreset">Restore standard rules</button>' : ''}<button class="btn primary" data-act="tosave" ${TADM.busy || !TADM.dirty ? 'disabled' : ''}>${ADM.scope === 'platform' ? 'Save for every company' : 'Save for the company'}</button>`
        : '<span class="tip">Read only: managers and admins make changes.</span>'
    }</div></div>`;
}
/** What is wrong with the draft in plain words, or ''. */
function admTurnoverProblem(d) {
  const whole = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;
  const bad = TURNOVER_SYSTEMS.find(x => !whole(d.systems[x.key].age, TurnoverRules.MAX_AGE));
  if (bad) return `${bad.name}: enter an age from 1 to ${TurnoverRules.MAX_AGE} years, as a whole number.`;
  if (!whole(d.repair_limit, TurnoverRules.MAX_LIMIT))
    return `Enter a repair limit from $1 to $${TurnoverRules.MAX_LIMIT.toLocaleString('en-US')}, in whole dollars.`;
  return '';
}
async function admTurnoverSave(reset) {
  const scope = ADM.scope,
    problem = reset ? '' : admTurnoverProblem(TADM.draft);
  if (problem) {
    TADM.msg = 'Not saved. ' + problem;
    renderAdmin();
    return;
  }
  const doc = reset ? null : admClone(TADM.draft);
  TADM.busy = true;
  renderAdmin();
  let data = doc,
    error = null;
  if (!signedIn()) Services.store.set(TADM_DEMO[scope], doc);
  else
    try {
      ({ data, error } =
        scope === 'platform'
          ? await Backend.db().rpc('set_platform_default', { p_key: 'turnover_rules', p_value: doc })
          : await Backend.db().rpc('set_turnover_rules', { p_rules: doc }));
    } catch (e) {
      error = e;
    }
  TADM.busy = false;
  if (error) {
    TADM.msg = 'Not saved: ' + (error.message || error);
    renderAdmin();
    return;
  }
  TADM.remote[scope] = data || null;
  if (signedIn()) TurnoverRules.useRemote(TADM.remote);
  else {
    const eff = TADM.remote.company || TADM.remote.platform || null;
    TurnoverRules.use(eff, 'local');
    if (window.Relay && Relay.send)
      try {
        Relay.send('hh/turnover', { doc: eff }, true);
      } catch (e) {}
  }
  admTurnoverStart();
  TADM.msg =
    (reset ? 'Standard rules restored. ' : 'Saved. ') +
    (signedIn() ? 'iPads use them the next time the app opens.' : 'Sent to demo phones on your pod code.');
  renderAdmin();
}
// typing: change the draft without redrawing (keeps the cursor where it is)
document.addEventListener('input', e => {
  const el = e.target.closest && e.target.closest('[data-to]');
  if (!el || !TADM.draft) return;
  const value = el.value.trim() === '' ? null : +el.value;
  if (el.dataset.to === 'limit') TADM.draft.repair_limit = value;
  else TADM.draft.systems[el.dataset.k][el.dataset.to] = el.dataset.to === 'age' ? value : el.value;
  TADM.dirty = true;
  const save = document.querySelector('[data-act=tosave]'),
    pill = document.getElementById('tadmDirty');
  if (save) save.disabled = false;
  if (pill) pill.hidden = false;
});
Object.assign(ACT, {
  toper: b => {
    TADM.draft.limit_per = b.dataset.v;
    TADM.dirty = true;
    renderAdmin();
  },
  tosave: () => admTurnoverSave(false),
  toreset: () => {
    if (
      window.confirm(
        ADM.scope === 'platform'
          ? 'Restore the standard rules for every company without its own?'
          : "Restore the standard rules? Your company's own rules are removed."
      )
    )
      admTurnoverSave(true);
  },
  toreload: () => {
    TADM.msg = '';
    admTurnoverLoad();
    renderAdmin();
  },
});
