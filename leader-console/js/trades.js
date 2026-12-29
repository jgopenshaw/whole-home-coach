/* =========================================================
   Trades for each person (0.49.0, The Whole-Home Visit, upgrade 3)
   Shared: identical in both apps. Loaded before js/bundles.js and js/homehealth.js.
   ---------------------------------------------------------
   A technician has one trade. A salesperson has a list of the trades they are approved to sell. Managers and admins set
   them on the console's Team page (never their own); the database enforces it (set_member_trades). They arrive with the
   signed-in person's own record, which is kept on the device, so they work with no signal.
   A "person" here is {role: 'tech', trade} or {role: 'sales', sells: [...]}, or null for everyone else: managers, admins
   and pod leaders are never limited. An empty sells list means nobody has picked yet, and nothing is held back.
   Signed out (demo), the person is picked in the field app's Settings.
   ========================================================= */
const TRADES = {
  hvac: { name: 'Heating and cooling', covers: 'Systems, ducts and air filtration' },
  plumbing: { name: 'Plumbing', covers: 'Water heaters and plumbing' },
  water: { name: 'Water', covers: 'Water treatment. They can also run the water test' },
  electrical: { name: 'Electrical', covers: 'Panels and surge protection' },
  insulation: { name: 'Insulation', covers: 'Attic insulation' },
};
/* The trades a technician can have, and what each one is called on the visit. */
const TECH_TRADES = {
  hvac: { title: 'Technician', checks: 'Does the full tune-up' },
  plumbing: { title: 'Plumber', checks: 'Visual check on everything' },
  electrical: { title: 'Electrician', checks: 'Visual check on everything' },
};
const Trades = (() => {
  const DEMO_KEY = 'whcoach_demo_trades';
  const name = t => (TRADES[t] || {}).name || '';
  const known = l => Object.keys(TRADES).filter(t => (Array.isArray(l) ? l : []).includes(t));
  const listText = l =>
    l.length < 2
      ? l[0] || ''
      : l.slice(0, -1).join(', ') + (l.length > 2 || / and /.test(l[0]) ? ',' : '') + ' and ' + l[l.length - 1];
  const small = x => x.charAt(0).toLowerCase() + x.slice(1);

  /** A member record as a person. */
  function of(m) {
    if (m && m.role === 'tech') return { role: 'tech', trade: TECH_TRADES[m.trade] ? m.trade : 'hvac' };
    if (m && m.role === 'sales') return { role: 'sales', sells: known(m.sell_trades) };
    return null;
  }
  function demo() {
    try {
      return JSON.parse(localStorage.getItem(DEMO_KEY) || 'null') || {};
    } catch (e) {
      return {};
    }
  }
  function setDemo(x) {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(Object.assign(demo(), x)));
    } catch (e) {}
  }
  /** Whoever uses this device now. */
  function mine() {
    const me = window.Backend && Backend.me && Backend.me();
    if (me) return of(me);
    return typeof role === 'function' ? of(Object.assign({ role: role() }, demo())) : null;
  }
  /** Whoever runs this visit: kept with it when it starts, so a later change does not rewrite it. */
  const onVisit = () => (typeof F !== 'undefined' && F && F.person !== undefined ? F.person : mine());

  /** Is this a salesperson whose trades are picked? Nobody else is held back in the bundle. */
  const limited = p => !!(p && p.role === 'sales' && p.sells.length);
  /** A bundle project's trade (BUNDLE_TRADES) as one of ours: air and ducts belong to heating and cooling. */
  const fromBundle = t => (t === 'air' ? 'hvac' : t);
  const canSell = (p, bundleTrade) => !limited(p) || p.sells.includes(fromBundle(bundleTrade));

  /** What the person checks, prices and turns over. rules: the turnover rules (js/turnover-rules.js). */
  function part(p, rules) {
    if (!p) return null;
    if (p.role === 'tech') {
      const limit = '$' + rules.repair_limit.toLocaleString('en-US');
      return {
        title: TECH_TRADES[p.trade].title,
        check:
          p.trade === 'hvac'
            ? 'A full tune-up on heating and cooling, and a visual look at the rest'
            : 'A visual look at everything in the home',
        price: `${name(p.trade)} repairs under ${limit}${rules.limit_per === 'trade' ? ' in total for the visit' : ''}`,
        over: 'Replacements, major projects, and anything in another trade',
      };
    }
    const not = Object.keys(TRADES).filter(t => !p.sells.includes(t)),
      all = !limited(p) || !not.length,
      names = l => listText(l.map((t, i) => (i ? small(name(t)) : name(t))));
    return {
      title: 'Salesperson',
      check: 'A visual look at everything in the home' + (p.sells.includes('water') ? ', plus the water test' : ''),
      price: all ? 'Every trade' : names(p.sells),
      over: all ? 'Any repair or safety issue' : `${names(not)} sales, plus any repair or safety issue`,
    };
  }
  /** One line for lists: "Plumbing", "Heating and cooling, insulation" or "Not picked yet". */
  const text = p => (!p ? '' : p.role === 'tech' ? name(p.trade) : p.sells.map(name).join(', ') || 'Not picked yet');

  return { name, known, of, mine, onVisit, demo, setDemo, limited, fromBundle, canSell, part, text };
})();
if (typeof window !== 'undefined') window.Trades = Trades;
