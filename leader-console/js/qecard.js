/* =========================================================
   Whole-Home Coach: the live Next question card (shared: identical in both apps; upgrade 28)
   ---------------------------------------------------------
   On every process step with the Question coach on, the visit screen shows ONE next question,
   built by the Question Engine (js/questions.js) from what the homeowner just said and shaped to
   the buyer type from Know your buyer (f_bstyle), read again on every change.
   - Large question, rung (Facts / Effect / Future / Fix) and a few-word reason; "Other wording"
     shows the softer and deeper alternates; "Asked it" (or the rep saying it) moves on.
   - After the rep asks: "Pause. Let them answer." until the homeowner speaks; no new question while
     they are talking.
   - Must-ask dots for this buyer, their own words (quotes), and at most one quiet habit chip
     (stacked, trailing "or", closed, leading, move-on, telling, skipped rung) for 8 seconds.
   - Quiet mode hides it all with one tap; recording and transcript keep running.
   - No audio (consent declined or typing mode): tap the topic and what kind of answer it was,
     and the engine still picks the next question. Nothing is quoted from a tap.
   - Each step's Question coach switch and stage come from the process (step.qe = {on, stage});
     built-in steps have defaults (QE_STEP_STAGE) so no template change is needed.
   - The phone sends a small summary with its live snapshot; the console's live monitor shows it.
   The AI (upgrade 29): signed in, recording consent given and the company allowing outside AI, each homeowner answer
   also asks the function "questions" (action=next) for a better-worded question. The rules question shows at once;
   the AI's replaces it only if it arrives within 2.5 s, before the rep speaks or the homeowner says more, and passes
   the six rules again here (the server already checked them and that every quote is the homeowner's own words).
   At most one call every 6 seconds. Off, blocked, slow or failed: the rules question stays and nothing is shown.
   The Expert in the Room (0.43.0): on steps whose questionSet is "expert.<key>" the engine uses that template's own
   questions and rules (js/questions-expert.js). A scripted line shows as "Say this" with its follow-up question;
   Discovery shows its sub-stages above the question; step 11 offers the office call only once price is the only open
   question. The AI never rewords a question on the steps whose questions go in order.
   With the field captures (0.44.0, js/captures.js, field app only) Discovery's card shows what they just said with a
   mirroring tip, or the must-asks still open; step 8's paired priorities are two buttons; and the rep's kept pains
   replace the engine's guesses in "Present with their words" and in what is saved.
   ========================================================= */
const QE_STEP_STAGE = {
  // sales consultation
  sales: {
    warmup: 'frame',
    buyer: 'uncover',
    discovery: 'uncover',
    audit: 'inspect',
    summary: 'summary',
    options: 'present',
    objections: 'present',
    salesclose: 'commit',
  },
  // technician visit
  tech: { arrive: 'uncover', review: 'inspect', present: 'reframe', close: 'turnover' },
  // outbound calls: qualify a new lead; a rehash or follow-up on a job we visited opens with their words from the visit (upgrade 30)
  outbound: { discovery: 'qualify' },
  // inbound calls: off until a leader turns it on
  csr: {},
};
const qeTrack = t => (QE_STEP_STAGE[t] ? t : 'sales');
const qeDefault = (key, track) => QE_STEP_STAGE[qeTrack(track)][key] || null;
const QE_STAGE_LABEL = {
  frame: 'Opening',
  uncover: 'Discovery: must-asks and ladders',
  situation: 'Home facts',
  outcome: 'What they want',
  qualify: 'Qualify (sales only)',
  summary: 'Recap in their words',
  inspect: 'Show and ask',
  reframe: 'Repair or replace',
  present: 'Options check-ins',
  commit: 'Commitment',
  turnover: 'Turnover to a comfort advisor',
  followup: 'Follow-up call',
};
const QE_RUNG_LABEL = { facts: 'Facts', effect: 'Effect', future: 'Future', fix: 'Fix', tie: 'Fix' }; // tie: the rung's name before 0.43.0
const QE_MUST_LABEL = {
  system: 'System',
  comfort: 'Comfort',
  dust: 'Dust',
  bills: 'Bills',
  household: 'Household',
  noise: 'Noise',
  hot_water: 'Hot water',
  water_quality: 'Water quality',
  electrical: 'Electrical',
  plumbing: 'Plumbing',
  insulation: 'Insulation',
};
const QE_FLAG_LABEL = {
  stacked: 'Stacked',
  trailing_or: 'Trailing "or"',
  closed: 'Closed',
  leading: 'Leading',
  long: 'Too long',
  telling: 'Telling',
  move_on: 'Move-on',
  skipped_rung: 'Skipped a rung',
  budget_early: 'Budget too early',
  sensitive: 'Too personal',
  not_question: 'Not a question',
};
const QE_TAPS = [
  ['surface', 'Fine / short'],
  ['number', 'Gave a number'],
  ['person', 'Named someone'],
  ['vivid_word', 'Strong words'],
  ['future_worry', 'Worried'],
  ['wait_plan', 'Wants to wait'],
  ['buying_signal', 'Ready to look'],
];

const QEUI = (() => {
  const on = () => !!window.Questions;
  const AI_TOPICS = ['system', 'comfort', 'dust', 'bills', 'household', 'noise']; // the must-asks the server's TOPICS knows
  let aiOff = false; // the server said off or blocked: stop asking for this session
  const aiOn = () =>
    !aiOff &&
    typeof REAL === 'function' &&
    REAL() &&
    !!window.Backend &&
    Backend.status().on &&
    !!Backend.me() &&
    F.consent === 'yes';
  const whoOf = sp => (['T', 'R'].includes(sp) ? 'rep' : ['H', 'H2'].includes(sp) ? 'homeowner' : 'unknown');
  /** Ask the AI for a better-worded question; swap it in only if it is still the moment. */
  function aiAsk(q, step) {
    if (!aiOn() || !q.sug || q.sug.inOrder || q.wait) return;
    if ((q.sug.must || q.st.visit) && !AI_TOPICS.includes(q.sug.topic)) return; // the AI can't say it kept to hot water: the coach's own wording stays
    if (q.aiAt && Date.now() - q.aiAt < 6000) return;
    const tok = (q.aiTok = (q.aiTok || 0) + 1);
    q.aiAt = Date.now();
    const st = q.st,
      rules = q.sug,
      B = Questions.QE_BUYERS[st.buyer] || Questions.QE_BUYERS.neutral,
      d = F.data || {};
    // Expert Discovery moves through sub-stages: the AI is held to the one it is on (no budget before Qualify)
    const stage = rules.sub && Questions.QE_STAGES.includes(rules.stage) ? rules.stage : q.stage;
    const body = {
      action: 'next',
      stage,
      step: (step && step.title) || null,
      track: st.track,
      buyer: st.buyer,
      consent: true,
      interaction_id: F.iid || null,
      buyer_data: { f_bstyle: d.f_bstyle, f_bbackup: d.f_bbackup, f_border: d.f_border, f_bdetail: d.f_bdetail },
      lines: F.tx
        .filter(l => l && !l.cue && l.text && !(l.relevance && l.relevance !== 'conversation'))
        .slice(-8)
        .map(l => ({ who: whoOf(l.sp), text: String(l.text).slice(0, 400) })),
      state: {
        must: Questions.mustKeys(st),
        asked: Questions.mustKeys(st).filter(k => st.topics[k] && st.topics[k].asked),
        topics: Object.fromEntries(Object.entries(st.topics).map(([k, t]) => [k, { rung: t.rung, pain: t.pain }])),
        priority: (st.priority && st.priority.text) || null,
        contract: st.contract,
        quotes: st.quotes.slice(-8).map(x => x.text),
      },
      rules: { question: rules.question, rung: rules.rung, topic: rules.topic, why: rules.why },
    };
    let call;
    try {
      call = Backend.db().functions.invoke('questions', { body });
    } catch (e) {
      return;
    }
    Promise.race([call, new Promise(r => setTimeout(() => r({ timeout: true }), 2500))])
      .then(r => {
        const x = r && r.data;
        if (!x) return;
        if (x.status === 'off' || x.status === 'blocked') {
          aiOff = true;
          return;
        }
        if (x.status !== 'answered' || !x.question) return;
        if (tok !== q.aiTok || q.wait || q.sug !== rules) return; // too late: the rep asked, or the homeowner said more
        // on one area's ladder, the AI's wording stays on that area
        const ownArea = t => !st.visit || Questions.topicsOf(t, st).every(k => k === rules.topic);
        if (!ownArea(x.question)) return;
        if (!Questions.checkQuestion(x.question, st).ok) return; // the same six rules, checked again on the phone
        const alts = (x.alternates || [])
          .filter(a => a && a.text && Questions.checkQuestion(a.text, st).ok && ownArea(a.text))
          .slice(0, 2);
        const rung = x.rung && x.rung !== 'none' ? Questions.rung(x.rung) : rules.rung;
        q.sug = Questions.suggestWritten(st, rules, {
          question: x.question,
          rung,
          topic: st.visit ? rules.topic : x.topic,
          why: x.why,
          alternates: alts,
          id: 'ai.' + tok,
        });
        if (st.visit) st.lastSuggestion.topic = rules.topic;
        if (typeof refresh === 'function') refresh();
      })
      .catch(() => {});
  }
  /** This step's Question coach: the process setting, else the built-in default for its key. */
  function conf(s, track) {
    if (!s) return { on: false, stage: null };
    const tr = track || (typeof trackOf === 'function' && typeof P !== 'undefined' && P ? trackOf(P) : 'sales');
    if (s.qe && typeof s.qe === 'object')
      return { on: s.qe.on !== false, stage: s.qe.stage || qeDefault(s.key, tr) || 'uncover' };
    let st = qeDefault(s.key, tr);
    if (st === 'qualify' && tr === 'outbound' && typeof F !== 'undefined' && F && F.qeEarlier) st = 'followup'; // we have their words: it's a rehash or follow-up call
    return { on: !!st && s.special !== 'hh', stage: st || 'uncover' };
  }
  /** The Expert template's settings and captures for this step, or null on any other template. */
  function expertOf(step) {
    const m = /^expert\.(\w+)$/.exec((step && step.questionSet) || '');
    if (!m) return null;
    const d = F.data || {},
      yes = v => (v == null || v === '' ? null : v === 'Yes' ? 'yes' : 'no'),
      ticked = id => d[id] === 'done',
      company = window.CompanyProfile
        ? Object.fromEntries(CompanyProfile.FIELDS.map(f => [f.key, CompanyProfile.valueText(f.key)]))
        : {},
      live = window.GUIDE ? GUIDE.live(P.steps, d) : {};
    // the objection picked on step 11, else the open question picked on step 11 or 10
    const KIND = {
      Price: 'price',
      'Getting other bids': 'quotes',
      'Spouse or other decision-maker': 'spouse',
      Timing: 'timing',
      'The solution': 'solution',
      'The company': 'company',
      'The price': 'price',
    };
    const open = KIND[d.e_obj_type] || KIND[d.e_obj_q] || KIND[d.e_open] || null;
    return {
      key: m[1],
      visit: P.visit ? VISIT.talk() : null, // The Whole-Home Visit (js/visit-template.js)
      whole: !!(step.qe && step.qe.wholeHome),
      partner: !!(window.CompanyProfile && live.lead_source && CompanyProfile.isPartner(live.lead_source)),
      vals: Object.assign(company, live),
      company: yes(d.e_yes_company),
      solution: yes(d.e_yes_solution),
      open,
      isolated: ticked('e_isolate') && open === 'price',
      agreed: /^Yes/.test(d.e_agreed || ''),
      kept: window.CAPS ? CAPS.topics() : [],
      bids: d.e_bids === 'Getting other bids',
      priceEarly: /^Yes/.test(d.e_priceguard || ''),
      missing: !!d.e_dm && d.e_dm !== 'All here',
      has: {
        timing: !!d.e_timing,
        quotes: !!d.e_others,
        budget: !!d.e_budget && d.e_budget !== 'Not discussed',
      },
      done: {
        situation: ticked('e_situation'),
        must: ticked('e_mustasks'),
        ladder: ticked('e_ladder'),
        story: ticked('v_home_story'),
        outcome: ticked('e_outcome_q') || !!String(d.e_outcome || '').trim(),
        qualify: ticked('e_qualify'),
        summary: ticked('e_summary'),
      },
    };
  }
  const trackKind = () => (typeof trackOf === 'function' && P && trackOf(P) === 'tech' ? 'tech' : 'sales');
  const spOf = sp => (['T', 'R'].includes(sp) ? 'R' : ['H', 'H2'].includes(sp) ? 'H' : null);
  function state() {
    if (!F.qe || !F.qe.st) {
      setTimeout(loadEarlier, 0);
      F.qe = {
        st: Questions.newState({
          track: trackKind(),
          month: new Date().getMonth() + 1,
          buyer: F.data && F.data.f_bstyle,
        }),
        n: 0,
        sug: null,
        wait: false,
        flag: null,
        quiet: !!(F.qe && F.qe.quiet),
        alt: false,
        stage: null,
        buyer: null,
        tapTopic: null,
      };
      if (F.qeEarlier) Questions.setEarlier(F.qe.st, F.qeEarlier);
    }
    return F.qe;
  }
  /** Feed every new transcript line to the engine; keep the stage and buyer current; pick the next question when it is due. */
  function sync(step) {
    if (!on() || !F || !F.tx) return null;
    const at = step || (typeof curStep === 'function' ? curStep() : null);
    const q = state(),
      st = q.st,
      c = conf(at);
    let due = !q.sug && !q.wait;
    const ex = c.on ? expertOf(at) : null,
      exKey = JSON.stringify(ex);
    if (P.visit && !ex) Questions.setVisit(st, VISIT.talk()); // step 6 has no questions of its own, and still listens
    if (exKey !== q.exKey) {
      // a capture or a new step can open or close a question; a leader's or the AI's question on screen stays
      if (!q.wait && (!q.sug || q.sug.source === 'rules' || (st.expert || {}).key !== (ex || {}).key)) due = true;
      if ((st.expert || {}).key !== (ex || {}).key) q.wait = false;
      Questions.setExpert(st, ex);
      q.exKey = exKey;
    }
    const buyer = Questions.buyerKey(F.data && F.data.f_bstyle);
    if (buyer !== q.buyer) {
      Questions.setBuyer(st, buyer);
      q.buyer = buyer;
      due = due || !q.wait;
    }
    if (c.on && c.stage !== q.stage) {
      st.stage = c.stage;
      q.stage = c.stage;
      due = true;
      q.wait = false;
      q.flag = null;
    } // a new step: last step's habit chip goes
    const lines = F.tx.slice(q.n);
    q.n = F.tx.length;
    let heard = false;
    for (const l of lines) {
      if (!l || l.cue || !l.text) continue;
      const sp = spOf(l.sp),
        before = st.log.length;
      Questions.update(st, sp ? { sp, text: l.text, at: l.at } : { text: l.text, at: l.at });
      const last = st.log[st.log.length - 1];
      if (st.log.length > before && last.who === 'rep') {
        if (window.PREP) PREP.heard(at, l.text, l.si); // the question they prepared for today
        const f = (st.lastRep.flags || []).find(x => x.type !== 'long_for_buyer');
        if (f) {
          q.flag = { type: f.type, fix: f.fix, at: Date.now() };
          setTimeout(() => {
            if (typeof refresh === 'function') refresh();
          }, 8100);
        }
        if (/\?/.test(l.text)) {
          q.wait = true;
          q.pauseAt = Date.now();
          setTimeout(() => {
            if (typeof refresh === 'function') refresh();
          }, 3100);
        }
      } else if (st.log.length > before && last.who === 'homeowner') {
        q.wait = false;
        due = true;
        heard = true;
        if (window.CAPS) CAPS.heard(at, st, l.text); // words the rep may want to keep
      }
    }
    // a pair of priorities stays until the rep taps the one they picked, unless the homeowner raises something else
    if (q.sug && q.sug.pair && (st.expert || {}).key === 'options' && !(heard && st.lastAnswer.objection)) {
      due = false;
      q.wait = false;
    }
    if (due && c.on) {
      pick(q);
      if (heard && q.sug) aiAsk(q, step);
    }
    return q;
  }
  /** The next question, and in the Expert template's Discovery the sub-stage it belongs to. */
  function pick(q) {
    q.sug = Questions.next(q.st);
    q.alt = false;
    const ex = q.st.expert;
    if (q.sug && ex && ex.key === 'discovery') q.sub = q.sug.sub = Questions.subOf(q.sug);
  }
  /** They picked one of a pair of priorities (or both): keep it, and go on to the next question. */
  function pair(which) {
    const q = state(),
      s = q.sug;
    if (!s || !s.pair) return;
    if (window.CAPS) CAPS.addPriorities(which === 'both' ? s.pair : [s.pair[+which]]);
    if (!q.st.asked.includes(s.id)) q.st.asked.push(s.id);
    q.sug = null; // the next one is picked with the new priority in hand
  }
  /** Skip a scripted line: it is not offered again this visit. */
  function skip() {
    const q = state();
    if (q.sug && !q.st.asked.includes(q.sug.id)) q.st.asked.push(q.sug.id);
    pick(q);
  }
  function asked(text) {
    const q = state(),
      s = q.sug;
    if (window.PREP) PREP.heard(curStep(), text);
    if (s && s.scripted && !s.then) {
      // only words to say: nothing to wait for, so go on to the question after it
      Questions.update(q.st, { sp: 'R', text });
      return skip();
    }
    Questions.update(q.st, { sp: 'R', text });
    q.wait = true;
    q.pauseAt = Date.now();
    q.alt = false;
    if (ownCard(q)) VISITASK.demoAnswer(q, s);
    setTimeout(() => {
      if (typeof refresh === 'function') refresh();
    }, 3100);
  }
  function tap(kind) {
    const q = state();
    const last = q.st.lastRep && q.st.lastRep.topic;
    const topic =
      q.tapTopic ||
      (q.st.visit && (q.wait ? last : (q.sug && q.sug.topic) || last || 'general')) ||
      (q.sug && Questions.mustKeys(q.st).includes(q.sug.topic) ? q.sug.topic : null) ||
      (q.st.lastRep && q.st.lastRep.topic) ||
      'system';
    Questions.update(q.st, { tag: { topic, signals: [kind] } });
    q.wait = false;
    q.tapTopic = null;
    pick(q);
  }
  /** The engine's brief, with the pains the rep kept in place of the ones it guessed (Expert template). */
  function keptBrief(st) {
    const br = Questions.brief(st),
      kept = window.CAPS && CAPS.brief();
    if (!kept) return br;
    return Object.assign({}, br, {
      priority: { topic: kept[0].topic, text: kept[0].text },
      pains: kept.map(p => ({
        topic: p.topic || 'general',
        label: p.topic || '',
        quote: p.text,
        person: p.person,
        rung: p.rung,
        top: p.top,
      })),
    });
  }
  /** Present with their words: the #1 priority, each pain in their words, who it affects, and the upfront agreement. */
  function briefHTML(st, stage) {
    if (stage === 'followup' && st.earlier) {
      const e = st.earlier;
      return `<div class="qe-brief" id="qeBrief"><div class="eyebrow">What they said at the visit</div>${e.priority ? `<div class="qe-pain top"><b>#1 priority</b> “${esc(e.priority)}”</div>` : ''}
        ${e.pains
          .filter(p => p.quote !== e.priority)
          .slice(0, 3)
          .map(
            p =>
              `<div class="qe-pain"><b>${esc(QE_MUST_LABEL[p.topic] || p.topic)}</b> “${esc(p.quote)}”${p.person ? ` <span class="muted">· ${esc(p.person)}</span>` : ''}</div>`
          )
          .join('')}
        <div class="tip">Upfront agreement at the visit: ${e.contract === 'agreed' ? 'agreed' : e.contract === 'open' ? 'they had a concern' : 'not set'}.</div></div>`;
    }
    if (!['summary', 'present', 'commit', 'objection'].includes(stage) && !st.objection) return '';
    const br = keptBrief(st);
    if (!br.pains.length && !br.priority && !br.contract) return '';
    const ag =
      br.contract === 'agreed'
        ? '<span class="pill pass">Agreed</span> Right company, right solution, fair price: go back to it at the close.'
        : br.contract === 'open'
          ? '<span class="pill warn">Not settled</span> They had a concern when you set it. Find out which part before you present.'
          : br.contract === 'asked'
            ? '<span class="pill plain">Asked</span> Waiting for their answer.'
            : '<span class="pill plain">Not set</span> Set it before you present: right company, right solution, fair price.';
    return `<div class="qe-brief" id="qeBrief"><div class="eyebrow">Present with their words</div>
      ${br.priority ? `<div class="qe-pain top"><b>#1 priority</b> ${br.priority.text ? `“${esc(br.priority.text)}”` : esc(QE_MUST_LABEL[br.priority.topic] || br.priority.topic)}</div>` : ''}
      ${br.pains
        .filter(p => !p.top || !(br.priority && br.priority.text))
        .slice(0, 4)
        .map(
          p =>
            `<div class="qe-pain"><b>${esc(QE_MUST_LABEL[p.topic] || p.label)}</b> ${p.quote ? `“${esc(p.quote)}”` : '<span class="muted">(tapped, no words)</span>'}${p.person ? ` <span class="muted">· ${esc(p.person)}</span>` : ''}${p.rung ? ` <span class="muted">· ${esc(QE_RUNG_LABEL[p.rung])}</span>` : ''}</div>`
        )
        .join('')}
      <div class="tip">Upfront agreement: ${ag}</div></div>`;
  }
  /** Discovery's sub-stages above the question (Expert template only). */
  function subsHTML(q) {
    const subs = Questions.subProgress(q.st, q.sub);
    if (!subs.length) return '';
    return `<ol class="qe-subs" id="qeSubs" aria-label="Discovery sub-stages">${subs
      .map(x => {
        const n = x.key === 'must' && !x.done ? ` ${x.n} of ${x.of}` : '';
        return `<li class="${x.now ? 'now' : ''}"${x.now ? ' aria-current="step"' : ''}>${esc(x.label)}${n}${x.done && !x.now ? ' ✓<span class="sr">(done)</span>' : ''}</li>`;
      })
      .join('')}</ol>`;
  }
  /** Discovery only: the must-asks still open, or their words and a mirroring tip. */
  function heardHTML(q) {
    const st = q.st;
    if (!st.expert || st.expert.key !== 'discovery' || !q.sug) return '';
    if (q.sub === 'must') {
      const left = Questions.mustKeys(st).filter(k => !Questions.mustAsked(st, k));
      return left.length
        ? `<div class="tip" id="qeLeft"><b>Still to ask:</b> ${left.map(k => esc(QE_MUST_LABEL[k])).join(', ')}</div>`
        : '';
    }
    const a = st.lastAnswer,
      words = a && a.text.split(/\s+/).length;
    const said = a && (words <= 14 ? a.text : a.quotes[0]);
    if (q.sub !== 'ladder' || !said || words < 3) return '';
    const mirror = Questions.mirror(a.text) && Questions.mirror(said);
    return `<div class="tip" id="qeSaid">They said: “${esc(said.replace(/[.!]+$/, ''))}”</div>${mirror ? `<div class="qe-mirror" id="qeMirror"><b>Or just mirror:</b> “${esc(mirror)}” Then wait.</div>` : ''}`;
  }
  /** The Whole-Home Visit calls each topic by its area of the home. */
  const topicLabel = (st, k) =>
    ((st.visit && Object.values(Questions.QE_AREAS).find(a => a.topic === k)) || {}).label || QE_MUST_LABEL[k] || k;
  const pairHTML = s => `<div class="qe-q" id="qeQ">${esc(s.question)}</div><div class="tip">Tap the one they pick</div>
      <div class="qe-pair">${s.pair.map((x, i) => `<button class="btn primary" data-act="qepair" data-i="${i}">${esc(x)}</button>`).join('')}</div>
      <div class="qe-acts"><button class="btn small" data-act="qepair" data-i="both">Both matter</button><button class="btn small" data-act="qepass">Skip</button></div>`;
  const noteHTML = s =>
    `<div class="qe-note" id="qeNote" role="note"><b aria-hidden="true">!</b><span>${esc(s.note)}</span></div>`;
  /** A scripted line: words to say, then the question to ask. */
  function sayHTML(s) {
    return `<div class="qe-say" id="qeSay"><div class="qe-h"><b>Say this</b><span>in your own words</span><button class="btn small" data-act="qequiet" aria-label="Hide the question coach">Quiet</button></div>
      <p>“${esc(s.question)}”</p>${s.then ? `<div class="qe-then">Then ask: <b>${esc(s.then)}</b></div>` : ''}${s.note ? noteHTML(s) : ''}
      <div class="qe-acts"><button class="btn primary" data-act="qeasked">Said it</button><button class="btn" data-act="qepass">Skip</button></div></div>`;
  }
  const hearing = () => F.consent === 'yes' && !(typeof listenMode === 'function' && listenMode() === 'type');

  /** Nothing is recorded: tap the topic and the kind of answer. */
  function tapsHTML(q) {
    const st = q.st,
      s = q.sug,
      at = q.tapTopic || (q.wait && st.visit && st.lastRep ? st.lastRep.topic : s && s.topic);
    return `<div class="qe-taps"><div class="eyebrow">No audio: tap what they said</div>
      <div class="chips" role="radiogroup" aria-label="Topic">${(st.visit
        ? Questions.visitAreas(st).map(x => x.topic)
        : Questions.mustKeys(st)
      )
        .map(
          k =>
            `<button type="button" class="${at === k ? 'on' : ''}" data-act="qetopic" data-k="${k}">${esc(topicLabel(st, k))}</button>`
        )
        .join('')}</div>
      <div class="chips">${QE_TAPS.map(([k, l]) => `<button type="button" data-act="qetap" data-k="${k}">${esc(l)}</button>`).join('')}</div></div>`;
  }
  /** Discovery in The Whole-Home Visit has a card of its own (js/visitask.js). */
  const ownCard = q => !!window.VISITASK && !!q.st.visit && !!q.st.expert && q.st.expert.key === 'discovery';

  /** The card on the visit step screen. */
  function cardHTML(step) {
    const c = conf(step);
    if (!c.on || !on()) return '';
    const q = sync(step);
    if (!q) return '';
    if (ownCard(q)) return VISITASK.cardHTML(q, hearing() ? '' : tapsHTML(q));
    if (q.quiet)
      return `<div class="qe-card qe-quiet" id="qeCard"><button class="btn small" data-act="qequiet">Show the question coach</button></div>`;
    const st = q.st,
      s = q.sug,
      B = Questions.QE_BUYERS[st.buyer] || Questions.QE_BUYERS.neutral;
    const must = Questions.mustKeys(st)
      .map(k => {
        const T = st.topics[k];
        const r = T && T.rung;
        return `<span class="qp-dot${T && T.asked ? ' on' : ''}${r === 'future' || r === 'fix' ? ' deep' : ''}" title="${esc(topicLabel(st, k))}${r ? ': ' + esc(QE_RUNG_LABEL[r]) : ''}">${esc(topicLabel(st, k))}</span>`;
      })
      .join('');
    const quotes = st.quotes.slice(-3).reverse();
    const flag = q.flag && Date.now() - q.flag.at < 8000 ? q.flag : null;
    const pausing = q.wait && q.pauseAt && Date.now() - q.pauseAt < 3000;
    // Discovery with the capture cards: their words are in the cards right below
    const onCards = !!window.CAPS && !!st.expert && st.expert.key === 'discovery';
    const subs = subsHTML(q),
      say = !!(s && s.scripted && !q.wait),
      label = s && !q.wait && s.label;
    const head = `<div class="qe-h"><span class="eyebrow">Next question${label ? ' · ' + esc(label) : s && s.rung ? ' · ' + esc(QE_RUNG_LABEL[s.rung]) : ''}</span>${s && s.source === 'ai' && !q.wait ? '<span class="pill ai" id="qeAi">AI</span>' : ''}${s && s.source === 'leader' && !q.wait ? `<span class="pill lead" id="qeLead">From ${esc(s.from || 'your leader')}</span>` : ''}${s && s.chip && !q.wait ? `<span class="pill plain" id="qeChip">${esc(s.chip)}</span>` : st.expert && B === Questions.QE_BUYERS.neutral ? '' : `<span class="pill plain" title="${esc(B.how)}">${esc(B.name)}</span>`}<button class="btn small" data-act="qequiet" aria-label="Hide the question coach">Quiet</button></div>`;
    let body;
    if (s && s.pair && window.CAPS) body = pairHTML(s);
    else if (q.wait)
      body = `<div class="qe-wait" id="qeWait">${pausing ? 'Pause. Count to three.' : 'Let them answer.'}</div><div><button class="btn small" data-act="qeskip">Next question anyway</button></div>`;
    else if (!s) body = `<div class="tip">Nothing to ask right now. Keep listening.</div>`;
    else
      body = `<div class="qe-q" id="qeQ">${esc(s.question)}</div>${heardHTML(q) || `<div class="tip">${esc(s.why || '')}${s.stage && s.stage !== 'ladder' && s.stage !== 'uncover' && !s.inOrder && !subs ? ' · ' + esc(QE_STAGE_LABEL[s.stage] || s.stage) : ''}</div>`}${s.after ? `<div class="qe-then">After a yes, say: <b>${esc(s.after)}</b></div>` : ''}${s.note ? noteHTML(s) : ''}
      <div class="qe-acts"><button class="btn small primary" data-act="qeasked">Asked it</button>${(s.alternates || []).length ? `<button class="btn small" data-act="qealt" aria-expanded="${q.alt}">Other wording</button>` : ''}</div>
      ${q.alt ? `<div class="qe-alts">${s.alternates.map((a, i) => `<button class="qe-altbtn" data-act="qeuse" data-i="${i}"><small>${{ softer: 'Softer', deeper: 'Deeper', say: 'Say' }[a.style] || 'Softer'}</small>${esc(a.text)}</button>`).join('')}</div>` : ''}`;
    const taps = hearing() ? '' : tapsHTML(q);
    return `<div class="qe-card${say ? ' qe-saying' : ''}" id="qeCard">${say ? sayHTML(s) : head + subs + body}
      ${flag ? `<div class="qe-flag" id="qeFlag"><b>${esc(QE_FLAG_LABEL[flag.type] || flag.type)}.</b> ${esc(flag.fix || '')}</div>` : ''}
      ${subs || (s && s.inOrder) || (st.expert && st.expert.key === 'objections') ? '' : `<div class="qp-dots" aria-label="Must-asks">${must}</div>`}
      ${['summary', 'present', 'commit'].includes(q.stage) || onCards ? '' : quotes.length ? `<div class="qe-quotes">${quotes.map(x => `<span>“${esc(x.text)}”</span>`).join('')}</div>` : ''}
      ${onCards ? '' : briefHTML(st, q.stage)}
      ${taps}</div>`;
  }

  /** The pod leader sent a question from the live monitor: it becomes the next question until the rep asks it or the homeowner talks. */
  function leaderAsk(text, from) {
    const t = String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    if (!on() || !t) return false;
    const q = state();
    q.sug = {
      question: t,
      alternates: [],
      rung: null,
      topic: 'general',
      stage: q.stage,
      why: `${from || 'Your leader'} suggests asking this next`,
      source: 'leader',
      from: from || null,
      id: 'lead.' + Date.now(),
    };
    q.wait = false;
    q.alt = false;
    q.quiet = false;
    q.aiTok = (q.aiTok || 0) + 1; // an AI answer still on its way does not replace it
    q.st.lastSuggestion = { id: q.sug.id, text: t };
    return true;
  }
  /** What is saved with the visit (field_data.qe): their #1 priority and pains in their own words, the agreement, the buyer.
      Company data only: used for the job notes, the follow-up email and later rehash calls; never in the learning store. */
  function record() {
    if (!on() || !F.qe || !F.qe.st) return undefined;
    const st = F.qe.st,
      br = keptBrief(st);
    if (!br.priority && !br.pains.length && !br.contract) return undefined;
    return {
      v: 1,
      priority: (br.priority && br.priority.text) || null,
      priority_topic: (br.priority && br.priority.topic) || null,
      contract: br.contract || null,
      buyer: st.buyer,
      pains: br.pains
        .map(p => {
          // the #1 priority is kept above; under its topic keep their own best words too
          const q =
            !(window.CAPS && CAPS.brief()) && p.top && p.quote === (br.priority && br.priority.text)
              ? Questions.bestQuote(st, p.topic)
              : null;
          return {
            topic: p.topic,
            quote: q ? q.text.replace(/[.!?]+$/, '') : p.quote,
            person: p.person || null,
            rung: p.rung || null,
          };
        })
        .filter(p => p.quote)
        .slice(0, 5),
    };
  }
  /** Clean copies of the AI questions the rep asked, for the company's review list (field_data.written). No customer words;
      the server checks each one again. Nothing once the homeowner has taken back their consent. */
  function written() {
    const st = F && F.qe && F.qe.st;
    return st && F.consent === 'yes' && (st.written || []).length
      ? st.written.map(w => Object.assign({}, w))
      : undefined;
  }
  /** A follow-up or rehash call: load what the homeowner said at the earlier visit on this job (same company only). */
  async function loadEarlier() {
    if (!on() || !F.job || F.qeEarlier !== undefined) return;
    F.qeEarlier = null;
    if (!(typeof REAL === 'function' && REAL()) || !window.Backend || !Backend.db()) return;
    const ref = String(F.job.customerId || F.job.id || '');
    if (!ref) return;
    try {
      const { data } = await Backend.db().rpc('earlier_words', { p_customer_ref: ref, p_exclude: F.iid || null });
      if (data && (data.priority || (data.pains || []).length)) {
        F.qeEarlier = data;
        const q = state();
        Questions.setEarlier(q.st, data);
        q.sug = null;
        if (typeof refresh === 'function') refresh();
      }
    } catch (e) {}
  }
  /** What the phone sends with its live snapshot (small: one question, the dots, the last habit). */
  function snap() {
    if (!on() || !F.qe || !F.qe.st) return null;
    const q = F.qe,
      st = q.st,
      B = Questions.QE_BUYERS[st.buyer] || Questions.QE_BUYERS.neutral;
    return {
      q: q.sug && !q.wait ? [q.sug.question, q.sug.then].filter(Boolean).join(' ') : null,
      ai: !!(q.sug && q.sug.source === 'ai'),
      lead: !!(q.sug && q.sug.source === 'leader'),
      stage: q.stage || null,
      track: st.track,
      rung: (q.sug && q.sug.rung) || null,
      why: (q.sug && q.sug.why) || null,
      wait: !!q.wait,
      buyer: st.buyer,
      quiet: !!q.quiet,
      must: Questions.mustKeys(st).map(k => ({
        k,
        label: st.visit ? topicLabel(st, k) : undefined,
        asked: st.visit ? Questions.mustAsked(st, k) : !!(st.topics[k] && st.topics[k].asked),
        rung: (st.topics[k] && st.topics[k].rung) || null,
      })),
      flag: q.flag && Date.now() - q.flag.at < 60000 ? q.flag.type : null,
      flags: st.log
        .filter(l => l.who === 'rep')
        .reduce((t, l) => {
          for (const f of l.flags) t[f] = (t[f] || 0) + 1;
          return t;
        }, {}),
      quotes: st.quotes.slice(-3).map(x => x.text),
      priority: (st.priority && st.priority.text) || null,
      contract: st.contract || null,
    };
  }
  /** The live monitor's card, from a phone's snapshot (or the console's own demo visit). */
  function monHTML(d, who) {
    if (!d) return '';
    const B = (window.Questions && Questions.QE_BUYERS[d.buyer]) || { name: d.buyer || 'Not read yet' };
    const fl = Object.entries(d.flags || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    return `<div class="card" id="qeMon" style="display:grid;gap:8px"><div class="rec-top"><h3>Question coach</h3><span class="pill plain">${esc(B.name)}</span></div>
      <div class="tip">${d.quiet ? `${esc(who)} has the question coach hidden.` : d.wait ? `${esc(who)} just asked. Waiting for the homeowner.` : d.q ? `On ${esc(who)}'s screen now${d.rung ? ' · ' + esc(QE_RUNG_LABEL[d.rung] || d.rung) : ''}:` : 'No question on screen.'}</div>
      ${d.q && !d.quiet && !d.wait ? `<div class="quote" style="font-size:var(--fs-l)">${d.lead ? '<span class="pill lead">Sent by you</span> ' : ''}${esc(d.q)}${d.why ? `<div class="tip">${esc(d.why)}</div>` : ''}</div>` : ''}
      <div class="qp-dots">${(d.must || []).map(m => `<span class="qp-dot${m.asked ? ' on' : ''}${['future', 'fix', 'tie'].includes(m.rung) ? ' deep' : ''}">${esc(m.label || QE_MUST_LABEL[m.k] || m.k)}${m.rung ? ' · ' + esc(QE_RUNG_LABEL[m.rung]) : ''}</span>`).join('')}</div>
      ${(d.quotes || []).length ? `<div class="qe-quotes">${d.quotes.map(x => `<span>“${esc(x)}”</span>`).join('')}</div>` : ''}
      ${d.priority ? `<div class="tip"><b>#1 priority:</b> “${esc(d.priority)}”</div>` : ''}${d.contract ? `<div class="tip">Upfront agreement: ${esc({ agreed: 'agreed', open: 'not settled', asked: 'asked, waiting' }[d.contract] || d.contract)}</div>` : ''}
      ${fl.length ? `<div class="tip">Habits this visit: ${fl.map(([k, n]) => `${esc(QE_FLAG_LABEL[k] || k)} ×${n}`).join(', ')}</div>` : ''}</div>`;
  }
  return {
    conf,
    sync,
    pick,
    skip,
    pair,
    cardHTML,
    snap,
    monHTML,
    asked,
    tap,
    state,
    record,
    written,
    loadEarlier,
    leaderAsk,
  };
})();
window.QEUI = QEUI;

Object.assign(ACT, {
  qequiet: () => {
    const q = QEUI.state();
    q.quiet = !q.quiet;
    refresh();
  },
  qeasked: () => {
    const q = QEUI.state();
    if (q.sug) QEUI.asked([q.sug.question, q.sug.then].filter(Boolean).join(' '));
    refresh();
  },
  qealt: () => {
    const q = QEUI.state();
    q.alt = !q.alt;
    refresh();
  },
  qeuse: a => {
    const q = QEUI.state();
    const x = q.sug && q.sug.alternates[+a.dataset.i];
    if (x) QEUI.asked(x.text);
    refresh();
  },
  qeskip: () => {
    const q = QEUI.state();
    q.wait = false;
    QEUI.pick(q);
    refresh();
  },
  qepair: a => {
    QEUI.pair(a.dataset.i);
    refresh();
  },
  qepass: () => {
    QEUI.skip();
    refresh();
  },
  qetopic: a => {
    const q = QEUI.state();
    q.tapTopic = a.dataset.k;
    refresh();
  },
  qetap: a => {
    QEUI.tap(a.dataset.k);
    refresh();
  },
});
