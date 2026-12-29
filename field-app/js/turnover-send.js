/* =========================================================
   Whole-Home Coach: turnovers on the phone (0.53.0; field app only)
   ---------------------------------------------------------
   Handing part of a visit to someone else, and what comes back. The screens are in js/turnover-ui.js.
     reasons   why something should be turned over (docs/WHOLE_HOME_VISIT.md, "When a repair becomes a turnover")
     jobs      those reasons, one group for each job to hand over: {key: 'sale:hvac', kind, trade, reasons}
     people    who may take a job. The server checks it again (can_take)
     F.turns   what this visit handed over: {id, key, kind, trade, to, name, day, part, words, decides, promised, reasons,
               rev, status: 'waiting' | 'withdrawn' | 'no', at}. 'no': the homeowner said no, so it isn't asked again
     F.turn    the turnover this visit came from: {id, from, visit, doc}
   kind: 'sale' and 'test' go to a salesperson, 'repair' to a technician, plumber or electrician.
   Signed in, everything goes through the save queue (js/backend.js), so it works with no signal, and lists stay on the
   device. Signed out (demo), it stays on this device and goes to a console on the same pod code.
   These are the homeowner's words: they never go to the learning store (docs/DATA_PRIVACY.md).
   ========================================================= */
const TURNS = (() => {
  const KEY = 'whcoach_turns',
    DEMO_KEY = 'whcoach_demo_turns',
    KEEP_FRESH = 60000;
  const { days, split, canTake, low } = TurnJobs;
  const AREA_TRADE = {
    hvac: 'hvac',
    air: 'hvac',
    ins: 'insulation',
    wh: 'plumbing',
    plumb: 'plumbing',
    water: 'water',
    elec: 'electrical',
  };
  const WHAT = {
    hvac: 'system',
    air: 'ductwork',
    ins: 'attic insulation',
    wh: 'water heater',
    plumb: 'plumbing',
    water: 'water softener',
    elec: 'electrical panel',
  };
  const first = n => String(n || '').split(' ')[0];
  const D = () => F.data;
  const flags = () => (D().v_q || {}).turn || {};

  /* ---------------- why something should be turned over ---------------- */
  const me = () => VISIT.person();
  const waterLead = () => LeadCards.reasonAreas(VISIT.card())[0] === 'water' || !!(F.turn && F.turn.kind === 'test');
  const canTest = () => !VISIT.tech() && VISIT.handsOn('water');
  const tested = () => ['hard', 'tds'].some(k => (HH.bag('water')[k] ?? '') !== '');
  /** What they want replaced, from their question; else what they called about; else the technician's own trade. */
  function askedTrade(text) {
    const named = [
      [/water heater|tankless/i, 'plumbing'],
      [/softener/i, 'water'],
      [/panel/i, 'electrical'],
      [/system|\bac\b|a\/c|air condition|furnace|heat pump|hvac/i, 'hvac'],
    ].find(([rx]) => rx.test(text));
    return named ? named[1] : AREA_TRADE[LeadCards.reasonAreas(VISIT.card())[0]] || VISIT.trade();
  }
  const sale = trade => (trade === 'water' ? 'test:water' : 'sale:' + trade); // water is always tested first
  /** Every reason on this visit: {k, key, title, sub, ask: the app brings it up by itself, area}. */
  function reasons() {
    if (!VISIT.active()) return [];
    const out = [],
      tech = VISIT.tech(),
      card = VISIT.card();
    if (waterLead() && !canTest())
      out.push({
        k: 'water',
        key: 'test:water',
        ask: true,
        title: 'Every water call includes a test',
        sub: 'You aren’t approved to test water, so set a visit with someone who is.',
      });
    if (!tech) {
      const b = HH.bundle(),
        held = b.items.filter(i => i.held && (['yes', 'some'].includes(i.need) || (b.called && b.called.id === i.p)));
      held.forEach(i => {
        const key = sale(i.held);
        if (key === 'test:water' && out.some(r => r.k === 'water')) return;
        if (!out.some(r => r.key === key))
          out.push({
            k: 'held_' + i.held,
            key,
            title: i.name,
            sub: `You aren’t approved for ${low(Trades.name(i.held))}.`,
          });
      });
      if (card && card.id === 'repair')
        out.push({
          k: 'fix',
          key: 'repair:hvac',
          title: 'They called about a repair',
          sub: 'A technician handles repairs.',
        });
      for (const m of ['elec', 'plumb']) {
        const r = VISIT.areas().includes(m) && HH.areaRating(m);
        if (r && r.level === 3 && !r.sound)
          out.push({
            k: 'safety_' + m,
            key: 'repair:' + AREA_TRADE[m],
            area: m,
            title: LeadCards.AREAS[m],
            sub: r.reason,
          });
      }
      return out;
    }
    const q = window.QEUI && QEUI.state(),
      asked = (q && q.st.asksNew) || F.asked;
    if (asked)
      out.push({
        k: 'asked',
        key: sale(askedTrade(asked)),
        ask: true,
        title: 'They asked what a new one costs',
        sub: `“${asked.split(/\s+/).slice(0, 26).join(' ')}”`,
      });
    if (VISITUI.overLimit().length)
      out.push({
        k: 'repair',
        key: 'sale:' + VISIT.trade(),
        ask: true,
        title: 'This repair is a big one',
        sub: 'It reaches your company’s limit for a repair. Let them see their other options too.',
      });
    for (const m of VISIT.areas()) {
      const r = HH.areaRating(m);
      if (!r) continue;
      if (r.age)
        out.push({
          k: 'age_' + m,
          key: sale(AREA_TRADE[m]),
          area: m,
          ask: true,
          sound: r.sound,
          title: `The ${WHAT[m]} is ${r.age} years old`,
          sub: r.sound ? 'Working today, and at risk of failure at its age.' : r.reason,
        });
      else if (r.level >= 2)
        out.push({ k: 'found_' + m, key: sale(AREA_TRADE[m]), area: m, title: LeadCards.AREAS[m], sub: r.reason });
    }
    return out;
  }

  /* ---------------- the jobs ---------------- */
  /** Anything this person may hand over, for "What is it for?". */
  function allJobs() {
    const p = me(),
      own = p && p.role === 'tech' ? p.trade : null,
      sells = t => !own && Trades.canSell(p, t),
      repairs = Object.keys(TECH_TRADES).filter(t => t !== own);
    return Object.keys(TRADES)
      .filter(t => own || !sells(t))
      .map(sale)
      .concat(repairs.map(t => 'repair:' + t))
      .map(split);
  }
  const list = () => F.turns || (F.turns = []);
  const said = () => list().filter(t => t.status === 'no');
  const sent = () => list().filter(t => t.status === 'waiting' && (server(t) || t).status !== 'canceled');
  /** Jobs with a reason that nobody has been asked to take, and that they didn't say no to. */
  function open() {
    const out = [];
    for (const r of reasons()) {
      if (
        sent()
          .concat(said())
          .some(t => t.key === r.key)
      )
        continue;
      const j = out.find(x => x.key === r.key);
      if (j) j.reasons.push(r);
      else out.push(Object.assign(split(r.key), { reasons: [r] }));
    }
    return out;
  }
  /** Reasons to bring up now: something new. Every open reason comes with it, so there is one prompt. */
  function prompt() {
    const f = flags(),
      asking = window.QEUI && QEUI.state() && QEUI.state().st.asksNew,
      l = open()
        .flatMap(j => j.reasons)
        .filter(r => r.ask);
    return l.some(r => !f[r.k] || (r.k === 'asked' && asking)) ? l : [];
  }
  /** The prompt was answered: these reasons aren't brought up again. */
  function settle(l) {
    const q = window.QEUI && QEUI.state(),
      v = D().v_q || (D().v_q = {});
    if (q && q.st.asksNew) {
      F.asked = q.st.asksNew;
      q.st.asksNew = null;
    }
    v.turn = Object.assign({}, v.turn, Object.fromEntries(l.map(r => [r.k, 'seen'])));
  }

  /* ---------------- who can take it ---------------- */
  const DEMO_PEOPLE = [
    {
      id: 'demo_lee',
      name: 'Lee',
      role: 'sales',
      sell_trades: ['hvac', 'insulation'],
      vouch: 'Lee has designed over 400 systems here.',
    },
    {
      id: 'demo_priya',
      name: 'Priya',
      role: 'sales',
      sell_trades: ['hvac', 'water'],
      vouch: 'Priya has tested water in homes like yours for 12 years.',
    },
    { id: 'demo_alex', name: 'Alex', role: 'sales', sell_trades: ['plumbing', 'electrical'] },
    { id: 'demo_sam', name: 'Sam', role: 'tech', trade: 'hvac' },
    { id: 'demo_dana', name: 'Dana', role: 'tech', trade: 'plumbing' },
    { id: 'demo_omar', name: 'Omar', role: 'tech', trade: 'electrical' },
  ];
  const people = j => (REAL() ? mine().people || [] : DEMO_PEOPLE).filter(p => canTake(p, j));
  /** The one to name before anybody is picked: the only one who can, or the last one picked for this kind of job. */
  function likely(j) {
    const l = people(j),
      last = l.find(p => p.id === (mine().last || {})[j.key]);
    return last || (l.length === 1 || !REAL() ? l[0] : null) || null;
  }

  /* ---------------- what is kept on the device ---------------- */
  const read = k => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null') || {};
    } catch (e) {
      return {};
    }
  };
  let kept = read(KEY);
  /** Lists belong to whoever is signed in. Someone else on the same device never sees them. */
  function mine() {
    const m = window.Backend && Backend.me && Backend.me(),
      id = m ? m.id : '';
    if ((kept.member || '') !== id) {
      kept = { member: id };
      keep();
    }
    return kept;
  }
  function keep() {
    try {
      if (!kept.member) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify(kept));
    } catch (e) {}
  }
  let at = 0;
  /** Signed in: asks for the people, the lists and every handoff, so they also open with no signal. */
  async function load(force) {
    const k = mine();
    if (!REAL() || navigator.onLine === false || (!force && Date.now() - at < KEEP_FRESH)) return;
    at = Date.now();
    const rpc = async (fn, a) => {
      const r = await Backend.db().rpc(fn, a);
      if (!r || r.error) throw (r && r.error) || new Error(fn);
      return r.data;
    };
    try {
      const [p, l] = await Promise.all([rpc('turnover_people'), rpc('my_turnovers')]);
      if (mine() !== k) return; // somebody else signed in meanwhile
      if (Array.isArray(p)) k.people = p;
      if (l && Array.isArray(l.in)) {
        Object.assign(k, { in: l.in, out: l.out || [] });
        const docs = {};
        await Promise.all(
          k.in.slice(0, 10).map(async t => {
            docs[t.id] = (await rpc('open_turnover', { p_id: t.id }).catch(() => null)) || (k.docs || {})[t.id];
          })
        );
        k.docs = docs;
      }
    } catch (e) {
      at = 0; // no signal, or an older server: what is on the device still counts
      return;
    }
    if (mine() !== k) return;
    keep();
    refresh();
  }
  /** Redraws what is on screen, unless someone is typing. */
  function refresh() {
    const el = document.activeElement;
    if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
    if (V.view === 'today') renderToday();
    else if (V.view === 'visit' && F.job) {
      renderField._keep = true;
      renderField();
    }
  }

  /* ---------------- sending ---------------- */
  const demoList = () => {
    const l = read(DEMO_KEY).list;
    return Array.isArray(l) ? l : [];
  };
  const keepDemo = l => {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify({ list: l.slice(0, 12) }));
    } catch (e) {}
  };
  /** What the office made of it, once it has this version; null until then. */
  const server = t => {
    const l = REAL() ? mine().out || [] : demoList();
    return l.find(x => x.id === t.id && (x.rev || 1) >= t.rev) || null;
  };
  /** A turnover as it is now: the office may have changed who goes, or when. */
  function view(t) {
    const s = server(t);
    return s
      ? Object.assign({}, t, {
          to: s.to_id,
          name: s.to || '',
          day: s.day,
          part: s.part,
          status: s.status,
          result: s.result,
        })
      : t;
  }
  const PILL = {
    waiting: ['Waiting for the office', 'warn'],
    calendar: ['On the calendar', 'pass'],
    started: ['Visit started', 'info'],
    done: ['Visit done', 'pass'],
    canceled: ['Canceled by the office', 'plain'],
  };
  const pillOf = t =>
    t.status === 'waiting' && navigator.onLine === false && !server(t)
      ? ['Waiting for signal', 'warn']
      : PILL[t.status] || PILL.waiting;

  /** Everything the next person needs, with nothing that isn't theirs to see. */
  function doc(t) {
    const d = D(),
      c = VISIT.card(),
      b = t.kind === 'repair' ? null : handOver(),
      x = {
        why: c ? c.name : J().booked || '',
        lead: d.v_lead || '',
        words: t.words,
        reasons: t.reasons,
        decides: t.decides,
        how: d.f_bstyle || '',
        promised: t.promised,
      };
    if (VISIT.tech())
      x.repairs = VISITUI.repairs().map(r => ({ name: r.name, note: r.note || '', price: r.price, yes: r.yes }));
    if (b) x.bundle = b;
    return x;
  }
  /** A salesperson's own part of the bundle: the prices and bonuses to hold, and what was approved today. */
  function handOver() {
    if (VISIT.tech() || !HH.shownEst()) return null;
    const pick = HH.options().find(o => o.kept && o.id === HH.state().mine);
    return HH.handOver(pick, D().f_outcome === 'Sold today', pick ? TABLECLOSE.off(pick) : 0);
  }
  const row = t => ({
    id: t.id,
    interaction_id: F.iid,
    to_member: t.to || null,
    kind: t.kind,
    trade: t.trade,
    day: t.day || null,
    part: t.part || null,
    set_at: t.at,
    rev: t.rev,
    status: t.status,
    doc: doc(t),
  });
  /** Signed in: queues each turnover when something in it changed. sent: what this visit already queued. */
  function save(queued) {
    queued.turns = queued.turns || {};
    for (const t of list()) {
      if (!t.id || (server(t) && ['started', 'done'].includes(server(t).status))) continue;
      const r = row(t),
        now = JSON.stringify(r);
      if (queued.turns[t.id] === now) continue;
      queued.turns[t.id] = now;
      Backend.put('turnovers', [r], 'id', false, 'turn:' + t.id);
    }
  }
  /** Puts one on this visit, new or changed, and sends it. */
  function put(x) {
    const old = list().find(t => t.id && t.id === x.id),
      j = split(x.key),
      p = people(j).find(y => y.id === x.to);
    const t = Object.assign(old || { id: Backend.uuid(), rev: 0 }, j, {
      to: p ? p.id : null,
      name: p ? first(p.name) : '',
      day: x.day,
      part: x.part,
      words: String(x.words || '').trim(),
      decides: String(x.decides || '').trim(),
      promised: String(x.promised || '').trim(),
      reasons: reasons()
        .filter(r => r.key === x.key)
        .map(r => ({ t: r.title, s: r.sub })),
      status: 'waiting',
      at: new Date().toISOString(),
    });
    t.rev++;
    if (!old)
      F.turns = list()
        .filter(y => y.key !== x.key || y.status !== 'no')
        .concat(t);
    if (p) {
      mine().last = Object.assign({}, kept.last, { [x.key]: p.id });
      keep();
    }
    settle(reasons().filter(r => r.key === x.key));
    deliver(t);
    return t;
  }
  function deliver(t) {
    persistVisit();
    if (REAL()) {
      VS.capture();
      setTimeout(() => load(true), 2500);
    } else demoSend(t);
  }
  function takeBack(id) {
    const t = list().find(x => x.id === id);
    if (!t) return;
    t.status = 'withdrawn';
    t.rev++;
    deliver(t);
  }
  const no = keys => {
    F.turns = list().concat(keys.map(k => Object.assign(split(k), { status: 'no', at: new Date().toISOString() })));
    settle(reasons().filter(r => keys.includes(r.key)));
  };
  const undoNo = () => (F.turns = list().filter(t => t.status !== 'no'));

  /* ---------------- demo ---------------- */
  /** Demo: kept on this device, so the salesperson on the same iPad sees it, and sent to a console on the pod code. */
  function demoSend(t) {
    const l = demoList().filter(x => x.id !== t.id),
      x = Object.assign(json(t), { doc: doc(t), scorecard: (HOMECARD.doc('') || {}).doc || null });
    if (t.status === 'withdrawn') {
      keepDemo(l);
      if (Relay.send) Relay.send('hh/turn/ask', { id: t.id, gone: true });
      return;
    }
    keepDemo([x].concat(l));
    if (window.LIVE && LIVE.leaderOnline())
      Relay.send('hh/turn/ask', Object.assign({}, x, { doc: undefined, scorecard: undefined }));
    else setTimeout(() => demoChange({ id: t.id, rev: t.rev, status: 'calendar' }), window.TURN_DEMO_MS || 4000);
  }
  const json = t => ({
    id: t.id,
    rev: t.rev,
    kind: t.kind,
    trade: t.trade,
    day: t.day,
    part: t.part,
    status: t.status,
    at: t.at,
    from: first(techName()),
    to: t.name,
    to_id: t.to,
    name:
      (J().people || '')
        .replace(/\(.*?\)/g, '')
        .trim()
        .split(' ')
        .pop() ||
      J().home ||
      '',
    city: J().city || (String(J().address || '').match(/,\s*([^,]+)$/) || [])[1] || '',
    ref: String(J().customerId || J().id || ''),
    job: String(J().id || '').replace(/^st-/, ''),
    why: (VISIT.card() || {}).name || '',
    words: t.words,
  });
  function demoChange(m) {
    const l = demoList(),
      x = l.find(y => y.id === m.id);
    if (REAL() || !x || (m.rev && m.rev !== x.rev) || ['started', 'done'].includes(x.status)) return;
    for (const k of ['status', 'to', 'to_id', 'day', 'part']) if (k in m) x[k] = m[k];
    keepDemo(l);
    refresh();
  }
  if (window.Relay && Relay.on)
    Relay.on('hh/turn/answer', m => {
      if (m && typeof m === 'object') demoChange(m);
    });

  /* ---------------- turned over to me ---------------- */
  /** Sample turnovers for a salesperson in demo mode. A signed-in account never sees them. */
  const samples = () => {
    const at = new Date(Date.now() - 36e5).toISOString();
    const a = (k, n, l, w, x) => Object.assign({ k, n, l, w, from: at }, x);
    return [
      {
        id: 'demo_1',
        kind: 'sale',
        trade: 'hvac',
        day: days(5)[2],
        part: 'morning',
        status: 'calendar',
        from: 'Sam',
        name: 'Rivera (example)',
        city: 'Mesa',
        ref: 'demo:rivera',
        job: '20418',
        why: 'Tune-up',
        words: 'The upstairs bedroom is an oven.',
        doc: {
          why: 'Tune-up',
          lead: 'tuneup',
          words: 'The upstairs bedroom is an oven.',
          reasons: [
            { t: 'They asked what a new one costs', s: '“What would a new system even run us?”' },
            { t: 'The system is 12 years old', s: 'Working today, and at risk of failure at its age.' },
          ],
          decides: 'Both of them. Home after 9 on that day.',
          how: 'Show the work',
          promised: 'You’ll bring the attic photos',
        },
        scorecard: {
          v: 1,
          at,
          by: 'Sam',
          why: 'Tune-up',
          words: 'The upstairs bedroom is an oven.',
          units: ['System 1'],
          areas: [
            a('hvac:0', 'Heating and cooling', 2, 'Working today. At its age, it’s at risk of failure.', {
              a: 12,
              s: true,
            }),
            a('air:0', 'Air and ducts', 3, 'One duct in the attic has come loose.'),
            a('ins', 'Insulation', 2, 'Thin over the two back bedrooms.'),
            a('wh', 'Water heater', 2, 'There’s rust on the tank or its fittings.', { a: 9 }),
            a('water', 'Water quality', 1, 'There’s some scale on the faucets.'),
            a('elec', 'Electrical', 0, 'Labeled and in good shape.', { a: 6 }),
            a('plumb', 'Plumbing', 0, 'No leaks or stains where we looked.'),
          ],
          plan: [
            { k: 'air:0', c: 'now', n: 'Air and ducts' },
            { k: 'ins', c: 'year', n: 'Insulation' },
            { k: 'wh', c: 'year', n: 'Water heater' },
            { k: 'hvac:0', c: 'later', n: 'Heating and cooling' },
            { k: 'water', c: 'later', n: 'Water quality' },
          ],
        },
      },
      {
        id: 'demo_2',
        kind: 'sale',
        trade: 'insulation',
        day: days(5)[3],
        part: 'afternoon',
        status: 'calendar',
        from: 'Dana',
        name: 'Okafor (example)',
        city: 'Gilbert',
        ref: 'demo:okafor',
        job: '20397',
        why: 'Insulation',
        words: 'The back room never cools down.',
        doc: {
          why: 'Insulation',
          lead: 'ins',
          words: 'The back room never cools down.',
          reasons: [{ t: 'Insulation', s: 'Thin over the back room' }],
        },
        scorecard: null,
      },
    ];
  };
  /** Is this one for whoever uses a demo device now? */
  const forMe = t => {
    const p = Trades.mine();
    if (!p) return false;
    return canTake({ role: p.role, trade: p.trade, sell_trades: p.sells }, t);
  };
  const incoming = () =>
    REAL()
      ? mine().in || []
      : demoList()
          .filter(t => forMe(t) && !['done', 'canceled'].includes(t.status))
          .concat(role() === 'sales' ? samples() : []);
  const outgoing = () => (REAL() ? mine().out || [] : []);
  /** One turnover with its handoff, from the device; the server is asked again when it isn't there yet. */
  async function get(id) {
    if (!REAL()) return incoming().find(t => t.id === id) || null;
    const have = (mine().docs || {})[id];
    if (have) return have;
    try {
      const { data, error } = await Backend.db().rpc('open_turnover', { p_id: id });
      return error ? null : data;
    } catch (e) {
      return null;
    }
  }

  /** Starts the next person's visit, with the scorecard and their words already in it. */
  function start(t, jobNo) {
    const d = t.doc || {},
      real = REAL(),
      job = {
        id: jobNo,
        real,
        track: role(),
        booked: d.why || '',
        people: t.name || '',
        city: t.city || '',
        state: t.state || '',
        customerId: t.ref || 'job:' + t.job,
        known: true,
        home: real
          ? 'Job ' + jobNo + (t.city ? ' · ' + t.city : '')
          : `${String(t.name).replace(/\s*\(.*\)/, '')} residence`,
        address: [t.city, t.state].filter(Boolean).join(', '),
        time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        heat: '',
      };
    beginVisit(job);
    F.turn = {
      id: t.id,
      kind: t.kind,
      trade: t.trade,
      from: t.from || '',
      visit: t.visit || null,
      doc: d,
      scorecard: t.scorecard || null,
    };
    if (P.visit) {
      const area = Object.keys(AREA_TRADE).find(m => AREA_TRADE[m] === t.trade),
        own = LeadCards.list().find(c => LeadCards.reasonAreas(c)[0] === area);
      // they said yes to the health check already; without a scorecard, the visit is about the job that was handed over
      if (t.scorecard) F.data.v_health = VISIT_HEALTH.yes;
      const lead = t.scorecard && LeadCards.byId(d.lead) ? d.lead : own ? own.id : d.lead;
      if (LeadCards.byId(lead)) F.data.v_lead = lead;
      if (t.scorecard) HOMES.open(t.scorecard);
    }
    if (d.words) F.data.e_top_pain = d.words;
    if (BUYER_STYLE_OPTS.includes(d.how)) F.data.f_bstyle = d.how;
    if (d.bundle && role() === 'sales') HH.takeOver(d.bundle, t.from);
    if (!real) demoChange({ id: t.id, status: 'started' });
    renderField();
  }
  /** Saved with a visit that came from a turnover (js/visit-sync.js): it moves the turnover along, and tells the sender. */
  function record() {
    if (!F.turn) return undefined;
    const t = window.VISITUI && P.visit ? VISITUI.tiers().find(x => VISIT.tech() || x.key === HH.state().mine) : null,
      added = t ? t.lines.filter(l => l.price !== 0).map(l => l.name.slice(0, 80)) : [];
    return {
      id: F.turn.id,
      result: { outcome: D().f_outcome || '', added: added.slice(0, 12), total: t ? t.total : null },
    };
  }

  window.addEventListener('online', () => load(true));
  document.addEventListener('visibilitychange', () => document.hidden || load());
  setInterval(() => (V.view === 'today' || (F.turns || []).length) && !document.hidden && load(), KEEP_FRESH);
  return Object.assign({}, TurnJobs, {
    AREA_TRADE,
    WHAT,
    first,
    reasons,
    waterLead,
    canTest,
    tested,
    allJobs,
    list,
    said,
    sent,
    open,
    prompt,
    settle,
    people,
    likely,
    view,
    pillOf,
    put,
    takeBack,
    no,
    undoNo,
    save,
    load,
    incoming,
    outgoing,
    get,
    start,
    record,
  });
})();
window.TURNS = TURNS;
