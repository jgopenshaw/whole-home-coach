/* =========================================================
   Leader console: Turnovers (0.53.0, The Whole-Home Visit, upgrade 7; console only)
   ---------------------------------------------------------
   Every job someone handed over in the home waits here until the office puts it on the calendar. The database decides
   who sees it and who may change it (list_turnovers, set_turnover); this file only shows it. The homeowner's address and
   phone number aren't here: they are in the field service system, by job number.
   Signed out (demo): sample turnovers, and the ones sent from an iPad on the same pod code.
   ========================================================= */
const TURNPAGE = (() => {
  const EVERY_MS = 30000,
    T = TurnJobs;
  const S = { list: null, over: [], people: [], err: '', edit: null, note: '', busy: false };
  const live = () => signedIn();
  const leads = () => ['lead', 'manager', 'admin'].includes((Backend.me() || {}).role);
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

  /* ---------------- sample turnovers ---------------- */
  const DEMO_PEOPLE = [
    { id: 'demo_lee', name: 'Lee', role: 'sales', sell_trades: ['hvac', 'insulation'] },
    { id: 'demo_priya', name: 'Priya', role: 'sales', sell_trades: ['hvac', 'water'] },
    { id: 'demo_alex', name: 'Alex', role: 'sales', sell_trades: ['plumbing', 'electrical'] },
    { id: 'demo_sam', name: 'Sam', role: 'tech', trade: 'hvac' },
    { id: 'demo_dana', name: 'Dana', role: 'tech', trade: 'plumbing' },
    { id: 'demo_omar', name: 'Omar', role: 'tech', trade: 'electrical' },
  ];
  const days = T.days(5),
    ago = m => new Date(Date.now() - m * 60000).toISOString();
  const demo = [
    ['Rivera (example)', 'Mesa', '20418', 'Sam', 20, 'sale', 'hvac', days[2], 'morning', 'demo_lee', 'waiting'],
    ['Haddad (example)', 'Chandler', '20421', 'Dana', 65, 'test', 'water', days[3], 'afternoon', null, 'waiting'],
    [
      'Okafor (example)',
      'Gilbert',
      '20397',
      'Dana',
      1500,
      'sale',
      'insulation',
      days[3],
      'afternoon',
      'demo_lee',
      'calendar',
    ],
    [
      'Brooks (example)',
      'Tempe',
      '20355',
      'Sam',
      2900,
      'sale',
      'electrical',
      T.iso(new Date(Date.now() - 864e5)),
      'morning',
      'demo_alex',
      'done',
    ],
  ].map(([name, city, job, from, m, kind, trade, day, part, to, status]) => ({
    id: 'demo_' + job,
    name,
    city,
    job,
    from,
    at: ago(m),
    kind,
    trade,
    day,
    part,
    to_id: to,
    to: (DEMO_PEOPLE.find(p => p.id === to) || {}).name || null,
    status,
  }));
  let sent = []; // from an iPad on the pod code
  if (window.Relay && Relay.on)
    Relay.on('hh/turn/ask', m => {
      if (!m || !m.id || live()) return;
      const known = sent.some(x => x.id === m.id);
      sent = sent.filter(x => x.id !== m.id);
      if (!m.gone) sent.unshift(Object.assign({}, m, { status: 'waiting' }));
      if (!m.gone && !known) toast(`${m.from} turned a job over. It’s waiting on Turnovers.`);
      show();
    });

  /* ---------------- loading ---------------- */
  async function load(force) {
    if (!live() || !leads() || (!force && document.visibilityState === 'hidden')) return;
    const db = Backend.db();
    try {
      const [l, p] = await Promise.all([db.rpc('list_turnovers'), db.rpc('turnover_people')]);
      if (l.error) throw l.error;
      const before = S.list;
      S.list = (l.data && l.data.list) || [];
      S.over = (l.data && l.data.over) || [];
      if (Array.isArray(p && p.data)) S.people = p.data;
      S.err = '';
      const fresh = before && S.list.find(t => t.status === 'waiting' && !before.some(x => x.id === t.id));
      if (fresh) toast(`${fresh.from} turned a job over. It’s waiting on Turnovers.`);
      if (before && !force && JSON.stringify(before) === JSON.stringify(S.list)) return;
    } catch (e) {
      S.err = 'The turnovers didn’t load. Check the connection and try again.';
    }
    show();
  }
  function show() {
    badge();
    if (V.view === 'turnovers' && !S.edit) render();
  }
  const list = () => (live() ? S.list || [] : sent.concat(demo));
  const people = t => (live() ? S.people : DEMO_PEOPLE).filter(p => T.canTake(p, t));
  const waiting = () => list().filter(t => t.status === 'waiting');
  /** How many wait, next to the page's name in the menu. */
  function badge() {
    const b = document.getElementById('tab-turnovers'),
      n = gated() ? 0 : waiting().length;
    if (b) b.innerHTML = `Turnovers${n ? ` <span class="nav-n">${n}<span class="sr"> waiting</span></span>` : ''}`;
  }

  /* ---------------- the page ---------------- */
  function since(t) {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000));
    if (m < 60) return m < 2 ? 'just now' : `${m} minutes ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} hour${h === 1 ? '' : 's'} ago` : `${Math.round(h / 24)} day${h < 36 ? '' : 's'} ago`;
  }
  const STATUS = {
    calendar: ['Set', 'info'],
    started: ['Visit started', 'info'],
    done: ['Visit done', 'pass'],
    canceled: ['Canceled', 'plain'],
  };
  const pill = ([t, c]) => `<span class="pill ${c}">${esc(t)}</span>`;
  const btn = (act, label, t, cls = '') =>
    `<button class="btn ${cls}" data-act="${act}" data-id="${esc(t.id)}" aria-label="${esc(`${label}: ${T.home(t)}`)}" ${S.busy ? 'disabled' : ''}>${label}</button>`;
  const homeCell = (t, late) =>
    `<td><b>${esc(T.home(t))}</b><br><span class="muted">${esc([t.job && 'Job ' + t.job, t.from && 'from ' + t.from].filter(Boolean).join(' · '))}${late ? ', ' + since(t.at) : ''}</span></td>`;
  const whenCell = t =>
    `<td>${t.day ? esc(`${T.dayShort(t.day)}${t.part ? ', ' + t.part : ''}`) : pill(['No day yet', 'warn'])}</td>`;
  const who = t => `<td>${t.to ? esc(t.to) : pill(['Nobody picked yet', 'warn'])}</td>`;
  const table = (cols, rows) =>
    `<div class="card tp-table"><table class="rtable"><thead><tr>${cols.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const added = r =>
    r && r.added && r.added.length
      ? `<br><span class="muted">Added: ${esc(r.added.join(', '))}</span>`
      : r && r.outcome
        ? `<br><span class="muted">${esc(r.outcome)}</span>`
        : '';
  function render() {
    if (live() && !leads()) {
      $('#app').innerHTML =
        '<div class="card"><h2>Turnovers</h2><p class="muted">This page is for pod leaders, managers and admins.</p></div>';
      return;
    }
    if (live() && !S.list && !S.err) {
      $('#app').innerHTML = '<div class="card">Loading…</div>';
      load(true);
      return;
    }
    const w = waiting(),
      rest = list().filter(t => t.status !== 'waiting');
    const ready = t => t.to && t.day && t.part;
    const n = w.length;
    $('#app').innerHTML =
      `<div class="tp" id="turnovers"><div><h2 class="tp-h">Turnovers</h2><p class="muted tp-sum">${n ? `${n === 1 ? 'One needs' : `${n} need`} to go on your calendar.` : 'Nothing is waiting. Everything is on your calendar.'}${live() ? '' : ' These are sample turnovers.'}</p></div>
      ${S.err ? `<div class="cue warn" role="alert"><p>${esc(S.err)}</p><button class="btn" data-act="tpreload">Try again</button></div>` : ''}
      ${S.note ? `<div class="cue warn" role="alert"><p>${esc(S.note)}</p></div>` : ''}
      ${
        n
          ? table(
              ['Home', 'What for', 'What they agreed to', 'Who', '<span class="sr">Actions</span>'],
              w.map(
                t =>
                  `<tr data-turn="${esc(t.id)}">${homeCell(t, true)}<td>${esc(T.jobName(t))}</td>${whenCell(t)}${who(t)}<td><div class="tp-acts">${ready(t) ? btn('tpcal', 'It’s on the calendar', t, 'primary') + btn('tpedit', 'Change', t) : btn('tpedit', t.to ? 'Pick a time' : 'Pick someone', t, 'primary')}</div></td></tr>`
              )
            )
          : ''
      }
      ${
        rest.length
          ? `<h3 class="tp-h3">On the calendar</h3>${table(
              ['Home', 'What for', 'When', 'Who', 'Status', '<span class="sr">Actions</span>'],
              rest.map(
                t =>
                  `<tr data-turn="${esc(t.id)}">${homeCell(t)}<td>${esc(T.jobName(t))}</td>${whenCell(t)}<td>${esc(t.to || '')}</td><td>${pill(STATUS[t.status] || STATUS.calendar)}${added(t.result)}</td><td>${t.status === 'calendar' ? btn('tpedit', 'Change', t) : ''}</td></tr>`
              )
            )}`
          : ''
      }
      ${
        live() && S.over.length
          ? `<h3 class="tp-h3">Repairs over your limit, fixed the same day</h3>${table(
              ['Job', 'Who', 'When', 'Repair'],
              S.over.map(
                o =>
                  `<tr><td><b>${esc(o.job || 'No job number')}</b></td><td>${esc(o.who || '')}</td><td>${esc(new Date(o.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</td><td>${o.total ? '$' + Number(o.total).toLocaleString('en-US') : ''}</td></tr>`
              )
            )}<p class="muted">The homeowner wanted it fixed today instead of seeing their other options first.</p>`
          : ''
      }
      <p class="muted">Look up the address and phone number by job number. Whole-Home Coach doesn’t keep them.</p></div>`;
  }
  function renderEdit() {
    const t = list().find(x => x.id === S.edit);
    if (!t) {
      S.edit = null;
      return render();
    }
    const l = people(t);
    $('#app').innerHTML =
      `<div class="card tp-form" id="turnForm"><div><h2 class="tp-h">${esc(T.home(t))}</h2><p class="muted">${esc([T.jobName(t), t.job && 'job ' + t.job, t.from && 'from ' + t.from].filter(Boolean).join(' · '))}</p></div>
      <label class="lbl"><span>Who’s going</span><select class="input" id="tpWho"><option value="">Nobody picked yet</option>${l.map(p => `<option value="${esc(p.id)}" ${p.id === t.to_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      ${l.length ? '' : `<p class="muted">Nobody is approved for this yet. Pick their trades on the Team page.</p>`}
      <div class="tp-two"><label class="lbl"><span>Day</span><input class="input" type="date" id="tpDay" value="${esc(t.day || '')}"></label>
      <label class="lbl"><span>Time</span><select class="input" id="tpPart"><option value="">Pick a time</option>${Object.entries(
        T.PARTS
      )
        .map(([k, x]) => `<option value="${k}" ${t.part === k ? 'selected' : ''}>${x.name}, ${x.hours}</option>`)
        .join('')}</select></label></div>
      <p class="muted">Agree on a new day or time with the homeowner first. The iPad shows the change right away.</p>
      ${S.note ? `<div class="cue warn" role="alert"><p>${esc(S.note)}</p></div>` : ''}
      <div class="tp-acts"><button class="btn primary" data-act="tpsave" ${S.busy ? 'disabled' : ''}>Save</button><button class="btn" data-act="tpclose">Keep it as it was</button><button class="btn" data-act="tpcancel" ${S.busy ? 'disabled' : ''}>Cancel this visit</button></div></div>`;
  }
  const draw = () => (S.edit ? renderEdit() : render());

  /* ---------------- changes ---------------- */
  async function change(id, what, x = {}) {
    if (S.busy) return false;
    S.note = '';
    const t = list().find(y => y.id === id);
    if (!live()) {
      const p = DEMO_PEOPLE.find(y => y.id === x.p_to);
      if (what === 'change')
        Object.assign(t, { to_id: x.p_to, to: p ? p.name : null, day: x.p_day, part: x.p_part, status: 'waiting' });
      else t.status = { calendar: 'calendar', cancel: 'canceled' }[what];
      Relay.send('hh/turn/answer', { id, status: t.status, to: t.to, to_id: t.to_id, day: t.day, part: t.part });
      return true;
    }
    S.busy = true;
    draw();
    let error = null;
    try {
      ({ error } = await Backend.db().rpc('set_turnover', Object.assign({ p_id: id, p_do: what }, x)));
    } catch (e) {
      error = e;
    }
    S.busy = false;
    if (error) {
      S.note = error.code ? cap(error.message) + '.' : 'That did not save. Check the connection and try again.';
      return false;
    }
    await load(true);
    return true;
  }
  Object.assign(ACT, {
    tpreload: () => load(true),
    tpcal: async a => {
      if (await change(a.dataset.id, 'calendar')) toast('On the calendar. They see it on their iPad.');
      show();
    },
    tpedit: a => {
      S.edit = a.dataset.id;
      S.note = '';
      renderEdit();
      $('#tpWho').focus();
    },
    tpclose: () => {
      S.edit = null;
      S.note = '';
      render();
    },
    tpsave: async () => {
      const x = {
        p_to: $('#tpWho').value || null,
        p_day: $('#tpDay').value || null,
        p_part: $('#tpPart').value || null,
      };
      if (await change(S.edit, 'change', x)) {
        S.edit = null;
        toast('Saved. Tap “It’s on the calendar” when it is.');
      }
      show();
      if (S.edit) renderEdit();
    },
    tpcancel: async () => {
      if (await change(S.edit, 'cancel')) {
        S.edit = null;
        toast('Canceled. Let the homeowner know.');
      }
      show();
      if (S.edit) renderEdit();
    },
  });
  setInterval(() => load(), EVERY_MS);
  document.addEventListener('visibilitychange', () => load());
  return { render: draw, load, badge };
})();
window.TURNPAGE = TURNPAGE;
