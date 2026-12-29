/* =========================================================
   Whole-Home Coach leader console: pilot scoreboard (upgrade 18, needs the backend)
   ---------------------------------------------------------
   Baseline vs. pilot, week by week: close rate on
   opportunity calls, average ticket, checklist completion,
   calls coached. The proof for the paid rollout. It is behind
   "Results"; the Scoreboard opens on js/measures.js.
   Baseline = the company's own pre-pilot numbers, entered by
   a manager or admin. Nothing is assumed: until entered, the
   baseline column says so. Definitions: migration
   20261212000014_pilot_scoreboard.sql.
   ========================================================= */
const SB = { weeks: 8, team: '', data: null, loaded: false, loading: false, err: '', edit: false, msg: '' };
async function loadScoreboard() {
  SB.loading = true;
  let data = null,
    error = null;
  try {
    ({ data, error } = await Backend.db().rpc('pilot_scoreboard', { p_weeks: SB.weeks, p_team: SB.team || null }));
  } catch (e) {
    error = e;
  }
  SB.loading = false;
  SB.loaded = true;
  SB.data = error ? null : data;
  SB.err = error ? error.message || String(error) : '';
}
const SB_METRICS = [
  {
    k: 'close_rate',
    b: 'close_rate',
    name: 'Close rate on opportunity calls',
    fmt: v => v + '%',
    unit: ' pts',
    help: 'Sold ÷ opportunity calls: sales consultations, and technician visits where heating and cooling or the water heater is 10+ years old, the panel 25+, or a replacement was shown',
  },
  {
    k: 'avg_ticket',
    b: 'avg_ticket',
    name: 'Average ticket',
    fmt: v => '$' + Math.round(v).toLocaleString(),
    money: true,
    help: 'Average sold amount of sold visits',
  },
  {
    k: 'checklist_pct',
    b: 'checklist_pct',
    name: 'Checklist completion',
    fmt: v => v + '%',
    unit: ' pts',
    help: 'Required items done ÷ required',
  },
  {
    k: 'discovery_avg',
    b: null,
    name: 'Discovery score',
    fmt: v => v + '/100',
    unit: ' pts',
    noBase: true,
    help: 'Average discovery score of visits where questions were asked: open questions, must-asks, depth on the ladder, openings followed, recap and #1 priority, habits',
  },
  {
    k: 'calls_coached',
    b: 'calls_coached_per_week',
    name: 'Calls coached',
    fmt: v => String(v),
    perWeek: true,
    help: 'Visits with a live leader message or guide-back, a leader score, or a leader note',
  },
];
function renderScoreboard() {
  if (SB.tab !== 'results') return VISITNUM.render(); // how visits are run comes first (js/measures.js)
  if (!signedIn()) {
    $('#app').innerHTML = `<div class="tp">${VISITNUM.tabsHTML()}${notLive('Pilot scoreboard')}</div>`;
    return;
  }
  if (!['lead', 'manager', 'admin', 'analyst'].includes((Backend.me() || {}).role)) {
    $('#app').innerHTML =
      `<div class="card" id="sbNotYou"><h3>Pilot scoreboard</h3><div class="muted">The scoreboard is for pod leaders, managers and admins. Your own calls are on your phone under My calls.</div></div>`;
    return;
  }
  if (!RECS.team && !SB.teamAsked) {
    SB.teamAsked = true;
    loadTeam(true).then(() => {
      if (V.view === 'scoreboard') renderScoreboard();
    });
  }
  if (!SB.loaded && !SB.loading)
    loadScoreboard().then(() => {
      if (V.view === 'scoreboard') renderScoreboard();
    });
  const me = Backend.me() || {};
  const boss = ['manager', 'admin'].includes(me.role);
  const d = SB.data,
    base = (d && d.baseline) || {},
    tot = (d && d.pilot_total) || {};
  const weeks = (d && d.weeks) || [];
  const done = weeks.filter(w => !w.current && w.visits);
  const perWeek = done.length
    ? Math.round((done.reduce((t, w) => t + w.calls_coached, 0) / done.length) * 10) / 10
    : null;
  const tile = m => {
    const bv = m.b ? base[m.b] : null,
      pv = m.perWeek ? perWeek : tot[m.k];
    const diff = bv != null && pv != null ? pv - bv : null;
    const dtxt =
      diff == null
        ? ''
        : `${diff > 0 ? '▲' : diff < 0 ? '▼' : '='} ${m.money ? '$' + Math.abs(Math.round(diff)).toLocaleString() : Math.abs(Math.round(diff * 10) / 10) + (m.unit || '')} vs. baseline`;
    return `<div class="card sb-tile"><div class="sb-name">${m.name}</div>
      <div class="sb-hero">${pv == null ? '–' : m.fmt(pv)}${m.perWeek ? '<small> / week</small>' : ''}</div>
      <div class="sb-sub">Pilot to date${m.perWeek ? ' (full weeks)' : ''}</div>
      <div class="sb-base">${m.noBase ? `<span class="muted">New with the Question Engine${tot.discovery_calls ? ` · ${tot.discovery_calls} calls` : ''}</span>` : bv == null ? '<span class="muted">Baseline: not entered yet</span>' : `Baseline: <b>${m.fmt(bv)}${m.perWeek ? ' / week' : ''}</b>`}</div>
      ${dtxt ? `<div class="sb-diff">${dtxt}</div>` : ''}<div class="tip">${m.help}</div></div>`;
  };
  const cell = (v, f) => (v == null ? '<span class="muted">–</span>' : f(v));
  const teams = (RECS.team && RECS.team.teams) || [];
  $('#app').innerHTML =
    `${VISITNUM.tabsHTML()}<div class="rec-top" style="margin:14px 0"><div><span class="eyebrow">${esc((me.tenant && me.tenant.name) || '')}${d && d.pilot_start ? ' · pilot since ' + esc(new Date(d.pilot_start + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })) : ''}</span><h2 style="font-size:var(--fs-3xl)">Pilot scoreboard</h2></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${me.role !== 'lead' && teams.length ? `<select class="input" id="sbTeam" style="max-width:200px"><option value="">Whole company</option>${teams.map(t => `<option value="${t.id}" ${SB.team === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
      <select class="input" id="sbWeeks" style="max-width:150px">${[4, 8, 12, 26].map(n => `<option value="${n}" ${SB.weeks === n ? 'selected' : ''}>Last ${n} weeks</option>`).join('')}</select>
      <button class="btn" data-act="sbreload">Refresh</button>${boss ? `<button class="btn" data-act="sbedit">${SB.edit ? 'Close' : 'Enter baseline'}</button>` : ''}</div></div>
    ${SB.err ? `<div class="cue warn">${esc(SB.err)}</div>` : ''}
    ${SB.edit ? baselineForm(base, d) : ''}
    ${
      !d
        ? '<div class="card"><div class="muted">Loading…</div></div>'
        : `
    ${Object.keys(base).filter(k => SB_METRICS.some(m => m.b === k)).length ? '' : `<div class="cue">No baseline yet. ${boss ? "Enter the company's numbers from before the pilot (for example the same months last year, from your field service system's sales report) with <b>Enter baseline</b>." : "A manager or admin enters the company's pre-pilot numbers."} Until then the pilot numbers show alone, with nothing assumed.</div>`}
    <div class="sb-tiles">${SB_METRICS.map(tile).join('')}</div>
    <div class="card" style="padding:0;overflow:auto;margin-top:14px"><table class="rtable"><thead><tr><th>Week of</th><th>Visits</th><th>Opportunity calls</th><th>Close rate</th><th>Average ticket</th><th>Checklist completion</th><th>Discovery</th><th>Calls coached</th></tr></thead><tbody>
      ${base && Object.keys(base).length ? `<tr class="sb-baserow"><td><b>Baseline</b>${base.period ? ` <span class="muted">${esc(base.period)}</span>` : ''}</td><td></td><td></td><td>${cell(base.close_rate, v => v + '%')}</td><td>${cell(base.avg_ticket, v => '$' + Math.round(v).toLocaleString())}</td><td>${cell(base.checklist_pct, v => v + '%')}</td><td></td><td>${cell(base.calls_coached_per_week, v => v + ' / week')}</td></tr>` : ''}
      ${weeks
        .slice()
        .reverse()
        .map(
          w => `<tr><td>${esc(new Date(w.week_of + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' }))}${w.current ? ' <span class="pill plain">so far</span>' : ''}</td><td>${w.visits}</td><td>${w.opportunity_calls}</td>
        <td>${cell(w.close_rate, v => `${v}% <span class="muted">(${w.sold}/${w.opportunity_calls})</span>`)}</td><td>${cell(w.avg_ticket, v => '$' + Math.round(v).toLocaleString() + ` <span class="muted">(${w.tickets})</span>`)}</td>
        <td>${cell(w.checklist_pct, v => v + '%')}</td><td>${cell(w.discovery_avg, v => `${v} <span class="muted">(${w.discovery_calls})</span>`)}</td><td>${w.calls_coached}</td></tr>`
        )
        .join('')}
    </tbody></table></div>
    ${base.source ? `<div class="tip" style="margin-top:8px">Baseline source: ${esc(base.source)}${base.updated_by ? ' · entered by ' + esc(base.updated_by) : ''}</div>` : ''}
    ${typeof buyerLearningHTML === 'function' ? buyerLearningHTML() : ''}`
    }`;
}
function baselineForm(b, d) {
  const f = (id, label, v, ph) =>
    `<label class="lbl"><span>${label}</span><input class="input" id="${id}" value="${v == null ? '' : esc(String(v))}" placeholder="${ph}"></label>`;
  return `<div class="card" style="display:grid;gap:10px;margin-bottom:14px"><h3>Baseline from before the pilot</h3>
    <div class="tip">The company's own numbers for a period before the pilot, ideally the same months a year earlier so the season matches. Leave a box empty if you don't have that number: it stays blank, never estimated.</div>
    <div class="sb-form">${f('sbClose', 'Close rate on opportunity calls (%)', b.close_rate, 'e.g. 38')}${f('sbTicket', 'Average ticket ($)', b.avg_ticket, 'e.g. 4100')}${f('sbCheck', 'Checklist completion (%)', b.checklist_pct, 'if known')}${f('sbCoached', 'Calls coached per week', b.calls_coached_per_week, 'if known')}
      ${f('sbPeriod', 'Period', b.period, 'e.g. Jan-Mar 2026')}${f('sbSource', 'Source', b.source, 'e.g. field service system sales report')}
      <label class="lbl"><span>Pilot start date</span><input class="input" id="sbStart" type="date" value="${esc((d && d.pilot_start) || '')}"></label></div>
    <div style="display:flex;gap:8px;align-items:center"><button class="btn primary" data-act="sbsave">Save baseline</button>${SB.msg ? `<span class="tip">${esc(SB.msg)}</span>` : ''}</div></div>`;
}
Object.assign(ACT, {
  sbreload: () => {
    SB.loaded = false;
    SB.data = null;
    if (typeof BC !== 'undefined') BC.learnLoaded = false;
    renderScoreboard();
  },
  sbedit: () => {
    SB.edit = !SB.edit;
    SB.msg = '';
    renderScoreboard();
  },
  sbsave: async () => {
    const num = id => {
      const v = ($('#' + id).value || '').replace(/[$,%\s]/g, '');
      return v === '' || isNaN(+v) ? undefined : +v;
    };
    const txt = id => ($('#' + id).value || '').trim() || undefined;
    const b = {
      close_rate: num('sbClose'),
      avg_ticket: num('sbTicket'),
      checklist_pct: num('sbCheck'),
      calls_coached_per_week: num('sbCoached'),
      period: txt('sbPeriod'),
      source: txt('sbSource'),
    };
    const { error } = await Backend.db().rpc('set_pilot_baseline', {
      p_baseline: JSON.parse(JSON.stringify(b)),
      p_start: $('#sbStart').value || null,
    });
    SB.msg = error ? 'Not saved: ' + error.message : 'Saved.';
    if (!error) {
      SB.loaded = false;
      SB.data = null;
    }
    renderScoreboard();
  },
});
document.addEventListener('change', e => {
  if (e.target.id === 'sbWeeks') {
    SB.weeks = +e.target.value;
    SB.loaded = false;
    SB.data = null;
    renderScoreboard();
  }
  if (e.target.id === 'sbTeam') {
    SB.team = e.target.value;
    SB.loaded = false;
    SB.data = null;
    renderScoreboard();
  }
});
