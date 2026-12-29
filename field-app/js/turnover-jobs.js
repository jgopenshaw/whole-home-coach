/* =========================================================
   Turnovers: what a job is, who can take it, and when (0.53.0, The Whole-Home Visit, upgrade 7)
   Shared: identical in both apps. Loaded after js/trades.js.
   ---------------------------------------------------------
   A job is {key: 'sale:hvac', kind, trade}. kind: 'sale' and 'test' (a water test) go to a salesperson, 'repair' to a
   technician, plumber or electrician. The phone sends them (js/turnover-send.js in the field app); the office puts them
   on the calendar (js/turnovers-page.js in the console). The database checks canTake again (private.can_take).
   ========================================================= */
const TurnJobs = (() => {
  const PARTS = {
    morning: { name: 'Morning', hours: '8 to 12' },
    afternoon: { name: 'Afternoon', hours: '12 to 4' },
    evening: { name: 'Evening', hours: '4 to 7' },
  };
  const low = t => t.charAt(0).toLowerCase() + t.slice(1);
  const iso = d =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  const show = (d, o) => (isDay(d) ? new Date(d + 'T12:00').toLocaleDateString('en-US', o) : '');
  const dayText = d => show(d, { weekday: 'long', month: 'long', day: 'numeric' });
  const dayShort = d => show(d, { weekday: 'short', month: 'short', day: 'numeric' });
  /** The next few weekdays, from tomorrow. */
  const days = (n = 3) =>
    Array.from({ length: 9 }, (_, i) => new Date(Date.now() + (i + 1) * 864e5))
      .filter(d => d.getDay() % 6)
      .slice(0, n)
      .map(iso);
  const when = t => [dayText(t.day), t.part && low(PARTS[t.part].name)].filter(Boolean).join(', ');

  const split = key => ({ key, kind: key.split(':')[0], trade: key.split(':')[1] });
  const jobName = j =>
    j.kind === 'test'
      ? 'Water test'
      : Trades.name(j.trade) + (j.kind === 'repair' ? ': a repair or a safety issue' : '');
  /** p: a member record {role, trade, sell_trades}. A salesperson with no trades picked yet isn't held back. */
  function canTake(p, j) {
    if (j.kind === 'repair') return p.role === 'tech' && (p.trade || 'hvac') === j.trade;
    const l = p.sell_trades || [];
    return p.role === 'sales' && (l.includes(j.trade) || (j.kind === 'sale' && !l.length));
  }
  /** "Rivera, Mesa", or the job number when there is no name. */
  const home = t =>
    [t.name === 'Customer' ? '' : t.name, t.city].filter(Boolean).join(', ') || 'Job ' + (t.job || 'without a number');
  return { PARTS, low, iso, isDay, days, dayText, dayShort, when, split, jobName, canTake, home };
})();
if (typeof window !== 'undefined') window.TurnJobs = TurnJobs;
