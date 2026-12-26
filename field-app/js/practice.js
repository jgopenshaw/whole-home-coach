/* =========================================================
   Whole-Home Coach: practice questions (field app, upgrade 27)
   ---------------------------------------------------------
   A homeowner from a scenario card answers the rep's questions:
   the AI (functions/questions, action=practice) when the company
   allows outside AI, else the scripted homeowner from the shared
   Question Engine (js/questions.js), which also plays the demo and
   steps in when the AI is slow or fails.
   The rep picks a card and the buyer type to practice against,
   then asks questions (typed, or the keyboard's own dictation).
   After each question Coach shows the habit flags with a fix and
   a better question; "Coach, what next?" shows the next question
   for this buyer. "Finish" scores the run out of 100 (must-asks,
   three deep, open questions, one at a time, stayed curious,
   hidden fact) with the top two habits to work on.
   Nothing said in practice is saved: only the score (signed in:
   practice_runs; demo: this phone).
   ========================================================= */
const QP = {
  focus: null,
  screen: 'pick',
  card: 'A',
  buyer: '',
  st: null,
  turns: [],
  busy: false,
  sugg: null,
  coach: false,
  ai: false,
  result: null,
  recent: null,
  saved: false,
  err: '',
};
const QP_KEY = 'whcoach_practice_runs';
const QP_BUYERS = ['', 'driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged'];
const qpLive = () =>
  !!(window.Backend && Backend.status && Backend.status().on && Backend.me() && typeof REAL === 'function' && REAL());
const qpRender = () => {
  if (V.view === 'coaching') renderCoaching();
};
const qpBuyerName = k => (Questions.QE_BUYERS[k] || Questions.QE_BUYERS.neutral).name;

async function qpLoadRecent() {
  if (QP.recent !== null && QP.recent !== 'loading') return;
  if (!qpLive()) {
    QP.recent = Services.store.get(QP_KEY, []) || [];
    return;
  }
  QP.recent = 'loading';
  try {
    const me = Backend.me();
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data, error } = await Backend.db()
      .from('practice_runs')
      .select(
        'card,buyer,score,created_at,n_closed,n_leading,n_stacked,n_trailing_or,n_move_on,n_telling,n_skipped_rung'
      )
      .eq('member_id', me.id)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(30);
    QP.recent = error ? [] : data || [];
  } catch (e) {
    QP.recent = [];
  }
  qpRender();
  if (V.view === 'calls' && typeof renderCalls === 'function') renderCalls();
}

function qpStart() {
  const c = Questions.QE_SCENARIOS[QP.card];
  const buyer = QP.buyer || c.buyer;
  const st = Questions.newState({
    track: role() === 'tech' ? 'tech' : 'sales',
    month: new Date().getMonth() + 1,
    buyer,
  });
  st.practice = { card: c.key, mood: c.mood, hidden: false };
  Object.assign(QP, {
    screen: 'run',
    st,
    turns: [{ from: 'homeowner', text: c.mood === 'guarded' ? 'Hi. Come on in, I guess.' : 'Hi there, come on in.' }],
    busy: false,
    coach: false,
    ai: false,
    result: null,
    saved: false,
    err: '',
  });
  QP.sugg = Questions.next(st);
  qpRender();
}

/** The homeowner's answer: the AI when allowed and quick enough, else the scripted homeowner. */
async function qpAnswer(line) {
  const st = QP.st,
    c = st.practice.card;
  if (qpLive()) {
    try {
      const call = Backend.db().functions.invoke('questions', {
        body: {
          action: 'practice',
          card: c,
          buyer: st.buyer,
          line,
          mood: st.practice.mood,
          revealed: st.practice.hidden,
          turns: QP.turns.slice(1, -1).map(t => ({ from: t.from, text: t.text })),
        },
      }); // the greeting and the new line itself left out
      const r = await Promise.race([call, new Promise(res => setTimeout(() => res({ timeout: true }), 9000))]);
      const d = r && r.data;
      if (d && d.status === 'answered' && d.answer) {
        QP.ai = true;
        return { answer: String(d.answer), revealed_hidden: !!d.revealed_hidden, mood: d.mood || st.practice.mood };
      }
    } catch (e) {}
  }
  await new Promise(res => setTimeout(res, 350));
  return Questions.scriptAnswer(c, line, st);
}

async function qpAsk(line) {
  const st = QP.st;
  if (!st || QP.busy) return;
  line = String(line || '')
    .trim()
    .slice(0, 400);
  if (!line) return;
  const before = QP.sugg;
  Questions.update(st, { sp: 'R', text: line });
  const flags = (st.lastRep && st.lastRep.flags) || [];
  const hard = flags.filter(f => f.type !== 'long_for_buyer');
  const better = hard.length && before && before.question && before.question !== line ? before.question : null;
  QP.turns.push({ from: 'rep', text: line, flags: hard, better, rung: st.lastRep && st.lastRep.rung });
  QP.busy = true;
  QP.coach = false;
  QP.typed = '';
  qpRender();
  const r = await qpAnswer(line);
  st.practice.mood = r.mood || st.practice.mood;
  if (r.revealed_hidden) st.practice.hidden = true;
  Questions.update(st, { sp: 'H', text: r.answer });
  QP.turns.push({ from: 'homeowner', text: r.answer, hidden: !!r.revealed_hidden });
  QP.busy = false;
  QP.sugg = Questions.next(st);
  qpRender();
}

async function qpFinish() {
  const st = QP.st;
  if (!st) return;
  const sc = Questions.practiceScore(st);
  QP.result = sc;
  QP.screen = 'done';
  const pts = k => (sc.lines.find(l => l.key === k) || { pts: 0 }).pts;
  const n = k => st.log.filter(l => l.who === 'rep').reduce((t, l) => t + l.flags.filter(f => f === k).length, 0);
  const row = {
    card: st.practice.card,
    buyer: st.buyer,
    score: sc.total,
    must_pts: pts('must'),
    ladder_pts: pts('ladder'),
    open_pts: pts('open'),
    one_pts: pts('one'),
    curious_pts: pts('curious'),
    hidden_pts: pts('hidden'),
    questions: sc.questions,
    n_closed: n('closed'),
    n_leading: n('leading'),
    n_stacked: n('stacked'),
    n_trailing_or: n('trailing_or'),
    n_move_on: n('move_on'),
    n_telling: n('telling'),
    n_skipped_rung: n('skipped_rung'),
    ai: QP.ai,
  };
  qpRender();
  if (!sc.questions) return; // nothing asked: nothing to save
  if (qpLive()) {
    try {
      const { error } = await Backend.db().from('practice_runs').insert(row);
      QP.saved = !error;
      QP.err = error ? 'Your score could not be saved. Try again later.' : '';
    } catch (e) {
      QP.saved = false;
      QP.err = 'No signal: your score was not saved.';
    }
  } else {
    const list = Services.store.get(QP_KEY, []) || [];
    list.unshift(Object.assign({ created_at: new Date().toISOString() }, row));
    Services.store.set(QP_KEY, list.slice(0, 20));
    QP.saved = true;
  }
  QP.recent = null;
  qpRender();
}

function qpFlagHTML(t) {
  if (!t.flags || !t.flags.length)
    return t.rung
      ? `<div class="txcue qp-good">${esc({ facts: 'Facts rung', effect: 'Effect rung', future: 'Future rung', tie: 'Tie-back' }[t.rung] || '')}: nice, one level deeper.</div>`
      : '';
  const name = {
    stacked: 'Stacked',
    trailing_or: 'Trailing "or"',
    closed: 'Closed',
    leading: 'Leading',
    long: 'Too long',
    telling: 'Telling',
    not_question: 'Not a question',
    budget_early: 'Budget too early',
    sensitive: 'Too personal',
    move_on: 'Move-on',
    skipped_rung: 'Skipped a rung',
  };
  return (
    t.flags
      .map(f => `<div class="txcue qp-flag"><b>${esc(name[f.type] || f.type)}.</b> ${esc(f.fix || '')}</div>`)
      .join('') + (t.better ? `<div class="txcue qp-better">Try: “${esc(t.better)}”</div>` : '')
  );
}

/** "Practice this" from My calls: one habit to avoid, or one must-ask to remember. */
const QP_MUST = {
  system: 'the system question',
  comfort: 'the comfort question',
  dust: 'the dust question',
  bills: 'the power bills question',
  household: 'the household question',
};
function qpFocusHTML(short) {
  const f = QP.focus;
  if (!f) return '';
  const what =
    f.kind === 'must'
      ? `Ask ${QP_MUST[f.k] || f.k} on every run.`
      : `${QP_HABIT[f.k] || f.k}: ${(Questions.HABIT_FIX || {})[f.k] || ''}`;
  return `<div class="cue" id="qpFocus"><b>Your focus:</b> ${esc(what)}${short ? '' : ' <button class="btn small" data-act="qpnofocus">Clear</button>'}</div>`;
}
function qpFocusResult(st) {
  const f = QP.focus;
  if (!f || !st) return '';
  if (f.kind === 'must') {
    const ok = st.topics[f.k] && st.topics[f.k].asked;
    return `<div class="banner ${ok ? 'pass' : 'warn'}" id="qpFocusDone">${ok ? 'Focus done: you asked ' : 'Focus missed: you did not ask '}${esc(QP_MUST[f.k] || f.k)}.</div>`;
  }
  const n = st.log.filter(l => l.who === 'rep').reduce((t, l) => t + l.flags.filter(x => x === f.k).length, 0);
  return `<div class="banner ${n ? 'warn' : 'pass'}" id="qpFocusDone">${n ? `${esc(QP_HABIT[f.k] || f.k)} ×${n} this run. Try the card again.` : `No ${esc((QP_HABIT[f.k] || f.k).toLowerCase())} this run. Nice.`}</div>`;
}
function qpPickHTML() {
  const S = Questions.QE_SCENARIOS,
    c = S[QP.card];
  const recent = (Array.isArray(QP.recent) ? QP.recent : []).slice(0, 5);
  const when = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${qpFocusHTML()}<div class="tip">A homeowner answers only what you ask. Climb the ladder, use their words, find the hidden fact. Coach shows what worked after every question. Only your score is saved, never what was said.</div>
    <div class="qp-cards" role="radiogroup" aria-label="Scenario card">${Object.values(S)
      .map(
        k => `<button type="button" role="radio" class="qp-cardbtn${QP.card === k.key ? ' on' : ''}" aria-checked="${QP.card === k.key}" data-act="qpcard" data-k="${k.key}">
      <b>${k.key} · ${esc(k.title)}</b><small>${k.age}-year-old system · ${esc(qpBuyerName(k.buyer))}</small></button>`
      )
      .join('')}</div>
    <div class="lbl"><span>Play the homeowner as</span><div class="chips" role="radiogroup" aria-label="Buyer type">${QP_BUYERS.map(b => `<button type="button" role="radio" aria-checked="${QP.buyer === b}" class="${QP.buyer === b ? 'on' : ''}" data-act="qpbuyer" data-k="${b}">${b ? esc(qpBuyerName(b)) : "Card's own (" + esc(qpBuyerName(c.buyer)) + ')'}</button>`).join('')}</div></div>
    <div class="tip">${esc(qpBuyerName(QP.buyer || c.buyer))}: ${esc(Questions.QE_BUYERS[QP.buyer || c.buyer].how)}</div>
    <div><button class="btn primary" data-act="qpstart" id="qpStart">Start practice</button></div>
    ${recent.length ? `<div class="qp-recent"><div class="eyebrow">Your last practice runs${qpLive() ? '' : ' (this phone)'}</div>${recent.map(r => `<div class="qp-rrow"><span>${esc(r.card)} · ${esc(qpBuyerName(r.buyer))}</span><span class="muted">${esc(when(r.created_at))}</span><span class="pill ${r.score >= 85 ? 'pass' : r.score >= 70 ? 'warn' : 'fail'}">${r.score}/100</span></div>`).join('')}</div>` : ''}`;
}

function qpRunHTML() {
  const st = QP.st,
    c = Questions.QE_SCENARIOS[st.practice.card],
    s = QP.sugg;
  const asked = Questions.QE_BUYERS[st.buyer].must
    .map(
      k =>
        `<span class="qp-dot${st.topics[k] && st.topics[k].asked ? ' on' : ''}" title="${esc(k)}">${esc({ system: 'System', comfort: 'Comfort', dust: 'Dust', bills: 'Bills', household: 'Household' }[k])}</span>`
    )
    .join('');
  return `${qpFocusHTML(true)}<div class="tip">Card ${c.key} · ${esc(c.title)} · playing the homeowner as: ${esc(qpBuyerName(st.buyer))}. ${esc(Questions.QE_BUYERS[st.buyer].how)}</div>
    <div class="qp-dots" aria-label="Must-asks">${asked}</div>
    <div class="txbox qp-tx" id="qpTx" style="max-height:none">${QP.turns
      .map(t =>
        t.from === 'homeowner'
          ? `<div class="tx ho"><span class="sp">Homeowner${QP.ai ? ' (AI)' : ''}${t.hidden ? ' <span class="pill pass">Hidden fact found</span>' : ''}</span><span>${esc(t.text)}</span></div>`
          : `<div class="tx"><span class="sp">You</span><span>${esc(t.text)}</span></div>${qpFlagHTML(t)}`
      )
      .join('')}
      ${QP.busy ? '<div class="tx ho"><span class="sp">Homeowner</span><span class="muted">…</span></div>' : ''}</div>
    ${
      QP.coach && s
        ? `<div class="cue" id="qpCoach"><div class="cue-h"><span>Coach suggests</span><span class="pill ai">${esc(s.rung ? { facts: 'Facts', effect: 'Effect', future: 'Future', tie: 'Tie-back' }[s.rung] : s.stage)}</span></div>
      <div><b>${esc(s.question)}</b></div><div class="tip">${esc(s.why || '')}</div>${(s.alternates || []).map(a => `<div class="tip">${a.style === 'softer' ? 'Softer' : 'Deeper'}: ${esc(a.text)}</div>`).join('')}</div>`
        : ''
    }
    <form class="compose" id="qpForm" style="padding:0"><input class="input" id="qpIn" value="${esc(QP.typed || '')}" placeholder="Ask your next question" autocomplete="off" ${QP.busy ? 'disabled' : ''}><button class="btn primary" ${QP.busy ? 'disabled' : ''}>Ask</button></form>
    <div class="tip">To speak instead of type, tap the microphone on your keyboard.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="qpcoach" id="qpCoachBtn">Coach, what next?</button><button class="btn" data-act="qpfinish" id="qpFinish">Finish and score</button><button class="btn" data-act="qpquit">Quit</button></div>`;
}

function qpDoneHTML() {
  const r = QP.result,
    st = QP.st,
    c = Questions.QE_SCENARIOS[st.practice.card];
  if (!r.questions)
    return `<div class="tip">No questions asked, so nothing to score.</div><div><button class="btn primary" data-act="qpstart">Try again</button> <button class="btn" data-act="qpquit">Another card</button></div>`;
  const col = n => scoreColor(n);
  return `<div class="rec-top"><div><b>Card ${c.key} · ${esc(c.title)}</b><div class="tip">Played as: ${esc(qpBuyerName(st.buyer))}${QP.ai ? ' by the AI' : ''}</div></div><span class="price" style="font-size:var(--fs-3xl);color:${col(r.total)}" id="qpScore">${r.total}<span style="font-size:var(--fs-l);color:var(--muted)"> / 100</span></span></div>
    <div class="prio">${r.lines.map(l => `<div class="prow"><b style="font-weight:600">${esc(l.label)}</b><span class="sc">${l.pts} / ${l.max}</span><div class="bar"><i style="width:${Math.round((l.pts / l.max) * 100)}%;background:${col((l.pts / l.max) * 100)}"></i></div><small class="muted">${esc(l.why)}</small></div>`).join('')}</div>
    ${qpFocusResult(st)}
    ${r.habits.length ? `<div><div class="eyebrow">Work on</div>${r.habits.map(h => `<div class="ins-item"><span><b>${esc(QP_HABIT[h.type] || h.type)}</b> ×${h.count}. ${esc(h.fix)}</span></div>`).join('')}</div>` : '<div class="banner pass">No habits flagged. Clean run.</div>'}
    ${r.hidden ? '' : `<div class="cue warn"><b>The hidden fact:</b> ${esc(c.hidden.fact)}. It comes out with ${esc(c.hidden.find)}.</div>`}
    ${QP.err ? `<div class="cue warn">${esc(QP.err)}</div>` : QP.saved ? `<div class="tip">Score saved${qpLive() ? `. ${esc(LEAD)} can see it too` : ' on this phone'}.</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="qpstart">Practice this card again</button><button class="btn" data-act="qpquit">Another card</button></div>`;
}

const QP_HABIT = {
  closed: 'Closed questions',
  leading: 'Leading questions',
  stacked: 'Stacked questions',
  trailing_or: 'Trailing "or"',
  move_on: 'Moving on too soon',
  telling: 'Telling, not asking',
  skipped_rung: 'Skipping a rung',
};
/** Habit totals across practice runs, most frequent first (counts only). */
function qpHabits(rows) {
  const t = {};
  for (const r of rows) for (const k in QP_HABIT) t[k] = (t[k] || 0) + (r['n_' + k] || 0);
  return Object.keys(t)
    .filter(k => t[k])
    .sort((a, b) => t[b] - t[a])
    .map(k => ({ type: k, label: QP_HABIT[k], count: t[k] }));
}
/** My calls: this week's practice and the habit to work on. */
function qpCallsHTML() {
  if (!window.Questions) return '';
  if (QP.recent === null) qpLoadRecent();
  const rows = Array.isArray(QP.recent) ? QP.recent : [];
  const week = rows.filter(r => Date.now() - Date.parse(r.created_at) < 7 * 864e5);
  const best = week.length ? Math.max(...week.map(r => r.score)) : null,
    h = qpHabits(rows)[0];
  return `<div class="card" id="mcPractice" style="display:grid;gap:6px"><span class="eyebrow">Practice${qpLive() ? '' : ' (this phone)'}</span>
    ${week.length ? `<div><b>${week.length}</b> practice run${week.length > 1 ? 's' : ''} this week · best <b>${best}</b>/100</div>` : '<div class="tip">No practice yet this week. Ten minutes with a practice homeowner before your first call makes the questions come easier.</div>'}
    ${h ? `<div class="tip">Most common habit in your practice: ${esc(h.label)} (×${h.count}).</div>` : ''}
    <div><button class="btn" data-act="qpgo">Practice now</button></div></div>`;
}

/** The practice card on every Coaching page (field app only). */
function qpHTML() {
  if (!window.Questions) return '';
  if (QP.recent === null) qpLoadRecent();
  const body = QP.screen === 'run' ? qpRunHTML() : QP.screen === 'done' ? qpDoneHTML() : qpPickHTML();
  return `<div class="card full qp" id="qpCard" style="display:grid;gap:10px"><div class="rec-top"><h3>Practice your questions</h3><span class="pill ai">${qpLive() ? 'AI plays the homeowner' : 'Practice homeowner'}</span></div>${body}</div>`;
}

Object.assign(ACT, {
  qpcard: a => {
    QP.card = a.dataset.k;
    qpRender();
  },
  qpbuyer: a => {
    QP.buyer = a.dataset.k || '';
    qpRender();
  },
  qpstart: () => qpStart(),
  qpcoach: () => {
    QP.coach = !QP.coach;
    qpRender();
  },
  qpfinish: () => qpFinish(),
  qpgo: () => {
    QP.screen = 'pick';
    setView('coaching');
    setTimeout(() => {
      const c = $('#qpCard');
      if (c) c.scrollIntoView();
    }, 50);
  },
  qpfocus: a => {
    QP.focus = { kind: a.dataset.kind === 'must' ? 'must' : 'habit', k: a.dataset.k };
    QP.screen = 'pick';
    QP.st = null;
    QP.turns = [];
    setView('coaching');
    setTimeout(() => {
      const c = $('#qpCard');
      if (c) c.scrollIntoView();
    }, 50);
  },
  qpnofocus: () => {
    QP.focus = null;
    qpRender();
  },
  qpquit: () => {
    QP.screen = 'pick';
    QP.st = null;
    QP.turns = [];
    qpRender();
  },
});
document.addEventListener('submit', e => {
  if (e.target.id === 'qpForm') {
    e.preventDefault();
    const v = $('#qpIn').value.trim();
    if (v) qpAsk(v);
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'qpIn') QP.typed = e.target.value;
});
