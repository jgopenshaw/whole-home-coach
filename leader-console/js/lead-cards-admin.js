/* =========================================================
   Admin › Lead cards (0.50.0): why homeowners call. The cards and what they set are in js/lead-cards.js; the look and
   the two levels (this company, platform defaults) are the Admin console's (js/admin.js).
   ========================================================= */
const LADM = {
  loaded: false,
  remote: { company: null, platform: null },
  draft: null,
  edit: '', // the id of the card that is open
  before: null, // the cards as they were when it was opened, for Cancel
  dirty: false,
  busy: false,
  msg: '',
};
const LADM_DEMO = { company: 'whcoach_admin_leads_company', platform: 'whcoach_admin_leads_platform' };

/* ---------- loading and saving ---------- */
function admLeadsStart() {
  const r = LADM.remote,
    from = r[ADM.scope] || (ADM.scope === 'company' ? r.platform : null);
  Object.assign(LADM, { draft: LeadCards.clone(LeadCards.norm(from)), edit: '', before: null, dirty: false, msg: '' });
}
async function admLeadsLoad() {
  LADM.loaded = true;
  let error = null;
  if (!signedIn())
    LADM.remote = {
      company: Services.store.get(LADM_DEMO.company, null),
      platform: Services.store.get(LADM_DEMO.platform, null),
    };
  else {
    const r = await Backend.db()
      .rpc('lead_cards')
      .then(
        x => x,
        e => ({ error: e })
      );
    if (r && r.data) LADM.remote = { company: r.data.company || null, platform: r.data.platform || null };
    else error = (r && r.error && r.error.message) || 'no answer from the server';
  }
  // never show (or save over) cards that could not be read
  if (error) Object.assign(LADM, { draft: null, msg: 'The lead cards could not be loaded: ' + error });
  else admLeadsStart();
  if (V.view === 'admin' && ADM.tab === 'leads') renderAdmin();
}
/** What is wrong with the draft in plain words, or ''. */
function admLeadsProblem(d) {
  const need = { name: 'a name', say: 'the words for their reason', ask: 'a first question', bridge: 'a bridge' };
  for (const c of d.cards)
    for (const k of Object.keys(need))
      if (!c[k].trim()) return `${c.name.trim() || 'A card with no name'}: add ${need[k]}.`;
  return d.cards.some(c => c.on) ? '' : 'Keep at least one lead card on.';
}
async function admLeadsSave(reset) {
  const scope = ADM.scope,
    problem = reset ? '' : admLeadsProblem(LADM.draft);
  if (problem) {
    LADM.msg = 'Not saved. ' + problem;
    renderAdmin();
    return;
  }
  const doc = reset ? null : LeadCards.norm(LADM.draft);
  LADM.busy = true;
  renderAdmin();
  let data = doc,
    error = null;
  if (!signedIn()) Services.store.set(LADM_DEMO[scope], doc);
  else
    try {
      ({ data, error } =
        scope === 'platform'
          ? await Backend.db().rpc('set_platform_default', { p_key: 'lead_cards', p_value: doc })
          : await Backend.db().rpc('set_lead_cards', { p_cards: doc }));
    } catch (e) {
      error = e;
    }
  LADM.busy = false;
  if (error) {
    LADM.msg = 'Not saved: ' + (error.message || error);
    renderAdmin();
    return;
  }
  LADM.remote[scope] = data || null;
  if (signedIn()) LeadCards.useRemote(LADM.remote);
  else LeadCards.useLocal(LADM.remote.company || LADM.remote.platform || null);
  LeadCards.send();
  admLeadsStart();
  LADM.msg =
    (reset ? 'Standard cards restored. ' : 'Published. ') +
    (signedIn()
      ? 'iPads on your pod code use them now, the others the next time the app opens.'
      : 'Sent to demo phones on your pod code.');
  renderAdmin();
}

/* ---------- rendering ---------- */
const ladmDis = () => (admCanEdit() ? '' : 'disabled');
const ladmMove = (act, id, label) =>
  admCanEdit()
    ? `<span class="bu-move"><button type="button" class="btn" data-act="${act}" data-id="${id}" data-d="-1" aria-label="Move ${esc(label)} up">↑</button><button type="button" class="btn" data-act="${act}" data-id="${id}" data-d="1" aria-label="Move ${esc(label)} down">↓</button></span>`
    : '';
function admLeadsHTML() {
  if (!LADM.loaded) admLeadsLoad();
  const d = LADM.draft;
  if (!d)
    return `<div class="card"><div class="tip">${LADM.msg ? esc(LADM.msg) : 'Loading…'}</div>${LADM.msg ? '<button type="button" class="btn" data-act="ldreload">Try again</button>' : ''}</div>`;
  const open = d.cards.find(c => c.id === LADM.edit);
  if (open) return ladmEditHTML(open);
  const own = LADM.remote[ADM.scope],
    can = admCanEdit(),
    whose = own
      ? ADM.scope === 'platform'
        ? 'Every company without its own cards uses these.'
        : 'Your company uses its own cards.'
      : ADM.scope === 'platform'
        ? 'Every company without its own cards uses the standard ones.'
        : 'You are using the standard cards. Your first save makes your own copy.';
  return `<div class="co-wrap"><div class="card co-card"><div class="tip">Why homeowners call you. Your team picks one in step 1, and it sets the first question, the bridge, the order of the trades and what to check first. ${whose}</div>
    <div>${d.cards
      .map(
        c =>
          `<div class="bu-row ${c.on ? '' : 'off'}"><div class="bu-name"><b>${esc(c.name)}</b><small>${esc(c.ask)}</small></div><span class="pill ${c.on ? 'pass' : 'plain'}">${c.on ? 'On' : 'Off'}</span>${ladmMove('ldmove', c.id, c.name)}${can ? `<button type="button" class="btn" data-act="ldedit" data-id="${c.id}" aria-label="Change ${esc(c.name)}">Change</button>` : ''}</div>`
      )
      .join('')}</div></div>
    <div class="bu-acts">${
      can
        ? `<button type="button" class="btn primary" data-act="ldsave" ${LADM.busy || !LADM.dirty ? 'disabled' : ''}>Save and publish</button><button type="button" class="btn" data-act="ldadd" ${d.cards.length >= LeadCards.MAX ? 'disabled' : ''}>Add a lead card</button>${own ? '<button type="button" class="btn ghost" data-act="ldreset">Restore the standard cards</button>' : ''}`
        : '<span class="tip">Managers and admins can change these.</span>'
    }${LADM.msg ? `<span class="tip" id="ldMsg" role="status">${esc(LADM.msg)}</span>` : ''}</div></div>`;
}
function ladmEditHTML(c) {
  const input = (k, label, help = '') =>
    `<label class="co-f wide"><span class="co-l">${label}</span>${help ? `<span class="co-help">${help}</span>` : ''}<input class="input" data-ld="${k}" maxlength="${LeadCards.LEN[k]}" value="${esc(c[k])}" ${ladmDis()}></label>`;
  const jobs = Bundles.get().projects.filter(p => p.base || p.id === c.base);
  return `<div class="card co-card" style="max-width:760px" id="ldEdit"><h3>${esc(c.name)}</h3>
    ${input('name', 'Name on the button')}
    ${input('say', 'Their reason, as your team says it', 'Fits in “First I’ll take care of …”, like “the duct cleaning”.')}
    ${input('ask', 'First question')}
    ${input('behind', 'What’s often behind it')}
    ${input('bridge', 'Bridge to the whole home')}
    <label class="co-f wide"><span class="co-l">Base job in the bundle</span><select class="select input" data-ld="base" ${ladmDis()}><option value="">None: the salesperson picks it on the visit</option>${jobs.map(p => `<option value="${esc(p.id)}" ${p.id === c.base ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <div class="co-f"><span class="co-l">Check first</span><span class="co-help">Tap the areas in the order to check them. The first one is their reason for calling.</span><div class="chips" role="group" aria-label="Check first">${Object.entries(
      LEAD_AREAS
    )
      .map(([a, name]) => {
        const at = c.first.indexOf(a);
        return `<button type="button" class="${at < 0 ? '' : 'on'}" aria-pressed="${at >= 0}" data-act="ldfirst" data-id="${a}">${at < 0 ? '' : at + 1 + '. '}${esc(name)}</button>`;
      })
      .join('')}</div></div>
    ${c.then.length ? `<div class="co-f"><span class="co-l">Then the other trades, in this order</span><div>${c.then.map((a, i) => `<div class="bu-row"><span class="bu-name">${i + 1}. ${esc(LEAD_AREAS[a])}</span>${ladmMove('ldthen', a, LEAD_AREAS[a])}</div>`).join('')}</div></div>` : ''}
    <div class="bu-acts"><button type="button" class="btn primary" data-act="lddone">Done</button><button type="button" class="btn" data-act="ldcancel">Cancel</button><button type="button" class="btn" data-act="ldon">${c.on ? 'Switch off' : 'Switch on'}</button><button type="button" class="btn ghost danger" data-act="ldremove">Remove</button></div>
    ${LADM.msg ? `<span class="tip" id="ldMsg" role="status">${esc(LADM.msg)}</span>` : ''}</div>`;
}

/* ---------- events ---------- */
const ladmCard = () => LADM.draft && LADM.draft.cards.find(c => c.id === LADM.edit);
function ladmTouched() {
  LADM.dirty = true;
  LADM.msg = '';
}
function ladmOpen(id) {
  LADM.before = { draft: LeadCards.clone(LADM.draft), dirty: LADM.dirty };
  LADM.edit = id;
  LADM.msg = '';
}
/** Swaps an item with its neighbor. */
function ladmSwap(l, i, d) {
  if (i < 0 || !(i + d in l)) return;
  [l[i], l[i + d]] = [l[i + d], l[i]];
  ladmTouched();
  renderAdmin();
}
const ladmType = e => {
  const el = e.target.closest && e.target.closest('[data-ld]'),
    c = el && ladmCard();
  if (!c) return;
  c[el.dataset.ld] = el.value;
  ladmTouched();
};
document.addEventListener('input', ladmType);
document.addEventListener('change', ladmType);
Object.assign(ACT, {
  ldedit: b => {
    ladmOpen(b.dataset.id);
    renderAdmin();
  },
  ldmove: b => {
    const l = LADM.draft.cards;
    ladmSwap(
      l,
      l.findIndex(c => c.id === b.dataset.id),
      +b.dataset.d
    );
  },
  ldthen: b => {
    const l = ladmCard().then;
    ladmSwap(l, l.indexOf(b.dataset.id), +b.dataset.d);
  },
  ldfirst: b => {
    const c = ladmCard(),
      a = b.dataset.id;
    if (!c || !admCanEdit()) return;
    if (!c.first.includes(a)) {
      c.first.push(a);
      c.then = c.then.filter(x => x !== a);
    } else if (c.first.length > 1) {
      c.first = c.first.filter(x => x !== a);
      c.then.unshift(a);
    } else return toast('Keep one area to start with');
    ladmTouched();
    renderAdmin();
  },
  ldon: () => {
    const c = ladmCard();
    c.on = !c.on;
    ladmTouched();
    renderAdmin();
  },
  ldremove: () => {
    LADM.draft.cards = LADM.draft.cards.filter(c => c.id !== LADM.edit);
    LADM.edit = '';
    ladmTouched();
    renderAdmin();
  },
  lddone: () => {
    const problem = admLeadsProblem({ cards: [Object.assign({}, ladmCard(), { on: true })] });
    if (problem) LADM.msg = problem;
    else {
      LADM.edit = '';
      LADM.msg = LADM.dirty ? 'Not published yet.' : '';
    }
    renderAdmin();
  },
  ldcancel: () => {
    Object.assign(LADM, LADM.before, { edit: '', before: null, msg: '' });
    renderAdmin();
  },
  ldadd: () => {
    const id = 'l_' + Math.random().toString(36).slice(2, 9);
    ladmOpen(id);
    LADM.draft.cards.push(
      Object.assign(LeadCards.norm({ cards: [{ id, name: 'New lead card', first: ['hvac'] }] }).cards[0], {
        name: '',
        say: '',
      })
    );
    ladmTouched();
    renderAdmin();
  },
  ldsave: () => admLeadsSave(false),
  ldreset: () => {
    if (window.confirm('Restore the standard lead cards? Your own cards are removed.')) admLeadsSave(true);
  },
  ldreload: () => {
    LADM.msg = '';
    admLeadsLoad();
    renderAdmin();
  },
});
