/* =========================================================
   Whole-Home Coach leader console: coach drafts with leader
   approval (upgrade 19, needs the backend)
   ---------------------------------------------------------
   When a tech on a live phone is waiting on the leader, the
   Coach drafts an answer from the company's process and this
   leader's own past replies. Nothing goes to the tech until
   the leader taps Send, edits it first, or types their own.
   Every outcome is saved (rpc copilot_record) and shapes the
   next drafts: sent, edited, replaced (typed their own) or
   dismissed. Safety questions are never drafted. Discounts,
   prices outside the price book and promises come flagged
   "Check before sending". It writes in the leader's own
   writing style, never a voice. Hidden without the Claude key.
   Server: functions/copilot, migration 20261212000015.
   ========================================================= */
const CP = { by: {}, stats: null, statsAt: 0 };
function cpKey(techId, q) {
  return techId + '|' + (q.t || q.text);
}
function cpOpen(techId) {
  return Object.values(CP.by).find(x => x.techId === techId && x.status === 'drafted');
}
/** 0 = unchanged, 1 = rewritten (word-level edit distance). Same formula as functions/copilot/draft.ts. */
function cpEditRatio(a, b) {
  const x = (a || '').toLowerCase().split(/\s+/).filter(Boolean),
    y = (b || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!x.length && !y.length) return 0;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return +(prev[y.length] / Math.max(x.length, y.length)).toFixed(2);
}
const CP_WHO = { me: 'tech', lead: 'leader', ai: 'coach', sys: 'system' };
function cpHeard(s) {
  return (s.tx || [])
    .filter(l => !l.cue && l.text)
    .slice(-12)
    .map(l => ({
      from: ['T', 'R'].includes(l.sp) ? 'tech' : l.sp === 'L' ? 'leader' : l.sp === 'M' ? 'mic' : 'customer',
      text: l.text,
    }));
}
async function cpRequest(c, q, k) {
  const s = c.s;
  const body = {
    question: q.text,
    step: s.stepLabel || null,
    interaction_id: s.iid || null,
    track: (s.proc && s.proc.track) || null,
    tech_name: c.name,
    recent: (s.coach || []).slice(-8).map(m => ({ from: CP_WHO[m.from] || m.from, text: m.text })),
    heard: cpHeard(s),
    buyer: typeof buyerForDraft === 'function' ? buyerForDraft(s) : null, // know your buyer: the tech's picks, so the draft fits this customer
  };
  let st;
  try {
    const { data, error } = await Backend.db().functions.invoke('copilot', {
      body: Object.assign({ action: 'draft' }, body),
    });
    st = error ? { status: 'failed', err: error.message || String(error) } : data || { status: 'failed' };
  } catch (e) {
    st = { status: 'failed', err: String((e && e.message) || e) };
  }
  CP.by[k] = Object.assign({ techId: c.techId, q: q.text, text: st.draft || '' }, st);
  if (V.view === 'monitor') renderMonitor();
}
async function cpRecord(st, status, finalText) {
  st.status = 'done';
  st.sent = status;
  if (!st.id) return;
  const ratio = status === 'dismissed' ? null : cpEditRatio(st.draft, finalText);
  const { error } = await Backend.db().rpc('copilot_record', {
    p_id: st.id,
    p_status: status,
    p_final: finalText || null,
    p_edit_ratio: ratio,
  });
  if (error) console.warn('copilot_record', error.message);
  CP.statsAt = 0;
}
async function cpLoadStats() {
  CP.statsAt = Date.now();
  let data = null;
  try {
    ({ data } = await Backend.db().rpc('copilot_stats', { p_days: 30 }));
  } catch (e) {}
  CP.stats = data || null;
  if (V.view === 'monitor') renderMonitor();
}
function cpStatsLine() {
  if (Date.now() - CP.statsAt > 5 * 60e3) cpLoadStats();
  const s = CP.stats;
  if (!s || !+s.drafts) return '';
  return `<div class="tip cp-stats">Last 30 days: ${s.drafts} draft${s.drafts == 1 ? '' : 's'}, ${s.sent} sent as written, ${s.edited} edited, ${+s.replaced + +s.dismissed} not used.</div>`;
}
/** Shown inside the "waiting on your answer" banner of a live phone. */
function copilotHTML(c, q) {
  if (!q || !q.text || typeof signedIn !== 'function' || !signedIn()) return '';
  const k = cpKey(c.techId, q);
  let st = CP.by[k];
  if (!st) {
    st = CP.by[k] = { techId: c.techId, q: q.text, status: 'loading' };
    cpRequest(c, q, k);
  }
  const first = c.name.split(' ')[0];
  const wrap = h =>
    `<div class="cp" data-k="${esc(k)}"><div class="cp-h"><b>Coach draft</b><span class="pill ai">Needs your OK</span></div>${h}</div>`;
  if (st.status === 'loading')
    return wrap(`<div class="tip">Coach is drafting an answer from your process and your past replies…</div>`);
  if (st.status === 'safety')
    return wrap(`<div class="tip">Safety question: Coach does not draft these. Call ${esc(first)}.</div>`);
  if (st.status === 'off' || st.status === 'blocked') return ''; // no Claude key, or the company does not allow outside AI
  if (st.status === 'done')
    return wrap(`<div class="tip">${st.sent === 'dismissed' ? 'Draft closed.' : 'Your reply was sent.'}</div>`);
  if (st.status !== 'drafted')
    return wrap(`<div class="tip">Coach could not draft this one. Type your reply below.</div>`);
  const conf = Math.round(+st.confidence || 0);
  return wrap(`
    <textarea class="input cp-text" id="cpText" rows="3" data-k="${esc(k)}">${esc(st.text)}</textarea>
    <div class="cp-meta">${st.check_first ? '<span class="pill warn">Check before sending</span>' : ''}<span class="pill plain">${esc(st.topic || 'other')}</span><span class="pill plain">${conf}% sure you'd send it as is</span>${st.reason ? `<span class="tip">${esc(st.reason)}</span>` : ''}</div>
    <div class="cp-actions"><button class="btn small primary" data-act="cpsend" data-k="${esc(k)}">Send to ${esc(first)}</button><button class="btn small" data-act="cpdismiss" data-k="${esc(k)}">Dismiss</button>
      <span class="tip">Edit it first if you want. Coach learns from every change you make.</span></div>
    ${cpStatsLine()}`);
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'cpText' && CP.by[t.dataset.k]) CP.by[t.dataset.k].text = t.value;
});
// the leader answered another way (typed reply, quick buttons): the draft counts as replaced
function cpReplaced(techId, text) {
  const st = cpOpen(techId);
  if (st) cpRecord(st, 'replaced', text);
}
(function () {
  const monmsg = ACT.monmsg,
    rquick = ACT.rquick,
    rapprove = ACT.rapprove;
  Object.assign(ACT, {
    cpsend: a => {
      const st = CP.by[a.dataset.k];
      if (!st || st.status !== 'drafted') return;
      const text = (st.text || '').trim();
      if (!text) return toast('The reply is empty.');
      const r = REMOTE[st.techId];
      rsend(st.techId, { type: 'msg', text, cp: st.id }, 'Sent to ' + (r ? r.s.tech : 'tech'));
      cpRecord(st, text === (st.draft || '').trim() ? 'sent' : 'edited', text);
      renderMonitor();
    },
    cpdismiss: a => {
      const st = CP.by[a.dataset.k];
      if (st && st.status === 'drafted') {
        cpRecord(st, 'dismissed');
        renderMonitor();
      }
    },
    monmsg: () => {
      const id = V.mon || V.monShown || '';
      const v = (V.msgDraft || '').trim();
      if (id.startsWith('r:') && v) cpReplaced(id.slice(2), v);
      return monmsg();
    },
    rquick: a => {
      cpReplaced(a.dataset.t, a.dataset.m);
      return rquick(a);
    },
    rapprove: a => {
      cpReplaced(a.dataset.t, 'Approved ' + Math.round(+a.dataset.d * 100) + '% discount');
      return rapprove(a);
    },
  });
})();
