/* Leader console: the live monitor (console only). Every visit in progress, the live link to real phones,
   coaching messages, and the Question coach's Ask this next. Loaded right after js/views.js. */
/* =========================================================
   Live monitor (pod leader)
   ========================================================= */
const T0 = Date.now();
const TEAM = [
  { id: 'dylan', name: 'Dylan R.', live: true },
  {
    id: 'jordan',
    name: 'Jordan P.',
    home: 'Nguyen residence',
    job: 'AC replacement consult',
    mins: 38,
    stepN: 7,
    heat: 'Hot',
    value: 14200,
    status: 'need',
    statusText: 'Asking you for 8% off to close',
    miss: [
      {
        step: 'Review findings with the homeowner',
        what: 'Step skipped. Went straight from checks to price.',
        by: 'AI caught',
      },
    ],
    lines: [
      ['H', 'We got two other quotes already, honestly.'],
      ['T', 'Totally fair. Can I show you what is different about ours?'],
      ['H', 'The other guy was almost two grand less.'],
      ['T', 'Let me check with my manager on what I can do.'],
    ],
  },
  {
    id: 'alexis',
    name: 'Alexis M.',
    home: 'Brooks residence',
    job: 'Tune-up',
    mins: 22,
    stepN: 3,
    heat: 'Warm',
    value: 0,
    status: 'ai',
    statusText: 'Coach answered 4, none sent to you',
    miss: [],
    lines: [
      ['T', 'Your temperature split is right where it should be.'],
      ['H', 'Good, it has been running a lot.'],
      ['T', 'I am going to check the drain line next.'],
    ],
  },
  {
    id: 'sam',
    name: 'Sam T.',
    home: 'Ortiz residence',
    job: 'Tune-up, gas furnace',
    mins: 47,
    stepN: 6,
    heat: 'Warm',
    value: 0,
    status: 'ai',
    statusText: 'Coach handling',
    miss: [{ step: 'Gas heating checks', what: 'CO reading in home not recorded (safety, required)', by: 'AI caught' }],
    lines: [
      ['T', 'Furnace lights fine, flame looks good.'],
      ['H', 'Do we need to do anything with the vent?'],
      ['T', 'Vent slope looks right. I am moving on to options.'],
    ],
  },
  {
    id: 'riley',
    name: 'Riley K.',
    home: 'Chen residence',
    job: 'Tune-up',
    mins: 64,
    stepN: 9,
    heat: 'Cold',
    value: 0,
    status: 'ai',
    statusText: 'Wrapping up',
    miss: [{ step: 'Close and set follow-up', what: 'Tune-up only, no follow-up date set', by: 'Process rule' }],
    lines: [
      ['H', 'We will think about the coil cleaning.'],
      ['T', 'No problem, here is my card.'],
    ],
  },
];
const STEPNAMES = [
  'Arrive and set the visit',
  'Identify the equipment',
  'Indoor unit and airflow',
  'Electrical and outdoor unit',
  'Gas heating checks',
  'Review findings with the homeowner',
  'Present options',
  'Close and set follow-up',
];
function dylanCard() {
  const vs = visibleSteps();
  const s = curStep();
  const miss = liveMissed();
  const pr = proposal();
  const tier = pr.tiers.find(t => t.key === F.chosen);
  const pending = F.typing === 'lead';
  return {
    id: 'dylan',
    name: 'Dylan R.',
    home: 'Alvarez residence',
    job: trackOf(P) === 'sales' ? 'Sales consult · replacement options (demo)' : 'Tune-up · AC + gas furnace',
    live: true,
    started: F.screen !== 'brief',
    mins: F.t0 ? Math.floor((Date.now() - F.t0) / 60000) : 0,
    clock: F.t0 ? clock() : '—',
    stepLabel: F.screen === 'brief' ? 'Not started' : F.screen === 'sync' ? 'Visit complete' : s.title,
    stepN: F.screen === 'sync' ? vs.length : F.screen === 'step' ? F.idx + 1 : 0,
    of: vs.length,
    heat: F.signals.length > 1 ? 'Hot' : 'Warm',
    value: pr.fs.length && tier ? tier.total : 0,
    status: F.flags.safety || pending ? 'need' : 'ai',
    statusText: F.flags.safety
      ? 'Safety flag'
      : pending
        ? 'Waiting on your answer'
        : F.auto
          ? 'Demo running · Coach handling'
          : 'Coach handling',
    miss,
    txs: F.tx.filter(l => !l.cue),
  };
}
function mockCard(t) {
  const el = Math.floor((Date.now() - T0) / 1000);
  const of = 9;
  const shown = t.lines.slice(0, Math.min(t.lines.length, 1 + (Math.floor(el / 7) % t.lines.length)));
  return Object.assign({}, t, {
    started: true,
    clock: String(t.mins + Math.floor(el / 60)).padStart(2, '0') + ':' + String(el % 60).padStart(2, '0'),
    stepLabel: STEPNAMES[Math.min(t.stepN - 1, STEPNAMES.length - 1)],
    of,
    miss: t.miss.filter(m => m.state !== 'fixed').concat([]),
    allMiss: t.miss,
    txs: shown.map((l, i) => ({ sp: l[0], text: l[1], at: '' })),
  });
}
/* ---------- Real phones over the live link (js/relay.js) ---------- */
const REMOTE = {}; // techId -> {s: latest snapshot, seen: ms}
function remoteCard(id) {
  const r = REMOTE[id],
    s = r.s,
    j = s.job || {};
  const age = Date.now() - r.seen;
  const el = s.t0 ? Math.max(0, Math.floor((Date.now() - s.t0) / 1000)) : 0;
  const lost = s.screen !== 'sync' && age > 45000; // phones resend every 20 s even when nothing changes: two missed = signal lost
  return {
    id: 'r:' + id,
    remote: true,
    techId: id,
    name: s.tech || id,
    home: j.home || 'Visit',
    job: (j.booked || 'Visit') + ' · live phone',
    started: s.screen !== 'brief' || !!s.t0,
    clock: s.t0 ? String(Math.floor(el / 60)).padStart(2, '0') + ':' + String(el % 60).padStart(2, '0') : '—',
    mins: Math.floor(el / 60),
    stepLabel: s.stepLabel,
    stepN: s.screen === 'sync' ? s.of : s.screen === 'step' ? s.idx + 1 : 0,
    of: s.of,
    heat: s.signals > 1 ? 'Hot' : (j.heat || 'Warm').replace(' lead', ''),
    value: 0,
    status: s.safety || s.waiting ? 'need' : 'ai',
    statusText: lost
      ? 'Signal lost ' + Math.round(age / 60000) + ' min ago'
      : s.safety
        ? 'Safety flag'
        : s.waiting
          ? 'Waiting on your answer'
          : s.screen === 'sync'
            ? 'Visit complete'
            : 'Coach handling',
    miss: (s.miss || []).filter(m => m.state !== 'fixed'),
    txs: (s.tx || []).filter(l => !l.cue),
    s,
    lost,
    rec: lost ? 'lost' : recOf(s),
  };
}
function recOf(s) {
  return s.rec || (s.listen === 'mic' && s.micState === 'listening' ? 'on' : 'off');
}
const RECL = {
  on: ['fail', 'Recording'],
  starting: ['warn', 'Mic starting'],
  paused: ['warn', 'Recording paused'],
  blocked: ['warn', 'Mic blocked on phone'],
  error: ['warn', 'Mic problem'],
  off: ['plain', 'Recording off'],
  lost: ['warn', 'Signal lost'],
};
function recPill(r, big) {
  const [cls, t] = RECL[r] || RECL.off;
  return `<span class="pill ${cls}" ${big ? 'style="font-size:var(--fs-m);padding:5px 12px"' : ''}>${r === 'on' ? '<span class="rec" style="display:inline-block;margin-right:6px"></span>' : ''}${t}</span>`;
}
function cards() {
  const rs = Object.keys(REMOTE)
    .sort((a, b) => REMOTE[b].seen - REMOTE[a].seen)
    .map(remoteCard);
  if (typeof signedIn === 'function' && signedIn()) return rs; // a real account sees only real phones, never the sample team
  return rs.concat(TEAM.filter(t => !(t.live && rs.length)).map(t => (t.live ? dylanCard() : mockCard(t))));
}
function remotePriorities(s) {
  const keep = F.tx;
  F.tx = (s.tx || []).filter(l => !l.cue);
  try {
    return priorities();
  } finally {
    F.tx = keep;
  }
}
function remoteDetailHTML(c) {
  const s = c.s,
    first = c.name.split(' ')[0];
  const lastQ = [...(s.coach || [])].reverse().find(m => m.from === 'me');
  const head = `<div class="card"><div class="rec-top"><div><span class="eyebrow">${esc(c.job)}</span><h2>${esc(c.name)} · ${esc(c.home)}</h2></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${recPill(c.rec, true)}<span class="pill ${c.lost ? 'warn' : 'pass'}">${c.lost ? 'Signal lost' : 'Live from phone'}</span>${typeof buyerChipHTML === 'function' ? buyerChipHTML(s) : ''}${waitingFor(c.techId).length ? `<span class="pill warn" title="Weak signal at the home. Whole-Home Coach keeps resending until the phone confirms.">${waitingFor(c.techId).length} message${waitingFor(c.techId).length > 1 ? 's' : ''} waiting to reach the phone</span>` : ''}${c.rec === 'on' ? `<span class="pill plain">${s.engine === 'apple' ? 'Phone dictation' : 'On-phone speech'}</span>` : c.rec === 'starting' && s.micState ? `<span class="pill plain">${esc(s.micState)}</span>` : ''}</div></div>
    ${
      s.waiting
        ? `<div class="banner fail" style="margin-top:10px;display:grid;gap:8px"><span><b>${esc(first)} is waiting on your answer.</b>${lastQ ? ` "${esc(lastQ.text)}"` : ''}</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn small primary" data-act="rapprove" data-t="${c.techId}" data-d="0.10">Approve 10% sign-today</button><button class="btn small" data-act="rquick" data-t="${c.techId}" data-m="No discount on this one. Hold the price and lead with the value of option 2.">Decline</button><span class="tip">Or type a reply below.</span></div></div>`
        : ''
    }
    ${s.waiting && typeof copilotHTML === 'function' ? copilotHTML(c, lastQ) : ''}
    ${s.safety ? `<div class="banner fail" style="margin-top:10px"><b>Safety flag.</b>&nbsp;Call ${esc(first)}.</div>` : ''}
  </div>`;
  if (!c.started)
    return (
      head +
      `<div class="card"><h3>${esc(first)} has opened the ${esc(c.home)} visit</h3><p class="muted" style="margin:0">The transcript appears here as soon as the visit starts.</p></div>`
    );
  const timeline = (s.steps || [])
    .map(x => {
      const m = c.miss.find(y => y.sid === x.id);
      const cls = x.st;
      return `<li class="${cls}"><span class="dot ${cls}">${cls === 'm' ? '!' : cls === 'd' ? '✓' : ''}</span><span>${esc(x.t)}${m ? `<div class="tip" style="color:var(--fail)">${esc(m.what)}</div>` : ''}</span><span class="muted" style="font-size:var(--fs-xs)">${cls === 'c' ? 'now' : ''}</span></li>`;
    })
    .join('');
  const al = (s.miss || []).length
    ? s.miss
        .map(
          m => `<div class="alert"><div class="alert-h"><b>${esc(m.step)}</b><span class="pill ${m.by === 'AI caught' ? 'ai' : 'plain'}">${esc(m.by)}</span></div><div class="tip">${esc(m.what)}</div>
     ${m.state === 'fixed' ? '<span class="pill pass">Fixed by tech</span>' : m.state === 'sent' ? `<span class="pill info">Sent. Waiting for ${esc(first)}</span>` : m.state === 'back' ? '<span class="pill info">Tech went back to it</span>' : `<div><button class="btn small primary" data-act="rguide" data-t="${c.techId}" data-sid="${esc(m.sid)}">Guide ${esc(first)} back to this step</button></div>`}</div>`
        )
        .join('')
    : '<div class="empty">No missed steps. The process is on track.</div>';
  const pr = remotePriorities(s);
  const who = m =>
    m.from === 'me' ? esc(first) + ' asked' : m.from === 'ai' ? 'Coach' : m.from === 'lead' ? 'You' : 'System';
  const thread = (s.coach || []).length
    ? (s.coach || [])
        .map(
          m =>
            `<div class="tx ${m.from === 'me' ? '' : 'ho'}"><span class="sp" style="${m.from === 'lead' ? 'color:var(--accent)' : ''}">${who(m)}${m.esc ? ' <span class="pill fail" style="font-size:var(--fs-xs)">Sent to you</span>' : ''}</span><span>${esc(m.text)}</span></div>`
        )
        .join('')
    : '<div class="empty">No questions yet.</div>';
  const hhc =
    s.hh && s.hh.cats && s.hh.cats.length
      ? `<div class="card" style="display:grid;gap:8px"><div class="rec-top"><h3>Home Score${s.hh.score != null ? ` · ${s.hh.score}` : ''}</h3><span class="pill plain">${s.hh.systems} system${s.hh.systems > 1 ? 's' : ''}</span></div>${s.hh.cats
          .sort((x, y) => x.s - y.s)
          .map(
            x =>
              `<div class="stitem" style="grid-template-columns:minmax(0,1fr) auto"><div><b style="font-weight:600">${esc(x.n)}</b><small>${esc(x.top || 'No problems found')}</small></div><span class="pill ${x.s >= 85 ? 'pass' : x.s >= 70 ? 'info' : x.s >= 50 ? 'warn' : 'fail'}">${x.s}</span></div>`
          )
          .join('')}</div>`
      : '';
  return (
    head +
    hhc +
    `<div class="cols2">
    <div class="card"><h3>Process</h3><ul class="timeline" style="margin-top:8px">${timeline}</ul></div>
    <div style="display:grid;gap:14px;align-content:start">
      <div class="card" style="display:grid;gap:8px"><h3>Missed-step alerts</h3>${al}</div>
      ${s.proc && (isConv(s.proc.track) || firedList(c.techId).length) ? trigCard(c.techId, first) : ''}
      ${qeMonCard(c)}
      <div class="card"><h3>What matters to the homeowner</h3><div class="tip" style="margin-bottom:8px">From repetition and tone of voice in the conversation.</div>${pr.length ? `<div class="prio">${prioRows(pr)}</div>` : '<div class="empty">Builds as they talk.</div>'}</div>
      <div class="card"><h3>${esc(first)}'s questions and Coach</h3><div class="txbox" style="margin-top:8px;max-height:260px">${thread}</div></div>
    </div></div>
   <div class="card"><div class="rec-top"><h3>Live conversation</h3>${recPill(c.rec)}</div>
    ${c.rec === 'off' && s.screen === 'step' ? `<div class="tip" style="margin-top:6px">${esc(c.name.split(' ')[0])}'s recording switch is off. New words appear here as soon as they turn it on.</div>` : ''}${c.rec === 'blocked' ? `<div class="tip" style="margin-top:6px;color:var(--warn)">The phone blocked the microphone. The app is showing ${esc(c.name.split(' ')[0])} how to allow it.</div>` : ''}
    <div class="txbox" style="margin-top:8px">${(s.tx || []).length ? s.tx.map(l => txLine(l)).join('') : '<div class="empty">Nothing said yet.</div>'}</div>
    <form class="compose" id="monForm" style="padding:10px 0 0"><input class="input" id="monMsg" value="${esc(V.msgDraft || '')}" placeholder="Message ${esc(first)} (shows on their phone right away)" autocomplete="off"><button class="btn primary" data-act="monmsg">Send</button></form>
   </div>`
  );
}
// Kept and resent until the phone says it got it (weak signal in the home), so nothing the leader sends is lost
function rsend(id, obj, note) {
  Relay.sendReliable('tech/' + id + '/inbox', obj).then(ok =>
    toast(ok ? note : 'Saved. It goes to the phone as soon as the live link is back.')
  );
}
function waitingFor(id) {
  return Relay.pending('tech/' + id + '/inbox').filter(p => Date.now() - p.at > 5000);
}
Relay.onAck((p, topic, why) => {
  const id = (p.topic || '').split('/')[1];
  const who = (REMOTE[id] && REMOTE[id].s.tech) || 'the phone';
  if (why === 'expired') toast(`A message to ${who} could not be delivered in 30 minutes. Call them.`);
  else if (Date.now() - p.at > 8000) toast(`Delivered to ${who}`);
  if (V.view === 'monitor') {
    const a = document.activeElement;
    if (!(a && a.id === 'monMsg' && a.value)) renderMonitor();
  }
});
const _monmsg = ACT.monmsg;
Object.assign(ACT, {
  monmsg: () => {
    const id = V.mon || V.monShown || '';
    if (!id.startsWith('r:')) return _monmsg();
    const v = (V.msgDraft || '').trim();
    if (!v) return;
    const r = REMOTE[id.slice(2)];
    rsend(id.slice(2), { type: 'msg', text: v }, 'Sent to ' + (r ? r.s.tech : 'tech'));
    V.msgDraft = '';
    renderMonitor();
  },
  rguide: a => {
    const r = REMOTE[a.dataset.t];
    if (!r) return;
    const m = (r.s.miss || []).find(x => x.sid === a.dataset.sid);
    const step = m ? m.step : 'that step';
    const text = `Go back to "${step}" before you present. Still open there: ${
      m
        ? m.what
            .replace(/ not recorded$/, '')
            .replace(/[?.]$/, '')
            .replace(/[?.]$/, '')
        : 'an item that is not recorded'
    }. I need it for the options.`;
    if (m) m.state = 'sent';
    rsend(
      a.dataset.t,
      { type: 'guide', sid: a.dataset.sid, text },
      'Sent to ' + r.s.tech + '. It shows at the top of their screen.'
    );
    renderMonitor();
  },
  rapprove: a => {
    const r = REMOTE[a.dataset.t];
    const d = +a.dataset.d;
    rsend(
      a.dataset.t,
      {
        type: 'msg',
        text: `Approved. ${Math.round(d * 100)}% off option 2 only, signed today. Say: "I asked my manager and he approved ${Math.round(d * 100)}% if we get you on the schedule today."`,
        discount: d,
      },
      'Approval sent to ' + (r ? r.s.tech : 'tech')
    );
  },
  rquick: a => {
    const r = REMOTE[a.dataset.t];
    rsend(a.dataset.t, { type: 'msg', text: a.dataset.m }, 'Sent to ' + (r ? r.s.tech : 'tech'));
  },
});
/* The Question coach on a live visit: the console's own demo visit, or a phone's snapshot (upgrade 28). */
function qeMonCard(c) {
  if (!window.QEUI) return '';
  if (c.live) {
    if (F.screen !== 'step') return '';
    QEUI.sync(curStep());
    return qeWithAsk(QEUI.monHTML(QEUI.snap(), 'Dylan'), c, QEUI.snap(), 'Dylan');
  }
  const who = String(c.name || '').split(' ')[0];
  return c.s && c.s.qe ? qeWithAsk(QEUI.monHTML(c.s.qe, who), c, c.s.qe, who) : '';
}
/* Ask this next (upgrade 31): the leader sends a question to the phone's Question coach. Quick picks are the must-asks
   not asked yet (worded for the buyer) and a dig into their last words; a typed question must pass the six rules. */
const QEASK = { text: '', to: null };
function qeAskPicks(d) {
  const out = [],
    B = Questions.QE_BUYERS[d.buyer] || Questions.QE_BUYERS.neutral,
    m = new Date().getMonth() + 1,
    season = m >= 6 && m <= 9 ? 'this summer' : 'this past summer';
  for (const x of (d.must || []).filter(x => !x.asked)) {
    const w = Questions.QE_MUSTASKS[x.k];
    if (!w) continue;
    out.push((w[B.key] || w.any || '').replace('{season}', season));
  }
  const last = (d.quotes || []).slice(-1)[0];
  if (last) {
    const words = String(last)
      .replace(/[.!?]+$/, '')
      .split(/\s+/);
    if (words.length <= 10) out.unshift(`When you say "${words.join(' ')}", what does that look like?`);
  }
  const st = Questions.newState({ track: d.track || 'sales' });
  return out
    .filter(t => t && Questions.checkQuestion(t, st).ok)
    .filter((t, i, a) => a.indexOf(t) === i)
    .slice(0, 3);
}
function qeAskCheck(t, d) {
  t = String(t || '').trim();
  if (!t) return { ok: false, reason: '' };
  const r = Questions.checkQuestion(t, Questions.newState({ track: (d && d.track) || 'sales' })),
    f = r.flags.find(f => f.type !== 'long_for_buyer');
  return r.ok
    ? { ok: true, reason: 'Passes the six rules.' }
    : { ok: false, reason: (f && f.fix) || 'It breaks one of the six rules.' };
}
function qeWithAsk(html, c, d, who) {
  if (!html || !d || (d.quiet && !c.live)) return html;
  const id = c.live ? 'dylan' : c.techId || c.id,
    typed = QEASK.to === id ? QEASK.text : '',
    chk = qeAskCheck(typed, d),
    picks = qeAskPicks(d);
  const ask = `<div class="qe-ask" id="qeAsk"><span class="eyebrow">Ask this next</span>
    ${picks.length ? `<div class="picks">${picks.map(p => `<button data-act="qeaskpick" data-t="${esc(id)}" data-q="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
    <div class="row"><input class="input" id="qeAskIn" data-t="${esc(id)}" maxlength="160" placeholder="Or write a question for ${esc(who)}" value="${esc(typed)}"><button class="btn primary" data-act="qeasksend" data-t="${esc(id)}" id="qeAskBtn" ${chk.ok ? '' : 'disabled'}>Send</button></div>
    <div class="tip" id="qeAskChk" style="color:${chk.ok ? 'var(--pass)' : 'var(--muted)'}">${esc(chk.reason || `It shows on ${who}'s screen as the next question.`)}</div></div>`;
  return html.replace(/<\/div>$/, ask + '</div>');
}
function qeAskSend(id, text) {
  text = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return;
  if (id === 'dylan') {
    QEUI.leaderAsk(text, LEAD);
    toast("On Dylan's screen now");
  } else {
    const r = REMOTE[id];
    rsend(id, { type: 'qe_ask', text, _at: Date.now() }, 'Sent to ' + (r ? r.s.tech : 'the phone'));
    if (r && r.s && r.s.qe) r.s.qe = Object.assign({}, r.s.qe, { q: text, lead: true, wait: false });
  } // shown as sent until the phone's next snapshot
  QEASK.text = '';
  QEASK.to = null;
  renderMonitor();
}
document.addEventListener('input', e => {
  const t = e.target;
  if (!t || t.id !== 'qeAskIn') return;
  QEASK.text = t.value;
  QEASK.to = t.dataset.t;
  const c = cards().find(x => (x.live ? 'dylan' : x.techId || x.id) === t.dataset.t),
    d = c && (c.live ? QEUI.snap() : c.s && c.s.qe),
    k = qeAskCheck(t.value, d),
    el = $('#qeAskChk'),
    b = $('#qeAskBtn');
  if (el) {
    el.textContent = k.reason || '';
    el.style.color = k.ok ? 'var(--pass)' : 'var(--muted)';
  }
  if (b) b.disabled = !k.ok;
});
Object.assign(ACT, {
  qeaskpick: a => qeAskSend(a.dataset.t, a.dataset.q),
  qeasksend: a => {
    const k = qeAskCheck(QEASK.text);
    if (k.ok) qeAskSend(a.dataset.t, QEASK.text);
  },
});
function renderMonitor() {
  if (V.view !== 'monitor') return;
  const cs = cards();
  if (!cs.length) {
    // signed in and no phone on the live link yet
    $('#app').innerHTML =
      `<div class="rec-top" style="margin-bottom:12px"><div><span class="eyebrow">Pod leader · ${esc(LEAD)}'s pod · live</span><h2 style="font-size:var(--fs-3xl)">Live monitor</h2></div></div>
    <div class="card" style="display:grid;gap:8px;max-width:720px"><h3>No visits live right now</h3><p class="muted" style="margin:0">Each visit shows here as soon as a tech starts it on an iPad linked to your pod code${window.Relay && Relay.code && Relay.code() ? ` (<span class="mono">${esc(Relay.code())}</span>)` : ''}: the live conversation, the step they are on, missed-step alerts and questions waiting on you.</p><p class="muted" style="margin:0">Nothing showing during a visit? Check the iPad's pod code in Settings matches yours.</p></div>`;
    return;
  }
  const need = cs.filter(x => x.status === 'need').length;
  const missN = cs.reduce((t, x) => t + x.miss.length, 0);
  const real = typeof signedIn === 'function' && signedIn();
  const aiN = real
    ? cs.reduce((t, x) => t + ((x.s && x.s.coach) || []).filter(m => m.from === 'ai').length, 0)
    : 23 + F.coach.filter(m => m.from === 'ai').length + F.tx.filter(l => l.cue).length;
  const escN = real
    ? cs.reduce((t, x) => t + ((x.s && x.s.coach) || []).filter(m => m.from === 'me').length, 0)
    : 2 + F.coach.filter(m => m.from === 'sys').length;
  const stats = { live: cs.filter(x => x.started).length, need, missN, aiN, escN };
  // No tech chosen: the calm overview. Choosing one opens the full, denser view of that visit.
  if (!V.mon || !cs.some(x => x.id === V.mon)) {
    V.mon = null;
    V.monShown = null;
    keepFocus(() => ($('#app').innerHTML = monOverviewHTML(cs, stats)));
    return;
  }
  const c = cs.find(x => x.id === V.mon);
  V.monShown = c.id;
  keepFocus(() => {
    $('#app').innerHTML = `
  <div class="rec-top" style="margin-bottom:12px"><div><button class="btn ghost backlink" data-act="monback">‹ Live monitor</button><h2 style="font-size:var(--fs-2xl)">${esc(c.name)} · ${esc(c.home)}</h2></div><span class="muted" style="font-size:var(--fs-s)">Every tech's conversation and process step, updating as they talk</span></div>
  <div class="mon-stats">
    <div class="stat"><b>${cs.filter(x => x.started).length}</b><span>visits live now</span></div>
    <div class="stat"><b style="color:${need ? 'var(--fail)' : 'inherit'}">${need}</b><span>need you</span></div>
    <div class="stat"><b style="color:${missN ? 'var(--warn)' : 'inherit'}">${missN}</b><span>missed-step alerts</span></div>
    <div class="stat"><b>${aiN}<span style="font-size:var(--fs-l);color:var(--muted)"> / ${escN}</span></b><span>Coach answered / sent to you today</span></div>
  </div>
  <div class="mon">
    <div class="techs">${cs
      .map(x => {
        const last = x.txs[x.txs.length - 1];
        const dots = Array.from({ length: x.of || 9 }, (_, i) => {
          if (x.remote) {
            const st = (x.s.steps || [])[i];
            return `<i class="${st ? st.st : ''}"></i>`;
          }
          const mi =
            x.live &&
            x.miss.length &&
            visibleSteps()
              .slice(0, x.of)
              .findIndex(s => x.miss.some(m => m.sid === s.id)) === i;
          return `<i class="${mi ? 'm' : i < x.stepN - 1 ? 'd' : i === x.stepN - 1 ? 'c' : ''}"></i>`;
        }).join('');
        return `<button class="tech ${x.status === 'need' ? 'need' : x.miss.length ? 'miss' : ''}" data-act="selt" data-t="${x.id}" aria-current="${x.id === c.id}">
        <div class="tech-h"><span class="avatar">${x.name
          .split(' ')
          .map(w => w[0])
          .join(
            ''
          )}</span><div style="flex:1;min-width:0"><b>${esc(x.name)}</b> <span class="muted">· ${esc(x.home)}</span><div class="muted" style="font-size:var(--fs-xs)">${esc(x.job)}</div></div>${x.started ? `<span class="mono muted" style="font-size:var(--fs-xs)">${x.clock}</span>` : ''}</div>
        <div class="row"><span style="font-weight:600">${esc(x.stepLabel)}</span>${x.started && x.stepN ? `<span class="muted">· step ${x.stepN} of ${x.of}</span>` : ''}</div>
        <div class="steps-mini">${dots}</div>
        ${last ? `<div class="last">${(x.live && F.consent === 'yes') || (x.remote && x.rec === 'on') ? '<span class="rec" style="display:inline-block;margin-right:6px"></span>' : ''}"${esc(last.text)}"</div>` : ''}
        <div class="row">${x.remote ? recPill(x.rec) : ''}<span class="pill ${x.status === 'need' ? 'fail' : 'ai'}">${esc(x.statusText)}</span>${x.miss.length ? `<span class="pill warn">${x.miss.length} missed</span>` : ''}<span class="pill plain">${esc(x.heat)}</span>${x.value ? `<span class="pill plain mono">${money(x.value)}</span>` : ''}</div>
      </button>`;
      })
      .join('')}</div>
    <div class="detail">${c.remote ? remoteDetailHTML(c) : detailHTML(c)}</div>
  </div>`;
  });
  const tb = $('.txbox');
  if (tb) tb.scrollTop = tb.scrollHeight;
}
/* ---------- The calm overview: who needs you, who is on a visit, today so far ---------- */
function monOverviewHTML(cs, st) {
  const needs = cs.filter(x => x.status === 'need');
  const dylan = cs.find(x => x.id === 'dylan');
  const demoInvite =
    dylan && !dylan.started
      ? `<section class="mon-sec"><h2 class="sect">Watch a demo visit</h2><div class="card mon-demo"><p>Dylan hasn't started a visit. Run a demo to watch one play out here: the live conversation, Coach's cues, what matters to the homeowner, and missed-step alerts.</p><div class="mon-actions"><button class="btn primary" data-act="autoplaysales">Run sales consult demo (rep track)</button><button class="btn" data-act="autoplaytech">Run tune-up demo (technician)</button></div></div></section>`
      : '';
  const summary = `${st.live} ${st.live === 1 ? 'tech' : 'techs'} on a visit · ${st.need ? `${st.need} ${st.need === 1 ? 'needs' : 'need'} you` : 'nobody needs you right now'}`;
  return `<div class="mon-over">
    <div class="mon-main">
      <div class="pagetitle"><div><h1>Live monitor</h1><p>${summary}</p></div></div>
      ${needs.length ? `<section class="mon-sec"><h2 class="sect">Needs you</h2>${needs.map(monNeedHTML).join('')}</section>` : ''}
      ${demoInvite}
      <section class="mon-sec"><h2 class="sect">On a visit now</h2><div class="mon-list">${cs.map(monRowHTML).join('')}</div></section>
    </div>
    <aside class="mon-aside"><h2 class="sect">So far today</h2><div class="card mon-today">
      ${monStat('Visits live now', st.live)}${monStat('Need you', st.need, st.need ? 'fail' : '')}${monStat('Missed-step alerts', st.missN, st.missN ? 'warn' : '')}${monStat('Coach answered', st.aiN)}${monStat('Sent to you', st.escN)}
    </div><p class="muted mon-note">Coach answers techs' questions itself and sends you only the ones that need a leader.</p></aside>
  </div>`;
}
function monStat(label, n, tone) {
  return `<div class="mon-stat"><span>${label}</span><b${tone ? ` style="color:var(--${tone})"` : ''}>${n}</b></div>`;
}
function monNeedHTML(x) {
  const last = x.txs[x.txs.length - 1];
  const buyer = x.remote && typeof buyerChipHTML === 'function' ? buyerChipHTML(x.s) : '';
  return `<div class="card mon-need"><div class="mon-need-h"><div><h3>${esc(x.name)}: ${esc(x.statusText)}</h3><p class="muted">${esc(x.home)} · ${esc(x.job)}${x.value ? ` · ${money(x.value)}` : ''}</p></div>${buyer}</div>${last ? `<blockquote>“${esc(last.text)}”</blockquote>` : ''}<div class="mon-actions"><button class="btn primary" data-act="selt" data-t="${esc(x.id)}">Open visit</button></div></div>`;
}
function monRowHTML(x) {
  const pct = x.started && x.of ? Math.round((100 * Math.max(0, x.stepN - (x.stepN < x.of ? 1 : 0))) / x.of) : 0;
  const step = x.started
    ? `${esc(x.stepLabel)}${x.stepN ? `<span class="muted"> · ${x.stepN} of ${x.of}</span>` : ''}`
    : 'Not started';
  const flags = [
    x.remote ? recPill(x.rec) : '',
    x.status === 'need' ? '<span class="pill fail">Needs you</span>' : '',
    x.miss.length ? `<span class="pill warn">${x.miss.length} missed</span>` : '',
  ].join('');
  return `<button class="mon-row" data-act="selt" data-t="${esc(x.id)}"><span class="mon-who"><b>${esc(x.name)}</b><span class="muted">${esc(x.home)}</span></span><span class="mon-step"><span>${step}</span>${x.started ? `<span class="mon-bar"><i style="width:${pct}%"></i></span>` : ''}</span><span class="mon-flags">${flags}</span><span class="mon-clock muted mono">${x.started ? esc(x.clock) : ''}</span></button>`;
}
ACT.monback = () => {
  V.mon = null;
  renderMonitor();
};
function detailHTML(c) {
  const head = `<div class="card"><div class="rec-top"><div><span class="eyebrow">${esc(c.job)}</span><h2>${esc(c.name)} · ${esc(c.home)}</h2></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${c.live && c.started ? (F.auto ? '<button class="btn small" data-act="stopauto">Pause demo</button>' : F.screen === 'sync' ? '<button class="btn small" data-act="autoplaysales">Run sales demo again</button><button class="btn small" data-act="autoplaytech">Run tune-up demo</button><button class="btn small" data-act="coachview">Score and coach</button>' : '') : ''}</div></div>
    ${c.status === 'need' && !c.live ? `<div class="banner fail" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap;align-items:center"><span><b>${esc(c.statusText)}.</b> Coach is not allowed to approve over 5%.</span><button class="btn small primary" data-act="approve" data-t="${c.id}">Approve 8%</button></div>` : ''}
    ${c.live && F.flags.safety ? `<div class="banner fail" style="margin-top:10px"><b>Safety flag.</b>&nbsp;Coach sent the stop-work instructions. Call Dylan.</div>` : ''}
  </div>`;
  if (c.live && !c.started)
    return (
      head +
      `<div class="card" style="display:grid;gap:12px;justify-items:start"><h3>Dylan hasn't started a visit</h3><p class="muted" style="margin:0">Run a demo to watch a visit play out here in real time: the live transcript, Coach's cues, what matters most to the homeowner, missed-step alerts you can send him back on, and on the sales consult the live coach triggers firing from the transcript.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="autoplaysales">Run sales consult demo (rep track)</button><button class="btn" data-act="autoplaytech">Run tune-up demo (technician)</button></div></div>`
    );
  let timeline = '';
  if (c.live) {
    const vs = visibleSteps();
    timeline = vs
      .map((s, i) => {
        const m = c.miss.find(x => x.sid === s.id);
        const cur = F.screen === 'step' && i === F.idx;
        const done = F.screen === 'sync' || i < F.idx || stepStatus(s).done;
        const cls = m ? 'm' : cur ? 'c' : done ? 'd' : '';
        return `<li class="${cls}"><span class="dot ${cls}">${m ? '!' : done && !cur ? '✓' : ''}</span><span>${esc(s.title)}${m ? `<div class="tip" style="color:var(--fail)">${esc(m.what)}</div>` : ''}</span><span class="muted" style="font-size:var(--fs-xs)">${cur ? 'now' : F.guided[s.id] === 'fixed' ? 'fixed' : ''}</span></li>`;
      })
      .join('');
  } else {
    timeline = STEPNAMES.map((n, i) => {
      const m = c.miss.find(x => x.step === n);
      const cls = m ? 'm' : i === c.stepN - 1 ? 'c' : i < c.stepN - 1 ? 'd' : '';
      return `<li class="${cls}"><span class="dot ${cls}">${m ? '!' : i < c.stepN - 1 ? '✓' : ''}</span><span>${esc(n)}${m ? `<div class="tip" style="color:var(--fail)">${esc(m.what)}</div>` : ''}</span><span class="muted" style="font-size:var(--fs-xs)">${i === c.stepN - 1 ? 'now' : ''}</span></li>`;
    }).join('');
  }
  const alerts = c.live ? c.miss : c.allMiss || [];
  const al = alerts.length
    ? alerts
        .map((m, i) => {
          const st = c.live ? m.state : m.state;
          return `<div class="alert"><div class="alert-h"><b>${esc(m.step)}</b><span class="pill ${m.by === 'AI caught' ? 'ai' : 'plain'}">${esc(m.by)}</span></div><div class="tip">${esc(m.what)}</div>
     ${st === 'fixed' ? '<span class="pill pass">Fixed by tech</span>' : st === 'sent' ? `<span class="pill info">Sent. Waiting for ${esc(c.name.split(' ')[0])}</span>` : st === 'back' ? '<span class="pill info">Tech went back to it</span>' : `<div><button class="btn small primary" ${c.live ? `data-act="guide" data-sid="${m.sid}"` : `data-act="mguide" data-t="${c.id}" data-i="${i}"`}>Guide ${esc(c.name.split(' ')[0])} back to this step</button></div>`}</div>`;
        })
        .join('')
    : '<div class="empty">No missed steps. The process is on track.</div>';
  const tx = c.live ? F.tx : c.txs;
  const pr = c.live ? priorities() : [];
  const hhs = c.live && window.HH ? HH.summary() : null;
  const hhc =
    hhs && hhs.cats.length
      ? `<div class="card" style="display:grid;gap:8px"><div class="rec-top"><h3>Home Score${hhs.score != null ? ` · ${hhs.score}` : ''}</h3><span class="pill plain">${hhs.systems} system${hhs.systems > 1 ? 's' : ''}</span></div>${hhs.cats
          .sort((x, y) => x.s - y.s)
          .map(
            x =>
              `<div class="stitem" style="grid-template-columns:minmax(0,1fr) auto"><div><b style="font-weight:600">${esc(x.n)}</b><small>${esc(x.top || 'No problems found')}</small></div><span class="pill ${x.s >= 85 ? 'pass' : x.s >= 70 ? 'info' : x.s >= 50 ? 'warn' : 'fail'}">${x.s}</span></div>`
          )
          .join('')}</div>`
      : '';
  return (
    head +
    hhc +
    `<div class="cols2">
    <div class="card"><h3>Process</h3><ul class="timeline" style="margin-top:8px">${timeline}</ul></div>
    <div style="display:grid;gap:14px;align-content:start">
      <div class="card" style="display:grid;gap:8px"><h3>Missed-step alerts</h3>${al}</div>
      ${c.live && (isConv(trackOf(P)) || firedList('demo').length) ? trigCard('demo', 'Dylan') : ''}
      ${qeMonCard(c)}
      ${c.live ? `<div class="card"><h3>What matters to the homeowner</h3><div class="tip" style="margin-bottom:8px">From repetition and tone of voice in the conversation.</div>${pr.length ? `<div class="prio">${prioRows(pr)}</div>` : '<div class="empty">Builds as they talk.</div>'}</div>` : ''}
    </div></div>
   <div class="card"><div class="rec-top"><h3>Live conversation</h3>${c.live && F.consent === 'yes' && F.screen === 'step' ? '<span class="pill fail"><span class="rec"></span>&nbsp;Live</span>' : ''}</div>
    <div class="txbox" style="margin-top:8px">${tx.length ? tx.map(l => (l.sp === 'L' ? `<div class="tx"><span class="sp" style="color:var(--accent)">You → tech</span><span>${esc(l.text)}</span></div>` : c.live ? txLine(l) : `<div class="tx ${l.sp !== 'T' ? 'ho' : ''}"><span class="sp">${l.sp === 'T' ? esc(c.name) + ' (tech)' : 'Homeowner'}</span><span>${esc(l.text)}</span></div>`)).join('') : '<div class="empty">Nothing said yet.</div>'}</div>
    <form class="compose" id="monForm" style="padding:10px 0 0"><input class="input" id="monMsg" value="${esc(V.msgDraft || '')}" placeholder="Message ${esc(c.name.split(' ')[0])} (shows on their screen)" autocomplete="off"><button class="btn primary" data-act="monmsg">Send</button></form>
   </div>`
  );
}
