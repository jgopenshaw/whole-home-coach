/* Whole-Home Coach Question Engine: the library: stages, buyer types, the built-in questions, the must-asks
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded before js/questions.js, which uses it. Pure: no DOM, no network. */
/* @server-rules:begin questions-library */
const QE_RUNGS = ['facts', 'effect', 'future', 'fix'];
const QE_RANK = { facts: 1, effect: 2, future: 3, fix: 4 };
/** The top rung was called "tie" before 0.43.0: saved visits, scores and company questions may still say so. */
const qeRung = r => (r === 'tie' ? 'fix' : r);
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
  hot_water: 'hot water',
  water_quality: 'water quality',
  electrical: 'electrical',
  plumbing: 'plumbing',
  insulation: 'insulation',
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
    name: 'Get to the point',
    prefer: ['results', 'short'],
    maxWords: 12,
    permission: false,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Short and results-first: what it costs them, what it fixes. No small talk, no stacked detail.',
  },
  socializer: {
    key: 'socializer',
    name: 'Paint the picture',
    prefer: ['people', 'story'],
    maxWords: 20,
    permission: false,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Warm and about people and moments: invite the story, then steer back with a question.',
  },
  relater: {
    key: 'relater',
    name: 'Step by step',
    prefer: ['people', 'gentle'],
    maxWords: 20,
    permission: true,
    climb: 'future',
    must: QE_MUSTASK_KEYS,
    how: 'Gentle and unhurried: ask permission, ask about each person, leave room to answer.',
  },
  analytical: {
    key: 'analytical',
    name: 'Show the work',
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
/** Buyer key from a label or the visit data ("Get to the point", "Ready buyer", {f_bstyle:'Step by step'}), or 'neutral'.
    Visits saved before the plain labels hold an older one-word name, which is the same word as the key. */
function qeBuyerKey(v) {
  if (v && typeof v === 'object') v = v.f_bstyle || v.style || v.key || '';
  const s = String(v || '')
    .trim()
    .toLowerCase();
  if (QE_BUYERS[s]) return s;
  const named = Object.keys(QE_BUYERS).find(k => QE_BUYERS[k].name.toLowerCase() === s);
  if (named) return named;
  const k = s.split(/\s+/)[0];
  return QE_BUYERS[k] ? k : 'neutral';
}
/** The label people see for a recorded buyer type (maps an older saved name to today's label). */
function qeBuyerLabel(v) {
  const k = qeBuyerKey(v);
  return k === 'neutral' ? String(v || '') : QE_BUYERS[k].name;
}

/* ---- the library ----
   Each group: stage, topic, rung, track ('sales' | 'tech' | 'both'), then rows of
   [text, tags, fit]. tags: results, people, numbers, facts, gentle, story, short, confirm, curious.
   fit: buyer keys this wording suits best (empty = any). Slots: {season} {quote} {person} {number}.
   idRung: the rung in the ids, when a rung was renamed (ids never change: the learning loop and hidden lists use them). */
function qeGroup(stage, topic, rung, track, rows, idRung) {
  return rows.map((r, i) => ({
    id: `${stage}.${topic}.${idRung || rung || '-'}.${track === 'both' ? '' : track[0]}${i + 1}`,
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
  // ladder rung 4: fix, what solving it would mean to them. The first is a future question, kept here for its id.
  qeGroup(
    'ladder',
    'any',
    'fix',
    'both',
    [
      ['You said "{quote}". If nothing changes, what does next July look like?', ['story']],
      ['What would it mean for {person} if this were solved?', ['people'], ['relater', 'socializer']],
      ['You said "{quote}". What would fixing that be worth to you?', ['results'], ['driver', 'ready', 'analytical']],
    ],
    'tie'
  ).map((q, i) => (i ? q : Object.assign(q, { rung: 'future' }))),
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

/* @server-rules:end questions-library */
