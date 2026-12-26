/* =========================================================
   Whole-Home Coach sales rep track (shared: identical in both apps)
   ---------------------------------------------------------
   1. salesSeed(): the built-in 8-step consultative in-home sales
      process, a template of its own, separate from the technician
      diagnostic workflows.
   2. Live coach triggers: rules on each step that watch the live
      transcript (words heard, rep talk ratio, leaving a step with
      items open) and produce a prompt for the rep. evalTriggers()
      is pure, so the console runs it on every phone's transcript
      and the phone runs it for its own score.
   3. salesScore(): the 100-point in-home sales call scorecard,
      scored from the checklist, the transcript and the triggers
      that fired. The pod leader can change any line in the console.
   ========================================================= */
const ST_SALES = 'Job › Sales checklist (mock)';
function task(id, label, help, o = {}) {
  return Object.assign({ id, type: 'task', label, help: help || '', required: true, st: ST_SALES }, o);
}
const PRICE_WORDS = [
  'price',
  'cost',
  'costs',
  'dollars',
  '$',
  'per month',
  'a month',
  'financing',
  'finance',
  'payment',
  'seer',
  'tonnage',
  'warranty',
  'discount',
  'special',
  'promotion',
  'rebate',
  'model number',
  'brand',
];
/* trig() lives in psychology.js, which loads first so every built-in process can use it while seeding. */

function salesSeed() {
  const steps = [
    {
      id: 'ss_warm',
      key: 'warmup',
      title: 'Warm-up and pre-frame',
      time: 'First 5–10 min',
      goal: 'Earn trust before anything else: a calm, unhurried welcome, real rapport, respect for the home, every financial decision-maker accounted for, and a transparent agenda before any talk of equipment or price.',
      coach:
        "Agenda to say out loud: \"First I'd like to learn your goals, then do a thorough check of the home and system, walk you through a few tailored options, and we'll decide together if there's a fit today.\"",
      fields: [
        task('k_greet', 'Greet warmly at the door with eye contact, calm presence and zero rush, without pitching'),
        task('k_rapport', 'Build authentic rapport from visible home cues and treat the home with respect'),
        task('k_dm', 'Confirm all financial decision-makers are present or accounted for'),
        task(
          'k_agenda',
          'Set a transparent agenda: learn their goals, thorough home and system check, tailored options, decide together if there is a fit today'
        ),
        psyItem('k_psy_permission', 'permission', 'Ask permission to start and say "no" is a fine answer'),
        {
          id: 'f_dm',
          type: 'pick',
          label: 'Decision-makers',
          options: ['All present', 'One joining by phone', 'One missing: set a joint time'],
          required: true,
          st: 'Job › Custom field (mock)',
          demo: 'One joining by phone',
        },
      ],
      triggers: [
        trig('t_price_early', {
          label: 'Rep jumps into pricing or specs in the first 5 minutes',
          who: 'rep',
          phrases: PRICE_WORDS.slice(),
          withinMin: 5,
          unlessDone: ['k_agenda', 'k_dm'],
          prompt: 'Earn trust first. Set the agenda and confirm who makes the decision before any price or specs.',
        }),
        trig('t_partner_missing', {
          label: 'Homeowner mentions a missing partner or spouse',
          who: 'homeowner',
          phrases: ['wife', 'husband', 'spouse', 'partner', 'fiance'],
          also: [
            'not here',
            "isn't here",
            'not home',
            'at work',
            'out of town',
            "can't make",
            "couldn't make",
            "won't be",
            'traveling',
            'working late',
            'later tonight',
            'away',
          ],
          prompt:
            "Don't shortcut the decision group. Clarify when they can join (phone or video) before you quote anything.",
        }),
        psyTriggers.replaceEarly(),
        ...psyTriggers.guards(),
      ],
    },
    ...(window.BUYER ? [BUYER.step()] : []), // know your buyer: right after the opening (buyer.js)
    {
      id: 'ss_disc',
      key: 'discovery',
      title: 'Deep discovery and pain uncovering',
      time: '15–20 min',
      goal: 'Take the time to learn what they want to solve beyond price: comfort, health and bill pain, recurring repairs, how long they will stay, and what is driving the decision emotionally.',
      coach:
        'Ask, then let them finish. Follow every answer with one more "why" or "how long". "What would you change about how your home feels?" Write their words, not yours.',
      fields: [
        task('k_open', 'Ask open-ended lifestyle and priority questions beyond price'),
        task(
          'k_probe',
          'Thoroughly probe comfort, health and bill pain (hot/cold spots, humidity, air quality, noise, recurring repairs)'
        ),
        task('k_stay', 'Ask how long they plan to stay in the home'),
        task(
          'k_emotion',
          'Capture emotional drivers (peace of mind, sleep, protecting family and pets, avoiding peak-weather breakdowns)'
        ),
        psyItem('k_psy_implication', 'implication', 'Ask an implication question: what does the problem lead to?'),
        psyItem('k_psy_priority', 'priority', 'Get their number one priority in their own words'),
        {
          id: 'f_pains',
          type: 'multi',
          label: 'Pain points heard',
          options: [
            'Hot / cold spots',
            'Humidity',
            'Indoor air quality',
            'Noise',
            'High bills',
            'Recurring repairs',
            'Safety',
          ],
          required: true,
          st: 'Job › Tags',
          demo: ['Hot / cold spots', 'High bills', 'Noise'],
        },
        {
          id: 'f_stay',
          type: 'pick',
          label: 'Plan to stay in the home',
          options: ['Under 2 yrs', '2 to 5 yrs', '5+ yrs'],
          st: 'Customer › Custom field (mock)',
          demo: '5+ yrs',
        },
        {
          id: 'f_drivers',
          type: 'longtext',
          label: 'Emotional drivers (their words)',
          st: 'Job › Summary',
          demo: 'Tom works from home upstairs and "can\'t think" in the heat. Karen wants peace of mind with the kids and the dog in summer.',
        },
      ],
      triggers: [
        trig('t_talk', {
          kind: 'talk',
          label: 'Rep talks more than half the time or rushes discovery',
          scope: 'step',
          threshold: 50,
          minWords: 60,
          prompt: 'Don\'t rush past discovery. Ask a follow-up "why" or "how long" question and let them finish.',
        }),
        trig('t_shallow', {
          kind: 'shallow',
          label: 'Rep accepts a surface-level answer without probing deeper',
          scope: 'step',
          maxWords: 6,
          prompt:
            '"{quote}" is a surface answer. Dig one level deeper: how does it affect their day, their sleep or their monthly cost?',
        }),
        trig('t_pain', {
          label: 'Homeowner shares a comfort, health, bill or noise issue',
          who: 'homeowner',
          phrases: [
            'hot',
            'cold',
            'too warm',
            'freezing',
            'humid',
            'sticky',
            'muggy',
            'dust',
            'allerg',
            'stuffy',
            'noise',
            'noisy',
            'loud',
            'rattl',
            'bill',
            'utility',
            'uneven',
            "can't sleep",
            'broke down',
            'repair',
          ],
          repeat: true,
          prompt: 'Pain point heard: "{phrase}". Tag it for the summary and the options.',
        }),
        psyTriggers.worry(),
      ],
    },
    {
      id: 'ss_audit',
      key: 'audit',
      title: 'Interactive home and system audit',
      time: '15–20 min',
      goal: 'A thorough, unhurried inspection done together: equipment condition and age, ductwork and airflow, comfort and efficiency, with physical proof for every finding and each one tied back to a pain point from discovery.',
      coach:
        'No shortcuts and no guesswork: let them see the dirty coil, the undersized return, the reading on the meter, the worn part. Then say what it means for them in plain words.',
      fields: [
        task('k_invite', 'Invite the homeowner along when safe and practical'),
        task(
          'k_inspect',
          'Thorough, unhurried inspection: equipment condition, age, ductwork and airflow, comfort and efficiency'
        ),
        task('k_evidence', 'Show physical proof (photos, readings, worn components), no guesswork or jargon shortcuts'),
        task('k_tie', 'Connect every finding back to a pain point from discovery'),
        psyItem('k_psy_goodnews', 'goodnews', 'Share the good news: what is working well'),
        { id: 'f_age', type: 'reading', label: 'System age', unit: 'yrs', st: 'Equipment › Install year', demo: 14 },
        {
          id: 'f_findings',
          type: 'longtext',
          label: 'Key findings in plain language',
          st: 'Job › Summary',
          demo: "Return is undersized for the upstairs, so it can't pull the heat out. 14-year-old system, coil packed with cottonwood.",
        },
        { id: 'f_photos', type: 'photo', label: 'Evidence photos', st: 'Job › Attachments', demo: 3 },
      ],
      triggers: [
        trig('t_rush_audit', {
          label: 'Rep rushes from the audit straight to options',
          who: 'rep',
          scope: 'step',
          phrases: [
            'options',
            'price',
            'pricing',
            'cost you',
            'quote',
            'what it would run',
            'let me show you what',
            'numbers',
          ],
          unlessDone: ['k_inspect', 'k_evidence'],
          prompt:
            "Don't cut corners on the audit. Finish the inspection and show the physical evidence before any options.",
        }),
        trig('t_skip_inspect', {
          kind: 'leave',
          label: 'Rep leaves the audit with inspection steps open',
          unlessDone: ['k_inspect', 'k_evidence'],
          prompt: 'Inspection steps were skipped. Go back, verify and show the physical evidence before pricing.',
        }),
        trig('t_jargon', {
          label: 'Rep uses heavy jargon without tying it to a homeowner goal',
          who: 'rep',
          phrases: [
            'seer',
            'afue',
            'static pressure',
            'subcool',
            'superheat',
            'tonnage',
            'btu',
            'capacitor',
            'compressor',
            'plenum',
            'ecm',
            'inverter',
            'delta t',
            'microfarad',
            'amperage',
            'refrigerant charge',
            'r-22',
            'r-410',
            'heat exchanger',
            'merv',
            'cfm',
          ],
          unless: [
            'comfort',
            'safe',
            'bill',
            'monthly',
            'save',
            'quiet',
            'health',
            'cost you',
            'means for you',
            'which means',
            'so you',
          ],
          prompt:
            'Translate it into plain language tied to what matters to them: comfort, safety, sleep or the monthly bill.',
        }),
      ],
    },
    ...(window.HH ? ['hvac', 'air', 'wh', 'water', 'ins', 'load', 'elec', 'score'].map(m => HH.step(m)) : []),
    {
      id: 'ss_sum',
      key: 'summary',
      title: 'Summarize findings and gain agreement',
      time: '5 min',
      goal: 'Recap what they care about and what the inspection uncovered, plainly and honestly, and get explicit agreement on the root problem and the scope before any numbers.',
      coach:
        '"So what matters most is the hot upstairs and the bills, and what we found is the small return and a 14-year-old system. Is that the problem we\'re solving?"',
      fields: [
        task('k_recap', 'Recap what they care about and what the inspection uncovered, plainly and honestly'),
        task('k_agree', 'Confirm explicit agreement on the root problem and required scope before showing numbers'),
        task('k_transition', 'Transition clearly into tailored solutions'),
        psyItem('k_psy_recap', 'recap', 'Recap in their words and ask "Did I get that right?"'),
        {
          id: 'f_agreed',
          type: 'longtext',
          label: 'Root problem and scope they agreed to',
          required: true,
          st: 'Job › Summary',
          demo: 'Even out the upstairs (return upgrade), lower the summer bills, quieter start-up.',
        },
      ],
      triggers: [
        trig('t_price_before_agree', {
          label: 'Rep presents pricing before agreement on the problem',
          who: 'rep',
          scope: 'after',
          phrases: [
            'price',
            'cost',
            'investment',
            'per month',
            'a month',
            'financing',
            'options',
            'option one',
            'good better best',
            'package',
            'quote',
          ],
          unlessDone: ['k_agree'],
          prompt:
            'Confirm agreement on the diagnosis first. Skipping alignment now creates friction later: "Is that the problem we\'re solving?"',
        }),
        trig('t_skip_agree', {
          kind: 'leave',
          label: 'Rep leaves the summary without explicit agreement',
          unlessDone: ['k_agree'],
          prompt: 'Go back and get a clear yes on the root problem and scope before the options.',
        }),
      ],
    },
    ...(window.HH ? [HH.step('bundle')] : []),
    {
      id: 'ss_opts',
      key: 'options',
      title: 'Present Good / Better / Best options',
      time: '10–15 min',
      goal: 'Present three or four tiered options, Best first, never a single shortcut quote. Lead with the monthly payment beside the total, explain why each tier is built the way it is, stress quality, protection and outcomes, and ask which fits.',
      coach:
        'Best first, monthly first: "This one is $189 a month and solves the upstairs completely, here\'s why it\'s built this way." Then Better, then Good. Ask: "Which of these fits your home and goals best?"',
      fields: [
        task(
          'k_tiers',
          'Present 3–4 tiered options anchoring with Best / Premium first, then Better and Good (never a single shortcut quote)'
        ),
        task(
          'k_monthly',
          'Lead with monthly payment alongside total investment and financing, emphasizing quality, protection and outcomes'
        ),
        task('k_why', 'Explain why each tier is structured that way'),
        task('k_fit', 'Ask which option fits their home and goals best'),
        psyItem('k_psy_math', 'math', 'On systems 10+ years old, show the repair-vs-replace math'),
        psyItem('k_psy_costwait', 'costwait', 'If they lean toward waiting, give the honest cost of waiting once'),
        {
          id: 'f_option',
          type: 'pick',
          label: 'Option they lean toward',
          options: ['Best', 'Better', 'Good', 'Undecided'],
          st: 'Estimate › Selected option',
          demo: 'Better',
        },
        {
          id: 'f_fin',
          type: 'pick',
          label: 'Financing interest',
          options: ['Monthly payments', 'Pay in full', 'Undecided'],
          st: 'Customer › Custom field (mock)',
          demo: 'Monthly payments',
        },
      ],
      triggers: [
        trig('t_cheap_first', {
          label: 'Rep shows only one option or leads with the cheapest tier',
          who: 'rep',
          scope: 'after',
          phrases: [
            'cheapest',
            'lowest price',
            'basic option',
            'budget option',
            'just one option',
            'only option',
            'one option',
            'single quote',
            'start with the good',
            'starting with the basic',
            'start with the basic',
          ],
          unless: ['at a time', 'one alternative', 'plus one'],
          prompt:
            'Anchor with Best / Premium first and frame it around full comfort, protection and the monthly payment.',
        }),
        trig('t_sticker', {
          label: 'Homeowner reacts to the total price',
          who: 'homeowner',
          scope: 'after',
          phrases: [
            'how much',
            "that's a lot",
            'wow',
            'whoa',
            'more than i expected',
            'more than i was expecting',
            'expensive',
            'pricey',
            'sticker',
            'that much',
            'yikes',
          ],
          prompt:
            "Reframe around the monthly payment and long-term value. Don't cut scope or rush to a discount before you isolate the concern.",
        }),
        psyTriggers.waiting(),
        psyTriggers.monologue(),
        ...(window.BUYER ? BUYER.styleTriggers().opts : []), // fire only for the buyer type recorded in "Know your buyer"
      ],
    },
    {
      id: 'ss_obj',
      key: 'objections',
      title: 'Isolate and resolve objections',
      time: 'As needed',
      goal: 'Listen with full patience and zero defensiveness, isolate the true objection (monthly payment, total price, partner, other quotes, timing) rather than guessing, and only then use approved incentives or financing, cleanly.',
      coach:
        '"Other than that, is there anything else that would keep you from moving forward today?" Isolate first, solve second. No sloppy discounting, no vague promises.',
      fields: [
        task('k_listen', 'Listen calmly with full patience and zero defensiveness'),
        task('k_isolate', 'Isolate the true objection first rather than guessing'),
        task(
          'k_incent',
          'Use approved incentives or financing cleanly, only after isolating (no sloppy discounting or vague promises)'
        ),
        psyItem('k_label', 'label', 'Label the concern before answering it'),
        {
          id: 'f_obj',
          type: 'multi',
          label: 'True objection',
          options: ['Monthly payment', 'Total price', 'Spouse / partner', 'Other quotes', 'Timing', 'None'],
          st: 'Job › Tags',
          demo: ['Monthly payment', 'Spouse / partner'],
        },
      ],
      triggers: [
        trig('t_obj_price', {
          label: 'Homeowner says "too expensive", "budget" or "monthly payment"',
          who: 'homeowner',
          phrases: ['too expensive', 'budget', 'monthly payment', 'afford', 'too much', 'cheaper', 'lower price'],
          prompt: "Isolate it first: is it the monthly cash flow or the total scope? Don't drop the price blindly.",
        }),
        trig('t_obj_shop', {
          label: 'Homeowner says "other quotes" or "think about it"',
          who: 'homeowner',
          phrases: [
            'other quote',
            'another quote',
            'other companies',
            'shopping around',
            'think about it',
            'sleep on it',
            'get back to you',
            'more quotes',
            'other bids',
          ],
          prompt:
            'Isolate the unanswered questions: "What would still be open after tonight?" Then stress thoroughness, accountability and long-term value.',
        }),
        trig('t_obj_spouse', {
          label: 'Homeowner needs to talk to a spouse or partner',
          who: 'homeowner',
          phrases: [
            'talk to my wife',
            'talk to my husband',
            'talk to my spouse',
            'talk to my partner',
            'run it by',
            'check with my',
            'ask my wife',
            'ask my husband',
            'discuss it with',
            'talk it over',
          ],
          prompt: "Find the partner's top concern and equip the rep, or plan a clear joint follow-up with a set time.",
        }),
      ],
    },
    {
      id: 'ss_close',
      key: 'salesclose',
      title: 'Ask for the business and hand off',
      time: '5–10 min',
      goal: 'Ask directly and respectfully for the business, review scope, price, financing, timeline and expectations line by line so nothing is glossed over, confirm payment and scheduling, and log a thorough handoff note.',
      coach:
        'Low-friction close: "Which option would you like to move forward with today?" Then slow down: scope line by line, financing terms, timeline, what to expect on install day.',
      fields: [
        task('k_ask', 'Ask directly and respectfully for the business with a clear, low-friction close'),
        task('k_review', 'Review scope, pricing and financing terms, timeline and expectations line by line'),
        task('k_confirm', 'Confirm payment / financing and scheduling'),
        task('k_handoff', 'Log a thorough handoff note for operations and installation'),
        psyItem('k_psy_cancel', 'cancel', 'Explain the right to cancel before they sign'),
        psyItem('k_psy_calm', 'calmclose', 'Calm close: ask once, then stop talking'),
        {
          id: 'f_outcome',
          type: 'pick',
          label: 'Outcome',
          options: ['Sold today', 'Follow-up scheduled', 'Not sold'],
          required: true,
          st: 'Job › Outcome tag',
          demo: 'Sold today',
        },
        {
          id: 'f_install',
          type: 'text',
          label: 'Install date',
          st: 'Install job › Start',
          demo: 'Tue Dec 15, 8:00 AM',
        },
        {
          id: 'f_handoff',
          type: 'longtext',
          label: 'Install handoff note',
          st: 'Install job › Notes',
          demo: 'Better option, 3 ton, return upgrade upstairs. Dog in the backyard. Karen prefers texts. Financing approved, 120 months.',
        },
        {
          id: 'f_fu',
          type: 'text',
          label: 'Follow-up date and time (if not sold)',
          st: 'Follow-up task › Due',
          demo: '',
        },
      ],
      triggers: [
        trig('t_yes', {
          label: 'Homeowner agrees to move forward',
          who: 'homeowner',
          phrases: [
            "let's do it",
            "let's go with",
            'move forward',
            'go ahead',
            'sign up',
            'where do i sign',
            'when can you start',
            'when can you install',
            "we'll take",
            'we will take',
            'book it',
            'schedule it',
          ],
          prompt:
            "Don't rush the finish line. Confirm the schedule, review the scope clearly line by line, and complete the install handoff note.",
        }),
        trig('t_no_close', {
          kind: 'leave',
          label: 'Call wraps without a direct closing question',
          unlessDone: ['k_ask'],
          prompt: 'Ask directly: "Which option would you like to move forward with today?"',
        }),
      ],
    },
  ];
  return {
    id: 'tpl_sales',
    track: 'sales',
    builtin: true,
    name: 'Whole-home consultative sales',
    version: 3,
    rev: 3,
    whatsNew: 'new optional psychology items and coach prompts',
    steps,
  };
}

/* ---------------- live coach trigger engine ---------------- */
/* @server-rules:begin sales-triggers */
const REP_SP = ['T', 'R'],
  HO_SP = ['H', 'H2'];
const TRIG_KINDS = {
  phrase: 'Words heard',
  talk: 'Rep talk ratio',
  monologue: 'Rep talks without a pause',
  shallow: 'Rep moves on after a short answer',
  leave: 'Rep leaves the step with items open',
};
const TRIG_SCOPES = { step: 'Only during this step', after: 'From this step on', visit: 'Any time in the visit' };
const TRIG_WHO = { rep: 'Rep', homeowner: 'Homeowner', anyone: 'Anyone' };
function txMins(at) {
  const m = /^(\d+):(\d\d)$/.exec(at || '');
  return m ? +m[1] + +m[2] / 60 : null;
}
function phraseRe(p) {
  return new RegExp('(^|[^a-z0-9])' + p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}
const _reCache = {};
function hit(text, p) {
  const r = _reCache[p] || (_reCache[p] = phraseRe(p));
  return r.test(text);
}
// a check counts as done once it has a result, pass or fail: recording a failed check is doing the step
function isDoneVal(v) {
  return (
    v === 'done' ||
    v === true ||
    (v && typeof v === 'object' && !Array.isArray(v) && !!v.r) ||
    (typeof v === 'string' && v !== '' && v !== 'done' && v !== 'skip') ||
    (Array.isArray(v) && v.length > 0) ||
    typeof v === 'number'
  );
}
function stepOfLine(l, steps) {
  if (l.si) return l.si;
  const s = steps.find(x => x.title === l.step);
  return s ? s.id : null;
}
/** proc: process; v: {tx, data, screen, idx, order:[visible step ids]}. Returns fired triggers (first match each). */
function evalTriggers(proc, v) {
  if (!proc || !proc.steps) return [];
  const steps = proc.steps,
    order = v.order && v.order.length ? v.order : steps.map(s => s.id);
  const curI = v.screen === 'sync' ? order.length : v.screen === 'step' ? v.idx || 0 : -1;
  const lines = (v.tx || [])
    .filter(l => !l.cue && l.text)
    .map(l => ({ l, si: order.indexOf(stepOfLine(l, steps)), low: ' ' + String(l.text).toLowerCase() + ' ' }));
  const data = v.data || {};
  const out = [];
  const seen = new Set();
  const push = o => {
    if (seen.has(o.key)) return;
    seen.add(o.key);
    out.push(o);
  };
  for (const s of steps) {
    const si = order.indexOf(s.id);
    if (si < 0) continue;
    for (const t of s.triggers || []) {
      if (t.on === false) continue;
      if (t.style && qeBuyerKey(data.f_bstyle) !== t.style) continue; // a buyer-type trigger fires only for that buyer type
      if ((t.unlessDone || []).length && t.unlessDone.every(id => isDoneVal(data[id]))) continue;
      if (t.kind === 'leave') {
        if (curI > si) push({ key: t.id, t, s, at: null });
        continue;
      }
      if (t.kind === 'talk') {
        let rep = 0,
          ho = 0,
          first = null;
        for (const x of lines) {
          if (x.si !== si) continue;
          const w = String(x.l.text).split(/\s+/).length;
          if (REP_SP.includes(x.l.sp)) rep += w;
          else if (HO_SP.includes(x.l.sp)) ho += w;
          else continue;
          if (rep + ho >= (t.minWords || 60) && (rep / (rep + ho)) * 100 > (t.threshold || 50) && !first) {
            first = x.l;
          }
        }
        if (first) push({ key: t.id, t, s, line: first, at: first.at, ratio: Math.round((rep / (rep + ho)) * 100) });
        continue;
      }
      if (t.kind === 'monologue') {
        // the rep keeps talking, with no homeowner line, past minWords words in this step
        let run = 0,
          start = null;
        for (const x of lines) {
          if (x.si !== si) continue;
          const sp = x.l.sp;
          if (HO_SP.includes(sp)) {
            run = 0;
            start = null;
            continue;
          }
          if (!REP_SP.includes(sp)) continue;
          if (!start) start = x.l;
          run += String(x.l.text).split(/\s+/).length;
          if (run >= (t.minWords || 120)) {
            push({ key: t.id, t, s, line: start, at: start.at, words: run });
            break;
          }
        }
        continue;
      }
      if (t.kind === 'shallow') {
        // rep asks a question, homeowner gives a short answer, rep moves on without a follow-up question
        for (let i = 1; i < lines.length - 1; i++) {
          const q = lines[i - 1],
            a = lines[i],
            n = lines[i + 1];
          if (a.si !== si || !HO_SP.includes(a.l.sp) || !REP_SP.includes(q.l.sp) || !REP_SP.includes(n.l.sp)) continue;
          if (
            !/\?\s*$/.test(q.l.text) ||
            String(a.l.text).split(/\s+/).length > (t.maxWords || 6) ||
            /\?/.test(n.l.text)
          )
            continue;
          push({ key: t.id, t, s, line: a.l, at: a.l.at });
          break;
        }
        continue;
      }
      for (const x of lines) {
        if (t.scope === 'step' && x.si !== si) continue;
        if (t.scope === 'after' && x.si < si) continue;
        const sp = x.l.sp;
        if (t.who === 'rep' && !(REP_SP.includes(sp) || sp === 'M')) continue;
        if (t.who === 'homeowner' && !(HO_SP.includes(sp) || sp === 'M')) continue;
        if (t.withinMin) {
          const m = txMins(x.l.at);
          if (m == null || m >= t.withinMin) continue;
        }
        const p = (t.phrases || []).find(p => p && hit(x.low, p));
        if (!p) continue;
        if ((t.also || []).length && !t.also.some(a => a && hit(x.low, a))) continue;
        if ((t.unless || []).some(u => u && hit(x.low, u))) continue;
        push({ key: t.repeat ? t.id + ':' + p : t.id, t, s, line: x.l, at: x.l.at, phrase: p });
        if (!t.repeat) break;
      }
    }
  }
  return out;
}
/* @server-rules:end sales-triggers */
function trigPrompt(f) {
  return String(f.t.prompt || '')
    .replace(/\{phrase\}/g, f.phrase || '')
    .replace(/\{quote\}/g, f.line ? f.line.text : '')
    .replace(/\{ratio\}/g, f.ratio != null ? f.ratio + '%' : '');
}
/** Records newly fired triggers into memo (object keyed by trigger key). Returns the new ones. */
function trigScan(memo, proc, v, clockNow) {
  const res = evalTriggers(proc, v);
  const fresh = [];
  for (const f of res) {
    if (memo[f.key]) continue;
    const m = {
      key: f.key,
      tid: f.t.id,
      sid: f.s.id,
      step: f.s.title,
      label: f.t.label,
      prompt: trigPrompt(f),
      at: f.at || clockNow || '',
      quote: f.line ? f.line.text : '',
      sp: f.line ? f.line.sp : '',
      ratio: f.ratio,
      t: Date.now(),
      sent: false,
    };
    memo[f.key] = m;
    fresh.push(m);
  }
  return fresh;
}

/* ---------------- 100-point sales call scorecard ---------------- */
/* @server-rules:begin sales-scorecard */
const SCORECARD = [
  {
    key: 'disc',
    name: 'Discovery and audit alignment',
    max: 30,
    items: [
      {
        id: 'drivers',
        label: 'Uncovered emotional and practical drivers',
        max: 10,
        desc: 'Went beyond basic specs and price to ask what the homeowner wants to solve, how long they plan to stay, and which comfort, health or utility bill issues matter most.',
      },
      {
        id: 'dm',
        label: 'Confirmed decision-makers and agenda',
        max: 10,
        desc: 'Set expectations early and verified who is involved in the decision rather than pitching blind.',
      },
      {
        id: 'tie',
        label: 'Connected audit findings to homeowner goals',
        max: 10,
        desc: 'Linked system and home observations back to what the homeowner said matters, without overwhelming them with technical jargon.',
      },
    ],
  },
  {
    key: 'pres',
    name: 'Presentation: Good / Better / Best',
    max: 25,
    items: [
      {
        id: 'tiers',
        label: 'Presented tiered options starting high',
        max: 10,
        desc: 'Showed clear choices, anchoring with Best / Premium first, then Better and Good, instead of a single take-it-or-leave-it quote.',
      },
      {
        id: 'monthly',
        label: 'Led with monthly payment and outcomes',
        max: 10,
        desc: 'Framed the investment around monthly financing and real-life benefits (comfort, reliability, quiet, protection) rather than sticker shock.',
      },
      {
        id: 'pace',
        label: 'Paced the conversation well',
        max: 5,
        desc: 'Left room for questions and reactions instead of reading a slide or spec sheet start to finish.',
      },
    ],
  },
  {
    key: 'obj',
    name: 'Objection handling',
    max: 25,
    items: [
      {
        id: 'calm',
        label: 'Stayed calm and non-defensive',
        max: 10,
        desc: 'Validated concerns (price, other quotes, partner, timing) without arguing, interrupting or sounding pushy.',
      },
      {
        id: 'isolate',
        label: 'Isolated the true objection before solving',
        max: 10,
        desc: 'Checked whether the issue was monthly payment, scope, trust or another stakeholder before offering a fix or incentive.',
      },
      {
        id: 'margin',
        label: 'Protected margin and approval rules',
        max: 5,
        desc: 'Avoided knee-jerk discounting; used approved incentives or financing cleanly, only after isolating the objection.',
      },
    ],
  },
  {
    key: 'close',
    name: 'Closing and handoff',
    max: 20,
    items: [
      {
        id: 'ask',
        label: 'Asked clearly for the business',
        max: 10,
        desc: 'Used a direct, natural close asking which option they want to move forward with.',
      },
      {
        id: 'handoff',
        label: 'Set clear expectations and install handoff',
        max: 10,
        desc: 'Reviewed scope, timeline, financing and payment details, and captured a clean handoff note for installation.',
      },
    ],
  },
];
const SC_TIERS = [
  { min: 85, name: 'Strong / high-converting', cls: 'pass', rule: 'Refine talk tracks or raise the average ticket.' },
  {
    min: 70,
    name: 'Developing / needs tuning',
    cls: 'warn',
    rule: 'Fix early jumps to price or incomplete objection isolation.',
  },
  { min: 0, name: 'At risk / core habits missing', cls: 'fail', rule: 'Pick ONE habit to fix on the next call.' },
];
function scTier(n) {
  return SC_TIERS.find(t => n >= t.min);
}
/** v: {tx,data,leadDiscount}; fired: list from trigScan memo. adj: {itemId: points} overrides by the pod leader. */
function salesScore(v, fired, adj) {
  const d = v.data || {};
  const done = id => d[id] === 'done';
  const has = tid => (fired || []).filter(f => f.tid === tid);
  const frac = ids => ids.filter(done).length / ids.length;
  const lines = (v.tx || []).filter(l => !l.cue && l.text);
  let rep = 0,
    ho = 0;
  for (const l of lines) {
    const w = String(l.text).split(/\s+/).length;
    if (REP_SP.includes(l.sp)) rep += w;
    else if (HO_SP.includes(l.sp)) ho += w;
  }
  const talk = rep + ho >= 40 ? Math.round((rep / (rep + ho)) * 100) : null;
  const objHeard =
    has('t_obj_price').length + has('t_obj_shop').length + has('t_obj_spouse').length + has('t_sticker').length;
  const cut = t => {
    t = String(t || '');
    return t.length > 170 ? t.slice(0, 165).replace(/\s+\S*$/, '') + '…' : t;
  };
  const mom = list => (list[0] ? { at: list[0].at, text: cut(list[0].quote), label: list[0].label } : null);
  const firstLine = re => {
    const l = lines.find(x => re.test(x.text));
    return l ? { at: l.at, text: cut(l.text) } : null;
  };
  const R = {};
  // Discovery
  {
    let p = Math.round(frac(['k_open', 'k_probe', 'k_stay', 'k_emotion']) * 10);
    const t = has('t_talk').concat(has('t_shallow'));
    if (t.length) p = Math.max(0, p - 3 * t.length);
    R.drivers = {
      pts: p,
      why: `${['k_open', 'k_probe', 'k_stay', 'k_emotion'].filter(done).length} of 4 discovery items done${has('t_talk').length ? `; rep talked ${has('t_talk')[0].ratio || 'over 50'}% of discovery` : ''}${has('t_shallow').length ? '; moved on after a surface-level answer' : ''}${has('t_pain').length ? `; ${has('t_pain').length} pain point${has('t_pain').length > 1 ? 's' : ''} heard` : ''}.`,
      moment: mom(t) || mom(has('t_pain')),
      neg: t.length > 0,
    };
  }
  {
    let p = (done('k_dm') ? 5 : 0) + (done('k_agenda') ? 5 : 0);
    const t = has('t_price_early');
    if (t.length) p = Math.max(0, p - 4);
    R.dm = {
      pts: p,
      why: `${done('k_agenda') ? 'Agenda set' : 'No agenda'}, ${done('k_dm') ? 'decision-makers confirmed' : 'decision-makers not confirmed'}${t.length ? '; talked price or specs in the first 5 minutes' : ''}.`,
      moment: mom(t) || mom(has('t_partner_missing')),
      neg: t.length > 0,
    };
  }
  {
    let p = Math.round(frac(['k_tie', 'k_evidence', 'k_inspect']) * 10);
    const t = has('t_jargon');
    p = Math.max(0, p - 3 * Math.min(2, t.length));
    if (has('t_rush_audit').length || has('t_skip_inspect').length) p = Math.max(0, p - 3);
    R.tie = {
      pts: p,
      why: `${done('k_tie') ? 'Tied findings to their pain points' : 'Findings not tied to pain points'}${done('k_evidence') ? ', showed evidence' : ''}${t.length ? `; jargon without a homeowner goal ${t.length}×` : ''}.`,
      moment: mom(t),
      neg: t.length > 0,
    };
  }
  // Presentation
  {
    let p = done('k_tiers') ? 10 : 3;
    const t = has('t_cheap_first');
    if (t.length) p = Math.max(0, p - 6);
    R.tiers = {
      pts: p,
      why: t.length
        ? 'Started with the cheapest option or a single quote.'
        : done('k_tiers')
          ? 'Showed tiered options, Best first.'
          : 'Tiered presentation not recorded.',
      moment: mom(t),
      neg: t.length > 0,
    };
  }
  {
    let p = (done('k_monthly') ? 6 : 0) + (done('k_why') ? 4 : 0);
    R.monthly = {
      pts: p,
      why: `${done('k_monthly') ? 'Led with monthly payment and outcomes' : 'Monthly payment and outcomes not led with'}, ${done('k_why') ? 'explained why each tier is built that way' : 'tiers not explained'}.`,
    };
  }
  {
    let p = talk == null ? (done('k_fit') ? 5 : 3) : talk <= 55 ? 5 : talk <= 65 ? 3 : 1;
    if (talk != null && done('k_fit') && p < 5) p++;
    R.pace = {
      pts: p,
      why:
        talk == null
          ? done('k_fit')
            ? 'Asked which option fits (talk time needs speaker labels).'
            : 'Talk time needs speaker labels.'
          : `Rep talk time ${talk}%${done('k_fit') ? ', asked which option fits' : ''}.`,
    };
  }
  // Objections
  {
    let p = done('k_listen') ? 10 : objHeard ? 5 : 8;
    // ethics guards: each pressure or scare line costs 4 points, 8 at most
    const bad = has('t_psy_pressure').concat(has('t_psy_scare'));
    const cost = Math.min(8, 4 * bad.length);
    p = Math.max(0, p - cost);
    R.calm = {
      pts: p,
      why:
        (done('k_listen')
          ? 'Listened calmly through the objections.'
          : objHeard
            ? 'Objections came up; calm listening not recorded.'
            : 'No objections came up.') +
        (bad.length ? ` ${bad.length} pressure or scare line${bad.length > 1 ? 's' : ''} (−${cost}).` : ''),
      moment: mom(bad) || mom(has('t_obj_price')) || mom(has('t_obj_shop')),
      neg: bad.length > 0,
    };
  }
  {
    const lab = done('k_label');
    let p = done('k_isolate') ? 10 : objHeard ? (lab ? 4 : 2) : 7;
    R.isolate = {
      pts: p,
      why: done('k_isolate')
        ? 'Isolated the real objection before solving.'
        : objHeard
          ? lab
            ? 'Labeled the concern, but did not isolate the real objection before solving.'
            : 'Objection heard but not isolated before solving.'
          : 'No objection to isolate.',
      moment: mom(has('t_obj_price')) || mom(has('t_obj_shop')) || mom(has('t_obj_spouse')),
      neg: !!objHeard && !done('k_isolate'),
    };
  }
  {
    const disc = +(v.leadDiscount || 0);
    let p = disc && !done('k_isolate') ? 1 : disc ? 4 : done('k_incent') || !objHeard ? 5 : 4;
    R.margin = {
      pts: p,
      why: disc
        ? `Used a ${Math.round(disc * 100)}% discount${done('k_isolate') ? ' after isolating' : ' before isolating the objection'}.`
        : 'No discount given.',
      moment: firstLine(/discount|% off|knock off|best price/i),
      neg: !!disc && !done('k_isolate'),
    };
  }
  // Closing
  {
    let p = done('k_ask') ? 10 : 2;
    const t = has('t_no_close');
    if (t.length) p = Math.min(p, 2);
    R.ask = {
      pts: p,
      why: done('k_ask') ? 'Asked directly for the business.' : 'No direct close recorded.',
      moment: firstLine(/which option|move forward/i) || mom(has('t_yes')),
      neg: !done('k_ask'),
      good: done('k_ask'),
    };
  }
  {
    let p =
      Math.round(frac(['k_review', 'k_confirm', 'k_handoff']) * 8) +
      (d.f_handoff && String(d.f_handoff).length > 20 ? 2 : 0);
    R.handoff = {
      pts: Math.min(10, p),
      why: `${['k_review', 'k_confirm', 'k_handoff'].filter(done).length} of 3 handoff items done${d.f_handoff ? ', handoff note written' : ', no handoff note'}.`,
    };
  }
  const cats = SCORECARD.map(c => {
    const items = c.items.map(it => {
      const r = R[it.id] || { pts: 0, why: '' };
      const o = adj && adj[it.id] != null && adj[it.id] !== '' ? Math.max(0, Math.min(it.max, +adj[it.id])) : null;
      return Object.assign({}, it, r, { auto: r.pts, pts: o != null ? o : r.pts, edited: o != null });
    });
    return Object.assign({}, c, { items, pts: items.reduce((t, i) => t + i.pts, 0) });
  });
  const total = cats.reduce((t, c) => t + c.pts, 0);
  const all = cats.flatMap(c => c.items.map(i => Object.assign({ cat: c.name }, i)));
  const gaps = all.filter(i => i.pts < i.max).sort((a, b) => a.pts / a.max - b.pts / b.max || b.max - a.max);
  const wins = all.filter(i => i.pts === i.max).sort((a, b) => b.max - a.max);
  const catRank = cats.slice().sort((a, b) => b.pts / b.max - a.pts / a.max);
  return {
    total,
    tier: scTier(total),
    cats,
    talk,
    takeaways: gaps.slice(0, total >= 85 ? 1 : 2),
    win: wins.find(w => w.moment && w.good) || wins.find(w => w.moment && !w.neg) || wins[0] || null,
    strongest: catRank[0],
    weakest: catRank[catRank.length - 1],
    focus: gaps[0] || null,
  };
}
/* @server-rules:end sales-scorecard */
