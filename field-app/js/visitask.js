/* =========================================================
   Whole-Home Coach: the questions of The Whole-Home Visit on screen (0.51.0, upgrade 5; field app only)
   ---------------------------------------------------------
   What to ask next is decided by the Question Engine (js/questions-visit.js). This draws it and keeps the taps:
     step 5    the six stages, the question or the line to say, the ladder, and which areas nobody has asked about
     step 6    an area nobody asked about shows its question when it opens; one they talked about shows their words
     any step  "Take care of this first" when something is unsafe or they have no cooling, and for technicians,
               plumbers and electricians the prompt to set up a salesperson
   Taps are kept in F.data.v_q as flags, never words: {bridge, recap: 'yes'|'no', done, walk, marks: {area}, skip: {area},
   turn: {reason: 'saved'|'no'}}. js/visit-template.js (VISIT.talk) hands them to the engine.
   ========================================================= */
const VISITASK = (() => {
  const taps = () => F.data.v_q || (F.data.v_q = {});
  const btn = (act, label, attrs = '', cls = '') =>
    `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${esc(label)}</button>`;
  const coach = () => (window.QEUI && window.Questions ? QEUI.state() : null);
  const low = t => t.charAt(0).toLowerCase() + t.slice(1);
  const short = t => (t.split(/\s+/).length > 26 ? t.split(/\s+/).slice(0, 26).join(' ') + '…' : t);
  const areas = () => (coach() ? Questions.visitAreas(coach().st) : []);

  const reasonTopic = q => (Questions.visitAreas(q.st).find(x => x.state === 'reason') || {}).topic;

  /* ---------------- step 5: the heading ---------------- */
  function head() {
    const q = coach(),
      s = q && q.sug,
      c = VISIT.card(),
      stage = s && s.visitStage,
      reason = `${VISIT.health() === 'no' ? 'Stay on' : 'Start with'} their reason${c ? ': ' + esc(low(c.name)) : ''}`;
    if (!q || !QEUI.conf(curStep()).on) return 'Start with their reason';
    if (q.st.hold) return 'Take care of this first';
    const door = s && Questions.visitAreas(q.st).find(a => a.topic === s.topic);
    return (
      {
        bridge:
          Questions.visitRung(q.st, reasonTopic(q)) === 'fix' ? 'Their reason has reached Fix' : 'Ask permission first',
        story: 'Their plans for the home',
        trades: 'One question for each area',
        doors: `They opened a door${door ? ': ' + low(door.label) : ''}`,
        back: 'Finish where they started',
        qualify: 'Who decides, and when',
        after: 'Take a look together',
      }[stage] || reason
    );
  }

  /* ---------------- step 5: the card ---------------- */
  const stagesHTML = q =>
    `<ol class="qe-subs" id="qeSubs" aria-label="The stages of Discovery">${Questions.subProgress(q.st, q.sub)
      .map(x => {
        const n = x.of && (x.now ? x.n + 1 : x.n) ? ` ${Math.min(x.now ? x.n + 1 : x.n, x.of)} of ${x.of}` : '';
        return `<li class="${x.now ? 'now' : ''}" data-k="${x.key}"${x.now ? ' aria-current="step"' : ''}>${esc(x.label)}${x.done && !x.now ? ' ✓<span class="sr">(done)</span>' : n}</li>`;
      })
      .join('')}</ol>`;
  const RUNGS = ['facts', 'effect', 'future', 'fix'];
  function ladderHTML(q, s) {
    if (!['reason', 'doors'].includes(s.visitStage) || !s.rung) return '';
    const at = RUNGS.indexOf(Questions.visitRung(q.st, s.topic)),
      now = RUNGS.indexOf(s.rung);
    return `<ol class="qe-ladder" id="qeLadder" aria-label="The ladder">${RUNGS.map((r, i) => `<li class="${i === now ? 'now' : i <= at ? 'done' : ''}"${i === now ? ' aria-current="step"' : ''}>${QE_RUNG_LABEL[r]}${i <= at && i !== now ? ' ✓<span class="sr">(done)</span>' : ''}</li>`).join('')}</ol>`;
  }
  const quietBtn = `<button class="btn small" data-act="qequiet" aria-label="Hide the question coach">Quiet</button>`;
  /** Words to say, with the answer to tap. It stays until one of them is tapped, also while they talk. */
  function sayHTML(q, s) {
    const bridge = s.yesNo === 'bridge';
    return `<div class="qe-card qe-saying" id="qeCard"><div class="qe-say" id="qeSay">${stagesHTML(q)}
      <div class="qe-h"><b>Say this, in your own words</b><span></span>${quietBtn}</div><p>“${esc(s.question)}”</p>
      <div class="v-two">${btn('vask', 'They said yes', `data-k="${s.yesNo}" data-v="yes"`, 'primary')}${btn('vask', bridge ? 'They said no' : 'Not quite', `data-k="${s.yesNo}" data-v="no"`)}</div>
      <div class="qe-then">${bridge ? 'The app stays here until you tap one. A no keeps the conversation on their reason.' : `Then ask: <b>“${esc(s.next)}”</b>`}</div></div></div>`;
  }
  function questionHTML(q, s, tapsHTML) {
    const a = q.st.lastAnswer,
      flag = q.flag && Date.now() - q.flag.at < 8000 ? q.flag : null,
      pausing = q.pauseAt && Date.now() - q.pauseAt < 3000,
      others = s && !q.wait ? s.alternates || [] : [];
    const why =
      s && s.before
        ? `Say first: “${esc(s.before)}”`
        : s && s.visitStage === 'reason' && s.rung
          ? `Next on their reason: ${{ fix: 'what fixing it would mean' }[s.rung] || 'the ' + low(QE_RUNG_LABEL[s.rung])}`
          : esc((s && s.why) || '');
    const body = q.wait
      ? `<div class="qe-wait" id="qeWait">${pausing ? 'Pause. Count to three.' : 'Let them answer.'}</div><div class="qe-acts">${btn('qeskip', 'Next question anyway')}</div>`
      : !s
        ? `<div class="tip">${q.st.hold ? 'The next question waits until this is handled.' : 'Nothing more to ask here. Take a look at the home next.'}</div>`
        : `<div class="tip" id="qeWhy">${why}</div><div class="qe-q" id="qeQ">${esc(s.question)}</div>${ladderHTML(q, s)}${a && a.text ? `<div class="tip" id="qeSaid">They said: “${esc(short(a.text.replace(/[.!]+$/, '')))}”</div>` : ''}
        <div class="qe-acts">${btn('qeasked', 'Asked it', '', 'primary')}${others.length ? btn('qealt', 'Another one', `aria-expanded="${!!q.alt}"`) : ''}</div>
        ${q.alt ? `<div class="qe-alts">${others.map((x, i) => `<button type="button" class="qe-altbtn" data-act="qeuse" data-i="${i}">${esc(x.text)}</button>`).join('')}</div>` : ''}`;
    return `<div class="qe-card qe-visit" id="qeCard"><div class="qe-h"><span class="eyebrow">Next question</span>${s && s.source === 'ai' && !q.wait ? '<span class="pill ai" id="qeAi">AI</span>' : ''}${s && s.source === 'leader' && !q.wait ? `<span class="pill lead" id="qeLead">From ${esc(s.from || 'your leader')}</span>` : ''}${quietBtn}</div>${stagesHTML(q)}${body}
      ${flag ? `<div class="qe-flag" id="qeFlag"><b>${esc(QE_FLAG_LABEL[flag.type] || flag.type)}.</b> ${esc(flag.fix || '')}</div>` : ''}${tapsHTML}</div>`;
  }
  const STORY = {
    'x5.01': 'How long they’ve lived here',
    'x5.02': 'How long they plan to stay',
    'x5.110': 'What they’ve replaced or updated',
    'x5.111': 'What’s next on their list for the house',
  };
  /** Under the question: what is coming, and the areas nobody has asked about yet. */
  function underHTML(q) {
    const s = q.sug,
      stage = (s && s.visitStage) || q.sub,
      t = taps(),
      health = VISIT.health();
    if (stage === 'reason')
      return health === 'no'
        ? `<p class="muted" id="askOnly">They said no to the health check, so the app only asks about why they called. If they change their mind, tap Yes in step 4.</p>`
        : `<section class="q" id="askLater"><h3>The rest of the home comes later</h3><p class="q-help">The app won’t suggest the bridge until their reason reaches Fix, or you tell it they’re done.</p><div class="v-chips">${btn('vaskdone', 'They’re done talking about this')}</div></section>`;
    if (t.bridge === 'no' && health !== 'no')
      return `<section class="q" id="askNo"><p>They said no to more questions, so the app stays on why they called.</p><div class="v-chips">${btn('vask', 'They changed their mind', 'data-k="bridge" data-v="yes"')}</div></section>`;
    if (t.bridge !== 'yes' || health === 'no') return '';
    if (stage === 'story')
      return `<section class="q" id="askStory"><h3>In this stage</h3><ul>${Object.entries(STORY)
        .map(([id, l]) => {
          const done = q.st.asked.includes(id);
          return `<li class="${done ? '' : 'muted'}">${done ? '✓ ' : ''}${l}</li>`;
        })
        .join('')}</ul></section>`;
    return areasHTML(q);
  }
  const WHERE = { reason: 'Their reason', talked: 'Talked about', now: 'Asking now', left: 'Not asked yet' };
  function areasHTML(q) {
    const l = areas(),
      s = q.sug,
      left = l.filter(x => x.state === 'left'),
      names = left.map(x => low(x.label));
    const row = x => {
      const now = x.state === 'left' && s && s.area === x.area,
        st = now ? 'now' : x.state;
      return `<button type="button" class="v-area ${st}" data-act="vaskarea" data-m="${x.area}" aria-pressed="${x.state !== 'left'}"><b>${esc(x.label)}</b><span>${WHERE[st]}${x.state === 'left' ? '' : ' ✓'}</span></button>`;
    };
    const walk = !left.length
      ? ''
      : taps().walk
        ? `<p class="q-help" id="askWalk">${esc(
            names
              .join(', ')
              .replace(/^./, c => c.toUpperCase())
              .replace(/, ([^,]*)$/, ' and $1')
          )} will come up when you open ${left.length === 1 ? 'it' : 'them'} in the health check.</p>`
        : `<div class="v-chips">${btn('vaskwalk', 'Finish the rest during the walk')}</div>`;
    return `<section class="q" id="askAreas"><div class="v-top"><h3>Areas of the home</h3><span class="muted">${left.length ? `${left.length} still to ask` : 'All asked'}</span></div>
      <div class="v-areas">${l.map(row).join('')}</div>${left.length ? '<p class="q-help">Already talked about one? Tap it and the app won’t ask again.</p>' : ''}${walk}</section>`;
  }
  /** The whole of step 5's question coach. tapsHTML: the chips to tap when nothing is recorded. */
  function cardHTML(q, tapsHTML) {
    if (q.quiet)
      return `<div class="qe-card qe-quiet" id="qeCard">${btn('qequiet', 'Show the question coach')}</div>${underHTML(q)}`;
    const s = q.sug;
    return `${s && s.yesNo ? sayHTML(q, s) : questionHTML(q, s, tapsHTML)}${underHTML(q)}`;
  }

  /* ---------------- any step: safety first, and the turnover prompt ---------------- */
  function holdHTML() {
    const h = coach() && coach().st.hold;
    return h
      ? `<section class="q v-hold" id="askHold" role="alert"><h3>${esc(h.title)}</h3><p>They said: “${esc(short(h.text))}”</p><p>Get them safe and comfortable before you ask about anything else in the home.</p><div class="v-chips">${btn('vaskhold', 'It’s handled', '', 'primary')}${btn('vaskhold', 'That’s not what they meant')}</div></section>`
      : '';
  }
  const WHAT = { hvac: 'system', wh: 'water heater', water: 'softener', elec: 'electrical panel' };
  /** Why someone should turn this over, or nothing. Never for a salesperson: they show the price themselves. */
  function turnReasons() {
    if (!VISIT.tech()) return [];
    const out = [],
      asked = coach() && coach().st.asksNew,
      rules = TurnoverRules.get(),
      prices = VISITUI.repairs()
        .map(r => r.price)
        .filter(p => p > 0);
    if (asked)
      out.push({ k: 'asked', title: 'They asked what a new one costs', why: `They asked: “${esc(short(asked))}”` });
    const most = rules.limit_per === 'trade' ? prices.reduce((t, p) => t + p, 0) : Math.max(0, ...prices);
    if (most >= rules.repair_limit)
      out.push({
        k: 'repair',
        title: 'This repair is a big one',
        why: 'It reaches your company’s limit for a repair. Let them see their other options too.',
      });
    for (const m of VISIT.areas()) {
      const r = HH.areaRating(m);
      if (r && r.age && WHAT[m])
        out.push({
          k: 'age_' + m,
          title: `The ${WHAT[m]} is ${r.age} years old`,
          why: 'At this age it’s at risk of failure. Help them plan for it.',
        });
    }
    return out;
  }
  const settled = () => F.data.v_turn === 'Set for a day';
  function turnHTML(s) {
    const t = taps().turn || {},
      x = s.special === 'v_repair' ? null : turnReasons().find(y => !t[y.k] && (y.k === 'asked' || !settled()));
    if (!x) return '';
    const later = visibleSteps().indexOf(s) > visibleSteps().findIndex(y => y.special === 'v_repair');
    return `<section class="q qe-saying" id="askTurn"><div class="v-say"><span>Set up a salesperson</span><h3>${esc(x.title)}</h3></div><p>${x.why}</p>
      <p class="v-big">“That’s a good question, and I want you to get a real answer, not a guess. Someone from our team can measure the home and show you what your options would cost.”</p>
      <div class="v-two">${btn('vaskturn', later ? 'Set it up in step 8' : 'Save it for step 8', `data-k="${x.k}" data-v="saved" data-go="${later ? 1 : ''}"`, 'primary')}${btn('vaskturn', 'Not now', `data-k="${x.k}" data-v="no"`)}</div></section>`;
  }
  const topHTML = s => holdHTML() + turnHTML(s);
  /** Step 8: what was saved for the turnover, in one line each. */
  const savedHTML = () => {
    const t = taps().turn || {},
      l = turnReasons().filter(x => t[x.k] === 'saved');
    const asked =
      t.asked === 'saved' && !l.some(x => x.k === 'asked') ? [{ title: 'They asked what a new one costs' }] : [];
    return asked
      .concat(l)
      .map(x => `<p class="v-saved">${esc(x.title)}</p>`)
      .join('');
  };

  /* ---------------- step 6: inside an area ---------------- */
  function areaHTML(m) {
    const x = areas().find(a => a.area === m);
    if (x && x.state !== 'left')
      return x.words
        ? `<div class="cue" id="areaSaid"><div class="v-say"><span>${x.state === 'reason' ? 'Why they called' : 'They told you'}</span><p>“${esc(x.words)}”</p></div></div>`
        : '';
    if ((taps().skip || {})[m] || VISIT.health() === 'no' || !window.Questions) return '';
    return `<div class="cue" id="areaAsk"><div class="v-say"><span>You haven’t asked about this yet</span><p>“${esc(Questions.visitAsk(m))}”</p></div><div class="v-chips">${btn('vaskhere', 'Asked it', `data-m="${m}"`, 'primary')}${btn('vaskskip', 'Skip', `data-m="${m}"`)}</div></div>`;
  }

  /* ---------------- demo mode: the made-up homeowner answers what was asked ---------------- */
  const DEMO = {
    // what they say first, by lead card
    lead_tuneup: 'It quit on us last July and I don’t want that again.',
    lead_duct: 'There’s dust everywhere. I clean on Saturday and it’s back on Monday.',
    lead_ins: 'The upstairs bedrooms are so hot in the afternoon.',
    lead_repair: 'The system started blowing warm on Tuesday.',
    lead_replace: 'It’s old, and we’ve paid for two repairs already.',
    lead_plumbing: 'The kitchen sink backed up all over the floor.',
    lead_water: 'The water tastes awful, so we buy bottled.',
    lead_electrical: 'The breaker trips every time I run the microwave.',
    // the ladder
    facts: 'About two years now.',
    effect: 'My son’s allergies are worse every month.',
    future: 'I guess it only gets worse.',
    fix: 'We’d all sleep better.',
    // the home story
    'x5.01': 'Eleven years.',
    'x5.02': 'We’re not going anywhere.',
    'x5.110': 'We did the roof two years ago.',
    'x5.111': 'The kitchen, if we ever get to it.',
    // the areas
    area_hvac: 'Upstairs is a little warmer, but it’s fine.',
    area_air: 'Some. I dust every week.',
    area_ins: 'It’s warmer up there by the afternoon.',
    area_elec: 'No, nothing like that.',
    area_wh: 'Honestly, the hot water is a nightmare. It runs out before the second shower.',
    area_plumb: 'Under the kitchen sink, once.',
    area_water: 'It’s ok. We use a filter.',
    // back to their reason, and a salesperson's Qualify questions
    'x5.115': 'No, that’s all of it.',
    'x5.91': 'The first thing, the reason I called.',
    'x5.54': 'Just that, really.',
    'x5.92': 'Sure, let’s go.',
    'x5.123': 'Sure, let’s go.',
  };
  /** After "Asked it" in the demo, their answer comes a moment later. Never on a real job, or while the mic is on. */
  function demoAnswer(q, s) {
    if (!s || !F.job || !F.job.demo || F.consent !== 'yes' || F.listen === 'mic') return;
    const visit = F,
      n = F.tx.length,
      opener = /^visit\.open/.test(s.id),
      text =
        DEMO[opener ? 'lead_' + F.data.v_lead : s.area ? 'area_' + s.area : s.rung || s.id] || 'That sounds right.';
    later(() => {
      if (F !== visit || F.tx.length !== n || !q.wait) return; // they moved on
      F.tx.push({ at: clock(), sp: 'H', text, o: {}, step: 'Discovery', si: 'x_discovery' });
      refresh();
    }, 2500);
  }

  /* ---------------- taps ---------------- */
  /** After a tap the engine reads the visit again, and picks the next question. */
  const again = () => {
    const q = coach();
    if (q) {
      q.wait = false;
      if (q.sug && q.sug.source !== 'leader') q.sug = null;
    }
    persistVisit();
    renderField._keep = true;
    renderField();
  };
  const on = fn => a => {
    fn(a.dataset, taps());
    again();
  };
  Object.assign(ACT, {
    vask: on((x, t) => {
      t[x.k] = x.v;
      const st = coach().st;
      // "Not quite": ask what you missed, then say it back again
      if (x.k === 'recap' && x.v === 'no') st.asked = st.asked.filter(id => id !== 'x5.115');
      st.recapNo = x.k === 'recap' && x.v === 'no';
    }),
    vaskdone: on((x, t) => (t.done = true)),
    vaskwalk: on((x, t) => (t.walk = true)),
    vaskarea: on((x, t) => {
      const marks = Object.assign({}, t.marks);
      if (marks[x.m]) delete marks[x.m];
      else if (areas().some(a => a.area === x.m && a.state === 'left')) marks[x.m] = true;
      t.marks = marks;
    }),
    vaskhold: on(() => (coach().st.hold = null)),
    vaskhere: on((x, t) => {
      t.marks = Object.assign({}, t.marks, { [x.m]: true });
      Questions.update(coach().st, { sp: 'R', text: Questions.visitAsk(x.m) });
    }),
    vaskskip: on((x, t) => (t.skip = Object.assign({}, t.skip, { [x.m]: true }))),
    vaskturn: on((x, t) => {
      const st = coach() && coach().st;
      t.turn = Object.assign({}, t.turn, { [x.k]: x.v });
      if (x.k === 'asked' && st) {
        if (x.v === 'saved' && !F.data.v_turn_words) F.data.v_turn_words = st.asksNew;
        st.asksNew = null;
        if (x.v === 'no') delete t.turn.asked; // if they ask again, so does the app
      }
      if (x.go) F.idx = visibleSteps().findIndex(s => s.special === 'v_repair');
    }),
  });
  return { head, cardHTML, topHTML, areaHTML, savedHTML, demoAnswer };
})();
window.VISITASK = VISITASK;
