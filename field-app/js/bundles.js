/* =========================================================
   Bundles, free bonuses and the estimate (0.48.0, The Whole-Home Visit, upgrade 2)
   Shared: identical in both apps. Loaded before js/homehealth.js, which draws the bundle step.
   ---------------------------------------------------------
   The setup is one document, set by managers and admins in Admin > Bundles and bonuses:
     projects   what can be bundled, how each is priced, and the finding that supports it
     bonuses    what is free, its real value, the tier that unlocks it and its choice group
     tiers, days, rebates, finance, sys + stage (system prices), design (heat load conditions)
   The rules (docs/WHOLE_HOME_VISIT.md, "How the free bonuses work"):
   - What they called about is the base job. Each project added to it moves them up one tier; lower tiers are kept.
   - A bonus alone in its group is included. Two or more in the same group: they pick one, and the app suggests the one
     the findings support best.
   - A bonus they don't need, or are already getting as a project, is not offered.
   - The base job can be the free item when Admin allows it. It takes the place of the tier they have reached.
   Where the setup comes from: the company's own (the database, kept on the device for offline). Without one, a signed-in
   company sees the platform's projects with no prices, so reps quote on site and never see a sample price.
   Signed out (demo), edits stay on this computer and reach the demo phones on the pod code.
   ========================================================= */
const BUNDLE_TRADES = {
  hvac: 'Heating and cooling',
  air: 'Air and ducts',
  plumbing: 'Plumbing',
  water: 'Water',
  insulation: 'Insulation',
  electrical: 'Electrical',
};
/* What the health check has to find. js/homehealth.js (need) answers each one for this home. */
const BUNDLE_FINDINGS = {
  hvac: 'The heating and cooling rating',
  ins: 'The attic insulation rating',
  wh: 'The water heater rating',
  water: 'The water quality rating',
  elec: 'The electrical panel rating',
  dust: 'Dust past the filter',
  filter: 'A dirty, missing or low-capture filter',
  nowater: 'No drinking water system',
  nosurge: 'No whole-home surge protector',
  always: 'Nothing: it fits every home',
};
const BUNDLE_DEFAULTS = {
  projects: [
    {
      id: 'sys',
      name: 'System replacement',
      trade: 'hvac',
      price: 'size',
      amount: 0,
      finding: 'hvac',
      base: true,
      counts: true,
      giveaway: false,
      on: true,
    },
    {
      id: 'ins',
      name: 'Attic insulation to R-38',
      trade: 'insulation',
      price: 'sqft',
      amount: 2,
      finding: 'ins',
      base: true,
      counts: true,
      giveaway: false,
      on: true,
    },
    {
      id: 'wh',
      name: 'High-efficiency water heater',
      trade: 'plumbing',
      price: 'flat',
      amount: 3200,
      finding: 'wh',
      base: true,
      counts: true,
      giveaway: false,
      on: true,
    },
    {
      id: 'wt',
      name: 'Whole-home water treatment',
      trade: 'water',
      price: 'flat',
      amount: 4500,
      finding: 'water',
      base: true,
      counts: true,
      giveaway: false,
      on: true,
    },
    {
      id: 'duct',
      name: 'Duct cleaning',
      trade: 'air',
      price: 'flat',
      amount: 900,
      finding: 'dust',
      base: true,
      counts: true,
      giveaway: true,
      on: true,
    },
    {
      id: 'panel',
      name: 'Electrical panel replacement',
      trade: 'electrical',
      price: 'flat',
      amount: 0,
      finding: 'elec',
      base: true,
      counts: true,
      giveaway: false,
      on: false,
    },
  ],
  bonuses: [
    {
      id: 'b_filter',
      name: 'Air filtration upgrade',
      type: 'product',
      value: 800,
      tier: 1,
      group: '',
      finding: 'filter',
      per: 'system',
      project: '',
      on: true,
    },
    {
      id: 'b_duct',
      name: 'Duct cleaning',
      type: 'service',
      value: 900,
      tier: 2,
      group: 'A',
      finding: 'dust',
      per: 'once',
      project: 'duct',
      on: true,
    },
    {
      id: 'b_water',
      name: 'Drinking water system',
      type: 'product',
      value: 600,
      tier: 2,
      group: 'A',
      finding: 'nowater',
      per: 'once',
      project: '',
      on: true,
    },
    {
      id: 'b_labor',
      name: 'Extended labor warranty',
      type: 'warranty',
      value: 1000,
      tier: 3,
      group: '',
      finding: 'always',
      per: 'once',
      project: '',
      on: true,
    },
    {
      id: 'b_surge',
      name: 'Whole-home surge protector',
      type: 'product',
      value: 395,
      tier: 3,
      group: '',
      finding: 'nosurge',
      per: 'once',
      project: '',
      on: true,
    },
  ],
  tiers: 3,
  days: 30,
  rebates: [
    { id: 'r_before', name: 'Utility rebate, paid to us', amount: 500, how: 'before' },
    { id: 'r_check', name: 'Utility rebate, by check', amount: 500, how: 'check' },
  ],
  sys: { 2: 11000, 2.5: 11500, 3: 12000, 3.5: 12500, 4: 13000, 5: 14000 },
  stage: { single: 1, twoStage: 1.25, variable: 1.45 },
  finance: { months: 60, apr: 0, label: '0% for 60 months' },
  design: { outdoor: 110, indoor: 75, attic: 145, ductAttic: 15, ductOther: 5 },
};
const Bundles = (() => {
  const KEY = 'whcoach_bundles',
    OLD_KEY = 'whcoach_hh_pricing'; // prices set before 0.48.0, kept only on each device
  const MAX = { money: 1000000, tiers: 5, projects: 40, bonuses: 40, rebates: 20, days: 365 };
  const clone = x => JSON.parse(JSON.stringify(x == null ? null : x));
  const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const num = (v, min, max, d) => (typeof v === 'number' && isFinite(v) && v >= min && v <= max ? v : d);
  const whole = (v, min, max, d) => (Number.isInteger(num(v, min, max, null)) ? v : d);
  const text = (v, max, d) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);
  const oneOf = (v, list, d) => (list.includes(v) ? v : d);
  const isId = v => typeof v === 'string' && /^[a-z0-9_]{1,30}$/.test(v);
  const list = (v, max, fn) => {
    const seen = new Set();
    return (Array.isArray(v) ? v : [])
      .filter(x => x && isId(x.id) && !seen.has(x.id) && seen.add(x.id))
      .slice(0, max)
      .map(fn);
  };

  /** A complete, safe setup: anything missing or not valid takes the built-in value. */
  function norm(x) {
    const d = BUNDLE_DEFAULTS,
      s = obj(x),
      tiers = whole(s.tiers, 1, MAX.tiers, d.tiers);
    const numbers = (from, base, min, max) =>
      Object.fromEntries(Object.keys(base).map(k => [k, num(obj(from)[k], min, max, base[k])]));
    const sys = {};
    Object.entries(s.sys ? obj(s.sys) : d.sys).forEach(([t, v]) => {
      if (+t >= 1 && +t <= 10) sys[String(+t)] = num(v, 0, MAX.money, 0);
    });
    return {
      projects: list(Array.isArray(s.projects) ? s.projects : d.projects, MAX.projects, p => ({
        id: p.id,
        name: text(p.name, 80, 'Project'),
        trade: oneOf(p.trade, Object.keys(BUNDLE_TRADES), 'hvac'),
        price: oneOf(p.price, ['flat', 'size', 'sqft'], 'flat'),
        amount: num(p.amount, 0, MAX.money, 0),
        finding: oneOf(p.finding, Object.keys(BUNDLE_FINDINGS), 'always'),
        base: p.base === true,
        counts: p.counts !== false,
        giveaway: p.giveaway === true,
        on: p.on !== false,
      })),
      bonuses: list(Array.isArray(s.bonuses) ? s.bonuses : d.bonuses, MAX.bonuses, b => ({
        id: b.id,
        name: text(b.name, 80, 'Bonus'),
        type: oneOf(b.type, ['service', 'product', 'warranty'], 'service'),
        value: num(b.value, 0, MAX.money, 0),
        tier: whole(b.tier, 1, tiers, tiers),
        group: oneOf(b.group, ['A', 'B', 'C'], ''),
        finding: oneOf(b.finding, Object.keys(BUNDLE_FINDINGS), 'always'),
        per: oneOf(b.per, ['once', 'system'], 'once'),
        project: isId(b.project) ? b.project : '',
        on: b.on !== false,
      })),
      tiers,
      days: whole(s.days, 1, MAX.days, d.days),
      rebates: list(Array.isArray(s.rebates) ? s.rebates : d.rebates, MAX.rebates, r => ({
        id: r.id,
        name: text(r.name, 80, 'Rebate'),
        amount: num(r.amount, 0, MAX.money, 0),
        how: oneOf(r.how, ['before', 'check'], 'check'),
      })),
      sys,
      stage: numbers(s.stage, d.stage, 0.1, 10),
      finance: {
        months: whole(obj(s.finance).months, 1, 600, d.finance.months),
        apr: num(obj(s.finance).apr, 0, 100, d.finance.apr),
        label: text(obj(s.finance).label, 80, d.finance.label),
      },
      design: numbers(s.design, d.design, 0, 200),
    };
  }
  /** The same setup with every price, value and rebate taken out: what a company sees until it sets its own. */
  function unpriced(s) {
    const x = clone(s);
    x.projects.forEach(p => (p.amount = 0));
    x.bonuses.forEach(b => (b.value = 0));
    Object.keys(x.sys).forEach(t => (x.sys[t] = 0));
    x.rebates = [];
    return x;
  }

  /* ---------------- prices saved on a device before 0.48.0 ---------------- */
  function fromOld(p) {
    if (!p || p.custom !== true) return null;
    const s = clone(BUNDLE_DEFAULTS),
      name = x => String(x || '').toLowerCase(),
      old = (Array.isArray(p.bonuses) ? p.bonuses : []).filter(b => b && b.name),
      at = b => Math.max(1, Math.min(MAX.tiers, Math.round(+b.at) || 1));
    const amount = { ins: p.insRate, wh: p.wh, wt: p.wt };
    s.projects.forEach(x => {
      if (x.id in amount) x.amount = +amount[x.id] || 0;
      if (x.id === 'duct') {
        const b = old.find(b => name(b.name).includes('duct clean'));
        x.amount = (b && +b.value) || 0;
        x.on = x.amount > 0;
      }
    });
    // every old bonus was given at its tier, so each one stays on its own
    s.bonuses = old.map((b, i) => {
      const known = BUNDLE_DEFAULTS.bonuses.find(d => name(d.name) === name(b.name));
      return {
        id: 'old_' + i,
        name: String(b.name),
        type: known ? known.type : 'service',
        value: +b.value || 0,
        tier: at(b),
        group: '',
        finding: known ? known.finding : 'always',
        per: 'once',
        project: known ? known.project : '',
        on: true,
      };
    });
    s.tiers = Math.max(1, ...old.map(at));
    s.rebates = [];
    if (p.sys) s.sys = p.sys;
    if (p.stage) s.stage = p.stage;
    if (p.design) s.design = p.design;
    s.finance = { months: +p.months, apr: +p.apr, label: p.finLabel };
    return norm(s);
  }

  /* ---------------- where the setup comes from ---------------- */
  const read = k => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null');
    } catch (e) {
      return null;
    }
  };
  const kept = obj(read(KEY));
  let old = fromOld(read(OLD_KEY)),
    own = kept.own ? norm(kept.own) : null,
    platform = kept.platform ? norm(kept.platform) : null,
    source = own ? kept.source || 'local' : '';
  const live = () =>
    !!((window.VS && VS.live && VS.live()) || (window.Backend && Backend.status && Backend.status().signedIn));

  function keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ own, platform, source }));
      if (own) localStorage.removeItem(OLD_KEY); // a saved setup replaces the old prices for good
    } catch (e) {}
    if (own) old = null;
    if (window.HH && HH.rerender) HH.rerender();
  }
  /** Demo: the setup saved in the console, on this computer or received over the pod code. */
  function useLocal(doc) {
    own = doc ? norm(doc) : null;
    source = own ? 'local' : '';
    keep();
  }
  /** The prices from before 0.48.0 are not wanted anymore (the standard setup was restored). */
  function forgetOld() {
    old = null;
    try {
      localStorage.removeItem(OLD_KEY);
    } catch (e) {}
  }
  /** What the database returns (bundle_setup()). */
  function useRemote(r) {
    own = r && r.company ? norm(r.company) : null;
    platform = r && r.platform ? norm(r.platform) : null;
    source = own ? 'company' : '';
    keep();
  }
  /** Asks the database again. With no signal the last setup kept on the device applies. */
  function load() {
    const db = window.Backend && Backend.db && Backend.db();
    if (!db) return Promise.resolve();
    return db.rpc('bundle_setup').then(
      r => {
        if (r && !r.error && r.data) useRemote(r.data);
      },
      () => {}
    );
  }
  // a demo save never counts once someone is signed in, and a company's setup never shows in the demo
  const mine = () => (own && (source === 'company') === live() ? own : null);
  /** Are there real prices to show? Until then a signed-in rep quotes on site. */
  const priced = () => !live() || get().projects.some(p => offered(get(), p));
  let blank = null,
    blankOf = null;
  function get() {
    if (mine()) return own;
    if (old) return old;
    if (!live()) return demo;
    if (blankOf !== platform || !blank) {
      blank = unpriced(platform || norm(null));
      blankOf = platform;
    }
    return blank;
  }
  const demo = norm(null);
  if (window.Relay && Relay.on)
    try {
      Relay.on('hh/bundles', m => {
        if (live()) load();
        else if (m && typeof m === 'object' && 'doc' in m) useLocal(m.doc);
      });
    } catch (e) {}
  /** After a save: phones on the pod code load it now; the others when they next open the app. */
  function send() {
    if (window.Relay && Relay.send)
      try {
        Relay.send('hh/bundles', live() ? { changed: Date.now() } : { doc: source === 'local' ? own : null }, true);
      } catch (e) {}
  }

  /* ---------------- the rules ---------------- */
  /** Is this project on, with a price? */
  const offered = (s, p) => p.on && (p.price === 'size' ? Object.values(s.sys).some(v => v > 0) : p.amount > 0);
  const sum = l => l.reduce((t, x) => t + x.value, 0);

  /**
   * What the tiers give this home.
   * h: { base: the base job's project id, basePrice, projects: ids in the bundle (the base job too), free: give the base job
   *      away?, pick: {'2A': bonus id}, need: finding => 'yes' | 'some' | 'unknown' | 'no', systems: finding => how many }
   * Returns { adds, tier, canFree, free, given: [{tier, value, name, base?, choice?: {key, options, picked}}], skipped, next }
   */
  function tiersFor(s, h) {
    const base = s.projects.find(p => p.id === h.base) || null,
      baseIn = !!base && h.projects.includes(base.id);
    const adds = s.projects.filter(p => p.counts && p.id !== h.base && h.projects.includes(p.id)).length;
    const FIT = { yes: 3, some: 2, unknown: 1 };
    const at = (count, free) => {
      const tier = Math.min(count, s.tiers),
        given = [],
        skipped = [],
        got = new Set();
      for (let t = 1; t <= tier; t++) {
        if (free && t === tier) {
          given.push({ tier: t, base: true, id: base.id, name: base.name, value: h.basePrice });
          continue;
        }
        const groups = new Map();
        s.bonuses
          .filter(b => b.on && b.tier === t && b.value > 0)
          .forEach(b => {
            const same = b.project || 'name:' + b.name.toLowerCase();
            const why =
              b.project && h.projects.includes(b.project)
                ? 'already in the bundle'
                : got.has(same)
                  ? 'already included'
                  : h.need(b.finding) === 'no'
                    ? 'not needed here'
                    : '';
            if (why) return skipped.push({ tier: t, name: b.name, why });
            const k = b.group || b.id;
            groups.set(k, (groups.get(k) || []).concat({ b, same }));
          });
        groups.forEach((l, group) => {
          const fit = x => (x.b.finding === 'always' ? 2 : FIT[h.need(x.b.finding)] || 0);
          const best = l.reduce((m, x) => ((fit(x) - fit(m) || x.b.value - m.b.value) > 0 ? x : m));
          const key = t + group,
            picked = l.find(x => x.b.id === (h.pick || {})[key]) || best;
          const line = x => ({
            id: x.b.id,
            name: x.b.name,
            type: x.b.type,
            value: x.b.value * (x.b.per === 'system' ? Math.max(1, h.systems(x.b.finding)) : 1),
            fit: h.need(x.b.finding),
            finding: x.b.finding,
          });
          got.add(picked.same);
          given.push(
            Object.assign(
              { tier: t },
              line(picked),
              l.length > 1 ? { choice: { key, best: best.b.id, options: l.map(line) } } : {}
            )
          );
        });
      }
      return { tier, given, skipped };
    };
    const canFree = baseIn && base.giveaway && h.basePrice > 0 && adds > 0,
      free = canFree && !!h.free,
      now = at(adds, free);
    // what one more project would add, with the same choices
    let next = null;
    if (adds < s.tiers) {
      const have = new Set(now.given.map(g => (g.choice ? g.choice.key : g.id))),
        gain = at(adds + 1, free).given.filter(g => !have.has(g.choice ? g.choice.key : g.id));
      next = { gain, value: sum(gain) };
    }
    // the bonuses the free base job takes the place of, so the rep can offer the better one
    const instead = canFree ? at(adds, false).given.filter(g => g.tier === now.tier) : [];
    return { adds, canFree, free, next, instead, insteadValue: sum(instead), ...now };
  }

  /**
   * The estimate's money. A rebate paid to the company comes off before payment, so it lowers the monthly payment; a
   * rebate that comes back as a check does not. Whatever they already paid for the base job is credited.
   */
  function money(s, { total, paid, rebates }) {
    const some = how => rebates.filter(r => r.how === how).reduce((t, r) => t + r.amount, 0),
      before = Math.min(total, some('before')),
      check = Math.min(total - before, some('check')),
      credit = Math.min(total - before, Math.max(0, paid || 0)),
      left = total - before - credit,
      m = s.finance.months,
      r = s.finance.apr / 1200;
    return {
      total,
      before,
      check,
      credit,
      left,
      after: total - before - check,
      monthly: r ? (left * r) / (1 - Math.pow(1 + r, -m)) : left / m,
    };
  }

  return {
    KEY,
    OLD_KEY,
    MAX,
    norm,
    unpriced,
    get,
    old: () => old,
    platform: () => platform,
    priced,
    offered,
    source: () => source,
    useLocal,
    useRemote,
    forgetOld,
    load,
    send,
    tiersFor,
    money,
  };
})();
if (typeof window !== 'undefined') window.Bundles = Bundles;
