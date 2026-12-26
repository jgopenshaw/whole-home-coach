/* =========================================================
   Leader console: know your buyer (console only)
   ---------------------------------------------------------
   - Live monitor: the buyer type the tech recorded, or Coach's
     current suggestion, on the visit (buyerChipHTML).
   - Visit page: what was recorded, what Coach suggested, the
     questions in the order asked, and the AI's second opinion
     with whether the presentation fit the buyer.
   - Process builder: add the "Know your buyer" step to any
     template (sales has it built in).
   - Scoreboard: what the company's own visits teach: close rate
     per buyer type, how often the tech kept Coach's suggestion,
     which way of presenting closes best, and which questions
     settle the read fastest (buyer_learning()). Counts only.
   ========================================================= */
const BC = { rows: {}, learn: null, learnLoaded: false };
function bcName(k) {
  return k ? (BUYER.STYLES[k] || {}).name || { ready: 'Ready buyer', disengaged: 'Disengaged buyer' }[k] || k : '';
}

/** Live monitor: the type on record, or Coach's suggestion so far (marked as such). */
function buyerChipHTML(s) {
  if (!s || !window.BUYER) return '';
  const d = s.data || {};
  if (d.f_bstyle)
    return `<span class="pill ai" title="Recorded by the tech on Know your buyer">Buyer: ${esc(qeBuyerLabel(d.f_bstyle))}${d.f_border ? ' · ' + esc(d.f_border.toLowerCase()) : ''}</span>`;
  const steps = (s.proc && s.proc.track === 'sales') || (s.steps || []).some(x => /know your buyer/i.test(x.t || ''));
  if (!steps) return '';
  const r = BUYER.read(s.tx || [], { data: d }),
    m = r.main;
  return m && m.style
    ? `<span class="pill plain" title="Coach's suggestion from the conversation so far">Coach reads: ${esc(m.style.name)} · ${m.confidence}%</span>`
    : '';
}
/** What the coach draft needs about the buyer: the tech's picks only. */
function buyerForDraft(s) {
  const d = (s && s.data) || {};
  return d.f_bstyle || d.f_border || d.f_bdetail
    ? {
        f_bstyle: d.f_bstyle || null,
        f_bbackup: d.f_bbackup || null,
        f_border: d.f_border || null,
        f_bdetail: d.f_bdetail || null,
      }
    : null;
}

/** Visit page card. The read for learning is loaded once and the card updates in place. */
function buyerVisitCardHTML(b) {
  if (!window.BUYER || !b || !b.interaction) return '';
  const id = b.interaction.id,
    chk = b.checklist || [];
  const v = k => {
    const c = chk.find(x => x.item_id === k);
    return c && typeof c.value === 'string' ? c.value : null;
  };
  const ai = (b.insights || []).find(x => x.source === 'ai' && x.kind === 'buyer_read');
  const asked = BUYER.QS.filter(q => (chk.find(x => x.item_id === q.task) || {}).value === 'done');
  if (!v('f_bstyle') && !ai && !asked.length) return '';
  if (BC.rows[id] === undefined && signedIn()) {
    BC.rows[id] = null;
    Backend.db()
      .from('buyer_reads')
      .select('*')
      .eq('interaction_id', id)
      .maybeSingle()
      .then(
        ({ data }) => {
          BC.rows[id] = data || false;
          const el = document.getElementById('buyerCard');
          if (el && el.dataset.id === id) el.outerHTML = buyerVisitCardHTML(b);
        },
        () => {
          BC.rows[id] = false;
        }
      );
  }
  const row = BC.rows[id] || null;
  const li = t => `<div class="ins-item"><span>${t}</span></div>`;
  const style = v('f_bstyle');
  const plan = style ? BUYER.plan(style, { order: v('f_border'), detail: v('f_bdetail') }) : null;
  const p = (ai && ai.payload) || null;
  const order = row && (row.question_order || []).length ? row.question_order : asked.map(q => q.id);
  return `<div class="card" id="buyerCard" data-id="${esc(id)}" style="display:grid;gap:8px;grid-column:1/-1"><h3>Know your buyer</h3>
    <div class="ins" style="gap:12px">
     <div style="display:grid;gap:4px"><span class="eyebrow">Recorded by ${esc(((b.employee || {}).name || 'the tech').split(' ')[0])}</span>
      ${li(style ? `<b>${esc(qeBuyerLabel(style))}</b>${v('f_bbackup') && v('f_bbackup') !== 'None' ? ' · backup ' + esc(qeBuyerLabel(v('f_bbackup'))) : ''}` : '<span class="muted">No buyer type recorded.</span>')}
      ${v('f_bpace') || v('f_bfocus') ? li(`Pace ${esc(v('f_bpace') || '–')} · focus ${esc(v('f_bfocus') || '–')}`) : ''}
      ${v('f_border') || v('f_bdetail') ? li(`They asked for: ${[v('f_border'), v('f_bdetail')].filter(Boolean).map(esc).join(' · ')}`) : ''}
      ${row && row.suggested_style ? li(`Coach suggested <b>${esc(bcName(row.suggested_style))}</b>${row.confidence != null ? ` (${row.confidence}% sure)` : ''}${row.confirmed_style ? (row.suggested_style === row.confirmed_style ? ' · kept' : ' · changed by the tech') : ''}`) : ''}
      <span class="eyebrow" style="margin-top:6px">Questions asked</span>
      ${order.length ? li(order.map(id => `${esc(id.toUpperCase())}${row && row.decisive_q === id ? ' <span class="pill pass">settled the read</span>' : ''}`).join(' → ')) : '<div class="muted">None recorded.</div>'}
      ${row && row.people > 1 ? li(`${row.people} people in the room, read separately`) : ''}</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">How to present to them</span>
      ${
        plan && plan.rows
          ? plan.rows
              .slice(0, 4)
              .map(([k, t]) => li(`<b>${esc(k)}:</b> ${esc(t)}`))
              .join('')
          : plan && plan.readiness
            ? li(esc(plan.readiness.do))
            : '<div class="muted">Set once a type is recorded.</div>'
      }</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">Second opinion <span class="pill ai">AI</span></span>
      ${
        p
          ? `${li(`<b>${esc(p.style === 'unclear' ? 'Not clear from the call' : qeBuyerLabel(p.style))}</b>${p.backup && p.backup !== 'none' ? ' · backup ' + esc(qeBuyerLabel(p.backup)) : ''} · pace ${esc(p.pace)} · focus ${esc(p.focus)}${p.readiness && p.readiness !== 'none' ? ' · ' + esc(p.readiness) + ' buyer' : ''}`)}
        ${p.delivery_matched != null ? li(`<span class="pill ${p.delivery_matched ? 'pass' : 'warn'}">${p.delivery_matched ? 'Presented the way they decide' : 'Presentation did not fit the buyer'}</span>`) : ''}
        ${p.note ? li(esc(p.note)) : ''}
        ${(p.evidence || []).map(e => li(`<i class="muted">"${esc(e.text)}"${e.at ? ' ' + esc(e.at) : ''}</i>`)).join('')}`
          : '<div class="muted">The AI review adds its own read after the call.</div>'
      }</div>
    </div>
    <div class="tip">Coach and the AI judge only from what was said and done in the visit, never from job, age, gender or the house. Only the delivery adapts: the recommendation, price and disclosures never change.</div></div>`;
}

/** Process builder: add the step to a template that does not have it (after the first step). */
function buyerBuilderButton(steps) {
  if (!window.BUYER || (steps || []).some(s => BUYER.isStep(s))) return '';
  return `<button class="btn small" data-act="addbuyer" title="Five discovery questions, Coach's read of how the homeowner decides, and a presentation that adapts">+ Know your buyer</button>`;
}
function buyerBuilderNote(s) {
  if (!window.BUYER || !BUYER.isStep(s)) return '';
  return `<div class="cue" style="margin-bottom:10px"><div class="cue-h"><span>Know your buyer step</span><span class="pill ai">Coach reads it</span></div>
    <div style="font-size:var(--fs-s)">Coach listens to the answers to these questions and suggests a buyer type (Get to the point, Paint the picture, Step by step, Show the work, Ready or Disengaged); the tech confirms it, and the steps after it show how to present to that buyer. Keep the item ids (k_bq1 to k_bq5, k_bc1, k_bc2, f_bstyle) so Coach and the learning still work; you can reword, reorder or add items. The order of the five questions on the iPad follows your company's results once there are 20 visits with a recorded type.</div></div>`;
}
if (typeof ACT !== 'undefined')
  ACT.addbuyer = () => {
    const s = BUYER.step();
    if (B.steps.some(x => BUYER.isStep(x))) return;
    B.steps.splice(Math.min(1, B.steps.length), 0, s);
    V.sel = s.id;
    bsave();
    renderBuilder();
    toast('Know your buyer added after the first step. Publish to send it to the iPads.');
  };

/** Scoreboard: what the company's own visits teach. */
async function loadBuyerLearning() {
  BC.learnLoaded = true;
  try {
    const { data, error } = await Backend.db().rpc('buyer_learning', { p_days: 365 });
    BC.learn = error ? { err: error.message || String(error) } : data;
  } catch (e) {
    BC.learn = { err: String((e && e.message) || e) };
  }
}
function buyerLearningHTML() {
  if (!window.BUYER || !signedIn()) return '';
  if (!BC.learnLoaded) {
    loadBuyerLearning().then(() => {
      const el = document.getElementById('buyerLearn');
      if (el) el.outerHTML = buyerLearningHTML();
    });
    return '<div class="card" id="buyerLearn" style="margin-top:14px"><h3>Know your buyer</h3><div class="muted">Loading…</div></div>';
  }
  const L = BC.learn || {};
  if (L.err)
    return `<div class="card" id="buyerLearn" style="margin-top:14px"><h3>Know your buyer</h3><div class="cue warn">${esc(L.err)}</div></div>`;
  const pct = (a, n) => (n ? Math.round((a / n) * 100) + '%' : '–');
  const styles = Object.entries(L.styles || {}).sort((a, b) => b[1].n - a[1].n);
  const ord = BUYER.order(L);
  const del = k => {
    const d = (L.delivery || {})[k] || {};
    const r = d.rec || { n: 0, sold: 0 },
      h = d.how || { n: 0, sold: 0 };
    if (r.n < 10 || h.n < 10) return `<span class="muted">Needs 10 visits each way (${r.n} / ${h.n})</span>`;
    return `Recommendation first ${pct(r.sold, r.n)} · how you got there first ${pct(h.sold, h.n)}`;
  };
  return `<div class="card" id="buyerLearn" style="margin-top:14px;display:grid;gap:10px"><div class="rec-top"><h3>Know your buyer</h3><span class="muted">Last 12 months · ${L.visits || 0} visits with a buyer type</span></div>
    ${
      !L.visits
        ? '<div class="muted">No visits with a buyer type yet. This fills in as techs use the Know your buyer step.</div>'
        : `
    <div style="overflow:auto"><table class="rtable"><thead><tr><th>Buyer type</th><th>Visits</th><th>Close rate</th><th>Coach's suggestion kept</th><th>Close rate by how they were presented</th></tr></thead><tbody>
      ${styles.map(([k, s]) => `<tr><td><b>${esc(bcName(k))}</b></td><td>${s.n}</td><td>${pct(s.sold, s.n)}</td><td>${pct(s.kept, s.n)}</td><td>${BUYER.STYLES[k] ? del(k) : '<span class="muted">–</span>'}</td></tr>`).join('')}
    </tbody></table></div>`
    }
    <div><span class="eyebrow">Question order on the iPads</span>
      <div style="margin-top:4px">${ord.order
        .map(id => {
          const q = (L.questions || {})[id] || {};
          return `<span class="pill ${ord.learned ? 'ai' : 'plain'}" title="${esc((BUYER.QS.find(x => x.id === id) || {}).text || '')}">${id.toUpperCase()}${q.asked ? ` · settled the read ${pct(q.decisive || 0, q.asked)}` : ''}</span>`;
        })
        .join(' ')}</div>
      <div class="tip" style="margin-top:4px">${(L.visits || 0) < 20 ? `The training order until there are 20 visits with a buyer type (${L.visits || 0} so far).` : ord.learned ? 'Learned from your visits: question 1 opens, then the questions that settle the read most often.' : 'Your visits confirm the training order.'} Counts only: no customer words are used.</div></div></div>`;
}
