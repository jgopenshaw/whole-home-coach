/* =========================================================
   Leader console: how visits are run (0.53.0, The Whole-Home Visit, upgrade 7; console only)
   ---------------------------------------------------------
   The Scoreboard opens here: the five measures of docs/WHOLE_HOME_VISIT.md, "What to measure", by role. The sales
   numbers are behind "Results" (js/scoreboard.js). Counts come from finished visits only (visit_measures); a leader can
   leave a practice visit out on its page, and adds reviews and complaints by hand.
   Signed out (demo): sample numbers, labeled. A signed-in company never sees them.
   ========================================================= */
const VISITNUM = (() => {
  const S = { weeks: 8, team: '', data: null, err: '', loading: false, page: '', list: null, form: null };
  const ROLES = [
    ['hvac', 'Technicians'],
    ['plumbing', 'Plumbers'],
    ['electrical', 'Electricians'],
    ['sales', 'Salespeople'],
  ];
  /* n of of: the counts in each role. work: what to say when this one is the lowest. */
  const LIST = [
    {
      n: 'checked',
      of: 'visits',
      name: 'Completed health check',
      sub: 'Every area rated',
      work: 'Completed health checks are',
    },
    {
      n: 'accepted',
      of: 'asked',
      name: 'Accepted the check',
      sub: 'Said yes when asked',
      work: 'Asking for the check is',
    },
    {
      n: 'timed',
      of: 'turn',
      name: 'Turnovers with a time set',
      sub: 'Before leaving the home',
      work: 'Turnovers are',
    },
    {
      n: 'dated',
      of: 'plans',
      name: 'Plans with a next visit',
      sub: 'A date, not “sometime”',
      work: 'Next visits are',
    },
  ];
  const row = (visits, checked, asked, accepted, turn, timed, plans, dated) => ({
    visits,
    checked,
    asked,
    accepted,
    turn,
    timed,
    plans,
    dated,
  });
  const SAMPLE = {
    roles: {
      hvac: row(24, 18, 24, 20, 11, 6, 18, 15),
      plumbing: row(12, 9, 12, 10, 5, 2, 9, 6),
      electrical: row(8, 5, 8, 7, 3, 1, 5, 4),
      sales: row(16, 14, 16, 15, 3, 2, 14, 12),
    },
    feedback: { all: 9, pressure: 1 },
  };
  let samples = [
    {
      id: 's1',
      kind: 'review',
      said_on: TurnJobs.iso(new Date(Date.now() - 864e5)),
      who: 'Sam',
      words: 'Nice person, but it felt like a sales pitch once they started on the water heater.',
      pressure: true,
    },
    {
      id: 's2',
      kind: 'review',
      said_on: TurnJobs.iso(new Date(Date.now() - 6 * 864e5)),
      who: 'Lee',
      words: 'Explained everything and never rushed us.',
      pressure: false,
    },
  ];
  const live = () => signedIn();
  const role = () => (Backend.me() || {}).role;
  const adds = () => !live() || ['lead', 'manager', 'admin'].includes(role());
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const members = () =>
    ((RECS.team && RECS.team.members) || []).filter(m => m.active && ['tech', 'sales'].includes(m.role));

  async function load() {
    if (!live() || S.loading) return;
    S.loading = true;
    try {
      const { data, error } = await Backend.db().rpc('visit_measures', { p_weeks: S.weeks, p_team: S.team || null });
      if (error || !data) throw error || new Error('nothing came back');
      S.data = data;
      S.err = '';
    } catch (e) {
      S.err = 'The measures didn’t load. Check the connection and try again.';
    }
    S.loading = false;
    draw();
  }
  async function loadFeedback() {
    let data = null,
      error = null;
    try {
      ({ data, error } = await Backend.db()
        .from('visit_feedback')
        .select('id,kind,said_on,member_id,words,pressure')
        .order('said_on', { ascending: false })
        .limit(100));
    } catch (e) {
      error = e;
    }
    S.list = error ? null : data || [];
    S.err = error ? 'The reviews didn’t load. Check the connection and try again.' : '';
    draw();
  }
  const draw = () => V.view === 'scoreboard' && SB.tab !== 'results' && render();

  /* ---------------- the page ---------------- */
  /** "How visits are run" and "Results", on both pages of the Scoreboard. */
  const tabsHTML = () =>
    `<div class="ms-tabs" role="group" aria-label="Scoreboard">${[
      ['how', 'How visits are run'],
      ['results', 'Results'],
    ]
      .map(
        ([k, l]) =>
          `<button class="btn ${(SB.tab || 'how') === k ? 'on' : ''}" data-act="mstab" data-v="${k}" aria-pressed="${(SB.tab || 'how') === k}">${l}</button>`
      )
      .join('')}</div>`;
  const get = (r, k) => (r && +r[k]) || 0;
  function lineHTML(m, roles) {
    const all = Object.values(roles),
      n = all.reduce((t, r) => t + get(r, m.n), 0),
      of = all.reduce((t, r) => t + get(r, m.of), 0),
      pct = of ? Math.round((n / of) * 100) : 0;
    return `<tr data-m="${m.n}"><td><b>${m.name}</b><br><span class="muted">${m.sub}</span></td>
      <td>${of ? `<span class="ms-all"><span class="ms-bar" aria-hidden="true"><i style="width:${pct}%"></i></span><b>${n} of ${of}</b></span>` : '<span class="muted">None yet</span>'}</td>
      ${ROLES.map(([k]) => `<td>${get(roles[k], m.of) ? `${get(roles[k], m.n)} of ${get(roles[k], m.of)}` : '<span class="muted">–</span>'}</td>`).join('')}</tr>`;
  }
  /** The lowest one, once there are enough visits for it to mean something. */
  function focus(roles) {
    const l = LIST.map(m => {
      const s = k => Object.values(roles).reduce((t, r) => t + get(r, k), 0);
      return { m, of: s(m.of), p: s(m.of) ? s(m.n) / s(m.of) : 1 };
    }).filter(x => x.of >= 5 && x.p < 0.8);
    l.sort((a, b) => a.p - b.p);
    return l.length ? `${l[0].m.work} the one to work on.` : '';
  }
  function render() {
    if (live() && !['lead', 'manager', 'admin', 'analyst'].includes(role())) {
      $('#app').innerHTML =
        `<div class="card" id="sbNotYou"><h3>Scoreboard</h3><div class="muted">The scoreboard is for pod leaders, managers and admins. Your own calls are on your phone under My calls.</div></div>`;
      return;
    }
    if (live() && !RECS.team && !S.teamAsked) {
      S.teamAsked = true;
      loadTeam(true).then(draw);
    }
    if (S.page === 'add') return renderForm();
    if (S.page === 'list') return renderList();
    if (live() && !S.data && !S.err) load();
    const d = live() ? S.data : SAMPLE,
      roles = (d && d.roles) || {},
      f = (d && d.feedback) || { all: 0, pressure: 0 },
      teams = (RECS.team && RECS.team.teams) || [],
      any = Object.values(roles).some(r => get(r, 'visits') || get(r, 'plans'));
    $('#app').innerHTML =
      `<div class="tp" id="measures"><div class="rec-top"><div><h2 class="tp-h">How visits are run</h2><p class="muted tp-sum">Look here before the sales numbers. ${esc(focus(roles))}</p></div>${tabsHTML()}</div>
      <div class="ms-pick">${live() && role() !== 'lead' && teams.length ? `<label class="lbl"><span>Pod</span><select class="input" id="msTeam"><option value="">Whole company</option>${teams.map(t => `<option value="${esc(t.id)}" ${S.team === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
        ${live() ? `<label class="lbl"><span>Time</span><select class="input" id="msWeeks">${[4, 8, 12, 26].map(n => `<option value="${n}" ${S.weeks === n ? 'selected' : ''}>Last ${n} weeks</option>`).join('')}</select></label>` : ''}</div>
      ${S.err ? `<div class="cue warn" role="alert"><p>${esc(S.err)}</p><button class="btn" data-act="msreload">Try again</button></div>` : ''}
      ${
        !d
          ? S.err
            ? ''
            : '<div class="card muted">Loading…</div>'
          : `${any ? '' : '<div class="cue"><p>No finished Whole-Home Visits in this time yet. The measures fill in as visits are finished.</p></div>'}
        <div class="card tp-table"><table class="rtable"><thead><tr><th scope="col">Measure</th><th scope="col">Everyone</th>${ROLES.map(([, n]) => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${LIST.map(m => lineHTML(m, roles)).join('')}</tbody></table></div>
        <div class="card ms-fb" id="msFeedback"><div><h3>${f.pressure === 1 ? '1 review or complaint mentions pressure' : `${f.pressure || 'No'} reviews or complaints mention pressure`}</h3><p class="muted">${f.all ? `Out of ${f.all} added in the last ${S.weeks} weeks. ` : 'None added yet. '}An early warning that the check has turned into a pitch.</p></div><div class="tp-acts"><button class="btn" data-act="mslist">See them</button>${adds() ? '<button class="btn" data-act="msadd">Add one</button>' : ''}</div></div>`
      }
      <p class="muted">${live() ? 'Only real, finished Whole-Home Visits count. Leave a practice visit out on its page, under Visits.' : 'Sample numbers. Signed in, only your real, finished Whole-Home Visits count.'}</p></div>`;
  }

  /* ---------------- reviews and complaints ---------------- */
  const PRESSURE =
    /sales pitch|\bpush(y|ed|ing)\b|pressur|hard sell|upsell|\bscar(e|ed|ing|y)\b|felt rushed|wouldn[’']t (leave|take no)|high[- ]pressure/i;
  const back = '<button class="btn small" data-act="msback">‹ How visits are run</button>';
  function renderForm() {
    const x = S.form,
      m = String(x.words || '').match(PRESSURE);
    const l = live()
      ? members().filter(p => role() !== 'lead' || p.team_id === Backend.me().team_id)
      : [
          { id: 'Sam', full_name: 'Sam' },
          { id: 'Lee', full_name: 'Lee' },
        ];
    const on = x.pressure != null ? x.pressure : !!m;
    $('#app').innerHTML =
      `<div class="tp" id="fbForm"><div>${back}<h2 class="tp-h">Add a review or complaint</h2></div><div class="card tp-form">
      <div class="tp-three"><label class="lbl"><span>What is it?</span><select class="input" data-fb="kind"><option value="review" ${x.kind === 'review' ? 'selected' : ''}>Review</option><option value="complaint" ${x.kind === 'complaint' ? 'selected' : ''}>Complaint</option></select></label>
      <label class="lbl"><span>Date</span><input class="input" type="date" data-fb="on" max="${TurnJobs.iso(new Date())}" value="${esc(x.on)}"></label>
      <label class="lbl"><span>About</span><select class="input" data-fb="who"><option value="">${role() === 'lead' && live() ? 'Pick someone' : 'Nobody in particular'}</option>${l.map(p => `<option value="${esc(p.id)}" ${x.who === p.id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></label></div>
      <label class="lbl"><span>What they said</span><textarea class="input" rows="4" maxlength="1000" data-fb="words">${esc(x.words || '')}</textarea></label><p class="muted">Leave out names, phone numbers and addresses.</p>
      <label class="ms-check"><input type="checkbox" data-fb="pressure" ${on ? 'checked' : ''}><span><b>It mentions pressure</b><small class="muted" id="fbWhy">${why(x)}</small></span></label>
      ${x.err ? `<div class="cue warn" role="alert"><p>${esc(x.err)}</p></div>` : ''}
      <div class="tp-acts"><button class="btn primary" data-act="mssave" ${x.busy ? 'disabled' : ''}>Save</button><button class="btn" data-act="msback">Cancel</button></div></div>
      <p class="muted">Only leaders, managers, admins and analysts see this. It never goes to the learning store.</p></div>`;
  }
  const why = x => {
    const m = String(x.words || '').match(PRESSURE);
    return m && x.pressure == null ? `Suggested because of “${esc(m[0].toLowerCase())}”. You decide.` : 'You decide.';
  };
  function renderList() {
    if (live() && !S.list && !S.err) loadFeedback();
    const l = live() ? S.list || [] : samples,
      name = x => x.who || (members().find(m => m.id === x.member_id) || {}).full_name || '';
    $('#app').innerHTML =
      `<div class="tp" id="fbList"><div class="rec-top"><div>${back}<h2 class="tp-h">Reviews and complaints</h2></div>${adds() ? '<button class="btn primary" data-act="msadd">Add one</button>' : ''}</div>
      ${S.err ? `<div class="cue warn" role="alert"><p>${esc(S.err)}</p></div>` : ''}
      <div class="card">${
        live() && !S.list && !S.err
          ? 'Loading…'
          : l
              .map(
                x =>
                  `<div class="ins-item" data-fbid="${esc(x.id)}"><span>${x.pressure ? '<span class="pill warn">Mentions pressure</span> ' : ''}“${esc(x.words)}”<small class="muted ms-by">${esc([cap(x.kind), name(x) && 'about ' + name(x), TurnJobs.dayShort(x.said_on)].filter(Boolean).join(' · '))}</small></span>${adds() ? (S.ask === x.id ? `<span class="tp-acts"><button class="btn small danger" data-act="msdel" data-id="${esc(x.id)}">Delete it</button><button class="btn small" data-act="mskeep">Keep it</button></span>` : `<button class="btn small" data-act="msask" data-id="${esc(x.id)}" aria-label="Delete this ${esc(x.kind)}">Delete</button>`) : ''}</div>`
              )
              .join('') || '<p class="muted">None added yet.</p>'
      }</div>${live() ? '' : '<p class="muted">Sample reviews.</p>'}</div>`;
  }
  const rpc = async (fn, args) => {
    try {
      const { error } = await Backend.db().rpc(fn, args);
      return error
        ? error.code
          ? cap(error.message) + '.'
          : 'That did not save. Check the connection and try again.'
        : '';
    } catch (e) {
      return 'That did not save. Check the connection and try again.';
    }
  };
  Object.assign(ACT, {
    mstab: a => {
      SB.tab = a.dataset.v;
      S.page = '';
      renderScoreboard();
    },
    msreload: () => {
      S.err = '';
      S.data = null;
      render();
    },
    msback: () => {
      S.page = '';
      S.err = '';
      render();
    },
    mslist: () => {
      S.page = 'list';
      S.list = null;
      render();
    },
    msadd: () => {
      S.page = 'add';
      S.form = { kind: 'review', on: TurnJobs.iso(new Date()), who: '', words: '', pressure: null };
      render();
    },
    msask: a => {
      S.ask = a.dataset.id;
      renderList();
    },
    mskeep: () => {
      S.ask = null;
      renderList();
    },
    msdel: async a => {
      const err = live() ? await rpc('remove_feedback', { p_id: a.dataset.id }) : '';
      if (err) return toast(err);
      if (!live()) samples = samples.filter(x => x.id !== a.dataset.id);
      S.ask = null;
      S.list = null;
      S.data = null;
      render();
    },
    mssave: async () => {
      const x = S.form,
        words = String(x.words || '').trim(),
        pressure = x.pressure != null ? x.pressure : PRESSURE.test(words);
      x.err = !words
        ? 'Type what they said first.'
        : !x.on
          ? 'Pick the date.'
          : live() && role() === 'lead' && !x.who
            ? 'Pick who it’s about.'
            : '';
      if (!x.err && live()) {
        x.busy = true;
        renderForm();
        x.err = await rpc('add_feedback', {
          p_kind: x.kind,
          p_on: x.on,
          p_member: x.who || null,
          p_words: words,
          p_pressure: pressure,
        });
        x.busy = false;
      } else if (!x.err)
        samples = [{ id: 's' + Date.now(), kind: x.kind, said_on: x.on, who: x.who, words, pressure }].concat(samples);
      if (x.err) return renderForm();
      S.page = 'list';
      S.list = null;
      S.data = null;
      toast('Added');
      render();
    },
  });
  document.addEventListener('input', e => {
    const k = (e.target.dataset || {}).fb;
    if (!k || !S.form) return;
    S.form[k] = k === 'pressure' ? e.target.checked : e.target.value;
    S.form.err = '';
    const old = document.querySelector('#fbForm [role=alert]');
    if (old) old.remove();
    if (k !== 'words' || S.form.pressure != null) return;
    const box = document.querySelector('[data-fb=pressure]');
    box.checked = PRESSURE.test(S.form.words);
    $('#fbWhy').innerHTML = why(S.form);
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'msTeam') S.team = e.target.value;
    else if (e.target.id === 'msWeeks') S.weeks = +e.target.value;
    else return;
    S.data = null;
    render();
  });

  /* ---------------- one visit: count it or not ---------------- */
  const out = {}; // visit id -> true when it is left out, null while asking
  /** On a finished Whole-Home Visit's page: a practice visit can be left out of the measures. */
  function visitHTML(i) {
    const d = (i.field_data || {}).data || {};
    if (!d.v_lead || i.status !== 'completed') return '';
    if (!(i.id in out)) {
      out[i.id] = null;
      Backend.db()
        .from('visits_left_out')
        .select('interaction_id')
        .eq('interaction_id', i.id)
        .then(
          r => {
            out[i.id] = !!(r && r.data && r.data.length);
            const el = document.querySelector('#msCount input');
            if (el) {
              el.checked = !out[i.id];
              el.disabled = !adds();
            }
          },
          () => delete out[i.id]
        );
    }
    return `<div class="card" id="msCount" style="grid-column:1/-1"><label class="ms-check"><input type="checkbox" data-mscount="${esc(i.id)}" ${out[i.id] ? '' : 'checked'} ${out[i.id] == null || !adds() ? 'disabled' : ''}><span><b>Count this visit in the numbers</b><small class="muted">Off for a practice visit, so it isn’t in “How visits are run”.</small></span></label></div>`;
  }
  document.addEventListener('change', async e => {
    const id = (e.target.dataset || {}).mscount;
    if (!id) return;
    const el = e.target,
      off = !el.checked;
    el.disabled = true;
    const err = await rpc('leave_out_visit', { p_id: id, p_out: off });
    el.disabled = false;
    if (err) {
      el.checked = off;
      return toast(err);
    }
    out[id] = off;
    S.data = null;
    toast(off ? 'Left out of the numbers' : 'Counted in the numbers');
  });
  return { render, tabsHTML, visitHTML };
})();
window.VISITNUM = VISITNUM;
