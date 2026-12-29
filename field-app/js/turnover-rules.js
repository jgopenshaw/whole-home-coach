/* =========================================================
   Turnover rules (0.47.0, The Whole-Home Visit, upgrade 1)
   Shared: identical in both apps. Loaded before js/homehealth.js.
   ---------------------------------------------------------
   Set by managers and admins in Admin › Turnover rules:
   - for five systems, the age from which a system is never rated better than a chosen rating. Age is evidence of wear:
     the wording says "at risk of failure" and never that a fault was found.
   - the repair limit, and whether it counts one repair or every repair quoted in that trade on the visit.
     At the limit, the visit turns the repair over (js/turnover-send.js in the field app).
   A company with no rules of its own follows the platform's, else the built-in ones below. The last rules loaded are
   kept on the device, so they work offline. Signed out (demo), edits stay on this computer and reach the demo phones on
   the pod code. Settings only: nothing here holds customer data.
   ========================================================= */
/* The four ratings, best to worst. js/homehealth.js turns a score into one of these. */
const RATINGS = [
  { key: 'healthy', name: 'Healthy', pill: 'pass', color: 'var(--pass)' },
  { key: 'eye', name: 'Keep an eye on it', pill: 'info', color: 'var(--accent)' },
  { key: 'plan', name: 'Plan for it', pill: 'warn', color: 'var(--warn)' },
  { key: 'now', name: 'Take care of it now', pill: 'fail', color: 'var(--fail)' },
];
const TURNOVER_SYSTEMS = [
  { key: 'wh_tank', name: 'Water heater, tank' },
  { key: 'softener', name: 'Water softener' },
  { key: 'hvac', name: 'Heating and cooling' },
  { key: 'wh_tankless', name: 'Water heater, tankless' },
  { key: 'panel', name: 'Electrical panel' },
];
const TURNOVER_DEFAULTS = {
  systems: {
    wh_tank: { age: 7, rating: 'plan' },
    softener: { age: 8, rating: 'plan' },
    hvac: { age: 10, rating: 'plan' },
    wh_tankless: { age: 12, rating: 'eye' },
    panel: { age: 13, rating: 'eye' },
  },
  repair_limit: 3000,
  limit_per: 'repair',
};
const TurnoverRules = (() => {
  const KEY = 'whcoach_turnover_rules';
  const MAX_AGE = 60,
    MAX_LIMIT = 100000;
  const whole = (v, min, max) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
  /** A complete set of rules: anything missing or not valid takes the built-in value. */
  function norm(x) {
    const d = TURNOVER_DEFAULTS,
      from = x && typeof x === 'object' ? x : {},
      systems = {};
    TURNOVER_SYSTEMS.forEach(({ key }) => {
      const r = (from.systems && from.systems[key]) || {};
      systems[key] = {
        age: whole(r.age, 1, MAX_AGE) ? r.age : d.systems[key].age,
        rating: ['eye', 'plan'].includes(r.rating) ? r.rating : d.systems[key].rating,
      };
    });
    return {
      systems,
      repair_limit: whole(from.repair_limit, 1, MAX_LIMIT) ? from.repair_limit : d.repair_limit,
      limit_per: from.limit_per === 'trade' ? 'trade' : 'repair',
    };
  }
  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (e) {
      return null;
    }
  }
  const kept = read();
  let source = (kept && kept.source) || '',
    rules = norm(kept && kept.rules);

  function use(doc, src) {
    rules = norm(doc);
    source = src;
    try {
      localStorage.setItem(KEY, JSON.stringify({ rules: doc || null, source: src }));
    } catch (e) {}
    if (window.HH && HH.rerender) HH.rerender();
  }
  /** What the database returns (turnover_rules()): the company's own rules, else the platform's, else built in. */
  function useRemote(r) {
    const own = r && r.company,
      plat = r && r.platform;
    use(own || plat || null, own ? 'company' : plat ? 'platform' : 'builtin');
  }
  /** The age rule a system has reached, or null: {key, age, level, text}. level is an index into RATINGS. */
  function reached(key, age) {
    const r = rules.systems[key];
    if (!r || typeof age !== 'number' || !isFinite(age) || age < r.age) return null;
    const what = key === 'softener' ? `Softener is ${age} years old` : `${age} years old`;
    return {
      key,
      age,
      level: RATINGS.findIndex(x => x.key === r.rating),
      text:
        r.rating === 'plan'
          ? `${what}: plan to replace it before it fails`
          : `${what}: keep an eye on it as wear adds up`,
    };
  }
  // demo mode: rules saved in the console reach the phones on the pod code (once the database has answered, it wins)
  if (window.Relay && Relay.on)
    try {
      Relay.on('hh/turnover', m => {
        if (['company', 'platform', 'builtin'].includes(source)) return;
        if (m && typeof m === 'object') use(m.doc || null, 'local');
      });
    } catch (e) {}

  return {
    KEY,
    MAX_AGE,
    MAX_LIMIT,
    norm,
    get: () => rules,
    source: () => source,
    use,
    useRemote,
    reached,
  };
})();
if (typeof window !== 'undefined') window.TurnoverRules = TurnoverRules;
