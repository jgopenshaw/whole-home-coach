/* =========================================================
   Dashboards (sample data, fictional names)
   ========================================================= */
const D = {
  sub: 'overview',
  pod: 'All 3',
  dates: 'Last 90 days',
  vs: 'Prior 90 days',
  job: 'All types',
  src: 'All',
  rep: 'Dana Ruiz',
  rankBy: 'rev',
  obj: 'Price is too high',
  promoted: {},
  queue: null,
  aud: {},
  drill: null,
  selW: 'w1',
  board: null,
  alertOn: true,
  alertThr: 55,
  view: 'Pod North standup',
};
const DSUBS = [
  ['overview', 'Overview'],
  ['process', 'Process'],
  ['objections', 'Objections'],
  ['reps', 'Reps & coaching'],
  ['ai', 'AI coach'],
  ['followup', 'Follow-up'],
  ['builder', 'Builder'],
];
const WK = ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4', 'Wk 5', 'Wk 6', 'Wk 7', 'Wk 8', 'Wk 9', 'Wk 10', 'Wk 11', 'Wk 12'];
const PODS = [
  {
    pod: 'North',
    lead: 'T. Alvarez',
    appts: 452,
    close: 41.2,
    ticket: 5020,
    rev: 2070,
    steps: 94,
    ai: 88,
    coach: 31,
    color: 'var(--accent)',
    w: [35, 36, 34, 37, 38, 37, 39, 40, 39, 41, 40, 41],
  },
  {
    pod: 'South',
    lead: 'R. Chen',
    appts: 431,
    close: 42.9,
    ticket: 4940,
    rev: 2120,
    steps: 95,
    ai: 86,
    coach: 27,
    color: 'var(--pass)',
    w: [30, 31, 30, 32, 31, 33, 37, 39, 40, 41, 42, 43],
  },
  {
    pod: 'East',
    lead: 'K. Brooks',
    appts: 401,
    close: 29.4,
    ticket: 4610,
    rev: 1360,
    steps: 83,
    ai: 77,
    coach: 12,
    color: 'var(--warn)',
    w: [34, 33, 34, 33, 32, 31, 30, 31, 30, 29, 30, 29],
  },
];
const fmt$ = n => '$' + Math.round(n).toLocaleString('en-US');
function spark(a, color, w = 120, h = 28) {
  const mn = Math.min(...a),
    mx = Math.max(...a),
    r = mx - mn || 1;
  const pts = a
    .map((v, i) => `${((i / (a.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - mn) / r) * (h - 6)).toFixed(1)}`)
    .join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color || 'var(--accent)'}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
function kpi(label, val, delta, dir, sp, drill) {
  const inner = `<span>${label}</span><b>${val}</b><em class="${dir || 'flat'}">${delta || ''}</em>${sp ? spark(sp) : ''}`;
  return drill
    ? `<button class="kpi" data-act="drill" data-d="${esc(drill)}">${inner}</button>`
    : `<div class="kpi">${inner}</div>`;
}
function lineChart(series, { min, max, ticks, markers = [], labels = WK, h = 250, fmt = v => v + '%', dots = [] }) {
  const W = 640,
    L = 40,
    R = 100,
    T = 14,
    B = 26,
    iw = W - L - R,
    ih = h - T - B,
    n = labels.length;
  const x = i => L + (i / (n - 1)) * iw,
    y = v => T + (1 - (v - min) / (max - min)) * ih;
  let g = ticks
    .map(
      t =>
        `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`
    )
    .join('');
  g += labels
    .map((l, i) => (i % 2 === 0 ? `<text class="ax" x="${x(i)}" y="${h - 6}" text-anchor="middle">${l}</text>` : ''))
    .join('');
  g += markers
    .map(
      m =>
        `<line x1="${x(m.at)}" x2="${x(m.at)}" y1="${T}" y2="${T + ih}" stroke="${m.color}" stroke-dasharray="4 4" stroke-width="1.5"/><text x="${x(m.at) + 5}" y="${m.y || T + 12}" style="fill:${m.color};font-size:var(--fs-xs);font-weight:600;font-family:var(--f-ui)">${esc(m.label)}</text>`
    )
    .join('');
  g += series
    .map(
      s =>
        `<polyline points="${s.d.map((v, i) => x(i) + ',' + y(v)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="${s.dim ? 1.5 : 2.5}" ${s.dash ? 'stroke-dasharray="6 5"' : ''} opacity="${s.dim ? 0.35 : 1}" stroke-linejoin="round"/>` +
        (s.label
          ? `<text x="${x(n - 1) + 6}" y="${y(s.d[n - 1]) + 4}" style="fill:${s.color};font-size:var(--fs-xs);font-weight:700;font-family:var(--f-ui)" opacity="${s.dim ? 0.5 : 1}">${esc(s.label)}</text>`
          : '')
    )
    .join('');
  g += dots
    .map(
      d =>
        `<circle cx="${x(d.i)}" cy="${y(d.v)}" r="6" style="fill:var(--ai)"><title>${esc(d.t || '')}</title></circle>`
    )
    .join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${h}" role="img">${g}</svg></div>`;
}
function hbRow(label, pct, val, color, extra, act) {
  return `<span>${act ? `<button class="link" ${act}>${esc(label)}</button>` : esc(label)}</span><div class="track"><i style="width:${Math.max(2, Math.min(100, pct))}%;background:${color || 'var(--accent)'}"></i>${extra || ''}</div><span class="val">${val}</span>`;
}
function dchip(k, label) {
  return `<button class="fchip" data-act="dcycle" data-k="${k}">${label} <b>${esc(D[k])}</b></button>`;
}
const CYCLE = {
  pod: ['All 3', 'North', 'South', 'East'],
  dates: ['Last 90 days', 'Last 30 days', 'Last 12 months'],
  vs: ['Prior 90 days', 'Same period last year'],
  job: ['All types', 'Tune-up visits', 'Replacement quotes'],
  src: ['All', '$79 tune-up', 'Google', 'Referral'],
};

/* ---------- drill-down ---------- */
const NAMES = ['Avery K.', 'Sam P.', 'Dana R.', 'Lee M.', 'Chris B.', 'Jo O.'];
const JOBS = ['Tune-up', 'Replacement quote', 'Repair, 18-yr furnace', 'Tune-up, gas furnace', 'AC no-cool'];
const QUOTES = [
  "That's a lot all at once…",
  "We'll think about it",
  'Just the repair today',
  'Can you do any better on price?',
  'The upstairs is miserable',
  'How long will this one last?',
  'My husband needs to see this',
];
function drillCalls(seed) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const out = [];
  for (let i = 0; i < 6; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    out.push({
      date: 'Nov ' + (29 - i * 2 - (h % 2)),
      tech: NAMES[h % 6],
      job: JOBS[(h >> 3) % 5],
      won: (h >> 5) % 3 === 0,
      t: `${20 + ((h >> 7) % 40)}:${String((h >> 9) % 60).padStart(2, '0')}`,
      q: QUOTES[(h >> 11) % 7],
      ticket: 2400 + ((h >> 4) % 7000),
    });
  }
  return out;
}
function drawerHTML() {
  if (!D.drill) return '';
  const calls = drillCalls(D.drill);
  return `<div class="dscrim" data-act="undrill"></div><aside class="drawer" role="dialog" aria-label="Calls behind this number"><div class="drawer-h"><div style="flex:1"><span class="eyebrow">Drill-down · sample calls</span><h3>${esc(D.drill)}</h3></div><button class="iconbtn" data-act="undrill" aria-label="Close">✕</button></div>
  <div class="drawer-b"><div class="tip">Showing 6 of the calls behind this number. Each opens at the moment in the transcript.</div>${calls.map(c => `<div class="dcall"><div style="display:flex;justify-content:space-between;gap:8px"><b>${c.date} · ${esc(c.tech)}</b><span class="pill ${c.won ? 'pass' : 'fail'}">${c.won ? 'Won ' + fmt$(c.ticket) : 'Lost'}</span></div><div class="muted">${esc(c.job)}</div><div><span class="mono muted">${c.t}</span> <q>${esc(c.q)}</q></div><div><button class="btn small ghost" data-act="playm" data-t="${c.t}" style="padding-left:0">Play moment ▸</button></div></div>`).join('')}</div></aside>`;
}

/* ---------- screens ---------- */
function dOverview() {
  const sel = D.pod === 'All 3' ? null : PODS.find(p => p.pod === D.pod);
  const comp = WK.map((_, i) => +(PODS.reduce((t, p) => t + p.w[i], 0) / 3).toFixed(1));
  const k = sel
    ? {
        close: sel.close + '%',
        ticket: fmt$(sel.ticket),
        rev: fmt$(sel.rev),
        steps: sel.steps + '%',
        ai: sel.ai + '%',
        calls: sel.appts,
      }
    : { close: '38.4%', ticket: '$4,870', rev: '$1,870', steps: '91%', ai: '84%', calls: '1,284' };
  const series = PODS.map(p => ({
    d: p.w,
    color: p.color,
    label: p.pod + ' ' + p.w[11] + '%',
    dim: sel && sel !== p,
  })).concat([{ d: comp, color: 'var(--ink)', dash: true, dim: !!sel }]);
  // The overview stays quiet: one line on what moved, one control that opens the filters.
  const scope = `${D.dates} · ${D.pod === 'All 3' ? 'All pods' : 'Pod ' + D.pod}`;
  const headline = sel
    ? `Pod ${sel.pod}: close rate ${sel.close}%, average ticket ${fmt$(sel.ticket)}.`
    : 'Close rate is up 4.1 points. Pod South drove most of it.';
  return `<div class="dhead calm"><div><h2>Company overview</h2><p class="dlead">${headline}</p></div><button class="fsum" data-act="dfilters" aria-expanded="${D.showFilters ? 'true' : 'false'}">${esc(scope)} <span aria-hidden="true">▾</span></button></div>
  ${D.showFilters ? `<div class="chipsbar dfilters"><button class="fchip" data-act="dsave">Saved view <b>Owner weekly</b></button>${dchip('dates', 'Dates')}${dchip('vs', 'vs')}${dchip('pod', 'Pod')}${dchip('job', 'Job')}${dchip('src', 'Lead source')}<button class="fchip add" data-act="dtoast" data-m="Pick any field to filter by (sample)">+ Filter</button></div>` : ''}
  <div class="kpis">${kpi('Close rate', k.close, '+4.1 pts', 'up', [33, 34, 33, 35, 35, 36, 36, 37, 37, 38, 38, 38.4], 'Close rate · ' + D.pod)}${kpi('Avg ticket', k.ticket, '+$310', 'up', [4.5, 4.6, 4.55, 4.7, 4.65, 4.8, 4.75, 4.85, 4.8, 4.9, 4.85, 4.87], 'Avg ticket · ' + D.pod)}${kpi('Revenue / appointment', k.rev, '+$260', 'up', [1.6, 1.6, 1.65, 1.7, 1.68, 1.75, 1.8, 1.78, 1.82, 1.85, 1.86, 1.87], 'Revenue per appointment')}${kpi('Process steps completed', k.steps, '+6 pts', 'up', [85, 86, 86, 87, 88, 88, 89, 90, 90, 91, 91, 91], 'Steps completed')}</div>
  <div class="dgrid">
   <div class="panel c8"><h3>Close rate by pod, weekly</h3><div class="sub">Dashed line is the company. Flags mark process and coaching changes so you can see what moved the number.</div>
    ${lineChart(series, {
      min: 25,
      max: 45,
      ticks: [25, 30, 35, 40, 45],
      markers: [
        { at: 4.5, label: 'Options step required', color: 'var(--ai)' },
        { at: 8, label: 'Discount coaching, Pod East', color: 'var(--warn)', y: 30 },
      ],
    })}
    <div class="legend">${PODS.map(p => `<span><i style="background:${p.color}"></i>Pod ${p.pod}</span>`).join('')}<span><i style="background:var(--ink)"></i>Company</span></div></div>
   <div class="panel c4 aibox"><h3>What changed, and why</h3><div class="sub">Coach reads every call and explains the biggest movers.</div><div style="display:grid;gap:10px">
    <div class="aicard"><b>Pod South close rate up 9 pts</b><span>Since step 6 "Present 3 options" became required, South presents all three on 92% of calls (was 61%).</span><button class="link" style="justify-self:start;color:var(--accent)" data-act="drill" data-d="Pod South calls with 3 options presented">See 14 calls →</button></div>
    <div class="aicard"><b>Average ticket down $420 in Pod East</b><span>Techs offered the 5% discount before the customer objected on 38% of calls.</span><button class="link" style="justify-self:start;color:var(--accent)" data-act="dsub" data-s="reps">Open coaching →</button></div>
    <div class="aicard"><b>"Need to talk to spouse" up 2×</b><span>Mostly weekday 2 to 4 PM appointments when one homeowner is present.</span><button class="link" style="justify-self:start;color:var(--accent)" data-act="dtoast" data-m="Scheduling rule suggested to dispatch: book both decision makers (sample)">Suggest scheduling rule →</button></div></div></div>
   <div class="panel c12"><h3>Pods side by side</h3><div class="sub">Click any number to see the calls behind it.</div><div class="tbl-wrap"><table class="dtable"><thead><tr><th>Pod</th><th>Pod leader</th><th style="text-align:right">Appointments</th><th style="text-align:right">Close rate</th><th style="text-align:right">Avg ticket</th><th style="text-align:right">Revenue / appt</th><th style="text-align:right">Steps done</th><th style="text-align:right">AI accepted</th><th style="text-align:right">Coaching</th><th>12-week trend</th></tr></thead><tbody>
    ${PODS.map(
      p =>
        `<tr class="${sel === p ? 'hl' : ''}"><td><b>Pod ${p.pod}</b></td><td>${p.lead}</td>${[
          [p.appts, 'Appointments'],
          [p.close + '%', 'Close rate'],
          [fmt$(p.ticket), 'Avg ticket'],
          [fmt$(p.rev), 'Revenue / appt'],
          [p.steps + '%', 'Steps done'],
          [p.ai + '%', 'AI accepted'],
          [p.coach, 'Coaching sessions'],
        ]
          .map(
            c =>
              `<td class="n"><button class="link" data-act="drill" data-d="Pod ${p.pod} · ${c[1]}">${c[0]}</button></td>`
          )
          .join('')}<td>${spark(p.w, p.pod === 'East' ? 'var(--fail)' : p.color, 110, 26)}</td></tr>`
    ).join('')}</tbody></table></div></div>
  </div>`;
}
const STEPS2 = [
  ['Greet and set the agenda', 99, null],
  ['Discovery questions', 94, [40.1, 16]],
  ['Home walkthrough', 88, [39.8, 26.2]],
  ['Tune-up checks (32 items)', 92, [39, 31.5]],
  ['Review findings with customer', 76, [45.3, 18.9]],
  ['Present 3 options', 71, [47.6, 17.2]],
  ['Financing offered', 58, [49.2, 24.4]],
  ['Ask for the decision', 83, [42.7, 9.8]],
  ['Book follow-up if no', 64, null],
];
const HEAT = {
  cols: ['Discov.', 'Walk.', 'Findings', '3 options', 'Financing', 'Follow-up'],
  rows: [
    ['Sam P.', 2, 8, 12, 9, 20, 25],
    ['Dana R.', 4, 10, 18, 22, 35, 31],
    ['Lee M.', 6, 15, 26, 30, 44, 40],
    ['Chris B.', 5, 9, 20, 35, 48, 38],
    ['Avery K.', 12, 20, 41, 52, 71, 60],
    ['Jo O.', 3, 7, 15, 18, 30, 28],
  ],
};
function dProcess() {
  const col = v => (v >= 85 ? 'var(--accent)' : v >= 70 ? 'var(--warn)' : 'var(--fail)');
  return `<div class="dhead"><h2>Sales process: which steps win jobs</h2><div class="chipsbar"><button class="fchip" data-act="view" data-v="builder">Process <b>Residential HVAC v4</b></button>${dchip('dates', 'Dates')}${dchip('pod', 'Pod')}${dchip('job', 'Job')}</div></div>
  <div class="dgrid">
   <div class="panel c7"><h3>Step completion and its effect on closing</h3><div class="sub">Bar: how often the step was done. Right: close rate when done vs skipped. The lift shows which steps matter most.</div>
    <div class="tbl-wrap"><table class="dtable"><thead><tr><th>Step</th><th>Completed</th><th></th><th style="text-align:right">Close: done · skipped</th><th style="text-align:right">Lift</th></tr></thead><tbody>
    ${STEPS2.map((s, i) => `<tr class="click" data-act="drill" data-d="Calls that skipped: ${esc(s[0])}"><td>${i + 1} ${esc(s[0])}</td><td style="width:22%"><div class="track"><i style="width:${s[1]}%;background:${col(s[1])}"></i></div></td><td class="n">${s[1]}%</td><td class="n">${s[2] ? s[2][0] + '% · ' + s[2][1] + '%' : '<span class="muted">not tracked</span>'}</td><td class="n" style="color:var(--pass);font-weight:700">${s[2] ? '+' + Math.round(s[2][0] - s[2][1]) + ' pts' : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="callout"><b>Biggest opportunity:</b> financing is offered on only 58% of calls but adds 25 points to the close rate when it is. <button class="link" data-act="dsub" data-s="builder" style="color:var(--accent)">Set an alert →</button></div></div>
   <div class="panel c5"><h3>Missed steps by tech</h3><div class="sub">% of calls where the step was skipped. Click a cell for the calls; the darkest cells are this week's coaching list.</div>
    <div class="tbl-wrap"><table class="dtable heat"><thead><tr><th></th>${HEAT.cols.map(c => `<th style="text-align:center">${c}</th>`).join('')}</tr></thead><tbody>
    ${HEAT.rows
      .map(
        r =>
          `<tr><td>${r[0]}</td>${r
            .slice(1)
            .map(
              (v, j) =>
                `<td class="h" data-act="drill" data-d="${esc(r[0])} skipped ${HEAT.cols[j]}" style="background:color-mix(in srgb,var(--fail) ${Math.round(8 + v * 1.1)}%,var(--surface));color:${v > 45 ? 'var(--surface)' : 'var(--ink)'}">${v}%</td>`
            )
            .join('')}</tr>`
      )
      .join('')}</tbody></table></div></div>
   <div class="panel c6"><h3>Time in each step</h3><div class="sub">Median minutes, won vs lost calls</div><div class="hb">
    ${[
      ['Discovery', 9, 5],
      ['Walkthrough', 14, 11],
      ['Findings review', 8, 3],
      ['Options', 12, 9],
      ['Decision', 6, 4],
    ]
      .map(
        r =>
          hbRow(r[0] + ' · won', (r[1] / 15) * 100, r[1] + 'm', 'var(--pass)') +
          hbRow(r[0] + ' · lost', (r[2] / 15) * 100, r[2] + 'm', 'color-mix(in srgb,var(--muted) 55%,var(--surface))')
      )
      .join('')}</div>
    <div class="legend"><span><i style="background:var(--pass)"></i>Won</span><span><i style="background:var(--muted)"></i>Lost</span></div></div>
   <div class="panel c6"><h3>Process v3 vs v4</h3><div class="sub">Before and after the pod leader's edit on Oct 6</div>
    <table class="dtable"><thead><tr><th></th><th style="text-align:right">v3</th><th style="text-align:right">v4</th></tr></thead><tbody>
    <tr><td>Close rate</td><td class="n">33.1%</td><td class="n up"><b>38.9%</b></td></tr><tr><td>Avg ticket</td><td class="n">$4,410</td><td class="n up"><b>$4,960</b></td></tr><tr><td>Call length</td><td class="n">74 min</td><td class="n down"><b>81 min</b></td></tr><tr><td>Calls</td><td class="n">612</td><td class="n">672</td></tr></tbody></table>
    <div class="tip" style="margin-top:8px">Change: "Findings review" moved before options, and "Present 3 options" made required. Versions come from the <button class="link" data-act="view" data-v="builder">process builder</button>.</div></div>
  </div>`;
}
const OBJ = [
  ['Price is too high', 31, 42],
  ['Need to talk to spouse', 18, 35],
  ['Want other quotes', 14, 22],
  ['Unit still works', 12, 48],
  ['Timing / cash flow', 9, 51],
  ["Don't trust upsell", 6, 18],
];
const ANSWERS = {
  'Price is too high': [
    ['Lead with monthly payment', 58, 5210],
    ['Break down energy savings', 47, 4980],
    ['Re-explain findings with photos', 44, 4860],
    ['Offer 5% discount', 39, 4350],
    ['Restate the price', 21, 4700],
  ],
  'Need to talk to spouse': [
    ['Book a video call with both today', 52, 4880],
    ['Hold pricing 48 hours', 41, 4720],
    ['Leave the options sheet', 24, 4510],
  ],
  'Want other quotes': [
    ['Written 7-day price hold + tune-up credit', 34, 4990],
    ['Walk line items side by side', 31, 5120],
    ['Match the competitor', 19, 4100],
  ],
  'Unit still works': [
    ['Show repair-cost curve for 15+ yr systems', 46, 6100],
    ['Safety findings first', 44, 5800],
    ['Agree and offer the repair', 38, 1900],
  ],
  'Timing / cash flow': [
    ['Financing pre-approval link', 55, 5300],
    ['Split into two visits', 47, 3900],
  ],
  "Don't trust upsell": [
    ['Show the reading next to the spec', 36, 4200],
    ['Offer repair-only option', 30, 2100],
  ],
};
function dObjections() {
  const ans = ANSWERS[D.obj] || [];
  const pr = [
    ['Monthly cost', 27, 30, 51],
    ['Reliability / no more breakdowns', 22, 34, 47],
    ['Comfort, even temperatures', 19, 32, 50],
    ['Air quality / allergies', 13, 26, 53],
    ['Safety (CO, gas)', 11, 38, 56],
    ['Noise', 8, 30, 38],
  ];
  const pb = [
    [
      'Nov 4',
      'Want other quotes',
      'Offer a written 7-day price hold plus the tune-up credit',
      'Pod South brainstorm',
      41,
      22,
      34,
      'Keep',
    ],
    ['Oct 21', 'Price too high', 'Lead with monthly payment, then total', 'Pod leader + AI', 118, 39, 52, 'Keep'],
    [
      'Oct 9',
      'Unit still works',
      'Show repair-cost curve for 15+ year systems',
      'Tech (J. Ortiz)',
      27,
      48,
      46,
      'Needs more data',
    ],
  ].concat(
    PLAYBOOK.map(p => [
      'Today',
      'Cheaper quote',
      p.text,
      p.who === 'AI' ? 'Coach brainstorm' : p.who + ' + brainstorm',
      0,
      22,
      null,
      'Just added',
    ])
  );
  return `<div class="dhead"><h2>Objections and customer priorities</h2><div class="chipsbar">${dchip('dates', 'Dates')}${dchip('pod', 'Pod')}${dchip('job', 'Job')}</div></div>
  <div class="dgrid">
   <div class="panel c6"><h3>Objections heard, and how often we still win</h3><div class="sub">Share of calls with the objection · win rate after it was raised. Click one to see which answers work.</div>
    <div class="hb wide" style="grid-template-columns:minmax(120px,1.3fr) minmax(50px,1fr) 40px minmax(50px,1fr) 44px">${OBJ.map(o => `<span><button class="link" data-act="dobj" data-o="${esc(o[0])}" style="${D.obj === o[0] ? 'color:var(--accent);font-weight:700' : ''}">${esc(o[0])}</button></span><div class="track"><i style="width:${(o[1] / 31) * 100}%;background:var(--muted)"></i></div><span class="val">${o[1]}%</span><div class="track"><i style="width:${(o[2] / 60) * 100}%;background:${o[2] < 30 ? 'var(--fail)' : 'var(--pass)'}"></i></div><span class="val"><b>${o[2]}%</b></span>`).join('')}</div></div>
   <div class="panel c6"><h3>Which answer works for "${esc(D.obj)}"</h3><div class="sub">Win rate and average ticket by the response the tech used (detected from transcripts)</div>
    <div class="hb wide">${ans.map((a, i) => hbRow(a[0], (a[1] / 65) * 100, a[1] + '%', i === 0 ? 'var(--accent)' : 'color-mix(in srgb,var(--accent) 40%,var(--surface-2))', '', `data-act="drill" data-d="${esc(D.obj)} → ${esc(a[0])}"`) + `<span class="val">${fmt$(a[2])}</span>`).join('')}</div>
    ${D.obj === 'Price is too high' ? '<div class="tip" style="margin-top:10px">A discount wins less often <i>and</i> lowers the ticket by about $860.</div>' : ''}
    <div style="margin-top:10px"><button class="btn small" data-act="view" data-v="coaching">Brainstorm a better answer</button></div></div>
   <div class="panel c6"><h3>What customers care about most</h3><div class="sub">From repetition and emphasis in the customer's voice. Share of calls where it ranked #1.</div>
    <div class="hb">${pr.map(p => hbRow(p[0], (p[1] / 30) * 100, p[1] + '%', 'var(--ai)')).join('')}</div></div>
   <div class="panel c6"><h3>Close rate when the tech tied options to the #1 priority</h3><div class="legend" style="margin:0 0 10px"><span><i style="background:var(--muted);border-radius:50%"></i>not tied in</span><span><i style="background:var(--pass);border-radius:50%"></i>tied into the presentation</span></div>
    <div class="hb" style="grid-template-columns:minmax(100px,1fr) minmax(100px,1.6fr) 58px">${pr.map(p => `<span>${esc(p[0].split(/[ ,/]/)[0])}</span><div class="dumb"><span class="ln" style="left:${(p[2] / 66) * 100}%;width:${((p[3] - p[2]) / 66) * 100}%"></span><span class="p" style="left:${(p[2] / 66) * 100}%;background:var(--muted)" title="${p[2]}%"></span><span class="p" style="left:${(p[3] / 66) * 100}%;background:var(--pass)" title="${p[3]}%"></span></div><span class="val up"><b>+${p[3] - p[2]} pts</b></span>`).join('')}</div>
    <div class="tip" style="margin-top:8px">Scale 0 to 66% close rate.</div></div>
   <div class="panel c12"><h3>Playbook changes from objection brainstorms, and their measured impact</h3><div class="tbl-wrap"><table class="dtable"><thead><tr><th>Date</th><th>Objection</th><th>New answer added to playbook</th><th>Proposed by</th><th style="text-align:right">Uses</th><th style="text-align:right">Win before</th><th style="text-align:right">Win since</th><th>Status</th></tr></thead><tbody>
    ${pb.map(r => `<tr><td>${r[0]}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td class="n">${r[4]}</td><td class="n">${r[5]}%</td><td class="n" style="${r[6] > r[5] ? 'color:var(--pass);font-weight:700' : ''}">${r[6] == null ? '—' : r[6] + '%'}</td><td><span class="pill ${r[7] === 'Keep' ? 'pass' : r[7] === 'Just added' ? 'info' : 'warn'}">${r[7]}</span></td></tr>`).join('')}</tbody></table></div></div>
  </div>`;
}
const REPS = {
  'Sam Patel': {
    pod: 'North',
    close: 44,
    ticket: 5120,
    score: 86,
    steps: 96,
    fu: 71,
    rev: 2310,
    sk: [90, 94, 91, 84, 88, 72],
    tr: [78, 79, 80, 80, 82, 81, 83, 84, 84, 85, 86, 86],
  },
  'Dana Ruiz': {
    pod: 'North',
    close: 41,
    ticket: 4990,
    score: 81,
    steps: 90,
    fu: 49,
    rev: 2045,
    sk: [84, 72, 88, 69, 83, 49],
    tr: [66, 68, 67, 70, 71, 73, 72, 75, 77, 76, 79, 81],
  },
  'Lee Morgan': {
    pod: 'North',
    close: 37,
    ticket: 4880,
    score: 77,
    steps: 88,
    fu: 62,
    rev: 1780,
    sk: [80, 78, 79, 74, 76, 62],
    tr: [72, 71, 73, 74, 73, 75, 74, 76, 76, 77, 77, 77],
  },
  'Chris Bell': {
    pod: 'North',
    close: 33,
    ticket: 4610,
    score: 71,
    steps: 85,
    fu: 58,
    rev: 1520,
    sk: [74, 70, 72, 66, 71, 58],
    tr: [69, 70, 68, 70, 71, 70, 71, 72, 70, 71, 72, 71],
  },
  'Avery Kim': {
    pod: 'North',
    close: 29,
    ticket: 4170,
    score: 64,
    steps: 74,
    fu: 40,
    rev: 1210,
    sk: [70, 58, 66, 60, 64, 40],
    tr: [60, 61, 63, 62, 61, 63, 64, 62, 63, 64, 65, 64],
  },
};
const SKILLS = ['Discovery', 'Process adherence', 'Presenting options', 'Objection handling', 'Closing', 'Follow-up'];
const PODAVG = [78, 82, 80, 71, 79, 64];
function dReps() {
  const r = REPS[D.rep];
  const avg = { close: 38, ticket: 5020, steps: 94, fu: 64 };
  const d = (v, a, u, p) => {
    const x = v - a;
    return [
      (x >= 0 ? '+' : '−') + (u === '$' ? '$' + Math.abs(x) : Math.abs(x) + ' pts') + ' vs pod',
      x >= 0 ? 'up' : 'down',
    ];
  };
  const rank = {
    rev: ['Rev / appt', 'rev', v => fmt$(v)],
    close: ['Close rate', 'close', v => v + '%'],
    score: ['Call score', 'score', v => v],
  }[D.rankBy];
  const lb = Object.entries(REPS).sort((a, b) => b[1][rank[1]] - a[1][rank[1]]);
  const c1 = d(r.close, avg.close),
    c2 = d(r.ticket, avg.ticket, '$'),
    c4 = d(r.steps, avg.steps),
    c5 = d(r.fu, avg.fu);
  const gaps = r.sk.map((v, i) => v - PODAVG[i]);
  const fi = gaps.indexOf(Math.min(...gaps));
  return `<div class="dhead"><h2>Rep scorecard: ${esc(D.rep)}</h2><div class="chipsbar"><label class="fchip">Rep <select id="repSel" data-act2="rep" style="border:0;background:none;font-weight:600;color:var(--ink)">${Object.keys(
    REPS
  )
    .map(n => `<option ${n === D.rep ? 'selected' : ''}>${n}</option>`)
    .join(
      ''
    )}</select></label><button class="fchip">Pod <b>North</b></button><button class="fchip">Compare to <b>Pod average</b></button>${dchip('dates', 'Dates')}<button class="btn primary small" data-act="view" data-v="coaching">Start role-play</button></div></div>
  <div class="kpis">${kpi('Close rate', r.close + '%', c1[0], c1[1], null, D.rep + ' · closed calls')}${kpi('Avg ticket', fmt$(r.ticket), c2[0], c2[1], null, D.rep + ' · tickets')}${kpi('Call score', r.score, '+' + (r.tr[11] - r.tr[0]) + ' in 12 wks', 'up', null, D.rep + ' · scored calls')}${kpi('Steps completed', r.steps + '%', c4[0], c4[1], null, D.rep + ' · skipped steps')}${kpi('Follow-ups booked', r.fu + '%', c5[0], c5[1], null, D.rep + ' · follow-ups')}</div>
  <div class="dgrid">
   <div class="panel c7"><h3>Call score by week, with coaching moments</h3><div class="sub">Score 0 to 100 from the post-call review. Purple dots are coaching sessions and role-plays.</div>
    ${lineChart(
      [
        { d: [72, 72, 73, 73, 74, 74, 75, 75, 76, 76, 77, 77], color: 'var(--muted)', dash: true, label: 'Pod avg 77' },
        { d: r.tr, color: 'var(--accent)', label: D.rep.split(' ')[0] + ' ' + r.tr[11] },
      ],
      {
        min: Math.min(60, ...r.tr) - 2,
        max: Math.max(90, ...r.tr),
        ticks: [60, 70, 80, 90],
        fmt: v => v,
        dots: [
          { i: 2, v: r.tr[2], t: 'Coaching: budget question' },
          { i: 5, v: r.tr[5], t: 'Role-play: three options' },
          { i: 8, v: r.tr[8], t: 'Coaching: discount timing' },
          { i: 10, v: r.tr[10], t: 'Role-play: follow-up' },
        ],
      }
    )}</div>
   <div class="panel c5"><h3>Skills vs pod average</h3><div class="sub">Bar: ${esc(D.rep.split(' ')[0])} · black tick: pod average</div>
    <div class="hb">${r.sk.map((v, i) => hbRow(SKILLS[i], v, v, v < PODAVG[i] ? 'var(--fail)' : 'var(--accent)', `<span class="gate" style="left:${PODAVG[i]}%"></span>`)).join('')}</div>
    <div class="callout red"><b>Focus next:</b> ${SKILLS[fi].toLowerCase()}. Suggested role-play: ${fi === 5 ? '"We\'ll think about it."' : fi === 3 ? '"Price is too high."' : '"Walk me through the findings."'} <button class="link" data-act="view" data-v="coaching" style="color:var(--accent)">Start →</button></div></div>
   <div class="panel c7"><h3>Coaching log and whether it stuck</h3><div class="tbl-wrap"><table class="dtable"><thead><tr><th>Week</th><th>Coaching tip</th><th style="text-align:right">Role-play</th><th style="text-align:right">Skill before</th><th style="text-align:right">After 3 wks</th></tr></thead><tbody>
    <tr><td>Wk 3</td><td>Ask the budget question before the walkthrough</td><td class="n">82</td><td class="n">58</td><td class="n up"><b>74</b></td></tr><tr><td>Wk 6</td><td>Present all three options, cheapest last</td><td class="n">76</td><td class="n">61</td><td class="n up"><b>79</b></td></tr><tr><td>Wk 9</td><td>Don't offer a discount before an objection</td><td class="n">68</td><td class="n">54</td><td class="n">57</td></tr><tr><td>Wk 11</td><td>Book the follow-up before leaving</td><td class="n">—</td><td class="n">49</td><td class="n muted">in progress</td></tr></tbody></table></div></div>
   <div class="panel c5"><h3>Pod leaderboard</h3><div class="sub">Rank by <select id="rankSel" style="border:1px solid var(--line);border-radius:6px;padding:2px 4px;background:var(--surface);font-weight:600">${[
     ['rev', 'Revenue per appointment'],
     ['close', 'Close rate'],
     ['score', 'Call score'],
   ]
     .map(o => `<option value="${o[0]}" ${o[0] === D.rankBy ? 'selected' : ''}>${o[1]}</option>`)
     .join('')}</select></div>
    <table class="dtable"><thead><tr><th>#</th><th>Rep</th><th style="text-align:right">${rank[0]}</th><th style="text-align:right">Close</th><th style="text-align:right">Score</th></tr></thead><tbody>
    ${lb.map(([n, x], i) => `<tr class="click ${n === D.rep ? 'hl' : ''}" data-act="drep" data-n="${n}"><td>${i + 1}</td><td>${n === D.rep ? `<b>${n}</b>` : n}</td><td class="n">${rank[2](x[rank[1]])}</td><td class="n">${x.close}%</td><td class="n">${x.score}</td></tr>`).join('')}</tbody></table></div>
  </div>`;
}
const TOPICS_AI = [
  ['Equipment and specs', 97],
  ['Warranty terms', 96],
  ['Tune-up readings', 95],
  ['Financing options', 91],
  ['Pricing and options', 84],
  ['Discounts and exceptions', 62],
];
function dAI() {
  if (!D.queue)
    D.queue = [
      ['Today 10:42', 'Can I waive the diagnostic fee?', 'Yes if they buy today', 'Policy conflict', 'fail'],
      ['Today 9:15', 'Is R-22 still legal to recharge?', 'Yes, with reclaimed refrigerant…', 'Low confidence', 'warn'],
      ['Yesterday', 'Customer wants a 2nd opinion', 'Offer the price hold', 'Tech ignored', 'ai'],
      ['Yesterday', "What's our 10-yr labor warranty?", 'Covered on Tier 2 and 3', 'Verified', 'pass'],
    ];
  const wk = [
    [26, 33, 41],
    [31, 32, 37],
    [34, 35, 31],
    [40, 31, 29],
    [42, 29, 29],
    [49, 28, 23],
    [53, 25, 22],
    [54, 25, 21],
    [59, 25, 16],
    [63, 24, 13],
    [66, 24, 10],
    [69, 25, 6],
  ];
  return `<div class="dhead"><h2>AI coach: is it helping, and can we trust it more?</h2><div class="chipsbar">${dchip('dates', 'Dates')}${dchip('pod', 'Pod')}</div></div>
  <div class="kpis">${kpi('Tech questions', '3,412', '38 per tech / week', 'flat', null, 'Tech questions to Coach')}${kpi('Answered by AI draft', '82%', '+9 pts', 'up', null, 'AI-drafted answers')}${kpi('Accepted by tech', '84%', '+11 pts', 'up', null, 'AI answers accepted')}${kpi('Escalated to leader', '18%', '−9 pts', 'up', null, 'Escalations')}${kpi('Median answer time', '2.1 s', '−0.6 s', 'up')}${kpi('Wrong answers caught', '0.7%', '22 of 3,412', 'flat', null, 'Wrong answers caught')}</div>
  <div class="dgrid">
   <div class="panel c6"><h3>Ready to answer on its own? By topic</h3><div class="sub">Pod-leader approval of AI drafts. At 95% over 200+ drafts a topic can move to Phase 2, where Coach answers directly. Black tick = 95% gate.</div>
    <div class="hb wide" style="grid-template-columns:minmax(0,1.3fr) minmax(40px,1fr) 40px auto">${TOPICS_AI.map(t => {
      const sc = ((t[1] - 50) / 50) * 100;
      const ready = t[1] >= 95;
      const on = D.promoted[t[0]];
      return (
        hbRow(
          t[0],
          sc,
          t[1] + '%',
          ready ? 'var(--pass)' : t[1] >= 88 ? 'var(--warn)' : 'var(--fail)',
          '<span class="gate" style="left:90%"></span>'
        ) +
        `<span>${on ? '<span class="pill pass">AI answers directly</span>' : ready ? `<button class="btn small" data-act="dpromote" data-t="${esc(t[0])}">Move to Phase 2</button>` : '<span class="pill warn">Drafts only</span>'}</span>`
      );
    }).join('')}</div>
    <div class="tip" style="margin-top:8px">Scale 50 to 100%. 1,788 drafts reviewed. Discounts, safety and financing approvals always go to a person.</div></div>
   <div class="panel c6"><h3>Learning from the pod leader</h3><div class="sub">Share of AI drafts the leader sent unchanged, lightly edited, or rewrote, by week</div>
    <div class="stack">${wk.map((w, i) => `<div title="${WK[i]}: ${w[0]}% as drafted"><span style="flex:${w[0]};background:var(--pass)"></span><span style="flex:${w[1]};background:var(--warn)"></span><span style="flex:${w[2]};background:var(--fail)"></span></div>`).join('')}</div>
    <div class="colx">${WK.map((w, i) => `<span>${i % 2 ? '' : w.replace('Wk ', '')}</span>`).join('')}</div>
    <div class="legend"><span><i style="background:var(--pass)"></i>Sent as drafted</span><span><i style="background:var(--warn)"></i>Light edit</span><span><i style="background:var(--fail)"></i>Rewritten</span></div></div>
   <div class="panel c5"><h3>Why it escalated</h3><div class="sub">Questions Coach passed to the pod leader</div>
    <div class="hb">${[
      ['Discount or price exception', 31],
      ['Customer upset / complaint', 19],
      ['Unusual equipment or code issue', 17],
      ['Scheduling or install date', 14],
      ['Low confidence answer', 12],
      ['Other', 7],
    ]
      .map(e =>
        hbRow(e[0], (e[1] / 33) * 100, e[1] + '%', 'var(--ai)', '', `data-act="drill" data-d="Escalated: ${esc(e[0])}"`)
      )
      .join('')}</div></div>
   <div class="panel c7"><h3>Review queue: answers to check</h3><div class="sub">Low confidence, tech pushed back, or the customer reacted badly</div><div class="tbl-wrap"><table class="dtable"><thead><tr><th>When</th><th>Tech asked</th><th>AI said</th><th>Flag</th><th></th></tr></thead><tbody>
    ${D.queue.map((q, i) => `<tr><td style="white-space:nowrap">${q[0]}</td><td>${esc(q[1])}</td><td>${esc(q[2])}</td><td><span class="pill ${q[4]}">${q[3]}</span></td><td style="white-space:nowrap">${q[4] === 'pass' ? '' : `<button class="btn small" data-act="dq" data-i="${i}" data-r="ok">Verify</button> <button class="btn small" data-act="dq" data-i="${i}" data-r="fix">Correct</button>`}</td></tr>`).join('')}</tbody></table></div></div>
  </div>`;
}
const AGE = [
  ['0–3 days', 148],
  ['4–7', 121],
  ['8–14', 96],
  ['15–30', 112],
  ['31–60', 79],
  ['60+', 56],
];
const AUD = [
  [
    'Systems 15+ years, repaired not replaced',
    'Equipment age + outcome',
    412,
    38,
    'Spring replacement offer',
    '6.1% booked',
  ],
  ['Allergy and air quality households', '#1 priority = air quality', 266, 21, 'Filtration add-on', '4.4% booked'],
  [
    "Said yes to financing interest, didn't buy",
    'Objection + financing step',
    139,
    17,
    '0% APR promotion',
    'not run yet',
  ],
  ['Comfort complaints, upstairs rooms', 'Transcript topic', 98, 9, 'Zoning consult', '3.0% booked'],
];
function dFollow() {
  return `<div class="dhead"><h2>Follow-up and marketing pipeline</h2><div class="chipsbar">${dchip('dates', 'Dates')}${dchip('pod', 'Pod')}<button class="fchip">Status <b>Unsold estimates</b></button></div></div>
  <div class="kpis">${kpi('Open estimates', '$612k', '184 homes', 'flat', null, 'Open estimates')}${kpi('Recovered this quarter', '$148k', '+$61k vs last', 'up', null, 'Recovered estimates')}${kpi('Follow-up booked on site', '64%', '+12 pts', 'up', null, 'Follow-ups booked on site')}${kpi('Avg days to recover', '9.5', '−3.1 days', 'up')}</div>
  <div class="dgrid">
   <div class="panel c7"><h3>Unsold estimates by age</h3><div class="sub">Dollar value still open. Most recovered jobs close inside 14 days, so the first two columns are the priority. Click a column for the homes.</div>
    <div class="cols">${AGE.map((a, i) => `<button class="${i < 2 ? 'hot' : ''}" style="height:${(a[1] / 150) * 100}%" data-act="drill" data-d="Open estimates, ${a[0]}" aria-label="${a[0]}: $${a[1]}k"><span>$${a[1]}k</span></button>`).join('')}</div>
    <div class="colx">${AGE.map(a => `<span>${a[0]}</span>`).join('')}</div></div>
   <div class="panel c5"><h3>Which follow-up gets the yes</h3><div class="sub">Recovery rate by touch, using what the customer said on the call</div>
    <div class="hb">${[
      ['Text with the 3 options + photos, same day', 34],
      ['Pod leader call, day 2', 27],
      ['Personal video from tech', 24],
      ['Financing pre-approval link', 22],
      ['Generic email reminder', 6],
    ]
      .map(f => hbRow(f[0], (f[1] / 36) * 100, f[1] + '%', f[1] < 10 ? 'var(--fail)' : 'var(--pass)'))
      .join('')}</div></div>
   <div class="panel c12"><h3>Marketing audiences built from call conversations</h3><div class="sub">Every call adds tags: system age, priorities, objections, household details. Audiences update themselves and sync to ServiceTitan marketing.</div>
    <div class="tbl-wrap"><table class="dtable"><thead><tr><th>Audience</th><th>Built from</th><th style="text-align:right">Homes</th><th style="text-align:right">Added this month</th><th>Suggested campaign</th><th>Last result</th><th></th></tr></thead><tbody>
    ${AUD.map((a, i) => `<tr><td><b>${esc(a[0])}</b></td><td>${esc(a[1])}</td><td class="n"><button class="link" data-act="drill" data-d="Audience: ${esc(a[0])}">${a[2]}</button></td><td class="n">+${a[3]}</td><td>${esc(a[4])}</td><td class="${a[5].includes('booked') ? 'up' : 'muted'}">${a[5]}</td><td style="white-space:nowrap">${D.aud[i] ? '<span class="pill info">Campaign running</span>' : `<button class="btn small" data-act="daud" data-i="${i}">Launch campaign</button>`}</td></tr>`).join('')}</tbody></table></div></div>
  </div>`;
}
/* ---------- builder ---------- */
const WTYPES = [
  'Number + change',
  'Trend line',
  'Ranked bars',
  'Step funnel',
  'Heatmap',
  'Leaderboard',
  'Call list',
  'AI insight',
  'Goal tracker',
];
const MEASURES = ['Step completion %', 'Close rate', 'Avg ticket', 'Call score', 'AI answers accepted'];
const STEPOPTS = ['7 · Financing offered', '5 · Review findings', '6 · Present 3 options', '9 · Book follow-up'];
function boardInit() {
  if (!D.board)
    D.board = [
      {
        id: 'w1',
        type: 'Number + change',
        measure: 'Step completion %',
        step: '7 · Financing offered',
        split: 'Week',
        show: 'Number + change',
      },
      { id: 'w2', type: 'Goal tracker', measure: 'Close rate', step: '', split: 'Week', show: 'Goal tracker' },
      {
        id: 'w3',
        type: 'Ranked bars',
        measure: 'Close rate',
        step: '7 · Financing offered',
        split: 'Tech',
        show: 'Ranked bars',
        wide: true,
      },
    ];
}
function widgetBody(w) {
  const mv = {
    'Step completion %': 61,
    'Close rate': 37.2,
    'Avg ticket': 4870,
    'Call score': 78,
    'AI answers accepted': 84,
  }[w.measure];
  const v = w.measure === 'Avg ticket' ? fmt$(mv) : mv + (w.measure === 'Call score' ? '' : '%');
  const t = w.show || w.type;
  if (t === 'Goal tracker')
    return `<div class="wbig">${v}</div><div class="track"><i style="width:93%"></i></div><div class="tip">Goal: ${w.measure === 'Close rate' ? '40%' : 'set a goal'}</div>`;
  if (t === 'Ranked bars' || t === 'Leaderboard' || t === 'Heatmap' || t === 'Step funnel') {
    const rows =
      w.split === 'Pod'
        ? [
            ['Pod South', 47],
            ['Pod North', 45],
            ['Pod East', 31],
          ]
        : [
            ['Sam P.', 52],
            ['Dana R.', 49],
            ['Lee M.', 44],
            ['Chris B.', 41],
            ['Avery K.', 23],
          ];
    return `<div class="hb">${rows.map(r => hbRow(r[0], (r[1] / 55) * 100, r[1] + '%', r[1] < 30 ? 'var(--fail)' : 'var(--accent)', '', `data-act="drill" data-d="${r[0]}, ${esc(w.step || w.measure)}"`)).join('')}</div>`;
  }
  if (t === 'Trend line') return spark([52, 54, 53, 56, 55, 57, 58, 57, 59, 60, 61, 61], 'var(--accent)', 280, 60);
  if (t === 'Call list') return `<div class="tip">3 calls · Avery K. · financing skipped</div>`;
  if (t === 'AI insight')
    return `<div class="aicard" style="background:var(--ai-soft)">${esc(w.measure)} rose 9 pts after the financing script changed on Nov 18.</div>`;
  return `<div class="wbig">${v}</div><em class="up" style="font-style:normal;font-weight:600;font-size:var(--fs-s)">+9 pts vs last week</em>`;
}
function wTitle(w) {
  return (
    w.ai ||
    (w.show === 'Ranked bars' || w.type === 'Ranked bars'
      ? `${w.measure} by ${w.split.toLowerCase()}${w.step ? ' when ' + w.step.replace(/^\d+ · /, '').toLowerCase() : ''}`
      : `${w.measure}${w.step && w.measure === 'Step completion %' ? ': ' + w.step.replace(/^\d+ · /, '') : ''}, Pod North`)
  );
}
function dBuilder() {
  boardInit();
  const sw = D.board.find(w => w.id === D.selW) || D.board[0];
  const sel = (id, opts, cur) =>
    `<select class="select" id="${id}" data-wk="${id.slice(2)}">${opts.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  return `<div class="dhead"><h2>Build your own dashboard</h2><div class="chipsbar"><button class="fchip">Editing <b>${esc(D.view)}</b></button><button class="fchip" data-act="dtoast" data-m="Shared with Pod North (sample)">Share with: <b>Pod North</b></button><button class="fchip" data-act="dtoast" data-m="Scheduled: emailed Mondays 7 AM (sample)">Email <b>Mondays 7 AM</b></button><button class="btn primary small" data-act="dsave">Save view</button></div></div>
  <div class="dgrid">
   <div class="panel c3"><h3>Widgets</h3><div class="sub">Click to add to the board</div><div class="wlib">${WTYPES.map(t => `<button data-act="wadd" data-t="${t}"><span class="typeicon">+</span>${t}</button>`).join('')}</div>
    <form id="askW" style="margin-top:12px;display:grid;gap:6px"><label class="eyebrow" for="askWIn">Ask in plain words</label><input class="input" id="askWIn" placeholder="close rate by tech when financing offered"><button class="btn small">Build it</button></form></div>
   <div class="panel c6"><h3>Board</h3><div class="sub">Click a widget to change it. Every widget follows the board's filters unless you pin its own.</div>
    <div class="board">${D.board.map(w => `<div class="widget ${w.wide ? 'wide' : ''} ${w.id === sw.id ? 'sel' : ''}" data-act="wsel" data-w="${w.id}"><div class="wt"><span>${esc(wTitle(w))}</span><button class="link" data-act="wdel" data-w="${w.id}" aria-label="Remove widget" style="text-decoration:none">✕</button></div>${widgetBody(w)}</div>`).join('')}</div>
    <div class="panel" style="margin-top:12px;padding:12px"><h3 style="font-size:var(--fs-l)">Drill-down: calls behind "Avery Kim, financing skipped"</h3><div class="tbl-wrap"><table class="dtable" style="margin-top:6px"><tbody>
     ${[
       ['Nov 28', 'Repair, 18-yr furnace', 'Lost', '41:12', "That's a lot all at once…"],
       ['Nov 26', 'Replacement quote', 'Lost', '55:03', "We'll think about it"],
       ['Nov 25', 'Tune-up', 'Won', '32:40', 'Just the repair today'],
     ]
       .map(
         r =>
           `<tr><td>${r[0]}</td><td>${r[1]}</td><td><span class="pill ${r[2] === 'Won' ? 'pass' : 'fail'}">${r[2]}</span></td><td class="mono" style="font-size:var(--fs-s)">${r[3]} "${esc(r[4])}"</td><td><button class="btn small ghost" data-act="playm" data-t="${r[3]}">Play ▸</button></td></tr>`
       )
       .join('')}</tbody></table></div></div></div>
   <div class="c3" style="display:grid;gap:16px;align-content:start;min-width:0">
    <div class="panel" style="display:grid;gap:8px"><h3>Widget settings</h3>
     <label class="lbl"><span>Measure</span>${sel('w-measure', MEASURES, sw.measure)}</label>
     <label class="lbl"><span>Step</span>${sel('w-step', ['', ...STEPOPTS], sw.step)}</label>
     <label class="lbl"><span>Split by</span>${sel('w-split', ['Week', 'Tech', 'Pod', 'Job type'], sw.split)}</label>
     <label class="lbl"><span>Show as</span>${sel('w-show', WTYPES, sw.show)}</label>
     <div class="lbl"><span>Filters on this widget</span><div class="chipsbar"><span class="fchip">Pod = North</span><span class="fchip">Ticket &gt; $3k</span></div></div></div>
    <div class="rule"><h3 style="font-size:var(--fs-l)">Alert rule</h3><div>When <b>Financing offered</b> drops below <input class="input mono" id="alertThr" value="${D.alertThr}" inputmode="numeric">% for <b>any tech</b> over <b>7 days</b>, notify the pod leader in the app and by text, with a coaching tip.</div>
     <label class="req" style="color:var(--ink)"><input type="checkbox" id="alertOn" ${D.alertOn ? 'checked' : ''}> Rule is on</label><div class="tip">Fired 2 times this month · last: Avery Kim, Nov 29</div></div>
   </div>
  </div>`;
}
function renderDash() {
  const body = {
    overview: dOverview,
    process: dProcess,
    objections: dObjections,
    reps: dReps,
    ai: dAI,
    followup: dFollow,
    builder: dBuilder,
  }[D.sub]();
  keepFocus(() => {
    $('#app').innerHTML =
      `<div class="dash"><nav class="dnav" aria-label="Dashboards">${DSUBS.map(s => `<button data-act="dsub" data-s="${s[0]}" aria-current="${D.sub === s[0]}">${s[1]}</button>`).join('')}<div class="sep"></div><button data-act="view" data-v="monitor">Live monitor</button><small>Sample data · fictional names</small></nav><div class="dmain">${body}</div></div>${drawerHTML()}`;
  });
}
Object.assign(ACT, {
  dsub: a => {
    D.sub = a.dataset.s;
    D.drill = null;
    renderDash();
    window.scrollTo(0, 0);
  },
  dfilters: () => {
    D.showFilters = !D.showFilters;
    renderDash();
  },
  dcycle: a => {
    const k = a.dataset.k,
      o = CYCLE[k];
    D[k] = o[(o.indexOf(D[k]) + 1) % o.length];
    renderDash();
    if (k !== 'pod') toast(`${a.textContent.split(' ')[0]} set to ${D[k]} (sample data)`);
  },
  drill: a => {
    D.drill = a.dataset.d;
    renderDash();
  },
  undrill: () => {
    D.drill = null;
    renderDash();
  },
  playm: a => toast(`Playing the recording from ${a.dataset.t} (sample)`),
  dtoast: a => toast(a.dataset.m),
  dsave: () => toast(`Saved view "${D.sub === 'builder' ? D.view : 'Owner weekly'}"`),
  dobj: a => {
    D.obj = a.dataset.o;
    renderDash();
  },
  drep: a => {
    D.rep = a.dataset.n;
    renderDash();
  },
  dpromote: a => {
    D.promoted[a.dataset.t] = true;
    toast(`"${a.dataset.t}" moved to Phase 2: Coach answers directly. Pod leader can still reverse any answer.`);
    renderDash();
  },
  dq: a => {
    const q = D.queue[+a.dataset.i];
    q[3] = a.dataset.r === 'ok' ? 'Verified' : 'Corrected · saved for training';
    q[4] = 'pass';
    renderDash();
  },
  daud: a => {
    D.aud[a.dataset.i] = true;
    toast('Campaign sent to ServiceTitan marketing (simulated)');
    renderDash();
  },
  wadd: a => {
    boardInit();
    const id = 'w' + Date.now();
    D.board.push({
      id,
      type: a.dataset.t,
      measure: 'Close rate',
      step: '',
      split: 'Week',
      show: a.dataset.t,
      wide: ['Ranked bars', 'Heatmap', 'Leaderboard', 'Call list', 'Step funnel'].includes(a.dataset.t),
    });
    D.selW = id;
    renderDash();
  },
  wsel: a => {
    D.selW = a.dataset.w;
    renderDash();
  },
  wdel: (a, e) => {
    e.stopPropagation();
    D.board = D.board.filter(w => w.id !== a.dataset.w);
    if (D.selW === a.dataset.w && D.board[0]) D.selW = D.board[0].id;
    renderDash();
  },
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'repSel') {
    D.rep = t.value;
    renderDash();
  }
  if (t.id === 'rankSel') {
    D.rankBy = t.value;
    renderDash();
  }
  if (t.dataset && t.dataset.wk) {
    const w = D.board.find(x => x.id === D.selW);
    if (w) {
      w[t.dataset.wk] = t.value;
      if (t.dataset.wk === 'show')
        w.wide = ['Ranked bars', 'Heatmap', 'Leaderboard', 'Call list', 'Step funnel'].includes(t.value);
      delete w.ai;
      renderDash();
    }
  }
  if (t.id === 'alertOn') {
    D.alertOn = t.checked;
    toast(t.checked ? 'Alert rule on' : 'Alert rule paused');
  }
  if (t.id === 'alertThr') {
    D.alertThr = +t.value || D.alertThr;
    toast(`Alert threshold set to ${D.alertThr}%`);
  }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'askW') {
    e.preventDefault();
    const v = $('#askWIn').value.trim() || 'close rate by tech when financing offered';
    boardInit();
    const id = 'w' + Date.now();
    D.board.push({
      id,
      type: 'Ranked bars',
      measure: 'Close rate',
      step: '7 · Financing offered',
      split: /\bpods?\b/i.test(v) ? 'Pod' : 'Tech',
      show: 'Ranked bars',
      wide: true,
      ai: 'AI-built: ' + v,
    });
    D.selW = id;
    renderDash();
    toast('Coach built the widget from your words');
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && D.drill) {
    D.drill = null;
    renderDash();
  }
});
