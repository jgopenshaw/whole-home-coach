/* Whole-Home Coach: Home Health sections (shared: identical in both apps)
   Home Health sections are process steps (special:'hh', hh:'<section>') that the
   leader adds, switches on or off, and trims item by item in the process builder.
   Sections: cooling & heating, air quality and return dust, water heater, plumbing, water
   quality, attic insulation, heat load, electrical panel, plus the Home Score
   scorecard and the bundle builder.
   - Homes can have several HVAC systems: cooling and air quality are recorded per
     system; the heat load sizes each system on its own.
   - Visit data lives in F.data.__hh, so it is saved and resumed with the visit.
   - Projects, prices, free bonuses, rebates, financing and heat load design
     conditions are the company's setup (js/bundles.js), set by managers and
     admins in Admin > Bundles and bonuses.
*/
(function () {
  'use strict';
  const O = (v, l, d = 0, t = '', x = {}) => Object.assign({ v, l, d, t }, x);
  const FL = a => a.map(([v, l, d]) => O(v, l, d));
  const n = v => (v === '' || v == null || isNaN(+v) ? null : +v);
  const filled = v => v != null && v !== '' && !(Array.isArray(v) && !v.length);
  const E = s =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const money = x => '$' + Math.round(x || 0).toLocaleString('en-US');
  const uid = () => 'u' + Math.random().toString(36).slice(2, 9);

  /* ---------------- sections and inspection items: js/homehealth-checks.js ---------------- */
  const MODS = window.HH_MODS;
  /* ---------------- the company's checks (admin console, 0.34.0) ----------------
     MODS above are the built-in checks. An admin can hide, reword, rescore, reorder and change who sees
     each one, and add new checks; the document comes from the company (or the platform default) and is
     applied on top of the built-in copy kept in BASE. Built-in checks can be hidden but never deleted,
     because the Home Score, heat load and bundle read some of them by key. */
  const BASE = JSON.parse(JSON.stringify(MODS));
  const CKEY = 'whcoach_hh_catalog';
  let CAT = null,
    CATSRC = '';
  const clean = (x, max) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : null);
  const pts = x => (typeof x === 'number' && isFinite(x) ? Math.max(0, Math.min(100, x)) : null);
  function roleOf(f) {
    return f.m === 'tech' ? 'tech' : f.m === 'sales' ? 'sales' : 'both';
  }
  function setRole(f, r) {
    if (r === 'tech' || r === 'sales') f.m = r;
    else delete f.m;
  }
  function okRules(r) {
    return Array.isArray(r)
      ? r
          .filter(
            q => Array.isArray(q) && ['>', '>=', '<', '<='].includes(q[0]) && isFinite(+q[1]) && pts(+q[2]) != null
          )
          .slice(0, 6)
          .map(q => [q[0], +q[1], pts(+q[2]), String(q[3] || '').slice(0, 200)])
      : null;
  }
  function customField(x) {
    if (
      !x ||
      !/^c_[a-z0-9]{2,20}$/.test(x.k || '') ||
      !clean(x.l, 120) ||
      !['num', 'seg', 'sel', 'flags', 'pf'].includes(x.t)
    )
      return null;
    const f = { k: x.k, l: clean(x.l, 120), t: x.t === 'pf' ? 'seg' : x.t, custom: true, kind: x.t };
    if (clean(x.u, 30)) f.u = clean(x.u, 30);
    setRole(f, x.roles);
    const opts = (Array.isArray(x.o) ? x.o : [])
      .filter(o => o && /^[a-z0-9_]{1,30}$/.test(o.v || '') && clean(o.l, 80))
      .slice(0, 20)
      .map(o => O(o.v, clean(o.l, 80), pts(o.d) || 0, clean(o.t, 200) || ''));
    if (x.t === 'pf') {
      const fail = opts.find(o => o.v === 'fail') || O('fail', 'Fail', 10, '');
      f.o = [O('pass', 'Pass'), O('fail', 'Fail', fail.d, fail.t || f.l + ': failed')];
    } else if (x.t === 'num') {
      const r = okRules(x.rules);
      if (r && r.length) f.rules = r;
    } else {
      if (!opts.length) return null;
      f.o = opts;
    }
    return f;
  }
  function applyCatalog(doc, src) {
    CAT = doc && typeof doc === 'object' && doc.sections && typeof doc.sections === 'object' ? doc : null;
    CATSRC = CAT ? src || 'local' : '';
    Object.keys(BASE).forEach(m => {
      const b = JSON.parse(JSON.stringify(BASE[m])),
        c = (CAT && CAT.sections[m]) || {},
        fo = c.fields || {};
      ['name', 'goal', 'coach'].forEach(k => {
        const v = clean(c[k], k === 'name' ? 60 : 400);
        if (v) b[k] = v;
      });
      if (pts(c.w) != null) b.w = pts(c.w);
      let fields = b.fields
        .map(f => {
          const o = fo[f.k] || {};
          if (o.hide === true) return null;
          if (clean(o.l, 120)) f.l = clean(o.l, 120);
          if (clean(o.u, 30)) f.u = clean(o.u, 30);
          if (o.roles) setRole(f, o.roles);
          if (o.o && f.o)
            f.o.forEach(op => {
              const x = o.o[op.v];
              if (!x) return;
              if (clean(x.l, 80)) op.l = clean(x.l, 80);
              if (pts(x.d) != null) op.d = pts(x.d);
              if (typeof x.t === 'string') op.t = x.t.slice(0, 200);
            });
          const r = okRules(o.rules);
          if (r && f.rules) f.rules = r;
          return f;
        })
        .filter(Boolean);
      (Array.isArray(c.custom) ? c.custom : []).forEach(x => {
        const f = customField(x);
        if (f && !fields.some(y => y.k === f.k)) fields.push(f);
      });
      if (Array.isArray(c.order)) {
        const at = k => {
          const i = c.order.indexOf(k);
          return i < 0 ? 1e3 : i;
        };
        fields = fields
          .map((f, i) => [f, i])
          .sort((a, z) => at(a[0].k) - at(z[0].k) || a[1] - z[1])
          .map(x => x[0]);
      }
      Object.assign(MODS[m], { name: b.name, goal: b.goal, coach: b.coach, w: b.w, fields });
    });
  }
  /* What the database returns (hh_catalog()): the company's own checks, else the platform default. */
  function useCatalog(r) {
    const doc = (r && (r.company || r.platform)) || null,
      src = r && r.company ? 'company' : r && r.platform ? 'platform' : 'builtin';
    applyCatalog(doc, src);
    CATSRC = src;
    store.set(CKEY, { doc, src });
    try {
      rerender();
    } catch (e) {}
  }
  /* Calculations that read built-in checks by key: hiding one of these switches that calculation off. */
  const CALC = {
    hvac: {
      keys: ['sysType', 'age', 'refrig', 'tons', 'rla', 'amps', 'spS', 'spR', 'capR', 'capM'],
      notes: [
        'Compressor amps against the nameplate RLA',
        'Total static pressure (supply + return)',
        'Capacitor reading against its rating',
        'System size and age feed the bundle and the heat load',
        'System age against Turnover rules',
      ],
    },
    air: { keys: [], notes: [] },
    wh: {
      keys: ['type', 'age'],
      notes: [
        'Water heater age against its expected life and Turnover rules (tank or tankless)',
        'Very hard water with no working softener',
      ],
    },
    plumb: { keys: [], notes: [] },
    water: {
      keys: ['hard', 'soft', 'softAge'],
      notes: ['Hardness: moderately hard, hard and very hard', 'Softener age against Turnover rules'],
    },
    ins: { keys: ['type', 'd1', 'd2', 'd3'], notes: ['Attic R-value from type and depth, against the R-38 target'] },
    load: {
      keys: ['ht', 'win', 'glass', 'west', 'tight', 'ducts', 'occ', 'wallR', 'atticR'],
      notes: ['The heat load sizes each system from these'],
    },
    elec: { keys: ['age'], notes: ['Panel age against Turnover rules'] },
  };

  const SPECIAL = {
    score: {
      name: 'Home Score review',
      goal: 'Walk the homeowner through every rating, worst first, with the reading or photo behind it.',
      coach: 'Ask: "Which of these worries you most?" Then stop talking.',
    },
    bundle: {
      name: 'Home Health bundle',
      goal: 'Build the bundle that fixes what you found, and show the monthly payment.',
      coach: 'Only include items backed by a finding. Show the monthly option next to the total.',
    },
  };
  const ORDER = ['hvac', 'air', 'wh', 'plumb', 'water', 'ins', 'elec'];
  const ALL = ['hvac', 'air', 'wh', 'plumb', 'water', 'ins', 'load', 'elec', 'score', 'bundle'];
  const PER = new Set(['hvac', 'air']);
  /* ---------------- ratings (js/turnover-rules.js) ----------------
     A score gives a rating by its range. A system's rating is the worse of that and its age rule. */
  const PLAN = 2; // "Plan for it" or worse is suggested in the bundle
  const lvl = s => (s >= 85 ? 0 : s >= 70 ? 1 : s >= 50 ? 2 : 3);
  const level = r => Math.max(lvl(r.s), r.rule ? r.rule.level : 0);
  /** The one line that explains a rating: the age rule when it sets the rating, else the biggest finding. */
  const reason = r => (r.rule && r.rule.level > lvl(r.s) ? r.rule.text : r.f[0] ? r.f[0].t : '');
  const ratingPill = l => `<span class="pill ${RATINGS[l].pill}">${RATINGS[l].name}</span>`;

  function step(m, on) {
    const src = MODS[m] || SPECIAL[m];
    return {
      id: 'hh_' + m,
      key: 'hh_' + m,
      title: src.name,
      goal: src.goal,
      coach: src.coach,
      special: 'hh',
      hh: m,
      on: on !== false,
      off: [],
      fields: [],
      triggers: [],
    };
  }

  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  {
    const c = store.get(CKEY, null);
    if (c && c.doc) {
      applyCatalog(c.doc, c.src);
      CATSRC = c.src || 'local';
    }
  }
  // demo mode: the console's admin edits reach the phones on the pod code (signed in, the database is the source)
  if (window.Relay && Relay.on)
    try {
      Relay.on('hh/catalog', m => {
        if (CATSRC === 'company' || CATSRC === 'platform' || CATSRC === 'builtin') return;
        if (m && typeof m === 'object') {
          applyCatalog(m.doc || null, 'local');
          store.set(CKEY, { doc: m.doc || null, src: 'local' });
          rerender();
        }
      });
    } catch (e) {}

  /* ---------------- visit state ---------------- */
  const hasF = () => typeof F !== 'undefined' && F && F.data;
  function st() {
    const d = F.data;
    if (!d.__hh || typeof d.__hh !== 'object')
      d.__hh = { units: [{ id: uid(), name: 'System 1' }], cu: 0, d: {}, b: {}, home: {} };
    const s = d.__hh;
    if (!s.units || !s.units.length) s.units = [{ id: uid(), name: 'System 1' }];
    if (s.cu >= s.units.length) s.cu = 0;
    s.home = s.home || {};
    s.b = s.b || {};
    return s;
  }
  const units = () => st().units;
  const ukey = (m, u) => (PER.has(m) ? m + '@' + units()[u ?? st().cu].id : m);
  const md = (m, u) => st().d[ukey(m, u)] || {};
  const bag = (m, u) => {
    const k = ukey(m, u),
      D = st().d;
    return D[k] || (D[k] = {});
  };
  const unitName = u => (units()[u] && units()[u].name) || 'System ' + (u + 1);
  const procSteps = () => (typeof P !== 'undefined' && P && P.steps ? P.steps : []);
  /** The Whole-Home Visit (js/visit-template.js) has no step for each section: its rules say what is open to whom. */
  const visit = () => (typeof P !== 'undefined' && P && P.visit && window.VISIT ? window.VISIT : null);
  const isOn = m =>
    visit() ? visit().isOpen(m) : procSteps().some(s => s.special === 'hh' && s.hh === m && s.on !== false);
  const stepOf = m => procSteps().find(s => s.special === 'hh' && s.hh === m);
  const techMode = () => (typeof trackOf === 'function' && typeof P !== 'undefined' ? trackOf(P) === 'tech' : true);
  /** A check with when: [other check, answers] shows only once the other check has one of those answers. */
  const shown = (f, d) => !f.when || f.when[1].includes(d[f.when[0]]);
  function fieldsOf(m, s) {
    s = s || stepOf(m);
    const off = (s && s.off) || [],
      v = visit();
    if (v) return visitFields(m, v);
    return (MODS[m] ? MODS[m].fields : [])
      .filter(f => !f.visit && !off.includes(f.k) && (!f.m || (f.m === 'sales' ? !techMode() : techMode())))
      .map(f => withOptions(f, o => !o.visit));
  }
  /** The same check with only some of its options (the same object when nothing is left out). */
  const withOptions = (f, keep) => (f.o && !f.o.every(keep) ? Object.assign({}, f, { o: f.o.filter(keep) }) : f);
  /** In The Whole-Home Visit: readings and anything that needs opening only for the person trained for this area. */
  function visitFields(m, v) {
    const hands = v.handsOn(m),
      tuneUp = m === 'hvac' && v.fullTuneUp(), // it asks the system type itself
      sees = f =>
        (hands || !(f.hands || f.m === 'tech')) && !(f.m === 'sales' && techMode()) && !(tuneUp && f.k === 'sysType');
    return (MODS[m] ? MODS[m].fields : []).filter(sees).map(f => {
      const g = withOptions(f, o => hands || !o.hands);
      if (g.t !== 'flags') return g;
      return Object.assign({}, g, { o: g.o.concat(O(NOTHING, 'Nothing unusual')) });
    });
  }
  const NOTHING = 'nothing'; // "Nothing unusual": the area was looked at, and it clears the other flags

  /* ---------------- scoring ---------------- */
  const cmp = (v, op, x) =>
    op === '>' ? v > x : op === '>=' ? v >= x : op === '<' ? v < x : op === '<=' ? v <= x : v === x;
  function insR() {
    const d = md('ins');
    const tf = MODS.ins.fields.find(f => f.k === 'type');
    const o = tf && tf.o.find(o => o.v === d.type);
    if (!o) return null;
    if (o.rpi === 0) return 0;
    const ds = [d.d1, d.d2, d.d3].map(n).filter(x => x != null);
    return ds.length ? (ds.reduce((a, b) => a + b, 0) / ds.length) * o.rpi : null;
  }
  /** The age rule this section has reached, or null. A hidden age check switches its rule off. */
  function ageRule(m, d) {
    const has = k => filled(d[k]) && fieldsOf(m).some(f => f.k === k && shown(f, d));
    if (m === 'water') return has('softAge') ? TurnoverRules.reached('softener', n(d.softAge)) : null;
    const key = { hvac: 'hvac', elec: 'panel', wh: d.type === 'tankless' ? 'wh_tankless' : 'wh_tank' }[m];
    return key && has('age') ? TurnoverRules.reached(key, n(d.age)) : null;
  }
  function scoreMod(m, u) {
    if (!isOn(m)) return null;
    const d = md(m, u);
    if (!Object.keys(d).length) return null;
    // a finding with age: true comes from age alone, not from something seen or measured
    const r = { s: 100, f: [], cap: null, rule: ageRule(m, d) },
      ded = (x, t, age) => {
        r.s -= x;
        r.f.push({ d: x, t, age: !!age });
      };
    fieldsOf(m).forEach(f => {
      const v = d[f.k];
      if (!filled(v)) return;
      if (f.t === 'num' && f.rules) {
        const h = f.rules.find(q => cmp(+v, q[0], q[1]));
        if (h) ded(h[2], h[3].replace('{v}', v), ['age', 'softAge'].includes(f.k));
      }
      if (f.t === 'seg' || f.t === 'sel') {
        const o = f.o.find(o => o.v === v);
        if (o) {
          if (o.cap != null) {
            r.cap = o.cap;
            r.f.push({ d: 99, t: o.t });
          } else if (o.d) ded(o.d, o.t || f.l + ': ' + o.l);
        }
      }
      if (f.t === 'flags' && Array.isArray(v))
        f.o.forEach(o => {
          if (v.includes(o.v) && o.d) ded(o.d, o.t || o.l);
        });
    });
    if (m === 'hvac') {
      const rla = n(d.rla),
        a = n(d.amps);
      if (rla && a != null) {
        const p = (a / rla) * 100;
        if (p >= 110) ded(25, `Compressor at ${p.toFixed(0)}% of RLA: overloaded`);
        else if (p > 100) ded(12, `Compressor at ${p.toFixed(0)}% of RLA`);
      }
      const ss = n(d.spS),
        sr = n(d.spR);
      if (ss != null && sr != null) {
        const t = Math.abs(ss) + Math.abs(sr);
        if (t > 0.8) ded(20, `Total static ${t.toFixed(2)} in.: serious airflow restriction`);
        else if (t > 0.5) ded(10, `Total static ${t.toFixed(2)} in., above the 0.5 rating`);
      }
      const cr = n(d.capR),
        cm = n(d.capM);
      if (cr && cm != null) {
        const dv = (Math.abs(cm - cr) / cr) * 100;
        if (dv > 20) ded(18, `Compressor capacitor ${dv.toFixed(0)}% off rating: failed`);
        else if (dv > 6) ded(10, `Compressor capacitor ${dv.toFixed(0)}% off rating: weakening`);
      }
    }
    if (m === 'wh') {
      const a = n(d.age),
        tl = d.type === 'tankless';
      if (a != null) {
        if (tl ? a >= 20 : a >= 15) ded(55, `${a}-year-old unit, well past its life`, true);
        else if (!tl && a >= 12) ded(40, `${a} years old: past the 8–12 year tank life`, true);
        else if (!tl && a >= 9) ded(25, `${a} years old: in the replacement window`, true);
      }
      const w = md('water');
      if (n(w.hard) > 10.5 && w.soft !== 'working')
        ded(5, 'Very hard water with no working softener speeds up sediment');
    }
    if (m === 'water') {
      const g = n(d.hard);
      if (g != null) {
        if (g > 10.5) ded(25, `Hardness ${g} gpg: very hard`);
        else if (g >= 7) ded(18, `Hardness ${g} gpg: hard`);
        else if (g >= 3.5) ded(8, `Hardness ${g} gpg: moderately hard`);
      }
      if (d.soft === 'none' && g >= 7) ded(15, 'No softener protecting the plumbing and water heater');
    }
    if (m === 'ins') {
      const R = insR();
      if (R != null) {
        const base = R >= 38 ? 100 : R >= 30 ? 85 : R >= 19 ? 60 : R >= 11 ? 40 : 20;
        if (base < 100) ded(100 - base, `About R-${Math.round(R)}, below the R-38 target`);
      }
    }
    if (r.cap != null) r.s = Math.min(r.s, r.cap);
    r.s = Math.max(0, Math.min(100, Math.round(r.s)));
    r.f.sort((a, b) => b.d - a.d);
    return r;
  }
  function scores() {
    const o = {},
      N = units().length;
    ORDER.forEach(m => {
      if (PER.has(m))
        for (let u = 0; u < N; u++) {
          const r = scoreMod(m, u);
          if (r) o[m + ':' + u] = r;
        }
      else {
        const r = scoreMod(m);
        if (r) o[m] = r;
      }
    });
    if (isOn('load'))
      for (let u = 0; u < N; u++) {
        const r = evalFit(u);
        if (r) o['fit:' + u] = r;
      }
    return o;
  }
  function catName(k) {
    const [m, u] = k.split(':');
    const b = m === 'fit' ? 'System sizing' : MODS[m] ? MODS[m].name : m;
    return u != null && units().length > 1 ? b + ': ' + unitName(+u) : b;
  }
  function catW(k) {
    const [m, u] = k.split(':');
    const w = m === 'fit' ? 6 : MODS[m] ? MODS[m].w : 0;
    return u != null ? w / units().length : w;
  }
  function allCats() {
    const N = units().length,
      o = [];
    ORDER.forEach(m => {
      if (!isOn(m)) return;
      if (PER.has(m)) for (let u = 0; u < N; u++) o.push(m + ':' + u);
      else o.push(m);
    });
    if (isOn('load')) for (let u = 0; u < N; u++) o.push('fit:' + u);
    return o;
  }
  function overall(sc) {
    let w = 0,
      t = 0;
    Object.keys(sc).forEach(k => {
      w += catW(k);
      t += catW(k) * sc[k].s;
    });
    return w ? Math.round(t / w) : null;
  }

  /* ---------------- heat load (block estimate) ---------------- */
  const twoStory = () => +(st().home.stories || 1) === 2;
  function floorOf(u) {
    if (!twoStory()) return 'whole';
    const f = units()[u] && units()[u].floor;
    return ['down', 'up', 'both'].includes(f) ? f : units().length === 1 ? 'both' : u === 0 ? 'down' : 'up';
  }
  const ownArea = u => n(units()[u] && units()[u].sqft);
  const homeSqft = () => n(st().home.sqft) || units().reduce((t, _, u) => t + (ownArea(u) || 0), 0) || null;
  function areaFor(u) {
    const own = ownArea(u);
    if (own) return own;
    const tot = n(st().home.sqft);
    if (!tot) return null;
    const N = units().length;
    if (N === 1) return tot;
    const named = units()
        .map((_, i) => ownArea(i))
        .filter(Boolean),
      rest = Math.max(0, tot - named.reduce((a, b) => a + b, 0)),
      un = N - named.length;
    return un && rest ? rest / un : null;
  }
  function defaultAttic(u) {
    const a = areaFor(u) || 0,
      f = floorOf(u);
    return f === 'down' ? 0 : f === 'both' ? a / 2 : a;
  }
  function specFor(u) {
    const f = floorOf(u),
      ov = n(units()[u] && units()[u].attic),
      L = md('load'),
      da = L.ducts !== 'no',
      ceil = ov != null ? ov : defaultAttic(u);
    return { area: areaFor(u), ceil, st: f === 'both' ? 2 : 1, ducts: f === 'down' ? ceil > 0 && da : da, floor: f };
  }
  function loadCalc(u, atticOverride) {
    const sp = specFor(u),
      area = n(sp.area);
    if (!area) return null;
    const L = md('load'),
      ds = setup().design,
      tot = homeSqft() || area,
      dT = (+ds.outdoor || 110) - (+ds.indoor || 75),
      aT = (+ds.attic || 145) - (+ds.indoor || 75);
    const ht = +L.ht || 9,
      winPct = (+L.win || 15) / 100,
      glassF = ({ single: 80, dual: 55, lowE: 38 }[L.glass] || 55) * (L.west === 'yes' ? 1.15 : 1),
      ach = { tight: 0.35, avg: 0.6, leaky: 1 }[L.tight] || 0.6;
    const occ = (n(L.occ) ?? 4) * Math.min(1, area / tot),
      iR = insR(),
      atticR = Math.max(3, atticOverride ?? n(L.atticR) ?? (iR != null ? iR : 19)),
      // blank means not checked, so assume R-13; 0 means no insulation, and a bare wall is still about R-4
      wallR = Math.max(4, n(L.wallR) ?? 13);
    const foot = area / sp.st,
      perim = 4 * Math.sqrt(foot),
      winA = area * winPct;
    const p = {
      Ceiling: (sp.ceil * aT) / atticR,
      Walls: (Math.max(0, perim * ht * sp.st - winA) * 40 * (dT / 35)) / wallR,
      Windows: winA * glassF,
      'Air leakage': area * ht * ach * 0.018 * dT,
      People: occ * 300,
      'Lights & appliances': 1200 * Math.min(1, area / tot) + 0.4 * area,
    };
    const sub = Object.values(p).reduce((a, b) => a + b, 0);
    p.Ducts = (sub * ((sp.ducts ? +ds.ductAttic : +ds.ductOther) || 0)) / 100;
    const total = sub + p.Ducts,
      tons = total / 12000;
    return {
      p,
      total,
      tons,
      recTons: Math.min(5, Math.max(1.5, Math.ceil((tons - 0.15) * 2) / 2)),
      atticR,
      area,
      ceil: sp.ceil,
      floor: sp.floor,
      over5: tons > 5.15,
    };
  }
  function evalFit(u) {
    const lc = loadCalc(u),
      t = n(md('hvac', u).tons);
    if (!lc || t == null) return null;
    const r = { s: 100, f: [] },
      ded = (x, tx) => {
        r.s -= x;
        r.f.push({ d: x, t: tx });
      };
    const d = t - lc.recTons;
    if (d >= 1)
      ded(40, `${t}-ton system is ${d} tons oversized for an estimated ${lc.recTons}-ton load: short cycling and wear`);
    else if (d > 0.5) ded(20, `${t}-ton system is slightly oversized for a ${lc.recTons}-ton load`);
    else if (d <= -1)
      ded(
        45,
        `${t}-ton system is undersized for an estimated ${lc.recTons}-ton load: it will run nonstop on the hottest days`
      );
    else if (d < -0.5) ded(25, `${t}-ton system is slightly undersized for a ${lc.recTons}-ton load`);
    else r.f.push({ d: 0, t: `${t}-ton system matches the estimated ${lc.recTons}-ton load` });
    if (lc.over5) ded(10, 'Load exceeds 5 tons: consider two systems or zoning');
    r.s = Math.max(0, Math.round(r.s));
    r.f.sort((a, b) => b.d - a.d);
    return r;
  }
  function sizeFor(u) {
    const lc = isOn('load') ? loadCalc(u) : null;
    if (lc) return { tons: String(lc.recTons), src: 'heat load' };
    const h = md('hvac', u);
    if (h.tons) return { tons: h.tons, src: 'current size' };
    const sq = areaFor(u) || 1800;
    return {
      tons: sq < 1000 ? '2' : sq < 1200 ? '2.5' : sq < 1400 ? '3' : sq < 1500 ? '3.5' : sq < 1700 ? '4' : '5',
      src: 'square footage',
    };
  }

  /* ---------------- bundle (the setup and the tier rules: js/bundles.js) ---------------- */
  const DAY = 864e5;
  /** The estimate they have been shown, while it is still good. Its setup is frozen: later Admin changes don't move it. */
  const shownEst = () => {
    const e = hasF() && F.data.__hh && F.data.__hh.est;
    return e && e.setup && e.until > Date.now() ? e : null;
  };
  const setup = () => (shownEst() || {}).setup || Bundles.get();
  /** The project they called about: the rep's pick, else (in The Whole-Home Visit) the lead card's. */
  const baseId = () => st().base ?? ((visit() && visit().card()) || {}).base ?? '';
  const lower = x => x.charAt(0).toLowerCase() + x.slice(1);
  /**
   * Does the health check support this? 'yes', 'some' (keep an eye on it), 'no', or 'unknown' when it was not checked.
   * u: one heating and cooling system; without it, any system in the home.
   */
  function need(finding, u) {
    if (finding === 'always') return 'yes';
    const sc = scores(),
      us = u == null ? units().map((_, i) => i) : [u];
    const rating = l => {
      const levels = l.filter(Boolean).map(level);
      return !levels.length ? 'unknown' : ['no', 'some', 'yes', 'yes'][Math.max(...levels)];
    };
    const any = (bags, bad) => {
      const pairs = bags.flatMap(d => Object.keys(bad).map(k => [bad[k], d[k]])).filter(([, v]) => filled(v));
      return !pairs.length ? 'unknown' : pairs.some(([l, v]) => l.includes(v)) ? 'yes' : 'no';
    };
    const air = us.map(i => md('air', i));
    switch (finding) {
      case 'hvac':
        return rating(us.map(i => sc['hvac:' + i]));
      case 'ins':
        return sc.ins && level(sc.ins) > 0 ? 'yes' : rating([sc.ins]); // insulation is suggested from "Keep an eye on it"
      case 'wh':
      case 'water':
      case 'elec':
        return rating([sc[finding]]);
      case 'dust':
        return any(air, { plenum: ['moderate', 'heavy'], blower: ['dusty', 'caked'] });
      case 'filter':
        return any(air, { fCond: ['dirty', 'clogged'], fType: ['none', 'fiberglass', 'washable'] });
      case 'nowater':
        return any([md('water')], { ro: ['no'] });
      case 'nosurge':
        return any([md('elec')], { surge: ['no'] });
    }
    return 'unknown';
  }
  /** Why a project is suggested or not, in one line, with its rating when it has one. */
  function findingLine(finding, u) {
    const sc = scores(),
      a = need(finding, u);
    if (['hvac', 'ins', 'wh', 'water', 'elec'].includes(finding)) {
      const r = finding === 'hvac' ? sc['hvac:' + (u || 0)] : sc[finding];
      return { why: r ? reason(r) || 'No problems found' : 'Not inspected', level: r ? level(r) : null };
    }
    const words = {
      dust: ['Dust past the filter', 'No dust past the filter'],
      filter: ['The filter is dirty, missing or low-capture', 'The filter is fine'],
      nowater: ['No drinking water system', 'They already have a drinking water system'],
      nosurge: ['No whole-home surge protector', 'The panel already has one'],
      always: ['Fits every home', ''],
    }[finding];
    return { why: a === 'unknown' ? 'Not checked yet' : words[a === 'no' ? 1 : 0], level: null };
  }
  const isSystem = p => p.price === 'size';
  /** What the base job picker calls a project: systems go by their trade, since that is what people call about. */
  const callName = p => (isSystem(p) ? BUNDLE_TRADES[p.trade] : p.name);

  /** over: {b, pick, giveBase} for one of The Whole-Home Visit's three options, instead of what the bundle step holds. */
  function bundle(over) {
    const s = setup(),
      sc = scores(),
      S = Object.assign({}, st(), over),
      b = S.b,
      N = units().length,
      est = shownEst(),
      priced = !!est || Bundles.priced(),
      who = Trades.onVisit(),
      sells = p => Trades.canSell(who, p.trade);
    const prior = S.prior || null, // what another salesperson already sold here: it counts, and nobody changes it
      projects = s.projects.filter(
        p => p.on && (!priced || Bundles.offered(s, p)) && !(prior && prior.rows.some(r => r.p === p.id))
      ),
      // what they called about; in a trade this salesperson can't sell, that job is turned over (js/trades.js)
      called = projects.find(p => p.base && p.id === baseId()) || null,
      picked = called && sells(called) ? called : null,
      // no reason for the call: the bundle starts from the heating and cooling system
      system = projects.find(isSystem) || null;
    let base = picked || (!prior && system && sells(system) ? system : null);
    const sizes = Object.keys(s.sys)
        .filter(k => s.sys[k] > 0)
        .sort((a, c) => a - c),
      snap = t => sizes.find(k => +k >= +t - 1e-9) || sizes[sizes.length - 1] || t;
    const attic = Math.round(units().reduce((t, _, u) => t + specFor(u).ceil, 0) || homeSqft() || 0);
    const line = (p, u) => {
      const f = findingLine(p.finding, u),
        it = { p: p.id, k: p.id, name: p.name, sub: f.why, level: f.level, need: need(p.finding, u) };
      it.held = sells(p) ? '' : Trades.fromBundle(p.trade); // no price for a trade they can't sell
      if (isSystem(p)) {
        const z = sizeFor(u),
          tons = snap(z.tons),
          x = units()[u],
          fit = sc['fit:' + u];
        it.k = p.id + '_' + x.id;
        it.u = u;
        it.stg = b['stage_' + x.id] || 'single';
        it.name = `${N > 1 ? unitName(u) + ': ' : ''}${tons}-ton ${lower(p.name)}`;
        it.sub += ` · sized by ${z.src}${fit && fit.f[0] && fit.f[0].d > 0 ? ' · ' + fit.f[0].t : ''}`;
        it.price = Math.round((s.sys[tons] || 0) * s.stage[it.stg]);
      } else if (p.price === 'sqft') {
        it.sub += ` · ${attic.toLocaleString('en-US')} sq ft of attic${priced && !it.held ? ` at $${p.amount} per sq ft` : ''}`;
        it.price = Math.round(attic * p.amount);
      } else it.price = p.amount;
      it.isBase = !!base && p.id === base.id;
      it.rec = it.need === 'yes';
      // something they could also get free starts out of the bundle, so nobody pays for it by default
      const couldBeFree = s.bonuses.some(x => x.on && x.project === p.id);
      it.free = couldBeFree && !it.isBase;
      it.on = b[it.k] == null ? it.rec && !it.free : b[it.k];
      if (it.need === 'no' && !(picked && it.isBase) && !(est && b[it.k])) it.on = false;
      if (it.held) {
        it.price = null;
        it.on = false;
      }
      return it;
    };
    const items = projects.flatMap(p => (isSystem(p) ? units().map((_, u) => line(p, u)) : [line(p)]));
    if (picked) {
      // what they called about is always in the bundle; with several systems, at least one is
      const own = items.filter(i => i.isBase);
      if (!isSystem(picked)) own[0].on = true;
      else if (!own.some(i => i.on)) (own.find(i => i.rec) || own[S.cu] || own[0]).on = true;
    }
    const on = items.filter(i => i.on);
    // the usual base job is turned over: the first project they can sell takes its place, so it earns no bonus by itself
    const swapped = !prior && !picked && !!(called || (system && !base));
    if (swapped && !(base && on.some(i => i.p === base.id))) {
      base = on.length ? project(s, on[0].p) : null;
      items.forEach(i => (i.isBase = !!base && i.p === base.id));
    }
    const sum = l => l.reduce((t, i) => t + i.price, 0),
      baseItems = on.filter(i => i.isBase),
      basePrice = sum(baseItems);
    const t = Bundles.tiersFor(s, {
      base: prior ? prior.base : base && base.id,
      basePrice: prior ? prior.basePrice : basePrice,
      projects: [...new Set(on.map(i => i.p).concat(prior ? prior.rows.map(r => r.p) : []))],
      free: prior ? prior.free : !!S.giveBase && !swapped,
      pick: prior ? Object.assign({}, S.pick, prior.pick) : S.pick,
      need,
      systems: f => units().filter((_, u) => need(f, u) !== 'no').length,
    });
    const total = sum(on) - (t.free && !prior ? basePrice : 0);
    if (prior) {
      t.free = false;
      t.given = t.given.filter(g => !prior.given.some(x => x.id === g.id)); // only what this visit adds
    }
    if (swapped || prior) t.canFree = false; // only the job they called about can be given away
    return {
      ...t,
      prior,
      s,
      items,
      called,
      picked,
      base,
      basePrice,
      total,
      priced,
      mo: Bundles.money(s, { total, rebates: [] }).monthly,
    };
  }
  /** "the duct cleaning and the drinking water system"; a choice reads "your choice of … or …". */
  function gainText(gain) {
    const one = g =>
      g.choice ? 'your choice of ' + g.choice.options.map(o => lower(o.name)).join(' or ') : 'the ' + lower(g.name);
    const l = gain.map(one);
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0] || '';
  }
  /** The next project worth naming, with what it unlocks, or null. */
  function nextProject() {
    const b = bundle();
    if (!b.priced || !b.next || !b.next.gain.length) return null;
    const on = new Set(b.items.filter(i => i.on).map(i => i.p)),
      it = b.items.find(
        i => i.rec && !i.on && !i.held && !i.isBase && !i.free && !on.has(i.p) && project(b.s, i.p).counts
      );
    return it ? { name: project(b.s, it.p).name, gain: gainText(b.next.gain), days: daysLeft(b.s) } : null;
  }
  const project = (s, id) => s.projects.find(p => p.id === id);

  /* ---------------- The Whole-Home Visit: three options, step 8 (js/visit-template.js, js/visitui.js) ----------------
     Option 1 is what they called about. Option 2 adds what needs taking care of now, option 3 everything the health
     check supports. The rep can change what is in one (S.opt[id][project] = true or false) and take one away (S.out[id]). */
  const OPTIONS = [
    { id: '1', name: 'What you called about', sub: 'Done right, and nothing else.' },
    { id: '2', name: 'The priority bundle', sub: 'Plus what needs taking care of now, and what matters most to you.' },
    { id: '3', name: 'The whole-home bundle', sub: 'Plus everything to plan for.' },
  ];
  /** Every option with something in it, as bundles: {id, title, kept, …bundle()}. editing: the one being changed now. */
  function options(editing) {
    const S = st(),
      plain = bundle({ giveBase: false }),
      theirs = i => plain.picked && i.isBase,
      base = plain.items.filter(i => theirs(i) && i.on),
      extra = plain.items.filter(i => !theirs(i) && !i.held && i.rec && !i.free).sort((a, b) => b.level - a.level),
      now = extra.filter(i => i.level === 3),
      adds = { 1: [], 2: now.length ? now : extra.slice(0, 1), 3: extra },
      seen = new Set();
    return OPTIONS.filter(o => o.id === '1' || isOn('bundle'))
      .map(o => {
        const b = {};
        plain.items.forEach(i => (b[i.k] = base.includes(i) || adds[o.id].includes(i)));
        Object.keys(S.b).forEach(k => k.startsWith('stage_') && (b[k] = S.b[k]));
        Object.assign(b, (S.opt || {})[o.id]);
        const r = bundle({ b, giveBase: !!(S.give || {})[o.id] });
        return Object.assign(r, {
          id: o.id,
          title: o.name,
          sub: o.sub,
          kept: !(S.out || {})[o.id],
          rows: r.items.filter(i => i.on),
        });
      })
      .filter(o => {
        const what = o.rows.map(i => i.k).join();
        if (o.id === editing) return true;
        return !!what && !seen.has(what) && !!seen.add(what); // two options that would be the same show once
      });
  }
  /** Prices are shown in step 10: from now on today's prices, bonuses and choices hold until the estimate runs out. */
  function freezeOptions() {
    const S = st(),
      l = options();
    if (shownEst() || !l.length || !l[0].priced) return;
    S.opt = Object.fromEntries(l.map(o => [o.id, Object.fromEntries(o.items.map(i => [i.k, !!i.on]))]));
    const now = Date.now();
    S.est = { at: now, until: now + l[0].s.days * DAY, setup: JSON.parse(JSON.stringify(l[0].s)), paid: 0, reb: {} };
  }
  /** An option's money. off: what the table close took off its total (js/visitui.js). */
  function optionMoney(o, off) {
    const e = shownEst() || {},
      rebates = (e.reb || {})[o.id] || [];
    return Object.assign(
      { rebates },
      Bundles.money(o.s, { total: o.total - (off || 0), paid: o.free ? e.paid || 0 : 0, rebates })
    );
  }
  /* ---------------- two salespeople, one bundle (js/turnover-send.js in the field app) ----------------
     The first one's prices and bonuses hold until the estimate runs out or the second visit is done, whichever is later. */
  /** What the next salesperson gets. pick: the option they chose, or none yet. sold: they approved it today. */
  function handOver(pick, sold, off) {
    const e = shownEst();
    if (!e) return null;
    const out = { until: e.until, setup: e.setup, sold: !!(pick && sold) };
    if (!pick) return out;
    const before = pick.prior;
    return Object.assign(out, {
      rows: (before ? before.rows : []).concat(pick.rows.map(i => ({ p: i.p, name: i.name, price: i.price }))),
      given: (before ? before.given : []).concat(
        pick.given.map(g => ({ id: g.id, name: g.base ? callName(pick.base) : g.name, value: g.value, base: !!g.base }))
      ),
      pick: Object.fromEntries(pick.given.filter(g => g.choice).map(g => [g.choice.key, g.id])),
      base: before ? before.base : pick.base ? pick.base.id : null,
      basePrice: before ? before.basePrice : pick.basePrice,
      free: before ? before.free : pick.free,
      total: (before ? before.total : 0) + pick.total - (off || 0),
    });
  }
  /** Starts from it: the same prices and bonuses, and what was approved counts toward the bundle. by: who sold it. */
  function takeOver(x, by) {
    if (!x || !x.setup) return;
    const S = st(),
      now = Date.now();
    S.est = { at: now, until: Math.max(+x.until || 0, now + 2 * DAY), setup: Bundles.norm(x.setup), paid: 0, reb: {} };
    if (x.sold && Array.isArray(x.rows) && x.rows.length)
      S.prior = {
        by: by || '',
        rows: x.rows,
        given: x.given || [],
        pick: x.pick || {},
        base: x.base || null,
        basePrice: x.basePrice || 0,
        free: !!x.free,
        total: +x.total || 0,
      };
  }
  /** One area's rating, the worst when there are several systems, or null until it is looked at: {level, reason, age, all}. */
  function areaRating(m) {
    const l = (PER.has(m) ? units().map((_, u) => scoreMod(m, u)) : [scoreMod(m)]).filter(Boolean);
    if (!l.length) return null;
    const r = l.reduce((a, b) => (level(b) > level(a) || (level(b) === level(a) && b.s < a.s) ? b : a));
    return {
      level: level(r),
      reason: reason(r),
      age: r.rule ? r.rule.age : null,
      sound: !r.f.some(f => !f.age),
      all: !PER.has(m) || l.length === units().length,
    };
  }
  /**
   * What the scorecard says about one area (js/scorecard.js in the field app): a line for each system, or one line.
   * found: the biggest thing seen or measured, '' when nothing was; age: how old it is, whether or not that matters yet.
   */
  function areaRows(m) {
    const per = PER.has(m);
    return (per ? units() : [null])
      .map((x, u) => {
        const r = scoreMod(m, per ? u : undefined);
        if (!r) return null;
        const d = md(m, per ? u : undefined),
          k = m === 'water' ? 'softAge' : ['hvac', 'wh', 'elec'].includes(m) ? 'age' : '',
          seen = r.f.find(f => !f.age);
        return {
          k: per ? `${m}:${u}` : m,
          m,
          unit: per && units().length > 1 ? unitName(u) : '',
          level: level(r),
          found: seen ? seen.t : '',
          age: k && fieldsOf(m).some(f => f.k === k && shown(f, d)) ? n(d[k]) : null,
        };
      })
      .filter(Boolean);
  }
  const daysLeft = s => (shownEst() ? Math.max(1, Math.ceil((shownEst().until - Date.now()) / DAY)) : s.days);

  /** The estimate as they see it: what is in it, what is free, and the money. */
  function estimate() {
    const e = shownEst();
    if (!e) return null;
    const b = bundle(),
      rows = b.items.filter(i => i.on && !(b.free && i.isBase));
    return {
      until: e.until,
      rows,
      given: b.given,
      free: b.free,
      base: b.base,
      rebates: e.rebates,
      finance: b.s.finance,
      paid: b.free ? e.paid : 0,
      ...Bundles.money(b.s, { total: b.total, paid: b.free ? e.paid : 0, rebates: e.rebates }),
    };
  }
  /** Shows the estimate. The first time, today's prices, bonuses and choices are kept with the visit until it runs out. */
  function openEstimate() {
    const S = st(),
      b = bundle();
    if (!b.priced || !b.items.some(i => i.on)) return;
    if (!shownEst()) {
      b.items.forEach(i => (S.b[i.k] = !!i.on));
      const now = Date.now();
      S.est = { at: now, until: now + b.s.days * DAY, setup: JSON.parse(JSON.stringify(b.s)), paid: 0, rebates: [] };
    }
    S.estOpen = true;
  }
  /** Taps on the bundle step and the estimate. Returns false when the tap is not one of them. */
  function bundleTap(a, D) {
    const S = st();
    if (a === 'bitem') {
      const it = bundle().items.find(i => i.k === D.k);
      if (it) S.b[D.k] = !it.on;
    } else if (a === 'stage') S.b['stage_' + units()[+D.u].id] = D.o;
    else if (a === 'base') {
      // the old base job was in the bundle because they called about it; it goes back to what the findings say
      const old = baseId();
      Object.keys(S.b).forEach(k => old && (k === old || k.startsWith(old + '_')) && delete S.b[k]);
      S.base = old === D.k ? '' : D.k;
      S.giveBase = false;
    } else if (a === 'give') S.giveBase = !bundle().free;
    else if (a === 'pickbonus') S.pick = Object.assign({}, S.pick, { [D.k]: D.o });
    else if (a === 'est') openEstimate();
    else if (a === 'estback') S.estOpen = false;
    else if (a === 'rebate') {
      const e = shownEst(),
        r = e && e.setup.rebates.find(x => x.id === D.k);
      if (r && D.opt) (e.reb[D.opt] = e.reb[D.opt] || []).push(Object.assign({}, r));
      else if (r) e.rebates = e.rebates.concat(Object.assign({}, r));
    } else if (a === 'unrebate') shownEst() && (D.opt ? st().est.reb[D.opt] || [] : st().est.rebates).splice(+D.i, 1);
    else return false;
    return true;
  }

  /* ---------------- coach moves from findings + what the homeowner said ---------------- */
  const TAGRX = {
    comfort: /upstairs|too hot|hot up|uneven|bedroom|miserable/i,
    dust: /dust/i,
    bills: /\bbills?\b|power bill|\$\d/i,
    old: /old|last|original|legs|how long/i,
    water: /spot|scale|crust|hard water/i,
    safety: /safe|fire|spark|burn|kids/i,
    price: /price|cost|afford|expensive|cheaper|discount|better on/i,
    bids: /quote|bid|other compan/i,
  };
  function tags() {
    const t = new Set();
    ((hasF() && F.tx) || []).forEach(l => {
      if (!l.text || l.sp === 'T' || l.sp === 'R') return;
      for (const k in TAGRX) if (TAGRX[k].test(l.text)) t.add(k);
    });
    return t;
  }
  const lead = () => (typeof LEAD !== 'undefined' ? LEAD : 'your pod leader');
  /** The homeowner's own words on a topic, from the Question Engine (js/questions.js), or null. Escaped for the screen. */
  function said(k) {
    try {
      if (!hasF() || !window.Questions || !F.qe || !F.qe.st) return null;
      const p = Questions.brief(F.qe.st).pains.find(x => x.topic === k && x.quote);
      return p ? E(p.quote) : null;
    } catch (e) {
      return null;
    }
  }
  /** What to say about an older heating and cooling system. "End of its typical life" is only said from 13 years. */
  function hvacAgeLine(c) {
    const age = n(md('hvac').age),
      raised = ['bills', 'comfort', 'old'].some(t => c.tags.has(t));
    if (age >= 13 && raised) {
      const words = said('bills') || said('comfort');
      return `"At ${age} years, this system is at the end of its typical life. Repairs can keep it running, but they will not fix ${words ? `“${words}”` : 'the bills or the rooms you mentioned'}. Would it help to see both paths side by side?"`;
    }
    const r = c.sc['hvac:' + st().cu],
      sound = r && !r.f.some(f => !f.age);
    return `"${sound ? 'Your system is working today. ' : ''}At ${age} years old it has enough wear to be at risk of failing, so this is the time to start thinking about replacement, before it does. Would it help to see your options side by side?"`;
  }
  const RULES = [
    {
      mod: 'elec',
      when: c => ['fpe', 'zinsco'].includes(md('elec').brand),
      t: 'Safety first: flagged panel',
      say: () =>
        '"Before anything else, I want to show you this panel. Inspectors and insurers flag this brand as a fire risk. Your family\'s safety comes before any comfort upgrade."',
    },
    {
      mod: 'air',
      when: c => c.tags.has('dust') && ['moderate', 'heavy'].includes(md('air').plenum),
      t: 'Tie their dust back to the return',
      say: () =>
        `"${said('dust') ? `You said “${said('dust')}.”` : 'Remember you said the house is dusty?'} Can I show you something past the filter? This is where that dust lives, and it coats the coil and blower too, so the system works harder."`,
    },
    {
      mod: 'air',
      when: c => !c.tags.has('dust'),
      t: 'Ask the dust question',
      say: () => '"How much dust do you notice building up between cleanings?"',
    },
    {
      mod: 'ins',
      when: c => c.tags.has('comfort') && insR() != null && insR() < 30,
      t: 'Hot rooms start in the attic',
      say: () =>
        `"${said('comfort') ? `You said “${said('comfort')}.”` : 'You told me some rooms run hot.'} You have about R-${Math.round(insR() || 0)} up here against an R-38 target, so the attic pushes heat into those rooms all afternoon."`,
    },
    {
      mod: 'hvac',
      when: () => !!TurnoverRules.reached('hvac', n(md('hvac').age)),
      t: 'Talk about replacing it before it fails',
      say: c => hvacAgeLine(c),
    },
    {
      mod: 'hvac',
      when: c => {
        const d = md('hvac'),
          r = n(d.capR),
          m = n(d.capM);
        return r && m != null && Math.abs(m - r) / r > 0.06;
      },
      t: 'Explain the weak capacitor simply',
      say: () =>
        '"This part helps the compressor start. It is testing well below its rating, so the compressor strains every cycle. These usually fail in the first heat wave."',
    },
    {
      mod: 'water',
      when: c => n(md('water').hard) > 10.5 && md('water').soft !== 'working',
      t: 'Connect hard water to the water heater',
      say: () =>
        `"Your water tested at ${E(md('water').hard)} grains. That scale settles in the water heater and fixtures. A softener protects a new heater too, so it lasts its full life."`,
    },
    {
      mod: 'wh',
      when: () => md('wh').type !== 'tankless' && !!TurnoverRules.reached('wh_tank', n(md('wh').age)),
      t: 'Plan the water heater before it fails',
      say: () =>
        `"Tank heaters usually last 8 to 12 years and this one is ${E(md('wh').age)}. Replacing it as part of the bundle beats paying for an emergency call."`,
    },
    {
      mod: 'wh',
      when: () => md('wh').type === 'tankless' && !!TurnoverRules.reached('wh_tankless', n(md('wh').age)),
      t: 'Ask how the tankless heater is cared for',
      say: () =>
        `"Tankless heaters can last longer than tanks when they're serviced, and yours is ${E(md('wh').age)}. When was it last flushed?"`,
    },
    {
      mod: 'load',
      when: c => {
        const r = scores()['fit:' + st().cu];
        return r && r.f[0] && r.f[0].d >= 20;
      },
      t: 'Sizing explains the comfort problem',
      say: () =>
        `"${E(scores()['fit:' + st().cu].f[0].t)}. That is a big part of why some rooms never feel right. The new system should be sized to your home, not copied from the old one."`,
    },
    {
      mod: 'score',
      when: c => Object.values(c.sc).some(r => r.s < 50),
      t: 'Start with the worst score',
      say: () =>
        '"Let\'s start with the one that worries me most for you." Walk worst to best, then ask: "Which of these matters most to you?"',
    },
    {
      mod: 'bundle',
      when: c => c.tags.has('price'),
      t: 'Price came up: isolate it first',
      say: () =>
        `"Setting price aside for a second, does this solve what you wanted solved?" If yes, show the monthly payment. The price can move in one place only: the table close, when you call ${lead()}.`,
    },
    {
      mod: 'bundle',
      when: () => !!nextProject(),
      t: 'One more project unlocks more for free',
      say: () => {
        const x = nextProject();
        return `"Adding the ${E(lower(x.name))} also gets you ${E(x.gain)}, at no charge. There's no rush: it stays open as long as the estimate, ${x.days} days."`;
      },
    },
    {
      mod: '*',
      when: c => c.tags.has('bids'),
      t: 'Handle the other bid',
      say: () =>
        '"When you compare, compare the same things: what is being fixed, the equipment, the warranty, and who does the work. Let me show you ours on each."',
    },
  ];
  function moves(m) {
    const c = { tags: tags(), sc: scores() };
    return RULES.filter(
      r =>
        (r.mod === m || r.mod === '*') &&
        (() => {
          try {
            return r.when(c);
          } catch (e) {
            return false;
          }
        })()
    ).slice(0, 2);
  }

  /* ---------------- field rendering ---------------- */
  const CSS = `.hh-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.hh-grid .w{grid-column:1/-1}@media(max-width:520px){.hh-grid{grid-template-columns:minmax(0,1fr)}}
.hh-lbl{display:block;font-size:var(--fs-s);font-weight:600;color:var(--muted);margin-bottom:4px}.hh-sys{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.hh-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(50px,1fr) 44px;gap:3px 10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:var(--fs-m)}.hh-row:first-child{border-top:0}
.hh-row small{grid-column:1/-1;color:var(--muted);font-size:var(--fs-xs)}.hh-row b.n{text-align:right;font-variant-numeric:tabular-nums}
.hh-trk{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.hh-trk i{display:block;height:100%;border-radius:4px}
.hh-srow{grid-template-columns:minmax(0,1fr) auto 40px;padding:14px 0}.hh-srow small{display:block}
.hh-rate{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.hh-rating>b{font-size:var(--fs-l)}
.hh-inc{min-width:104px;min-height:52px}.hh-inc.on{background:var(--accent-soft);color:var(--accent);box-shadow:inset 0 0 0 2px var(--accent)}
@media (max-width:600px){.hh-offer .t{flex-basis:100%}.hh-offer .hh-inc{margin-left:auto}}
.hh-go{min-height:52px;width:100%;justify-content:center}.hh-pick{display:flex;flex-wrap:wrap;gap:10px}.hh-pick .btn{min-height:52px}.hh-pick .btn.on,.hh-choice .btn.on{background:var(--accent-soft);color:var(--accent);box-shadow:inset 0 0 0 2px var(--accent)}
.hh-top{display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap}.hh-bar{display:flex;gap:8px}.hh-bar i{flex:1;height:10px;border-radius:5px;background:var(--line)}.hh-bar i.on{background:var(--pass)}
.hh-choice{display:flex;flex-wrap:wrap;gap:12px}.hh-choice .btn{flex:1 1 200px;display:grid;gap:2px;text-align:left;justify-items:start;justify-content:start;padding:14px 16px;white-space:normal}.hh-choice small{font-weight:400;color:var(--muted)}.hh-choice b{font-size:var(--fs-l)}
.hh-est .hh-line>b:last-child{font-variant-numeric:tabular-nums}.hh-less{color:var(--pass)}.hh-est .hh-sum{font-weight:700}.hh-est input{max-width:130px;min-height:52px}.hh-est .hh-x{min-height:52px;min-width:52px}
.hh-ring{display:flex;gap:12px;align-items:center}.hh-ring b{font-size:var(--fs-3xl);line-height:1;font-variant-numeric:tabular-nums}
.hh-line{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}.hh-line:first-child{border-top:0}.hh-line .t{flex:1;min-width:160px}.hh-line small{display:block;color:var(--muted);font-size:var(--fs-xs)}
.hh-tog{width:46px;height:28px;border-radius:15px;border:1px solid var(--line);background:var(--surface-2);position:relative;padding:0;flex:none}.hh-tog::after{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:left .15s}
.hh-tog[aria-checked=true]{background:var(--pass);border-color:var(--pass)}.hh-tog[aria-checked=true]::after{left:20px}
.hh-tot{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;background:var(--ink);color:var(--bg);border-radius:12px;padding:12px 14px}.hh-tot b{font-size:var(--fs-3xl);line-height:1;font-variant-numeric:tabular-nums}
.hh-tbl{width:100%;border-collapse:collapse;font-size:var(--fs-s)}.hh-tbl th{font-size:var(--fs-xs);color:var(--muted);text-align:right;padding:4px;border-bottom:1px solid var(--line)}.hh-tbl th:first-child,.hh-tbl td:first-child{text-align:left}.hh-tbl td{padding:6px 4px;text-align:right;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;white-space:nowrap}
.hh-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px}.hh-cur{outline:2px solid var(--accent)}
.hh-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:var(--fs-m)}.hh-item small{display:block;color:var(--muted);font-size:var(--fs-xs)}`;
  function css() {
    if (document.getElementById('hhcss')) return '';
    const s = document.createElement('style');
    s.id = 'hhcss';
    s.textContent = CSS;
    document.head.appendChild(s);
    return '';
  }
  // load the styles once at start, so the console's builder, Admin and pricing cards get them too (not only the iPad's steps)
  if (typeof document !== 'undefined' && document.head) css();
  function fieldHTML(m, f, d) {
    const v = d[f.k],
      ak = 'hh|' + ukey(m) + '|' + f.k,
      AF = fn => (window.AutoFill ? AutoFill[fn](ak) : ''),
      lab = `${E(f.l)}${f.u ? ` <span class="muted" style="font-weight:500">(${E(f.u)})</span>` : ''} ${AF('badge')}`;
    const id = `hh-${m}-${f.k}`;
    if (f.t === 'num')
      return `<div class="q"><label class="q-label" for="${id}"><span>${lab}</span></label><input class="input mono" id="${id}" type="number" inputmode="decimal" step="any" data-hhf="${m}" data-k="${f.k}" value="${E(v ?? '')}">${AF('sugg')}</div>`;
    if (f.t === 'sel')
      return `<div class="q"><label class="q-label" for="${id}"><span>${lab}</span></label><select class="select input" id="${id}" data-hhf="${m}" data-k="${f.k}"><option value="">Choose…</option>${f.o.map(o => `<option value="${E(o.v)}" ${v === o.v ? 'selected' : ''}>${E(o.l)}</option>`).join('')}</select>${AF('sugg')}</div>`;
    if (f.t === 'seg')
      return `<div class="q"><div class="q-label"><span>${lab}</span></div><div class="chips">${f.o.map(o => `<button type="button" class="${v === o.v ? 'on' : ''}" aria-pressed="${v === o.v}" data-hh="pick" data-m="${m}" data-k="${f.k}" data-o="${E(o.v)}">${E(o.l)}</button>`).join('')}</div>${AF('sugg')}</div>`;
    if (f.t === 'flags')
      return `<div class="q"><div class="q-label"><span>${lab}</span><span class="muted" style="font-size:var(--fs-xs)">Tap what you see</span></div><div class="chips">${f.o
        .map(o => {
          const on = Array.isArray(v) && v.includes(o.v);
          return `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${on}" data-hh="flag" data-m="${m}" data-k="${f.k}" data-o="${E(o.v)}">${E(o.l)}</button>`;
        })
        .join('')}</div>${AF('sugg')}</div>`;
    return '';
  }
  function unitsHTML(m) {
    const s = st(),
      N = units().length,
      cu = units()[s.cu],
      fl = floorOf(s.cu),
      a = areaFor(s.cu);
    return `<div class="q"><div class="q-label"><span>Home and systems</span><span class="muted" style="font-size:var(--fs-xs)">Each system is recorded and sized on its own</span></div>
      <div class="hh-grid"><div><label class="hh-lbl" for="hh-sqft">Home square footage</label><input class="input mono" id="hh-sqft" type="number" inputmode="decimal" data-hhh="sqft" value="${E(s.home.sqft ?? '')}" placeholder="e.g. 2200"></div>
      <div><span class="hh-lbl">Stories</span><div class="chips">${['1', '2'].map(x => `<button type="button" class="${String(s.home.stories || '1') === x ? 'on' : ''}" data-hh="stories" data-o="${x}">${x} story</button>`).join('')}</div></div></div>
      <div class="hh-sys" style="margin-top:4px">${units()
        .map(
          (x, u) =>
            `<button type="button" class="btn small ${u === s.cu ? 'primary' : ''}" data-hh="unit" data-u="${u}">${E(x.name)}</button>`
        )
        .join(
          ''
        )}<button type="button" class="btn small" data-hh="addunit" ${N >= 8 ? 'disabled' : ''}>+ Add system</button></div>
      <div class="hh-grid"><div class="w"><label class="hh-lbl" for="hh-uname">System name</label><input class="input" id="hh-uname" data-hhu="name" value="${E(cu.name)}" placeholder="e.g. Upstairs"></div>
      <div><label class="hh-lbl" for="hh-usq">Sq ft this system cools</label><input class="input mono" id="hh-usq" type="number" inputmode="decimal" data-hhu="sqft" value="${E(cu.sqft ?? '')}" placeholder="${!ownArea(s.cu) && a ? Math.round(a) + ' (split from home)' : 'e.g. 1400'}"></div>
      <div><label class="hh-lbl" for="hh-uat">Attic sq ft above it</label><input class="input mono" id="hh-uat" type="number" inputmode="decimal" data-hhu="attic" value="${E(cu.attic ?? '')}" placeholder="${Math.round(defaultAttic(s.cu))} (default)"></div>
      ${
        twoStory()
          ? `<div class="w"><span class="hh-lbl">This system serves</span><div class="chips">${[
              ['down', 'Downstairs'],
              ['up', 'Upstairs'],
              ['both', 'Both floors'],
            ]
              .map(
                ([k, l]) =>
                  `<button type="button" class="${fl === k ? 'on' : ''}" data-hh="floor" data-o="${k}">${l}</button>`
              )
              .join('')}</div></div>`
          : ''
      }
      ${N > 1 ? `<div class="w">${HH.delAsk ? `<span class="muted">Remove ${E(cu.name)} and its readings?</span> <button type="button" class="btn small danger" data-hh="delunit">Remove</button> <button type="button" class="btn small" data-hh="keepunit">Keep</button>` : `<button type="button" class="btn small ghost danger" data-hh="askdel">Remove this system</button>`}</div>` : ''}</div>
      ${m !== 'load' && N > 1 ? `<div class="q-help">Recording ${E(MODS[m].name.toLowerCase())} for <b>${E(cu.name)}</b>.</div>` : ''}</div>`;
  }
  function loadHTML() {
    const rows = units().map((x, u) => ({ x, u, l: loadCalc(u), l38: loadCalc(u, 38), cur: md('hvac', u).tons }));
    if (!rows.some(r => r.l))
      return `<div class="banner ai"><span>◆</span><span>Enter the home's square footage above, or each system's, to see the heat load.</span></div>`;
    const ok = rows.filter(r => r.l),
      ds = setup().design;
    let html = `<div class="q"><div class="q-label"><span>Estimated cooling load by system</span></div><div style="overflow-x:auto"><table class="hh-tbl"><thead><tr><th>System</th><th>Area</th><th>Attic</th><th>Load</th><th>Now</th><th>Needs</th><th>R-38</th></tr></thead><tbody>
      ${rows.map(r => `<tr${r.u === st().cu ? ' style="background:var(--accent-soft)"' : ''}><td>${E(r.x.name)}</td>${r.l ? `<td>${Math.round(r.l.area).toLocaleString()}</td><td>${Math.round(r.l.ceil).toLocaleString()}</td><td>${Math.round(r.l.total).toLocaleString()}</td><td>${r.cur ? E(r.cur) + ' t' : '—'}</td><td><b>${r.l.recTons} t</b></td><td>${r.l38.recTons} t</td>` : '<td colspan="6" class="muted">Needs sq ft</td>'}</tr>`).join('')}</tbody></table></div><div class="q-help">Load in BTU/h. "R-38" is the size needed with the attic insulated to R-38.</div></div>
      <div class="hh-cards">${ok
        .map(r => {
          const mx = Math.max(...Object.values(r.l.p));
          const fl = { down: 'Downstairs', up: 'Upstairs', both: 'Both floors', whole: 'Single story' }[r.l.floor];
          return `<div class="q ${r.u === st().cu ? 'hh-cur' : ''}"><div class="q-label"><span>${E(r.x.name)}</span><span class="pill plain">${fl}</span></div>
        <div style="display:flex;gap:14px;flex-wrap:wrap"><span><b style="font-size:var(--fs-2xl)">${Math.round(r.l.total).toLocaleString()}</b> <span class="muted">BTU/h</span></span><span><b style="font-size:var(--fs-2xl)">${r.l.recTons}</b> <span class="muted">tons needed${r.cur ? ' · has ' + E(r.cur) : ''}</span></span></div>
        <div class="q-help">${Math.round(r.l.area).toLocaleString()} sq ft · ${Math.round(r.l.ceil).toLocaleString()} sq ft under attic · attic R-${Math.round(r.l.atticR)}</div>
        <div>${Object.entries(r.l.p)
          .sort((a, b) => b[1] - a[1])
          .map(
            ([k, v]) =>
              `<div class="hh-row" style="grid-template-columns:minmax(0,1fr) minmax(40px,1fr) 64px"><span>${k}</span><div class="hh-trk"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:var(--accent)"></i></div><b class="n">${Math.round(v).toLocaleString()}</b><small>${((v / r.l.total) * 100).toFixed(0)}% of this system's load</small></div>`
          )
          .join('')}</div></div>`;
        })
        .join('')}`;
    if (ok.length > 1) {
      const t = {};
      ok.forEach(r => Object.entries(r.l.p).forEach(([k, v]) => (t[k] = (t[k] || 0) + v)));
      const tot = Object.values(t).reduce((a, b) => a + b, 0),
        mx = Math.max(...Object.values(t));
      html += `<div class="q"><div class="q-label"><span>Whole home</span><span class="muted">${ok.length} systems</span></div><div><b style="font-size:var(--fs-2xl)">${Math.round(tot).toLocaleString()}</b> <span class="muted">BTU/h · ${(tot / 12000).toFixed(1)} tons combined</span></div>
      <div>${Object.entries(t)
        .sort((a, b) => b[1] - a[1])
        .map(
          ([k, v]) =>
            `<div class="hh-row" style="grid-template-columns:minmax(0,1fr) minmax(40px,1fr) 64px"><span>${k}</span><div class="hh-trk"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:var(--warn)"></i></div><b class="n">${Math.round(v).toLocaleString()}</b></div>`
        )
        .join('')}</div></div>`;
    }
    return (
      html +
      `</div><div class="q-help">Block-load estimate at ${E(ds.outdoor)}°F outdoor and ${E(ds.indoor)}°F indoor (set in the console). Not a full Manual J.</div>`
    );
  }
  function scoreHTML() {
    const sc = scores(),
      ov = overall(sc),
      n = Object.keys(sc).length;
    // worst rating first, then the lowest score; areas not checked yet go last
    const rank = k => (sc[k] ? (3 - level(sc[k])) * 1000 + sc[k].s : 1e4);
    const keys = allCats().sort((a, b) => rank(a) - rank(b));
    const row = k => {
      const r = sc[k];
      return `<div class="hh-row hh-srow"><span><b>${E(catName(k))}</b><small>${r ? E(reason(r) || 'No problems found') : 'Not inspected'}</small></span>${r ? ratingPill(level(r)) : '<span></span>'}<b class="n">${r ? r.s : '—'}</b></div>`;
    };
    return `<div class="q"><div class="hh-ring"><b style="color:${ov == null ? 'var(--muted)' : RATINGS[lvl(ov)].color}">${ov == null ? '—' : ov}</b><div><b style="font-size:var(--fs-l)">${ov == null ? 'Nothing inspected yet' : RATINGS[lvl(ov)].name}</b><div class="q-help" style="margin:0">The whole home, across ${n} area${n === 1 ? '' : 's'} checked. Sections switched off in the process are left out.</div></div></div></div>
      <div class="q">${keys.map(row).join('') || '<div class="empty">No Home Health sections are switched on in this process.</div>'}</div>`;
  }
  const valuePill = v => `<span class="pill pass">Free, ${money(v)} value</span>`;
  function itemHTML(i, b) {
    const fixed = b.picked && i.isBase && (i.u == null || b.items.filter(x => x.isBase && x.on).length === 1) && i.on;
    const stages = [
      ['single', 'Single stage'],
      ['twoStage', '2 stage'],
      ['variable', 'Variable capacity'],
    ];
    const act = fixed
      ? '<span class="muted">Base job</span>'
      : i.need === 'no' && !i.on
        ? ''
        : `<button type="button" class="btn hh-inc ${i.on ? 'on' : ''}" aria-pressed="${!!i.on}" aria-label="Include ${E(i.name)}" data-hh="bitem" data-k="${E(i.k)}">${i.on ? 'Included' : 'Add'}</button>`;
    return `<div class="hh-line hh-offer"><div class="t"><b>${E(i.name)}</b> <small>${E(i.sub)}</small>${
      i.free && !i.on ? '<small>Can be added as a project, or they may get it free below.</small>' : ''
    }</div>${i.level == null ? '' : ratingPill(i.level)}<span class="mono"><b>${money(i.price)}</b></span>${act}${
      i.u != null && i.on
        ? `<div class="chips" style="flex-basis:100%">${stages
            .map(
              ([k, l]) =>
                `<button type="button" class="${i.stg === k ? 'on' : ''}" aria-pressed="${i.stg === k}" data-hh="stage" data-u="${i.u}" data-o="${k}">${l}</button>`
            )
            .join('')}</div>`
        : ''
    }</div>`;
  }
  function bonusHTML(g) {
    if (g.base)
      return `<div class="hh-line"><div class="t"><b>${E(g.name)}</b> <small>What they called about. It takes the tier ${g.tier} spot.</small></div>${valuePill(g.value)}</div>`;
    if (!g.choice)
      return `<div class="hh-line"><div class="t"><b>${E(g.name)}</b> <small>Tier ${g.tier} · ${E(findingLine(g.finding).why)}</small></div>${valuePill(g.value)}</div>`;
    const best = g.choice.options.find(o => o.id === g.choice.best);
    return `<div class="hh-line" style="display:grid;gap:10px"><b>Tier ${g.tier}: they pick one</b><div class="hh-choice" role="group" aria-label="Tier ${g.tier}: they pick one">${g.choice.options
      .map(
        o =>
          `<button type="button" class="btn ${o.id === g.id ? 'on' : ''}" aria-pressed="${o.id === g.id}" data-hh="pickbonus" data-k="${E(g.choice.key)}" data-o="${E(o.id)}"><small>${
            o !== best
              ? 'Also open to them'
              : o.fit === 'yes' && o.finding !== 'always'
                ? 'Best fit for what you found'
                : 'Suggested'
          }</small><b>${E(o.name)}</b><small>${E(findingLine(o.finding).why)}</small><span>Free, ${money(o.value)} value</span></button>`
      )
      .join('')}</div></div>`;
  }
  /** Projects in a trade this salesperson isn't approved to sell: what was found and who can price it, never a price. */
  const heldRow = i =>
    `<div class="hh-line"><div class="t"><b>${E(i.name)}</b> <small>${E(i.sub)}</small></div>${i.level == null ? '' : ratingPill(i.level)}<span class="muted">Approved for ${E(lower(Trades.name(i.held)))}</span></div>`;
  function heldHTML(b) {
    const l = b.items.filter(i => i.held && ['yes', 'some'].includes(i.need) && !(b.called && i.p === b.called.id));
    return l.length
      ? `<div class="q" id="hhHeld"><div class="q-label"><span>For another salesperson</span></div><div class="q-help">The health check supports ${l.length > 1 ? 'these' : 'this'} too. Tell them what you saw, and set up someone who is approved to price it.</div><div>${l.map(heldRow).join('')}</div></div>`
      : '';
  }
  function heldCallHTML(b) {
    if (!b.called || b.picked) return '';
    const l = b.items.filter(i => i.p === b.called.id);
    return `<div class="q" id="hhHeldCall"><div class="q-label"><span>Turn this job over</span></div><div class="q-help">This is what they called about. Someone approved for ${E(lower(Trades.name(l[0].held)))} prices it. Stay their main contact, and price what you're approved for below.</div><div>${l.map(heldRow).join('')}</div></div>`;
  }
  /** The free base job: offered only when Admin allows it and they have added a project. */
  function giveHTML(b) {
    if (!b.base) return ''; // nothing in the bundle that this salesperson can sell
    const name = lower(callName(b.base));
    if (!b.canFree)
      return b.picked && b.base.giveaway
        ? `<div class="q-help">Add a project, and the ${E(name)} can be free instead of that tier's bonus.</div>`
        : '';
    const swap = b.instead.length
      ? `It takes the place of ${E(gainText(b.instead).replace('your choice', 'their choice'))} (${money(b.insteadValue)} value).`
      : 'Nothing else in this tier fits this home.';
    return `<div class="hh-line"><div class="t"><b>Give the ${E(name)} away?</b> <small>Worth ${money(b.basePrice)}. ${swap}</small></div><button type="button" class="btn hh-inc ${b.free ? 'on' : ''}" aria-pressed="${b.free}" data-hh="give">${b.free ? 'Given away' : 'Make it free'}</button></div>`;
  }
  function tiersHTML(b) {
    const n = b.adds,
      next = b.next,
      not = b.skipped.filter(x => x.why === 'not needed here').map(x => lower(x.name));
    const more = !next
      ? ''
      : next.gain.length
        ? `<div class="cue"><div><b>One more project.</b> They would also get ${E(gainText(next.gain).replace(/your choice/g, 'their choice'))}, ${money(next.value)} value.</div></div>`
        : '';
    return `<div class="q"><div class="hh-top"><b>${b.tier ? `Tier ${b.tier} of ${b.s.tiers}` : 'No tier yet'}</b><span class="muted">${n} project${n === 1 ? '' : 's'} added</span></div>
      <div class="hh-bar" aria-hidden="true">${Array.from({ length: b.s.tiers }, (_, i) => `<i class="${i < b.tier ? 'on' : ''}"></i>`).join('')}</div>
      ${b.given.length ? `<div>${b.given.map(bonusHTML).join('')}</div>` : b.tier ? '<div class="q-help">No bonus in this tier fits this home.</div>' : '<div class="q-help">Regular price. The first project they add unlocks the first tier.</div>'}
      ${not.length ? `<div class="q-help">Not offered, because they don't need it: ${E(not.join(', '))}.</div>` : ''}${more}</div>`;
  }
  function bundleHTML() {
    if (st().estOpen && shownEst()) return estimateHTML();
    const b = bundle(),
      est = shownEst();
    const bases = b.s.projects.filter(p => p.base && b.items.some(i => i.p === p.id));
    const picker = `<div class="q"><div class="q-label"><span>What did they call about?</span></div><div class="hh-pick" role="group" aria-label="What did they call about?">${bases
      .map(
        p =>
          `<button type="button" class="btn ${b.called === p ? 'on' : ''}" aria-pressed="${b.called === p}" data-hh="base" data-k="${E(p.id)}">${E(callName(p))}</button>`
      )
      .join(
        ''
      )}</div>${b.called ? '' : `<div class="q-help">That is the base job. Until you pick, the bundle starts from ${b.base ? E(lower(callName(b.base))) : 'the projects you add'}.</div>`}</div>`;
    if (!b.priced)
      return `<div class="banner ai"><span>◆</span><span><b>Prices are not set yet.</b> A manager or admin sets them in the console (Admin > Bundles and bonuses). Until then, quote on site.</span></div><div class="q">${b.items.map(i => (i.held ? heldRow(i) : `<div class="hh-line"><div class="t"><b>${E(i.name)}</b> <small>${E(i.sub)}</small></div>${i.level == null ? '' : ratingPill(i.level)}<span class="muted">Quote on site</span></div>`)).join('')}</div>`;
    const inBase = i => b.picked && i.isBase,
      sold = b.items.filter(i => !i.held),
      no = i => i.need === 'no' && !i.on && !inBase(i),
      baseItems = sold.filter(inBase),
      others = sold.filter(i => !inBase(i) && !no(i)),
      healthy = sold.filter(no);
    const list = l => `<div>${l.map(i => itemHTML(i, b)).join('')}</div>`;
    return `${bases.length ? picker : ''}${heldCallHTML(b)}
      ${baseItems.length ? `<div class="q"><div class="q-label"><span>Base job</span></div>${list(baseItems)}${giveHTML(b)}</div>` : ''}
      <div class="q"><div class="q-label"><span>${b.picked ? 'Projects they can add' : 'Projects for this home'}</span></div>${others.length ? list(others) : '<div class="q-help">The health check does not support any other project.</div>'}
      ${healthy.length ? `<div class="q-help">Not suggested: ${healthy.map(i => `${E(lower(i.name))} (${i.level === 0 ? 'Healthy' : E(lower(i.sub))})`).join(', ')}.</div>` : ''}${!b.picked ? giveHTML(b) : ''}</div>
      ${heldHTML(b)}
      ${tiersHTML(b)}
      <div class="hh-tot"><div><span style="opacity:.75;font-size:var(--fs-s)">Total</span><br><b>${money(b.total)}</b></div><div style="text-align:right"><b style="font-size:var(--fs-xl)">${money(b.mo)}/mo</b><br><span style="opacity:.75;font-size:var(--fs-xs)">${E(b.s.finance.label)}</span></div></div>
      <button type="button" class="btn primary hh-go" data-hh="est" ${b.items.some(i => i.on) ? '' : 'disabled'}>Show the estimate</button>
      <div class="q-help">${est ? `Prices and bonuses are the ones they were shown, good until ${dateText(est.until)}.` : Bundles.source() || Bundles.old() ? "Your company's prices." : 'Sample prices for the demo.'}</div>`;
  }
  const dateText = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  function estimateHTML() {
    const e = estimate(),
      rebates = shownEst().setup.rebates.filter(r => !e.rebates.some(x => x.id === r.id));
    const row = (l, v, c = '') => `<div class="hh-line ${c}"><span class="t">${l}</span><b>${v}</b></div>`,
      card = (title, body) => `<div class="q"><div class="q-label"><span>${title}</span></div>${body}</div>`;
    const less = '<span class="hh-less">− $</span>';
    const rebateRows = how =>
      e.rebates
        .map((r, i) =>
          r.how !== how
            ? ''
            : `<div class="hh-line"><label class="t" for="hhReb${i}">${E(r.name)}</label><span>${how === 'before' ? less : '$'} <input class="input mono" id="hhReb${i}" type="number" inputmode="decimal" min="0" value="${r.amount}" data-hhe="rebate" data-i="${i}"></span><button type="button" class="btn ghost hh-x" aria-label="Take off ${E(r.name)}" data-hh="unrebate" data-i="${i}">✕</button></div>`
        )
        .join('');
    const baseName = e.free ? E(lower(callName(e.base))) : '';
    return `<div class="hh-est" style="display:grid;gap:14px"><div class="q"><span class="muted">Good until ${dateText(e.until)}</span><h3 style="margin:0;font-size:var(--fs-2xl)">Your estimate</h3></div>
      ${card('Your projects', `<div>${e.rows.map(i => row(E(i.name), money(i.price))).join('')}${row('Total', money(e.total), 'hh-sum')}</div>`)}
      ${e.given.length ? card('Included at no charge', `<div>${e.given.map(g => row(`${E(g.base ? callName(e.base) : g.name)}, ${money(g.value)} value`, '<span class="hh-less">Free</span>')).join('')}</div>`) : ''}
      ${card(
        'What you pay',
        `<div>${e.free ? `<div class="hh-line"><label class="t" for="hhPaid">Already paid for the ${baseName} </label><span>${less} <input class="input mono" id="hhPaid" type="number" inputmode="decimal" min="0" value="${e.paid || ''}" placeholder="0" data-hhe="paid"></span></div>` : ''}${rebateRows('before')}${row('Left to pay', money(e.left), 'hh-sum')}</div>
        ${rebates.length ? `<div class="hh-pick">${rebates.map(r => `<button type="button" class="btn" data-hh="rebate" data-k="${E(r.id)}">+ ${E(r.name)}</button>`).join('')}</div>` : ''}`
      )}
      <div class="q"><b style="font-size:var(--fs-2xl)">${money(e.monthly)} a month</b><span class="muted">${E(e.finance.label)}, on the ${money(e.left)} left to pay.</span></div>
      ${e.rebates.some(r => r.how === 'check') ? card('Coming back to you later', `<div>${rebateRows('check')}${row('Your cost after the rebate', money(e.after), 'hh-sum')}</div><div class="q-help">You pay the full amount first. The utility sends the check once it approves the rebate.</div>`) : ''}
      <button type="button" class="btn hh-go" data-hh="estback">Back to the bundle</button></div>`;
  }
  /** The rating at the top of a section: the rating, the score, why, and what age does and doesn't say. */
  function ratingHTML(m, r) {
    const faults = r.f.some(f => !f.age),
      unit = PER.has(m) && units().length > 1 ? `<span class="muted">${E(unitName(st().cu))}</span>` : '';
    const wear = r.rule
      ? `At this age, wear ${r.rule.level >= PLAN ? 'puts it at risk of failure' : 'raises its risk of failure'}.${faults ? '' : ' No fault was found today.'}`
      : '';
    return `<div class="q hh-rating"><div class="hh-rate">${ratingPill(level(r))}<span class="muted">Score ${r.s}</span>${unit}</div>
      <b>${E(reason(r) || 'No problems found')}</b>${wear ? `<div class="q-help" style="margin:0">${wear}</div>` : ''}</div>`;
  }
  function stepHTML(s) {
    css();
    const m = s.hh;
    let body = '';
    if (MODS[m]) {
      const d = bag(m);
      body =
        (PER.has(m) || m === 'load' ? unitsHTML(m) : '') +
        fieldsOf(m, s)
          .filter(f => shown(f, d))
          .map(f => fieldHTML(m, f, d))
          .join('') +
        (m === 'load' ? loadHTML() : '');
    }
    if (m === 'score') body = scoreHTML();
    if (m === 'bundle') body = bundleHTML();
    const r = MODS[m] && m !== 'load' ? scoreMod(m) : null;
    const mv =
      m === 'bundle' && st().estOpen && shownEst()
        ? [] // the homeowner is looking at the estimate
        : visit()
          ? moves(m).filter(x => x.mod === 'elec') // that visit has its own question for each area; a flagged panel still shows
          : moves(m);
    const rating = r ? ratingHTML(m, r) : '',
      found =
        r && r.f.length
          ? `<div class="q"><div class="q-label"><span>Findings</span></div>${r.f.map(f => `<div class="q-help" style="margin:0;color:${f.d >= 25 ? 'var(--fail)' : f.d >= 12 ? 'var(--warn)' : 'inherit'}">• ${E(f.t)}</div>`).join('')}</div>`
          : '';
    if (s.part === 'rating') return rating + (r && r.f.length > 1 ? found : ''); // The Whole-Home Visit puts it last
    return `${s.part ? '' : rating}
      ${mv.map(x => `<div class="cue"><div class="cue-h"><span>Coach suggests</span><span class="pill ai">Home Health</span></div><div><b>${E(x.t)}.</b> ${x.say({ tags: tags(), sc: scores() })}</div></div>`).join('')}
      ${body}
      ${s.part ? '' : found}`;
  }
  function done(s) {
    if (!hasF() || !s || s.special !== 'hh') return false;
    const m = s.hh;
    if (m === 'score' || m === 'bundle') return false;
    if (PER.has(m)) return units().some((_, u) => Object.keys(md(m, u)).length > 0);
    return Object.keys(md(m)).length > 0;
  }

  /* ---------------- demo ---------------- */
  const ALT = {
    hvac: {
      sysType: 'hp',
      age: 14,
      refrig: 'r410',
      tons: '2.5',
      rla: 16,
      amps: 16.4,
      spS: 0.52,
      spR: 0.41,
      capR: 40,
      capM: 39.2,
      vis: ['weakAir', 'noCool', 'ductLeak'],
    },
    air: { fType: 'fiberglass', fCond: 'dirty', plenum: 'heavy', blower: 'dusty', airFlags: ['dustyHome'] },
  };
  function fill(m, u, vals) {
    const d = bag(m, u);
    fieldsOf(m).forEach(f => {
      const v = vals ? vals[f.k] : f.x;
      if (v !== undefined) d[f.k] = Array.isArray(v) ? v.slice() : v;
    });
  }
  function demoFill(s) {
    const m = s.hh,
      S = st();
    if (!MODS[m]) return;
    if (!S.home.sqft) {
      S.home.sqft = 2400;
      S.home.stories = '2';
    }
    if (PER.has(m) || m === 'load') {
      if (units().length < 2) {
        units()[0].name = 'Downstairs';
        units()[0].sqft = 1300;
        units().push({ id: uid(), name: 'Upstairs', sqft: 1100 });
      }
    }
    if (PER.has(m)) {
      fill(m, 0);
      fill(m, 1, ALT[m]);
      S.cu = 1;
    } else fill(m);
  }
  const TX = {
    hh_hvac: [
      [
        'T',
        'Upstairs and downstairs each have their own system. The upstairs one is a heat pump, about fourteen years old.',
      ],
      [
        'H',
        'Is it on its last legs? It runs all afternoon in July and that floor is still miserable.',
        {
          tp: ['comfort', 'reliability'],
          tone: 'worried',
          hl: ['last legs', 'miserable'],
          cue: 'Age plus the upstairs complaint. Show repair and replacement side by side later.',
        },
      ],
    ],
    hh_air: [
      ['T', 'Let me pull the filter and look past it, into the return.'],
      [
        'H',
        'Honestly the house is so dusty. I dust on Saturday and it is back by Tuesday.',
        {
          tone: 'stressed',
          hl: ['so dusty'],
          cue: 'Dust named. The return plenum confirms it: tie it back in her words.',
        },
      ],
    ],
    hh_wh: [
      ['H', 'The water heater makes a popping noise sometimes.', { tp: ['noise'] }],
      ['T', 'That is sediment. It is eleven years old, so it is one to replace before it fails.'],
    ],
    hh_water: [
      ['T', 'Your water tested at seventeen grains. That is very hard.'],
      ['H2', 'That explains the spots on every glass.'],
    ],
    hh_ins: [
      ['T', 'You have about six inches of blown fiberglass up here, around R-15.'],
      [
        'H',
        'Is that why the upstairs is so hot?',
        {
          tp: ['comfort'],
          tone: 'raised pitch',
          hl: ['so hot'],
          cue: 'Third time the upstairs has come up. Tie it to the attic and the heat load.',
        },
      ],
    ],
    hh_load: [
      ['T', 'I size each system to the house itself, not to what is there now.'],
      [
        'H2',
        'The other company just said we would get the same size.',
        { cue: 'Competing bid copied the old size. The heat load is your difference.' },
      ],
    ],
    hh_elec: [
      ['T', 'The panel is about twenty-four years old, 125 amps, with no surge protection.'],
      ['H2', 'The lights do dim when the AC kicks on.'],
    ],
    hh_score: [
      ['T', 'Let me start with the one that matters most for your family.'],
      [
        'H',
        'The upstairs. That is what we care about most.',
        {
          tp: ['comfort'],
          tone: 'emphatic',
          signal: true,
          cue: 'She named the priority. Lead with cooling, insulation and sizing.',
        },
      ],
    ],
    hh_bundle: [
      [
        'H2',
        'That is more than we expected. Can you do any better on the price?',
        { tp: ['price'], cue: 'Price objection. Isolate it first, then show the monthly option.' },
      ],
      ['T', 'Setting price aside for a second, does this fix what you wanted fixed?'],
      ['H', 'It does. The upstairs and the dust are what we care about.', { tp: ['comfort'], signal: true }],
    ],
  };

  /* ---------------- console: builder card, section library ---------------- */
  function builderHTML(s) {
    const m = s.hh;
    if (!MODS[m])
      return `<div class="card" style="display:grid;gap:8px"><h3>${E((SPECIAL[m] || {}).name || 'Home Health')}</h3><div class="tip">${m === 'score' ? 'Builds the Home Score from every Home Health section switched on in this process, worst first.' : 'Builds the bundle around what they called about, with the projects the health check supports, the free bonuses and the estimate. Set it up in Admin > Bundles and bonuses.'}</div></div>`;
    const off = s.off || [];
    return `<div class="card" style="display:grid;gap:6px"><div class="edhead"><div><h3>Home Health items</h3><div class="tip">Switch off any item you do not want in this process. "Technician" items show only on the technician track, "Comfort consultant" items only on the sales track. To add or reword checks, use the Admin tab. ${PER.has(m) ? 'Recorded separately for each HVAC system in the home.' : ''}</div></div></div>
      ${MODS[m].fields
        .filter(f => !f.visit)
        .map(
          f =>
            `<div class="hh-item"><span>${E(f.l)} ${f.m === 'tech' ? '<span class="pill warn">Technician</span>' : f.m === 'sales' ? '<span class="pill info">Comfort consultant</span>' : ''}<small>${{ num: 'Number' + (f.u ? ' (' + E(f.u) + ')' : ''), seg: 'Buttons', sel: 'Pick list', flags: (f.o || []).length + ' tap-to-flag findings' }[f.t] || ''}${f.rules || (f.o && f.o.some(o => o.d)) ? ' · scored' : ''}</small></span><button type="button" class="hh-tog" role="switch" aria-checked="${!off.includes(f.k)}" aria-label="Include ${E(f.l)}" data-hh="bfield" data-k="${f.k}"></button></div>`
        )
        .join('')}</div>`;
  }
  function libraryHTML(steps) {
    const have = new Set((steps || []).filter(x => x.special === 'hh').map(x => x.hh)),
      miss = ALL.filter(m => !have.has(m));
    return miss.length
      ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;width:100%"><select class="select" id="hhAdd" aria-label="Home Health section to add" style="flex:1;min-width:0">${miss.map(m => `<option value="${m}">${E((MODS[m] || SPECIAL[m]).name)}</option>`).join('')}</select><button type="button" class="btn small" data-hh="badd">+ Home Health</button></div>`
      : '<span class="tip">All Home Health sections are in this process.</span>';
  }

  /* ---------------- events ---------------- */
  function rerender() {
    if (typeof renderField === 'function' && typeof V !== 'undefined' && V.view === 'visit') {
      renderField._keep = true;
      renderField();
      return;
    }
    if (typeof renderBuilder === 'function' && typeof V !== 'undefined' && V.view === 'builder') {
      renderBuilder();
      return;
    }
  }
  function save() {
    if (typeof persistVisit === 'function')
      try {
        persistVisit();
      } catch (e) {}
  }
  function builderSave() {
    if (typeof bsave === 'function') bsave();
    if (typeof renderBuilder === 'function') renderBuilder();
  }
  function curB() {
    return typeof B !== 'undefined' && B ? B : null;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hh]');
    if (!b) return;
    const a = b.dataset.hh,
      D = b.dataset;
    e.preventDefault();
    if (a === 'pick') {
      const d = bag(D.m);
      d[D.k] = d[D.k] === D.o ? undefined : D.o;
      if (d[D.k] === undefined) delete d[D.k];
    } else if (a === 'flag') {
      const d = bag(D.m),
        arr = Array.isArray(d[D.k]) ? d[D.k] : [];
      d[D.k] = arr.includes(D.o)
        ? arr.filter(x => x !== D.o)
        : D.o === NOTHING
          ? [NOTHING]
          : arr.filter(x => x !== NOTHING).concat(D.o);
      if (visit() && !d[D.k].length) delete d[D.k]; // nothing tapped: this area isn't looked at yet
    } else if (a === 'stories') {
      st().home.stories = D.o;
    } else if (a === 'unit') {
      st().cu = +D.u;
      HH.delAsk = false;
    } else if (a === 'addunit') {
      const N = units().length;
      units().push({ id: uid(), name: twoStory() && N === 1 ? 'Upstairs' : 'System ' + (N + 1) });
      if (twoStory() && N === 1 && /^System \d+$/.test(units()[0].name)) units()[0].name = 'Downstairs';
      st().cu = N;
    } else if (a === 'askdel') HH.delAsk = true;
    else if (a === 'keepunit') HH.delAsk = false;
    else if (a === 'delunit') {
      const s = st(),
        x = units()[s.cu];
      ['hvac', 'air'].forEach(m => delete s.d[m + '@' + x.id]);
      Object.keys(s.b).forEach(k => k.endsWith('_' + x.id) && delete s.b[k]);
      units().splice(s.cu, 1);
      s.cu = 0;
      HH.delAsk = false;
    } else if (a === 'floor') {
      units()[st().cu].floor = D.o;
    } else if (bundleTap(a, D)) {
      /* the bundle step */
    }
    /* console */
    else if (a === 'bfield') {
      const s = curB() && bStep(V.sel);
      if (!s) return;
      s.off = s.off || [];
      s.off = s.off.includes(D.k) ? s.off.filter(k => k !== D.k) : s.off.concat(D.k);
      return builderSave();
    } else if (a === 'badd') {
      const Bx = curB(),
        m = (document.getElementById('hhAdd') || {}).value;
      if (!Bx || !m) return;
      const s = step(m);
      const ci = Bx.steps.findIndex(x => /close/.test(x.key || '') || /close/i.test(x.id));
      Bx.steps.splice(ci < 0 ? Bx.steps.length : ci, 0, s);
      V.sel = s.id;
      if (typeof toast === 'function') toast('Added ' + s.title);
      return builderSave();
    } else if (a === 'onoff') {
      const s = curB() && bStep(V.sel);
      if (!s) return;
      s.on = s.on === false;
      if (typeof toast === 'function')
        toast(s.on ? 'Step on: it shows in the field app' : 'Step off: the field app skips it');
      return builderSave();
    } else return;
    save();
    rerender();
    if (a === 'est' || a === 'estback') {
      const top = document.querySelector(a === 'est' ? '.hh-est' : '[data-hh=base]');
      if (top) top.scrollIntoView({ block: a === 'est' ? 'start' : 'center' });
    }
  });
  function onInput(e, commit) {
    const t = e.target,
      D = t.dataset;
    if (D.hhf) {
      const f = (MODS[D.hhf].fields || []).find(x => x.k === D.k);
      const d = bag(D.hhf);
      const v = f && f.t === 'num' ? n(t.value) : t.value;
      if (v == null || v === '') delete d[D.k];
      else d[D.k] = v;
      save();
      if (commit) rerender();
      return true;
    }
    if (D.hhh) {
      const v = n(t.value);
      if (v == null) delete st().home[D.hhh];
      else st().home[D.hhh] = v;
      save();
      if (commit) rerender();
      return true;
    }
    if (D.hhu) {
      const x = units()[st().cu];
      if (D.hhu === 'name') x.name = t.value;
      else {
        const v = n(t.value);
        if (v == null) delete x[D.hhu];
        else x[D.hhu] = v;
      }
      save();
      if (commit) rerender();
      return true;
    }
    if (D.hhe) {
      const e = st().est,
        v = Math.max(0, Math.min(n(t.value) || 0, Bundles.MAX.money));
      if (!e) return true;
      const rebates = D.opt ? (e.reb || {})[D.opt] || [] : e.rebates;
      if (D.hhe === 'paid') e.paid = v;
      else if (rebates[+D.i]) rebates[+D.i].amount = v;
      save();
      if (commit) rerender();
      return true;
    }
    return false;
  }
  document.addEventListener('input', e => {
    if (e.target.tagName !== 'SELECT') onInput(e, false);
  });
  document.addEventListener('change', e => {
    onInput(e, true);
  });

  window.HH = {
    applyCatalog,
    useCatalog,
    catalog: () => CAT,
    catalogSource: () => CATSRC,
    base: () => JSON.parse(JSON.stringify(BASE)),
    CALC,
    roleOf,
    customField,
    CKEY,
    rerender,
    fieldsOf,
    bag,
    ukey,
    home: () => st().home,
    MODS,
    SPECIAL,
    ALL,
    ORDER,
    step,
    stepHTML,
    done,
    demoFill,
    TX,
    builderHTML,
    libraryHTML,
    scores,
    overall,
    catName,
    bundle,
    options,
    freezeOptions,
    optionMoney,
    areaRating,
    areaRows,
    ratingPill,
    scoreHTML,
    findingLine,
    callName,
    baseId,
    heldHTML,
    heldCallHTML,
    handOver,
    takeOver,
    dateText,
    state: st,
    shownEst,
    units,
    estimate,
    delAsk: false,
    summary() {
      if (!hasF() || !F.data.__hh) return null;
      const sc = scores(),
        ov = overall(sc);
      return {
        score: ov,
        systems: units().length,
        cats: Object.keys(sc).map(k => ({ n: catName(k), s: sc[k].s, l: level(sc[k]), top: reason(sc[k]) })),
      };
    },
    /** The Home Score card on the leader's live monitor, from a summary (a phone on an older version sends no rating). */
    summaryHTML(h) {
      if (!h || !h.cats || !h.cats.length) return '';
      const rows = h.cats
        .map(x => ({ n: x.n, s: x.s, top: x.top, l: RATINGS[x.l] ? x.l : lvl(x.s) }))
        .sort((a, b) => b.l - a.l || a.s - b.s);
      return `<div class="card" style="display:grid;gap:8px"><div class="rec-top"><h3>Home Score${h.score != null ? ` · ${E(h.score)}` : ''}</h3><span class="pill plain">${E(h.systems)} system${h.systems > 1 ? 's' : ''}</span></div>${rows
        .map(
          x =>
            `<div class="stitem" style="grid-template-columns:minmax(0,1fr) auto auto"><div><b style="font-weight:600">${E(x.n)}</b><small>${E(x.top || 'No problems found')}</small></div>${ratingPill(x.l)}<b class="mono">${E(x.s)}</b></div>`
        )
        .join('')}</div>`;
    },
  };
})();
