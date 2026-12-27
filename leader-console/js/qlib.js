/* ---------- Question library (Settings, upgrade 31) ----------
   Managers and admins hide built-in questions and add the company's own wording. Every added question is checked
   against the six rules as it is typed, again by the database's shape checks when saved, and again on every phone
   when it loads. Must-asks are fixed and are not in the library. Signed out (demo), the library is kept in this
   browser only. */
const QL = {
  lib: null,
  stage: 'frame',
  track: 'all',
  busy: false,
  msg: '',
  dirty: false,
  draft: { text: '', stage: 'frame', topic: 'general', rung: '', track: 'both', fit: [] },
};
const QL_KEY = 'whcoach_qlib';
const QL_STAGE_LABEL = {
  frame: 'Open the visit',
  situation: 'Home facts',
  ladder: 'The ladder',
  uncover: 'Uncover',
  outcome: 'Outcome',
  qualify: 'Qualify',
  summary: 'Summary',
  inspect: 'Inspection',
  reframe: 'Reframe',
  present: 'Present options',
  commit: 'Commit',
  turnover: 'Turnover',
  objection: 'Objections',
  followup: 'Follow-up calls',
};
const QL_RUNG_LABEL = { facts: 'Facts', effect: 'Effect', future: 'Future', fix: 'Fix' };
const QL_BUYERS = ['driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged'];
function qlCan() {
  return !signedIn() || ['manager', 'admin'].includes((Backend.me() || {}).role);
}
function qlLoad() {
  if (QL.lib) return QL.lib;
  let lib = null;
  if (signedIn()) lib = ((Backend.me() || {}).tenant || {}).question_library || {};
  else {
    try {
      lib = JSON.parse(localStorage.getItem(QL_KEY) || 'null');
    } catch (e) {}
  }
  lib = lib || {};
  QL.lib = {
    hidden: Array.isArray(lib.hidden) ? lib.hidden.slice() : [],
    added: Array.isArray(lib.added) ? lib.added.map(x => Object.assign({}, x)) : [],
    learn: lib.learn !== false,
  };
  if (!signedIn()) Questions.applyLibrary(QL.lib);
  return QL.lib;
}
function qlNextId() {
  let n = 1;
  const ids = new Set(QL.lib.added.map(x => x.id));
  while (ids.has('co.' + n)) n++;
  return 'co.' + n;
}
function qlCheckDraft() {
  const d = QL.draft;
  if (!d.text.trim())
    return { ok: false, reason: 'Write the question. {quote} and {person} fill in with their own words.' };
  const c = Questions.libCheck({ text: d.text, stage: d.stage, topic: d.topic, rung: d.rung || null, track: d.track });
  if (!c.ok) return c;
  const t = d.text.trim().toLowerCase();
  if (Questions.library().some(q => q.text.toLowerCase() === t))
    return { ok: false, reason: 'That question is already in the library.' };
  return { ok: true };
}
/** What the question opened on this company's calls (the learning loop, upgrade 33). */
function qlYieldHTML(q) {
  const y = Questions.yieldOf && Questions.yieldOf(q.id);
  if (!y) return '';
  const b = Questions.yieldBonus(q.id, null);
  return ` · <span class="ql-yield${b > 0 ? ' up' : b < 0 ? ' down' : ''}" title="Answers with something in them: a vivid word, a number, a person, a past event, a worry">opened ${y.opened} of ${y.n} answers (${y.rate}%)${b > 0 ? ' · working, asked more' : b < 0 ? ' · rarely opens, asked less' : y.counts ? '' : ' · learning'}</span>`;
}
function qlRowHTML(q, hidden, can) {
  const meta = [
    q.topic !== 'general' && q.topic !== 'any' ? q.topic : '',
    q.rung ? QL_RUNG_LABEL[q.rung === 'tie' ? 'fix' : q.rung] : '',
    q.track === 'both' ? 'sales and tech' : q.track,
    (q.fit || []).join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="ql-row${hidden ? ' off' : ''}" data-id="${esc(q.id)}"><div><div>${esc(q.text)}${q.company ? ' <span class="pill pass">Yours</span>' : ''}</div><small class="muted">${esc(meta)}${qlYieldHTML(q)}</small></div>
    ${can ? (q.company ? `<button class="btn" data-act="qldel" data-id="${esc(q.id)}">Remove</button>` : `<button class="btn" data-act="qlhide" data-id="${esc(q.id)}">${hidden ? 'Use it' : 'Hide'}</button>`) : ''}</div>`;
}
function qlibHTML() {
  if (!window.Questions || !Questions.libCheck) return '';
  const lib = qlLoad(),
    can = qlCan(),
    hid = new Set(lib.hidden);
  const added = lib.added.filter(x => !x.set).map(x => Object.assign({ tags: ['company'], fit: [], company: true }, x));
  const all = Questions.QE_LIBRARY.concat(added);
  const inTrack = q => QL.track === 'all' || q.track === 'both' || q.track === QL.track;
  const stages = Object.keys(QL_STAGE_LABEL).filter(s => all.some(q => q.stage === s));
  const rows = all.filter(q => q.stage === QL.stage && inTrack(q));
  const d = QL.draft,
    chk = qlCheckDraft();
  const opt = (v, cur, label) =>
    `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
  return `${qwReviewHTML()}${qwExpertHTML()}<div class="card" id="qlCard" style="display:grid;gap:10px;grid-column:1/-1"><div class="rec-top"><h3>Question library for other templates</h3>
      <span class="pill plain" id="qlCount">${Questions.QE_LIBRARY.length - hid.size} built-in in use · ${hid.size} hidden · ${added.length} yours</span></div>
    <div class="tip">The questions the Question coach picks from on templates other than The Expert in the Room, by stage of the visit. Hide any that don't sound like your company, and add your own wording. Each question you add is checked against the six rules (open, one at a time, neutral, short, no telling, no early budget talk) before it can be saved. The must-asks stay on every visit.${signedIn() ? '' : ' Demo mode: changes stay in this browser.'}</div>
    ${qlLearnHTML(lib, can)}
    <div class="ql-stages">${stages
      .map(s => {
        const n = all.filter(q => q.stage === s && inTrack(q)).length;
        return `<button class="chip${s === QL.stage ? ' on' : ''}" data-act="qlstage" data-s="${s}">${esc(QL_STAGE_LABEL[s])} <small>${n}</small></button>`;
      })
      .join('')}
      <select class="input" id="qlTrack" style="width:auto">${opt('all', QL.track, 'Sales and tech')}${opt('sales', QL.track, 'Sales only')}${opt('tech', QL.track, 'Tech only')}</select></div>
    <div class="ql-list" id="qlList">${rows.map(q => qlRowHTML(q, hid.has(q.id), can)).join('') || '<div class="tip">No questions for this stage yet.</div>'}</div>
    ${
      can
        ? `<div class="ql-add"><h3 style="font-size:var(--fs-l)">Add a question</h3>
      <input class="input" id="qlText" maxlength="160" placeholder="Example: What does a hot afternoon look like for {person}?" value="${esc(d.text)}">
      <div class="ql-sel"><select class="input" id="qlStage">${Object.keys(QL_STAGE_LABEL)
        .map(s => opt(s, d.stage, QL_STAGE_LABEL[s]))
        .join('')}</select>
        <select class="input" id="qlTopic">${Questions.QE_LIB_TOPICS.map(t => opt(t, d.topic, t === 'general' ? 'Any topic' : t === 'any' ? 'Whatever they bring up' : t)).join('')}</select>
        <select class="input" id="qlRung">${opt('', d.rung, 'No ladder rung')}${Object.keys(QL_RUNG_LABEL)
          .map(r => opt(r, d.rung, 'Rung: ' + QL_RUNG_LABEL[r]))
          .join('')}</select>
        <select class="input" id="qlTrk">${opt('both', d.track, 'Sales and tech')}${opt('sales', d.track, 'Sales')}${opt('tech', d.track, 'Tech')}</select></div>
      <div class="ql-fit"><span class="muted">Best for:</span>${QL_BUYERS.map(b => `<label><input type="checkbox" class="qlFit" value="${b}"${d.fit.includes(b) ? ' checked' : ''}> ${esc((Questions.QE_BUYERS[b] || {}).name || b)}</label>`).join('')}<span class="muted">(none = any buyer)</span></div>
      <div class="tip" id="qlCheck" style="color:${chk.ok ? 'var(--pass)' : 'var(--muted)'}">${chk.ok ? 'Passes the six rules.' : esc(chk.reason)}</div>
      <div><button class="btn" data-act="qladd" id="qlAddBtn" ${chk.ok ? '' : 'disabled'}>Add to the library</button></div></div>`
        : '<div class="tip">Only managers and admins change the library.</div>'
    }
    ${QL.msg ? `<div class="tip" id="qlMsg">${esc(QL.msg)}</div>` : ''}
    ${can && QL.dirty ? `<div style="display:flex;gap:8px"><button class="btn primary" data-act="qlsave" ${QL.busy ? 'disabled' : ''}>Save the library</button><button class="btn" data-act="qlundo">Discard changes</button></div>` : ''}</div>`;
}
function qlLearnHTML(lib, can) {
  const Y = window.QYIELD,
    calls = (Y && Y.calls) || 0,
    qs = (Y && Y.questions) || {};
  let n = 0,
    o = 0;
  for (const k in qs) {
    n += qs[k].n;
    o += qs[k].opened;
  }
  const what = !signedIn()
    ? 'Once calls are recorded, the coach learns which questions open your homeowners up.'
    : !calls
      ? 'No scored calls yet. The coach starts learning from your first recorded calls.'
      : `Learning from ${calls} call${calls > 1 ? 's' : ''}: ${n} answers to library questions, ${Math.round((100 * o) / n)}% opened something. A question needs 8 answers before it moves.`;
  return `<div class="ql-learn" id="qlLearn"><label><input type="checkbox" id="qlLearnOn" ${lib.learn !== false ? 'checked' : ''} ${can ? '' : 'disabled'}> <b>Learn from our calls</b></label>
    <div class="tip">${esc(what)} Questions that open more than your average are suggested more, ones that rarely do are suggested less. The six rules and the must-asks never change.</div></div>`;
}
function qlRender() {
  if (V.view === 'settings' || V.view === 'admin') {
    const y = window.scrollY;
    renderSettings();
    window.scrollTo(0, y);
  }
}
function qlRefreshCheck() {
  const c = qlCheckDraft(),
    el = $('#qlCheck'),
    b = $('#qlAddBtn');
  if (el) {
    el.textContent = c.ok ? 'Passes the six rules.' : c.reason;
    el.style.color = c.ok ? 'var(--pass)' : 'var(--muted)';
  }
  if (b) b.disabled = !c.ok;
}
document.addEventListener('input', e => {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === 'qlText') {
    QL.draft.text = t.value;
    qlRefreshCheck();
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (!t) return;
  const map = { qlStage: 'stage', qlTopic: 'topic', qlRung: 'rung', qlTrk: 'track' };
  if (map[t.id]) {
    QL.draft[map[t.id]] = t.value;
    qlRefreshCheck();
  } else if (t.classList && t.classList.contains('qlFit')) {
    QL.draft.fit = [...document.querySelectorAll('.qlFit:checked')].map(x => x.value);
  } else if (t.id === 'qlTrack') {
    QL.track = t.value;
    qlRender();
  } else if (t.id === 'qlLearnOn') {
    QL.lib.learn = t.checked;
    QL.dirty = true;
    QL.msg = '';
    qlRender();
  }
});
Object.assign(ACT, {
  qlstage: a => {
    QL.stage = a.dataset.s;
    qlRender();
  },
  qlhide: a => {
    const id = a.dataset.id,
      h = QL.lib.hidden;
    const i = h.indexOf(id);
    if (i >= 0) h.splice(i, 1);
    else h.push(id);
    QL.dirty = true;
    QL.msg = '';
    qlRender();
  },
  qldel: a => {
    QL.lib.added = QL.lib.added.filter(x => x.id !== a.dataset.id);
    QL.dirty = true;
    QL.msg = '';
    qlRender();
  },
  qladd: () => {
    const c = qlCheckDraft();
    if (!c.ok) {
      QL.msg = c.reason;
      return qlRender();
    }
    const d = QL.draft;
    QL.lib.added.push({
      id: qlNextId(),
      stage: d.stage,
      topic: d.topic,
      rung: d.rung || null,
      track: d.track,
      text: d.text.replace(/\s+/g, ' ').trim(),
      fit: d.fit.slice(),
    });
    QL.stage = d.stage;
    QL.draft = Object.assign({}, d, { text: '' });
    QL.dirty = true;
    QL.msg = 'Added. Save the library to send it to the phones.';
    qlRender();
  },
  qlundo: () => {
    QL.lib = null;
    QL.dirty = false;
    QL.msg = '';
    qlRender();
  },
  qlsave: async () => {
    const lib = {
      learn: QL.lib.learn !== false,
      hidden: QL.lib.hidden.slice(),
      added: QL.lib.added.map(x => ({
        id: x.id,
        stage: x.stage,
        topic: x.topic,
        rung: x.rung || null,
        track: x.track,
        text: x.text,
        fit: x.fit || [],
        ...(x.set ? { set: x.set, source: x.source, added_at: x.added_at } : {}), // The Expert in the Room (js/qwritten.js)
      })),
    };
    if (!signedIn()) {
      try {
        localStorage.setItem(QL_KEY, JSON.stringify(lib));
      } catch (e) {}
      Questions.applyLibrary(lib);
      QL.dirty = false;
      QL.msg = 'Saved in this browser.';
      return qlRender();
    }
    QL.busy = true;
    qlRender();
    let data = null,
      error = null;
    try {
      ({ data, error } = await Backend.db().rpc('set_question_library', { p_lib: lib }));
    } catch (e) {
      error = e;
    }
    QL.busy = false;
    if (error) QL.msg = error.message || String(error);
    else {
      const me = Backend.me();
      if (me && me.tenant) me.tenant.question_library = data;
      const r = Questions.applyLibrary(data || lib);
      if (window.QYIELD) {
        QYIELD.on = (data || lib).learn !== false;
        Questions.applyYield(QYIELD);
      }
      QL.lib = null;
      QL.dirty = false;
      QL.msg = `Saved. Phones pick it up the next time they sign in or open the app.${r.rejected.length ? ` ${r.rejected.length} question${r.rejected.length > 1 ? 's' : ''} failed the six rules and will be skipped.` : ''}`;
    }
    qlRender();
  },
});
