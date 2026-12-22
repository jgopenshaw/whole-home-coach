/* =========================================================
   Leader console: sales rep track
   - Live coach triggers: runs each phone's live transcript (and the
     console's own demo visit) through the triggers on its template,
     shows what fired on the live monitor, and sends the prompt to
     the rep's phone (automatically, or one tap).
   - Scorecard edits by the pod leader, weekly scores per rep.
   - The 15-minute 1-on-1 manager coaching script, filled in from
     the rep's scorecard, with a 7-day commitment sent to the phone.
   ========================================================= */
const FIRED = {}; // techId | 'demo' -> {t0, memo:{key: fired}}
function firedList(id) {
  const f = FIRED[id];
  return f ? Object.values(f.memo).sort((a, b) => a.t - b.t) : [];
}
function trigAuto() {
  return Services.store.get('whcoach_trig_auto', true) !== false;
}
function procForSnap(s) {
  const pr = s.proc || {};
  return (pr.id && tplById(pr.id)) || tplActive(pr.track || 'tech');
}
function scanRemote(id) {
  const r = REMOTE[id];
  if (!r) return;
  const s = r.s;
  if (!s.tx || s.screen === 'brief') return;
  const proc = procForSnap(s);
  if (!proc || !proc.steps.some(x => (x.triggers || []).length)) return;
  if (!FIRED[id] || FIRED[id].t0 !== s.t0) FIRED[id] = { t0: s.t0, memo: {} };
  const fresh = trigScan(FIRED[id].memo, proc, {
    tx: s.tx,
    data: s.data,
    screen: s.screen,
    idx: s.idx,
    order: (s.steps || []).map(x => x.id),
  });
  for (const m of fresh) if (trigAuto()) sendTrig(id, m, true);
  if (fresh.length && V.view === 'monitor')
    toast(`${(s.tech || 'Rep').split(' ')[0]}: ${fresh[fresh.length - 1].label}`);
  if (s.screen === 'sync' && trackOf(proc) === 'sales')
    recordScore(id + ':' + s.t0, s.tech || id, { tx: s.tx, data: s.data, leadDiscount: s.discount }, firedList(id));
}
function scanDemo() {
  if (F.screen === 'brief' || !P.steps.some(x => (x.triggers || []).length)) return;
  if (!FIRED.demo || FIRED.demo.f !== F) FIRED.demo = { t0: F.t0, f: F, memo: {} };
  const fresh = trigScan(
    FIRED.demo.memo,
    P,
    { tx: F.tx, data: F.data, screen: F.screen, idx: F.idx, order: visibleSteps().map(x => x.id) },
    clock()
  );
  for (const m of fresh) if (trigAuto()) sendTrig('demo', m, true);
  if (fresh.length && V.view === 'monitor') {
    toast(`Dylan: ${fresh[fresh.length - 1].label}`);
    renderMonitor();
  }
  if (F.screen === 'sync' && trackOf(P) === 'sales') recordScore('demo:' + F.t0, 'Dylan R.', F, firedList('demo'));
}
setInterval(scanDemo, 1000);
function sendTrig(id, m, quiet) {
  m.sent = true;
  if (id === 'demo') {
    F.cue = { text: m.prompt, at: clock(), trig: m.label };
    F.tx.push({ cue: m.prompt, at: clock() });
    if (!quiet) toast("Prompt shown on Dylan's screen (demo)");
    if (V.view === 'monitor') renderMonitor();
    return;
  }
  // a live prompt is only useful in the moment: kept and resent for a short while like any leader message
  Relay.sendReliable('tech/' + id + '/inbox', { type: 'cue', text: m.prompt, label: m.label, key: m.key }).then(ok => {
    if (!quiet)
      toast(
        ok
          ? 'Prompt sent to ' + ((REMOTE[id] && REMOTE[id].s.tech) || 'the rep')
          : 'Prompt saved. It goes to the phone when the live link is back.'
      );
  });
}
function trigCard(id, first) {
  const list = firedList(id).slice().reverse();
  return `<div class="card" style="display:grid;gap:8px"><div class="rec-top"><h3>Live coach triggers</h3>
    <label class="req" style="font-size:var(--fs-xs)"><input type="checkbox" id="trigAuto" ${trigAuto() ? 'checked' : ''}> Send to ${esc(first || 'rep')} automatically</label></div>
    ${
      list.length
        ? '<div class="trigbox">' +
          list
            .map(
              m => `<div class="alert"><div class="alert-h"><b>${esc(m.label)}</b><span class="pill plain">${esc(m.step)}${m.at ? ' · ' + esc(m.at) : ''}</span></div>
      ${m.quote ? `<div class="tip">"${esc(m.quote)}"</div>` : m.ratio != null ? `<div class="tip">Rep talk time ${m.ratio}%</div>` : ''}
      <div><b style="font-weight:600">Prompt:</b> ${esc(m.prompt)}</div>
      <div>${m.sent ? `<span class="pill pass">Sent to ${esc(first || 'rep')}</span>` : `<button class="btn small primary" data-act="tsend" data-t="${esc(id)}" data-k="${esc(m.key)}">Send to ${esc(first || 'rep')}</button>`}</div></div>`
            )
            .join('') +
          '</div>'
        : '<div class="empty">Nothing yet. Triggers on this template watch the transcript as it comes in.</div>'
    }</div>`;
}
Object.assign(ACT, {
  tsend: a => {
    const f = FIRED[a.dataset.t];
    const m = f && f.memo[a.dataset.k];
    if (!m) return;
    sendTrig(a.dataset.t, m);
    renderMonitor();
  },
  autoplaysales: () => startDemo('sales'),
  autoplaytech: () => startDemo('tech'),
});
function startDemo(tr) {
  F.auto = false;
  F.timers.forEach(clearTimeout);
  V.demoTrack = tr;
  V.mon = 'dylan'; // open Dylan's visit so the leader watches the demo play out
  Services.store.set('whcoach_demo_track', tr);
  P = tplActive(tr);
  F = freshVisit(tr === 'sales' ? Services.jobs.byId('st-48255') : null);
  delete FIRED.demo;
  autoplay();
}

/* ---------- scores: leader edits and weekly history ---------- */
function scoreAdjust(item, val) {
  const key = V.scKey;
  if (!key) return;
  const all = Services.store.get('whcoach_score_adj', {});
  const a = (all[key] = all[key] || {});
  if (val === '' || val == null) delete a[item];
  else a[item] = +val;
  Services.store.set('whcoach_score_adj', all);
  renderCoaching();
}
function recordScore(key, rep, v, fired) {
  const all = Services.store.get('whcoach_sales_scores', []);
  if (all.some(x => x.key === key)) return;
  const adj = (Services.store.get('whcoach_score_adj', {}) || {})[key];
  const sc = salesScore(v, fired, adj);
  all.unshift({
    key,
    rep,
    at: Date.now(),
    total: sc.total,
    cats: sc.cats.map(c => ({ key: c.key, pts: c.pts, max: c.max })),
  });
  Services.store.set('whcoach_sales_scores', all.slice(0, 300));
}
function weekly(rep) {
  const wk = Date.now() - 7 * 864e5;
  const xs = Services.store.get('whcoach_sales_scores', []).filter(x => x.rep === rep && x.at >= wk);
  return xs.length ? { n: xs.length, avg: Math.round(xs.reduce((t, x) => t + x.total, 0) / xs.length) } : null;
}

/* ---------- 15-minute 1-on-1 manager coaching script ---------- */
const COACH_TIPS = {
  drivers: [
    'Ask one more "why" before moving on: "What would that change for you day to day?"',
    'On every call this week I will ask how long they plan to stay and what they would change about the home before I talk equipment.',
  ],
  dm: [
    'Say the agenda out loud and ask "Who else will be part of this decision?" before any price or specs.',
    'On every call this week I will set the agenda and confirm every decision-maker in the first 5 minutes.',
  ],
  tie: [
    'Every finding gets one sentence on what it means for their comfort, safety or monthly cost.',
    'Every finding I show this week gets one sentence tying it back to what they told me matters.',
  ],
  tiers: [
    'Open with Best and its monthly payment, then Better and Good. Never a single quote.',
    'On every call this week I will present Best first, then Better and Good.',
  ],
  monthly: [
    'Say the monthly payment before the total, and the outcome before the spec.',
    'On every option this week I will say the monthly payment and the outcome before the total and the specs.',
  ],
  pace: [
    'After each option, stop and ask a question. Let the silence work.',
    'After each option this week I will stop and ask a question before I keep going.',
  ],
  calm: [
    'Repeat the objection back calmly before you answer it.',
    'When I hear an objection this week I will repeat it back calmly before I respond.',
  ],
  isolate: [
    'Ask "Other than that, is there anything else that would keep you from moving forward?" before solving.',
    'Before I solve any objection this week I will isolate it: "Other than that, is there anything else?"',
  ],
  margin: [
    'No incentive until the objection is isolated, and only within approval rules.',
    'This week I will not offer a discount or incentive until I have isolated the objection.',
  ],
  ask: [
    'Ask "Which option would you like to move forward with?" and stop talking.',
    'On every call this week I will ask directly which option they want to move forward with.',
  ],
  handoff: [
    'Review scope, financing and timeline out loud, then write the handoff note before you leave the driveway.',
    'Every sold job this week gets scope, financing and timeline reviewed out loud and a complete handoff note.',
  ],
};
const OO_SECTIONS = [
  { min: 2, title: 'Set the frame', tag: "Collaborate, don't audit" },
  { min: 3, title: 'Review the score and highlight a win first', tag: "Reinforce what's working" },
  { min: 5, title: 'Pick ONE focus area from the scorecard', tag: 'Isolate the biggest lever' },
  { min: 3, title: 'Lock in a 7-day commitment and next step', tag: 'Keep it simple' },
];
const SUPPORT = ['Pricing clarity', 'Financing options', 'Ride-along', 'Role-play'];
function ooState() {
  return V.oo || (V.oo = { on: false, start: 0, el: 0, support: [], flag: true, text: null });
}
function ooElapsed() {
  const o = ooState();
  return o.el + (o.on ? Date.now() - o.start : 0);
}
function mmss(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
setInterval(() => {
  if (V.view === 'coaching' && ooState().on) {
    const el = document.getElementById('ooClock');
    if (el) el.textContent = mmss(ooElapsed());
    const sec = ooSection();
    document.querySelectorAll('.oo-sec').forEach((n, i) => n.classList.toggle('now', i === sec));
  }
}, 1000);
function ooSection() {
  const m = ooElapsed() / 60000;
  let acc = 0;
  for (let i = 0; i < OO_SECTIONS.length; i++) {
    acc += OO_SECTIONS[i].min;
    if (m < acc) return i;
  }
  return OO_SECTIONS.length - 1;
}
function oneOnOneHTML(sc, src) {
  const o = ooState();
  const rep = src.who;
  const first = rep.split(' ')[0];
  const wk = weekly(rep);
  const focus = sc.focus;
  const tip = focus && COACH_TIPS[focus.id];
  const text = o.text != null ? o.text : tip ? tip[1] : '';
  const sec = o.on || o.el ? ooSection() : -1;
  const mom = m =>
    m
      ? `<div class="quote" style="font-size:var(--fs-m)">${m.at ? `<span class="mono">${esc(m.at)}</span> · ` : ''}"${esc(m.text)}"</div>`
      : '';
  const saved = (Services.store.get('whcoach_commits', {}) || {})[rep];
  const job = src.job || {};
  const dm = src.v.data && src.v.data.f_dm;
  return `<div class="card full oo" style="display:grid;gap:12px">
   <div class="rec-top"><div><span class="eyebrow">Manager coaching script</span><h3>15-minute 1-on-1 with ${esc(first)}</h3></div>
    <div style="display:flex;gap:8px;align-items:center"><span class="mono" id="ooClock" style="font-size:var(--fs-2xl)">${mmss(ooElapsed())}</span><span class="muted">/ 15:00</span>
     <button class="btn small ${o.on ? '' : 'primary'}" data-act="ootimer">${o.on ? 'Pause' : o.el ? 'Resume' : 'Start 1-on-1'}</button>${o.el || o.on ? '<button class="btn small ghost" data-act="ooreset">Reset</button>' : ''}</div></div>
   <div class="tip">Context first: ${esc(job.booked || 'lead source not recorded')}${dm ? ` · decision-makers: ${esc(dm)}` : ''}. Judge the habits, not only whether it closed on the spot.</div>
   <div class="oo-grid">
    <div class="oo-sec ${sec === 0 ? 'now' : ''}"><div class="oo-h"><b>1. ${OO_SECTIONS[0].title}</b><span class="pill plain">2 min · ${OO_SECTIONS[0].tag}</span></div>
     <div class="say">"This isn't an audit. Let's look at a couple of real moments from your calls in Whole-Home Coach, call out what's working, and pick one habit to sharpen over the next 7 days."</div></div>
    <div class="oo-sec ${sec === 1 ? 'now' : ''}"><div class="oo-h"><b>2. ${OO_SECTIONS[1].title}</b><span class="pill plain">3 min · ${OO_SECTIONS[1].tag}</span></div>
     <div>Weekly score: <b>${wk ? wk.avg : sc.total}</b>/100${wk ? ` across ${wk.n} call${wk.n > 1 ? 's' : ''}` : ' (this call)'} · <span class="pill ${scTier(wk ? wk.avg : sc.total).cls}">${scTier(wk ? wk.avg : sc.total).name}</span></div>
     <div>Strongest category: <b>${esc(sc.strongest.name)}</b> (${sc.strongest.pts}/${sc.strongest.max})</div>
     ${sc.win ? `<div>Win to play back: <b>${esc(sc.win.label)}</b>. ${esc(sc.win.why || '')}</div>${mom(sc.win.moment)}` : ''}
     <div class="say">Ask: "How did that feel in the moment?"</div></div>
    <div class="oo-sec ${sec === 2 ? 'now' : ''}"><div class="oo-h"><b>3. ${OO_SECTIONS[2].title}</b><span class="pill plain">5 min · ${OO_SECTIONS[2].tag}</span></div>
     ${
       focus
         ? `<div>Lowest category: <b>${esc(sc.weakest.name)}</b> (${sc.weakest.pts}/${sc.weakest.max}). Behavior gap: <b>${esc(focus.label)}</b> (${focus.pts}/${focus.max}). ${esc(focus.why || '')}</div>${mom(focus.moment)}
     <div class="say">Ask first: "How would you rephrase or handle those 30 seconds?" Then coach briefly: ${esc(tip ? tip[0] : focus.desc)}</div>`
         : '<div>Every line scored full marks. Pick a talk track to refine or a way to raise the average ticket.</div>'
     }</div>
    <div class="oo-sec ${sec === 3 ? 'now' : ''}"><div class="oo-h"><b>4. ${OO_SECTIONS[3].title}</b><span class="pill plain">3 min · ${OO_SECTIONS[3].tag}</span></div>
     <label class="lbl"><span>The one habit for the next 7 days (one sentence)</span><input class="input" id="ooText" value="${esc(text)}" placeholder="On every call this week I will…"></label>
     <div class="lbl"><span>What support do they need?</span><div class="cond">${SUPPORT.map(x => `<label><input type="checkbox" data-oosup="${esc(x)}" ${o.support.includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}</div></div>
     <label class="req"><input type="checkbox" id="ooFlag" ${o.flag ? 'checked' : ''}> Flag ${esc(first)}'s calls this week to track the habit</label>
     <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn primary" data-act="oosave">Save and send to ${esc(first)}'s phone</button>${saved ? `<span class="tip">Last commitment (${new Date(saved.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}): "${esc(saved.text)}"</span>` : ''}</div></div>
   </div>
   <div class="tip"><b>Guardrails.</b> Rule of One: one primary habit per week. Anchor feedback to specific conversation moments, not personality traits. Account for lead source and decision-maker context rather than judging only by whether the deal closed on the spot.</div>
  </div>`;
}
Object.assign(ACT, {
  ootimer: () => {
    const o = ooState();
    if (o.on) {
      o.el += Date.now() - o.start;
      o.on = false;
    } else {
      o.start = Date.now();
      o.on = true;
    }
    renderCoaching();
  },
  ooreset: () => {
    const o = ooState();
    o.on = false;
    o.el = 0;
    renderCoaching();
  },
  oosave: () => {
    const o = ooState();
    const text = (o.text != null ? o.text : (document.getElementById('ooText') || {}).value || '').trim();
    if (!text) return toast('Write the one habit first');
    const rep = V.scRep || 'Rep';
    const c = {
      type: 'commit',
      text,
      support: o.support.slice(),
      flag: o.flag,
      focus: V.scFocus || '',
      at: Date.now(),
      by: LEAD,
    };
    const all = Services.store.get('whcoach_commits', {});
    all[rep] = c;
    Services.store.set('whcoach_commits', all);
    if (V.scTech && V.scTech !== 'demo')
      Relay.sendReliable('tech/' + V.scTech + '/inbox', c).then(ok =>
        toast(
          ok
            ? `Sent to ${rep.split(' ')[0]}'s phone. It shows on their Today and Coaching pages.`
            : 'Saved. It goes to the phone as soon as the live link is back.'
        )
      );
    else toast(`Saved for ${rep}. Open the visit from a live phone to send it there.`);
    renderCoaching();
  },
});
document.addEventListener('input', e => {
  if (e.target.id === 'ooText') ooState().text = e.target.value;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.oosup) {
    const o = ooState();
    o.support = t.checked
      ? [...new Set(o.support.concat(t.dataset.oosup))]
      : o.support.filter(x => x !== t.dataset.oosup);
  }
  if (t.id === 'ooFlag') ooState().flag = t.checked;
});
