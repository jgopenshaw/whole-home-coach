/* =========================================================
   Field app: know your buyer on screen (field app only)
   ---------------------------------------------------------
   - On the "Know your buyer" step: Coach's read (pace, focus,
     suggested type, backup, readiness, misread warnings, each
     person in the room) and the next question to ask, in the
     company's learned order. "Use Coach's read" fills the picks;
     the tech always decides.
   - On the steps after it: how to present to this buyer (buyer.js
     plan()). Only the delivery changes.
   - Saves the read for learning (table buyer_reads): type labels,
     question ids and counts only, never what anyone said.
   ========================================================= */
const BUYERUI = (() => {
  const STATS_KEY = 'whcoach_buyerstats';
  function stats() {
    return REAL() ? Services.store.get(STATS_KEY, null) : null;
  }
  async function loadStats() {
    if (!REAL() || !Backend.db()) return;
    try {
      const { data, error } = await Backend.db().rpc('buyer_learning', { p_days: 365 });
      if (!error && data) Services.store.set(STATS_KEY, data);
    } catch (e) {}
  }
  function buyerIdx() {
    const vs = visibleSteps();
    return vs.findIndex(s => BUYER.isStep(s));
  }
  function state() {
    const r = BUYER.read(F.tx, { data: F.data });
    // a question heard in the conversation ticks its item once (marked "Heard"); the tech can untick it
    F.bAuto = F.bAuto || {};
    for (const id of r.asked) {
      if (F.bAuto[id]) continue;
      F.bAuto[id] = 1;
      const q = BUYER.QS.find(x => x.id === id) || BUYER.CHECKS.find(x => x.id === id);
      if (q && F.data[q.task] === undefined) {
        F.data[q.task] = 'done';
        F.heard[q.task] = true;
        if (q.id[0] === 'q') {
          F.bqOrder = F.bqOrder || [];
          if (!F.bqOrder.includes(q.id)) F.bqOrder.push(q.id);
        }
      }
    }
    // the question that settled the read: the last one asked when both reads first became sure
    const m = r.main;
    if (m && m.style && m.pace.sure && m.focus.sure && !F.bDecisive) {
      const o = F.bqOrder || [];
      F.bDecisive = o[o.length - 1] || null;
    }
    return r;
  }
  /** The buyer step's fields with the five questions in the company's learned order. */
  function fields(s) {
    const o = BUYER.order(stats()).order;
    const qi = id => {
      const q = BUYER.QS.find(q => q.task === id);
      return q ? o.indexOf(q.id) : -1;
    };
    const qs = s.fields.filter(f => qi(f.id) >= 0).sort((a, b) => qi(a.id) - qi(b.id));
    let k = 0;
    ['f_bstyle', 'f_bbackup'].forEach(id => {
      if (F.data[id]) F.data[id] = BUYER.label(F.data[id]); // a visit started before the plain labels
    });
    return s.fields.map(f => BUYER.fresh(qi(f.id) >= 0 ? qs[k++] : f));
  }
  // the names the transcript uses for each speaker (demo names, or Homeowner 1 and 2)
  function nameOf(p) {
    const n = typeof SPK !== 'undefined' && SPK[p.sp];
    return n && !/mic/i.test(n) ? n : p.sp === 'H2' ? 'Homeowner 2' : 'Homeowner 1';
  }
  const lvl = (a, b) => {
    const t = a + b;
    return t ? Math.round((a / t) * 100) : 50;
  };
  function meter(label, leftName, rightName, a, b, pick, sure) {
    const n = Math.round((a + b) * 10) / 10;
    return `<div class="bmeter"><div class="bm-h"><b>${label}</b><span class="muted">${pick ? esc(pick.charAt(0).toUpperCase() + pick.slice(1)) + (sure ? '' : ' (leaning)') : 'Not clear yet'} · ${n} signal${n === 1 ? '' : 's'}</span></div>
      <div class="bm-bar"><span>${leftName}</span><div class="bm-track"><i style="left:${100 - lvl(a, b)}%"></i></div><span>${rightName}</span></div></div>`;
  }
  function personHTML(p, main) {
    return `<div class="bperson">${main ? '' : `<div class="eyebrow">${esc(p.who)}</div>`}
      ${meter('Pace', 'Fast', 'Measured', p.pace.fast, p.pace.measured, p.pace.pick, p.pace.sure)}
      ${meter('Focus', 'Results', 'People', p.focus.results, p.focus.people, p.focus.pick, p.focus.sure)}
      ${
        p.style
          ? `<div class="bstyle"><span class="pill ai">Coach suggests</span> <b>${esc(p.style.name)}</b>${p.backup ? ` · backup ${esc(p.backup.name)}` : ''} <span class="muted">· ${p.confidence}% sure</span></div>`
          : `<div class="muted" style="font-size:var(--fs-s)">Not enough yet: Coach waits for two signals on pace and two on focus.</div>`
      }
      ${p.ready ? `<div class="banner pass" style="margin-top:6px"><b>${esc(p.ready.name)}.</b>&nbsp;${esc(p.ready.do)}</div>` : ''}
      ${p.disengaged ? `<div class="banner warn" style="margin-top:6px"><b>${esc(p.disengaged.name)}.</b>&nbsp;${esc(p.disengaged.do)}</div>` : ''}
      ${p.warn.map(w => `<div class="banner warn" style="margin-top:6px"><span>${esc(w.text)}</span></div>`).join('')}</div>`;
  }
  function couplesHTML(r) {
    if (!r.twoPeople) return '';
    const ps = r.people
      .filter(p => p.turns >= 2)
      .slice(0, 2)
      .map(p => Object.assign({}, p, { who: nameOf(p) }));
    const fast = ps.find(p => p.pace.pick === 'fast'),
      detail = ps.find(p => p.style && p.style.first === 'how') || ps.find(p => p.pace.pick === 'measured'),
      quiet = ps.slice().sort((a, b) => a.words - b.words)[0];
    return `<div class="bcouple"><b>Two people decide.</b> Read each one separately; never present only to the one who talks most.
      <div style="margin-top:4px">${ps.map(p => `<span class="pill plain">${esc(p.who)}: ${p.style ? esc(p.style.name) + (p.confidence < 60 ? ' (leaning)' : '') : 'not clear yet'}</span>`).join(' ')}</div>
      <ol><li>Give the short answer first${fast ? ` (${esc(fast.who)} moves faster)` : ''}.</li><li>Say “I’ll show you how I got there”${detail ? ` for ${esc(detail.who)}` : ' for the one who wants detail'}.</li><li>Ask ${quiet ? esc(quiet.who) : 'the quieter person'} directly: “What haven’t I covered that matters to you?”</li></ol></div>`;
  }
  function evidenceHTML(p) {
    if (!p || !p.evidence.length) return '';
    return `<details class="bev"><summary>What Coach heard (${p.evidence.length})</summary>${p.evidence
      .slice(-8)
      .map(e => `<div><span class="mono">${esc(e.at)}</span> <b>${esc(e.why)}</b> “${esc(e.text)}”</div>`)
      .join('')}</details>`;
  }
  /** The card on the buyer step. */
  function readCard(s) {
    const r = state(),
      m = r.main,
      st = stats(),
      ord = BUYER.order(st);
    const nx = BUYER.next(F.data, r, st);
    const want = m && m.style ? m.style.name : null;
    const cur = F.data.f_bstyle;
    const ready = m && m.ready ? m.ready.name : m && m.disengaged ? m.disengaged.name : null;
    const canUse =
      (want || ready) &&
      (cur !== (ready || want) ||
        (r.checks.order && F.data.f_border !== r.checks.order) ||
        (r.checks.detail && F.data.f_bdetail !== r.checks.detail));
    return `<div class="cue bcard"><div class="cue-h"><span>Coach’s read</span><span class="pill ai">${F.listen === 'type' || F.consent !== 'yes' ? 'From what you type' : 'From voice'}</span></div>
      ${
        nx
          ? `<div class="bnext"><div class="eyebrow">${nx.check ? 'Check the read' : 'Ask next'}${nx.again ? ' (again, in your own words)' : ''}</div><div class="bq">${esc(nx.text)}</div>
        <div class="muted" style="font-size:var(--fs-xs)">${esc(nx.why)}${ord.learned && !nx.check && !nx.again ? ' · order learned from your company’s visits' : ''}</div>
        ${nx.listen ? `<div class="blisten">${['driver', 'socializer', 'relater', 'analytical'].map(k => `<span><b>${BUYER.STYLES[k].name}</b> ${esc(nx.listen[k])}</span>`).join('')}</div>` : ''}</div>`
          : ''
      }
      ${m ? personHTML(m, true) : `<div class="muted" style="font-size:var(--fs-s)">Ask question 1, then stop talking. Coach reads pace and focus from the answers.</div>`}
      ${r.checks.order || r.checks.detail ? `<div class="bchecks"><b>They asked for:</b> ${[r.checks.order, r.checks.detail].filter(Boolean).map(esc).join(' · ')}. Their answer beats the read.</div>` : ''}
      ${
        r.people.length > 1
          ? r.people
              .slice(1)
              .filter(p => p.turns >= 2)
              .map(p => personHTML(Object.assign({}, p, { who: nameOf(p) }), false))
              .join('')
          : ''
      }
      ${couplesHTML(r)}
      ${evidenceHTML(m)}
      ${canUse ? `<button class="btn small primary" data-act="buyeruse" style="margin-top:8px">Use Coach’s read${ready ? `: ${esc(ready)}` : want ? `: ${esc(want)}` : ''}</button>` : ''}
      <div class="muted" style="font-size:var(--fs-xs);margin-top:6px">Coach uses only what is said in this visit, never job, age, gender or the house. You decide.</div></div>`;
  }
  /** The card on the steps after the buyer step: how to present to this buyer. */
  function planCard(s) {
    const style = F.data.f_bstyle;
    if (!style) return '';
    const plan = BUYER.plan(style, { order: F.data.f_border || null, detail: F.data.f_bdetail || null }, stats());
    if (!plan) return '';
    const r = state();
    if (plan.readiness)
      return `<div class="cue bcard"><div class="cue-h"><span>${esc(plan.readiness.name)}</span><span class="pill plain">Know your buyer</span></div>
      ${plan.rows.map(([k, v]) => `<div class="brow"><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}</div>`;
    const pr = typeof priorities === 'function' ? priorities() : [];
    const top = pr[0] && TOPICS[pr[0].key] ? TOPICS[pr[0].key].short.toLowerCase() : null;
    const op = BUYER.opener(plan.style.key, top);
    const backup = F.data.f_bbackup && F.data.f_bbackup !== 'None' ? F.data.f_bbackup : null;
    return `<div class="cue bcard"><div class="cue-h"><span>How to present: ${esc(plan.style.name)}${backup ? ` · backup ${esc(backup)}` : ''}</span><span class="pill plain">Know your buyer</span></div>
      ${plan.rows.map(([k, v]) => `<div class="brow"><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}
      ${op ? `<div class="bopen"><b>Try:</b> ${esc(op)}</div>` : ''}
      ${plan.notes.map(n => `<div class="bchecks">${esc(n)}</div>`).join('')}
      ${couplesHTML(r)}
      <div class="muted" style="font-size:var(--fs-xs);margin-top:6px">${esc(plan.never)}</div></div>`;
  }
  const PRESENT_KEYS = ['summary', 'bundle', 'options', 'objections', 'salesclose', 'review', 'present', 'close'];
  function cardHTML(s) {
    if (!window.BUYER || !s) return '';
    if (BUYER.isStep(s)) return readCard(s);
    const bi = buyerIdx();
    if (bi < 0 || F.idx <= bi) return '';
    return PRESENT_KEYS.includes(s.key) || s.special === 'proposal' || s.special === 'findings' ? planCard(s) : '';
  }
  /** "Use Coach's read": fills the picks from the read and the check answers. */
  function use() {
    const r = state(),
      m = r.main;
    if (!m) return;
    const rd = m.ready || m.disengaged;
    if (rd) F.data.f_bstyle = rd.name;
    else if (m.style) F.data.f_bstyle = m.style.name;
    if (m.pace.pick) F.data.f_bpace = m.pace.pick === 'fast' ? 'Fast' : 'Measured';
    if (m.focus.pick)
      F.data.f_bfocus = m.focus.pick === 'mixed' ? 'Mixed' : m.focus.pick === 'results' ? 'Results' : 'People';
    if (m.backup && !rd) F.data.f_bbackup = m.backup.name;
    if (r.checks.order) F.data.f_border = r.checks.order;
    if (r.checks.detail) F.data.f_bdetail = r.checks.detail;
    F.bSuggested = rd ? rd.key : m.style ? m.style.key : null;
    F.bConf = m.confidence;
    toast('Coach’s read filled in. Change anything that does not fit.');
  }
  /** Remembers the order the questions were asked in (for learning which questions settle the read fastest). */
  function onTask(fid) {
    const q = BUYER.QS.find(q => q.task === fid);
    if (!q) return;
    F.bqOrder = F.bqOrder || [];
    if (F.data[fid] === 'done') {
      if (!F.bqOrder.includes(q.id)) F.bqOrder.push(q.id);
    } else F.bqOrder = F.bqOrder.filter(x => x !== q.id);
  }
  /** The row saved for learning: labels, question ids and counts only. */
  function row(iid) {
    if (!F.data.f_bstyle && !(F.bqOrder || []).length) return null;
    const r = state(),
      m = r.main;
    const key = n => (n ? BUYER.keyOf(n) : null);
    return {
      interaction_id: iid,
      suggested_style:
        F.bSuggested || (m && (m.ready || m.disengaged || m.style) ? (m.ready || m.disengaged || m.style).key : null),
      confirmed_style: key(F.data.f_bstyle),
      backup_style: key(F.data.f_bbackup),
      confidence: F.bConf != null ? F.bConf : m ? m.confidence : null,
      // pace: fast, measured or "not" (not sure yet); focus: results, people, mixed or "not"
      pace: F.data.f_bpace ? String(F.data.f_bpace).toLowerCase().replace(/ .*/, '') : null,
      focus: F.data.f_bfocus ? String(F.data.f_bfocus).toLowerCase().replace(/ .*/, '') : null,
      delivery_first:
        F.data.f_border === 'Recommendation first' ? 'rec' : F.data.f_border === 'How I got there first' ? 'how' : null,
      detail: F.data.f_bdetail === 'Short version' ? 'short' : F.data.f_bdetail === 'All of it' ? 'full' : null,
      question_order: (F.bqOrder || []).slice(0, 5),
      decisive_q: F.bDecisive || null,
      signals: m ? Math.round(m.pace.fast + m.pace.measured + m.focus.results + m.focus.people) : 0,
      people: r.people.filter(p => p.turns >= 2).length || (m ? 1 : 0),
    };
  }
  function capture(iid) {
    const x = row(iid);
    if (!x) return;
    const k = JSON.stringify(x);
    if (F.vs && F.vs.buyer === k) return;
    if (F.vs) F.vs.buyer = k;
    Backend.put('buyer_reads', [x], 'interaction_id');
  }
  return { cardHTML, fields, use, onTask, capture, loadStats, stats, state, row };
})();
ACT.buyeruse = () => {
  BUYERUI.use();
  renderField._keep = true;
  renderField();
};
window.BUYERUI = BUYERUI;
