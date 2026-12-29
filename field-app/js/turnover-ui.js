/* =========================================================
   Whole-Home Coach: turnovers on screen (0.53.0; field app only)
   ---------------------------------------------------------
   The rules, the lists and the sending are in js/turnover-send.js. This draws:
     any step   one prompt with every reason (promptHTML)
     step 8     what is turned over and what still should be (cardHTML)
     a page     setting the visit, what was sent, and the handoff inside a visit (pageHTML)
     step 10    a salesperson holding the prices and bonuses open for the second visit (holdHTML)
     Today      what was turned over to this person, and what they turned over (todayHTML, handoffHTML)
     the end    a water call can't finish without a test, a visit set, or their no (stop, stopHTML)
   The open page is F.turnPage: {at: 'set', id, key, to, day, other, part, words, decides, promised, err} |
   {at: 'sent', id} | {at: 'from'}. A replacement price never shows on any of these.
   ========================================================= */
const TURNUI = (() => {
  const T = TURNS,
    low = T.low;
  const btn = (act, label, attrs = '', cls = '') =>
    `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${esc(label)}</button>`;
  const say = (label, text) => `<div class="cue"><div class="v-say"><span>${label}</span><p>${text}</p></div></div>`;
  const note = t => `<p class="q-help">${t}</p>`;
  const pill = ([t, c]) => `<span class="pill ${c}">${esc(t)}</span>`;
  const line = (l, v) => (v ? `<div class="v-line tn-line"><span>${l}</span><b>${v}</b></div>` : '');
  const field = (id, label, value, max, holder = '', help = '') =>
    `<div><label for="${id}"><b>${label}</b></label><input class="input" id="${id}" data-tn="${id.slice(2).toLowerCase()}" maxlength="${max}" value="${esc(value || '')}" placeholder="${esc(holder)}">${help ? note(help) : ''}</div>`;
  const quote = t => `“${esc(String(t).replace(/^[“"]|[”"]$/g, ''))}”`;
  const page = () => F.turnPage || null;
  const redraw = keep => {
    renderField._keep = !!keep;
    renderField();
  };

  /* ---------------- the words to say ---------------- */
  const twoDays = () =>
    T.days()
      .slice(0, 2)
      .map(d => new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' }))
      .join(' or ');
  /** The process's words for the main reason. who: the person to name, or null. */
  function words(r, who) {
    const n = who ? esc(T.first(who.name)) : 'someone from our team',
      N = who ? n : 'Someone from our team',
      ask = `Would ${twoDays()} work better`;
    if (r.k === 'water')
      return `The only way to know what’s in your water is to test it. ${ask} for ${n} to come and do that?`;
    if (r.k === 'asked')
      return `That’s a good question, and I want you to get a real answer, not a guess. ${N} can measure the home and show you what your options would cost. ${ask}?`;
    if (r.k === 'repair')
      return `This is a big repair. Before you decide, I’d like you to see your other options side by side. ${ask} for ${n} to go over them?`;
    if (/^age_/.test(r.k))
      return `${esc(r.title.replace(/^The /, 'Your '))}. ${r.sound ? 'It’s working today, and ' : ''}I’d like you to have a plan before you need one. ${N} can go over your options, so you can decide when the time is right. ${ask}?`;
    return `I could guess at this, but ${n} does this every day, and I want you to get the right answer. ${ask}?`;
  }
  const RANK = ['water', 'asked', 'repair'];
  const main = l => l.slice().sort((a, b) => (RANK.indexOf(a.k) + 1 || 9) - (RANK.indexOf(b.k) + 1 || 9))[0];
  const reasonsHTML = l =>
    `<div class="tn-why">${l.map(r => `<p><b>${esc(r.title)}</b><br><span class="muted">${esc(r.sub)}</span></p>`).join('')}</div>`;

  /* ---------------- the prompt ---------------- */
  function promptHTML(s) {
    if (page() || s.special === 'v_repair' || s.special === 'v_options' || stopHTML(s)) return '';
    const steps = visibleSteps(),
      atHome = steps.indexOf(s) >= steps.findIndex(x => x.special === 'v_areas');
    const l = T.prompt().filter(r => (r.k !== 'water' || atHome) && !(r.k === 'repair' && s.special === 'v_fix'));
    if (!l.length) return '';
    const m = main(l),
      j = T.split(m.key),
      water = m.k === 'water',
      who = T.likely(j),
      rest = l.filter(r => r !== m);
    return `<section class="q qe-saying" id="askTurn"><div class="v-say"><span>${water ? 'They called about their water' : j.kind === 'repair' ? 'Bring in someone for the repair' : 'Bring in a salesperson'}</span><h3>${esc(m.title)}</h3></div>
      <p>${esc(m.sub)}</p>${rest.length ? reasonsHTML(rest) : ''}
      <p class="v-big">“${words(m, who)}”</p>
      <div class="v-two">${btn('tnset', water ? `Set the test${who ? ' with ' + T.first(who.name) : ''}` : 'Set it up now', `data-key="${m.key}"`, 'primary')}${water ? btn('tnno', 'They said no', `data-key="${m.key}"`) : btn('tnlater', 'Not now')}</div></section>`;
  }

  /* ---------------- step 8 ---------------- */
  function sentHTML(t) {
    const v = T.view(t),
      open = ['waiting', 'calendar', 'canceled'].includes(v.status);
    return `<div class="tn-sent" data-turn="${esc(t.id)}"><div class="v-top"><b>${esc(T.jobName(t))}${v.name ? ', with ' + esc(v.name) : ''}</b>${pill(T.pillOf(v))}</div>
      <p>${esc(T.when(v))}${v.name ? '' : '. Your leader picks who goes.'}</p>
      <div class="v-chips">${open ? btn('tnchange', 'Change it', `data-id="${esc(t.id)}"`) + btn('tnback', 'Take it back', `data-id="${esc(t.id)}"`) : ''}</div></div>`;
  }
  /** What to turn over, and what is. Technicians, plumbers and electricians always see it; salespeople too. */
  function cardHTML() {
    const jobs = T.open(),
      all = jobs.flatMap(j => j.reasons),
      no = T.said(),
      mine = T.list().filter(t => t.status === 'waiting');
    const row = r => {
      const x = r.area && HH.areaRating(r.area);
      return `<div class="v-row"><div><b>${esc(r.title)}</b><small>${esc(r.sub)}</small></div>${x ? HH.ratingPill(x.level) : ''}</div>`;
    };
    const m = all.length ? main(all) : null;
    return `<section class="q" id="turnover" data-fid="v_turn"><div class="q-label"><span>Turn this over</span></div>${mine.map(sentHTML).join('')}
      ${
        m
          ? `<div>${all.map(row).join('')}</div>${say('Say this', `“${words(m, T.likely(T.split(m.key)))}”`)}
        <div class="v-two">${btn('tnset', 'Set the visit', `data-key="${m.key}"`, 'primary')}${btn('tnno', 'They said no', 'data-key="all"')}</div>`
          : ''
      }
      ${
        no.length
          ? `<div class="v-top"><p class="v-saved">They said no to: ${esc(
              no
                .map(T.jobName)
                .map((x, i) => (i ? low(x) : x))
                .join(', ')
            )}</p>${btn('tnundo', 'They changed their mind')}</div>`
          : ''
      }
      ${m ? '' : `<div class="v-top">${note(mine.length || no.length ? 'Nothing else needs turning over.' : 'Nothing needs turning over.')}${btn('tnset', 'Turn something over', `data-key="${T.allJobs()[0].key}"`)}</div>`}</section>`;
  }

  /* ---------------- setting the visit ---------------- */
  const KEEP = ['to', 'day', 'part', 'words', 'decides', 'promised'];
  function openSet(key, id) {
    const old = id ? T.list().find(t => t.id === id) : null,
      last = T.sent()[0] || {};
    F.turnPage = old
      ? Object.assign({ at: 'set', id, key: old.key }, Object.fromEntries(KEEP.map(k => [k, T.view(old)[k]])))
      : {
          at: 'set',
          key,
          to: (T.likely(T.split(key)) || {}).id,
          words: F.data.e_top_pain || (F.turn && F.turn.doc.words) || (F.turnPage || {}).words || F.asked || '',
          decides: last.decides || (F.turn && F.turn.doc.decides) || '',
        };
  }
  function setHTML(p) {
    const j = T.split(p.key),
      l = T.people(j),
      who = l.find(x => x.id === p.to),
      m = main(T.reasons().filter(r => r.key === p.key)),
      days = T.days(),
      pick = (act, on, label, attrs, sub) =>
        `<button type="button" class="btn ${on ? 'on' : ''}" data-act="${act}" aria-pressed="${!!on}" ${attrs}>${sub ? `<span><b>${esc(label)}</b><small>${esc(sub)}</small></span>` : esc(label)}</button>`;
    const covers = x =>
      x.role === 'tech'
        ? Trades.name(x.trade || 'hvac')
        : (x.sell_trades || []).map(Trades.name).join(', ') || 'Every trade';
    const jobs = T.allJobs();
    if (!jobs.some(x => x.key === p.key)) jobs.unshift(j);
    const other = p.day && !days.includes(p.day);
    return `<section class="q tn-form"><div><label for="tnFor"><b>What is it for?</b></label><select class="select input" id="tnFor" data-tn="key">${jobs.map(x => `<option value="${x.key}" ${x.key === p.key ? 'selected' : ''}>${esc(T.jobName(x))}</option>`).join('')}</select></div>
      <div role="group" aria-label="Who should come?"><b>Who should come?</b><div class="tn-who">${l.map(x => pick('tnto', x.id === p.to, T.first(x.name), `data-id="${esc(x.id)}"`, covers(x))).join('')}${pick('tnto', !who, 'Whoever is best', 'data-id=""', 'Your leader picks')}</div>
      ${l.length ? '' : note(`Nobody on your team is approved for ${esc(low(j.kind === 'test' ? 'Water' : Trades.name(j.trade)))} yet, so your leader picks.`)}</div>
      ${
        who
          ? say(
              `Why ${esc(T.first(who.name))}, and one true thing about them`,
              `“I could guess at this, but ${esc(T.first(who.name))} does this every day, and I want you to get the right answer.${who.vouch ? ' ' + esc(who.vouch) : ''}”${who.vouch ? '' : ` <span class="muted">Then say one true thing about ${esc(T.first(who.name))}, in your own words.</span>`}`
            )
          : m
            ? say('Say this', `“${words(m, null)}”`)
            : ''
      }
      <div role="group" aria-label="When did they say yes to?"><b>When did they say yes to?</b><div class="tn-days">${days.map(d => pick('tnday', p.day === d && !p.other, T.dayShort(d), `data-day="${d}"`)).join('')}${pick('tnother', p.other || other, 'Another day', '')}</div>
      ${p.other || other ? `<div><label for="tnDay" class="sr">The day</label><input class="input" type="date" id="tnDay" data-tn="day" min="${T.iso(new Date())}" value="${esc(p.day || '')}"></div>` : ''}
      <div class="tn-parts">${Object.entries(T.PARTS)
        .map(([k, x]) => pick('tnpart', p.part === k, `${x.name}, ${x.hours}`, `data-part="${k}"`))
        .join('')}</div></div></section>
      <section class="q tn-form">${field('tnWords', 'Their words', p.words, 300, 'The upstairs bedroom is an oven', 'Fix it if it isn’t what they said.')}
      ${field('tnDecides', 'Who decides, and when they’re home', p.decides, 160, 'Both of them, after 5')}
      ${field('tnPromised', 'Anything you promised', p.promised, 200, 'You’ll bring the attic photos')}</section>
      ${p.err ? `<p class="v-err" role="alert">${esc(p.err)}</p>` : ''}
      <div class="v-two">${btn('tnsend', p.id ? 'Save the change' : who ? `Send it to ${T.first(who.name)}` : 'Send it to your leader', '', 'primary')}${p.id ? btn('tnclose', 'Keep it as it was') : btn('tnno', 'They said no', `data-key="${p.key}"`)}</div>`;
  }
  function sentPageHTML(t) {
    const v = T.view(t),
      n = v.name ? esc(v.name) : 'The next person',
      noSignal = T.pillOf(v)[0] === 'Waiting for signal',
      set = v.day && v.part;
    return `<section class="q"><div class="v-top"><h3>${esc([v.name || 'Your leader picks', T.when(v)].filter(Boolean).join(' · '))}</h3>${pill(T.pillOf(v))}</div>
      <p>${noSignal ? 'There’s no signal right now. It’s saved on this device and sends itself later.' : 'The office puts it on the calendar and confirms the time. You’ll see it here when they do.'}</p>
      <div class="v-say"><span>What ${v.name ? n : 'they'} can see</span><p>Why they called, their words, who decides, the ages and photos, the ratings, the home plan and what you promised.</p></div>
      <div class="v-chips">${btn('tnchange', 'Change it', `data-id="${esc(t.id)}"`)}${btn('tnback', 'Take it back', `data-id="${esc(t.id)}"`)}</div></section>
      ${set ? say('Say this', `“You’re set for ${esc(T.when(v).replace(/, (\w+)$/, ', in the $1'))}, with ${v.name ? n : 'someone from our team'}. ${v.name ? n : 'They'} will already know what you told me, so you won’t have to start over.”`) : ''}`;
  }

  /* ---------------- the pages, instead of the step ---------------- */
  function pageHTML(s) {
    const p = page();
    if (!p || s !== curStep()) return '';
    const t = p.id && T.list().find(x => x.id === p.id),
      from = p.at === 'from' && F.turn;
    if ((p.at === 'sent' && !t) || (p.at === 'from' && !from)) return '';
    const v = t && T.view(t);
    const [h, body, done] = from
      ? [
          `What ${from.from || 'they'} found`,
          handoffBody(Object.assign({ words: from.doc.words }, from), (F.home || {}).photos),
          'Back to the visit',
        ]
      : p.at === 'sent'
        ? [v.name ? `${v.name} has what they need` : 'Your leader has what they need', sentPageHTML(t), 'Done']
        : ['Set the visit before you leave', setHTML(p), 'Not now'];
    return `<div class="ph-head"><div class="ph-head-row"><button class="iconbtn" data-act="tnclose" aria-label="Back">‹</button><span class="eyebrow" style="flex:1">Step ${F.idx + 1} of ${visibleSteps().length} · ${esc(s.title)} · Turnover</span></div>
      <div class="ph-head-row"><h2>${esc(h)}</h2></div></div>
      ${recBarHTML()}<div class="ph-body" id="turnPage">${body}</div><div class="ph-foot">${btn('tnclose', done, '', p.at === 'set' ? '' : 'primary')}</div>`;
  }

  /* ---------------- step 10: two salespeople, one bundle ---------------- */
  function holdHTML() {
    const e = HH.shownEst(),
      l = T.sent().filter(t => t.kind !== 'repair');
    if (!e || !l.length) return '';
    return l
      .map(t => {
        const v = T.view(t),
          n = v.name ? esc(v.name) : 'the next person',
          what = low(Trades.name(t.trade));
        return `<section class="q" data-hold="${esc(t.id)}"><div class="v-top"><h3>${esc(Trades.name(t.trade))}${v.name ? `, with ${n}` : ''}</h3>${pill(v.status === 'waiting' ? [`Set for ${T.dayShort(v.day)}`, 'info'] : T.pillOf(v))}</div>
        <p>You stay their main contact. The plan and this bundle stay yours, and ${n} adds the ${esc(what)}.</p>
        <p class="tn-open"><b>Prices and bonuses stay open until ${HH.dateText(e.until)},</b> or until ${v.name ? n + '’s' : 'that'} visit is done if that’s later.</p>
        ${say('Say this', `“You can go ahead with this today. If you decide to add the ${esc(what)} after ${v.name ? n : 'they'} ${t.kind === 'test' ? 'tests it' : 'goes over it'}, it counts toward your free bonuses, the same as if you’d done it all today.”`.replace('they tests', 'they test').replace('they goes', 'they go'))}</section>`;
      })
      .join('');
  }

  /* ---------------- a water call ---------------- */
  const waterOpen = () =>
    VISIT.active() &&
    T.waterLead() &&
    !(T.canTest() && T.tested()) &&
    !T.sent()
      .concat(T.said())
      .some(t => t.key === 'test:water');
  /** True when the visit can't finish yet; the reason shows on top of the last step. */
  function stop() {
    if (!waterOpen()) return false;
    F.turnStop = true;
    redraw();
    return true;
  }
  function stopHTML(s) {
    if (!F.turnStop || !waterOpen()) return '';
    const vs = visibleSteps();
    if (vs.indexOf(s) !== vs.length - 1) return '';
    return `<section class="q v-hold" id="waterStop" role="alert"><h3>Every water call includes a test</h3><p>Before you finish: ${T.canTest() ? 'test the water' : 'set a visit for the test'}, or tap what they said.</p>
      <div class="v-chips">${T.canTest() ? btn('vgoto', 'Go to the water test', 'data-sid="x_assessment"', 'primary') : btn('tnset', 'Set the test', 'data-key="test:water"', 'primary')}${btn('tnno', 'They said no to a test', 'data-key="test:water"')}</div></section>`;
  }

  /* ---------------- the next person: the first steps of their visit ---------------- */
  const opening = t =>
    `“${esc(t.from || 'My teammate')} told me${t.words ? `: ‘${esc(String(t.words).replace(/[.]+$/, ''))}.’` : ' why you called.'} Did I get that right?”`;
  function fromHTML(s) {
    if (!F.turn || visibleSteps().indexOf(s) > 4) return '';
    return `<section class="q" id="turnFrom">${say('Start here, not from the beginning', opening({ from: F.turn.from, words: F.turn.doc.words }))}<div class="v-chips">${btn('tnfrom', `See what ${F.turn.from || 'they'} found`)}</div></section>`;
  }

  /* ---------------- everything the next person needs ---------------- */
  let more = false; // every area, or the four that matter most
  function handoffBody(t, photos) {
    const d = t.doc || {},
      sc = t.scorecard,
      from = esc(t.from || 'the last person'),
      list = l =>
        (l || []).map(r => `${esc(r.t)}${r.s ? `. <span class="muted">${esc(r.s)}</span>` : ''}`).join('<br>');
    const areas = sc ? sc.areas.slice().sort((a, b) => b.l - a.l) : [],
      shown = more ? areas : areas.slice(0, 4);
    const col = (c, name) => {
      const l = ((sc && sc.plan) || []).filter(i => i.c === c).map(i => i.n || i.k);
      return line(`<b>${name}</b>`, esc(l.map((x, i) => (i ? low(x) : x)).join(', ')));
    };
    const b = d.bundle;
    return `<section class="q" id="tnWordsCard"><span class="muted"><b>In their words</b></span>${d.words ? `<p class="tn-words">${quote(d.words)}</p>` : '<p class="muted">Nothing written down.</p>'}
      <div>${line('Why they called', esc(d.why))}${line('Why it’s yours', list(d.reasons))}${line('Who decides', esc(d.decides))}${line('How they like to decide', esc(d.how))}${line(`What ${from} promised`, esc(d.promised))}${(d.repairs || []).map(r => line(`Repair: ${esc(r.name)}`, `${r.price == null ? 'No price given' : money(r.price)}${r.yes ? ', approved' : ', not approved'}`)).join('')}</div></section>
      ${b ? `<section class="q" id="tnBundle"><b>${b.sold ? `Already approved with ${from}` : `${from} showed them an estimate`}</b>${b.sold ? `<div>${b.rows.map(r => line(esc(r.name), money(r.price))).join('')}${line('Total', money(b.total))}</div>` : ''}${note(b.sold ? 'What you add counts toward the same bonuses.' : 'They haven’t said yes to it yet. The same prices and bonuses hold for you.')}</section>` : ''}
      ${
        areas.length
          ? `<section class="q" id="tnAreas"><b>What ${from} found</b><div>${shown
              .map(a => {
                const m = a.k.split(':')[0],
                  src = a.photo && (photos || {})[a.photo];
                return `<div class="sc-row">${HOMECARD.picHTML(m, src ? { src } : null, a.n)}<div class="sc-what"><b>${esc(a.n)}</b><p>${esc([a.a != null && `${a.a} year${a.a === 1 ? '' : 's'} old.`, a.w].filter(Boolean).join(' '))}</p></div>${HH.ratingPill(a.l)}</div>`;
              })
              .join(
                ''
              )}</div>${areas.length > 4 && !more ? btn('tnmore', `See all ${areas.length} areas`) : ''}</section>
        <section class="q" id="tnPlan"><b>Their home plan</b><div>${col('now', 'Now')}${col('year', 'Next 12 months')}${col('later', 'One to five years')}</div></section>`
          : `<section class="q"><p class="muted">There’s no scorecard for this home yet.</p></section>`
      }`;
  }

  /* ---------------- Today ---------------- */
  let open = null; // the handoff on screen: {t, photos, job, busy, err}
  const { home } = TurnJobs;
  function todayHTML() {
    const l = T.incoming().filter(
        t => t.status !== 'canceled' && !(F.turn && F.turn.id === t.id && F.screen !== 'sync')
      ),
      out = T.outgoing().slice(0, 5);
    const card = (t, i) => {
      const small = `${esc(T.jobName(t))} · job ${esc(t.job || '')} · from ${esc(t.from || '')}`,
        day = T.when(t) || 'No day yet';
      return i
        ? `<section class="q" data-in="${esc(t.id)}"><div class="v-top"><div><h3>${esc(home(t))}</h3><span class="muted">${small}</span></div>${pill(T.pillOf(t))}</div><div class="v-top"><b>${esc(day)}</b>${btn('tnopen', 'Open', `data-id="${esc(t.id)}" aria-label="Open ${esc(home(t))}"`)}</div></section>`
        : `<section class="q" data-in="${esc(t.id)}"><div class="v-top"><div><h3>${esc(home(t))}</h3><span class="muted">${small}</span></div>${pill(T.pillOf(t))}</div><b>${esc(day)}</b>${t.words ? `<p class="v-big">${quote(t.words)}</p>` : ''}${btn('tnopen', `See what ${t.from || 'they'} found`, `data-id="${esc(t.id)}"`, 'primary')}</section>`;
    };
    const done = t => {
      const r = t.result || {};
      return t.status === 'done' && r.added && r.added.length
        ? `They added: ${esc(r.added.map((x, i) => (i ? low(x) : x)).join(', '))}${r.total ? ', ' + money(r.total) : ''}`
        : t.status === 'done'
          ? esc(r.outcome || 'No outcome recorded')
          : esc(T.when(t));
    };
    return `${l.length ? `<div class="secthead" style="margin-top:28px"><span>Turned over to you</span></div><div class="tn-list" id="turnIn">${l.map(card).join('')}</div>` : ''}
      ${out.length ? `<div class="secthead" style="margin-top:28px"><span>You turned over</span></div><section class="q" id="turnOut">${out.map(t => `<div class="v-row"><div><b>${esc(home(t))} · ${esc(T.jobName(t))}${t.to ? ', ' + esc(t.to) : ''}</b><small>${done(t)}</small></div>${pill(T.pillOf(t))}</div>`).join('')}</section>` : ''}`;
  }
  const handoffOpen = () => !!open;
  function renderHandoff() {
    const { t, photos, job, err } = open,
      going = F.job && F.t0 && F.screen !== 'sync';
    $('#app').innerHTML =
      `<div class="page tn-page" id="handoff"><div class="ph-head-row"><button class="iconbtn" data-act="tnhome" aria-label="Back to Today">‹</button><span class="eyebrow">${esc(['From ' + (t.from || 'your team'), T.when(t)].filter(Boolean).join(' · '))}</span></div>
      <div class="v-top"><h1 class="hello">${esc(home(t))}</h1>${pill(T.pillOf(t))}</div>
      ${handoffBody(t, photos)}
      ${say('Start here, not from the beginning', opening({ from: t.from, words: (t.doc || {}).words }))}
      <section class="q tn-form"><div><label for="tnJob"><b>Job number</b></label><input class="input mono" id="tnJob" maxlength="40" autocomplete="off" value="${esc(job)}">${note('Change it if your visit has a job number of its own.')}</div>
      ${err ? `<p class="v-err" role="alert">${esc(err)}</p>` : ''}
      ${btn('tnstart', 'Start this visit', going ? 'disabled' : '', 'primary')}${note(going ? 'Finish the visit in progress first.' : 'The scorecard and their words are already in it. Look again only at what you’ll price.')}</section></div>`;
  }

  /* ---------------- taps ---------------- */
  const tap = (fn, keep) => a => {
    fn(a.dataset, page());
    persistVisit();
    redraw(keep);
  };
  Object.assign(ACT, {
    tnset: tap(x => {
      T.settle(T.prompt());
      openSet(x.key);
    }),
    tnlater: tap(() => T.settle(T.prompt()), true),
    tnno: tap(x => {
      T.no(x.key === 'all' ? T.open().map(j => j.key) : [x.key]);
      F.turnPage = null;
    }),
    tnundo: tap(() => T.undoNo(), true),
    tnchange: tap(x => openSet(null, x.id)),
    tnback: tap(x => {
      T.takeBack(x.id);
      F.turnPage = null;
      toast('Taken back');
    }),
    tnclose: tap((x, p) => {
      F.turnPage = null;
      return p;
    }),
    tnfrom: tap(() => (F.turnPage = { at: 'from' })),
    tnto: tap((x, p) => (p.to = x.id), true),
    tnday: tap((x, p) => Object.assign(p, { day: x.day, other: false, err: '' }), true),
    tnother: tap((x, p) => (p.other = true), true),
    tnpart: tap((x, p) => Object.assign(p, { part: x.part, err: '' }), true),
    tnsend: tap((x, p) => {
      if (!T.isDay(p.day) || !p.part || p.day < T.iso(new Date())) {
        p.err = 'Pick the day and the time they said yes to.';
        return;
      }
      const t = T.put(p);
      F.turnPage = { at: 'sent', id: t.id };
    }),
    tnmore: () => {
      more = true;
      if (open && V.view === 'today') renderHandoff();
      else redraw(true);
    },
    tnhome: () => {
      open = null;
      renderToday();
      window.scrollTo(0, 0);
    },
    tnopen: async a => {
      const t = await T.get(a.dataset.id);
      if (!t) return toast('This one can’t be opened right now. Check your signal and try again.');
      more = false;
      open = { t, photos: {}, job: t.job || '' };
      renderHandoff();
      window.scrollTo(0, 0);
      const now = open;
      now.photos = await HOMES.photos(t.scorecard);
      if (open === now && Object.keys(now.photos).length && document.activeElement.id !== 'tnJob') renderHandoff();
    },
    tnstart: () => {
      const job = $('#tnJob').value.trim();
      open.job = job;
      open.err = nvValidate({ job, type: 'x', state: US_STATES[0] }).job || '';
      if (open.err) return renderHandoff();
      const t = open.t;
      open = null;
      applyPendingProc();
      T.start(t, job);
    },
  });
  document.addEventListener('input', e => {
    const k = (e.target.dataset || {}).tn,
      p = page();
    if (!k || !p || k === 'key') return;
    p[k] = e.target.value;
    persistVisit();
  });
  document.addEventListener('change', e => {
    const k = (e.target.dataset || {}).tn,
      p = page();
    if (!p || !['key', 'day'].includes(k)) return;
    p[k] = e.target.value;
    if (k === 'key') p.to = (T.likely(T.split(p.key)) || {}).id;
    redraw(true);
  });

  /* ---------------- demo values ---------------- */
  function demoFill() {
    if (T.sent().length || T.said().length) return;
    const j = T.open()[0] || T.split(T.allJobs()[0].key);
    openSet(j.key);
    T.put(
      Object.assign(F.turnPage, {
        day: T.days()[1],
        part: 'morning',
        words: F.turnPage.words || 'The upstairs is like an oven',
      })
    );
    F.turnPage = null;
  }
  return {
    promptHTML,
    cardHTML,
    pageHTML,
    holdHTML,
    stop,
    stopHTML,
    fromHTML,
    todayHTML,
    handoffOpen,
    renderHandoff,
    demoFill,
  };
})();
window.TURNUI = TURNUI;
