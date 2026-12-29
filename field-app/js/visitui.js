/* =========================================================
   Whole-Home Coach: The Whole-Home Visit on screen (0.50.0; field app only)
   ---------------------------------------------------------
   The screens this visit's steps have of their own. The rules (who sees what, when prices open) are in
   js/visit-template.js, the options and their prices in js/homehealth.js, and the table close in js/table-close.js.
     step 1   why they called: the lead card            step 8   three options, or the repair and the turnover
     step 4   what a no to the health check changes     step 10  the estimate, or today's repair
     step 6   the areas of the home, one at a time
     step 7   the scorecard (js/scorecard.js, with the home plan in step 8 and the PDF in step 12)
   What is open on screen is kept in F.v: {at: step id, area, part, edit: option id, ask: the table close form}.
   Answers are in F.data with every other answer: v_repairs [{id, name, note}], v_price and v_yes by repair.
   ========================================================= */
const VISITUI = (() => {
  const D = () => F.data;
  const ui = () => F.v || (F.v = {});
  const filled = v => v != null && v !== '' && !(Array.isArray(v) && !v.length);
  const areaName = m => (m === 'load' ? 'Heat load' : LeadCards.AREAS[m]);
  const low = t => t.charAt(0).toLowerCase() + t.slice(1);
  const btn = (act, label, attrs = '', cls = '') =>
    `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${esc(label)}</button>`;
  const card = (body, id = '') => `<section class="q" ${id ? `id="${id}"` : ''}>${body}</section>`;
  const title = (t, right = '') => `<div class="q-label"><span>${t}</span>${right}</div>`;
  const say = (label, text) => `<div class="v-say"><span>${label}</span><p>${text}</p></div>`;
  const note = t => `<p class="q-help">${t}</p>`;
  const pill = (t, c = 'plain') => `<span class="pill ${c}">${esc(t)}</span>`;
  const goTo = (id, label) => btn('vgoto', label, `data-sid="${id}"`);
  const field = id => (fieldById(id) || {}).f;

  /* ---------------- answers that follow from the others ---------------- */
  const tuneUpLeft = () => VISIT.tuneUp().reduce((t, s) => t + stepStatus(s).missing, 0);
  /** Is this area looked at? With several systems, all of them; for the full tune-up, every required check too. */
  function checked(m) {
    const r = HH.areaRating(m);
    return !!r && r.all && !(m === 'hvac' && VISIT.fullTuneUp() && tuneUpLeft());
  }
  const mine = () => HH.options().find(o => o.kept && o.id === HH.state().mine) || null;
  const priced = o => o.priced && VISIT.pricesOpen();
  function prepare(s) {
    if (ui().at !== s.id) F.v = { at: s.id };
    const d = D();
    if (s.fields.some(f => f.type === 'lead') && !F.vSuggested) {
      F.vSuggested = true; // the booking picks a card once; the rep can always change it
      const c = LeadCards.suggest(J().booked);
      if (c && !d.v_lead) d.v_lead = c.id;
    }
    if (window.HOMES) HOMES.load(); // what we found here last time
    VISIT.sync(); // the lead card comes first: everything below depends on it
    if (VISIT.fullTuneUp() && d.f_systype) HH.bag('hvac').sysType = /^Heat pump/.test(d.f_systype) ? 'hp' : 'ac';
    const areas = VISIT.areas(),
      out = { v_checked: areas.length && areas.every(checked) ? 'done' : '' };
    Object.assign(out, turnData());
    if (VISIT.tech()) out.e_choice = d.v_price_shown || filled(d.v_yes) || d.e_choice ? techChoice() : '';
    else {
      if (s.special === 'v_close' && VISIT.pricesOpen()) HH.freezeOptions();
      const kept = HH.options().filter(o => o.kept),
        pick = mine();
      if (s.special === 'v_options' || d.e_two)
        out.e_two = kept.length && kept.length < 3 ? kept.map(o => o.title).join(' and ') : '';
      out.e_choice = pick ? pick.title : openQuestion();
      TABLECLOSE.check(pick);
      F.chosen = pick ? pick.id : null;
    }
    VISIT.sync(out);
    if (window.QEUI) QEUI.sync(s); // every step listens: an area they bring up on the walk counts
  }
  /** What was turned over, for the finish line of step 8, the job notes and the measures (reasons only, never words). */
  function turnData() {
    const d = D(),
      t = TURNS.sent(),
      v = t.length ? TURNS.view(t[0]) : {},
      over = overLimit(),
      out = {
        v_why_turn: TURNS.reasons()
          .filter(r => r.ask)
          .map(r => r.k),
        v_over: over.length && d.v_over ? { total: over.reduce((n, r) => n + r.price, 0) } : '',
      };
    if (!out.v_why_turn.length) out.v_why_turn = '';
    if (!VISIT.tech()) return out;
    const at8 = F.idx >= visibleSteps().findIndex(s => s.special === 'v_repair');
    return Object.assign(out, {
      v_turn: t.length
        ? 'Set for a day'
        : TURNS.said().length
          ? 'They said not now'
          : at8 && !TURNS.open().length
            ? 'Nothing to turn over'
            : '',
      v_turn_day: TURNS.dayText(v.day),
      v_turn_time: v.part ? TURNS.PARTS[v.part].name : '',
      v_turn_words: t.length ? t[0].words : '',
    });
  }
  const openQuestion = () => (D().e_open && D().e_open !== 'None' ? 'Still open: ' + low(D().e_open) : '');

  /* ---------------- headings ---------------- */
  function head(s) {
    if (s.key === 'discovery') return VISITASK.head();
    if (planOn() && ['v_options', 'v_repair'].includes(s.special)) return 'Build the home plan together';
    if (s.special === 'v_score' && VISIT.health() === 'yes') return 'Their scorecard, healthy first';
    return ownHead(s);
  }
  /** The home plan comes first in step 8, once something is on the scorecard. */
  const planOn = () => VISIT.health() === 'yes' && !ui().edit && !!HOMECARD.rows().length;
  function ownHead(s) {
    if (s.special === 'v_options') {
      const n = HH.options().length;
      return n === 3 ? CT(s.head) : n === 2 ? 'Which of these fits best?' : 'What you called about';
    }
    if (s.special === 'v_close' && HH.options().filter(o => o.kept).length !== 2) return 'Your estimate';
    if (s.special === 'v_fix' && VISIT.pricesOpen() && overLimit().length && !D().v_over)
      return 'Two ways to handle this';
    if (!s.head) return esc(s.title);
    return VISIT.card() || !/\{\{their_reason\}\}/.test(s.head) ? CT(s.head) : 'Start with their reason';
  }

  /* ---------------- step 1: why they called ---------------- */
  const topHTML = s => TURNUI.stopHTML(s) + VISITASK.topHTML(s) + TURNUI.fromHTML(s) + leadHTML(s);
  function leadHTML(s) {
    if (!s.fields.some(f => f.type === 'lead')) return '';
    const booked = J().booked,
      picked = VISIT.card(),
      hint = LeadCards.suggest(booked);
    const cards = LeadCards.list();
    if (picked && !cards.some(c => c.id === picked.id)) cards.push(picked); // switched off in Admin since
    return `<section class="q" id="leadPick">${title(booked ? `Booked as: “${esc(booked)}”` : 'Pick one', hint && picked && hint.id === picked.id ? pill('Suggested from the booking', 'info') : '')}
      <div class="hintpick" role="group" aria-label="Why they called">${cards
        .map(
          c =>
            `<button type="button" data-act="vlead" data-id="${esc(c.id)}" class="${picked && picked.id === c.id ? 'on' : ''}" aria-pressed="${!!picked && picked.id === c.id}"><b>${esc(c.name)}</b></button>`
        )
        .join('')}</div></section>${
        picked
          ? `<section class="q" id="leadCard"><h3>${esc(picked.name)}</h3>
          ${picked.ask ? say('Ask first', `“${esc(picked.ask)}”`) : ''}${picked.behind ? say('What’s often behind it', esc(picked.behind)) : ''}${picked.bridge ? say('Your bridge to the whole home', `“${esc(picked.bridge)}”`) : ''}
          <div class="v-say"><span>Check first</span><div class="v-chips">${picked.first.map(a => pill(areaName(a))).join('')}</div></div></section>`
          : ''
      }`;
  }

  /* ---------------- step 4: under the answer about the health check ---------------- */
  function underHTML(f) {
    if (f.id !== 'v_health' || VISIT.health() !== 'no') return '';
    return `<div class="cue">${say('Say this', `“${CT(f.say || '')}”`)}</div>
      <div id="healthNo"><b>What changes on this visit</b><p>The other areas, the scorecard and the bundle are hidden. You’ll see only what they called about.</p>${note('If they change their mind later, come back here and tap Yes. Nothing you wrote is lost.')}</div>`;
  }

  /* ---------------- step 6: the areas ---------------- */
  const how = m =>
    m === 'hvac' && VISIT.handsOn(m)
      ? 'Full tune-up: every check and reading'
      : VISIT.handsOn(m)
        ? VISIT_AREAS[m].look + ', then the water test'
        : VISIT.own(m)
          ? 'Diagnose and repair as you always do, then write down what you see'
          : VISIT_AREAS[m].look;
  function statePill(m) {
    const r = HH.areaRating(m);
    if (checked(m)) return HH.ratingPill(r.level);
    const left = m === 'hvac' && VISIT.fullTuneUp() ? tuneUpLeft() : 0,
      any = r || (m === 'hvac' && VISIT.tuneUp().some(s => stepStatus(s).any));
    return `<span class="muted">${any ? (left ? `${left} check${left === 1 ? '' : 's'} left` : 'Started') : 'Not checked yet'}</span>`;
  }
  const areaRow = m =>
    `<div class="v-row"><div><b>${areaName(m)}</b><small>${esc(how(m))}</small></div>${statePill(m)}${btn('varea', 'Open', `data-m="${m}" aria-label="Open ${areaName(m)}"`)}</div>`;
  function areasHTML() {
    const c = VISIT.card(),
      open = VISIT.areas(),
      first = LeadCards.reasonAreas(c),
      rest = open.filter(m => !first.includes(m)),
      health = VISIT.health();
    const more =
      health === 'yes'
        ? ''
        : card(
            health === 'no'
              ? `<p>They said no to the health check, so this visit stays on what they called about.</p>${goTo('x_contract', 'They changed their mind')}`
              : `<p>Ask about the health check in step 4 to open the rest of the home.</p>${goTo('x_contract', 'Go to step 4')}`,
            'healthAsk'
          );
    if (!open.length)
      return card(
        `<p>Pick why they called in step 1 to see what to check first.</p>${goTo('x_prepare', 'Go to step 1')}`
      );
    return `${
      first.length
        ? card(
            `${title(`Their reason: ${esc(low(c.name))}`, first.some(VISIT.handsOn) || first.some(VISIT.own) ? pill('Hands on', 'info') : pill('Look only'))}<div>${first.map(areaRow).join('')}</div>`,
            'areaReason'
          )
        : ''
    }${
      rest.length
        ? card(
            `${title('The rest of the home', rest.some(m => VISIT.handsOn(m) || VISIT.own(m)) ? '' : pill('Look only'))}${note('Look, photograph and write it down. Say what you see, not what’s wrong.')}<div>${rest.map(areaRow).join('')}</div>`,
            'areaRest'
          )
        : ''
    }${more}<p class="muted" id="areaCount">${open.filter(checked).length} of ${open.length} area${open.length === 1 ? '' : 's'} checked</p>`;
  }
  /** The parts inside an area: the tune-up for heating and cooling, the heat load for whoever sells it. */
  const parts = m =>
    m !== 'hvac'
      ? []
      : VISIT.tuneUp()
          .map(s => ({ id: s.id, name: s.title, done: stepStatus(s).done }))
          .concat(VISIT.isOpen('load') ? { id: 'load', name: 'Heat load', done: false } : []);
  const openArea = () => {
    const s = curStep(),
      m = ui().area;
    return s && s.special === 'v_areas' && m && VISIT.isOpen(m) ? m : null;
  };
  /** The part of step 6 on screen, as a step, for answers heard in the conversation (js/autofill.js). */
  function part() {
    const m = openArea();
    if (!m) return null;
    const p = ui().part;
    return VISIT.tuneUp().find(s => s.id === p) || { id: 'x_assessment', special: 'hh', hh: p || m, fields: [] };
  }
  /** One open area, instead of the step. Empty when none is open. */
  function areaHTML(s) {
    const page = TURNUI.pageHTML(s) || HOMECARD.pageHTML(s);
    if (page) return page;
    const m = s === curStep() && openArea();
    if (!m) return '';
    const p = part(),
      hands = VISIT.handsOn(m),
      own = VISIT.own(m),
      info = VISIT_AREAS[m],
      tabs = parts(m);
    const h = m === 'hvac' && hands ? 'Full tune-up' : hands ? 'Look, then test' : own ? 'Your trade' : 'Look only';
    const area =
      () => `${HOMECARD.lastHTML(m)}${VISITASK.areaHTML(m)}${HH.stepHTML({ hh: m, special: 'hh', fields: [], part: 'body' })}
      ${card(`${title('Photos')}${photosHTML({ id: 'v_ph_' + m }, D()['v_ph_' + m])}`)}
      ${own && !hands && field('v_fixed') ? fieldHTML(field('v_fixed')) : ''}
      ${hands || own || (m === 'air' && VISIT.trade() === 'hvac') ? '' : card(`<b>Leave these to ${esc(info.leave[0])}</b><p>${esc(info.leave[1])}</p>`, 'areaLeave')}
      ${HH.stepHTML({ hh: m, special: 'hh', fields: [], part: 'rating' })}`;
    const inside =
      p.special === 'hh'
        ? p.hh === m
          ? area()
          : HH.stepHTML(p)
        : `<div class="goal">${CT(p.goal)}</div>${F.consent === 'yes' ? AF('strip') : ''}${p.coach ? `<div class="coachtip"><b>Tip</b>${CT(p.coach)}</div>` : ''}${p.fields.map(fieldHTML).join('')}`;
    const tab = (id, name, done) =>
      `<button type="button" data-act="vpart" data-p="${id}" class="${(ui().part || '') === id ? 'on' : ''}" aria-pressed="${(ui().part || '') === id}">${done ? '✓ ' : ''}${esc(name)}</button>`;
    return `<div class="ph-head"><div class="ph-head-row"><button class="iconbtn" data-act="varea" data-m="" aria-label="Back to the areas">‹</button><span class="eyebrow" style="flex:1">Step ${F.idx + 1} of ${visibleSteps().length} · ${esc(s.title)} · ${areaName(m)}</span>${REAL() ? '' : '<button class="demo" data-act="demofill">Fill demo values</button>'}</div>
      <div class="ph-head-row"><h2>${h}</h2></div></div>
      ${recBarHTML()}<div class="ph-body">${recPanelHTML()}${guideHTML()}${cueHTML()}
      ${F.flags.safety ? `<div class="banner fail"><b>Safety hold.</b>&nbsp;${esc(LEAD)} has been alerted. Follow their instructions in Coach.</div>` : ''}
      ${tabs.length ? `<div class="chips" id="areaParts" role="group" aria-label="Parts">${tab('', 'System', !!HH.areaRating(m))}${tabs.map(t => tab(t.id, t.name, t.done)).join('')}</div>` : ''}
      ${VISITASK.topHTML(s)}${inside}</div>
      <div class="ph-foot"><button class="coachbtn" data-act="coach" aria-label="Live coach">Coach${F.unread ? `<span class="badge">${F.unread}</span>` : ''}</button><button class="btn primary" data-act="varea" data-m="">Back to the areas</button></div>`;
  }

  /* ---------------- step 7: the ratings ---------------- */
  function scoreHTML() {
    if (VISIT.health() === 'yes') return HOMECARD.scoreHTML();
    const l = VISIT.areas().map(m => ({ m, r: HH.areaRating(m) }));
    return card(
      `${title('What they called about')}<div>${l.map(({ m, r }) => `<div class="v-row"><div><b>${areaName(m)}</b><small>${esc(r ? r.reason || 'No problems found' : 'Not checked yet')}</small></div>${r ? HH.ratingPill(r.level) : ''}</div>`).join('')}</div>`
    );
  }

  /* ---------------- step 8 for salespeople: three options, without a price ---------------- */
  const plainFree = g => esc(g.base ? 'What you called about' : g.name);
  function optionHTML(o) {
    return `<section class="q v-opt ${o.kept ? '' : 'out'}" data-opt="${o.id}"><div class="v-say"><span>Option ${o.id}</span><h3>${esc(o.title)}</h3></div>${note(esc(o.sub))}
      <ul>${o.rows
        .filter(i => !(o.free && i.isBase))
        .map(i => `<li>${esc(i.name)}</li>`)
        .join('')}</ul>
      <div class="v-say"><span>Included at no charge</span>${o.given.length ? o.given.map(g => `<p>${plainFree(g)}</p>`).join('') : '<p class="muted">Nothing extra</p>'}</div>
      <button type="button" class="btn ${o.kept ? 'on' : ''}" data-act="vkeep" data-id="${o.id}" aria-pressed="${o.kept}">${o.kept ? 'Kept' : 'Doesn’t fit'}</button></section>`;
  }
  /** What did they call about? The lead card answers it when it can; the rep can change it. */
  function basePicker() {
    const b = HH.bundle(),
      bases = b.s.projects.filter(p => p.base && b.items.some(i => i.p === p.id));
    return bases.length
      ? card(
          `${title('What did they call about?')}<div class="v-chips" role="group" aria-label="What did they call about?">${bases.map(p => `<button type="button" class="btn ${b.called === p ? 'on' : ''}" aria-pressed="${b.called === p}" data-hh="base" data-k="${esc(p.id)}">${esc(HH.callName(p))}</button>`).join('')}</div>`,
          'optBase'
        )
      : '';
  }
  function editHTML(l) {
    const o = l.find(x => x.id === ui().edit);
    const own = i =>
      o.picked && i.isBase && (i.u == null || o.items.filter(x => x.isBase && x.on).length === 1) && i.on;
    const STAGES = { single: 'Single stage', twoStage: '2 stage', variable: 'Variable capacity' };
    const items = o.items.filter(i => !i.held && (i.need !== 'no' || i.on));
    const choices = o.given.filter(g => g.choice);
    return `${basePicker()}${card(
      `${title(`What’s in “${esc(o.title)}”`)}<div class="v-chips" role="group" aria-label="Option">${l.map(x => btn('vedit', `Option ${x.id}`, `data-id="${x.id}" aria-pressed="${x === o}"`, x === o ? 'on' : '')).join('')}</div>
      <div>${items
        .map(
          i =>
            `<div class="v-row"><div><b>${esc(i.name)}</b><small>${esc(HH.findingLine(o.s.projects.find(p => p.id === i.p).finding, i.u).why)}</small></div>${i.level == null ? '' : HH.ratingPill(i.level)}${own(i) ? '<span class="muted">They called about it</span>' : `<button type="button" class="btn ${i.on ? 'on' : ''}" aria-pressed="${!!i.on}" aria-label="Include ${esc(i.name)}" data-act="vitem" data-k="${esc(i.k)}">${i.on ? 'Included' : 'Add'}</button>`}${
              i.u != null && i.on
                ? `<div class="chips v-wide">${Object.entries(STAGES)
                    .map(
                      ([k, n]) =>
                        `<button type="button" class="${i.stg === k ? 'on' : ''}" aria-pressed="${i.stg === k}" data-hh="stage" data-u="${i.u}" data-o="${k}">${n}</button>`
                    )
                    .join('')}</div>`
                : ''
            }</div>`
        )
        .join('')}</div>
      ${choices.map(g => `<div class="v-say"><span>They pick one, at no charge</span><div class="v-chips" role="group" aria-label="They pick one">${g.choice.options.map(x => `<button type="button" class="btn ${x.id === g.id ? 'on' : ''}" aria-pressed="${x.id === g.id}" data-hh="pickbonus" data-k="${esc(g.choice.key)}" data-o="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div></div>`).join('')}
      ${o.canFree ? `<div class="v-row"><div><b>Give the ${esc(low(HH.callName(o.base)))} away?</b><small>It takes the place of this option’s last free item.</small></div>${btn('vgive', o.free ? 'Given away' : 'Make it free', `aria-pressed="${o.free}"`, o.free ? 'on' : '')}</div>` : ''}
      ${btn('vedit', 'Done', 'data-id=""', 'primary')}`,
      'optEdit'
    )}`;
  }
  function optionsHTML() {
    const l = HH.options(ui().edit),
      b = HH.bundle();
    if (ui().edit && l.some(o => o.id === ui().edit)) return editHTML(l);
    const turn = HH.heldCallHTML(b) + (VISIT.health() === 'yes' ? HH.heldHTML(b) : '') + TURNUI.cardHTML();
    if (!l.length)
      return `${basePicker()}${card('<p>Nothing to show yet. Pick what they called about, or check the home in step 6.</p>')}${turn}`;
    return `${b.called ? '' : basePicker()}<div class="v-opts">${l.map(optionHTML).join('')}</div>
      <div class="v-foot"><p class="muted">Prices open in step 10, after two yeses in step 9.</p>${btn('vedit', 'Change what’s in an option', `data-id="${l[0].id}"`)}</div>${turn}`;
  }

  /* ---------------- step 10 for salespeople: the estimate ---------------- */
  const lockHTML = () =>
    card(
      `<b>Prices open after two yeses</b><p>Ask how they feel about the company and the solution in step 9 first.</p>${goTo('x_checkin', 'Go to step 9')}`,
      'priceLock'
    );
  const line = (l, v, c = '') => `<div class="v-line ${c}"><span>${l}</span><b>${v}</b></div>`;
  function estimateHTML(o, one) {
    const off = TABLECLOSE.off(o),
      m = HH.optionMoney(o, off),
      picked = !!mine() && mine().id === o.id,
      e = HH.shownEst(),
      left = o.s.rebates.filter(r => !m.rebates.some(x => x.id === r.id));
    const head = `<div class="v-top"><h3>${esc(o.title)}</h3>${off ? pill('Approved', 'pass') : picked ? pill('Their pick', 'info') : ''}</div>`,
      pickBtn = `<button type="button" class="btn ${picked ? 'on' : ''}" data-act="vmine" data-id="${o.id}" aria-pressed="${picked}">${picked ? 'Their pick' : one ? 'They want this' : 'They pick this one'}</button>`;
    if (!priced(o))
      return `<section class="q v-opt" data-est="${o.id}">${head}<div>${o.rows.map(i => line(esc(i.name), 'Quote on site')).join('')}</div>${pickBtn}</section>`;
    const rebates = kind =>
      m.rebates
        .map((r, i) =>
          r.how !== kind
            ? ''
            : `<div class="v-line"><label for="vReb${o.id}${i}">${esc(r.name)}</label><span>${kind === 'before' ? '− ' : ''}$ <input class="input mono" id="vReb${o.id}${i}" type="number" inputmode="decimal" min="0" value="${r.amount}" data-hhe="rebate" data-opt="${o.id}" data-i="${i}"><button type="button" class="btn ghost" aria-label="Take off ${esc(r.name)}" data-hh="unrebate" data-opt="${o.id}" data-i="${i}">✕</button></span></div>`
        )
        .join('');
    const check = rebates('check');
    return `<section class="q v-opt ${picked ? 'mine' : ''}" data-est="${o.id}">${head}
      <div>${o.rows
        .filter(i => !(o.free && i.isBase))
        .map(i => line(esc(i.name), money(i.price)))
        .join(
          ''
        )}${o.given.map(g => line(`${esc(g.base ? HH.callName(o.base) : g.name)}, ${money(g.value)} value`, '<span class="v-free">Free</span>')).join('')}</div>
      <div>${off ? line('Total', `<s>${money(o.total)}</s>`) + line('Manager’s price', money(o.total - off), 'sum') : line('Total', money(o.total), 'sum')}
      ${o.prior ? line(`Approved with ${esc(o.prior.by || 'your teammate')}`, money(o.prior.total)) + line('The whole bundle', money(o.prior.total + o.total - off), 'sum') : ''}
      ${o.free ? `<div class="v-line"><label for="vPaid${o.id}">Already paid for the ${esc(low(HH.callName(o.base)))}</label><span>− $ <input class="input mono" id="vPaid${o.id}" type="number" inputmode="decimal" min="0" value="${e.paid || ''}" placeholder="0" data-hhe="paid"></span></div>` : ''}${rebates('before')}
      ${m.left === m.total ? '' : line('Left to pay', money(m.left), 'sum')}</div>
      <p><b class="v-mo">${money(m.monthly)} a month</b><br><span class="muted">${esc(o.s.finance.label)}</span></p>
      ${check ? `<div>${check}${line('Your cost after the rebate check', money(m.after), 'sum')}</div>` : ''}
      ${left.length ? `<div class="v-chips">${left.map(r => `<button type="button" class="btn small" data-hh="rebate" data-opt="${o.id}" data-k="${esc(r.id)}">+ ${esc(r.name)}</button>`).join('')}</div>` : ''}
      ${pickBtn}</section>`;
  }
  /** The second salesperson: what the first one already sold. It counts toward the bonuses, and it doesn't change. */
  function priorHTML(o) {
    const x = o.prior,
      by = esc(x.by || 'your teammate'),
      news = o.given.map(g => `${esc(g.name)}, a ${money(g.value)} value`);
    return `${card(
      `<div class="v-top"><span class="muted"><b>Already approved with ${by}</b></span>${pill('Counts toward the bonuses', 'pass')}</div><div>${x.rows.map(r => line(esc(r.name), money(r.price))).join('')}${x.given.map(g => line(`Free: ${esc(g.name)}`, `$0, a ${money(g.value)} value`)).join('')}</div>${note(`You can’t change ${by}’s work or prices. ${by} sees what you add when you save it.`)}`,
      'priorWork'
    )}${news.length ? `<p class="tn-open" id="priorTier"><b>What you add reaches tier ${o.tier}.</b> They also get: ${news.join(' and ')}.</p>` : ''}`;
  }
  const OPEN = {
    None: 'Nothing',
    'The company': 'The company',
    'The solution': 'The solution',
    'The price': 'Only the price',
  };
  function closeHTML() {
    if (!VISIT.pricesOpen()) return lockHTML();
    const l = HH.options().filter(o => o.kept);
    if (!l.length) return card(`<p>There’s no option to price yet.</p>${goTo('x_options', 'Go to step 8')}`);
    const real = l[0].priced;
    return `${real ? '' : `<div class="banner ai"><span>◆</span><span><b>Prices are not set yet.</b> A manager or admin sets them in the console (Admin > Bundles and bonuses). Until then, quote on site.</span></div>`}
      ${l.length > 2 ? card(`<p>Ask which one doesn’t fit first, so they choose between two.</p>${goTo('x_options', 'Go to step 8')}`) : ''}
      ${l[0].prior ? priorHTML(l.find(o => o.id === HH.state().mine) || l[l.length - 1]) : ''}
      <div class="v-opts">${l.map(o => estimateHTML(o, l.length === 1)).join('')}</div>
      ${TURNUI.holdHTML()}
      ${real && HH.shownEst() ? `<p class="muted">Good until ${HH.dateText(HH.shownEst().until)}.</p>` : ''}
      ${card(
        `${title('Is anything still open?')}<div class="v-chips" role="group" aria-label="Is anything still open?">${Object.entries(
          OPEN
        )
          .map(
            ([k, n]) =>
              `<button type="button" class="btn ${D().e_open === k ? 'on' : ''}" data-act="pick" data-fid="e_open" data-o="${esc(k)}" aria-pressed="${D().e_open === k}">${n}</button>`
          )
          .join('')}</div>${tableHTML(real)}`,
        'stillOpen'
      )}`;
  }
  /** The table close, under "Is anything still open?". Salespeople only, and only when it is the price. */
  function tableHTML(real) {
    const o = mine(),
      tc = TABLECLOSE.get(),
      me = Trades.mine();
    if (!real || !(me && me.role === 'sales')) return '';
    const again = btn('vtable', 'Ask again', '', 'primary');
    if (tc && tc.status === 'approved' && o && TABLECLOSE.off(o))
      return `<div class="v-tc" id="tableYes"><p>Approved by ${esc(tc.by)} at ${timeOf(tc.at)}. The original price, the new price and who approved it are saved with the visit. If they switch options, the price goes back and you ask again.</p>${btn('vtableback', 'Put the price back')}</div>`;
    if (tc && ['sending', 'pending'].includes(tc.status))
      return `<div class="v-tc" id="tableWait" role="status"><b>${navigator.onLine === false ? 'No signal. The price stays the same.' : tc.status === 'sending' ? 'Sending to your manager…' : 'Waiting for your manager'}</b><p>${money(tc.off)} off ${esc(low(tc.name))}. The price stays ${money(tc.orig)} until they say yes. Call them too, so they see it right away.</p>${btn('vtableback', 'Take it back')}</div>`;
    if (D().e_open !== 'The price') return '';
    if (!o) return note('Tap the option they pick first. Then you can ask your manager for help with the price.');
    if (ui().ask) return tableFormHTML(o);
    if (tc && tc.opt === o.id && tc.status === 'denied')
      return `<div class="v-tc" id="tableNo"><b>${esc(tc.by)} kept the price at ${money(tc.orig)}.</b>${again}</div>`;
    if (tc && tc.status === 'failed')
      return `<div class="v-tc" id="tableFail"><b>That didn’t reach your manager. The price stays the same.</b>${tc.note ? `<p>${esc(tc.note)}</p>` : '<p>Try again when you have signal, or call them.</p>'}${again}</div>`;
    return `<div class="v-tc"><p>${tc && tc.status === 'dropped' ? 'The option or its price changed, so the price went back. You can ask again.' : 'Price is the last open question, so you can ask your manager for help.'}</p>${btn('vtable', 'Ask for a table close', '', 'primary')}</div>`;
  }
  function tableFormHTML(o) {
    const a = ui().ask,
      pct = CompanyProfile.tableClose().pct;
    return `<div class="v-tc" id="tableAsk"><h3>Ask your manager for a table close</h3><div>${line(esc(o.title), money(o.total))}${line(`The most it can move, ${pct}%`, money(TABLECLOSE.limit(o.total)))}</div>
      <label for="tcOff"><b>Take off</b></label><input class="input mono" id="tcOff" type="number" inputmode="decimal" min="0" data-vtc="off" value="${esc(a.off || '')}">
      <label for="tcWhy"><b>Why it’s real</b></label><input class="input" id="tcWhy" maxlength="300" data-vtc="why" value="${esc(a.why || '')}" placeholder="Two crews are open Thursday, so we save a trip">
      ${a.err ? `<p class="v-err" role="alert">${esc(a.err)}</p>` : ''}
      <div class="cue warn"><b>Only ask for something real</b><p>The price doesn’t change until your manager says yes. If they can’t be reached, the price stays the same.</p></div>
      <div class="v-chips">${btn('vtablesend', 'Send to my manager', '', 'primary')}${btn('vtablecancel', 'Cancel')}</div></div>`;
  }
  const timeOf = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  /* ---------------- steps 8 and 10 for technicians, plumbers and electricians ---------------- */
  /** Repairs in their own trade: what failed in the tune-up, and what they added. Never a replacement. */
  const quoted = () => {
    const d = D(),
      real = pricesReal(P);
    const found = findings()
      .sort((a, b) => CATORDER[a.rec.cat] - CATORDER[b.rec.cat])
      .map(x => ({
        id: x.f.id,
        name: x.rec.item || 'Repair: ' + x.f.label,
        note: [x.f.label, x.d.v ? `${x.d.v} ${x.f.unit || ''}`.trim() : '', x.d.note].filter(Boolean).join(' · '),
        book: real && !x.rec.quote && x.rec.price != null && x.rec.price !== '' ? +x.rec.price : null,
      }));
    return found.concat((d.v_repairs || []).map(r => Object.assign({ book: null, mine: true }, r))).map(r => {
      const typed = (d.v_price || {})[r.id];
      return Object.assign(r, { price: typed != null ? +typed : r.book, yes: !!(d.v_yes || {})[r.id] });
    });
  };
  /** The repairs at or over the company's limit: this one, or all of them when the limit is for the whole trade. */
  function overLimit(l = VISIT.tech() ? quoted() : []) {
    const rules = TurnoverRules.get(),
      priced = l.filter(r => r.price > 0);
    if (rules.limit_per !== 'trade') return priced.filter(r => r.price >= rules.repair_limit);
    return priced.reduce((t, r) => t + r.price, 0) >= rules.repair_limit ? priced : [];
  }
  /** Over the limit, a yes counts only after "They want it fixed today". */
  function repairs() {
    const l = quoted(),
      over = D().v_over ? [] : overLimit(l).map(r => r.id);
    return l.map(r => Object.assign(r, { over: over.includes(r.id), yes: r.yes && !over.includes(r.id) }));
  }
  const turnText = () =>
    TURNS.sent()
      .map(TURNS.view)
      .map(t => [TURNS.jobName(t), t.name && 'with ' + t.name, TURNS.when(t)].filter(Boolean).join(', '))
      .join('; ');
  function techChoice() {
    const all = repairs(),
      yes = all.filter(r => r.yes);
    if (yes.length) return yes.map(r => r.name + (r.price != null ? ' · ' + money(r.price) : '')).join(', ');
    return openQuestion() || (turnText() ? 'Turnover: ' + turnText() : all.length ? '' : 'No repair today');
  }
  const repairRow = (r, right) =>
    `<div class="v-row"><div><b>${esc(r.name)}</b>${r.note ? `<small>${esc(r.note)}</small>` : ''}</div>${right}</div>`;
  function repairHTML() {
    const l = repairs(),
      v = ui();
    const adding = `<div class="v-tc" id="repairAdd"><label for="rpName"><b>The repair</b></label><input class="input" id="rpName" maxlength="120" data-vrp="name" value="${esc((v.repair || {}).name || '')}"><label for="rpNote"><b>What you found</b></label><input class="input" id="rpNote" maxlength="200" data-vrp="note" value="${esc((v.repair || {}).note || '')}"><div class="v-chips">${btn('vrepairsave', 'Add it', '', 'primary')}${btn('vrepaircancel', 'Cancel')}</div></div>`;
    return `${card(
      `${title('You can fix this today', pill(Trades.name(VISIT.trade()), 'info'))}<div>${l.map(r => repairRow(r, r.mine ? btn('vrepairdel', 'Remove', `data-id="${esc(r.id)}" aria-label="Remove ${esc(r.name)}"`) : '')).join('') || note('No repair written down yet.')}</div>${v.repair ? adding : btn('vrepairadd', 'Add a repair')}${note('The price opens in step 10, after two yeses in step 9.')}`,
      'repairs'
    )}
    ${TURNUI.cardHTML()}
    <p class="muted">Replacement prices never show here. The salesperson presents them.</p>`;
  }
  function fixHTML() {
    if (!VISIT.pricesOpen()) return lockHTML();
    const l = repairs(),
      over = l.filter(r => r.over),
      yes = l.filter(r => r.yes && r.price != null);
    const price = r =>
      r.book != null
        ? `<b class="v-price">${r.book ? money(r.book) : 'No charge'}</b>`
        : `<span class="v-price"><label for="rp-${esc(r.id)}" class="sr">Your price for ${esc(r.name)}</label>$ <input class="input mono" id="rp-${esc(r.id)}" type="number" inputmode="decimal" min="0" placeholder="Your price" data-vprice="${esc(r.id)}" value="${r.price == null ? '' : r.price}"></span>`;
    return `${card(
      `${title('Today’s repair', pill(Trades.name(VISIT.trade()), 'info'))}<div>${l.map(r => repairRow(r, price(r) + (r.over ? '' : btn('vyes', r.yes ? 'They said yes' : 'Approve', `data-id="${esc(r.id)}" aria-pressed="${r.yes}" aria-label="${r.yes ? 'They said yes to' : 'Approve'} ${esc(r.name)}"`, r.yes ? 'on' : '')))).join('') || note('No repair written down. Add one in step 8.')}</div>${yes.length > 1 ? line('Approved today', money(yes.reduce((t, r) => t + r.price, 0)), 'sum') : ''}`,
      'todaysRepair'
    )}${over.length ? limitHTML(over) : ''}${turnText() ? card(`${title('Turned over')}<p>${esc(turnText())}</p>`) : ''}
    <p class="muted">Replacement prices never show here. The salesperson presents them.</p>`;
  }

  /** A repair at or over the limit: they get the price, and someone goes over the other options with them. */
  function limitHTML(over) {
    const total = over.reduce((t, r) => t + r.price, 0),
      limit = money(TurnoverRules.get().repair_limit),
      j = TURNS.split('sale:' + VISIT.trade()),
      who = TURNS.likely(j),
      n = who ? esc(TURNS.first(who.name)) : 'someone from our team',
      set = TURNS.sent().some(t => t.key === j.key),
      [a, b] = TURNS.days().map(d => new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' }));
    return `<section class="q" id="repairLimit"><p>Your company’s limit for ${TurnoverRules.get().limit_per === 'trade' ? 'repairs on one visit' : 'a repair'} is ${limit}. Give them this price, so they can compare it with what ${who ? n : 'the salesperson'} shows them.</p>
      <div class="cue">${say('Say this', `“${over.length > 1 ? 'These repairs are' : 'This repair is'} ${money(total)}. Before you decide, I’d like you to see your other options side by side. Would ${a} or ${b} work better for ${n} to go over them?”`)}</div>
      ${set ? '' : btn('tnset', `Set the visit${who ? ' with ' + TURNS.first(who.name) : ''}`, `data-key="${j.key}"`, 'primary')}
      ${btn('vover', 'They want it fixed today', '', 'tn-quiet')}${note('For a home with no cooling, or something unsafe. Your leader sees when this is used.')}</section>`;
  }

  /* ---------------- one entry for the step screen ---------------- */
  const SCREENS = {
    v_areas: areasHTML,
    v_score: scoreHTML,
    v_options: s => withPlan(s, optionsHTML()),
    v_close: closeHTML,
    v_repair: s => withPlan(s, repairHTML()),
    v_fix: fixHTML,
  };
  const withPlan = (s, html) =>
    planOn() ? `${HOMECARD.planHTML()}<h2 class="sc-then">${esc(ownHead(s))}</h2>${html}` : html;
  const giving = s => s.key === 'afteryes' && !!HOMECARD.rows().length;
  const stepHTML = s => (SCREENS[s.special] ? SCREENS[s.special](s) : giving(s) ? HOMECARD.giveHTML() : '');
  /** The next visit is asked for on the card with the PDF, since it prints there. */
  const drawn = (s, f) => f.id === 'f_fu' && giving(s);

  /* ---------------- the end of the visit ---------------- */
  /** What was priced, for the visit's record: the options they kept, or today's repairs. */
  function tiers() {
    if (!VISIT.pricesOpen()) return [];
    if (VISIT.tech()) {
      const l = repairs().filter(r => r.yes);
      if (!l.length) return [];
      F.chosen = 'repair';
      return [
        {
          key: 'repair',
          name: 'Today’s repair',
          lines: l.map(r => ({ name: r.name, price: r.price, cat: 'repair' })),
          adj: [],
          total: l.some(r => r.price == null) ? null : l.reduce((t, r) => t + r.price, 0),
        },
      ];
    }
    return HH.options()
      .filter(o => o.kept)
      .map(o => ({
        key: o.id,
        name: o.title,
        lines: o.rows
          .map(i => ({ name: i.name, price: o.priced ? i.price : null }))
          .concat(o.given.map(g => ({ name: g.base ? HH.callName(o.base) : g.name, price: 0, value: g.value }))),
        adj: [],
        total: o.priced ? o.total - TABLECLOSE.off(o) : null,
      }));
  }
  /** What this visit adds to the job notes and the summary: [label, text]. */
  function facts() {
    const d = D(),
      c = VISIT.card(),
      tc = TABLECLOSE.get(),
      rated = VISIT.areas()
        .map(m => ({ m, r: HH.areaRating(m) }))
        .filter(x => x.r);
    const out = [
      ['Why they called', c && c.name],
      ['Health check', { yes: 'Yes', no: 'No, only what they called about' }[VISIT.health()]],
      [
        'Ratings',
        rated
          .map(x => `${areaName(x.m)}: ${low(RATINGS[x.r.level].name)}${x.r.reason ? ` (${x.r.reason})` : ''}`)
          .join('; '),
      ],
      ['Found and fixed', d.v_fixed],
      ...HOMECARD.facts(),
    ];
    if (turnText()) out.push(['Turned over', turnText()]);
    if (TURNS.said().length) out.push(['They said no to', TURNS.said().map(TURNS.jobName).join(', ')]);
    if (VISIT.tech()) {
      if (d.v_over) out.push(['Over the repair limit', 'They wanted it fixed today']);
      out.push([
        'Repairs',
        repairs()
          .map(
            r => `${r.name}${r.price != null ? ' ' + money(r.price) : ''}${r.yes ? ' (approved)' : ' (not approved)'}`
          )
          .join('; '),
      ]);
      out.push(['Still open', openQuestion() && d.e_open]);
    } else {
      out.push(['Options kept', d.e_two]);
      const t = tiers().find(x => x.key === HH.state().mine);
      out.push(['Their pick', t && t.name + (t.total != null ? ' · ' + money(t.total) : '')]);
      out.push(['Still open', openQuestion() && d.e_open]);
      if (tc && tc.status === 'approved')
        out.push([
          'Table close',
          `${tc.name}: ${money(tc.orig)} changed to ${money(tc.orig - tc.off)}, approved by ${tc.by} at ${timeOf(tc.at)} (${tc.reason})`,
        ]);
    }
    return out.filter(x => filled(x[1]));
  }
  const syncItems = () => {
    const c = compliance(P, D(), Object.values(F.fired || {}));
    return [{ t: 'Visit checklist', d: `${c.done} of ${c.req} required items done` }].concat(
      facts().map(([t, d]) => ({ t, d }))
    );
  };
  const summary = () =>
    facts()
      .filter(([k]) => k !== 'Ratings')
      .map(([k, v]) => `${k}: ${v}`)
      .join('. ') + `. Outcome: ${low(D().f_outcome || 'not recorded')}.`;

  /* ---------------- demo values ---------------- */
  /** Fills this visit's own screens. Returns true when the step's list of items is done too. */
  function demoFill(s) {
    if (s.special === 'v_areas') {
      const m = openArea(),
        fill = a => {
          HH.demoFill({ hh: a });
          D()['v_ph_' + a] = D()['v_ph_' + a] || [{ name: `IMG_${a}.jpg` }];
          if (a === 'hvac') VISIT.tuneUp().forEach(x => fillStep(x));
          if (a === 'hvac') VISIT.tuneUp().forEach(x => fillStep(x)); // the system type opens the heat pump or gas checks
        };
      if (!m) VISIT.areas().forEach(fill);
      else if (ui().part && part().special !== 'hh') fillStep(part());
      else if (ui().part === 'load') HH.demoFill({ hh: 'load' });
      else fill(m);
      if (m) return true;
    }
    const S = HH.state(),
      kept = HH.options().filter(o => o.kept);
    if (s.special === 'v_repair') TURNUI.demoFill();
    if (s.special === 'v_options' && kept.length > 2) S.out = Object.assign({}, S.out, { [kept[0].id]: true });
    if (s.special === 'v_close' && VISIT.pricesOpen() && kept.length) S.mine = kept[kept.length - 1].id;
    if (s.special === 'v_fix' && VISIT.pricesOpen())
      repairs().forEach(r => {
        D().v_yes = Object.assign({}, D().v_yes, { [r.id]: true });
        if (r.price == null) D().v_price = Object.assign({}, D().v_price, { [r.id]: 285 });
      });
    return false; // the step's own items are filled as on every template
  }
  const fillStep = s => window.demoFill(Object.assign({}, s, { special: null, sub: null }));

  /* ---------------- taps and typing ---------------- */
  const rerender = () => {
    renderField._keep = true;
    renderField();
  };
  const opt = () => {
    const S = HH.state(),
      id = ui().edit;
    S.opt = S.opt || {};
    return S.opt[id] || (S.opt[id] = {});
  };
  const tap = fn => a => {
    fn(a.dataset, a);
    rerender();
  };
  Object.assign(ACT, {
    vlead: tap(x => {
      if (D().v_lead === x.id) return;
      D().v_lead = x.id;
      delete HH.state().base; // the new card names the base job
    }),
    vgoto: a => {
      const i = visibleSteps().findIndex(s => s.id === a.dataset.sid);
      if (i < 0) return;
      F.idx = i;
      renderField();
    },
    varea: a => {
      ui().area = a.dataset.m || null;
      ui().part = '';
      renderField();
    },
    vpart: a => {
      ui().part = a.dataset.p;
      renderField();
    },
    vkeep: tap(x => {
      const S = HH.state();
      S.out = Object.assign({}, S.out, { [x.id]: !(S.out || {})[x.id] });
    }),
    vedit: tap(x => (ui().edit = x.id || null)),
    vitem: tap(x => {
      const o = HH.options(ui().edit).find(y => y.id === ui().edit),
        i = o && o.items.find(y => y.k === x.k);
      if (i) opt()[x.k] = !i.on;
    }),
    vgive: tap(() => {
      const S = HH.state();
      S.give = Object.assign({}, S.give, { [ui().edit]: !(S.give || {})[ui().edit] });
    }),
    vmine: tap(x => {
      const S = HH.state();
      S.mine = S.mine === x.id ? null : x.id;
    }),
    vtable: tap(() => (ui().ask = {})),
    vtablecancel: tap(() => (ui().ask = null)),
    vtableback: () => TABLECLOSE.takeBack(),
    vtablesend: async () => {
      const a = ui().ask,
        o = mine();
      if (!a || !o) return;
      ui().ask = null; // the form closes while it is sent, and comes back if something is missing
      const err = await TABLECLOSE.ask(o, a.off, a.why);
      if (err) {
        ui().ask = Object.assign(a, { err });
        rerender();
      }
    },
    vrepairadd: tap(() => (ui().repair = {})),
    vrepaircancel: tap(() => (ui().repair = null)),
    vrepairsave: tap(() => {
      const r = ui().repair || {},
        name = String(r.name || '').trim();
      if (!name) return toast('Type the repair first');
      D().v_repairs = (D().v_repairs || []).concat({
        id: 'r' + Date.now().toString(36),
        name,
        note: String(r.note || '').trim(),
      });
      ui().repair = null;
    }),
    vrepairdel: tap(x => {
      D().v_repairs = (D().v_repairs || []).filter(r => r.id !== x.id);
      if (D().v_yes) delete D().v_yes[x.id];
    }),
    vover: tap(() => {
      D().v_over = { total: 0 }; // the total follows the prices (turnData)
      D().v_yes = Object.assign({}, D().v_yes, Object.fromEntries(overLimit().map(r => [r.id, true])));
    }),
    vyes: tap(x => {
      D().v_yes = Object.assign({}, D().v_yes, { [x.id]: !(D().v_yes || {})[x.id] });
    }),
  });
  document.addEventListener('input', e => {
    const x = e.target.dataset || {};
    if (x.vtc && ui().ask) ui().ask[x.vtc] = e.target.value;
    if (x.vrp && ui().repair) ui().repair[x.vrp] = e.target.value;
    if (x.vprice) {
      const n = parseFloat(e.target.value);
      D().v_price = Object.assign({}, D().v_price, { [x.vprice]: n >= 0 ? n : null });
      persistVisit();
    }
  });
  document.addEventListener('change', e => {
    if ((e.target.dataset || {}).vprice) rerender();
  });

  return {
    prepare,
    head,
    topHTML,
    underHTML,
    drawn,
    areaHTML,
    stepHTML,
    part,
    repairs,
    overLimit,
    demoFill,
    tiers,
    facts,
    syncItems,
    summary,
  };
})();
window.VISITUI = VISITUI;
