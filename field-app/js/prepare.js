/* =========================================================
   Whole-Home Coach: the Prepare step (field app only; The Expert in the Room, 0.45.0)
   ---------------------------------------------------------
   Step 1 asks the rep to pick a question from their last visit to ask better today. This is where they pick it.
   - The card shows up to two weak questions from their latest reviewed sales visit (my_discovery(): the server keeps
     them with the discovery score), what weakened each, and an approved question of the template on the same subject.
     Nothing here is written by AI. No visit to review: a starter question. Nothing weak: their best question, and one
     a level deeper. No signal: the last review kept on this device.
   - One tap fills the step's own fields (e_better_q, and the e_recap tick), so the finish line works as before.
   - During the visit the question shows in the step it belongs to, under the Next question card, and never replaces it.
     It gets a check when the app hears it (QEUI.sync) or the rep taps it.
   - record() is saved with the visit (field_data.prepare) for the leader's visit page and the next Prepare step. These
     questions are company data only: they never reach the learning store (backend migration 030).
   It works on any step with the field e_better_q, so copies of the template have it too.
   ========================================================= */
const PREP = (() => {
  const FIELD = 'e_better_q',
    RECAP = 'e_recap',
    KEY = 'whcoach_prepare',
    STARTER = 'x5.30';
  const DRAWN = new Set([FIELD, RECAP]); // fields the card draws
  const WHY = {
    leading: ['Leading.', 'It invites a quick “yes,” and the topic closes.'],
    closed: ['Closed.', 'A yes or no tells you very little.'],
    stacked: ['Two questions at once.', 'They answer the last one, and the first is lost.'],
  };
  const TOPIC = {
    system: 'the system',
    comfort: 'comfort',
    dust: 'dust',
    bills: 'their bills',
    household: 'their family',
    repairs: 'repairs',
    noise: 'the noise',
    hot_water: 'hot water',
    water_quality: 'their water',
    electrical: 'the electrical',
  };
  const on = s => !!s && !!window.Questions && (s.fields || []).some(f => f.id === FIELD);
  const active = () => typeof P !== 'undefined' && !!P && P.steps.some(on);
  const live = () => !!(window.Backend && Backend.status().on && Backend.me());
  const val = () => String((F.data || {})[FIELD] || '').trim();
  const day = t => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const quote = t => `“${esc(t)}”`;

  /* ---------- the last review: from the server, else the one kept on this device ---------- */
  let L = { visit: null, busy: false }; // which visit the review was fetched for
  const who = () => (live() ? Backend.me().id : 'demo');
  /** What this device keeps for this person: {who, review, picks}. Another person signing in starts empty. */
  function kept() {
    const k = Services.store.get(KEY, null);
    return k && k.who === who() ? k : { who: who(), review: null, picks: [] };
  }
  const keep = part => Services.store.set(KEY, Object.assign(kept(), part));
  /** Only what the card needs. A visit scored before 0.45.0 has no list of weak questions, so it cannot be reviewed. */
  function fromServer(d) {
    const v = (d.visits || []).find(x => x.track === 'sales' && x.id !== F.iid && Array.isArray(x.weak));
    return {
      review: v ? { id: v.id, at: v.started_at, weak: v.weak, best: v.best || null } : null,
      picks: (d.picks || []).map(x => ({ visit: x.id, at: x.started_at, q: x.q, asked: !!x.asked })),
    };
  }
  async function load() {
    const visit = visitId();
    if (!live() || L.busy || L.visit === visit) return;
    L = { visit, busy: true };
    const me = who();
    try {
      const { data, error } = await Backend.db().rpc('my_discovery', { p_days: 30 });
      if (!error && data && me === who()) {
        const got = fromServer(data),
          here = kept().picks;
        // a visit that has not been sent yet is only on this device
        const asked = x => x.asked || here.some(y => y.visit === x.visit && y.asked);
        const picks = got.picks.map(x => Object.assign(x, { asked: asked(x) }));
        keep({ review: got.review, picks: picks.concat(here.filter(x => !picks.some(y => y.visit === x.visit))) });
      }
    } catch (e) {} // no signal: the review kept on this device
    L.busy = false;
    if (V.view === 'visit' && F.screen === 'step' && on(curStep())) refresh();
  }
  const recent = at => Date.now() - Date.parse(at) < 30 * 864e5;
  function review() {
    if (!live()) return demo();
    const r = kept().review;
    return r && recent(r.at) ? r : null;
  }
  const demo = () => ({
    sample: true,
    at: new Date(Date.now() - 864e5).toISOString(),
    weak: [
      { kind: 'leading', text: 'Are you happy with your power bills?', topic: 'bills', better: 'x5.14' },
      { kind: 'closed', text: 'Do you have a lot of dust?', topic: 'dust', better: 'x5.13' },
    ],
    best: null,
  });

  /* ---------- this visit's question ---------- */
  /** F.prep: {visit, q, id, kind, from, step, asked, writing, draft}. from: review | starter | deeper | own */
  const G = () => F.prep || (F.prep = {});
  const visitId = () => F.iid || (G().visit = G().visit || 'd' + Date.now());
  /** The template's question as said today. */
  const wording = id => {
    const r = Questions.expertRow(id);
    return r ? r.text.replace('{season}', Questions.season({ month: new Date().getMonth() + 1 })) : null;
  };
  /** The step a question belongs to: the one whose question set has it, else Discovery. */
  function stepFor(id) {
    const row = id && Questions.expertRow(id),
      find = set => P.steps.find(s => s.questionSet === 'expert.' + set);
    const s = (row && find(row.set)) || find('discovery');
    return s ? s.id : null;
  }
  /** The template question a rep's own words match, so it comes back in the right step. */
  function idOf(q) {
    const r = Questions.QE_EXPERT.find(x => x.type !== 'label' && Questions.alike(x.text, q, true) >= 0.8);
    return r ? r.id : null;
  }
  function choose(q, x) {
    const g = G();
    visitId();
    Object.assign(g, { q, kind: null, asked: null, writing: false, draft: '' }, x);
    g.id = g.id || idOf(q);
    g.step = stepFor(g.id);
    F.data[FIELD] = q;
    if (curStep().fields.some(f => f.id === RECAP)) F.data[RECAP] = 'done';
    remember();
  }
  function unchoose() {
    Object.assign(G(), { q: null, id: null, kind: null, asked: null });
    delete F.data[FIELD];
    delete F.data[RECAP];
    remember();
  }
  /** Keep this visit's pick on the device for the next Prepare step. */
  function remember() {
    const g = G(),
      visit = visitId(),
      rest = kept().picks.filter(x => x.visit !== visit);
    const now = g.q ? [{ visit, at: new Date().toISOString(), q: g.q, asked: !!g.asked }] : [];
    keep({ picks: now.concat(rest).slice(0, 4) });
  }
  /** The question they picked before their previous visit, or null. */
  const lastPick = () =>
    kept()
      .picks.filter(x => x.visit !== visitId() && recent(x.at))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] || null;

  /** Called before a step is drawn: fetch the review, and take in an answer the card did not fill ("Fill demo values"). */
  function prepare(s) {
    if (on(s)) load();
    const q = active() && val();
    if (q && q !== G().q) {
      Object.assign(G(), { q, id: idOf(q), kind: null, from: 'own', asked: null });
      G().step = stepFor(G().id);
      remember();
    }
  }
  function markAsked(step) {
    G().asked = { step: (step && step.title) || null, at: clock() };
    remember();
  }
  /** Every line the rep says (QEUI). On the Prepare step they may only be practicing it out loud. */
  function heard(step, text, saidIn) {
    const g = F.prep;
    if (!g || !g.q || g.asked || !active()) return;
    const where = P.steps.find(s => s.id === saidIn) || step; // a line can be read after the rep has moved on
    if (on(where)) return;
    const said = Questions.asks(text).concat(text);
    if (said.some(t => Questions.alike(t, g.q, true) >= 0.6)) markAsked(where);
  }

  /* ---------- the card on step 1 ---------- */
  const card = body => `<section class="cap prep" id="prepCard" aria-labelledby="prepH">${body}</section>`;
  const head = (title, tag) =>
    `<div class="cap-head"><h3 id="prepH">${title}</h3>${tag ? '<span class="pill plain">Sample</span>' : ''}</div>`;
  const use = (q, attrs) => `<button class="btn primary" data-act="prepuse" ${attrs}>Use this today</button>`;
  const better = (label, id, attrs) =>
    `<div class="prep-ask"><span>${label}</span><p>${quote(wording(id))}</p><div>${use(wording(id), `data-id="${esc(id)}" ${attrs}`)}</div></div>`;
  function weakHTML(w, i) {
    const [name, why] =
      w.kind === 'opening'
        ? ['Missed opening.', `They had just told you more about ${TOPIC[w.topic] || 'it'}.`]
        : WHY[w.kind] || ['', ''];
    const fix = (Questions.HABIT_FIX || {})[w.kind];
    const has = w.better && wording(w.better);
    return `<li><div class="prep-said"><span>You asked</span><p>${quote(w.text)}</p></div>
      <p class="prep-why"><b>${name}</b> ${esc(why)}</p>
      ${has ? better('Ask this instead', w.better, `data-from="review" data-kind="${esc(w.kind)}"`) : `<div class="prep-ask"><span>Try it your way</span>${fix ? `<p class="prep-tip">${esc(fix)}</p>` : ''}<div><button class="btn primary" data-act="prepwrite" data-kind="${esc(w.kind)}">Write a better one</button></div></div>`}</li>`;
  }
  /** One gentle tip on the question they are typing, from the six rules. */
  function tip(text) {
    const t = String(text || '').trim();
    if (t.split(/\s+/).length < 3) return '';
    const flags = Questions.checkQuestion(/\?$/.test(t) ? t : t + '?', { track: 'sales' }).flags;
    return flags.length ? flags[0].fix : '';
  }
  function writeHTML(g) {
    if (!g.writing) return `<div class="prep-own"><button class="btn" data-act="prepwrite">Write my own</button></div>`;
    return `<div class="prep-own"><label for="prepOwn">The question I will ask better today</label>
      <textarea class="textarea" id="prepOwn" data-prep="1" rows="2" maxlength="200">${esc(g.draft || '')}</textarea>
      <p class="prep-tip" id="prepTip" role="status">${esc(tip(g.draft))}</p>
      <div class="cap-acts"><button class="btn primary" data-act="prepown">Use this today</button><button class="btn" data-act="prepcancel">Cancel</button></div></div>`;
  }
  function lastHTML() {
    const x = lastPick();
    return x
      ? `<div class="prep-last ${x.asked ? 'done' : ''}" id="prepLast"><span class="prep-mark" aria-hidden="true">${x.asked ? '✓' : ''}</span><p>Last time you picked ${quote(x.q)} <b>${x.asked ? 'You asked it.' : 'The app didn’t hear you ask it.'}</b></p></div>`
      : '';
  }
  function reviewHTML() {
    const r = review();
    const starter = better('Ask this today', STARTER, 'data-from="starter"');
    if (!r)
      return L.busy
        ? '<p class="prep-from" role="status">Getting your last visit…</p>'
        : `<p class="prep-from">No recorded visit to review yet. Start with one that opens people up:</p>${starter}`;
    const from = `From your visit on ${esc(day(r.at))}.`;
    const weak = r.weak.slice(0, 2);
    if (weak.length)
      return `<p class="prep-from">${from} ${weak.length > 1 ? '<span>Pick one.</span>' : ''}</p><ol class="prep-list">${weak.map(weakHTML).join('')}</ol>`;
    const best = r.best && r.best.text && !Questions.painful(r.best.text) ? r.best : null;
    if (!best) return `<p class="prep-from">${from} Nothing to fix. Try this one today:</p>${starter}`;
    return `<p class="prep-from">${from}</p><div class="prep-said"><span>Your best question last time</span><p>${quote(best.text)}</p></div>
      ${better('Go one level deeper', Questions.deeper(best.rung), 'data-from="deeper"')}`;
  }
  function cardHTML(s) {
    if (!on(s)) return '';
    const g = G(),
      sample = !live();
    if (g.q) {
      const at = P.steps.find(x => x.id === g.step);
      return card(`${head('Today’s question')}
        <div class="prep-done"><span class="prep-mark" aria-hidden="true">✓</span><p>${quote(g.q)}</p></div>
        ${at ? `<p class="prep-from">The app shows it again in ${esc(at.title)}, where it belongs.</p>` : ''}
        <div><button class="btn" data-act="prepchange">Change</button></div>`);
    }
    return card(head('Ask one better today', sample) + lastHTML() + reviewHTML() + writeHTML(g));
  }

  /* ---------- during the visit ---------- */
  function stripHTML(s) {
    const g = F.prep;
    if (!g || !g.q || !s || s.id !== g.step || !active()) return '';
    const done = !!g.asked;
    return `<button class="prep-strip ${done ? 'done' : ''}" id="prepStrip" data-act="prepasked" aria-pressed="${done}">
      <span class="prep-mark" aria-hidden="true">${done ? '✓' : ''}</span><span><b>Today’s question${done ? ', asked' : ''}</b>${quote(g.q)}</span></button>`;
  }
  /** Saved with the visit: the question, the habit it works on, and whether it was asked. */
  function record() {
    const g = F.prep;
    if (!g || !g.q || !active()) return undefined;
    return {
      v: 1,
      q: g.q,
      id: g.id || null,
      from: g.from || 'own',
      kind: g.kind || null,
      asked: !!g.asked,
      step: (g.asked && g.asked.step) || null,
      at: (g.asked && g.asked.at) || null,
    };
  }

  document.addEventListener('input', e => {
    if (!(e.target.dataset || {}).prep) return;
    G().draft = e.target.value;
    const t = document.getElementById('prepTip');
    if (t) t.textContent = tip(e.target.value);
  });
  const act = fn => a => {
    fn(a);
    renderField._keep = true;
    renderField();
  };
  Object.assign(ACT, {
    prepuse: act(a => {
      const { id, from, kind } = a.dataset;
      choose(wording(id), { id, from, kind: kind || null });
    }),
    prepwrite: a => {
      act(() => Object.assign(G(), { writing: true, ownKind: a.dataset.kind || null }))(a);
      const el = document.getElementById('prepOwn');
      if (el) el.focus();
    },
    prepcancel: act(() => Object.assign(G(), { writing: false, draft: '' })),
    prepown: act(() => {
      const q = String(G().draft || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (q) choose(q, { id: null, from: 'own', kind: G().ownKind || null });
    }),
    prepchange: act(unchoose),
    prepasked: act(() => {
      if (G().asked) {
        G().asked = null;
        remember();
      } else markAsked(curStep());
    }),
  });
  return { DRAWN, on, prepare, heard, cardHTML, stripHTML, record };
})();
window.PREP = PREP;
