/* Whole-Home Coach field app: the live link to the leader console (field app only).
   Coaching messages and process updates both ways, live triggers, and the on-device speech card in Settings.
   Loaded before js/app.js, which starts the app. */
/* ---- live link to the leader console (js/relay.js) ----
   Every second, if anything changed, sends this visit's step, transcript, missed steps and Coach thread
   to the pod leader's console. Messages, guidance and approvals from the leader arrive here instantly. */
const LIVE = {
  state: { connected: 0, of: 0 },
  last: '',
  lastAt: 0,
  consoleAt: 0,
  id: null,
  leaderOnline() {
    return Date.now() - this.consoleAt < 70000 && Relay.connected();
  },
  start() {
    if (!window.Relay) return;
    this.id = Relay.techId(techName());
    Relay.on('console', m => {
      this.consoleAt = Math.min(Date.now(), m.at || 0);
      this.zip = !!m.z && Relay.canZip;
      if (V.view === 'settings') paintLink();
    });
    Relay.on('tech/' + this.id + '/inbox', m => this.inbox(m));
    Relay.on('process', p => this.process(Object.assign({ track: 'tech' }, p))); // consoles older than 0.4
    TRACK_IDS.forEach(t => Relay.on('process/' + t, p => this.process(p)));
    if (window.BSYNC) BSYNC.start();
    if (!(window.Backend && Backend.status().on)) Relay.ensureOwnCode(); // demo mode: a private code of its own
    Relay.start(st => {
      this.state = st;
      if (V.view === 'settings') paintLink();
      this.last = '';
    }).catch(() => {});
  },
  inbox(m) {
    if (m.type === 'msg') {
      coachPush({ from: 'lead', text: m.text, train: true, cp: m.cp || null });
      if (F.typing === 'lead') F.typing = false;
      F.waitQ = null;
      if (m.discount) {
        F.leadDiscount = m.discount;
        toast(`Discount approved by ${LEAD}. Option 2 updated.`);
      } else toast(`${LEAD}: ${m.text}`);
    } else if (m.type === 'cue') {
      if (m._at && Date.now() - m._at > 5 * 60e3) return; // a live prompt that arrived after a long dead spot is no longer useful
      F.cue = { text: m.text, at: clock(), trig: m.label || '' };
      F.tx.push({ cue: m.text, at: clock() });
      if (m.key && F.fired && F.fired[m.key]) F.fired[m.key].sent = 'console';
      if (!F.coachOpen) toast('Coach: ' + m.text);
    } else if (m.type === 'qe_ask') {
      if (m._at && Date.now() - m._at > 5 * 60e3) return; // Ask this next, from the live monitor (upgrade 31)
      if (window.QEUI && QEUI.leaderAsk(m.text, LEAD)) toast(`${LEAD}: ask this next`);
      else coachPush({ from: 'lead', text: 'Ask: ' + m.text });
    } else if (m.type === 'commit') {
      Services.store.set('whcoach_commit', m);
      toast(`${LEAD} set your focus for the week`);
      if (V.view === 'coaching' || V.view === 'today') render();
      return;
    } else if (m.type === 'guide') {
      F.guide = { sid: m.sid, text: m.text };
      F.guided[m.sid] = 'sent';
      coachPush({ from: 'lead', text: m.text });
      toast(`${LEAD} sent you guidance`);
    }
    persistVisit();
    refresh();
  },
  /* The pod leader published a process in the console */
  process(p) {
    if (!p || !Array.isArray(p.steps)) return;
    const tr = trackOf(p);
    p.track = tr;
    const cur = Services.process.currentPublished(tr);
    if (cur && cur.publishedAt && cur.publishedAt !== p.publishedAt && !Services.process.newer(p, cur)) return; // older than what we have
    if (!(cur && cur.publishedAt === p.publishedAt)) Services.process.importPublished(p, 'live');
    if (tr !== role()) return; // kept for when this phone switches role
    if (P && P.publishedAt === p.publishedAt) return;
    if (visitBusy()) {
      V.pendingProc = true;
      toast(`${LEAD} published "${p.name}" v${p.version}. You get it on your next visit.`);
      return;
    }
    const sw = P && P.id !== p.id;
    useProcess(p);
    toast(sw ? `${LEAD} switched your process to "${p.name}"` : `${LEAD} updated the process to v${p.version}`);
  },
  snapshot() {
    const vs = visibleSteps();
    const s = curStep();
    const miss = liveMissed();
    const j = F.job || {};
    return {
      v: 1,
      iid: F.iid || null,
      tech: techName(),
      job: { id: j.id, home: j.home, people: j.real ? undefined : j.people, booked: j.booked, heat: j.heat },
      screen: F.screen,
      t0: F.t0,
      idx: F.idx,
      of: vs.length,
      stepLabel: F.screen === 'brief' ? 'Not started' : F.screen === 'sync' ? 'Visit complete' : s ? s.title : '',
      steps: vs.map((x, i) => ({
        id: x.id,
        t: x.title,
        st: miss.some(m => m.sid === x.id)
          ? 'm'
          : F.screen === 'sync' || (F.screen === 'step' && i < F.idx)
            ? 'd'
            : F.screen === 'step' && i === F.idx
              ? 'c'
              : '',
      })),
      consent: F.consent,
      listen: F.listen,
      engine: Services.transcription.engine(),
      micState: F.micState || null,
      rec: recState(),
      miss: miss.map(m => ({ sid: m.sid, step: m.step, what: m.what, by: m.by, state: m.state || null })),
      tx: F.tx.slice(-120).map(l =>
        l.cue
          ? { cue: l.cue, at: l.at }
          : {
              at: l.at,
              sp: l.sp,
              text: l.text,
              si: l.si,
              o: { tp: l.o && l.o.tp, tone: l.o && l.o.tone, hl: l.o && l.o.hl },
            }
      ),
      coach: F.coach.slice(-24).map(m => ({ from: m.from, text: m.text, t: m.t, esc: !!m.esc })),
      waiting: F.typing === 'lead',
      safety: !!F.flags.safety,
      signals: F.signals.length,
      discount: F.leadDiscount || 0,
      // the visit's own record, so the console's Call insights and Coaching can work from it (photos stay on the phone)
      proc: {
        id: P.id || null,
        track: trackOf(P),
        name: P.name,
        version: P.version,
        publishedAt: P.publishedAt || null,
      },
      role: role(),
      data: noPhotos(F.data),
      chosen: F.chosen,
      returnIdx: F.returnIdx,
      aiCaught: F.aiCaught,
      guided: F.guided,
      heard: F.heard,
      hh: window.HH ? HH.summary() : null,
      qe: window.QEUI ? QEUI.snap() : null,
      score: F.screen === 'sync' || (F.screen === 'step' && F.idx > 2) ? scoreCard() : null,
    };
  },
  tick(force) {
    if (force) this.lastAt = 0;
    if (!window.Relay || !Relay.connected() || !this.id || !F.job) return;
    if (F.screen === 'brief' && !F.t0) return;
    const snap = this.snapshot();
    const k = JSON.stringify(snap);
    if (k === this.last && Date.now() - this.lastAt < 20000) return;
    // weak or slow connection: send at most every 2 s (the relay also drops copies a newer one replaces)
    if (!force && k !== this.last && Date.now() - this.lastAt < (slowNet() ? 2000 : 400)) return;
    this.last = k;
    this.lastAt = Date.now();
    Relay.send('tech/' + this.id + '/state', Object.assign(snap, { at: Date.now() }), true, { zip: this.zip });
  },
  cleared() {
    if (window.Relay && Relay.connected() && this.id) {
      Relay.send('tech/' + this.id + '/state', { cleared: true, at: Date.now() }, true);
    }
    this.last = '';
  },
};
window.LIVE = LIVE;
setInterval(() => LIVE.tick(), 500);
function slowNet() {
  const c = navigator.connection;
  return !!(c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '')));
}
function noPhotos(d) {
  const o = {};
  for (const k in d) {
    const v = d[k];
    o[k] = Array.isArray(v) && v[0] && typeof v[0] === 'object' && 'name' in v[0] ? v.map(x => ({ name: x.name })) : v;
  }
  return o;
}
function visitBusy() {
  return !!(F.job && F.t0 && F.screen !== 'sync');
}
function useProcess(p) {
  P = p;
  PROC.source = p.via === 'file' ? 'imported file' : 'console (live link)';
  V.pendingProc = false;
  render();
}
function applyPendingProc() {
  if (!V.pendingProc) return;
  const p = Services.process.currentPublished(role());
  if (p && p.steps) useProcess(p);
  V.pendingProc = false;
}
/* Live coach triggers on this phone: kept for the call score. When the leader console is not open, the phone shows the prompts itself. */
function phoneTriggers() {
  if (!F.job || F.screen === 'brief' || !P.steps.some(s => (s.triggers || []).length)) return;
  F.fired = F.fired || {};
  const fresh = trigScan(
    F.fired,
    P,
    { tx: F.tx, data: F.data, screen: F.screen, idx: F.idx, order: visibleSteps().map(s => s.id) },
    clock()
  );
  if (!fresh.length || LIVE.leaderOnline()) return;
  for (const m of fresh) {
    m.sent = 'phone';
    F.tx.push({ cue: m.prompt, at: clock() });
  }
  const m = fresh[fresh.length - 1];
  F.cue = { text: m.prompt, at: clock(), trig: m.label };
  refresh();
}
setInterval(phoneTriggers, 1500);
function linkHTML() {
  if (!window.Relay) return '';
  const st = LIVE.state;
  const code = Relay.code();
  const pill = !code
    ? '<span class="pill warn">No pod code</span>'
    : st.connected
      ? `<span class="pill pass">Connected</span>`
      : '<span class="pill warn">Connecting…</span>';
  const lead = LIVE.leaderOnline()
    ? `<span class="pill pass">${LEAD}'s console is open</span>`
    : '<span class="pill plain">Console not open right now</span>';
  return `<dl class="kv"><dt>Status</dt><dd>${pill}</dd><dt>Leader</dt><dd>${lead}</dd><dt>Pod code</dt><dd class="mono">${esc(code || '—')}</dd><dt>You show as</dt><dd>${esc(techName())}</dd></dl>`;
}
function paintLink() {
  const el = document.getElementById('linkBox');
  if (el) el.innerHTML = linkHTML();
}

/* ---- on-device speech: download and test card (Settings) ---- */
const ASRT = { on: false, state: '', lines: [] };
function asrCard() {
  if (!window.Listen) return '';
  const i = Listen.info();
  const sp = Listen.speed();
  const status = !i.supported
    ? '<span class="pill warn">Not supported here</span>'
    : i.ready && i.ready.model === i.model
      ? '<span class="pill pass">Ready on this phone</span>'
      : '<span class="pill plain">Not downloaded yet</span>';
  return `<div class="card set">
    <h3>Listen on this phone</h3>
    <div class="tip">Do this once on Wi-Fi before the first visit. It downloads the speech model (about ${i.mb} MB) and checks the phone keeps up with live speech.</div>
    ${i.crashed ? `<div class="banner warn"><span>!</span><span>Last time the speech model was loading, the app closed. This phone may not have enough memory for it. Try <b>Faster</b> below, or switch Listening to the backup.</span></div>` : ''}
    <dl class="kv"><dt>Status</dt><dd>${status}</dd><dt>Model</dt><dd>${i.model === 'tiny' ? 'Faster (smaller, less accurate)' : 'Accurate (recommended)'}</dd>${sp != null ? `<dt>Speed</dt><dd>${sp < 1 ? `Keeps up (${(sp * 100).toFixed(0)}% of real time)` : `Falling behind (${(sp * 100).toFixed(0)}% of real time). Use Faster.`}</dd>` : ''}</dl>
    <div class="radios" style="margin-top:8px">
     <label><input type="radio" name="asrm" value="base" ${i.model === 'base' ? 'checked' : ''}> <span><b>Accurate</b><small>About 63 MB. Best for most iPhones from 2021 on.</small></span></label>
     <label><input type="radio" name="asrm" value="tiny" ${i.model === 'tiny' ? 'checked' : ''}> <span><b>Faster</b><small>About 30 MB. For older phones, or if Accurate falls behind.</small></span></label>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${ASRT.on ? '<button class="btn danger" data-act="asrstop">Stop test</button>' : `<button class="btn primary" data-act="asrtest" ${i.supported ? '' : 'disabled'}>Download and test</button>`}</div>
    <div id="asrTest">${asrTestHTML()}</div>
  </div>`;
}
function asrTestHTML() {
  if (!ASRT.on && !ASRT.lines.length && !ASRT.state) return '';
  return `<div class="tip" style="margin-top:10px"><b>${esc(ASRT.state || '')}</b>${ASRT.on && ASRT.state === 'listening' ? " · Talk normally for 20 seconds, from about a table's distance away." : ''}</div>
   <div class="msgs" style="max-height:220px;overflow:auto">${ASRT.lines.map(l => `<div class="tx ho"><span class="sp">${l.tone ? `<span class="tone">${esc(l.tone)}</span>` : ''}</span><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}
function asrTestPaint() {
  const el = document.getElementById('asrTest');
  if (el) el.innerHTML = asrTestHTML();
}
async function copyText(t) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch (e) {}
  try {
    const el = document.createElement('textarea');
    el.value = t;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch (e) {
    return false;
  }
}
Object.assign(ACT, {
  asrtest: () => {
    if (F.screen === 'step' && F.listen === 'mic') {
      toast('Finish the visit in progress first');
      return;
    }
    ASRT.on = true;
    ASRT.lines = [];
    ASRT.state = 'starting';
    renderSettings();
    Listen.start(
      l => {
        ASRT.lines.push(l);
        asrTestPaint();
      },
      st => {
        if (st === 'gap') return;
        ASRT.state = st === 'listening' ? 'listening' : st;
        if (/^(error|stopped)/.test(st)) ASRT.on = false;
        if (st === 'listening' || /^error/.test(st)) renderSettings();
        else asrTestPaint();
      }
    );
  },
  asrstop: () => {
    Listen.stop(true);
    ASRT.on = false;
    ASRT.state = ASRT.lines.length
      ? 'Test finished. If the words above look right, choose "Listen on this phone" above.'
      : 'Test stopped. Nothing was heard: check the microphone permission.';
    renderSettings();
  },
  savecode: () => {
    const v = ($('#podCode').value || '').trim();
    if (v && Relay.normalize(v).length < 8) {
      toast('That code looks too short');
      return;
    }
    Relay.setCode(v || null);
    LIVE.start();
    toast(v ? 'Pod code saved. Connecting…' : 'Pod code removed');
  },
  micresume: () => {
    if (Services.transcription._live === 'device') Listen.resume();
    else startListening();
  },
});
