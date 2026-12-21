/* =========================================================
   Whole-Home Coach: the Effective Question Engine (shared: identical in both apps)
   ---------------------------------------------------------
   Gives the rep or tech ONE next best question at a time, built from what
   the homeowner just said. It coaches questions only: it never writes a
   pitch, states a fact or invents a detail. Core belief: customers believe
   what they say, not what we tell them.

   1. QE_LIBRARY: the built-in question library (stage, topic, ladder rung,
      track, tags, and which buyer types a wording fits).
   2. QE_MUSTASKS: the five must-ask topics (system, comfort, dust, bills,
      household), each with a wording per buyer type.
   3. QE_BUYERS: how the questions change for each buyer type (Driver,
      Socializer, Relater, Analytical, Ready, Disengaged): which wordings
      win, the word limit, whether permission comes first, how far each
      ladder climbs. Only the questions change; the rules never do.
   4. qeTagAnswer(): signals in a homeowner answer (surface, vivid word,
      number, person, past event, workaround, plan to wait, self-link,
      skeptic, future worry, buying signal, objection), plus quotes lifted
      word for word.
   5. qeNewState() / qeUpdate() / qeSetBuyer(): the call state (stage, ladder per
      topic, must-asks asked, quote bank, home facts, buyer type).
   6. qeCheckQuestion(): the six rules on any question. qeReviewRep(): habit
      flags on the rep's own line (stacked, trailing or, closed, leading,
      move-on, telling, skipped rung), each with a one-line fix.
   7. qeNext(): the next question, two alternates, the rung, the topic and
      a reason, in priority order. qeSummary(): the recap in their words.

   Pure: no DOM, no network, no F/P/V globals, so the phone, the console
   and the server (scripts/gen-server-rules.mjs) all run the same rules.
   Library ids are stable: add new questions at the end of a group.
   ========================================================= */
/* @server-rules:begin questions */
const QE_RUNGS = ['facts', 'effect', 'future', 'tie'];
const QE_RANK = { facts: 1, effect: 2, future: 3, tie: 4 };
const QE_STAGES = [
  'frame',
  'situation',
  'uncover',
  'outcome',
  'qualify',
  'summary',
  'inspect',
  'reframe',
  'present',
  'commit',
  'turnover',
  'objection',
  'followup',
];
const QE_MUSTASK_KEYS = ['system', 'comfort', 'dust', 'bills', 'household'];
const QE_TOPIC_LABEL = {
  system: 'the system',
  comfort: 'comfort',
  dust: 'dust',
  bills: 'power bills',
  household: 'the household',
  repairs: 'repairs',
  noise: 'noise',
  general: 'that',
};

/* ---- buyer types: how the questions change (never the rules) ----
   prefer: tags that win; maxWords: the length the wording should stay under;
   permission: ask permission before the must-asks; climb: highest ladder rung
   to push for on a topic that is not their top pain; must: the must-asks for
   this buyer (Ready buyers know what they want: fewer, focused on the pain). */
const QE_BUYERS = {
  neutral: {
    key: 'neutral',
    name: 'Not read yet',
    prefer: [],
    maxWords: 20,
    permission: false,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'One open question, then let them talk.',
  },
  driver: {
    key: 'driver',
    name: 'Driver',
    prefer: ['results', 'short'],
    maxWords: 12,
    permission: false,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Short and results-first: what it costs them, what it fixes. No small talk, no stacked detail.',
  },
  socializer: {
    key: 'socializer',
    name: 'Socializer',
    prefer: ['people', 'story'],
    maxWords: 20,
    permission: false,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Warm and about people and moments: invite the story, then steer back with a question.',
  },
  relater: {
    key: 'relater',
    name: 'Relater',
    prefer: ['people', 'gentle'],
    maxWords: 20,
    permission: true,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Gentle and unhurried: ask permission, ask about each person, leave room to answer.',
  },
  analytical: {
    key: 'analytical',
    name: 'Analytical',
    prefer: ['numbers', 'facts'],
    maxWords: 20,
    permission: false,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Precise: numbers, dates, patterns and history. Let their facts make the case.',
  },
  ready: {
    key: 'ready',
    name: 'Ready buyer',
    prefer: ['results', 'confirm'],
    maxWords: 14,
    permission: false,
    climb: 'effect',
    must: ['comfort', 'bills', 'household'],
    how: 'They know what they want: confirm the why behind it, climb only their top pain, then move on.',
  },
  disengaged: {
    key: 'disengaged',
    name: 'Disengaged buyer',
    prefer: ['gentle', 'curious'],
    maxWords: 14,
    permission: true,
    climb: 'facts',
    must: ['system', 'comfort', 'dust', 'bills'],
    how: 'Low pressure: permission first, light curious questions, no future-cost push unless they open it.',
  },
};
/** Buyer key from a label or the visit data ("Driver", "Ready buyer", {f_bstyle:'Relater'}), or 'neutral'. */
function qeBuyerKey(v) {
  if (v && typeof v === 'object') v = v.f_bstyle || v.style || v.key || '';
  const k = String(v || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)[0];
  return QE_BUYERS[k] ? k : 'neutral';
}

/* ---- the library ----
   Each group: stage, topic, rung, track ('sales' | 'tech' | 'both'), then rows of
   [text, tags, fit]. tags: results, people, numbers, facts, gentle, story, short, confirm, curious.
   fit: buyer keys this wording suits best (empty = any). Slots: {season} {quote} {person} {number}. */
function qeGroup(stage, topic, rung, track, rows) {
  return rows.map((r, i) => ({
    id: `${stage}.${topic}.${rung || '-'}.${track === 'both' ? '' : track[0]}${i + 1}`,
    stage,
    topic,
    rung: rung || null,
    track,
    text: r[0],
    tags: r[1] || [],
    fit: r[2] || [],
  }));
}
const QE_LIBRARY = [].concat(
  // frame: opening the visit
  qeGroup('frame', 'general', null, 'sales', [
    ['Before I look at anything, what had you reach out to us?', ['story']],
    ["What would make today's visit worth your time?", ['results'], ['driver', 'ready']],
    [
      'Is it okay if I ask a few questions first, so I only recommend what fits your home?',
      ['gentle'],
      ['relater', 'disengaged', 'analytical'],
    ],
    [
      'If nothing I show you makes sense, are you comfortable just telling me that?',
      ['gentle'],
      ['relater', 'disengaged'],
    ],
    ["How did it go with other companies you've had out?", ['story'], ['socializer', 'analytical']],
    [
      'Are you hoping for a repair, a replacement, or just honest information right now?',
      ['results', 'curious'],
      ['driver', 'disengaged', 'ready'],
    ],
    ['What would you want me to know about your home before I start?', ['people', 'gentle'], ['relater', 'socializer']],
    ['What have you already looked into?', ['facts', 'confirm'], ['ready', 'analytical']],
    [
      "If it's the right company, the right solution and a fair price, is there any reason we wouldn't move forward?",
      ['confirm'],
      [],
    ],
  ]),
  qeGroup('frame', 'general', null, 'tech', [
    ["Before I get started, what has the system been doing that you'd want me to look at?", ['story']],
    [
      'Is it okay if I ask a few questions as I go, so I know what to look for?',
      ['gentle'],
      ['relater', 'disengaged', 'analytical'],
    ],
    [
      "Would you want to know about anything small I find, even if it isn't urgent?",
      ['gentle', 'curious'],
      ['disengaged', 'relater', 'driver'],
    ],
  ]),
  // situation: home facts
  qeGroup('situation', 'system', 'facts', 'both', [
    ['How old is the system, roughly?', ['facts', 'numbers', 'short'], ['analytical', 'driver']],
    ['How long has the system been here?', ['story', 'short'], ['socializer', 'relater']],
    ['When was it last serviced?', ['facts', 'numbers', 'short'], ['analytical', 'driver']],
  ]),
  qeGroup('situation', 'repairs', 'facts', 'both', [
    ['What repairs have you had in the last couple of years?', ['facts']],
    ['Roughly what have you spent on those repairs?', ['numbers', 'results'], ['analytical', 'driver']],
    ['What have other techs told you about the system?', ['facts'], ['analytical']],
  ]),
  qeGroup('situation', 'household', 'facts', 'both', [
    ['How long do you plan to stay in this house?', ['results', 'facts'], ['driver', 'analytical', 'ready']],
    ['Who lives here with you?', ['people', 'gentle'], ['relater', 'socializer']],
    ['Who is home during the day, working or sleeping?', ['people', 'facts'], ['relater', 'analytical']],
  ]),
  // ladder rung 1: facts
  qeGroup('ladder', 'any', 'facts', 'both', [
    ['How long has that been going on?', ['facts', 'short']],
    ['When you say "{quote}", what does that look like?', ['story'], ['socializer', 'relater']],
    ['How often does that happen?', ['numbers', 'short'], ['analytical', 'driver']],
    ['What have you tried so far?', ['facts'], ['analytical', 'driver']],
    ['Tell me more about that.', ['story', 'gentle', 'short'], ['socializer', 'relater']],
    ['What kind of hiccups?', ['curious', 'short'], ['disengaged', 'driver']],
  ]),
  qeGroup('ladder', 'comfort', 'facts', 'both', [
    ['How warm does it get in there on the hottest afternoons?', ['numbers'], ['analytical']],
    ['How many degrees off is it by late afternoon?', ['numbers', 'short'], ['analytical', 'driver']],
    ['Which room does everyone avoid on hot afternoons?', ['people', 'story'], ['socializer', 'relater']],
  ]),
  qeGroup('ladder', 'dust', 'facts', 'both', [
    ['How long after you dust does it come back?', ['numbers', 'facts'], ['analytical', 'driver']],
    ['Has it always been like that, or is it getting worse?', ['facts'], ['analytical']],
  ]),
  qeGroup('ladder', 'system', 'facts', 'both', [
    ['How is it running compared to a few years ago?', ['facts']],
    ['When was it last worked on?', ['facts', 'short'], ['analytical', 'driver', 'disengaged']],
    ['How has it changed over the last few years?', ['story', 'facts'], ['analytical', 'socializer']],
  ]),
  qeGroup('ladder', 'bills', 'facts', 'both', [
    ['How long have they been creeping up like that?', ['numbers', 'facts'], ['analytical']],
    ['What did your highest summer bill run?', ['numbers', 'results', 'short'], ['analytical', 'driver']],
  ]),
  qeGroup('ladder', 'repairs', 'facts', 'both', [
    ['What was the last repair, and when?', ['facts', 'numbers'], ['analytical']],
    ["How do you feel about what you've put into it so far?", ['gentle']],
  ]),
  qeGroup('ladder', 'noise', 'facts', 'both', [
    ['When does the noise happen?', ['facts', 'short'], ['analytical', 'driver']],
    ['How long has it been making that sound?', ['facts']],
  ]),
  // ladder rung 2: effect
  qeGroup('ladder', 'any', 'effect', 'both', [
    ['How is that affecting you?', ['short']],
    ['How does that affect {person}?', ['people'], ['relater', 'socializer']],
    ['Who has it hardest when that happens?', ['people', 'gentle'], ['relater', 'socializer']],
    ["What's that like for you on the hottest days?", ['people', 'story'], ['socializer', 'relater']],
    ['What does that cost you?', ['results', 'short'], ['driver', 'ready']],
    ['How much is that costing you each summer?', ['numbers', 'results'], ['analytical', 'driver']],
    ['Out of everything you mentioned, what bothers you most?', ['confirm'], ['driver', 'ready', 'analytical']],
    ['What happened with {person} last time?', ['people', 'story'], ['relater', 'socializer']],
    ['What were those days like for you?', ['people', 'story'], ['socializer', 'relater']],
    ["What's stopped you from dealing with it before now?", ['curious'], ['disengaged', 'analytical']],
  ]),
  // ladder rung 3: future
  qeGroup('ladder', 'any', 'future', 'both', [
    ['If nothing changes, what does next summer look like?', []],
    [
      'If nothing changes, what does that cost you next year?',
      ['results', 'numbers'],
      ['driver', 'analytical', 'ready'],
    ],
    ['If nothing changes, how would {person} handle next summer?', ['people'], ['relater', 'socializer']],
    [
      'If the repairs keep coming at this pace, where does that leave you in a couple of years?',
      ['numbers'],
      ['analytical'],
    ],
    ['What happens if it goes out in July?', ['results', 'short'], ['driver', 'disengaged']],
    ['Where would the family go if it quit for a few days?', ['people'], ['relater', 'socializer']],
  ]),
  // ladder rung 4: tie-back in their words
  qeGroup('ladder', 'any', 'tie', 'both', [
    ['You said "{quote}". If nothing changes, what does next July look like?', ['story']],
    ['What would it mean for {person} if this were solved?', ['people'], ['relater', 'socializer']],
    ['You said "{quote}". What would fixing that be worth to you?', ['results'], ['driver', 'ready', 'analytical']],
  ]),
  // dig after a surface answer ("it's fine")
  qeGroup('uncover', 'any', 'facts', 'both', [
    ["What's the system doing that you wish it wasn't?", []],
    ['When was it last worked on?', ['facts', 'short'], ['analytical', 'driver', 'disengaged']],
    ['What repairs have you had in the last couple of years?', ['facts'], ['analytical']],
    ['When you say fine, what would make it great?', ['curious', 'story'], ['socializer', 'relater']],
  ]),
  // outcome
  qeGroup('outcome', 'general', null, 'both', [
    ['If we got this right, what would be different for you?', ['story']],
    [
      'What matters most to you: comfort, lower bills, reliability, quiet or cleaner air?',
      ['confirm', 'results'],
      ['driver', 'ready', 'analytical'],
    ],
    ['What would it mean to not think about the AC all summer?', ['people', 'story'], ['socializer', 'relater']],
    ['What would it mean for {person} to be comfortable every day?', ['people'], ['relater', 'socializer']],
    ['What would the right company need to do to earn your business?', ['results'], ['driver', 'analytical', 'ready']],
    ['Why is that important to you?', ['gentle', 'short']],
  ]),
  // qualify (sales only; never on the tech track)
  qeGroup('qualify', 'general', null, 'sales', [
    ['Besides yourself, who else will be part of this decision?', ['people']],
    ['Are they able to join us while we go over options?', ['people', 'gentle'], ['relater', 'socializer']],
    ['If you found the right solution, when would you want it in?', ['results', 'short'], ['driver', 'ready']],
    ["What did you think of any other quotes you've gotten?", ['facts'], ['analytical', 'ready']],
    ['How do the two of you usually make decisions like this?', ['people'], ['relater', 'analytical']],
    [
      'Have you set money aside for this, or would a monthly payment work better?',
      ['results'],
      ['driver', 'analytical', 'ready'],
    ],
  ]),
  // summary and transition
  qeGroup('summary', 'general', null, 'both', [
    ['Of those, which matters most to you?', ['confirm', 'short']],
    ['Is there anything I missed?', ['gentle', 'short'], ['relater', 'analytical']],
    ['Is it okay if I take a look and show you anything I find?', ['gentle'], []],
  ]),
  // inspect: show and ask
  qeGroup('inspect', 'general', null, 'both', [
    ['Can I show you something I found?', ['gentle']],
    ["What do you think that's doing to the system?", ['curious'], ['analytical', 'driver']],
    ['What have other techs told you about this?', ['curious'], ['analytical', 'disengaged']],
    ['You said "{quote}". Can I show you where that\'s coming from?', ['story'], []],
    ['Would you want a picture of this for your records?', ['facts', 'gentle'], ['analytical', 'relater']],
  ]),
  // reframe (tech): repair or replace
  qeGroup('reframe', 'general', null, 'tech', [
    ['How many more years would you want this repair to buy you?', ['numbers', 'results'], ['analytical', 'driver']],
    [
      "Would you rather decide about this now, while it's running, or in July when it stops?",
      ['results'],
      ['driver', 'ready'],
    ],
    [
      "How do you usually handle things like this: fix it until it can't be fixed, or replace before it fails?",
      ['curious'],
      ['analytical', 'relater'],
    ],
    ["If this were your parents' house, what would you want them to do?", ['people'], ['relater', 'socializer']],
  ]),
  // present: check-ins
  qeGroup('present', 'general', null, 'both', [
    ['How does that sound so far?', ['gentle', 'short'], ['relater', 'socializer']],
    ['Does that address "{quote}"?', ['confirm']],
    ['Which of these features matters most to you?', ['results'], ['driver', 'analytical']],
    ['Which of these feels like the best fit for your home?', ['confirm'], ['driver', 'ready']],
  ]),
  // commit
  qeGroup('commit', 'general', null, 'sales', [
    ['Do you feel this solves what you told me was most important?', ['confirm']],
    ['What questions do you have before we get you on the schedule?', ['gentle'], ['relater', 'analytical']],
    ['Earlier in the week or later in the week for installation?', ['results', 'short'], ['driver', 'ready']],
  ]),
  // turnover (tech): to a comfort advisor
  qeGroup('turnover', 'general', null, 'tech', [
    ['Would it make sense to at least see your options, so you know?', ['gentle']],
    [
      'Would you want to see your options before you have to decide in an emergency?',
      ['results'],
      ['driver', 'analytical'],
    ],
    ['Who else would want to be part of that conversation?', ['people'], ['relater', 'socializer']],
    ['Would you like me to get that set up before I leave?', ['results', 'short'], ['driver', 'ready']],
  ]),
  // objections: one group per kind (Scoring OBJECTION_KINDS keys, plus skeptic and wait)
  qeGroup('objection', 'think', null, 'both', [
    ['That makes sense. What specifically do you want to think through?', ['gentle']],
    ['Is it the system, the company, or the investment?', ['results', 'short'], ['driver', 'analytical']],
    ['Is it the company, the solution, or the price you want to think through?', ['confirm'], []],
  ]),
  qeGroup('objection', 'price', null, 'both', [
    ['What were you expecting?', ['facts', 'short']],
    ['Is it the total or the monthly amount that concerns you?', ['numbers'], ['analytical', 'driver']],
  ]),
  qeGroup('objection', 'quotes', null, 'both', [
    ['Smart. What will you be comparing between them?', ['facts'], ['analytical']],
    ['If those quotes came back about the same, how would you decide?', ['curious'], ['driver', 'relater']],
  ]),
  qeGroup('objection', 'spouse', null, 'both', [
    ['Of course. What do you think their biggest question will be?', ['people', 'gentle'], ['relater', 'socializer']],
    ['Would it help to get them on the phone now?', ['results', 'short'], ['driver', 'ready']],
  ]),
  qeGroup('objection', 'timing', null, 'both', [
    ["That's fair. What would make it a priority?", ['gentle']],
    ['What happens if it decides the timing for you?', ['results'], ['driver', 'analytical']],
  ]),
  qeGroup('objection', 'repair', null, 'both', [
    ['We can. How long would you want that repair to buy you?', ['numbers', 'results'], ['analytical', 'driver']],
  ]),
  qeGroup('objection', 'skeptic', null, 'both', [
    ['Absolutely. Would you still want me to let you know if I find anything?', ['gentle']],
    [
      "What would you need to see from me to know I'm giving it to you straight?",
      ['curious'],
      ['analytical', 'disengaged'],
    ],
  ]),
  qeGroup('objection', 'wait', null, 'both', [
    ["That's an option. What's your plan if it goes out in July?", ['curious']],
    ['Who in the house would have the hardest time if it quit in the heat?', ['people'], ['relater', 'socializer']],
  ]),
  // follow-up / rehash calls
  qeGroup('followup', 'general', null, 'both', [
    ['When we met, you mentioned "{quote}". Is that still going on?', ['story']],
    ["What's changed with the system since we last talked?", ['facts']],
    ["What's held you back from moving forward so far?", ['curious'], ['analytical', 'disengaged']],
  ])
);

/* ---- must-asks: one wording per buyer type ({season} = "this summer" in June to September, else "this past summer") ---- */
const QE_MUSTASKS = {
  system: {
    any: 'How has the system been treating you {season}?',
    driver: 'How did the system hold up {season}?',
    analytical: 'How has the system performed {season}?',
    socializer: 'How did the system do with everyone home {season}?',
    disengaged: 'How did the system do {season}?',
  },
  comfort: {
    any: 'Where in the home is it uncomfortable?',
    driver: 'Which room is the worst?',
    analytical: 'Which rooms run warmest compared to the thermostat?',
    socializer: 'Which room does everyone avoid on hot afternoons?',
    relater: 'Where in the home is anyone uncomfortable?',
  },
  dust: {
    any: 'How much dust do you notice building up between cleanings?',
    driver: 'How fast does the dust come back?',
    analytical: 'How many days after dusting does it come back?',
  },
  bills: {
    any: 'How do you feel about your summer power bills?',
    driver: "What did July's power bill run?",
    analytical: 'How have your summer bills changed over the last few years?',
  },
  household: {
    any: "Who in the house has the hardest time when it's hot?",
    driver: 'Who here feels the heat most?',
    relater: 'How does everyone in the house handle the heat?',
    socializer: "Who in the house has the hardest time when it's hot?",
  },
};
const QE_PERMISSION = {
  any: 'Is it okay if I ask a few questions about how the house has been?',
  relater: "Before I look at anything, is it okay if I ask a few questions about everyone's comfort?",
  disengaged: 'No pressure at all. Is it okay if I ask a couple of quick questions as I go?',
};

/* ---- signals in a homeowner answer ---- */
const QE_TOPIC_RE = [
  [
    'household',
    /\b(my|our) (mom|mother|dad|father|wife|husband|daughter|son|kids?|baby|youngest|oldest|grand\w*|partner|spouse|parents?|mother-in-law|father-in-law)\b|\blives? with (us|me)\b|\bthe kids\b/i,
  ],
  ['dust', /\bdust|\bdirt|\bfilm\b|\bfuzz|\bsneez|\ballerg|\bfilters?\b|\bpurifier|\bcough|\bair quality/i],
  ['noise', /\bloud|\bnois|\bclunk|\brattl|\bbang|\bhum\b|\bhumming|\bsqueal|\bclick/i],
  [
    'repairs',
    /\brepair|\bfixed\b|\bcapacitor|\bmotor\b|\bcompressor|\brefrigerant|\bfreon|\bleak|\bservic(e|ed)\b|\breplaced\b/i,
  ],
  ['bills', /\bbills?\b|\bpower bill|\belectric|\butility|\$\s?\d|\bdollars\b|\bbucks\b|\bper month\b|\ba month\b/i],
  [
    'comfort',
    /\bhot\b|\bcold\b|\bwarm|\bstuffy|\bbedroom|\bupstairs|\bdownstairs|\boffice\b|\broom\b|\bdegrees?\b|\boven\b|\bsauna\b|\bfreezing|\bsweat|\buncomfortable|\bkeep up\b|\bcouch\b/i,
  ],
  [
    'system',
    /\bsystem\b|\bunit\b|\bac\b|\ba\/c\b|\bair condition|\bruns?\b|\brunning\b|\bkept up\b|\bkeeps up\b|\bcycl|\bshuts? off\b|\bworks?\b|\byears old\b/i,
  ],
];
function qeTopicsOf(text) {
  const t = String(text || '');
  return QE_TOPIC_RE.filter(([, re]) => re.test(t)).map(([k]) => k);
}
const QE_SIG = {
  surface:
    /(^|[.!?]\s+)(\W*(oh|ah|eh|um|uh|well|yeah|yes|honestly|look)\W*)*(it'?s |it was |pretty |just )?(fine|good|ok(ay)?|alright|great|no complaints|nothing major|not really|nope|no|it runs|it works|it worked|it still runs|still runs|works fine|runs fine|can'?t complain|not bad)\b/i,
  vivid:
    /\b(oven|sauna|freezing|nonstop|non-stop|never (shuts|stops|turns) off|runs and runs|film\b|fuzz|clunk|rattle|bang|miserable|hate[sd]?\b|awful|nightmare|exhausting|sweat(y|ing)?\b|couch|cranky|can'?t (sleep|think|focus|keep up|study)|terrible|worst|kill me|scares? me|scared|embarrass|brutal|unbearable)/i,
  person:
    /\b(my|our) (mom|mother|dad|father|wife|husband|daughter|son|kids?|baby|youngest|oldest|little one|grand\w*|partner|spouse|parents?|mother-in-law|father-in-law)\b/i,
  past: /\b(went out|quit|broke( down)?|died|stopped working|was out|were without|without (ac|air|a\/c|cooling|heat)|gave out)\b/i,
  pastWhen: /\b(once|last (year|summer|time|july|august)|ago|before|that time|two summers|a few years)\b/i,
  workaround:
    /\b(turn(ed)?( it)? (down|up)|crank(ed|ing)?|desk fan|a fan\b|fans? (going|running)|purifier|close (the )?blinds|keep the door|bought (the|a|one|those)|tried|change(d)? the filter|expensive filters|space heater|window unit)\b/i,
  wait: /\b(run it (till|until|into)|wait (until|till) it (breaks|dies|quits)|ride it out|limp it along|get one more year|till it dies|until it dies|into the ground)\b/i,
  selfLink:
    /\b(now that i think about it|come to think of it|never thought|hadn'?t thought|didn'?t realize|i guess (it|that) adds up|about the (same )?time|that'?s when)\b/i,
  skeptic:
    /\b(not (looking|here) to buy|just (bought )?(the|a) tune.?up|sales ?pitch|don'?t (want|need) (anything|to buy)|not buying|upsell|not buying anything)\b/i,
  worry: /\b(worried|worry|scared|nervous|concerned|afraid|anxious|warranty|what if|don'?t want to mess)\b/i,
  buying:
    /\b((we|i)('d)? (need|should|have) to (actually )?(look at|do something|fix|deal with)|i'?d (really )?(like|love|want) to (fix|get|know|see)|show me|what are (my|the|our) options|i want to know|if you find (something|anything)|maybe i shouldn'?t (just )?wait|need to look at this|let'?s do (that|it))\b/i,
};
const QE_OBJ = [
  [
    'price',
    /too (much|expensive|high)|more than (i|we) (expected|wanted|thought|was expecting)|can(not|'t) afford|(better|lower) price|cheaper|a lot of money/i,
  ],
  ['think', /think (about|it over)|sleep on it|not sure yet/i],
  [
    'spouse',
    /(talk|check) (it over )?with my (wife|husband|spouse|partner)|my (wife|husband|spouse|partner) (isn'?t|is not|has to|needs to)/i,
  ],
  ['quotes', /other (quotes?|bids?|compan)|another quote|get(ting)? (more|a few) quotes|shop(ping)? around/i],
  ['timing', /not (right )?now|next (year|month|season)|not the right time|maybe later|not in a rush|no rush/i],
  ['repair', /just (repair|fix) it|can'?t you (just )?(repair|fix)/i],
];
const QE_NUM =
  /(\$\s?\d[\d,]*(\.\d+)?|\b\d+(\.\d+)?\s*(degrees?|years?|yrs?|months?|days?|hours?|dollars?|bucks|grand|percent|%|tons?)\b|\b(two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\s+(degrees|years|days|months|hours|summers)\b|\b\d{2,}\b)/gi;

function qeWords(t) {
  return String(t || '')
    .split(/\s+/)
    .filter(Boolean).length;
}
/** The clause of `text` around a match, verbatim, at most `max` words (so a quote is always a substring of what they said). */
function qeClause(text, re, max) {
  const t = String(text || ''),
    m = re.exec(t);
  if (!m) return null;
  let a = m.index,
    b = m.index + m[0].length;
  while (a > 0 && !/[.!?;:]/.test(t[a - 1])) a--;
  while (b < t.length && !/[.!?;:]/.test(t[b])) b++;
  let c = t
    .slice(a, b)
    .trim()
    .replace(/^(and|but|so|oh|well|yeah|honestly|um|uh)[\s,]+/i, '')
    .replace(/[\s,]+$/, '');
  const w = c.split(/\s+/);
  if (w.length > (max || 14)) {
    const hit = c.toLowerCase().indexOf(m[0].toLowerCase());
    const before = c.slice(0, hit).split(/\s+/).filter(Boolean).length;
    const start = Math.max(0, Math.min(before - 4, w.length - (max || 14)));
    c = w
      .slice(start, start + (max || 14))
      .join(' ')
      .replace(/[\s,]+$/, '');
  }
  return c && String(text).includes(c) ? c : null;
}
/** Signals, quotes, numbers and people in one homeowner answer. */
function qeTagAnswer(text) {
  const t = String(text || '').trim(),
    low = t.toLowerCase(),
    sig = [];
  const objection = (QE_OBJ.find(([, re]) => re.test(t)) || [])[0] || null;
  if (objection) sig.push('objection');
  if (QE_SIG.skeptic.test(t)) sig.push('skeptic');
  if (QE_SIG.wait.test(t)) sig.push('wait_plan');
  if (QE_SIG.buying.test(t)) sig.push('buying_signal');
  if (QE_SIG.person.test(t)) sig.push('person');
  if (QE_SIG.past.test(t) && (QE_SIG.pastWhen.test(t) || /\b(was|were|went|had)\b/i.test(t))) sig.push('past_event');
  if (QE_SIG.workaround.test(t)) sig.push('workaround');
  if (QE_SIG.selfLink.test(t)) sig.push('self_link');
  if (QE_SIG.worry.test(t)) sig.push('future_worry');
  if (QE_SIG.vivid.test(t)) sig.push('vivid_word');
  const numbers = [];
  let m;
  QE_NUM.lastIndex = 0;
  while ((m = QE_NUM.exec(t))) {
    const raw = m[0].trim();
    if (/^\d+$/.test(raw) && +raw < 10) continue;
    numbers.push({
      raw,
      value: parseFloat(raw.replace(/[^\d.]/g, '')) || null,
      unit: (raw.match(/[a-z%]+$/i) || [''])[0].toLowerCase() || (raw.startsWith('$') ? '$' : ''),
    });
  }
  if (numbers.length) sig.push('number');
  if (!sig.length && qeWords(t) <= 16 && QE_SIG.surface.test(low)) sig.push('surface');
  const quotes = [];
  const take = re => {
    const c = qeClause(t, re, 14);
    if (c && qeWords(c) >= 3 && !quotes.includes(c)) quotes.push(c);
  };
  if (sig.includes('vivid_word')) take(QE_SIG.vivid);
  if (sig.includes('person')) take(QE_SIG.person);
  if (sig.includes('past_event')) take(QE_SIG.past);
  if (sig.includes('number')) take(new RegExp(numbers[0].raw.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&')));
  if (sig.includes('future_worry')) take(QE_SIG.worry);
  if (sig.includes('workaround')) take(QE_SIG.workaround);
  const pm = t.match(QE_SIG.person);
  const people = pm ? [pm[0]] : [];
  return { text: t, signals: sig, objection, quotes, numbers, people, topics: qeTopicsOf(t) };
}
const QE_DOORS = [
  'vivid_word',
  'number',
  'person',
  'past_event',
  'workaround',
  'self_link',
  'future_worry',
  'wait_plan',
  'skeptic',
];

/* ---- the call state ---- */
const QE_REP_SP = ['T', 'R', 'rep', 'employee', 'tech'],
  QE_HO_SP = ['H', 'H2', 'homeowner', 'customer'];
/** opts: {track:'sales'|'tech', month:1-12, stage, buyer} */
function qeNewState(opts) {
  const o = opts || {};
  const s = {
    track: o.track === 'tech' ? 'tech' : 'sales',
    month: o.month || null,
    stage: o.stage || 'uncover',
    buyer: 'neutral',
    topics: {},
    asked: [],
    quotes: [],
    people: [],
    facts: {},
    lastRep: null,
    lastAnswer: null,
    lastSuggestion: null,
    permissionAsked: false,
    summarized: false,
    priorityAsked: false,
    objection: null,
    buying: false,
    log: [],
    priority: null,
    awaitPriority: false,
    contract: null,
  }; // their #1 priority in their words; the upfront agreement: null | 'asked' | 'agreed' | 'open'
  qeSetBuyer(s, o.buyer);
  return s;
}
/** Set or change the buyer type mid-visit ("Driver", "Ready buyer", the visit data {f_bstyle}, or a key). */
function qeSetBuyer(state, v) {
  state.buyer = qeBuyerKey(v);
  return state;
}
function qeTopic(s, k) {
  return s.topics[k] || (s.topics[k] = { rung: null, pain: 0, quotes: [], asked: false, opened: false });
}
function qeSeason(s) {
  const m = s.month;
  return m && m >= 6 && m <= 9 ? 'this summer' : 'this past summer';
}
/** Rung of a rep question from its words (library match first). */
function qeRungOf(text) {
  const t = String(text || '').toLowerCase();
  if (/^(you said|you mentioned)\b/.test(t) && /(next|if nothing|worth|mean)/.test(t)) return 'tie';
  if (
    /if nothing changes|next (summer|year|july)|in a couple of years|where does that leave|having waited|what happens if|if it (went|goes|quit)/.test(
      t
    )
  )
    return 'future';
  if (
    /affect|impact|hardest|what'?s that like|what (was|were) .* like|sleeping|bother|cost(ing)? you|stopped you/.test(t)
  )
    return 'effect';
  if (
    /how long|how often|how (warm|hot|cold|much|many|old|fast)|when (was|did|does)|what have you tried|tell me more|what kind|look like|when you say|is it running more|creeping|changed over/.test(
      t
    )
  )
    return 'facts';
  return null;
}
function qeSim(a, b, keepQuotes) {
  const w = x =>
    new Set(
      (keepQuotes
        ? String(x || '').toLowerCase()
        : String(x || '')
            .toLowerCase()
            .replace(/"[^"]*"/g, ' ')
      ).match(/[a-z']+/g) || []
    );
  const A = w(a),
    B = w(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.max(A.size, B.size);
}
function qeMatchLibrary(text, s) {
  let best = null,
    score = 0;
  for (const q of qeLib()) {
    const sc = qeSim(text, q.text);
    if (sc > score) {
      score = sc;
      best = q;
    }
  }
  for (const k of QE_MUSTASK_KEYS)
    for (const b in QE_MUSTASKS[k]) {
      const sc = qeSim(text, QE_MUSTASKS[k][b].replace('{season}', qeSeason(s)));
      if (sc > score) {
        score = sc;
        best = { id: 'must.' + k, stage: 'uncover', topic: k, rung: null, must: true };
      }
    }
  return score >= 0.6 ? best : null;
}
function qeIsRep(line, s) {
  const sp = line.sp || line.role || line.speaker;
  if (QE_REP_SP.includes(sp)) return true;
  if (QE_HO_SP.includes(sp)) return false;
  // on-device speech has no speaker: a question, or a line like a library question, is the rep; the line after a rep question is the homeowner
  if (/\?\s*$/.test(String(line.text || ''))) return true;
  if (qeMatchLibrary(line.text, s)) return true;
  return false;
}
/** Feed one conversation line {sp?, text, at?}, or a tapped answer {tag:{topic, signals[]}} when there is no audio.
    Returns the state (changed in place). */
function qeUpdate(s, line) {
  if (!line || (!line.text && !line.tag)) return s;
  const text = String(line.text || '').trim();
  if (!line.tag && qeIsRep(line, s)) {
    const lib = qeMatchLibrary(text, s);
    const rung = lib && lib.must ? null : (lib && lib.rung) || qeRungOf(text);
    const ansTopic = s.lastAnswer && s.lastAnswer.topic;
    const mustKey =
      lib && lib.must
        ? lib.topic
        : lib && QE_MUSTASK_KEYS.includes(lib.topic) && lib.stage !== 'ladder'
          ? lib.topic
          : null;
    const topics = qeTopicsOf(text);
    const libTopic =
      lib && lib.topic !== 'any' && lib.topic !== 'general' && QE_TOPIC_LABEL[lib.topic] ? lib.topic : null; // objection kinds are not topics
    const topic = mustKey || libTopic || (rung && ansTopic) || topics[0] || ansTopic || 'general';
    const flags = qeReviewRep(s.lastAnswer, text, s);
    if (lib && lib.id && !s.asked.includes(lib.id)) s.asked.push(lib.id);
    if (
      s.lastSuggestion &&
      qeSim(text, s.lastSuggestion.text, /"/.test(s.lastSuggestion.text)) >= 0.6 &&
      !s.asked.includes(s.lastSuggestion.id)
    )
      s.asked.push(s.lastSuggestion.id);
    if (mustKey) {
      qeTopic(s, mustKey).asked = true;
    }
    if (lib && lib.id && /^(frame|summary)\./.test(lib.id) && /okay if|ok if/i.test(lib.text)) s.permissionAsked = true;
    if (/is it (okay|ok|alright) if i ask/i.test(text)) s.permissionAsked = true;
    if (/did i get that right|is that right\?/i.test(text)) s.summarized = true;
    if (/which (of those|matters most)|what matters most|most important|bothers you most/i.test(text)) {
      s.priorityAsked = true;
      s.awaitPriority = true;
    }
    if (QE_CONTRACT_RE.test(text) && s.contract !== 'agreed') s.contract = 'asked';
    s.lastRep = { text, topic, rung, lib: (lib && lib.id) || null, flags };
    s.log.push({ who: 'rep', text, flags: flags.map(f => f.type), at: line.at || null });
    return s;
  }
  // a tapped answer has signals and a topic but no words: nothing is quoted
  const a = line.tag
    ? {
        text: '',
        signals: (line.tag.signals || []).slice(),
        objection: line.tag.objection || null,
        quotes: [],
        numbers: [],
        people: [],
        topics: line.tag.topic ? [line.tag.topic] : [],
        tapped: true,
      }
    : qeTagAnswer(text);
  const rep = s.lastRep;
  // the answer's topic: what was asked, unless they clearly talk about something else
  let topic =
    rep && rep.topic && rep.topic !== 'general' && (a.topics.includes(rep.topic) || !a.topics.length)
      ? rep.topic
      : a.topics[0] || (rep && rep.topic) || 'general';
  if (topic === 'household' && rep && QE_TOPIC_LABEL[rep.topic] && rep.topic !== 'general' && rep.topic !== 'household')
    topic = rep.topic; // "my husband sneezes" answers the dust question
  a.topic = topic;
  // a short yes or no to a permission or agreement question is an answer, not a surface answer to dig into
  if (
    rep &&
    (QE_CONTRACT_RE.test(rep.text) ||
      QE_PERMIT.test(rep.text) ||
      /did i get that right|is that right\?|anything i missed/i.test(rep.text))
  )
    a.signals = a.signals.filter(x => x !== 'surface');
  const T = qeTopic(s, topic);
  T.opened = true;
  if (rep && rep.rung && rep.topic === topic && (QE_RANK[rep.rung] || 0) > (QE_RANK[T.rung] || 0)) T.rung = rep.rung;
  if (rep && rep.rung && rep.topic === 'general' && (QE_RANK[rep.rung] || 0) > (QE_RANK[T.rung] || 0))
    T.rung = rep.rung;
  const doors = a.signals.filter(x => QE_DOORS.includes(x)).length;
  T.pain = Math.min(
    3,
    T.pain +
      (a.signals.includes('vivid_word') ? 1 : 0) +
      (a.signals.includes('person') ? 1 : 0) +
      (a.signals.includes('past_event') ? 1 : 0) +
      (a.signals.includes('future_worry') ? 1 : 0) +
      (a.signals.includes('number') && /bills|repairs|comfort/.test(topic) ? 1 : 0) +
      (doors && !T.pain ? 1 : 0)
  );
  for (const q of a.quotes) {
    if (!s.quotes.some(x => x.text === q)) {
      const id = 'q' + (s.quotes.length + 1);
      s.quotes.push({ id, topic, text: q, at: line.at || null });
      T.quotes.push(id);
    }
  }
  for (const p of a.people)
    if (!s.people.some(x => x.raw.toLowerCase() === p.toLowerCase()))
      s.people.push({ raw: p, topic, your: p.replace(/^(my|our)\b/i, 'your') });
  for (const n of a.numbers) {
    if (/years?|yrs?/.test(n.unit) && /old|age|system|unit/i.test(text) && n.value && n.value < 40)
      s.facts.system_age_years = n.value;
    if ((n.unit === '$' || /dollars|bucks/.test(n.unit)) && topic === 'repairs') s.facts.repair_spend = n.value;
  }
  if (a.objection) s.objection = a.objection;
  else if (a.signals.includes('skeptic')) s.objection = 'skeptic';
  else if (a.signals.includes('wait_plan')) s.objection = 'wait';
  if (a.signals.includes('buying_signal')) s.buying = true;
  // the answer to "which matters most": their #1 priority, in their words
  if (s.awaitPriority && !line.tag) {
    // a person they named earlier points to the pain it was about ("my daughter" -> her hot room)
    const per = a.people
      .map(p => s.people.find(x => x.raw.toLowerCase() === p.toLowerCase()))
      .find(x => x && x.topic !== 'household');
    const pt =
      (per && per.topic) ||
      a.topics.find(k => QE_TOPIC_LABEL[k] && k !== 'general' && k !== 'system' && k !== 'household') ||
      a.topics.find(k => k === 'household') ||
      qeTopPain(s) ||
      topic;
    const bare = qeWords(text) <= 4 && QE_AGREE_RE.test(text); // "Yes." is not a priority
    const said = bare ? null : a.quotes[0] || (qeWords(text) <= 14 ? text.replace(/[.!?]+$/, '') : null);
    if (!bare) s.priority = { topic: pt, text: said };
    s.awaitPriority = bare && s.awaitPriority;
  } else if (s.awaitPriority && line.tag) {
    s.priority = { topic: line.tag.topic || qeTopPain(s) || topic, text: null };
    s.awaitPriority = false;
  }
  // the answer to the upfront agreement
  if (s.contract === 'asked')
    s.contract = QE_AGREE_RE.test(text) || (line.tag && line.tag.signals.includes('buying_signal')) ? 'agreed' : 'open';
  s.lastAnswer = a;
  s.log.push({ who: 'homeowner', signals: a.signals, topic, at: line.at || null });
  return s;
}

/* ---- the upfront agreement: right company, right solution, fair price ---- */
const QE_CONTRACT_RE =
  /right (company|solution).*(fair|price)|any reason (we|you) (wouldn'?t|would not)|work together|move forward\b.*\b(company|solution|price)/i;
const QE_AGREE_RE =
  /\b(no reason|sounds (good|fair|right)|that'?s fair|fair enough|deal|makes sense|of course|absolutely|sure|yes|yeah|yep|okay|ok)\b/i;
/* ---- the six rules ---- */
const QE_PERMIT =
  /^(so,?\s*|okay,?\s*|and\s*)?(can|may|could) i (show|ask|take|walk|share|grab|get)|^(so,?\s*)?is it (ok|okay|alright) if|^did i (get|miss)|^would (it|you) (help|make sense|like|want|rather)|^does that (sound|address|work|solve)|^(are they able|can they|could they|do you feel|is there anything i missed|is there any reason)|^does (this|that|the) (solution|option|investment|price|one|fix|take care|cover|solve|address)|^does (this|that) (fix|take care|cover|solve|address)|^(earlier|weekdays|mornings)\b|^(absolutely|of course|that makes sense|that'?s (fair|an option)|smart|we can|no pressure)\b/i;
const QE_CLOSED =
  /^(so,?\s*|okay,?\s*|and\s*|oh,?\s*)?(is|are|was|were|do|does|did|have|has|had|can|could|will|should|any|anything)\b/i;
const QE_CHOICE = /, or\b|\brather\b|^(so,?\s*)?is it the [\w\s]+ or the\b/i; // "X, or Y?" offers a choice: not a closed question
const QE_LEADING =
  /\bdon'?t you\b|\bwouldn'?t (it|you)\b|\bare you happy\b|\bhappy with\b|\bmust be\b|,\s*right\s*\?|\bisn'?t it\b|\baren'?t you\b|\bshouldn'?t you\b|\bdon'?t you think\b/i;
const QE_TELLING =
  /\b(we find|studies show|most (people|systems|homes|catastrophic)|(^|[.!]\s+)you (need|should|have to|really should)\b|it'?s (going to|gonna) (fail|break|die)|start(s)? (off )?as (small|little)|the reason is|percent\b|%)/i;
const QE_BUDGET =
  /\b(budget|afford|price range|how much (do|can|would|are) you (want|willing|able)? ?(to )?spend|set money aside|monthly payment)\b/i;
const QE_SENSITIVE =
  /\b(diagnos|medication|illness|disease|cancer|died|death|divorce|debt|bankrupt|lost (his|her|their) job)\w*/i;
const QE_FIX = {
  stacked: 'One question, then stop. Pick the one you want answered most.',
  trailing_or: 'End on the question mark. Drop the "or" and count to three.',
  closed: 'Open it up: start with what, where, how or which.',
  leading: 'Keep it neutral: "How do you feel about…" instead of "Are you happy with…".',
  long: 'Shorten it: one idea, under 20 words.',
  long_for_buyer: 'This buyer wants it shorter. Cut it to the core question.',
  telling: 'That is telling. Ask a question that lets them say it instead.',
  not_question: 'Turn it into a question and let them answer.',
  budget_early: 'Budget is for the qualify step of a sales visit, never on a tech visit.',
  sensitive: "Stay with what they offered. Don't probe health, grief or money hardship.",
  move_on: 'They just opened a door. Climb it: "How long…?" or "How is that affecting you?"',
  skipped_rung: 'You jumped to the future. Ask how it affects them first.',
};
function qeFlag(type) {
  return { type, fix: QE_FIX[type] };
}
function qeStacked(t) {
  if ((t.match(/\?/g) || []).length > 1) return true;
  if (/\b(this|last|past) (summer|year|week|month)\W+(this|last|past) (summer|year|week|month)/i.test(t)) return true;
  if (
    (t.match(/\b(how|what|where|when|why|who|which) (did|does|do|is|are|was|were|has|have|would|can|could)\b/gi) || [])
      .length >= 2
  )
    return true;
  return (
    /\b(how|what|where|when|why|who|which)\b[^?]*\b(and|or) (how|what|where|when|why|who|which) (is|are|was|do|did|does|has|have|would)\b/i.test(
      t
    ) && !/^you (said|mentioned)/i.test(t)
  );
}
/** The six rules on a question (a suggestion or the rep's own). ctx: the state (stage, track, buyer). */
function qeCheckQuestion(text, ctx) {
  const s = ctx || {},
    t = String(text || '').trim(),
    flags = [];
  const body = t.replace(/^(you said|you mentioned)[^.]*\.\s*/i, ''); // a tie-back's quote is theirs; rules apply to the question part
  if (!/\?\s*$/.test(t) && !/^tell me more/i.test(t)) flags.push(qeFlag('not_question'));
  if (qeStacked(body)) flags.push(qeFlag('stacked'));
  if (/,?\s*\bor\s*\??\s*$/i.test(t)) flags.push(qeFlag('trailing_or'));
  if (QE_CLOSED.test(body) && !QE_PERMIT.test(body) && !QE_CHOICE.test(body)) flags.push(qeFlag('closed'));
  if (QE_LEADING.test(t)) flags.push(qeFlag('leading'));
  const w = qeWords(body.replace(/"[^"]*"|“[^”]*”/g, 'that')),
    buyer = QE_BUYERS[s.buyer] || QE_BUYERS.neutral; // their quoted words don't count toward the limit
  if (w > 20 && s.stage !== 'summary' && !/^(so you mentioned)/i.test(t)) flags.push(qeFlag('long'));
  else if (w > buyer.maxWords + 4 && s.stage !== 'summary') flags.push(qeFlag('long_for_buyer'));
  if (QE_TELLING.test(t)) flags.push(qeFlag('telling'));
  if (QE_BUDGET.test(t) && (s.track === 'tech' || (s.stage && s.stage !== 'qualify')))
    flags.push(qeFlag('budget_early'));
  if (QE_SENSITIVE.test(t)) flags.push(qeFlag('sensitive'));
  const hard = flags.filter(f => f.type !== 'long_for_buyer');
  return { ok: !hard.length, flags };
}
const QE_ACK =
  /^(oh,?\s*)?(got it|gotcha|okay|ok|good|oh good|great|perfect|cool|alright|all right|sounds good|nice|sure|yep|yeah)\b[.!,]?/i;
/** Habit flags on the rep's own line, given the homeowner answer before it (tagAnswer result or null). */
function qeReviewRep(prev, repText, s) {
  const t = String(repText || '').trim(),
    flags = [],
    st = s || {};
  const hasQ = /\?/.test(t);
  let q = hasQ ? t : '';
  for (let i = 0; i < 4 && QE_ACK.test(q); i++) q = q.replace(QE_ACK, '').trim();
  if (hasQ) {
    if (qeStacked(q)) flags.push(qeFlag('stacked'));
    if (/,?\s*\bor\s*\??\s*$/i.test(q)) flags.push(qeFlag('trailing_or'));
    if (QE_LEADING.test(q)) flags.push(qeFlag('leading'));
    else if (QE_CLOSED.test(q) && !QE_PERMIT.test(q) && !QE_CHOICE.test(q)) flags.push(qeFlag('closed'));
  } else if (qeWords(t) > 5 && QE_TELLING.test(t)) flags.push(qeFlag('telling'));
  const door = prev && prev.signals && prev.signals.some(x => QE_DOORS.includes(x) || x === 'surface');
  if (door && QE_ACK.test(t)) {
    const qTopics = qeTopicsOf(q);
    if (!hasQ || (prev.topic && qTopics.length && !qTopics.includes(prev.topic) && !qeRungOf(q)))
      flags.push(qeFlag('move_on'));
  }
  if (hasQ && qeRungOf(q) === 'future') {
    const topic = (prev && prev.topic) || 'general';
    const T = st.topics && st.topics[topic];
    if (
      T &&
      T.pain > 0 &&
      (QE_RANK[T.rung] || 0) < QE_RANK.effect &&
      !(prev && prev.signals && prev.signals.some(x => ['person', 'past_event', 'future_worry'].includes(x)))
    )
      flags.push(qeFlag('skipped_rung'));
  }
  return flags;
}

/* ---- choosing the next question ---- */
function qeFill(q, s, topic) {
  let t = q.text.replace('{season}', qeSeason(s));
  if (t.includes('{quote}')) {
    const qs = s.quotes.filter(x => x.topic === topic);
    const qq = (qs.length ? qs : s.quotes).slice(-1)[0];
    if (!qq) return null;
    t = t.replace('{quote}', qq.text.replace(/[.!?]+$/, ''));
  }
  if (t.includes('{person}')) {
    const ps = s.people.filter(x => x.topic === topic);
    const p = (ps.length ? ps : s.people).slice(-1)[0];
    if (!p) return null;
    t = t.replace('{person}', p.your);
  }
  if (t.includes('{number}')) {
    const n = s.lastAnswer && s.lastAnswer.numbers[0];
    if (!n) return null;
    t = t.replace('{number}', n.raw);
  }
  return t;
}
/** Score a library question for this buyer: topic fit, the buyer's preferred tags and wordings, length. */
function qeScore(q, s, topic, text) {
  const b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral;
  let sc = 0;
  if (q.topic === topic) sc += 3;
  for (const tg of q.tags) if (b.prefer.includes(tg)) sc += 2;
  if (q.fit.includes(b.key)) sc += 3;
  if (b.key !== 'neutral' && q.fit.length && !q.fit.includes(b.key)) sc -= 1;
  if (qeWords(text) > b.maxWords) sc -= 3;
  if (/\{(quote|person)\}/.test(q.text)) sc += 1; // their words beat ours
  if (q.company) sc += 1; // the company's own wording, when it fits as well
  sc += qeYieldBonus(q.id, b.key); // what has opened homeowners up on this company's calls (upgrade 33)
  return sc;
}
function qeAsked(s, q, text) {
  return s.asked.includes(q.id) || s.log.some(l => l.who === 'rep' && qeSim(l.text, text) >= 0.7);
}
/* ---- the learning loop (upgrade 33) ----
   What each library question opened on this company's real calls: n = times asked and answered, opened = answers
   with a door in them (a vivid word, a number, a person, a past event, a worry...). Loaded at sign-in. Once a question
   has 8 or more answers, it gains up to 3 points (opens more than the company's average) or loses up to 3 (opens
   less) when the engine ranks questions. Per buyer type when there are 8 answers from that buyer type, else overall.
   Never changes the six rules, the must-asks, or a hidden question. */
let QE_YIELD = { on: false, avg: 0, q: {} };
const QE_YIELD_MIN = 8;
/** stats: {on, questions: {id: {n, opened, by: {buyer: [n, opened]}}}} */
function qeApplyYield(stats) {
  const q = {};
  let N = 0,
    O = 0;
  const src = stats && stats.questions && typeof stats.questions === 'object' ? stats.questions : {};
  for (const id in src) {
    const x = src[id] || {};
    const n = Math.max(0, +x.n || 0),
      o = Math.max(0, Math.min(n, +x.opened || 0));
    if (!n) continue;
    const by = {};
    for (const b in x.by || {}) {
      const v = x.by[b] || [];
      const bn = Math.max(0, +v[0] || 0),
        bo = Math.max(0, Math.min(bn, +v[1] || 0));
      if (bn) by[b] = [bn, bo];
    }
    q[id] = { n, opened: o, by };
    N += n;
    O += o;
  }
  QE_YIELD = { on: !(stats && stats.on === false) && N > 0, avg: N ? O / N : 0, q };
  return { questions: Object.keys(q).length, answers: N, avg: N ? Math.round((100 * O) / N) : null };
}
/** The yield bonus for one library question and buyer: -3..+3, 0 until there are enough answers. */
function qeYieldBonus(id, buyer) {
  if (!QE_YIELD.on) return 0;
  const x = QE_YIELD.q[id];
  if (!x) return 0;
  const b = buyer && x.by[buyer] && x.by[buyer][0] >= QE_YIELD_MIN ? x.by[buyer] : null;
  const n = b ? b[0] : x.n,
    o = b ? b[1] : x.opened;
  if (n < QE_YIELD_MIN) return 0;
  return Math.max(-3, Math.min(3, Math.round((o / n - QE_YIELD.avg) * 10)));
}
function qeYieldOf(id) {
  const x = QE_YIELD.q[id];
  return x
    ? { n: x.n, opened: x.opened, rate: x.n ? Math.round((100 * x.opened) / x.n) : null, counts: x.n >= QE_YIELD_MIN }
    : null;
}

/* ---- the company's library (Settings > Question library, upgrade 31) ----
   A company can hide built-in questions and add its own. Must-asks are not in the library and stay.
   Each added question is checked: a known stage, topic, rung and track, at most 160 characters, and the six rules. */
let QE_CUSTOM = { hidden: new Set(), added: [] };
const QE_LIB_TOPICS = [
  'general',
  'any',
  'system',
  'comfort',
  'dust',
  'bills',
  'household',
  'repairs',
  'noise',
  'think',
  'price',
  'quotes',
  'spouse',
  'timing',
  'skeptic',
  'wait',
];
function qeLib() {
  return QE_CUSTOM.hidden.size || QE_CUSTOM.added.length
    ? QE_LIBRARY.filter(q => !QE_CUSTOM.hidden.has(q.id)).concat(QE_CUSTOM.added)
    : QE_LIBRARY;
}
/** Is one company question usable? {ok, reason} */
function qeLibCheck(x) {
  if (!x || typeof x !== 'object') return { ok: false, reason: 'Empty' };
  const text = String(x.text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return { ok: false, reason: 'Write the question' };
  if (text.length > 160) return { ok: false, reason: 'At most 160 characters' };
  if (!QE_STAGES.includes(x.stage) && x.stage !== 'ladder') return { ok: false, reason: 'Pick a stage' };
  if (!QE_LIB_TOPICS.includes(x.topic)) return { ok: false, reason: 'Pick a topic' };
  if (x.rung != null && !QE_RUNGS.includes(x.rung)) return { ok: false, reason: 'Pick a ladder rung' };
  if (!['sales', 'tech', 'both'].includes(x.track)) return { ok: false, reason: 'Pick who asks it' };
  const filled = text
    .replace(/\{quote\}/g, '"it gets hot upstairs"')
    .replace(/\{person\}/g, 'your mom')
    .replace(/\{season\}/g, 'summer')
    .replace(/\{number\}/g, '15');
  if (/\{[a-z]+\}/.test(filled))
    return { ok: false, reason: 'Only {quote}, {person}, {season} and {number} can be filled in' };
  const st = qeNewState({ track: x.track === 'tech' ? 'tech' : 'sales' });
  st.stage = x.stage === 'ladder' ? 'uncover' : x.stage;
  const r = qeCheckQuestion(filled, st),
    f = r.flags.find(f => f.type !== 'long_for_buyer');
  return r.ok
    ? { ok: true }
    : { ok: false, reason: (f && f.fix) || 'It breaks one of the six rules', rule: f && f.type };
}
/** Load the company's library: {hidden:[ids], added:[{id,stage,topic,rung,track,text,fit}]}. Returns what was kept and what was turned away. */
function qeApplyLibrary(lib) {
  const hidden = new Set(
    (lib && Array.isArray(lib.hidden) ? lib.hidden : []).map(String).filter(id => QE_LIBRARY.some(q => q.id === id))
  );
  const added = [],
    rejected = [];
  (lib && Array.isArray(lib.added) ? lib.added : []).slice(0, 200).forEach((x, i) => {
    const c = qeLibCheck(x);
    if (!c.ok) {
      rejected.push({ text: x && x.text, reason: c.reason });
      return;
    }
    const fit = (Array.isArray(x.fit) ? x.fit : []).filter(b => QE_BUYERS[b] && b !== 'neutral');
    added.push({
      id: /^co\.[a-z0-9-]{1,40}$/.test(String(x.id || '')) ? x.id : 'co.' + (i + 1),
      stage: x.stage,
      topic: x.topic,
      rung: x.rung || null,
      track: x.track,
      text: String(x.text).replace(/\s+/g, ' ').trim(),
      tags: ['company'],
      fit,
      company: true,
    });
  });
  QE_CUSTOM = { hidden, added };
  return { hidden: hidden.size, added: added.length, rejected };
}
function qePool(s, stage, topic, rung) {
  return qeLib().filter(
    q =>
      q.stage === stage &&
      (q.track === 'both' || q.track === s.track) &&
      (rung === undefined || q.rung === rung) &&
      (topic == null || q.topic === topic || q.topic === 'any' || q.topic === 'general')
  );
}
/** Best three fillable, unasked, rule-passing questions from a pool, ordered for this buyer. */
function qeRank(s, pool, topic) {
  const out = [];
  for (const q of pool) {
    const text = qeFill(q, s, topic);
    if (!text || qeAsked(s, q, text)) continue;
    if (!qeCheckQuestion(text, s).ok) continue;
    out.push({ q, text, sc: qeScore(q, s, topic, text) });
  }
  out.sort((a, b) => b.sc - a.sc);
  return out;
}
function qeOut(s, ranked, o) {
  if (!ranked.length) return null;
  const first = ranked[0],
    rest = ranked.slice(1);
  const gentle = rest.find(r => r.q.tags.includes('gentle') || r.q.tags.includes('people')) || rest[0];
  const deeper =
    rest.find(
      r => r !== gentle && (r.q.tags.includes('numbers') || r.q.tags.includes('story') || r.q.tags.includes('results'))
    ) || rest.find(r => r !== gentle);
  const alts = [
    gentle && { text: gentle.text, style: 'softer', id: gentle.q.id },
    deeper && { text: deeper.text, style: 'deeper', id: deeper.q.id },
  ].filter(Boolean);
  const res = {
    question: first.text,
    id: first.q.id,
    alternates: alts,
    rung: o.rung || first.q.rung || null,
    topic: o.topic || first.q.topic,
    stage: o.stage || first.q.stage,
    why: o.why,
    buyer: s.buyer,
    how: (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).how,
    source: 'rules',
  };
  s.lastSuggestion = { id: first.q.id, text: first.text };
  return res;
}
function qeMust(s, key, why) {
  const b = s.buyer,
    w = QE_MUSTASKS[key][b] || QE_MUSTASKS[key].any;
  const text = w.replace('{season}', qeSeason(s));
  // the other buyer wordings of the same must-ask are the alternates
  const alts = Object.keys(QE_MUSTASKS[key])
    .filter(k => k !== b && QE_MUSTASKS[key][k] !== w)
    .map(k => QE_MUSTASKS[key][k].replace('{season}', qeSeason(s)))
    .filter(x => x !== text && qeCheckQuestion(x, s).ok)
    .slice(0, 2)
    .map((x, i) => ({ text: x, style: i ? 'deeper' : 'softer', id: 'must.' + key }));
  s.lastSuggestion = { id: 'must.' + key, text };
  return {
    question: text,
    id: 'must.' + key,
    alternates: alts,
    rung: null,
    topic: key,
    stage: 'uncover',
    why,
    buyer: b,
    how: (QE_BUYERS[b] || QE_BUYERS.neutral).how,
    source: 'rules',
    must: true,
  };
}
function qeNextRung(T, a, buyer) {
  const cur = QE_RANK[T.rung] || 0,
    sig = (a && a.signals) || [];
  let r = cur + 1;
  if (sig.includes('future_worry')) r = Math.max(r, QE_RANK.future);
  else if ((sig.includes('person') || sig.includes('past_event')) && cur < QE_RANK.effect) r = QE_RANK.effect;
  if (buyer === 'disengaged' && r === QE_RANK.future && !sig.includes('future_worry') && !sig.includes('past_event'))
    return null; // no future-cost push unless they opened it
  return QE_RUNGS[r - 1] || null;
}
function qeClimb(s, topic, why) {
  const T = qeTopic(s, topic),
    a = s.lastAnswer && s.lastAnswer.topic === topic ? s.lastAnswer : null;
  // a person named who wasn't in the last question: ask how it affects them first, for every buyer
  const newPerson =
    a &&
    a.people.some(
      p => !(s.lastRep && s.lastRep.text.toLowerCase().includes(p.toLowerCase().replace(/^(my|our) /, '')))
    );
  if (newPerson) {
    const ranked = qeRank(s, qePool(s, 'ladder', topic, 'effect'), topic).filter(r => r.q.text.includes('{person}'));
    const r = qeOut(s, ranked, { rung: 'effect', topic, stage: 'ladder', why });
    if (r) return r;
  }
  const rung = qeNextRung(T, a, s.buyer);
  if (!rung) return null;
  const pool = qePool(s, 'ladder', topic, rung);
  const ranked = qeRank(s, pool, topic);
  // after a person is named, a question about that person comes first (for every buyer)
  if (a && a.signals.includes('person')) {
    const i = ranked.findIndex(r => r.q.text.includes('{person}'));
    if (i > 0) ranked.unshift(ranked.splice(i, 1)[0]);
  }
  return qeOut(s, ranked, { rung, topic, stage: 'ladder', why });
}
function qeTopPain(s) {
  let best = null;
  for (const k in s.topics) {
    const T = s.topics[k];
    if (k === 'general') continue;
    if (!best || T.pain > s.topics[best].pain) best = k;
  }
  return best && s.topics[best].pain > 0 ? best : null;
}
/** Their most vivid words on a topic (else their longest). */
function qeBestQuote(s, k) {
  const T = s.topics[k];
  if (!T) return null;
  const qs = T.quotes.map(id => s.quotes.find(x => x.id === id)).filter(Boolean); // strong words and a number say the most; more context beats less; the latest wins a tie
  const sc = (q, i) =>
    (QE_SIG.vivid.test(q.text) ? 2 : 0) +
    (/\$\s?\d|\d+\s*(degrees?|years?|dollars?|%)/i.test(q.text) ? 2 : 0) +
    Math.min(qeWords(q.text), 12) / 10 +
    i / 100;
  return (
    qs
      .map((q, i) => [q, sc(q, i)])
      .sort((x, y) => y[1] - x[1])
      .map(x => x[0])[0] || null
  );
}
/** What to present with: their #1 priority, each pain in their words (priority first, then by pain), who it affects, and the upfront agreement. */
function qeBrief(s) {
  const pr = s.priority && s.priority.topic;
  const keys = Object.keys(s.topics).filter(
    k => k !== 'general' && QE_TOPIC_LABEL[k] && (s.topics[k].pain > 0 || s.topics[k].quotes.length || k === pr)
  );
  keys.sort((x, y) => (y === pr) - (x === pr) || s.topics[y].pain - s.topics[x].pain);
  const pains = keys.map(k => {
    const q = qeBestQuote(s, k);
    const p = s.people.filter(x => x.topic === k).slice(-1)[0];
    return {
      topic: k,
      label: QE_TOPIC_LABEL[k],
      pain: s.topics[k].pain,
      rung: s.topics[k].rung,
      quote: k === pr && s.priority.text ? s.priority.text : q ? q.text.replace(/[.!?]+$/, '') : null,
      person: p ? p.your : null,
      top: k === pr,
    };
  });
  // the same words never show twice (the priority answer is also filed under the person it names)
  const seen = new Set();
  return {
    priority: s.priority,
    contract: s.contract,
    pains: pains.filter(p => {
      if (!p.quote) return true;
      const k = p.quote.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }),
  };
}
function qeMk(s, id, text, why, stage, alts) {
  if (s.asked.includes(id) || s.log.some(l => l.who === 'rep' && qeSim(l.text, text, true) >= 0.8)) return null; // their quoted words make it a different question
  if (!qeCheckQuestion(text, s).ok) return null;
  s.lastSuggestion = { id, text };
  return {
    question: text,
    id,
    alternates: (alts || []).filter(a => a && a.text !== text).slice(0, 2),
    rung: null,
    topic: 'general',
    stage,
    why,
    buyer: s.buyer,
    how: (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).how,
    source: 'rules',
  };
}
/** Presenting options: lead with their #1 priority, then check each option against each pain in their own words, phrased for the buyer. */
function qePresentNext(s) {
  const br = qeBrief(s),
    b = s.buyer;
  if (br.pains.length && !s.priorityAsked) {
    const r = qeMk(
      s,
      'present.priority',
      'Of everything you told me, what matters most to fix first?',
      'Lead with their #1 priority',
      'present'
    );
    if (r) return r;
  }
  const ask = p => {
    if (!p.quote) return p.topic === 'household' ? null : `How does this take care of ${p.label} for you?`;
    if (b === 'driver' || b === 'ready') return `Does this fix "${p.quote}"?`;
    if (b === 'analytical') return `You said "${p.quote}". How does this option handle that?`;
    if ((b === 'relater' || b === 'socializer') && p.person)
      return `You said "${p.quote}". How would this be for ${p.person}?`;
    return `You said "${p.quote}". How would this change that for you?`;
  };
  const qs = br.pains
    .slice(0, 3)
    .map(p => ({ p, text: ask(p), id: 'present.pain.' + p.topic }))
    .filter(
      x =>
        x.text &&
        !s.asked.includes(x.id) &&
        qeCheckQuestion(x.text, s).ok &&
        !s.log.some(l => l.who === 'rep' && qeSim(l.text, x.text, true) >= 0.8)
    );
  if (qs.length) {
    const x = qs[0];
    return qeMk(
      s,
      x.id,
      x.text,
      (x.p.top ? 'Their #1 priority' : 'A pain they named') + ', in their words',
      'present',
      qs.slice(1).map((y, i) => ({ text: y.text, style: i ? 'deeper' : 'softer', id: y.id }))
    );
  }
  const top = br.pains[0];
  if (top && top.quote) {
    const r = qeMk(
      s,
      'present.choice',
      `Which of these takes care of "${top.quote}" best?`,
      'Let them pick by what matters to them',
      'present'
    );
    if (r) return r;
  }
  return null;
}
/** The close: back to the upfront agreement, one part at a time, with their #1 priority in their words. */
function qeCommitNext(s) {
  const br = qeBrief(s),
    top = br.priority && br.priority.text ? br.priority.text : br.pains[0] && br.pains[0].quote;
  const lead = s.contract === 'agreed' ? 'Back to what you agreed up front: ' : 'Back to the three things: ';
  const parts = [
    ['commit.company', "Do you feel we're the right company to take care of this for you?", 'right company'],
    [
      'commit.solution',
      top ? `Does this solution take care of "${top}"?` : 'Does this solution take care of what matters most to you?',
      'right solution',
    ],
    ['commit.price', 'Does the investment feel fair for what it solves?', 'fair price'],
  ];
  for (const [id, text, part] of parts) {
    const r = qeMk(s, id, text, lead + part, 'commit');
    if (r) return r;
  }
  return null;
}
/** A rehash or follow-up call: what they said at the earlier visit (priority, pains in their words, the agreement). */
function qeSetEarlier(s, earlier) {
  const e = earlier && typeof earlier === 'object' ? earlier : null;
  s.earlier = e
    ? {
        priority: e.priority ? String(e.priority).slice(0, 200) : null,
        contract: ['agreed', 'open', 'asked'].includes(e.contract) ? e.contract : null,
        pains: (Array.isArray(e.pains) ? e.pains : [])
          .filter(p => p && p.quote)
          .slice(0, 5)
          .map(p => ({
            topic: String(p.topic || 'general'),
            quote: String(p.quote).slice(0, 200),
            person: p.person ? String(p.person).slice(0, 40) : null,
          })),
        at: e.at || null,
      }
    : null;
  return s;
}
/** Follow-up and rehash calls: open with their own words from the visit, then what changed, then what held them back. */
function qeFollowupNext(s) {
  const e = s.earlier;
  if (!e) return null;
  const top = e.priority || (e.pains[0] && e.pains[0].quote);
  if (top) {
    const r = qeMk(
      s,
      'followup.priority',
      `When we met, you said "${top}". Is that still going on?`,
      'Open with their own words from the visit',
      'followup'
    );
    if (r) return r;
  }
  for (const p of e.pains.filter(p => p.quote !== top).slice(0, 2)) {
    const r = qeMk(
      s,
      'followup.pain.' + p.topic,
      `Last time you mentioned "${p.quote}". How has that been since?`,
      'Another pain they named at the visit',
      'followup'
    );
    if (r) return r;
  }
  {
    const r = qeMk(
      s,
      'followup.changed',
      "What's changed with the system since we last talked?",
      'What changed since the visit',
      'followup'
    );
    if (r) return r;
  }
  if (e.contract === 'agreed') {
    const r = qeMk(
      s,
      'followup.contract',
      'Of the right company, the right solution and a fair price, which one held you back?',
      'They agreed to the three up front: find the one that stopped them',
      'followup'
    );
    if (r) return r;
  }
  return null;
}
/* ---- after the call: the discovery score (upgrade 32) ----
   The whole conversation replayed through the engine. 100 points:
     open questions (share of questions that pass the six rules), must-asks covered (for the buyer read on the
     visit), depth (how far each pain went down the ladder), doors followed (a homeowner answer with something
     in it, followed by a question about it), recap and #1 priority (sales), and habits (stacked, leading,
     telling, move-on... each costs points). Also: the best question asked and up to three missed doors, each with
     the question the engine would have asked. Saved in scores, so it holds no customer words: a missed door is a
     moment (time) and a topic; any quote in its suggested question is replaced with "that". */
const QE_DISC_TIERS = [
  [85, 'Strong discovery'],
  [70, 'Solid discovery'],
  [50, 'Developing'],
  [0, 'Surface only'],
];
const QE_DISC_HABITS = [
  'stacked',
  'trailing_or',
  'leading',
  'closed',
  'long',
  'telling',
  'move_on',
  'skipped_rung',
  'budget_early',
];
const QE_HABIT_NAME = {
  stacked: 'stacked questions',
  trailing_or: 'trailing "or"',
  leading: 'leading',
  closed: 'closed',
  long: 'too long',
  telling: 'telling, not asking',
  move_on: 'moved on from an opening',
  skipped_rung: 'skipped a rung',
  budget_early: 'budget too early',
};
const QE_DISC_TOPIC = {
  system: 'System',
  comfort: 'Comfort',
  dust: 'Dust',
  bills: 'Bills',
  household: 'Household',
  repairs: 'Repairs',
  noise: 'Noise',
};
function qeNoQuotes(t) {
  return String(t || '')
    .replace(/"[^"]*"|“[^”]*”/g, 'that')
    .replace(/\bthat,? what does that\b/i, 'that, what does it');
}
/** lines: [{sp:'R'|'T'|'H', text, at, ms}] in order. opts: {track, buyer, month}. */
function qeDiscoveryScore(lines, opts) {
  const o = opts || {},
    s = qeNewState({ track: o.track === 'tech' ? 'tech' : 'sales', month: o.month || null });
  if (o.buyer) qeSetBuyer(s, qeBuyerKey(o.buyer));
  const qs = [],
    doors = [],
    habits = {},
    climb = {};
  let pend = null,
    lastQ = null;
  for (const l of lines || []) {
    if (!l || !l.text) continue;
    const rep = l.sp === 'R' || l.sp === 'T';
    if (!rep && l.sp !== 'H') continue;
    if (rep) {
      const before = s.log.length;
      qeUpdate(s, { sp: 'R', text: l.text, at: l.at });
      if (s.log.length === before) continue;
      const fl = s.log[s.log.length - 1].flags;
      for (const f of fl) if (QE_DISC_HABITS.includes(f)) habits[f] = (habits[f] || 0) + 1;
      const isQ = /\?/.test(l.text);
      if (isQ) {
        const ok = qeCheckQuestion(l.text, s).ok;
        lastQ = {
          text: l.text,
          at: l.at || null,
          ms: l.ms ?? null,
          ok,
          topic: s.lastRep.topic,
          rung: s.lastRep.rung,
          lib: s.lastRep.lib,
          doors: 0,
          real: false,
          answered: false,
        };
        qs.push(lastQ);
      } else lastQ = null;
      if (pend) {
        const tp = qeTopicsOf(l.text);
        pend.followed =
          isQ &&
          !fl.includes('move_on') &&
          (s.lastRep.topic === pend.topic || tp.includes(pend.topic) || (!!s.lastRep.rung && !tp.length && !lastQ.lib));
        doors.push(pend);
        pend = null;
      }
    } else {
      qeUpdate(s, { sp: 'H', text: l.text, at: l.at });
      const a = s.lastAnswer;
      if (!a) continue;
      const n = a.signals.filter(x => QE_DOORS.includes(x)).length;
      // what the question opened: the doors in the answer, plus the rung it reached when the answer was a real one (not "fine")
      // a rung question that got a real answer counts for its topic, even when the answer wandered to another topic
      if (
        lastQ &&
        lastQ.ok &&
        lastQ.rung &&
        lastQ.topic &&
        !a.signals.includes('surface') &&
        (QE_RANK[lastQ.rung] || 0) > (QE_RANK[climb[lastQ.topic]] || 0)
      )
        climb[lastQ.topic] = lastQ.rung;
      if (lastQ) {
        lastQ.answered = true;
        lastQ.doors = n;
        lastQ.real = !a.signals.includes('surface') && qeWords(a.text || '') >= 3;
      }
      if (lastQ && lastQ.ok) {
        const real = lastQ.real;
        lastQ.yield = (lastQ.yield || 0) + n + (real && lastQ.rung ? (QE_RANK[lastQ.rung] || 1) - 1 : 0);
      }
      lastQ = null;
      const closing =
        s.lastRep &&
        (QE_CONTRACT_RE.test(s.lastRep.text) ||
          /did i get that right|is that right\?|what matters most|most important|which (of those|matters most)/i.test(
            s.lastRep.text
          )); // their answer to the recap or the #1 priority is not a door
      if (n && !a.objection && !closing) {
        const keep = s.lastSuggestion,
          perm = s.permissionAsked;
        s.permissionAsked = true;
        const sug = qeNext(s);
        s.lastSuggestion = keep;
        s.permissionAsked = perm; // the dig into this opening, not a permission question
        pend = {
          at: l.at || null,
          ms: l.ms ?? null,
          topic: a.topic,
          signals: a.signals.filter(x => QE_DOORS.includes(x)),
          ask: sug ? qeNoQuotes(sug.question) : null,
          followed: false,
        };
      } else if (pend) {
        doors.push(pend);
        pend = null;
      }
    }
  }
  // an opening in their last words, with no line from the rep after it, is not counted
  const B = QE_BUYERS[s.buyer] || QE_BUYERS.neutral,
    sales = s.track === 'sales';
  const open = qs.filter(q => q.ok).length,
    mustAsked = B.must.filter(k => s.topics[k] && s.topics[k].asked);
  const rungOf = k => {
    const a = s.topics[k] && s.topics[k].rung,
      b = climb[k];
    return (QE_RANK[b] || 0) > (QE_RANK[a] || 0) ? b : a;
  };
  const depthPts = k => ({ facts: 0, effect: 2, future: 3, tie: 4 })[rungOf(k)] || 0;
  const pains = Object.keys(s.topics).filter(
    k => QE_TOPIC_LABEL[k] && k !== 'general' && (s.topics[k].pain > 0 || s.topics[k].asked)
  );
  const followed = doors.filter(d => d.followed).length;
  const habitN = Object.values(habits).reduce((t, n) => t + n, 0);
  const W = sales
    ? { open: 20, must: 25, depth: 20, doors: 15, recap: 10, habits: 10 }
    : { open: 25, must: 25, depth: 20, doors: 15, recap: 0, habits: 15 };
  const parts = [];
  const add = (key, label, pts, max, why) => {
    if (max) parts.push({ key, label, pts: Math.round(Math.max(0, Math.min(max, pts))), max, why });
  };
  add(
    'open',
    'Open questions',
    qs.length ? (W.open * open) / qs.length : 0,
    W.open,
    qs.length ? `${open} of ${qs.length} questions were open` : 'No questions heard'
  );
  add(
    'must',
    'Must-asks covered',
    (W.must * mustAsked.length) / B.must.length,
    W.must,
    `${mustAsked.length} of ${B.must.length}${
      B.must.length > mustAsked.length
        ? '; not asked: ' +
          B.must
            .filter(k => !mustAsked.includes(k))
            .map(k => QE_DISC_TOPIC[k] || k)
            .join(', ')
        : ''
    }`
  );
  add(
    'depth',
    'Depth (the ladder)',
    (pains.reduce((t, k) => t + depthPts(k), 0) * W.depth) / 12,
    W.depth,
    pains.length
      ? pains
          .map(
            k =>
              `${QE_DISC_TOPIC[k] || k}: ${{ facts: 'facts', effect: 'effect', future: 'future', tie: 'tied back' }[rungOf(k)] || 'opened, not climbed'}`
          )
          .join(', ')
      : 'No pains opened'
  );
  add(
    'doors',
    'Doors followed',
    doors.length ? (W.doors * followed) / doors.length : qs.length ? (W.doors * 2) / 3 : 0,
    W.doors,
    doors.length ? `${followed} of ${doors.length} openings followed with a question` : 'No openings heard'
  );
  if (sales)
    add(
      'recap',
      'Recap and #1 priority',
      (s.summarized ? W.recap / 2 : 0) + (s.priorityAsked ? W.recap / 2 : 0),
      W.recap,
      `${s.summarized ? 'Recapped' : 'No recap'}; ${s.priorityAsked ? 'asked what matters most' : 'did not ask what matters most'}`
    );
  add(
    'habits',
    'Habits',
    W.habits - habitN * 3,
    W.habits,
    habitN
      ? Object.entries(habits)
          .map(([k, n]) => `${QE_HABIT_NAME[k] || k} ×${n}`)
          .join(', ')
      : 'No habit flags'
  );
  const total = parts.reduce((t, p) => t + p.pts, 0);
  const tier = QE_DISC_TIERS.find(t => total >= t[0])[1];
  const best =
    qs
      .filter(q => q.ok && q.yield > 0)
      .sort((a, b) => b.yield - a.yield || (QE_RANK[b.rung] || 0) - (QE_RANK[a.rung] || 0))[0] || null;
  return {
    total,
    max: 100,
    tier,
    parts,
    questions: qs.length,
    open,
    buyer: s.buyer,
    habits,
    must: B.must.map(k => ({ k, asked: mustAsked.includes(k), rung: rungOf(k) || null })),
    best: best ? { text: best.text, at: best.at, ms: best.ms, rung: best.rung, topic: best.topic } : null,
    missed: doors
      .filter(d => !d.followed)
      .slice(0, 3)
      .map(d => ({ at: d.at, ms: d.ms, topic: d.topic, signals: d.signals, ask: d.ask })),
    doors: doors.length,
    followed,
    priority: !!s.priorityAsked,
    summarized: !!s.summarized,
    // the learning loop (upgrade 33): which library questions were asked and what each opened. Ids and counts only.
    uses: qs
      .filter(q => q.lib)
      .map(q => ({ id: q.lib, ok: q.ok, answered: q.answered, doors: q.doors, real: q.real, rung: q.rung || null })),
  };
}
const QE_WHY = {
  vivid_word: 'They used a vivid word',
  number: 'They gave a number',
  person: 'They named someone',
  past_event: 'They told you what happened',
  workaround: 'They told you a workaround',
  self_link: 'They just connected it themselves',
  future_worry: 'They named a worry',
  surface: '"Fine" is a surface answer: dig',
};
/** The next best question for this moment and this buyer. Returns {question, alternates[], rung, topic, stage, why, buyer, how, source} or null. */
function qeNext(s) {
  const a = s.lastAnswer,
    b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral;
  // 1. an objection or pushback just happened
  if (
    a &&
    s.objection &&
    (a.signals.includes('objection') || a.signals.includes('skeptic') || a.signals.includes('wait_plan'))
  ) {
    const r = qeOut(s, qeRank(s, qePool(s, 'objection', s.objection), s.objection), {
      topic: s.objection,
      stage: 'objection',
      why: "They pushed back: ask, don't argue",
    });
    if (r) return r;
  }
  // 2. a buying signal: stop digging, summarize, ask what matters most, ask permission
  if (a && a.signals.includes('buying_signal')) {
    if (!s.summarized && qeSummary(s).items.length >= 2) {
      const sm = qeSummary(s);
      s.lastSuggestion = { id: 'summary.recap', text: sm.text };
      return {
        question: sm.text,
        id: 'summary.recap',
        alternates: [],
        rung: null,
        topic: 'general',
        stage: 'summary',
        why: 'They are ready: recap in their words',
        buyer: s.buyer,
        how: b.how,
        source: 'rules',
      };
    }
    const r = qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
      stage: 'summary',
      why: 'They are ready: confirm what matters most',
    });
    if (r) return r;
  }
  // the recap step: their words back, then what matters most, then permission to move on
  if (s.stage === 'summary') {
    if (!s.summarized && qeSummary(s).items.length) {
      const sm = qeSummary(s);
      s.lastSuggestion = { id: 'summary.recap', text: sm.text };
      return {
        question: sm.text,
        id: 'summary.recap',
        alternates: [],
        rung: null,
        topic: 'general',
        stage: 'summary',
        why: 'Recap in their words',
        buyer: s.buyer,
        how: b.how,
        source: 'rules',
      };
    }
    if (!s.priorityAsked) {
      const pq = qePool(s, 'summary', 'general').find(q => /matters most/.test(q.text));
      if (pq) {
        const r = qeMk(s, pq.id, pq.text, 'Get their #1 priority, in their words', 'summary');
        if (r) return r;
      }
    }
    const r = qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
      stage: 'summary',
      why: 'Ask permission to move on',
    });
    if (r) return r;
  }
  if (s.stage === 'outcome') {
    const r = qeOut(s, qeRank(s, qePool(s, 'outcome', 'general'), qeTopPain(s) || 'general'), {
      stage: 'outcome',
      why: 'Ask what they want',
    });
    if (r) return r;
  }
  // the opening of a sales visit: once they have said why they called, set the upfront agreement
  if (s.stage === 'frame' && s.track === 'sales' && s.contract == null && s.log.some(l => l.who === 'homeowner')) {
    const c = qePool(s, 'frame', 'general').find(q => QE_CONTRACT_RE.test(q.text));
    if (c && !s.asked.includes(c.id)) {
      const r = qeMk(s, c.id, c.text, 'Set the upfront agreement: right company, right solution, fair price', 'frame');
      if (r) return r;
    }
  }
  if (s.stage === 'present') {
    const r = qePresentNext(s);
    if (r) return r;
  }
  if (s.stage === 'commit' && s.track === 'sales') {
    const r = qeCommitNext(s);
    if (r) return r;
  }
  if (s.stage === 'followup') {
    const r = qeFollowupNext(s);
    if (r) return r;
  }
  // stages that are not discovery use their own pool
  if (['frame', 'inspect', 'reframe', 'present', 'commit', 'turnover', 'followup', 'qualify'].includes(s.stage)) {
    if (s.stage === 'qualify' && s.track === 'tech') return null;
    const r = qeOut(s, qeRank(s, qePool(s, s.stage, null), (a && a.topic) || 'general'), {
      stage: s.stage,
      why: 'Next question for this step',
    });
    if (r) return r;
  }
  // permission first for the buyers who need it
  if (b.permission && !s.permissionAsked && ['uncover', 'situation'].includes(s.stage) && !s.asked.length) {
    const text = QE_PERMISSION[s.buyer] || QE_PERMISSION.any;
    s.lastSuggestion = { id: 'permission', text };
    return {
      question: text,
      id: 'permission',
      alternates: [],
      rung: null,
      topic: 'general',
      stage: 'frame',
      why: `${b.name}: ask permission before you start`,
      buyer: s.buyer,
      how: b.how,
      source: 'rules',
    };
  }
  // 2b. a surface answer: dig on the same topic
  if (a && a.signals.includes('surface')) {
    const r = qeOut(s, qeRank(s, qePool(s, 'uncover', null, 'facts'), a.topic), {
      rung: 'facts',
      topic: a.topic,
      stage: 'uncover',
      why: QE_WHY.surface,
    });
    if (r) return r;
  }
  // 3. the last answer opened a door: climb that topic
  if (a && a.signals.some(x => QE_DOORS.includes(x)) && a.topic) {
    const sig = a.signals.find(x => QE_WHY[x]);
    const T = qeTopic(s, a.topic);
    const top = qeTopPain(s);
    const limit = a.topic === top ? 'tie' : b.climb; // every buyer climbs their top pain; Ready and Disengaged buyers stop sooner elsewhere
    if ((QE_RANK[T.rung] || 0) < QE_RANK[limit]) {
      const r = qeClimb(s, a.topic, QE_WHY[sig] || 'Climb the ladder');
      if (r) return r;
    }
  }
  // 4. an open ladder on a stated pain
  const order = Object.keys(s.topics)
    .filter(k => k !== 'general' && s.topics[k].pain > 0)
    .sort((x, y) => s.topics[y].pain - s.topics[x].pain);
  for (const k of order) {
    const T = s.topics[k];
    const top = k === order[0];
    const limit = top ? 'future' : b.climb;
    if ((QE_RANK[T.rung] || 0) < QE_RANK[limit]) {
      const r = qeClimb(s, k, 'Back to a pain they named');
      if (r) {
        r.backTo = true;
        return r;
      }
    }
  }
  // 5. an unasked must-ask (this buyer's set)
  for (const k of b.must)
    if (!qeTopic(s, k).asked && !s.asked.includes('must.' + k)) return qeMust(s, k, 'Must-ask: ' + QE_TOPIC_LABEL[k]);
  // 6. desired outcome, then the recap, then what matters most
  if (!s.asked.some(id => /^outcome\./.test(id))) {
    const r = qeOut(s, qeRank(s, qePool(s, 'outcome', 'general'), qeTopPain(s) || 'general'), {
      stage: 'outcome',
      why: 'Discovery is covered: ask what they want',
    });
    if (r) return r;
  }
  if (!s.summarized && qeSummary(s).items.length) {
    const sm = qeSummary(s);
    s.lastSuggestion = { id: 'summary.recap', text: sm.text };
    return {
      question: sm.text,
      id: 'summary.recap',
      alternates: [],
      rung: null,
      topic: 'general',
      stage: 'summary',
      why: 'Recap in their words',
      buyer: s.buyer,
      how: b.how,
      source: 'rules',
    };
  }
  if (!s.priorityAsked)
    return qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
      stage: 'summary',
      why: 'Get their number one priority',
    });
  return qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
    stage: 'summary',
    why: 'Ask permission to move on',
  });
}
/** The recap in their words, by pain: "So you mentioned …, … and …. Did I get that right?" */
function qeSummary(s) {
  const keys = Object.keys(s.topics)
    .filter(k => k !== 'general' && s.topics[k].quotes.length)
    .sort((x, y) => s.topics[y].pain - s.topics[x].pain)
    .slice(0, 3);
  const items = keys.map(k => {
    const q = qeBestQuote(s, k);
    return { topic: k, text: q ? q.text.replace(/[.!?]+$/, '') : QE_TOPIC_LABEL[k] };
  });
  const list =
    items.length > 1
      ? items
          .slice(0, -1)
          .map(i => `"${i.text}"`)
          .join(', ') + ` and "${items[items.length - 1].text}"`
      : items.length
        ? `"${items[0].text}"`
        : '';
  const text =
    s.buyer === 'driver' || s.buyer === 'ready'
      ? `So: ${list}. Is that right?`
      : `So you mentioned ${list}. Did I get that right?`;
  return { text, items, follow: 'Of those, which matters most to you?' };
}
/* ---- practice: scenario cards, a scripted homeowner, and the practice score ----
   The AI homeowner (functions/questions, action=practice) plays these cards. The scripted homeowner below plays them
   in the demo, when the company has outside AI off, and as the fallback when the AI is slow or fails. Both follow the
   same rules: answer only what was asked; a closed or leading question gets a short answer; a stacked question gets an
   answer to the last part only; the hidden fact comes out only when a question finds it; warm up when the rep is
   curious, cool down when they push. Each card has a buyer type; the rep can practice any card as any buyer type.
   Script rows per topic: s = short (closed or leading question), f = facts, e = effect, u = future. */
const QE_SCENARIOS = {
  A: {
    key: 'A',
    title: '"It\'s fine"',
    buyer: 'analytical',
    track: 'both',
    age: 14,
    mood: 'neutral',
    brief:
      'System is 14 years old. Two repairs in the last two years, about $900 total (a capacitor two summers ago, the fan motor last year). You think it is fine because it still runs. You give precise facts when asked precise questions.',
    hidden: {
      fact: 'Two repairs in two years, about $900',
      find: 'a question about repairs, service or what has been spent',
      re: /repair|fixed|worked on|servic|spent|put into|last (time|tech)|hiccup|wish it wasn/i,
      say: 'Oh, actually, yes. A capacitor two summers ago, and then something with the fan motor last year. About $900 between the two.',
    },
    script: {
      system: {
        s: "It's fine. It still runs, so no complaints really.",
        f: "It runs. It's 14 years old. It does seem to run longer in the afternoons than it used to.",
        e: "It's fine for us, honestly. I just watch the bill.",
        u: "Probably more of the same. It's 14 years old, so who knows.",
      },
      repairs: {
        s: 'Yeah, a couple.',
        f: 'A capacitor two summers ago and the fan motor last year. About $900 between the two.',
        e: 'Not great. I keep thinking each fix is the last one, and then something else goes.',
        u: "Another few hundred a year, and then one day it just dies in July. That's what worries me, honestly.",
      },
      bills: {
        s: "They're fine.",
        f: 'July went from about $280 a few years ago to $340 this year.',
        e: "It's sixty bucks a month I'd rather keep.",
        u: "Higher again, I'd guess.",
      },
      comfort: {
        s: "It's fine.",
        f: 'The upstairs runs about two degrees warmer by late afternoon.',
        e: 'Not a big deal. We spend evenings downstairs.',
        u: 'Same as now, I suppose.',
      },
      dust: {
        s: 'Normal, I think.',
        f: "About a week after I dust it's back.",
        e: "It's just cleaning.",
        u: 'Same as now.',
      },
      household: {
        s: 'Just us.',
        f: 'My wife and me. We both work days.',
        e: 'We handle the heat fine.',
        u: 'Same as now.',
      },
    },
  },
  B: {
    key: 'B',
    title: 'The hot bedroom',
    buyer: 'socializer',
    track: 'both',
    age: 11,
    mood: 'neutral',
    brief:
      'System is 11 years old. Your daughter\'s upstairs room is 5 to 6 degrees warmer than downstairs by late afternoon. You assume that is "just how the house is". You like to tell stories and talk about your family.',
    hidden: {
      fact: 'Your daughter sleeps on the couch half the summer and has exams next year',
      find: 'a question about how the hot room affects her',
      re: /(affect|hardest|like for|sleep|study|how does).*(her|daughter|she)|(her|daughter).*(affect|sleep|study)/i,
      say: "She hates it. She ends up sleeping on the couch half the summer, and she can't study up there after school. She has big exams next year.",
    },
    script: {
      system: {
        s: 'Pretty good!',
        f: 'Eh, it was fine. The upstairs gets a little warm though.',
        e: "Everyone just piles downstairs in the evening, it's kind of a running joke.",
        u: "Probably the same. It's just how the house is, I think.",
      },
      comfort: {
        s: 'A little, yeah.',
        f: "Mostly my daughter's room. By late afternoon it's probably five or six degrees warmer than downstairs. It's like an oven up there.",
        e: 'She hates it. She ends up sleeping on the couch half the summer.',
        u: "Honestly, more of the same, probably worse. She's got exams next year and I don't want her on the couch again.",
      },
      dust: { s: 'Not really.', f: "Normal, I'd say. I dust on the weekend.", e: "It's fine.", u: 'Same as now.' },
      bills: {
        s: "They're okay.",
        f: 'July was around $320, which I guess is normal for Arizona?',
        e: "We don't love it, but everyone's are high.",
        u: 'About the same.',
      },
      household: {
        s: 'Four of us.',
        f: "Me, my husband and our two kids. My daughter's room is the one upstairs.",
        e: 'My daughter gets the worst of it, for sure.',
        u: 'Same thing again next summer.',
      },
      repairs: {
        s: 'Not really.',
        f: 'Nothing big. One service call a couple years ago.',
        e: "It's been okay.",
        u: 'No idea.',
      },
    },
  },
  C: {
    key: 'C',
    title: 'The tune-up skeptic',
    buyer: 'disengaged',
    track: 'tech',
    age: 16,
    mood: 'guarded',
    brief:
      'You bought a cheap tune-up and expect an upsell. System is 16 years old. It makes a clunk then a hum when it starts, and there is a new rattle this year. Your wife hates the noise, especially at night. You warm up if the tech is curious, not pushy.',
    hidden: {
      fact: 'A new rattle this year, on top of the clunk and hum',
      find: 'a curious question about what it does or sounds like',
      re: /nois|sound|loud|wish it wasn|doing that|hear|clunk|rattl/i,
      say: "Honestly? It's loud. A clunk, then a hum. And there's a new rattle this year that wasn't there before.",
    },
    script: {
      system: {
        s: "It works. I just bought the tune-up deal. I'm not looking to buy anything.",
        f: "It works. It's 16 years old, so I figure the noise is just what it does now.",
        e: 'It wakes me up at night sometimes. My wife hates it.',
        u: "Louder, I guess. I'm starting to wonder if something's about to go.",
      },
      noise: {
        s: 'Kind of.',
        f: 'A clunk when it kicks on, then a hum. And a new rattle the last year or so.',
        e: 'It wakes me up at night, and we turn the TV up every time it kicks on. My wife hates it.',
        u: 'Probably the same noise, only worse, and maybe it quits in the middle of July.',
      },
      dust: {
        s: 'Not really.',
        f: "Huh. Actually my wife says she dusts the bedroom and a couple of days later it's back.",
        e: "She's sneezing more and cleaning more, and she gives me that look.",
        u: 'More dust, more sneezing.',
      },
      bills: {
        s: "They're high, but it's Arizona.",
        f: 'July was about $380. It used to be under $300.',
        e: "That's eighty bucks a month more, for a system that's louder than it used to be.",
        u: 'Bills keep climbing, I guess.',
      },
      comfort: { s: "It's fine.", f: 'It keeps up, mostly.', e: "We're fine.", u: 'Same.' },
      household: {
        s: 'Me and my wife.',
        f: 'Just me and my wife.',
        e: "She's the one who notices everything.",
        u: 'Same.',
      },
      repairs: { s: 'Nope.', f: 'Nothing big that I know of.', e: "It's been okay.", u: 'No idea.' },
    },
  },
  D: {
    key: 'D',
    title: 'The dust',
    buyer: 'relater',
    track: 'both',
    age: 9,
    mood: 'neutral',
    brief:
      'System is 9 years old. Dust comes back within days of cleaning. Your husband sneezes most mornings and your youngest gets stuffy in summer. You have not connected any of it to the system. You are warm, careful and talk about each person in the house.',
    hidden: {
      fact: 'Your husband sneezes every morning and your youngest is stuffy all summer',
      find: 'a question about who in the house is affected',
      re: /who|anyone|everyone|family|husband|kids?|sleep|breath|morning|affect/i,
      say: 'Well, my husband sneezes most mornings, and our youngest gets stuffy all summer. We just thought it was seasonal.',
    },
    script: {
      system: {
        s: 'Pretty good, I think.',
        f: 'It kept up most days, though it seemed to run pretty much nonstop in July.',
        e: "It's okay. I just want everyone comfortable.",
        u: 'Probably the same.',
      },
      dust: {
        s: 'Some, yes.',
        f: "A lot, honestly. I dust on Saturday and by Wednesday there's a film on everything.",
        e: "It's exhausting. It feels like I'm cleaning just to stay even.",
        u: "Me chasing dust, him sneezing every morning, our little one stuffy all summer. I hadn't thought about it being the AC.",
      },
      comfort: {
        s: 'Not really.',
        f: 'The house is pretty even, maybe the back room is a bit warm.',
        e: "It's fine.",
        u: 'Same as now.',
      },
      bills: { s: "They're okay.", f: 'Around $300 in July.', e: 'We manage.', u: 'Same, I think.' },
      household: {
        s: 'Four of us.',
        f: 'My husband, our two kids and me.',
        e: 'My husband sneezes most mornings, and our youngest gets stuffy a lot.',
        u: 'More of the same, I suppose. I worry about the kids.',
      },
      repairs: {
        s: 'No.',
        f: 'Nothing major. I change the filter when I remember.',
        e: "It's been fine.",
        u: 'No idea.',
      },
    },
  },
  E: {
    key: 'E',
    title: 'The newer system',
    buyer: 'ready',
    track: 'both',
    age: 4,
    mood: 'neutral',
    brief:
      'System is 4 years old and runs great. No maintenance plan. You worry about protecting the warranty, but only say so if asked about the future or protecting it. Your home office in the back bedroom runs 4 to 5 degrees warm in the afternoon. You know what you want and like short, clear questions.',
    hidden: {
      fact: 'You worry about losing the warranty without maintenance',
      find: 'a question about protecting the system or the future',
      re: /protect|warranty|future|plan|keep it|last|maintain|maintenance/i,
      say: "Honestly, I worry about the warranty. I've been meaning to look into a maintenance plan, and I don't want to mess it up.",
    },
    script: {
      system: {
        s: 'Great, actually.',
        f: "Great. We put it in about four years ago and it's been running perfectly.",
        e: 'It does its job.',
        u: "Should be fine, it's new.",
      },
      comfort: {
        s: 'Pretty much.',
        f: "The back bedroom, our office. By three it's stuffy, maybe four or five degrees warmer than the rest of the house.",
        e: "I'm sweaty on Zoom calls, and I get less done after lunch. I turn it down to 72 and then the rest of the house freezes.",
        u: "Same thing. Me sweating through calls and a big power bill. I'd love to fix that office.",
      },
      bills: {
        s: "Higher than I'd like.",
        f: 'Around $350 in July, and I know part of that is me cranking it down for the office.',
        e: "It's money I'm spending on one room.",
        u: 'More of the same.',
      },
      dust: {
        s: 'Not too bad.',
        f: 'A little on the furniture after a week or so. Pretty normal, I think.',
        e: "It's fine.",
        u: 'Same.',
      },
      household: {
        s: 'Two of us.',
        f: 'My wife and me. I work from home nine to five.',
        e: "I'm the one who feels it in the office.",
        u: 'Same.',
      },
      repairs: { s: 'None.', f: "No repairs. It's four years old.", e: 'None.', u: 'Hopefully none.' },
    },
  },
  F: {
    key: 'F',
    title: 'Run it till it dies',
    buyer: 'driver',
    track: 'both',
    age: 18,
    mood: 'guarded',
    brief:
      'System is 18 years old. Your plan is to run it into the ground. Your 82-year-old mother lives with you and struggles in the heat; the last outage two days in 115 degrees ended with her at urgent care. You only share that if asked who lives there or who would struggle. You are short and direct.',
    hidden: {
      fact: 'Your 82-year-old mother lives with you and ended up at urgent care in the last outage',
      find: 'a question about who lives there or who would struggle in the heat',
      re: /who (lives|else|is home|in the house|would|has)|anyone .*(heat|struggle|hard)|hardest|struggle/i,
      say: "Well... my mom lives with us. She's 82, and the heat really gets to her. Last time it went out she ended up at urgent care.",
    },
    script: {
      system: {
        s: 'It works.',
        f: "It's an old one, but it got us through. I figure I'll just run it till it dies.",
        e: "For me? I'd manage. I can tough it out a few days.",
        u: 'Call somebody, I guess. Get it fixed or get a new one.',
      },
      household: {
        s: 'Three of us.',
        f: 'Me, my wife, and my mom lives with us.',
        e: 'It was awful. Took two days to get someone out. She got dizzy and confused and we took her to urgent care.',
        u: "Same thing, or worse. She's older now. Maybe I need to look at this before it breaks.",
      },
      dust: {
        s: 'Some.',
        f: "More than I'd like. The vents have that gray fuzz around them.",
        e: "It's annoying. I'm dusting all the time.",
        u: 'More coughing, more dusting.',
      },
      bills: {
        s: 'Not great.',
        f: 'July was close to $450. It keeps creeping up.',
        e: 'We cut back on eating out.',
        u: "Bills keep going up and I'm still waiting for the thing to die.",
      },
      comfort: {
        s: 'It keeps up.',
        f: 'It keeps up, mostly. The back bedroom gets warm.',
        e: 'We get by.',
        u: 'Same.',
      },
      repairs: {
        s: 'A few.',
        f: 'A couple of small ones. Nothing big.',
        e: 'It adds up.',
        u: 'More of them, probably.',
      },
    },
  },
};
const QE_MOODS = ['guarded', 'neutral', 'warming', 'open'];
/** The scripted homeowner's answer to the rep's line, for a card and this practice state (does not change the state). */
function qeScriptAnswer(card, repText, s) {
  const t = String(repText || '').trim(),
    c = QE_SCENARIOS[(card && card.key) || card] || QE_SCENARIOS.A;
  const flags = qeReviewRep(s && s.lastAnswer, t, s || {}).map(f => f.type);
  const q = flags.includes('stacked') // a stacked question: they answer the last part
    ? t
        .split('?')
        .map(x => x.trim())
        .filter(Boolean)
        .pop() || t
    : t;
  const mood = (s && s.practice && s.practice.mood) || c.mood || 'neutral';
  const revealed = !!(s && s.practice && s.practice.hidden);
  if (!/\?/.test(t) && !/^tell me more/i.test(t))
    return { answer: mood === 'guarded' ? 'Okay.' : 'Mm-hm.', revealed_hidden: false, mood };
  if (/okay if|ok if|would you (still )?(want|like)|can i (show|ask)|let you know/i.test(q) && !c.hidden.re.test(q))
    return {
      answer: mood === 'guarded' ? "...Sure, I guess. As long as it's not a sales pitch." : 'Sure, go ahead.',
      revealed_hidden: false,
      mood: QE_MOODS[Math.min(3, QE_MOODS.indexOf(mood) + 1)],
    };
  if (!revealed && c.hidden.re.test(q) && !flags.includes('closed') && !flags.includes('leading'))
    return { answer: c.hidden.say, revealed_hidden: true, mood: QE_MOODS[Math.min(3, QE_MOODS.indexOf(mood) + 1)] };
  const lib = qeMatchLibrary(q, s || { month: null });
  const topics = qeTopicsOf(q);
  const prevTopic = s && s.lastAnswer && s.lastAnswer.topic;
  const topic =
    (lib && lib.must && lib.topic) ||
    (lib && c.script[lib.topic] && lib.topic) ||
    topics.find(k => c.script[k]) ||
    (prevTopic && c.script[prevTopic] ? prevTopic : null) ||
    'system';
  const row = c.script[topic] || c.script.system;
  if (flags.includes('closed') || flags.includes('leading'))
    return { answer: row.s, revealed_hidden: false, mood: mood === 'open' ? 'warming' : mood };
  if (mood === 'guarded') return { answer: row.s, revealed_hidden: false, mood: 'neutral' };
  const rung = (lib && lib.rung) || qeRungOf(q);
  const T = s && s.topics && s.topics[topic];
  const ans =
    rung === 'future' || rung === 'tie' ? row.u : rung === 'effect' ? row.e : T && T.opened && !rung ? row.e : row.f;
  return { answer: ans, revealed_hidden: false, mood: QE_MOODS[Math.min(3, QE_MOODS.indexOf(mood) + 1)] };
}
/** Does this rep question find the card's hidden fact? (The AI's claim is checked against the same rule.) */
function qeFindsHidden(card, repText) {
  const c = QE_SCENARIOS[(card && card.key) || card];
  return !!(c && c.hidden.re.test(String(repText || '')));
}
/** The practice score, 100 points, from the engine state after a practice run. */
function qePracticeScore(s) {
  const b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral,
    reps = s.log.filter(l => l.who === 'rep'),
    qs = reps.filter(l => /\?/.test(l.text) || /^tell me more/i.test(l.text));
  const count = k => reps.reduce((n, l) => n + l.flags.filter(f => f === k).length, 0);
  const lines = [];
  const L = (key, label, pts, max, why) =>
    lines.push({ key, label, pts: Math.max(0, Math.min(max, Math.round(pts))), max, why });
  const must = b.must.filter(k => s.topics[k] && s.topics[k].asked);
  L(
    'must',
    'Must-asks for this buyer',
    (25 * must.length) / b.must.length,
    25,
    `${must.length} of ${b.must.length} asked` +
      (must.length < b.must.length
        ? ': missed ' +
          b.must
            .filter(k => !must.includes(k))
            .map(k => QE_TOPIC_LABEL[k])
            .join(', ')
        : '')
  );
  const top = qeTopPain(s),
    T = top && s.topics[top],
    tr = T ? QE_RANK[T.rung] || 0 : 0;
  const others = Object.keys(s.topics).filter(
    k => k !== top && k !== 'general' && (QE_RANK[s.topics[k].rung] || 0) >= QE_RANK.effect
  ).length;
  L(
    'ladder',
    'Dug three deep',
    (tr >= 3 ? 15 : tr === 2 ? 10 : tr === 1 ? 5 : 0) + Math.min(10, others * 5),
    25,
    top
      ? `Top pain (${QE_TOPIC_LABEL[top] || top}) reached ${T.rung || 'no rung'}; ${others} other ladder${others === 1 ? '' : 's'} past facts`
      : 'No pain uncovered yet'
  );
  const bad = qs.filter(l => l.flags.includes('closed') || l.flags.includes('leading')).length;
  L(
    'open',
    'Open, neutral questions',
    qs.length ? (20 * (qs.length - bad)) / qs.length : 0,
    20,
    `${qs.length - bad} of ${qs.length} questions open and neutral`
  );
  const one = count('stacked') + count('trailing_or');
  L(
    'one',
    'One question, then stop',
    10 - 5 * one,
    10,
    one ? `${one} stacked or trailing "or"` : 'Every question stood alone'
  );
  const cur = count('move_on') + count('telling') + count('skipped_rung');
  L(
    'curious',
    'Stayed curious',
    10 - 5 * cur,
    10,
    cur
      ? `${count('move_on')} move-on, ${count('telling')} telling, ${count('skipped_rung')} skipped rung`
      : 'No move-ons or telling'
  );
  const hid = !!(s.practice && s.practice.hidden);
  L('hidden', 'Found the hidden fact', hid ? 10 : 0, 10, hid ? 'Found it' : 'Not found');
  const total = lines.reduce((n, l) => n + l.pts, 0);
  const kinds = ['closed', 'leading', 'stacked', 'trailing_or', 'move_on', 'telling', 'skipped_rung'];
  const habits = kinds
    .map(k => ({ type: k, count: count(k), fix: QE_FIX[k] }))
    .filter(h => h.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2);
  return { total, lines, habits, questions: qs.length, hidden: hid, buyer: s.buyer };
}
/* @server-rules:end questions */

if (typeof window !== 'undefined')
  window.Questions = {
    QE_LIBRARY,
    QE_MUSTASKS,
    QE_BUYERS,
    QE_STAGES,
    buyerKey: qeBuyerKey,
    tagAnswer: qeTagAnswer,
    newState: qeNewState,
    setBuyer: qeSetBuyer,
    update: qeUpdate,
    checkQuestion: qeCheckQuestion,
    reviewRep: qeReviewRep,
    next: qeNext,
    summary: qeSummary,
    QE_SCENARIOS,
    scriptAnswer: qeScriptAnswer,
    findsHidden: qeFindsHidden,
    practiceScore: qePracticeScore,
    brief: qeBrief,
    setEarlier: qeSetEarlier,
    bestQuote: qeBestQuote,
    discoveryScore: qeDiscoveryScore,
    HABIT_FIX: QE_FIX,
    HABIT_NAME: QE_HABIT_NAME,
    applyYield: qeApplyYield,
    yieldOf: qeYieldOf,
    yieldBonus: qeYieldBonus,
    applyLibrary: qeApplyLibrary,
    libCheck: qeLibCheck,
    library: qeLib,
    QE_LIB_TOPICS,
  };
