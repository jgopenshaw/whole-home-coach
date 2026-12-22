/* =========================================================
   Whole-Home Coach: My calls (field app tab, upgrade 17)
   ---------------------------------------------------------
   The tech's own page: this week's commitment and totals, then
   the last 30 days of visits with the score, the summary
   headline, one thing done well, one thing to work on, the
   leader's notes, "Reviewed", and whether the follow-up went
   out. Tap a visit for its summary and follow-up; an unsent
   follow-up can still be sent from there.
   Exactly what the pod leader sees about them: nothing about
   their calls is hidden from them.
   Signed in: public.my_calls(). The commitment can also come
   over the live link from a 1-on-1; the newer one wins.
   Demo: 3 sample visits, each marked "Sample".
   ========================================================= */
const MC = { data: null, loading: false, err: '', open: null };
const mcLive = () => !!(window.Backend && Backend.status().on && Backend.me());

async function loadCalls() {
  MC.loading = true;
  MC.err = '';
  try {
    const { data, error } = await Backend.db().rpc('my_calls', { p_days: 30 });
    if (error) MC.err = error.message;
    else MC.data = data || { visits: [] };
  } catch (e) {
    MC.err = 'No signal. Your calls show when you are back online.';
  }
  MC.loading = false;
}

/* ---- Your questions (upgrade 32): the discovery score after each call, habits across calls, Practice this ---- */
const MD = { data: null, loading: false };
async function loadDiscovery() {
  MD.loading = true;
  try {
    const { data, error } = await Backend.db().rpc('my_discovery', { p_days: 30 });
    MD.data = error ? { calls: 0, visits: [] } : data || { calls: 0, visits: [] };
  } catch (e) {
    MD.data = { calls: 0, visits: [] };
  }
  MD.loading = false;
}
function demoDiscovery() {
  return {
    sample: true,
    days: 30,
    calls: 6,
    avg: 68,
    avg_before: 61,
    questions: 52,
    open: 39,
    habits: { closed: 7, move_on: 3, stacked: 2 },
    missed_must: { bills: 4, household: 2 },
    visits: [
      {
        id: 'demo1',
        total: 64,
        tier: 'Developing',
        best: { text: 'What does a hot afternoon look like up there?' },
        missed: [{ topic: 'comfort', ask: 'How does that affect your daughter?' }],
      },
      {
        id: 'demo2',
        total: 86,
        tier: 'Strong discovery',
        best: { text: 'If nothing changes, what happens next summer?' },
        missed: [],
      },
      {
        id: 'demo3',
        total: 55,
        tier: 'Developing',
        best: null,
        missed: [{ topic: 'bills', ask: 'When you say that, what does it look like on the bill?' }],
      },
    ],
  };
}
const MD_MUST = { system: 'System', comfort: 'Comfort', dust: 'Dust', bills: 'Power bills', household: 'Household' };
function mdHTML(M) {
  if (!M || !window.Questions) return '';
  if (!M.calls)
    return `<div class="card" id="mcQuestions" style="display:grid;gap:6px"><span class="eyebrow">Your questions</span><div class="tip">After each recorded call, your discovery score shows here: open questions, must-asks, how deep you went, and the openings you followed.</div></div>`;
  const trend = M.avg_before != null ? M.avg - M.avg_before : null;
  const habits = Object.entries(M.habits || {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  const must = Object.entries(M.missed_must || {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])[0];
  const name = k =>
    (typeof QP_HABIT !== 'undefined' && QP_HABIT[k]) ||
    (Questions.HABIT_NAME[k] || k).replace(/^./, c => c.toUpperCase());
  const btn = (kind, k) =>
    `<button class="btn small" data-act="qpfocus" data-kind="${kind}" data-k="${esc(k)}">Practice this</button>`;
  return `<div class="card" id="mcQuestions" style="display:grid;gap:8px"><div class="rec-top"><span class="eyebrow">Your questions${M.sample ? ' · Sample' : ''}</span><span class="pill ${M.avg >= 85 ? 'pass' : M.avg >= 70 ? 'warn' : 'fail'}" id="mdAvg">${M.avg}/100</span></div>
    <div class="tip">Discovery score, average of ${M.calls} call${M.calls > 1 ? 's' : ''}${trend != null ? ` · <b>${trend > 0 ? '▲ ' + trend : trend < 0 ? '▼ ' + -trend : 'same'}</b> vs. the ${M.days} days before` : ''}. ${M.questions ? `${Math.round((100 * M.open) / M.questions)}% of your ${M.questions} questions were open.` : ''}</div>
    ${habits.map(([k, n]) => `<div class="md-row"><div><b>${esc(name(k))}</b> ×${n}<div class="tip">${esc((Questions.HABIT_FIX || {})[k] || '')}</div></div>${btn('habit', k)}</div>`).join('')}
    ${must ? `<div class="md-row"><div><b>${esc(MD_MUST[must[0]] || must[0])} not asked</b> on ${must[1]} of ${M.calls} call${M.calls > 1 ? 's' : ''}</div>${btn('must', must[0])}</div>` : ''}
    ${!habits.length && !must ? '<div class="banner pass">No habits flagged and every must-ask covered. Keep going.</div>' : ''}</div>`;
}
/** The discovery line under a visit: its score, the best question, one missed door. */
function mdVisitHTML(M, id) {
  const v = M && (M.visits || []).find(x => x.id === id);
  if (!v) return '';
  const miss = (v.missed || [])[0];
  return `<div class="mc-line"><span>?</span><div><small>Discovery ${v.total}/100${v.tier ? ' · ' + esc(v.tier) : ''}</small>${v.best && v.best.text ? `Best question: “${esc(v.best.text)}”` : ''}${miss && miss.ask ? `<div class="tip">Missed opening (${esc(MD_MUST[miss.topic] || miss.topic)}). Next time: ${esc(miss.ask)}</div>` : ''}</div></div>`;
}

/** The one thing done well and the one thing to work on, from whatever the visit's score holds. */
function oneEach(v) {
  const pick = a => (Array.isArray(a) && a.length ? String(a[0]) : '');
  let good = pick(v.strengths),
    work = pick(v.improvements);
  const it = v.items;
  // sales scorecard: categories with points; best and weakest area
  if (Array.isArray(it) && it.length && it[0] && it[0].max) {
    const r = it
      .filter(c => c.max)
      .map(c => ({ n: c.name, f: c.pts / c.max }))
      .sort((a, b) => b.f - a.f);
    if (!good && r[0] && r[0].f >= 0.7) good = 'Strongest area: ' + r[0].n;
    if (!work && r.length) work = 'Work on: ' + r[r.length - 1].n;
  }
  // technician visit: missed steps
  if (!work && it && Array.isArray(it.missed) && it.missed.length) {
    const m = it.missed[0];
    work =
      typeof m === 'string'
        ? m
        : (m.what || m.step || 'A required step') + (m.step && m.what ? ' (' + m.step + ')' : '');
  }
  const c = v.compliance;
  if (!work && c && c.req > c.done)
    work = c.req - c.done + ' required item' + (c.req - c.done > 1 ? 's' : '') + ' left blank';
  if (!good && c && c.req && c.req === c.done) good = 'Every required item recorded';
  return { good, work };
}

function demoCalls() {
  const d = h => new Date(Date.now() - h * 3600e3).toISOString();
  return {
    sample: true,
    commitment: {
      text: 'Ask "how long do you plan to stay in the home?" on every call',
      focus: 'Discovery',
      by: LEAD,
      starts_at: d(48),
      ends_at: d(-24 * 5),
    },
    week: { visits: 9, avg_score: 78, required: 180, done: 171 },
    visits: [
      {
        id: 'demo1',
        track: 'tech',
        started_at: d(20),
        job: '48213',
        outcome: 'Follow-up scheduled',
        score: 74,
        strengths: ['Showed the capacitor reading next to the rating'],
        improvements: ['Duct static pressure not recorded'],
        headline: 'Weak run capacitor; they want to talk it over',
        followup: 'draft',
        leader_notes: [],
        reviewed: false,
      },
      {
        id: 'demo2',
        track: 'tech',
        started_at: d(26),
        job: '48190',
        outcome: 'Sold today',
        score: 91,
        strengths: ['Came back to their top concern (upstairs comfort) when presenting'],
        improvements: ['Offer monthly payments with the larger option'],
        headline: 'Chose Repair and protect with the plan',
        followup: 'sent',
        leader_notes: [{ text: 'Great job tying the options to the upstairs.', by: LEAD }],
        reviewed: true,
      },
      {
        id: 'demo3',
        track: 'tech',
        started_at: d(44),
        job: '48102',
        outcome: 'Tune-up only',
        score: 68,
        strengths: ['Every required item recorded'],
        improvements: ['Asked for a decision only once'],
        headline: 'Tune-up, no repairs needed',
        followup: 'sent',
        leader_notes: [],
        reviewed: false,
      },
    ],
  };
}

/** This week's commitment: from the server, or over the live link from a 1-on-1; the newer one wins. */
function currentCommitment(D) {
  const local = Services.store.get('whcoach_commit', null);
  let c = D && D.commitment;
  if (local && local.text && (!c || (local.at || 0) > Date.parse(c.starts_at || 0)))
    c = {
      text: local.text,
      focus: local.focus,
      support: local.support,
      by: local.by,
      starts_at: new Date(local.at || Date.now()).toISOString(),
    };
  return c;
}

function renderCalls() {
  const live = mcLive();
  if (live && MC.data === null && !MC.loading)
    loadCalls().then(() => {
      if (V.view === 'calls') renderCalls();
    });
  if (live && MD.data === null && !MD.loading)
    loadDiscovery().then(() => {
      if (V.view === 'calls') renderCalls();
    });
  const M = live ? MD.data : demoDiscovery();
  const D = live ? MC.data : demoCalls();
  const c = currentCommitment(D);
  const w = D && D.week;
  const lead = LEAD.charAt(0).toUpperCase() + LEAD.slice(1);
  const when = t =>
    new Date(t).toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  const pill = s =>
    s == null
      ? '<span class="pill plain">Not scored yet</span>'
      : `<span class="pill ${s >= 85 ? 'pass' : s >= 70 ? 'warn' : 'fail'}">${s}/100</span>`;
  const row = v => {
    const o = oneEach(v);
    const open = MC.open === v.id;
    const fu = live && window.FU ? FU.state[v.id] || {} : {};
    const sent = v.followup === 'sent' || (fu.comm && fu.comm.status === 'sent');
    return `<div class="card mc-call${open ? ' open' : ''}" data-mc="${esc(v.id)}">
      <button class="mc-head" data-act="mcopen" data-id="${esc(v.id)}" aria-expanded="${open}"><div><b>${esc(when(v.started_at))}</b><div class="muted" style="font-size:var(--fs-s)">${v.job ? 'Job ' + esc(v.job) + ' · ' : ''}${esc(v.outcome || (v.status === 'in_progress' ? 'In progress' : ''))}</div></div>
        <span style="display:flex;gap:6px;align-items:center">${D.sample ? '<span class="pill plain">Sample</span>' : ''}${pill(v.score)}</span></button>
      ${v.headline ? `<div style="font-size:var(--fs-m);margin-top:6px">${esc(v.headline)}</div>` : ''}
      ${o.good ? `<div class="mc-line good"><span>✓</span><div><small>Done well</small>${esc(o.good)}</div></div>` : ''}
      ${o.work ? `<div class="mc-line work"><span>→</span><div><small>To work on</small>${esc(o.work)}</div></div>` : ''}
      ${mdVisitHTML(M, v.id)}
      ${(v.leader_notes || []).map(n => `<div class="mc-line note"><span>✎</span><div><small>${esc(n.by || LEAD)}</small>${esc(n.text)}</div></div>`).join('')}
      <div class="mc-foot">${v.reviewed ? '<span class="pill ai">Reviewed</span>' : ''}${sent ? '<span class="pill pass">Follow-up sent</span>' : v.followup === 'draft' ? '<span class="pill warn">Follow-up not sent</span>' : ''}</div>
      ${
        open
          ? `<div class="mc-more">${
              live
                ? fu.summary || fu.comm
                  ? window.FU
                    ? FU.summaryHTML(fu.summary) + FU.draftHTML(v.id)
                    : ''
                  : fu.tries
                    ? '<div class="tip">No summary for this visit yet.</div>'
                    : '<div class="tip">Loading…</div>'
                : '<div class="tip">After a real visit, its summary and the follow-up draft show here. An unsent follow-up can still be sent from here.</div>'
            }</div>`
          : ''
      }
    </div>`;
  };
  $('#app').innerHTML = `<div class="page">
    <header class="pagehead"><span class="eyebrow">Your last 30 days</span>${D && D.sample ? '<span class="mockflag">Sample</span>' : ''}</header>
    <h1 class="hello" style="margin-bottom:8px">My calls</h1>
    <p class="muted" id="mcSame" style="margin:0 0 24px">${esc(lead)} sees the same scores and notes you see here.</p>
    ${
      c && c.text
        ? `<div class="card mc-commit" id="mcCommit"><span class="eyebrow">This week's commitment${c.by ? ' · with ' + esc(String(c.by).split(' ')[0]) : ''}</span><h3 style="margin-top:4px">${esc(c.text)}</h3>${c.focus ? `<div class="tip">Focus: ${esc(c.focus)}</div>` : ''}${(c.support || []).length ? `<div class="tip">${esc(lead)} will help: ${c.support.map(esc).join('; ')}</div>` : ''}</div>`
        : `<div class="card mc-commit" id="mcCommit"><span class="eyebrow">This week's commitment</span><div class="tip">None yet. You set one with ${esc(lead)} in your next 1-on-1.</div></div>`
    }
    ${w && w.visits ? `<div class="mc-week" id="mcWeek"><div><b>${w.visits}</b><small>visits this week</small></div><div><b>${w.avg_score != null ? w.avg_score : '–'}</b><small>average score</small></div><div><b>${w.required ? Math.round((w.done / w.required) * 100) + '%' : '–'}</b><small>required items done</small></div></div>` : ''}
    ${mdHTML(M)}
    ${typeof qpCallsHTML === 'function' ? qpCallsHTML() : ''}
    ${MC.err ? `<div class="cue warn">${esc(MC.err)}</div>` : ''}
    ${!D ? '<div class="card"><div class="muted">Loading your calls…</div></div>' : (D.visits || []).length ? D.visits.map(row).join('') : '<div class="card"><div class="muted">No visits in the last 30 days yet. They show here as soon as you finish one.</div></div>'}
    ${live ? '<button class="btn" data-act="mcreload" style="margin-top:8px">Refresh</button>' : ''}
  </div>`;
}
Object.assign(ACT, {
  mcopen: a => {
    const id = a.dataset.id;
    MC.open = MC.open === id ? null : id;
    if (MC.open && mcLive() && window.FU)
      FU.load(id).then(() => {
        if (V.view === 'calls') renderCalls();
      });
    renderCalls();
  },
  mcreload: () => {
    MC.data = null;
    MD.data = null;
    renderCalls();
  },
});
