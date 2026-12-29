/* Whole-Home Coach core: process template, process engine, proposal builder, coach rules,
   simulated conversation and priority detection. Shared by the field app and the leader console. */
/* The built-in tune-up process is in js/process-seed.js; the visit conversation in js/conversation.js. */
/* ---------------- state ---------------- */
function load() {
  return Services.process.loadDraft();
}
function save() {
  Services.process.saveDraft(P);
}
let P = seed(); /* replaced by each app at start-up */
const V = { view: '', sel: null, open: null };
const ACT = {};
function freshVisit(job) {
  return {
    job: job || null,
    consent: window.VS && VS.live() ? null : 'yes',
    tx: [],
    played: {},
    heard: {},
    cue: null,
    guide: null,
    guided: {},
    aiCaught: {},
    signals: [],
    timers: [],
    auto: false,
    draft: '',
    sheetTab: 'live',
    t0: null,
    screen: 'brief',
    idx: 0,
    data: {},
    exits: {}, // finish lines per step: reached, or moved on with a reason (js/exits.js)
    gate: null,
    coach: [],
    coachOpen: false,
    unread: 0,
    typing: false,
    chosen: 'recommended',
    leadDiscount: 0,
    present: false,
    flags: {},
    sync: null,
    seenFail: {},
    fired: {},
    openChecks: {}, // checks the tech reopened to change (answered checks otherwise fold to one line)
  };
}
let F = freshVisit();

const $ = s => document.querySelector(s);
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const money = n => (n == null ? 'Quote on site' : '$' + Math.round(n).toLocaleString('en-US'));
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.hidden = true), 2600);
}
const stepById = id => P.steps.find(s => s.id === id);
function fieldById(fid) {
  for (const s of P.steps) for (const f of s.fields) if (f.id === fid) return { s, f };
  return null;
}

/* ---------------- process engine ---------------- */
function visibleSteps() {
  return P.steps.filter(
    s => s.on !== false && !s.sub && (!s.cond || !s.cond.length || s.cond.includes(F.data.f_systype))
  );
}
/** The Whole-Home Visit keeps the tune-up inside step 6 (js/visit-template.js). */
const tuneUpParts = () => (P.visit && window.VISIT ? VISIT.tuneUp() : []);
function isAnswered(f) {
  const v = F.data[f.id];
  if (f.type === 'task') return v === 'done';
  if (f.type === 'check') return !!(v && v.r);
  if (f.type === 'multi') return Array.isArray(v) && v.length > 0;
  if (f.type === 'photo') return Array.isArray(v) && v.length > 0;
  return v !== undefined && v !== '' && v !== null;
}
function stepStatus(s) {
  if (s.special === 'hh') {
    const d = window.HH ? HH.done(s) : false;
    return { missing: 0, done: d, any: d };
  }
  const asked = s.fields.filter(f => itemOn(f, F.data)); // js/tenancy.js
  const missing = asked.filter(f => f.required && !isAnswered(f)).length;
  const any = asked.some(isAnswered);
  return { missing, done: any && missing === 0, any };
}
function outOfRange(f, v) {
  if (v === '' || v == null || isNaN(+v)) return false;
  v = +v;
  return (f.min != null && v < f.min) || (f.max != null && v > f.max);
}
function allChecks() {
  const out = [];
  for (const s of visibleSteps().concat(tuneUpParts()))
    for (const f of s.fields) if (f.type === 'check') out.push({ s, f, d: F.data[f.id] });
  return out;
}
function findings() {
  return allChecks()
    .filter(x => x.d && x.d.r === 'fail')
    .map(x => ({ ...x, rec: x.f.rec || { item: 'Repair: ' + x.f.label, price: null, cat: 'repair' } }));
}
/* ---------------- price book ----------------
   The options step reads its names and prices from the process's price book (P.pricebook), edited in the leader
   console's process builder and published with the process. Each check's repair price lives on the check itself
   ("if failed, recommend" line). Signed-in phones show "Quote on site" for every price until a leader ticks
   "These are our real prices" (pricebook.set), so sample prices never reach a customer. Demo mode keeps the
   sample prices below. */
function samplePricebook() {
  return {
    set: false,
    names: { essential: 'Fix what we found', recommended: 'Repair and protect', replace: 'Replace the system' },
    plan: {
      name: 'Comfort Club, 1 year (2 tune-ups, priority service)',
      short: 'Comfort Club',
      price: 228,
      repairPct: 15,
    },
    addon: { item: 'Install surge protector', price: 395 },
    replace: {
      fromAge: 10,
      includes: '16 SEER2 matched system, installed; return upgrade for high static; 2 years Comfort Club',
      total: 12850,
      monthly: 149,
      months: 120,
      apr: 9.99,
    },
  };
}
function pbOf(proc) {
  const d = samplePricebook(),
    pb = (proc && proc.pricebook) || {};
  return {
    set: !!pb.set,
    names: Object.assign({}, d.names, pb.names),
    plan: Object.assign({}, d.plan, pb.plan),
    addon: Object.assign({}, d.addon, pb.addon),
    replace: Object.assign({}, d.replace, pb.replace),
  };
}
/** Real prices may be shown: always in the demo; signed in only once a leader marked the price book as real. */
function pricesReal(proc) {
  return !REAL() || pbOf(proc || P).set;
}
const CATORDER = { safety: 0, repair: 1, efficiency: 2 };
const CATLABEL = { safety: 'Safety', repair: 'Reliability', efficiency: 'Comfort and efficiency' };

function proposal() {
  // The Whole-Home Visit has its own options and prices (js/visitui.js)
  if (P.visit) return { fs: findings(), tiers: window.VISITUI ? VISITUI.tiers() : [], priced: pricesReal(P) };
  const pb = pbOf(P),
    ok = pricesReal(P),
    pr = v => (ok && v != null && v !== '' ? +v : null);
  const fs = findings().sort((a, b) => CATORDER[a.rec.cat] - CATORDER[b.rec.cat]);
  const repairs = fs.map(x => ({
    name: x.rec.item || 'Repair: ' + x.f.label,
    price: x.rec.quote ? null : pr(x.rec.price),
    quote: !!x.rec.quote,
    cat: x.rec.cat,
  }));
  // a line marked "quote on site" is priced at the home: the total adds up the rest and says so
  const sum = ls =>
    ls.some(l => l.price == null && !l.quote && l.cat !== 'included')
      ? null
      : ls.reduce((t, r) => t + (r.price || 0), 0);
  const base = sum(repairs);
  const addonFid = (fs.find(x => x.rec.item === pb.addon.item) || {}).f;
  const addonCheck = allChecks().find(x => x.f.rec && x.f.rec.item === pb.addon.item);
  const wantAddon = pb.addon.item && addonCheck && addonCheck.d && addonCheck.d.r !== 'pass' && !addonFid;
  const recLines = [...repairs];
  if (wantAddon) recLines.push({ name: pb.addon.item, price: pr(pb.addon.price), cat: 'repair' });
  if (pb.plan.name) recLines.push({ name: pb.plan.name, price: pr(pb.plan.price), cat: 'plan' });
  const recSub = sum(recLines);
  const member = base == null || !ok ? 0 : Math.round((base * (+pb.plan.repairPct || 0)) / 100);
  const lead = recSub == null ? 0 : Math.round((recSub - member) * F.leadDiscount);
  const tiers = [
    {
      key: 'essential',
      name: pb.names.essential,
      sub: 'Every failed item, nothing extra.',
      lines: repairs,
      adj: [],
      total: base,
    },
    {
      key: 'recommended',
      name: pb.names.recommended,
      sub: `Repairs plus ${pb.plan.short || 'the membership plan'}.${+pb.plan.repairPct ? ` Members save ${+pb.plan.repairPct}% on repairs.` : ''}`,
      tag: 'Most chosen',
      lines: recLines,
      adj: (member
        ? [{ name: `${pb.plan.short || 'Plan'} ${+pb.plan.repairPct}% on repairs`, amt: -member }]
        : []
      ).concat(lead ? [{ name: 'Sales lead approved, sign today', amt: -lead, lead: true }] : []),
      total: recSub == null ? null : recSub - member - lead,
    },
  ];
  const age = +F.data.f_age || 0,
    rp = pb.replace;
  if (age >= (+rp.fromAge || 10)) {
    const inc = String(rp.includes || '')
      .split(/;|\n/)
      .map(x => x.trim())
      .filter(Boolean);
    tiers.push({
      key: 'replace',
      name: pb.names.replace,
      sub: `Your system is ${age} years old.`,
      lines: inc.map((n, i) => ({ name: n, price: i === 0 ? pr(rp.total) : 0, cat: i === 0 ? 'replace' : 'included' })),
      adj: [],
      total: pr(rp.total),
      monthly:
        ok && rp.monthly
          ? `or ${money(rp.monthly)}/mo, ${rp.months} months${rp.apr != null && rp.apr !== '' ? ' at ' + rp.apr + '% APR' : ''}`
          : null,
    });
  }
  for (const t of tiers) if (t.total != null && t.lines.some(l => l.quote)) t.plusQuote = true;
  return { fs, tiers, priced: ok };
}

/* ---------------- coach (simulated) ---------------- */
let LEAD = 'Marcus'; // the pod leader's first name: sample name in demo mode, the real leader's after sign-in
/* Signed in to a real account (field app only): no scripted answers, no simulated leader, no sample data. */
function REAL() {
  return !!(window.VS && VS.live());
}
const SAFETY_RX =
  /\b(gas|co|carbon monoxide|smoke|smoking|sparks?|sparking|shock(ed|ing)?|burning smell|smells? (like )?burning|smell of burning)\b/i;
function leadInitials() {
  const w = String(LEAD)
    .replace(/^your /, '')
    .split(/\s+/)
    .filter(Boolean);
  return REAL()
    ? w.length
      ? w
          .map(x => x[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : 'PL'
    : 'MR';
}
const LEAD_WAIT_MS = () => window.WHC_LEAD_WAIT_MS || 120000; // tests shorten it
/* Real account: every question goes to the real pod leader. Nothing answers in their place. */
function realAsk(text) {
  const safety = SAFETY_RX.test(text);
  const online = !!(window.LIVE && LIVE.leaderOnline && LIVE.leaderOnline());
  coachPush({ from: 'me', text, q: 1, safety });
  if (safety) F.flags.safety = true;
  coachPush({
    from: 'sys',
    esc: true,
    safety,
    text:
      (safety
        ? `Safety item sent to ${LEAD}. If anyone could be in danger, get everyone out first and call 911. `
        : `Sent to ${LEAD}. `) +
      (online
        ? 'Their answer shows here.'
        : `${LEAD}'s console is not open right now, so they will see it when they open it. Keep going with the visit, and call ${LEAD} if it cannot wait.`),
  });
  const t = Date.now();
  F.typing = 'lead';
  F.waitQ = { t, text, safety, online };
  const me = F;
  const id = setTimeout(() => {
    if (F !== me || F.typing !== 'lead' || !F.waitQ || F.waitQ.t !== t) return;
    if (window.LIVE && LIVE.leaderOnline && LIVE.leaderOnline())
      coachPush({
        from: 'sys',
        text: `No answer from ${LEAD} after 2 minutes. Keep going with the visit, and call ${LEAD} if it cannot wait.`,
      });
    F.waitQ.nudged = true;
    if (typeof persistVisit === 'function') persistVisit();
    if (typeof refresh === 'function') refresh();
    else renderField();
  }, LEAD_WAIT_MS());
  F.timers.push(id);
  if (typeof persistVisit === 'function') persistVisit();
  renderField();
}
const SCRIPTS = {
  arrive: [
    {
      q: 'They say they only want the $79 tune-up, no upsell.',
      a: 'That works. Say: "Perfect, that is exactly what today is. I check 40-plus points and show you a photo of anything I find. You decide what, if anything, gets done." Then go to equipment.',
      conf: 93,
      src: `${LEAD}'s past replies (23 similar)`,
    },
  ],
  equip: [
    {
      q: 'Data plate is unreadable. How do I get the age?',
      a: 'Use the indoor unit serial number; most brands put the year in the first 2 to 4 digits. If that fails, check for a permit sticker at the panel. Enter your best estimate and add "est." in the model field.',
      conf: 88,
      src: 'Company process v3, tech wiki',
    },
  ],
  indoor: [
    {
      q: 'How do I explain a weak capacitor without sounding salesy?',
      a: 'Show the meter next to the label. "This part helps the blower start. It is rated 7.5 and it is testing 5.9, so the motor is working harder every cycle. These usually fail in the first heat wave. It is a small fix now versus a no-cool call in July."',
      conf: 91,
      src: `${LEAD}'s past replies (31 similar)`,
    },
  ],
  outdoor: [
    {
      q: 'Refrigerant is low. Can I just top it off?',
      esc: 'Refrigerant charge decisions go to the sales lead',
      lead: "Don't top it off. Low means a leak. Offer the leak search first and tell them adding refrigerant without finding the leak is paying twice. If it is R-22, call me before you quote anything.",
      conf: 54,
    },
  ],
  hp: [
    {
      q: "Defrost won't initiate on test. What next?",
      a: 'Jump the test pins for 30 seconds and watch for the reversing valve to shift. If the board never initiates, fail the item and photo the board. Do not quote a board until the sensor is ruled out.',
      conf: 84,
      src: 'Company process v3',
    },
  ],
  gas: [
    {
      q: 'CO detector reads 35 ppm near the furnace.',
      esc: 'Safety: always goes to the sales lead',
      safety: true,
      lead: 'Turn the furnace off and leave it off. Open a window and keep the family out of that area. Do not leave it running for any reason. I am calling you now.',
      conf: null,
    },
  ],
  review: [
    {
      q: 'Homeowner says "we need to think about it."',
      a: 'Ask what part they want to think about: the need, the price, or who does it. Usually it is price. Say: "That is fair. Let me show you the options so you are thinking about real numbers, not a guess."',
      conf: 86,
      src: `${LEAD}'s past replies (57 similar)`,
    },
  ],
  buyer: [
    {
      q: 'How do I tell a step-by-step buyer from a show-the-work buyer?',
      a: 'Both are measured: they pause and want things in order. Listen to what they talk about. A step-by-step buyer talks about people ("Emma can\'t sleep", "we decide together"). A show-the-work buyer talks about results and numbers (temperatures, dates, past repairs). Ask question 3, what has to be true for it to be the right call, and note what comes back first.',
      conf: 90,
      src: 'Know your buyer training',
    },
  ],
  present: [
    {
      q: 'Can I take 10% off if they sign today?',
      esc: 'Discount is above your authority (5%)',
      lead: 'Approved. 10% off option 2 only, signed today. Say: "I asked my manager and he approved 10% if we get you on the schedule today."',
      conf: 61,
      discount: 0.1,
    },
  ],
  close: [
    {
      q: "They want to do it but the spouse isn't home.",
      a: "Hold today's pricing for 48 hours and book a 10 minute call with both of them. Put the call time in the follow-up field so it lands in ServiceTitan as a task.",
      conf: 84,
      src: `${LEAD}'s past replies (19 similar)`,
    },
  ],
};
const KEYWORDS = [
  ['buyer type', 'buyer'],
  ['relater', 'buyer'],
  ['analytical', 'buyer'],
  ['driver', 'buyer'],
  ['socializer', 'buyer'],
  ['capacitor', 'indoor'],
  ['refrigerant', 'outdoor'],
  ['top off', 'outdoor'],
  ['co ', 'gas'],
  ['carbon', 'gas'],
  ['gas', 'gas'],
  ['discount', 'present'],
  ['% off', 'present'],
  ['price', 'present'],
  ['think about', 'review'],
  ['spouse', 'close'],
  ['wife', 'close'],
  ['husband', 'close'],
  ['plate', 'equip'],
  ['age', 'equip'],
  ['upsell', 'arrive'],
  ['defrost', 'hp'],
];
function scriptsFor() {
  const s = curStep();
  return s && SCRIPTS[s.key] ? SCRIPTS[s.key] : SCRIPTS.arrive;
}
function coachPush(m) {
  F.coach.push(Object.assign({ t: Date.now() }, m));
  if (!F.coachOpen && m.from !== 'me') F.unread++;
}
function ask(text, script) {
  if (REAL()) return realAsk(text);
  coachPush({ from: 'me', text });
  let sc = script;
  if (!sc) {
    const low = ' ' + text.toLowerCase() + ' ';
    const hit = KEYWORDS.find(k => low.includes(k[0]));
    sc = hit ? SCRIPTS[hit[1]][0] : null;
  }
  F.typing = 'ai';
  renderField();
  const me = F;
  Services.coach
    .answer({ text, step: curStep() && curStep().title, script: sc, lead: LEAD })
    .then(res => {
      if (F !== me) return;
      F.typing = false;
      if (res.kind === 'ai') {
        coachPush({ from: 'ai', text: res.text, conf: res.conf, src: res.src });
        renderField();
        return;
      }
      coachPush({ from: 'sys', text: `Sent to ${LEAD}. ${res.reason}.`, esc: true, safety: res.safety });
      if (res.safety) F.flags.safety = true;
      F.typing = 'lead';
      renderField();
      // Linked to a live leader console: wait for the real answer (arrives through the live link) instead of the scripted one.
      if (window.LIVE && LIVE.leaderOnline()) return;
      res.leadReply.then(r => {
        if (F !== me) return;
        F.typing = false;
        coachPush({ from: 'lead', text: r.text, train: true });
        if (r.discount) {
          F.leadDiscount = r.discount;
          toast('Discount approved by ' + LEAD + '. Option 2 updated.');
        }
        renderField();
      });
    })
    .catch(() => {
      F.typing = false;
      coachPush({
        from: 'sys',
        text: 'Coach is offline. Your question is saved and goes to ' + LEAD + ' when you reconnect.',
      });
      renderField();
    });
}
function autoFail(f, d) {
  if (F.seenFail[f.id]) return;
  F.seenFail[f.id] = true;
  if (REAL()) {
    // real account: system notes only, never an AI or leader voice
    if (f.id === 'f_co' && outOfRange(f, d.v)) {
      F.flags.safety = true;
      coachPush({
        from: 'sys',
        esc: true,
        safety: true,
        text: `CO reading ${d.v} ppm is above range. This is a safety item and ${LEAD} has been alerted. Follow your company's CO procedure.`,
      });
      return;
    }
    coachPush({ from: 'sys', text: `Finding logged: "${f.label}". Add a photo so it shows in the findings review.` });
    return;
  }
  if (f.id === 'f_co' && outOfRange(f, d.v)) {
    F.flags.safety = true;
    coachPush({
      from: 'sys',
      text: `CO reading ${d.v} ppm is above range. Safety items always go to ${LEAD}.`,
      esc: true,
      safety: true,
    });
    setTimeout(() => {
      coachPush({
        from: 'lead',
        text: 'Turn the furnace off and leave it off. Open a window and keep the family out of that area. I am calling you now.',
        train: true,
      });
      renderField();
    }, 2200);
    return;
  }
  const rec = f.rec ? f.rec.item : 'a repair quote';
  coachPush({
    from: 'ai',
    text: `Logged "${f.label}" as a finding. Add a photo so it shows in the findings review. It will be priced as "${rec}" on the options.`,
    conf: 97,
    src: 'Company process v3',
  });
}

function setCheck(fid, patch) {
  const cur = F.data[fid] || {};
  F.data[fid] = Object.assign({}, cur, patch);
  const fd = fieldById(fid);
  if (F.data[fid].r === 'fail' && fd) autoFail(fd.f, F.data[fid]);
}
function demoFill(s) {
  if (P.visit && window.VISITUI && VISITUI.demoFill(s)) return; // The Whole-Home Visit's own screens (js/visitui.js)
  if (s.special === 'hh') {
    if (window.HH) HH.demoFill(s);
    return;
  }
  for (const f of s.fields) {
    if (f.auto || f.own === 'areas' || !itemOn(f, F.data)) continue; // worked out from the other answers, or not asked
    if (f.type === 'task') {
      F.data[f.id] = 'done';
      continue;
    }
    if (f.type === 'check') {
      let d = f.demo ? Object.assign({}, f.demo) : { r: 'pass' };
      if (d.r === 'pass' && f.unit && d.v == null) {
        d.v = f.max != null && f.min != null ? +(((f.min || 0) + f.max) / 2).toFixed(2) : '';
      }
      F.data[f.id] = d;
      if (d.r === 'fail') {
        autoFail(f, d);
        F.data[f.id + '__ph'] = [{ name: 'IMG_' + (4100 + Math.floor(Math.random() * 800)) + '.jpg' }];
      }
    } else if (f.type === 'photo') {
      const n = f.demo || 1;
      F.data[f.id] = Array.from({ length: n }, (_, i) => ({ name: 'IMG_' + (4200 + i * 7) + '.jpg' }));
    } else if (f.demo !== undefined) F.data[f.id] = Array.isArray(f.demo) ? f.demo.slice() : f.demo;
    else if (f.type === 'pick' && f.options && f.options.length) F.data[f.id] = f.options[0];
    else if (f.type === 'multi' && f.options && f.options.length) F.data[f.id] = [f.options[0]];
    else if (f.type === 'text' || f.type === 'longtext') F.data[f.id] = 'Example answer';
    else if (f.type === 'reading') F.data[f.id] = 1;
  }
}
function keepFocus(fn) {
  const a = document.activeElement;
  const id = a && a.id;
  let ss = null,
    se = null;
  try {
    ss = a.selectionStart;
    se = a.selectionEnd;
  } catch (e) {}
  fn();
  if (id) {
    const n = document.getElementById(id);
    if (n && n !== a) {
      n.focus({ preventScroll: true });
      try {
        if (ss != null) n.setSelectionRange(ss, se);
      } catch (e) {}
    }
  }
}
/* ---------- Real microphone (on-device speech model, or browser speech as backup) ----------
   No speaker labels yet. Priorities come from repeated topic words, weighted by emphasis
   when the on-device engine measured a phrase as louder or higher than the speaker's norm. */
function micLine(text, meta) {
  if (!text) return;
  const tp = window.Scoring ? Scoring.tagTopics(text) : [];
  const o = tp.length ? { tp } : {};
  if (meta && meta.tone) o.tone = meta.tone;
  F.tx.push({
    at: clock(),
    sp: 'M',
    text,
    o,
    step: curStep() ? curStep().title : '',
    si: curStep() ? curStep().id : '',
    sec: (meta && meta.sec) || null,
    ms:
      meta && meta.ms != null
        ? meta.ms
        : window.Rec && Rec.active()
          ? Math.max(0, Rec.elapsedMs() - Math.round(((meta && meta.sec) || 2) * 1000))
          : F.t0
            ? Date.now() - F.t0
            : 0,
    rid: window.Rec && Rec.active() ? Rec.info().id : null,
  });
  if (window.AutoFill) AutoFill.line(text);
  if (tp.length) {
    const pr = priorities();
    const top = pr[0];
    if (top && top.mentions >= 2 && tp.includes(top.key))
      F.cue = {
        text: `"${TOPICS[top.key].label}" has come up ${top.mentions} times. Keep it in mind when you present.`,
        at: clock(),
      };
  }
  refresh();
}

Object.assign(ACT, {
  openlive: () => {
    F.coachOpen = true;
    F.sheetTab = 'live';
    F.unread = 0;
    renderField._keep = true;
    renderField();
  },
  stab: a => {
    F.sheetTab = a.dataset.t;
    renderField._keep = true;
    renderField();
  },
  dismisscue: () => {
    F.cue = null;
    renderField._keep = true;
    renderField();
  },
  consent: a => {
    F.consent = a.dataset.o;
    renderField();
  },
  goback: a => {
    const vs = visibleSteps();
    const i = vs.findIndex(s => s.id === a.dataset.sid);
    if (i < 0) return;
    F.returnIdx = F.idx;
    F.idx = i;
    F.cue = null;
    renderField();
  },
  goguide: () => {
    const vs = visibleSteps();
    const i = vs.findIndex(s => s.id === F.guide.sid);
    F.guided[F.guide.sid] = 'back';
    if (i >= 0) {
      if (F.returnIdx == null) F.returnIdx = F.idx;
      F.idx = i;
    }
    F.guide = null;
    refresh();
  },
  resume: () => {
    const s = curStep();
    if (s && !missedFor(s).length) F.guided[s.id] = 'fixed';
    F.idx = F.returnIdx;
    F.returnIdx = null;
    refresh();
  },
  guide: a => {
    const sid = a.dataset.sid;
    const s = stepById(sid);
    const miss = missedFor(s);
    const text = `Go back to "${s.title}" before you present. ${miss.map(f => f.label).join(' and ')} ${miss.length > 1 ? 'are' : 'is'} not recorded, and I need it for the options.`;
    F.guide = { sid, text };
    F.guided[sid] = 'sent';
    coachPush({ from: 'lead', text });
    toast('Sent to Dylan. It shows at the top of his screen.');
    refresh();
  },
  mguide: a => {
    const t = TEAM.find(x => x.id === a.dataset.t);
    const m = t.miss[+a.dataset.i];
    m.state = 'sent';
    toast(`Sent to ${t.name}`);
    renderMonitor();
    setTimeout(() => {
      m.state = 'fixed';
      t.lastIdx = 0;
      t.lines.unshift(['T', `(Went back to "${m.step}")`]);
      if (V.view === 'monitor') renderMonitor();
      toast(`${t.name} went back to "${m.step}"`);
    }, 3200);
  },
  selt: a => {
    V.mon = a.dataset.t;
    renderMonitor();
  },
  approve: a => {
    const t = TEAM.find(x => x.id === a.dataset.t);
    t.status = 'ai';
    t.statusText = 'Approved by you · 8% sign-today';
    toast(`Approved for ${t.name}. Saved as a training example.`);
    renderMonitor();
  },
  autoplay: () => autoplay(),
  stopauto: () => {
    F.auto = false;
    toast('Demo paused.');
    refresh();
  },
  monmsg: () => {
    const v = (V.msgDraft || '').trim();
    if (!v) return;
    const id = V.mon || 'dylan';
    if (id === 'dylan') {
      coachPush({ from: 'lead', text: v });
    } else {
      const t = TEAM.find(x => x.id === id);
      t.lines.push(['L', v]);
    }
    V.msgDraft = '';
    toast('Sent');
    renderMonitor();
  },
});

function curStep() {
  return F.screen === 'step' ? visibleSteps()[F.idx] : null;
}
