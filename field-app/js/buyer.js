/* =========================================================
   Whole-Home Coach: know your buyer (shared: identical in both apps)
   ---------------------------------------------------------
   The discovery step that comes right after the opening of the
   in-home sales process, and the presentation that follows it.

   1. Four buyer styles on two reads: pace (fast or measured) and
      focus (results or people). Get to the point = fast + results,
      Paint the picture = fast + people, Step by step = measured + people,
      Show the work = measured + results. Two readiness types sit on
      top: the Ready buyer (knows the system, features and budget)
      and the Disengaged buyer (not looking today).
   2. Five discovery questions. Each finds the comfort problem and
      shows how this person decides. Two check questions confirm the
      read before presenting: their answer beats the read.
   3. read(): Coach's suggestion from what the homeowner SAYS and
      DOES in the conversation (pace, focus, answers to the five
      questions), per person in the room. It never uses job, age,
      gender or the house: it has no such inputs. It waits for two
      signals on each read before it calls a style.
   4. plan(): how to present to this buyer. Only the delivery
      changes (what comes first, how much detail, how to ask). The
      inspection, sizing, recommendation, price and disclosures are
      never changed by a buyer style.
   5. order() / learned(): the company's own visits teach which
      questions sort buyers fastest and which way of presenting
      closes best for each style. Aggregates only (counts), never
      customer words (see backend buyer_learning()).
   ========================================================= */
const BUYER_STYLES = {
  driver: {
    key: 'driver',
    name: 'Get to the point',
    pace: 'fast',
    focus: 'results',
    open: 'The recommendation',
    options: 'Best fit, plus one alternative',
    proof: 'The result and the install date',
    price: 'State it early and plainly',
    tempo: 'Brisk',
    avoid: 'Long small talk',
    ask: '“Does this solve it? Shall we pick a date?”',
    first: 'rec',
    detail: 'short',
  },
  socializer: {
    key: 'socializer',
    name: 'Paint the picture',
    pace: 'fast',
    focus: 'people',
    open: 'What life at home will feel like',
    options: 'Two, described in pictures',
    proof: 'A real customer story (only one you can stand behind)',
    price: 'Tie it to what excited them',
    tempo: 'Lively, with gentle steering',
    avoid: 'Dense spec sheets',
    ask: '“Is this the one? Let me write down what we agreed.”',
    first: 'rec',
    detail: 'short',
  },
  relater: {
    key: 'relater',
    name: 'Step by step',
    pace: 'measured',
    focus: 'people',
    open: 'What each person told you',
    options: 'One at a time, compared gently',
    proof: 'Reviews, warranty, who to call',
    price: 'Explain it calmly and leave room',
    tempo: 'Slow, with check-ins',
    avoid: 'Pressure for a quick yes',
    ask: '“What would each of you need to feel good about this?”',
    first: 'how',
    detail: 'full',
  },
  analytical: {
    key: 'analytical',
    name: 'Show the work',
    pace: 'measured',
    focus: 'results',
    open: 'How you reached the answer',
    options: 'Side by side, in writing',
    proof: 'Load calculation, specs, warranty terms',
    price: 'Itemize it',
    tempo: 'Steady, with time to read',
    avoid: 'Rounding or “trust me”',
    ask: '“Which numbers would you like to check before deciding?”',
    first: 'how',
    detail: 'full',
  },
};
const BUYER_READY = {
  ready: {
    key: 'ready',
    name: 'Ready buyer',
    what: 'They name the system, features and budget.',
    do: 'Confirm the request, check that it fits the home, and quote it. If it does not fit, say so plainly.',
  },
  disengaged: {
    key: 'disengaged',
    name: 'Disengaged buyer',
    what: 'Not looking today.',
    do: 'Ask: “Is this worth looking at today, or is the timing wrong?” If the timing is wrong, leave a written summary and go.',
  },
};
const BUYER_STYLE_OPTS = [
  'Get to the point',
  'Paint the picture',
  'Step by step',
  'Show the work',
  'Ready buyer',
  'Disengaged buyer',
];
// The small line under each type on the pick buttons.
const BUYER_STYLE_HINTS = {
  'Get to the point': 'Fast · results',
  'Paint the picture': 'Fast · people',
  'Step by step': 'Measured · people',
  'Show the work': 'Measured · results',
};
// The five discovery questions. listen: what each style tends to say first. axis: which read the answer sorts best.
const BUYER_QS = [
  {
    id: 'q1',
    task: 'k_bq1',
    text: '“What’s going on with the system, and why look at it now?”',
    axis: 'both',
    listen: {
      driver: 'One line and a deadline',
      socializer: 'A story, with detours',
      relater: 'Who in the home is uncomfortable',
      analytical: 'Dates, history, past repairs',
    },
  },
  {
    id: 'q2',
    task: 'k_bq2',
    text: '“Walk me through the house. Where and when is it least comfortable?”',
    axis: 'both',
    listen: {
      driver: 'Points to the worst room and moves on',
      socializer: 'Describes guests and gatherings',
      relater: 'Describes each person’s room',
      analytical: 'Gives temperatures, times and patterns',
    },
  },
  {
    id: 'q3',
    task: 'k_bq3',
    text: '“When this is finished, what has to be true for you to say it was the right call?”',
    axis: 'focus',
    listen: {
      driver: 'It works, soon',
      socializer: 'They love it and can talk about it',
      relater: 'Everyone is comfortable, no regrets',
      analytical: 'The numbers held up',
    },
  },
  {
    id: 'q4',
    task: 'k_bq4',
    text: '“Think of your last big purchase for the house. How did you decide?”',
    axis: 'pace',
    listen: {
      driver: 'Chose fast, on results',
      socializer: 'Went with a feeling or a friend’s tip',
      relater: 'Talked it over at length',
      analytical: 'Researched and compared',
    },
  },
  {
    id: 'q5',
    task: 'k_bq5',
    text: '“Who else will live with this decision, and how do you like to make it together?”',
    axis: 'pace',
    listen: {
      driver: '“I’ll decide”',
      socializer: '“They’ll love it”',
      relater: '“We need to talk first”',
      analytical: '“We’ll both review it”',
    },
  },
];
const BUYER_CHECKS = [
  { id: 'c1', task: 'k_bc1', text: '“Would you like my recommendation first, or how I got there first?”' },
  { id: 'c2', task: 'k_bc2', text: '“How much detail is useful to you: the short version or all of it?”' },
];
// How to tell, from the rep's own line, that a question was asked (in their own words is fine)
const BUYER_ASKED = {
  q1: ['why look at it now', 'going on with the system', 'what made today', 'why now'],
  q2: ['walk me through the house', 'least comfortable', 'where and when'],
  q3: ['the right call', 'has to be true', 'right decision'],
  q4: ['last big purchase', 'how did you decide', 'last time you bought'],
  q5: ['who else will live', 'make it together', 'who else is part', 'who else will be'],
  c1: ['recommendation first', 'how i got there first', 'how i got there'],
  c2: ['short version', 'all of it', 'how much detail'],
};
// What to listen for. Words and phrases only: the read never looks at who the person is.
const BUYER_WORDS = {
  results: [
    'cost',
    'costs',
    'price',
    'prices',
    'money',
    'bill',
    'bills',
    'budget',
    'dollars',
    '$',
    'how soon',
    'when can',
    'schedule',
    'deadline',
    'spec',
    'specs',
    'seer',
    'efficient',
    'efficiency',
    'performance',
    'numbers',
    'number',
    'data',
    'warranty',
    'compare',
    'compared',
    'rating',
    'model',
    'tonnage',
    'payback',
    'save',
    'savings',
    'return on',
    'quote',
    'works',
    'fixed',
    'fix it',
    'get it done',
    'temperature',
    'degrees',
  ],
  people: [
    'wife',
    'husband',
    'kids',
    'kid',
    'daughter',
    'son',
    'family',
    'baby',
    'mom',
    'dad',
    'grandma',
    'grandpa',
    'neighbor',
    'neighbors',
    'friend',
    'friends',
    'guests',
    'everyone',
    'we all',
    'feel',
    'feels',
    'love',
    'happy',
    'comfortable',
    'sleep',
    'worried',
    'dog',
    'cat',
    'together',
    'party',
    'parties',
    'gatherings',
    'holidays',
    'visit us',
    'our room',
    'her room',
    'his room',
  ],
  fast: [
    'bottom line',
    'just tell me',
    'cut to',
    'get to the point',
    'skip',
    'how soon',
    'asap',
    'right away',
    'quick',
    'quickly',
    "let's go",
    'what do you recommend',
    'just fix',
    'just do it',
    'whatever works',
    'sounds good, next',
    'okay, next',
  ],
  measured: [
    'first',
    'then',
    'after that',
    'walk me through',
    'step by step',
    'take our time',
    'take my time',
    'think it over',
    'in order',
    'let me think',
    'let me finish',
    'one thing at a time',
    'slowly',
    'carefully',
  ],
};
const BUYER_CUES = {
  // answers that point at one style (count on both of its reads)
  driver: [
    "i'll decide",
    'i decide',
    'i make the call',
    'chose fast',
    'picked it',
    'bought it the same day',
    'get it done',
    'decided right there',
    'on the spot',
    'just want it fixed',
    'it works, soon',
    'as long as it works',
  ],
  socializer: [
    'my friend',
    'a friend',
    'neighbor recommended',
    'recommended it',
    'gut',
    'felt right',
    'loved it',
    'love it',
    "they'll love",
    'went with a feeling',
    'fell in love',
    'excited',
    'show it off',
    'everyone loved',
  ],
  relater: [
    'talk it over',
    'talk it through',
    'we need to talk',
    'discuss it',
    'together',
    'both of us',
    'we decide together',
    'took our time',
    'no regrets',
    'everyone comfortable',
    'make sure everyone',
    'sleep on it',
    'family meeting',
  ],
  analytical: [
    'researched',
    'research',
    'compared',
    'comparison',
    'reviews',
    'read about',
    'spreadsheet',
    'specs',
    'the numbers',
    "we'll both review",
    'both review',
    'consumer reports',
    'looked up',
    'checked the ratings',
    'data sheet',
  ],
};
const BUYER_READINESS = {
  ready: [
    'i want a',
    'we want a',
    "we're looking for a",
    "i'm looking for a",
    'already know what',
    "we've decided",
    'we already decided',
    'i know what i want',
    'our budget is',
    'my budget is',
    'budget is around',
  ],
  readyProduct: [
    'heat pump',
    'variable speed',
    'two stage',
    'two-stage',
    'seer',
    'ton ',
    'mini split',
    'dual fuel',
    'furnace',
    'air handler',
    'tankless',
  ],
  disengaged: [
    'not interested',
    'just looking',
    'just checking',
    'not looking to',
    'not ready',
    'no plans to',
    'made me call',
    'wasting your time',
    'not today',
    'maybe next year',
    'just the tune-up',
    'just the tune up',
    "don't need anything",
    'not buying',
  ],
};
const BUYER_MISREADS = {
  urgency: [
    'not working',
    'no air',
    'no ac',
    'no a/c',
    'no heat',
    'broke',
    'broken',
    'quit',
    'stopped working',
    "it's so hot in here",
    'emergency',
    'baby',
    'elderly',
    "can't sleep",
  ],
  burned: [
    'last time',
    'last company',
    'the last guy',
    'got burned',
    'ripped off',
    'took advantage',
    'never again',
    'bad experience',
    'they lied',
  ],
};
const _bre = {};
function _bhit(low, p) {
  const r =
    _bre[p] || (_bre[p] = new RegExp('(^|[^a-z0-9$])' + p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  return r.test(low);
}
function _bwords(t) {
  return String(t || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}
const BUYER_REP = ['T', 'R'],
  BUYER_HO = ['H', 'H2', 'M'];
const BUYER_SPK_NAME = { H: 'Homeowner', H2: 'Second homeowner', M: 'Homeowner' };
/** Coach's read of each person in the room. lines: [{sp,text,at}] (the transcript so far).
 *  Returns {people:[read], main:read, checks:{order,detail}}. A read has pace, focus, style, backup, confidence,
 *  readiness, evidence (what was heard, with times) and warnings (common misreads). */
function buyerRead(lines, opt) {
  opt = opt || {};
  const L = (lines || []).filter(l => l && !l.cue && l.text);
  const per = {};
  const get = sp =>
    per[sp] ||
    (per[sp] = {
      sp,
      fast: 0,
      measured: 0,
      results: 0,
      people: 0,
      style: { driver: 0, socializer: 0, relater: 0, analytical: 0 },
      ready: 0,
      readyProduct: 0,
      disengaged: 0,
      words: 0,
      turns: 0,
      short: 0,
      questions: 0,
      urgency: 0,
      burned: 0,
      ev: [],
      seen: { fast: new Set(), measured: new Set(), results: new Set(), people: new Set() },
    });
  let lastRepQ = null,
    repQs = 0;
  const asked = [];
  const checks = { order: null, detail: null };
  let pendingCheck = null;
  const ev = (r, axis, l, why) => {
    if (r.ev.length < 24) r.ev.push({ axis, at: l.at || '', text: String(l.text).slice(0, 140), why });
  };
  for (const l of L) {
    const low = ' ' + String(l.text).toLowerCase() + ' ';
    if (BUYER_REP.includes(l.sp)) {
      if (/\?\s*$/.test(String(l.text).trim())) {
        lastRepQ = l;
        repQs++;
      } else lastRepQ = null;
      for (const id in BUYER_ASKED) if (!asked.includes(id) && BUYER_ASKED[id].some(p => _bhit(low, p))) asked.push(id);
      if (/recommendation first|how i got there/i.test(l.text)) pendingCheck = 'order';
      else if (/short version|all of it|how much detail/i.test(l.text)) pendingCheck = 'detail';
      continue;
    }
    if (!BUYER_HO.includes(l.sp)) continue;
    const r = get(l.sp);
    const n = _bwords(l.text);
    r.words += n;
    r.turns++;
    const mark = ax => r.seen[ax] && r.seen[ax].add(r.turns); // which answers gave a signal: two different answers are needed
    if (/\?/.test(l.text)) r.questions++;
    // the check questions: their answer beats the read
    if (pendingCheck === 'order') {
      if (/(recommendation|bottom line|just tell me|what you'?d do|cut to)/i.test(l.text))
        checks.order = 'Recommendation first';
      else if (/(how you got|how did you get|walk me through|explain|reasoning|show me how|the why)/i.test(l.text))
        checks.order = 'How I got there first';
      pendingCheck = null;
    } else if (pendingCheck === 'detail') {
      if (/(short|quick|gist|summary|high level|keep it simple)/i.test(l.text)) checks.detail = 'Short version';
      else if (/(all of it|everything|details|detail|the whole|full version|all the)/i.test(l.text))
        checks.detail = 'All of it';
      pendingCheck = null;
    }
    // pace
    if (lastRepQ && n <= 8) {
      r.fast++;
      r.short++;
      mark('fast');
      ev(r, 'fast', l, 'Short answer');
    } else if (n >= 28) {
      r.measured++;
      mark('measured');
      ev(r, 'measured', l, 'Long, complete answer');
    }
    for (const p of BUYER_WORDS.fast)
      if (_bhit(low, p)) {
        r.fast++;
        mark('fast');
        ev(r, 'fast', l, 'Moves things along');
        break;
      }
    for (const p of BUYER_WORDS.measured)
      if (_bhit(low, p)) {
        r.measured++;
        mark('measured');
        ev(r, 'measured', l, 'Wants things in order');
        break;
      }
    // focus: count each side at most once a line, and only the stronger side
    const res = BUYER_WORDS.results.filter(p => _bhit(low, p)).length,
      ppl = BUYER_WORDS.people.filter(p => _bhit(low, p)).length;
    if (res > ppl) {
      r.results++;
      mark('results');
      ev(r, 'results', l, 'Talks about results');
    } else if (ppl > res) {
      r.people++;
      mark('people');
      ev(r, 'people', l, 'Talks about people');
    } else if (res && ppl) {
      r.results += 0.5;
      r.people += 0.5;
      mark('results');
      mark('people');
    }
    // answers that point at one style
    for (const k in BUYER_CUES)
      if (BUYER_CUES[k].some(p => _bhit(low, p))) {
        r.style[k]++;
        const s = BUYER_STYLES[k];
        r[s.pace]++;
        r[s.focus]++;
        mark(s.pace);
        mark(s.focus);
        ev(r, k, l, 'Sounds like a ' + s.name);
      }
    // readiness
    if (BUYER_READINESS.ready.some(p => _bhit(low, p))) r.ready++;
    if (BUYER_READINESS.readyProduct.some(p => _bhit(low, p))) r.readyProduct++;
    if (BUYER_READINESS.disengaged.some(p => _bhit(low, p))) {
      r.disengaged++;
      ev(r, 'disengaged', l, 'Not looking today');
    }
    if (BUYER_MISREADS.urgency.some(p => _bhit(low, p))) r.urgency++;
    if (BUYER_MISREADS.burned.some(p => _bhit(low, p))) r.burned++;
    lastRepQ = null;
  }
  const people = Object.values(per)
    .filter(r => r.turns > 0)
    .map(r => _buyerFinish(r, repQs, opt.data || {}));
  people.sort((a, b) => b.words - a.words);
  return { people, main: people[0] || null, checks, asked, twoPeople: people.filter(p => p.turns >= 2).length >= 2 };
}
function _buyerFinish(r, repQs, data) {
  // sure: at least two signals, from at least two different answers, and a clear lead
  const side = (a, b, ka, kb) => {
    const d = a - b;
    const win = d >= 1 ? ka : d <= -1 ? kb : null;
    const sure = !!win && Math.max(a, b) >= 2 && r.seen[win].size >= 2;
    return { pick: win, sure, n: a + b, margin: Math.abs(d) };
  };
  const pace = side(r.fast, r.measured, 'fast', 'measured'),
    focus = side(r.results, r.people, 'results', 'people');
  const mixed =
    focus.pick === null && r.results >= 1.5 && r.people >= 1.5 && r.seen.results.size >= 2 && r.seen.people.size >= 2;
  let style = null;
  const pick = (p, f) => Object.values(BUYER_STYLES).find(s => s.pace === p && s.focus === f);
  if (pace.sure && focus.sure) style = pick(pace.pick, focus.pick);
  else if (pace.sure && pace.pick === 'fast' && mixed) style = BUYER_STYLES.socializer; // fast and mixed: start with Paint the picture, still pin down the result
  // a backup: the strongest other style from direct cues, else the style one read away on the weaker read
  let backup = null;
  if (style) {
    const other = Object.entries(r.style)
      .filter(([k]) => k !== style.key)
      .sort((a, b) => b[1] - a[1]);
    if (other[0] && other[0][1] > 0) backup = BUYER_STYLES[other[0][0]];
    else
      backup =
        pace.margin <= focus.margin
          ? pick(style.pace === 'fast' ? 'measured' : 'fast', style.focus)
          : pick(style.pace, style.focus === 'results' ? 'people' : 'results');
  }
  const conf = style
    ? Math.min(
        95,
        Math.round(
          35 +
            12 * Math.min(pace.margin, 3) +
            12 * Math.min(focus.margin || (mixed ? 1 : 0), 3) +
            (pace.sure && (focus.sure || mixed) ? 10 : 0)
        )
      )
    : 0;
  const ready = r.ready >= 1 && r.readyProduct >= 1 ? BUYER_READY.ready : null,
    disengaged = r.disengaged >= 1 ? BUYER_READY.disengaged : null;
  const warn = [];
  if (r.short >= 2 && r.urgency)
    warn.push({
      key: 'urgency',
      text: 'Short, impatient answers may be stress from a broken system, not a get-to-the-point buyer. Deal with the urgency, then read again.',
    });
  if (r.people >= 2 && data.k_bq3 !== 'done' && style && style.key === 'socializer' && r.turns < 6)
    warn.push({
      key: 'chatty',
      text: 'Friendly and chatty may be good manners, not a paint-the-picture buyer. Wait for the answer to question 3.',
    });
  if (repQs >= 3 && r.words < 30)
    warn.push({
      key: 'quiet',
      text: 'Quiet may be doubt or discomfort, not a step-by-step buyer. Ask: “What concerns you so far?”',
    });
  if (r.questions >= 3 && r.burned)
    warn.push({
      key: 'burned',
      text: 'Lots of questions may come from a bad past experience, not a show-the-work buyer. Ask: “What happened last time?”',
    });
  return {
    sp: r.sp,
    who: BUYER_SPK_NAME[r.sp] || 'Homeowner',
    words: r.words,
    turns: r.turns,
    pace: { pick: pace.pick, sure: pace.sure, fast: r.fast, measured: r.measured },
    focus: {
      pick: focus.pick || (mixed ? 'mixed' : null),
      sure: focus.sure || mixed,
      results: r.results,
      people: r.people,
    },
    style,
    backup,
    confidence: conf,
    ready,
    disengaged,
    warn,
    evidence: r.ev,
    needs: !pace.sure ? 'pace' : !(focus.sure || mixed) ? 'focus' : null,
  };
}
/** The question order to use: question 1 first (it opens the conversation), then the others by how often they
 *  settled the read in this company's own visits, once there are enough of them (20 visits with a confirmed style).
 *  stats: {visits, questions:{q2:{asked,decisive},...}} from buyer_learning(). */
function buyerOrder(stats) {
  const base = BUYER_QS.map(q => q.id);
  const qs = (stats && stats.questions) || {};
  if (!stats || (stats.visits || 0) < 20) return { order: base, learned: false };
  const prior = id => 1 - base.indexOf(id) * 0.04; // a small tie-break toward the training order
  const rate = id => {
    const s = qs[id] || {};
    return ((s.decisive || 0) + 1) / ((s.asked || 0) + 3) + prior(id) * 0.01;
  };
  const rest = base.slice(1).sort((a, b) => rate(b) - rate(a));
  return {
    order: ['q1'].concat(rest),
    learned: rest.join() !== base.slice(1).join(),
    rates: Object.fromEntries(base.map(id => [id, Math.round(rate(id) * 100)])),
  };
}
/** The next question for Coach to suggest: the first one not yet asked in the company's order; once all five are asked,
 *  the one that best settles the read that is still unclear, then the check questions. */
function buyerNext(data, read, stats) {
  data = data || {};
  const o = buyerOrder(stats).order;
  const heard = (read && read.asked) || [];
  const asked = id => {
    const q = BUYER_QS.find(x => x.id === id) || BUYER_CHECKS.find(x => x.id === id);
    return q && (data[q.task] === 'done' || heard.includes(id));
  };
  const firstOpen = o.find(id => !asked(id));
  if (firstOpen)
    return Object.assign(
      { why: 'Next in your company’s order' },
      BUYER_QS.find(q => q.id === firstOpen)
    );
  const m = read && read.main;
  if (m && m.needs) {
    const q = BUYER_QS.find(q => q.axis === m.needs) || BUYER_QS[2];
    return Object.assign(
      {
        why:
          m.needs === 'pace'
            ? 'Pace is still unclear: ask how they decided last time.'
            : 'Focus is still unclear: ask what has to be true for it to be the right call.',
        again: true,
      },
      q
    );
  }
  const c = BUYER_CHECKS.find(c => !asked(c.id));
  return c
    ? Object.assign({ why: 'Check the read before you present. Their answer beats your read.', check: true }, c)
    : null;
}
/** How to present to this buyer. style: a key or a name; checks: the check answers {order, detail}; learned: the
 *  company's numbers for this style. Never changes the inspection, sizing, recommendation, price or disclosures. */
function buyerPlan(style, checks, learned) {
  const s =
    typeof style === 'string'
      ? BUYER_STYLES[style.toLowerCase()] ||
        Object.values(BUYER_STYLES).find(x => x.name.toLowerCase() === style.toLowerCase())
      : style;
  const rd =
    typeof style === 'string'
      ? Object.values(BUYER_READY).find(x => x.name.toLowerCase() === style.toLowerCase())
      : null;
  if (rd)
    return {
      readiness: rd,
      rows: [
        ['What you see', rd.what],
        ['Do this', rd.do],
      ],
      notes: [],
      first: null,
    };
  if (!s) return null;
  checks = checks || {};
  const first = checks.order ? (checks.order === 'Recommendation first' ? 'rec' : 'how') : s.first;
  const detail = checks.detail ? (checks.detail === 'Short version' ? 'short' : 'full') : s.detail;
  const notes = [];
  if (checks.order && first !== s.first)
    notes.push(`They asked for ${checks.order.toLowerCase()}. Their answer beats the read.`);
  if (checks.detail && detail !== s.detail)
    notes.push(
      `They asked for ${checks.detail === 'Short version' ? 'the short version' : 'all of it'}. Their answer beats the read.`
    );
  const L = learned && learned.delivery && learned.delivery[s.key];
  if (L) {
    const a = L.rec || { n: 0, sold: 0 },
      b = L.how || { n: 0, sold: 0 };
    if (a.n >= 10 && b.n >= 10) {
      const ra = Math.round((a.sold / a.n) * 100),
        rb = Math.round((b.sold / b.n) * 100);
      if (Math.abs(ra - rb) >= 10)
        notes.push(
          `Your company’s ${s.name}s closed ${Math.max(ra, rb)}% when you started with ${ra > rb ? 'the recommendation' : 'how you got there'} (${ra > rb ? a.n : b.n} visits) and ${Math.min(ra, rb)}% the other way (${ra > rb ? b.n : a.n} visits).`
        );
    }
  }
  return {
    style: s,
    first,
    detail,
    notes,
    rows: [
      ['Open with', first === s.first ? s.open : first === 'rec' ? 'The recommendation' : 'How you reached the answer'],
      ['Options', s.options],
      ['Proof', s.proof],
      ['Price', s.price],
      ['Pace', s.tempo],
      ['Avoid', s.avoid],
      ['Ask', s.ask],
    ],
    never: 'The inspection, sizing, recommendation, price and disclosures stay the same. Only the delivery changes.',
  };
}
/** One finding, said four ways (the training's example, with this home's top concern). */
function buyerOpener(style, concern) {
  const c = String(concern || 'the upstairs bedroom staying hot').replace(/[.]+$/, '');
  return (
    {
      driver: `“${cap(c)}: here’s the fix, the price and the soonest date.”`,
      socializer: `“Picture this summer with ${c} solved, and actually enjoying the house. Here’s how we get you there.”`,
      relater: `“You told me about ${c}. Let’s start there and go one step at a time.”`,
      analytical: `“Here’s what I measured, what it means for ${c}, and how it led to this recommendation.”`,
    }[style] || ''
  );
  function cap(t) {
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
}
const BUYER = {
  STYLES: BUYER_STYLES,
  READY: BUYER_READY,
  QS: BUYER_QS,
  CHECKS: BUYER_CHECKS,
  OPTS: BUYER_STYLE_OPTS,
  read: buyerRead,
  order: buyerOrder,
  next: buyerNext,
  plan: buyerPlan,
  opener: buyerOpener,
  keyOf(name) {
    const n = String(name || '')
      .trim()
      .toLowerCase();
    if (BUYER_STYLES[n]) return n; // a key, or a name saved before the plain labels (the same word)
    const s = Object.values(BUYER_STYLES).find(x => x.name.toLowerCase() === n);
    if (s) return s.key;
    const r = Object.values(BUYER_READY).find(x => x.name.toLowerCase() === n);
    return r ? r.key : null;
  },
  // A step saved before the plain labels keeps its old titles and type names in the published process; show today's.
  fresh(f) {
    if (!f || (f.id !== 'f_bstyle' && f.id !== 'f_bbackup')) return f;
    const label = { 'Buyer type (lead style)': 'How they decide', 'Backup style': 'Backup' }[f.label] || f.label;
    const options = (f.options || []).map(o => (BUYER_STYLES[String(o).toLowerCase()] || { name: o }).name);
    return { ...f, label, options, hints: f.id === 'f_bstyle' ? f.hints || BUYER_STYLE_HINTS : f.hints };
  },
  // A value saved before the plain labels (an old one-word name) as today's label ("Step by step"); anything else unchanged.
  label(v) {
    const s = BUYER_STYLES[String(v || '').toLowerCase()];
    return s ? s.name : v;
  },
  isStep(s) {
    return !!(s && (s.buyer || s.key === 'buyer'));
  },
  /** The built-in "Know your buyer" step (sales template; any template can add it in the Process builder). */
  step() {
    const t = (id, label, help, req) => ({
      id,
      type: 'task',
      label,
      help: help || '',
      required: req !== false,
      st: 'Job › Sales checklist (mock)',
    });
    return {
      id: 'ss_buyer',
      key: 'buyer',
      buyer: true,
      title: 'Know your buyer',
      time: 'First 10 min',
      goal: 'Find the comfort problem and how this homeowner decides, together. Ask the five questions, read their pace (fast or measured) and focus (results or people), and check the read before you present. The recommendation never changes; only the delivery adapts.',
      coach:
        'Ask, stop talking, and note what comes back first. Wait for two signals on pace and two on focus. Ignore job, age, gender and the house: use what they say and do.',
      fields: [
        ...BUYER_QS.map(q => t(q.task, 'Ask ' + q.id.toUpperCase() + ': ' + q.text, '')), // what to listen for shows in Coach's read
        t(
          'k_bc1',
          'Check the read: ' + BUYER_CHECKS[0].text,
          'If the answer does not match your read, go with the answer.'
        ),
        t(
          'k_bc2',
          'Check the detail: ' + BUYER_CHECKS[1].text,
          'If you still cannot tell, slow down, give the short version, and offer more.',
          false
        ),
        {
          id: 'f_bpace',
          type: 'pick',
          label: 'Pace',
          options: ['Fast', 'Measured', 'Not sure yet'],
          help: 'Fast: short answers or quick talk, interrupts, skips ahead. Measured: pauses, finishes the thought, wants things in order.',
          st: 'Job › Custom field (mock)',
          demo: 'Measured',
        },
        {
          id: 'f_bfocus',
          type: 'pick',
          label: 'Focus',
          options: ['Results', 'People', 'Mixed', 'Not sure yet'],
          help: 'Results: cost, timing, specs, performance. People: family, neighbors, feelings, your story.',
          st: 'Job › Custom field (mock)',
          demo: 'People',
        },
        {
          id: 'f_bstyle',
          type: 'pick',
          label: 'How they decide',
          options: BUYER_STYLE_OPTS.slice(),
          hints: BUYER_STYLE_HINTS,
          required: true,
          help: 'Coach suggests one from what it hears. You decide.',
          st: 'Job › Custom field (mock)',
          demo: 'Step by step',
        },
        {
          id: 'f_bbackup',
          type: 'pick',
          label: 'Backup',
          options: ['Get to the point', 'Paint the picture', 'Step by step', 'Show the work', 'None'],
          help: 'Most people are a blend: record a main read and a backup.',
          st: 'Job › Custom field (mock)',
          demo: 'Paint the picture',
        },
        {
          id: 'f_border',
          type: 'pick',
          label: 'They want',
          options: ['Recommendation first', 'How I got there first'],
          st: 'Job › Custom field (mock)',
          demo: 'How I got there first',
        },
        {
          id: 'f_bdetail',
          type: 'pick',
          label: 'Detail',
          options: ['Short version', 'All of it'],
          st: 'Job › Custom field (mock)',
          demo: 'All of it',
        },
      ],
      triggers: [
        trig('t_b_urgency', {
          label: 'Homeowner describes an urgent breakdown',
          who: 'homeowner',
          scope: 'step',
          phrases: BUYER_MISREADS.urgency.slice(),
          prompt:
            'Deal with the urgency first. Short answers right now may be stress, not a get-to-the-point buyer. Read again once they are calmer.',
        }),
        trig('t_b_ready', {
          label: 'Homeowner already knows what they want',
          who: 'homeowner',
          scope: 'step',
          phrases: BUYER_READINESS.ready.slice(),
          prompt:
            'A Ready buyer: confirm the request, check that it fits the home, and quote it. If it does not fit, say so plainly.',
        }),
        trig('t_b_disengaged', {
          label: 'Homeowner is not looking today',
          who: 'homeowner',
          scope: 'step',
          phrases: BUYER_READINESS.disengaged.slice(),
          prompt:
            'Ask: “Is this worth looking at today, or is the timing wrong?” If the timing is wrong, leave a written summary and go.',
        }),
        trig('t_b_burned', {
          label: 'Homeowner mentions a bad past experience',
          who: 'homeowner',
          scope: 'step',
          phrases: BUYER_MISREADS.burned.slice(),
          prompt:
            'Ask: “What happened last time?” Lots of questions may come from a bad experience, not a show-the-work buyer.',
        }),
        trig('t_b_talk', {
          kind: 'talk',
          label: 'Rep does most of the talking in buyer discovery',
          scope: 'step',
          threshold: 50,
          minWords: 120,
          prompt: 'Ask, then stop talking. The first thing they say back is the read.',
        }),
        trig('t_b_nocheck', {
          kind: 'leave',
          label: 'Rep moves on without checking the read',
          unlessDone: ['k_bc1'],
          prompt:
            'Check the read before you present: “Would you like my recommendation first, or how I got there first?”',
        }),
      ],
    };
  },
  /** Live coach triggers that only fire for one buyer style (added to the presentation steps). */
  styleTriggers() {
    return {
      opts: [
        trig('t_s_driver_long', {
          kind: 'monologue',
          style: 'driver',
          label: 'Get-to-the-point buyer: rep talks too long',
          minWords: 90,
          prompt:
            'Get to the point: brisk. The fix, the price and the soonest date, then stop and ask “Does this solve it?”',
        }),
        trig('t_s_social_specs', {
          style: 'socializer',
          label: 'Paint-the-picture buyer: rep reads specs',
          who: 'rep',
          scope: 'after',
          phrases: [
            'seer',
            'afue',
            'tonnage',
            'btu',
            'static pressure',
            'variable speed compressor',
            'inverter',
            'cfm',
            'merv',
          ],
          prompt:
            'Paint the picture: skip the spec sheet. Paint what life at home will feel like, then tie the price to what excited them.',
        }),
        trig('t_s_anal_round', {
          style: 'analytical',
          label: 'Show-the-work buyer: rep rounds or says “trust me”',
          who: 'rep',
          scope: 'after',
          phrases: [
            'trust me',
            'ballpark',
            'roughly',
            'give or take',
            'round number',
            'rough number',
            'more or less',
            "don't worry about the numbers",
          ],
          prompt: 'Show the work: no rounding or “trust me”. Itemize the price and show the numbers in writing.',
        }),
        trig('t_s_rel_pressure', {
          style: 'relater',
          label: 'Step-by-step buyer: rep pushes for a quick yes',
          who: 'rep',
          scope: 'after',
          phrases: [
            'today only',
            'sign today',
            'tonight only',
            'need an answer',
            'decide now',
            "won't last",
            'right now or',
            'before i leave',
          ],
          prompt:
            'Step by step: no pressure for a quick yes. Explain calmly and leave room: “What would each of you need to feel good about this?”',
        }),
      ],
    };
  },
};
window.BUYER = BUYER;
