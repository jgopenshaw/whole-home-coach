/* =========================================================
   Whole-Home Coach leader console: review queue (upgrade 16, needs the backend)
   ---------------------------------------------------------
   Top of the Visits page, for pod leaders, managers and
   admins: the calls worth your time from the last day (or
   week): a safety flag first, then the lowest score, then the
   most required items missed (spare places: other calls under
   85 or with misses), and the call to praise. Plus the pod's
   checklist completion, per person. "Reviewed" once a leader
   scored the call or wrote a note on it.
   Same picks as the 6 AM email (functions/digest), which links
   straight to a call: #visit/<id>.
   ========================================================= */
const RQ = { days: 1, data: null, loaded: false, loading: false, err: '' };
async function loadQueue() {
  RQ.loading = true;
  let data = null,
    error = null;
  try {
    ({ data, error } = await Backend.db().rpc('review_queue', { p_days: RQ.days }));
  } catch (e) {
    error = e;
  }
  RQ.loading = false;
  RQ.loaded = true;
  RQ.data = error ? null : data;
  RQ.err = error ? error.message || String(error) : '';
}
function queueHTML() {
  const me = Backend.me() || {};
  if (!['lead', 'manager', 'admin'].includes(me.role) || !me.team_id) return '';
  if (!RQ.loaded && !RQ.loading)
    loadQueue().then(() => {
      if (V.view === 'visits' && !RECS.sel) renderVisits();
    });
  const q = RQ.data;
  const when = t => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const card = (
    c,
    praise
  ) => `<div class="rq-card${praise ? ' praise' : c.safety && c.safety.length ? ' safety' : ''}" data-act="recopen" data-id="${esc(c.id)}" role="button" tabindex="0">
      <div class="rq-why">${esc(c.why)}</div>
      <div><b>${esc(c.employee)}</b> <span class="muted">· ${when(c.started_at)}${c.job ? ' · job ' + esc(c.job) : ''}</span></div>
      ${c.headline ? `<div class="rq-head">${esc(c.headline)}</div>` : ''}
      <div class="rq-foot">${c.score != null ? `<span class="pill ${c.score >= 85 ? 'pass' : c.score >= 70 ? 'warn' : 'fail'}">${c.score}/100</span>` : '<span class="pill plain">Not scored</span>'}
        ${c.required ? `<span class="muted">${c.done}/${c.required} required</span>` : ''}${c.reviewed ? '<span class="pill pass">Reviewed</span>' : ''}</div></div>`;
  const span = RQ.days === 1 ? 'day' : RQ.days + ' days';
  const body = RQ.err
    ? `<div class="cue warn">${esc(RQ.err)}</div>`
    : !q
      ? `<div class="muted">${RQ.loaded ? 'No queue yet.' : 'Loading…'}</div>`
      : !q.visits
        ? `<div class="muted">No finished visits in the last ${span}.</div>`
        : `
    <div class="rq-grid">${q.review.map(c => card(c)).join('') || '<div class="muted">Nothing needs review: no safety flags, no low scores, no required items missed.</div>'}${q.praise ? card(q.praise, true) : ''}</div>
    <div class="rq-check"><b>Pod checklist completion: ${q.checklist.pct == null ? 'n/a' : q.checklist.pct + '%'}</b>${q.checklist.required ? ` <span class="muted">(${q.checklist.done} of ${q.checklist.required} required items, ${q.visits} visit${q.visits === 1 ? '' : 's'})</span>` : ''}
      <div class="rq-people">${(q.by_member || []).map(m => `<span>${esc(m.employee)} <b>${m.pct == null ? 'n/a' : m.pct + '%'}</b>${m.avg_score != null ? ` <span class="muted">· avg ${m.avg_score}</span>` : ''}</span>`).join('')}</div></div>`;
  return `<div class="card" id="reviewQueue" style="display:grid;gap:10px;margin-bottom:14px"><div class="rec-top"><h3>To review</h3>
    <div style="display:flex;gap:6px"><button class="btn small ${RQ.days === 1 ? 'primary' : ''}" data-act="rqdays" data-d="1" aria-pressed="${RQ.days === 1}">Last day</button><button class="btn small ${RQ.days === 7 ? 'primary' : ''}" data-act="rqdays" data-d="7" aria-pressed="${RQ.days === 7}">Last 7 days</button></div></div>${body}</div>`;
}
Object.assign(ACT, {
  rqdays: a => {
    RQ.days = +a.dataset.d;
    RQ.data = null;
    RQ.loaded = false;
    RQ.err = '';
    renderVisits();
  },
});
