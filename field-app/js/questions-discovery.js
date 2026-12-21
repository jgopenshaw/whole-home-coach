/* Whole-Home Coach Question Engine: the discovery score after a call
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded before js/questions.js, which uses it. Pure: no DOM, no network. */
/* @server-rules:begin questions-discovery */
/* ---- after the call: the discovery score (upgrade 32) ----
   The whole conversation replayed through the engine. 100 points:
     open questions (share of questions that pass the six rules), must-asks covered (for the buyer read on the
     visit), depth (how far each pain went down the ladder), doors followed (a homeowner answer with something
     in it, followed by a question about it), recap and #1 priority (sales), and habits (stacked, leading,
     telling, move-on... each costs points). Also: the best question asked and up to three missed doors, each with
     the question the engine would have asked. Saved in scores, so it holds no customer words: a missed door is a
     moment (time) and a topic; any quote in its suggested question is replaced with "that". */
const QE_DISC_TIERS = [
  [85, 'Strong discovery'],
  [70, 'Solid discovery'],
  [50, 'Developing'],
  [0, 'Surface only'],
];
const QE_DISC_HABITS = [
  'stacked',
  'trailing_or',
  'leading',
  'closed',
  'long',
  'telling',
  'move_on',
  'skipped_rung',
  'budget_early',
];
const QE_HABIT_NAME = {
  stacked: 'stacked questions',
  trailing_or: 'trailing "or"',
  leading: 'leading',
  closed: 'closed',
  long: 'too long',
  telling: 'telling, not asking',
  move_on: 'moved on from an opening',
  skipped_rung: 'skipped a rung',
  budget_early: 'budget too early',
};
const QE_DISC_TOPIC = {
  system: 'System',
  comfort: 'Comfort',
  dust: 'Dust',
  bills: 'Bills',
  household: 'Household',
  repairs: 'Repairs',
  noise: 'Noise',
};
function qeNoQuotes(t) {
  return String(t || '')
    .replace(/"[^"]*"|“[^”]*”/g, 'that')
    .replace(/\bthat,? what does that\b/i, 'that, what does it');
}
/** lines: [{sp:'R'|'T'|'H', text, at, ms}] in order. opts: {track, buyer, month}. */
function qeDiscoveryScore(lines, opts) {
  const o = opts || {},
    s = qeNewState({ track: o.track === 'tech' ? 'tech' : 'sales', month: o.month || null });
  if (o.buyer) qeSetBuyer(s, qeBuyerKey(o.buyer));
  const qs = [],
    doors = [],
    habits = {},
    climb = {};
  let pend = null,
    lastQ = null;
  for (const l of lines || []) {
    if (!l || !l.text) continue;
    const rep = l.sp === 'R' || l.sp === 'T';
    if (!rep && l.sp !== 'H') continue;
    if (rep) {
      const before = s.log.length;
      qeUpdate(s, { sp: 'R', text: l.text, at: l.at });
      if (s.log.length === before) continue;
      const fl = s.log[s.log.length - 1].flags;
      for (const f of fl) if (QE_DISC_HABITS.includes(f)) habits[f] = (habits[f] || 0) + 1;
      const isQ = /\?/.test(l.text);
      if (isQ) {
        const ok = qeCheckQuestion(l.text, s).ok;
        lastQ = {
          text: l.text,
          at: l.at || null,
          ms: l.ms ?? null,
          ok,
          topic: s.lastRep.topic,
          rung: s.lastRep.rung,
          lib: s.lastRep.lib,
          doors: 0,
          real: false,
          answered: false,
        };
        qs.push(lastQ);
      } else lastQ = null;
      if (pend) {
        const tp = qeTopicsOf(l.text);
        pend.followed =
          isQ &&
          !fl.includes('move_on') &&
          (s.lastRep.topic === pend.topic || tp.includes(pend.topic) || (!!s.lastRep.rung && !tp.length && !lastQ.lib));
        doors.push(pend);
        pend = null;
      }
    } else {
      qeUpdate(s, { sp: 'H', text: l.text, at: l.at });
      const a = s.lastAnswer;
      if (!a) continue;
      const n = a.signals.filter(x => QE_DOORS.includes(x)).length;
      // what the question opened: the doors in the answer, plus the rung it reached when the answer was a real one (not "fine")
      // a rung question that got a real answer counts for its topic, even when the answer wandered to another topic
      if (
        lastQ &&
        lastQ.ok &&
        lastQ.rung &&
        lastQ.topic &&
        !a.signals.includes('surface') &&
        (QE_RANK[lastQ.rung] || 0) > (QE_RANK[climb[lastQ.topic]] || 0)
      )
        climb[lastQ.topic] = lastQ.rung;
      if (lastQ) {
        lastQ.answered = true;
        lastQ.doors = n;
        lastQ.real = !a.signals.includes('surface') && qeWords(a.text || '') >= 3;
      }
      if (lastQ && lastQ.ok) {
        const real = lastQ.real;
        lastQ.yield = (lastQ.yield || 0) + n + (real && lastQ.rung ? (QE_RANK[lastQ.rung] || 1) - 1 : 0);
      }
      lastQ = null;
      const closing =
        s.lastRep &&
        (QE_CONTRACT_RE.test(s.lastRep.text) ||
          /did i get that right|is that right\?|what matters most|most important|which (of those|matters most)/i.test(
            s.lastRep.text
          )); // their answer to the recap or the #1 priority is not a door
      if (n && !a.objection && !closing) {
        const keep = s.lastSuggestion,
          perm = s.permissionAsked;
        s.permissionAsked = true;
        const sug = qeNext(s);
        s.lastSuggestion = keep;
        s.permissionAsked = perm; // the dig into this opening, not a permission question
        pend = {
          at: l.at || null,
          ms: l.ms ?? null,
          topic: a.topic,
          signals: a.signals.filter(x => QE_DOORS.includes(x)),
          ask: sug ? qeNoQuotes(sug.question) : null,
          followed: false,
        };
      } else if (pend) {
        doors.push(pend);
        pend = null;
      }
    }
  }
  // an opening in their last words, with no line from the rep after it, is not counted
  const B = QE_BUYERS[s.buyer] || QE_BUYERS.neutral,
    sales = s.track === 'sales';
  const open = qs.filter(q => q.ok).length,
    mustAsked = B.must.filter(k => s.topics[k] && s.topics[k].asked);
  const rungOf = k => {
    const a = s.topics[k] && s.topics[k].rung,
      b = climb[k];
    return (QE_RANK[b] || 0) > (QE_RANK[a] || 0) ? b : a;
  };
  const depthPts = k => ({ facts: 0, effect: 2, future: 3, tie: 4 })[rungOf(k)] || 0;
  const pains = Object.keys(s.topics).filter(
    k => QE_TOPIC_LABEL[k] && k !== 'general' && (s.topics[k].pain > 0 || s.topics[k].asked)
  );
  const followed = doors.filter(d => d.followed).length;
  const habitN = Object.values(habits).reduce((t, n) => t + n, 0);
  const W = sales
    ? { open: 20, must: 25, depth: 20, doors: 15, recap: 10, habits: 10 }
    : { open: 25, must: 25, depth: 20, doors: 15, recap: 0, habits: 15 };
  const parts = [];
  const add = (key, label, pts, max, why) => {
    if (max) parts.push({ key, label, pts: Math.round(Math.max(0, Math.min(max, pts))), max, why });
  };
  add(
    'open',
    'Open questions',
    qs.length ? (W.open * open) / qs.length : 0,
    W.open,
    qs.length ? `${open} of ${qs.length} questions were open` : 'No questions heard'
  );
  add(
    'must',
    'Must-asks covered',
    (W.must * mustAsked.length) / B.must.length,
    W.must,
    `${mustAsked.length} of ${B.must.length}${
      B.must.length > mustAsked.length
        ? '; not asked: ' +
          B.must
            .filter(k => !mustAsked.includes(k))
            .map(k => QE_DISC_TOPIC[k] || k)
            .join(', ')
        : ''
    }`
  );
  add(
    'depth',
    'Depth (the ladder)',
    (pains.reduce((t, k) => t + depthPts(k), 0) * W.depth) / 12,
    W.depth,
    pains.length
      ? pains
          .map(
            k =>
              `${QE_DISC_TOPIC[k] || k}: ${{ facts: 'facts', effect: 'effect', future: 'future', tie: 'tied back' }[rungOf(k)] || 'opened, not climbed'}`
          )
          .join(', ')
      : 'No pains opened'
  );
  add(
    'doors',
    'Doors followed',
    doors.length ? (W.doors * followed) / doors.length : qs.length ? (W.doors * 2) / 3 : 0,
    W.doors,
    doors.length ? `${followed} of ${doors.length} openings followed with a question` : 'No openings heard'
  );
  if (sales)
    add(
      'recap',
      'Recap and #1 priority',
      (s.summarized ? W.recap / 2 : 0) + (s.priorityAsked ? W.recap / 2 : 0),
      W.recap,
      `${s.summarized ? 'Recapped' : 'No recap'}; ${s.priorityAsked ? 'asked what matters most' : 'did not ask what matters most'}`
    );
  add(
    'habits',
    'Habits',
    W.habits - habitN * 3,
    W.habits,
    habitN
      ? Object.entries(habits)
          .map(([k, n]) => `${QE_HABIT_NAME[k] || k} ×${n}`)
          .join(', ')
      : 'No habit flags'
  );
  const total = parts.reduce((t, p) => t + p.pts, 0);
  const tier = QE_DISC_TIERS.find(t => total >= t[0])[1];
  const best =
    qs
      .filter(q => q.ok && q.yield > 0)
      .sort((a, b) => b.yield - a.yield || (QE_RANK[b.rung] || 0) - (QE_RANK[a.rung] || 0))[0] || null;
  return {
    total,
    max: 100,
    tier,
    parts,
    questions: qs.length,
    open,
    buyer: s.buyer,
    habits,
    must: B.must.map(k => ({ k, asked: mustAsked.includes(k), rung: rungOf(k) || null })),
    best: best ? { text: best.text, at: best.at, ms: best.ms, rung: best.rung, topic: best.topic } : null,
    missed: doors
      .filter(d => !d.followed)
      .slice(0, 3)
      .map(d => ({ at: d.at, ms: d.ms, topic: d.topic, signals: d.signals, ask: d.ask })),
    doors: doors.length,
    followed,
    priority: !!s.priorityAsked,
    summarized: !!s.summarized,
    // the learning loop (upgrade 33): which library questions were asked and what each opened. Ids and counts only.
    uses: qs
      .filter(q => q.lib)
      .map(q => ({ id: q.lib, ok: q.ok, answered: q.answered, doors: q.doors, real: q.real, rung: q.rung || null })),
  };
}
/* @server-rules:end questions-discovery */
