/* Whole-Home Coach Question Engine: the company's own library and what it learned from its calls
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded before js/questions.js, which uses it. Pure: no DOM, no network. */
/* @server-rules:begin questions-company */
/* ---- the learning loop (upgrade 33) ----
   What each library question opened on this company's real calls: n = times asked and answered, opened = answers
   with a door in them (a vivid word, a number, a person, a past event, a worry...). Loaded at sign-in. Once a question
   has 8 or more answers, it gains up to 3 points (opens more than the company's average) or loses up to 3 (opens
   less) when the engine ranks questions. Per buyer type when there are 8 answers from that buyer type, else overall.
   Never changes the six rules, the must-asks, or a hidden question. */
let QE_YIELD = { on: false, avg: 0, q: {} };
const QE_YIELD_MIN = 8;
/** stats: {on, questions: {id: {n, opened, by: {buyer: [n, opened]}}}} */
function qeApplyYield(stats) {
  const q = {};
  let N = 0,
    O = 0;
  const src = stats && stats.questions && typeof stats.questions === 'object' ? stats.questions : {};
  for (const id in src) {
    const x = src[id] || {};
    const n = Math.max(0, +x.n || 0),
      o = Math.max(0, Math.min(n, +x.opened || 0));
    if (!n) continue;
    const by = {};
    for (const b in x.by || {}) {
      const v = x.by[b] || [];
      const bn = Math.max(0, +v[0] || 0),
        bo = Math.max(0, Math.min(bn, +v[1] || 0));
      if (bn) by[b] = [bn, bo];
    }
    q[id] = { n, opened: o, by };
    N += n;
    O += o;
  }
  QE_YIELD = { on: !(stats && stats.on === false) && N > 0, avg: N ? O / N : 0, q };
  return { questions: Object.keys(q).length, answers: N, avg: N ? Math.round((100 * O) / N) : null };
}
/** The yield bonus for one library question and buyer: -3..+3, 0 until there are enough answers. */
function qeYieldBonus(id, buyer) {
  if (!QE_YIELD.on) return 0;
  const x = QE_YIELD.q[id];
  if (!x) return 0;
  const b = buyer && x.by[buyer] && x.by[buyer][0] >= QE_YIELD_MIN ? x.by[buyer] : null;
  const n = b ? b[0] : x.n,
    o = b ? b[1] : x.opened;
  if (n < QE_YIELD_MIN) return 0;
  return Math.max(-3, Math.min(3, Math.round((o / n - QE_YIELD.avg) * 10)));
}
function qeYieldOf(id) {
  const x = QE_YIELD.q[id];
  return x
    ? { n: x.n, opened: x.opened, rate: x.n ? Math.round((100 * x.opened) / x.n) : null, counts: x.n >= QE_YIELD_MIN }
    : null;
}

/* ---- the company's library (Settings > Question library, upgrade 31) ----
   A company can hide built-in questions and add its own. Must-asks are not in the library and stay.
   Each added question is checked: a known stage, topic, rung and track, at most 160 characters, and the six rules.
   A question the AI wrote and a manager added (0.46.0) has set 'discovery': it joins The Expert in the Room's Discovery
   questions (QE_CUSTOM.expert, js/questions-written.js) and is not used on other templates. */
let QE_CUSTOM = { hidden: new Set(), added: [], expert: [] };
const QE_LIB_TOPICS = [
  'general',
  'any',
  'system',
  'comfort',
  'dust',
  'bills',
  'household',
  'repairs',
  'noise',
  'think',
  'price',
  'quotes',
  'spouse',
  'timing',
  'skeptic',
  'wait',
];
function qeLib() {
  return QE_CUSTOM.hidden.size || QE_CUSTOM.added.length
    ? QE_LIBRARY.filter(q => !QE_CUSTOM.hidden.has(q.id)).concat(QE_CUSTOM.added)
    : QE_LIBRARY;
}
/** Does a filled-in question pass the six rules at this stage? {ok, reason, rule} */
function qeSixRules(text, st) {
  const r = qeCheckQuestion(text, st),
    f = r.flags.find(f => f.type !== 'long_for_buyer');
  return r.ok
    ? { ok: true }
    : { ok: false, reason: (f && f.fix) || 'It breaks one of the six rules', rule: f && f.type };
}
/** A question for The Expert in the Room: a ladder or outcome question of its Discovery step. */
function qeExpertLibCheck(x, text) {
  if (x.set !== 'discovery') return { ok: false, reason: 'Only Discovery questions can be added' };
  if (x.stage !== 'outcome' && !(x.stage === 'ladder' && QE_RUNGS.includes(x.rung)))
    return { ok: false, reason: 'Only ladder and outcome questions can be added' };
  if (!QE_LIB_TOPICS.includes(x.topic)) return { ok: false, reason: 'Pick a topic' };
  const slots = text.match(/\{\{\w+\}\}/g) || [];
  const filled = qeExampleFill(text);
  if (/[{}[\]]/.test(filled) || new Set(slots).size !== slots.length)
    return { ok: false, reason: 'Use each blank once: their words, the person, the room' };
  return qeSixRules(filled, qeNewState({ track: 'sales', stage: x.stage === 'ladder' ? 'uncover' : x.stage }));
}
/** Is one company question usable? {ok, reason} */
function qeLibCheck(x) {
  if (!x || typeof x !== 'object') return { ok: false, reason: 'Empty' };
  const text = String(x.text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return { ok: false, reason: 'Write the question' };
  if (text.length > 160) return { ok: false, reason: 'At most 160 characters' };
  if (x.set != null) return qeExpertLibCheck(x, text);
  if (!QE_STAGES.includes(x.stage) && x.stage !== 'ladder') return { ok: false, reason: 'Pick a stage' };
  if (!QE_LIB_TOPICS.includes(x.topic)) return { ok: false, reason: 'Pick a topic' };
  if (x.rung != null && !QE_RUNGS.includes(qeRung(x.rung))) return { ok: false, reason: 'Pick a ladder rung' };
  if (!['sales', 'tech', 'both'].includes(x.track)) return { ok: false, reason: 'Pick who asks it' };
  const filled = text
    .replace(/\{quote\}/g, '"it gets hot upstairs"')
    .replace(/\{person\}/g, 'your mom')
    .replace(/\{season\}/g, 'summer')
    .replace(/\{number\}/g, '15');
  if (/\{[a-z]+\}/.test(filled))
    return { ok: false, reason: 'Only {quote}, {person}, {season} and {number} can be filled in' };
  const st = qeNewState({ track: x.track === 'tech' ? 'tech' : 'sales' });
  st.stage = x.stage === 'ladder' ? 'uncover' : x.stage;
  return qeSixRules(filled, st);
}
/** Load the company's library: {hidden:[ids], added:[{id,stage,topic,rung,track,text,fit}]}. Returns what was kept and what was turned away. */
function qeApplyLibrary(lib) {
  const hidden = new Set(
    (lib && Array.isArray(lib.hidden) ? lib.hidden : []).map(String).filter(id => QE_LIBRARY.some(q => q.id === id))
  );
  const added = [],
    expert = [],
    rejected = [];
  (lib && Array.isArray(lib.added) ? lib.added : []).slice(0, 200).forEach((x, i) => {
    const c = qeLibCheck(x);
    if (!c.ok) {
      rejected.push({ text: x && x.text, reason: c.reason });
      return;
    }
    const fit = (Array.isArray(x.fit) ? x.fit : []).filter(b => QE_BUYERS[b] && b !== 'neutral');
    const row = {
      id: /^co\.[a-z0-9-]{1,40}$/.test(String(x.id || '')) ? x.id : 'co.' + (i + 1),
      stage: x.stage,
      topic: x.topic,
      rung: qeRung(x.rung) || null,
      track: x.track,
      text: String(x.text).replace(/\s+/g, ' ').trim(),
      tags: ['company'],
      fit,
      company: true,
    };
    if (x.set) expert.push(Object.assign(row, { set: x.set, part: x.stage, type: 'open', source: 'engine' }));
    else added.push(row);
  });
  QE_CUSTOM = { hidden, added, expert };
  return { hidden: hidden.size, added: added.length, expert: expert.length, rejected };
}
/* @server-rules:end questions-company */
