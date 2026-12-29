/* =========================================================
   Leader console: table closes waiting for an answer (0.50.0, The Whole-Home Visit, upgrade 4; console only)
   ---------------------------------------------------------
   A salesperson in step 10 can ask for a small, real change to one price. It shows at the top of the live monitor until
   a manager answers. The database decides who may answer, never the person who asked, and holds the limit
   (open_table_closes, answer_table_close); this file only shows it. Signed out (demo), requests come over the pod code.
   ========================================================= */
const TABLEREQ = (() => {
  const EVERY_MS = 15000;
  let list = [],
    busy = null;
  const err = {};
  const live = () => !!(window.Backend && Backend.status && Backend.status().signedIn);
  const db = () => live() && Backend.db && Backend.db();
  const usd = n => '$' + (+n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  function show() {
    if (V.view === 'monitor') renderMonitor();
  }
  function set(l) {
    const fresh = l.filter(r => !list.some(x => x.id === r.id)),
      changed = fresh.length || l.length !== list.length;
    list = l;
    if (fresh.length) toast(`${fresh[0].who} is asking for a table close. Answer it on the live monitor.`);
    if (changed) show();
  }
  async function load() {
    if (!db() || document.visibilityState === 'hidden') return;
    try {
      const { data, error } = await db().rpc('open_table_closes');
      if (!error && Array.isArray(data)) set(data);
    } catch (e) {} // no signal: the next try gets it
  }
  function ago(t) {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000));
    return m < 1 ? 'Asked just now' : m < 60 ? `Asked ${m} minute${m === 1 ? '' : 's'} ago` : 'Asked over an hour ago';
  }
  function cardHTML(r) {
    const cell = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`,
      off = busy === r.id ? 'disabled' : '';
    return `<article class="card tc-ask" data-tc="${esc(r.id)}"><div class="rec-top"><h3>${esc(r.who)} is asking for ${usd(r.off)} off</h3><span class="muted">${ago(r.asked_at)}</span></div>
      <dl class="tc-grid">${cell('Option', esc(r.option))}${cell('Price now', usd(r.original))}${cell('New price', usd(r.price))}${cell('The most allowed', usd(r.max))}</dl>
      <div><span class="muted">Why it’s real</span><p>${esc(r.reason)}</p></div>
      ${err[r.id] ? `<p class="tc-err" role="alert">${esc(err[r.id])}</p>` : ''}
      <div class="mon-actions"><button class="btn primary" data-act="tcyes" data-id="${esc(r.id)}" ${off}>Approve ${usd(r.price)}</button><button class="btn" data-act="tcno" data-id="${esc(r.id)}" ${off}>Keep the price</button></div></article>`;
  }
  function html() {
    if (!list.length) return '';
    return `<section class="mon-sec" id="tableAsks"><h2 class="sect">${list.length === 1 ? 'A price needs your answer' : `${list.length} prices need your answer`}</h2>${list.map(cardHTML).join('')}
      <p class="muted">The homeowner sees nothing until you answer. Your name and the time are saved with the visit.</p></section>`;
  }
  async function answer(id, yes) {
    const r = list.find(x => x.id === id);
    if (!r || busy) return;
    busy = id;
    delete err[id];
    show();
    let done = !live();
    if (live())
      try {
        const { error } = await db().rpc('answer_table_close', { p_id: id, p_approve: yes });
        done = !error;
        if (error)
          err[id] = error.code ? cap(error.message) + '.' : 'That did not save. Check the connection and try again.';
      } catch (e) {
        err[id] = 'That did not save. Check the connection and try again.';
      }
    else
      Relay.send('hh/table/answer', {
        id,
        status: yes ? 'approved' : 'denied',
        by: LEAD,
        decided_at: new Date().toISOString(),
      });
    busy = null;
    if (done) {
      list = list.filter(x => x.id !== id);
      toast(yes ? `Approved ${usd(r.price)} for ${r.who}` : `Kept the price. ${r.who} sees it now.`);
    }
    show();
  }
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  Object.assign(ACT, {
    tcyes: a => answer(a.dataset.id, true),
    tcno: a => answer(a.dataset.id, false),
  });
  if (window.Relay && Relay.on)
    Relay.on('hh/table/ask', m => {
      if (!m || !m.id || live()) return;
      set(m.gone ? list.filter(x => x.id !== m.id) : list.filter(x => x.id !== m.id).concat(m));
    });
  setInterval(load, EVERY_MS);
  document.addEventListener('visibilitychange', load);
  return { html, load };
})();
window.TABLEREQ = TABLEREQ;
