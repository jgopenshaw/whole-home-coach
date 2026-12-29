/* =========================================================
   Whole-Home Coach: the table close (0.50.0; field app only)
   ---------------------------------------------------------
   The one place a price can move: step 10 of The Whole-Home Visit, for a salesperson, when price is the only open
   question. The salesperson asks; the price stays the same until the manager says yes. The server checks the limit, who
   may answer, and that nobody answers their own (ask_table_close, answer_table_close); nothing here is the enforcer.
   Kept with the visit (F.data.__tc): {id, opt, name, orig, off, reason, status, by, at, note}.
     status: sending | pending | approved | denied | failed | dropped
   An approval counts only for the option and the total it was given for. Any change puts the price back.
   Signed out (demo), the request goes to a console on the same pod code; without one, a sample manager answers.
   ========================================================= */
const TABLECLOSE = (() => {
  const POLL_MS = 5000;
  let timer = null,
    busy = false;
  const live = () => !!(window.VS && VS.live());
  const get = () => (F && F.data && F.data.__tc) || null;
  const open = tc => !!tc && ['sending', 'pending', 'approved'].includes(tc.status);
  const limit = total => Math.floor((total * CompanyProfile.tableClose().pct) / 100);
  const call = (fn, args) =>
    Backend.db()
      .rpc(fn, args)
      .then(
        r => r || { error: 'none' },
        () => ({ error: 'offline' })
      );
  function show() {
    if (typeof persistVisit === 'function') persistVisit();
    if (V.view !== 'visit') return;
    renderField._keep = true;
    renderField();
  }
  /** What the approved change takes off this option's total: 0 without an approval for exactly this option and price. */
  const off = o => {
    const tc = get();
    return tc && tc.status === 'approved' && tc.opt === o.id && tc.orig === o.total ? tc.off : 0;
  };
  /** The option or its price changed after asking: the price goes back, and the request is taken back. */
  function check(mine) {
    const tc = get();
    if (tc && tc.status === 'sending' && !busy) tc.status = 'failed'; // the app closed before it was sent
    if (tc && tc.status === 'pending' && !timer) wait();
    if (!open(tc) || (mine && tc.opt === mine.id && tc.orig === mine.total)) return;
    if (tc.id && live()) call('withdraw_table_close', { p_id: tc.id });
    else if (tc.id && Relay.send) Relay.send('hh/table/ask', { id: tc.id, gone: true });
    Object.assign(tc, { status: 'dropped' });
  }
  function answered(tc, r) {
    if (get() !== tc || !['sending', 'pending'].includes(tc.status)) return;
    if (['approved', 'denied'].includes(r.status))
      Object.assign(tc, { status: r.status, by: r.by || 'Your manager', at: r.decided_at || new Date().toISOString() });
    else if (r.status === 'withdrawn') tc.status = 'dropped';
    else return;
    toast(tc.status === 'approved' ? `${tc.by} approved ${money(tc.orig - tc.off)}` : `${tc.by} kept the price`);
    show();
  }
  /** While an answer is awaited, ask the server every few seconds. No signal: the price simply stays the same. */
  function wait() {
    clearTimeout(timer);
    timer = null;
    const tc = get();
    if (!tc || tc.status !== 'pending' || !live()) return;
    timer = setTimeout(async () => {
      const r = await call('table_close_status', { p_id: tc.id });
      if (r.data) answered(tc, r.data);
      wait();
    }, POLL_MS);
  }
  async function ask(o, amount, reason) {
    const take = Math.round(+amount * 100) / 100,
      why = String(reason || '').trim(),
      max = limit(o.total);
    if (!(take > 0)) return 'Type how much to take off.';
    if (take > max) return `The most this price can move is ${money(max)}.`;
    if (why.length < 3) return 'Say why it’s real, so your manager can decide.';
    if (busy) return '';
    busy = true;
    const tc = (F.data.__tc = {
      id: null,
      opt: o.id,
      name: o.title,
      orig: o.total,
      off: take,
      reason: why.slice(0, 300),
      status: 'sending',
    });
    show();
    if (live()) {
      const r = await call('ask_table_close', {
        p_visit: F.iid || null,
        p_option: tc.name,
        p_original: tc.orig,
        p_off: tc.off,
        p_reason: tc.reason,
      });
      if (r.data) {
        tc.id = r.data.id;
        if (tc.status === 'sending') tc.status = 'pending';
        else call('withdraw_table_close', { p_id: tc.id }); // they switched while it was being sent
      } else if (tc.status === 'sending') {
        const said = r.error && r.error.code && r.error.message; // the server's own reason, not a lost connection
        Object.assign(tc, { status: 'failed', note: said ? said.charAt(0).toUpperCase() + said.slice(1) + '.' : '' });
      }
    } else {
      Object.assign(tc, { id: 'demo_' + Date.now().toString(36), status: 'pending' });
      const there = !!(window.LIVE && LIVE.leaderOnline());
      if (there) Relay.send('hh/table/ask', demoAsk(tc, max));
      else
        F.timers.push(
          setTimeout(
            () => answered(tc, { status: 'approved', by: 'Marcus R. (sample manager)' }),
            window.TC_DEMO_MS || 2500
          )
        );
    }
    busy = false;
    show();
    wait();
    return '';
  }
  /** The salesperson takes the request back, or puts the price back after a yes. */
  function takeBack() {
    check(null);
    show();
  }
  const demoAsk = (tc, max) => ({
    id: tc.id,
    who: techName(),
    option: tc.name,
    original: tc.orig,
    off: tc.off,
    price: tc.orig - tc.off,
    max,
    reason: tc.reason,
    status: 'pending',
    asked_at: new Date().toISOString(),
  });
  if (window.Relay && Relay.on)
    Relay.on('hh/table/answer', m => {
      const tc = F && F.data && get();
      if (m && tc && !live() && m.id === tc.id) answered(tc, m);
    });
  window.addEventListener('online', wait);
  return { get, off, limit, check, ask, takeBack };
})();
window.TABLECLOSE = TABLECLOSE;
