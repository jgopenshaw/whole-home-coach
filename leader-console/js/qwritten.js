/* ---------- Questions the coach wrote, and The Expert in the Room's questions (Admin > Question library, 0.46.0) ----------
   Two cards above the general library:
   1. Written by the coach (managers and admins): questions the AI wrote and reps asked, with the homeowner's words
      already taken out (js/questions-written.js). Add to library, Change wording, or Not this one. Nothing is added by
      itself, and the list never says which rep or visit.
   2. The Expert in the Room: the template's own questions by step, read only, with the company's beside them.
   Signed in, the database keeps it all (review_engine_questions and friends). Demo: one sample, kept in this browser. */
const QW = {
  data: null, // {outside_ai, questions: [{key, text, stage, rung, topic, visits, opened}]}
  loading: false,
  error: '',
  busy: false,
  edit: null, // {key, text} while changing a wording
  done: null, // the last thing done: {title, text, undo: the removed question}
  step: 'discovery',
  open: null, // the group open in the step
};
const QW_KEY = 'whcoach_qwritten';
const QW_SAMPLE = {
  key: 'sample',
  text: 'What does bedtime look like for {{person}} on the hottest nights?',
  stage: 'ladder',
  rung: 'effect',
  topic: 'comfort',
  visits: 3,
  opened: 3,
};
const QW_STEPS = [
  ['arrive', '2 Arrive'],
  ['introduction', '3 Introduction'],
  ['contract', '4 Contract'],
  ['discovery', '5 Discovery'],
  ['findings', '7 Findings'],
  ['options', '8 Options'],
  ['checkin', '9 Check in'],
  ['close', '10 Close'],
  ['objections', '11 Objections'],
];
const QW_PART = {
  why_us: 'Why us',
  price_guard: 'They bring up price',
  bids: 'Other bids',
  must: 'Must-asks',
  ladder: 'The ladder',
  dig: 'Dig on "fine"',
  lived: 'Time in the home',
  buyer: 'How they like to hear it',
  confirm: 'Play it back',
  missing: 'Someone is missing',
  company_no: 'The company is not a yes yet',
  solution_no: 'The solution is not a yes yet',
  back: 'Back to the agreement',
  think: 'They want to think about it',
  mostly_there: 'Mostly there',
  spouse: 'Someone else decides',
  office: 'The office call',
};
const qwTitle = part =>
  QW_PART[part] || part.charAt(0).toUpperCase() + part.slice(1).replace(/_/g, ' ').replace('priorities', 'Priorities');

/** A question with its blanks shown as what goes there. */
function qwText(text) {
  return esc(text).replace(
    /\{\{(\w+)\}\}|\{season\}/g,
    (m, k) => `<span class="qw-slot">${esc(k ? Questions.SLOT_LABEL[k] || k.replace(/_/g, ' ') : 'this summer')}</span>`
  );
}
const qwPlace = q => ['Discovery', qwTitle(q.stage), QL_RUNG_LABEL[q.rung]].filter(Boolean).join(' · ');

/* ---- loading and saving ---- */
function qwDemoChoices() {
  try {
    return JSON.parse(localStorage.getItem(QW_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}
/** Load the review list when it is not here yet. The screen draws again when it arrives. */
async function qwLoad() {
  if (QW.data || QW.loading || QW.error || !qlCan()) return;
  if (!signedIn()) {
    QW.data = { outside_ai: true, questions: qwDemoChoices().sample ? [] : [QW_SAMPLE] };
    return;
  }
  QW.loading = true;
  const { data, error } = await qwRpc('review_engine_questions');
  QW.loading = false;
  if (error || !data) QW.error = 'The list did not load. Check your connection.';
  else QW.data = data;
  qlRender();
}
async function qwRpc(fn, args) {
  try {
    return await Backend.db().rpc(fn, args || {});
  } catch (error) {
    return { data: null, error };
  }
}
/** Use the library just saved. Changes to the general library that are not saved yet stay as they are. */
function qwUseLibrary(lib) {
  if (signedIn()) Backend.me().tenant.question_library = lib;
  else
    try {
      localStorage.setItem(QL_KEY, JSON.stringify(lib));
    } catch (e) {}
  if (QL.dirty) QL.lib.added = QL.lib.added.filter(x => !x.set).concat((lib.added || []).filter(x => x.set));
  else QL.lib = null;
  Questions.applyLibrary(lib);
}
function qwSavedLibrary() {
  if (signedIn()) return Backend.me().tenant.question_library || {};
  try {
    return JSON.parse(localStorage.getItem(QL_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}
/** Add one from the list, in this wording. */
async function qwAdd(key, text) {
  const q = QW.data.questions.find(x => x.key === key);
  if (!q || QW.busy) return;
  const x = { text: text.replace(/\s+/g, ' ').trim(), stage: q.stage, rung: q.rung || null };
  x.topic = Questions.writtenTopic(x);
  await qwDo(async () => {
    if (signedIn()) return qwRpc('add_engine_question', { p_key: key, p_text: x.text, p_topic: x.topic });
    const lib = qwSavedLibrary();
    const row = {
      id: 'co.e1',
      set: 'discovery',
      source: 'engine',
      track: 'sales',
      fit: [],
      added_at: new Date().toISOString(),
    };
    localStorage.setItem(QW_KEY, JSON.stringify({ sample: 'added' }));
    return { data: Object.assign({}, lib, { added: (lib.added || []).concat(Object.assign(row, x)) }) };
  }, key);
  if (QW.error) return qlRender();
  QW.step = 'discovery';
  QW.open = qwGroupKey(Object.assign({ part: q.stage }, q));
  QW.done = { title: 'Added.', text: 'Phones pick it up the next time they open the app.' };
  qlRender();
}
/** Run one save: the buttons rest while it runs, and a failure leaves everything as it was. */
async function qwDo(save, key) {
  QW.busy = true;
  QW.done = null;
  QW.error = '';
  qlRender();
  const { data, error } = await save();
  QW.busy = false;
  if (error) {
    QW.error = error.message || String(error);
    return;
  }
  if (data) qwUseLibrary(data);
  if (key) {
    QW.data.questions = QW.data.questions.filter(x => x.key !== key);
    QW.edit = null;
  }
}
const qwSaveLibrary = lib =>
  signedIn() ? qwRpc('set_question_library', { p_lib: lib }) : Promise.resolve({ data: lib });

/* ---- the review list ---- */
function qwReviewHTML() {
  if (!qlCan()) return '';
  qwLoad();
  const d = QW.data,
    list = (d && d.questions) || [];
  const off = d && d.outside_ai === false;
  const intro = off
    ? 'Outside AI is off for your company, so the coach doesn’t write questions. It uses the template’s questions and yours.'
    : list.length
      ? 'Questions the AI wrote and your reps asked. Add the ones worth keeping.'
      : d
        ? 'Nothing to review. Questions show up here after your reps ask one the AI wrote.'
        : QW.error
          ? ''
          : 'Loading…';
  const editing = QW.edit && list.find(q => q.key === QW.edit.key);
  return `<div class="card qw" id="qwCard"><div class="qw-h"><h3>${editing ? 'Change wording' : 'Written by the coach'}</h3>${signedIn() || !list.length ? '' : '<span class="pill plain">Sample</span>'}</div>
    ${intro && !editing ? `<div class="tip">${intro}</div>` : ''}
    ${QW.error ? `<div class="qw-err" role="alert">${esc(QW.error)} <button class="btn" data-act="qwretry">Try again</button></div>` : ''}
    ${editing ? qwEditHTML(editing) : list.length ? `<ol class="qw-list" id="qwList">${list.map(qwRowHTML).join('')}</ol>` : ''}</div>`;
}
function qwRowHTML(q) {
  const near = Questions.closest(q),
    rest = QW.busy ? 'disabled' : '';
  return `<li data-key="${esc(q.key)}"><p class="qw-q">${qwText(q.text)}</p>
    <p class="tip">${esc(qwPlace(q))}<br>Asked on ${q.visits} visit${q.visits === 1 ? '' : 's'}. The homeowner opened up on ${q.opened}.</p>
    ${near ? `<p class="tip"><b>Closest one you have:</b> ${qwText(near.text)}</p>` : ''}
    <div class="qw-acts"><button class="btn primary" data-act="qwadd" data-key="${esc(q.key)}" ${rest}>Add to library</button>
      <button class="btn" data-act="qwedit" data-key="${esc(q.key)}" ${rest}>Change wording</button>
      <button class="btn" data-act="qwno" data-key="${esc(q.key)}" ${rest}>Not this one</button></div></li>`;
}

/* ---- change wording: blanks show as [their words] ---- */
const qwToBox = text => text.replace(/\{\{(\w+)\}\}/g, (m, k) => `[${Questions.SLOT_LABEL[k] || k}]`);
const qwFromBox = text =>
  Object.keys(Questions.SLOT_LABEL).reduce(
    (t, k) => t.replace(new RegExp(`\\[\\s*${Questions.SLOT_LABEL[k]}\\s*\\]`, 'gi'), `{{${k}}}`),
    String(text)
  );
function qwCheck() {
  const q = QW.data.questions.find(x => x.key === QW.edit.key),
    text = qwFromBox(QW.edit.text);
  const c = Questions.libCheck({ set: 'discovery', stage: q.stage, rung: q.rung, topic: 'any', track: 'sales', text });
  if (!c.ok) return c;
  const same = t => t.trim().toLowerCase() === text.trim().toLowerCase();
  return Questions.QE_EXPERT.concat(Questions.expertAdded()).some(x => same(x.text))
    ? { ok: false, reason: 'You already have that question.' }
    : c;
}
const qwPreview = () =>
  QW.edit.text.trim() ? `“${esc(Questions.exampleFill(qwFromBox(QW.edit.text)).replace(/"([^"]*)"/g, '‘$1’'))}”` : '';
function qwEditHTML(q) {
  const c = qwCheck();
  return `<div class="qw-edit"><label for="qwText">Question</label>
      <textarea class="textarea" id="qwText" rows="3" maxlength="220" aria-describedby="qwCheck">${esc(QW.edit.text)}</textarea>
      <div class="tip">Put in the homeowner’s own:</div>
      <div class="qw-acts">${[
        ['quote', 'Words'],
        ['person', 'Person'],
        ['room', 'Room'],
      ]
        .map(([k, l]) => `<button class="btn" type="button" data-act="qwput" data-k="${k}">${l}</button>`)
        .join('')}</div>
      <p class="qw-check${c.ok ? ' ok' : ''}" id="qwCheck" role="status">${c.ok ? 'Passes the six rules.' : esc(c.reason)}</p>
      <div class="qw-say"><b>How it could sound (example)</b><p id="qwPreview">${qwPreview()}</p></div>
      <div><div class="tip"><b>Where it is used</b></div>${esc(qwPlace(q))}</div>
      <div class="qw-acts"><button class="btn primary" id="qwSave" data-act="qwsave" ${c.ok && !QW.busy ? '' : 'disabled'}>Add to library</button>
        <button class="btn" data-act="qwcancel">Cancel</button></div></div>`;
}
function qwRefreshEdit() {
  const c = qwCheck(),
    el = $('#qwCheck');
  if (!el) return;
  el.textContent = c.ok ? 'Passes the six rules.' : c.reason;
  el.classList.toggle('ok', c.ok);
  $('#qwPreview').innerHTML = qwPreview();
  $('#qwSave').disabled = !c.ok || QW.busy;
}

/* ---- The Expert in the Room's questions, by step ---- */
const qwGroupKey = q => (q.part === 'ladder' ? 'ladder ' + (q.rung || '') : q.part);
function qwExpertHTML() {
  if (!Questions.expertAdded) return '';
  const lib = qlLoad(),
    can = qlCan();
  const own = lib.added.filter(x => x.set).map(x => Object.assign({ part: x.stage, company: true }, x));
  const rows = own.concat(Questions.QE_EXPERT).filter(q => q.set === QW.step);
  const groups = new Map();
  for (const q of Questions.QE_EXPERT.filter(x => x.set === QW.step)) groups.set(qwGroupKey(q), []);
  for (const q of rows) groups.get(qwGroupKey(q)).push(q);
  const open = groups.has(QW.open) ? QW.open : [...groups.keys()][0];
  return `${qwDoneHTML()}<div class="card qw" id="qwExpert"><h3>The Expert in the Room</h3>
    <div class="tip">The template’s own questions, by step, with yours beside them.</div>
    <div class="ql-stages" role="group" aria-label="Step">${QW_STEPS.map(
      ([k, l]) =>
        `<button class="chip${k === QW.step ? ' on' : ''}" aria-pressed="${k === QW.step}" data-act="qwstep" data-s="${k}">${esc(l)}</button>`
    ).join('')}</div>
    ${[...groups]
      .map(([k, list]) => {
        const rung = QL_RUNG_LABEL[list[0].rung],
          mine = list.filter(q => q.company).length;
        const other = list[0].part === 'ladder' && !rung ? 'Other wording' : rung;
        return `<details class="qw-group" data-g="${esc(k)}"${k === open ? ' open' : ''}><summary>${esc([qwTitle(list[0].part), other].filter(Boolean).join(' · '))} <small>${list.length}${mine ? `, ${mine} yours` : ''}</small></summary>
        <ul>${list.map(q => qwExpertRowHTML(q, can)).join('')}</ul></details>`;
      })
      .join('')}</div>`;
}
function qwExpertRowHTML(q, can) {
  const when = q.added_at && new Date(q.added_at);
  const meta = q.company
    ? `Written by the coach${when && !isNaN(when) ? ', added ' + when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}`
    : { scripted: 'Template · words to say', label: 'Template · words to say' }[q.type] || 'Template';
  return `<li data-id="${esc(q.id)}"><div><div>${qwText(q.text)}</div><small class="muted">${esc(meta)}${q.company ? qlYieldHTML(q) : ''}</small></div>
    ${q.company ? `<span class="pill pass">Yours</span>${can ? `<button class="btn" data-act="qwremove" data-id="${esc(q.id)}" ${QW.busy ? 'disabled' : ''}>Remove</button>` : ''}` : ''}</li>`;
}
function qwDoneHTML() {
  return `<div role="status" class="qw-status">${
    QW.done
      ? `<div class="qw-done" id="qwDone"><span><b>${esc(QW.done.title)}</b> ${esc(QW.done.text)}</span>${QW.done.undo ? '<button class="btn" data-act="qwundo">Put it back</button>' : ''}</div>`
      : ''
  }</div>`;
}

document.addEventListener('input', e => {
  if (e.target.id !== 'qwText' || !QW.edit) return;
  QW.edit.text = e.target.value;
  qwRefreshEdit();
});
Object.assign(ACT, {
  qwretry: () => {
    QW.error = '';
    qlRender();
  },
  qwadd: a => qwAdd(a.dataset.key, QW.data.questions.find(q => q.key === a.dataset.key).text),
  qwedit: a => {
    const q = QW.data.questions.find(x => x.key === a.dataset.key);
    QW.edit = { key: q.key, text: qwToBox(q.text) };
    QW.done = null;
    QW.error = '';
    qlRender();
    $('#qwText').focus();
  },
  qwcancel: () => {
    QW.edit = null;
    QW.error = '';
    qlRender();
  },
  qwsave: () => {
    if (qwCheck().ok) return qwAdd(QW.edit.key, qwFromBox(QW.edit.text));
  },
  /** Put a blank where the cursor is. */
  qwput: a => {
    const box = $('#qwText');
    box.setRangeText(`[${Questions.SLOT_LABEL[a.dataset.k]}]`, box.selectionStart, box.selectionEnd, 'end');
    box.focus();
    QW.edit.text = box.value;
    qwRefreshEdit();
  },
  qwno: async a => {
    const key = a.dataset.key;
    await qwDo(async () => {
      if (signedIn()) return { error: (await qwRpc('dismiss_engine_question', { p_key: key })).error };
      localStorage.setItem(QW_KEY, JSON.stringify({ sample: 'dismissed' }));
      return {};
    }, key);
    if (!QW.error) QW.done = { title: 'Taken off the list.', text: 'It won’t come up again.' };
    qlRender();
  },
  qwstep: a => {
    QW.step = a.dataset.s;
    QW.open = null;
    qlRender();
  },
  qwremove: async a => {
    const lib = qwSavedLibrary(),
      gone = (lib.added || []).find(x => x.id === a.dataset.id);
    if (!gone || QW.busy) return;
    QW.open = qwGroupKey(Object.assign({ part: gone.stage }, gone));
    await qwDo(() => qwSaveLibrary(Object.assign({}, lib, { added: lib.added.filter(x => x !== gone) })));
    if (!QW.error)
      QW.done = { title: 'Removed.', text: 'Phones stop using it the next time they open the app.', undo: gone };
    qlRender();
  },
  qwundo: async () => {
    const lib = qwSavedLibrary(),
      back = QW.done && QW.done.undo;
    if (!back || QW.busy) return;
    await qwDo(() => qwSaveLibrary(Object.assign({}, lib, { added: (lib.added || []).concat(back) })));
    if (!QW.error) QW.done = { title: 'Put back.', text: 'Phones pick it up the next time they open the app.' };
    qlRender();
  },
});
