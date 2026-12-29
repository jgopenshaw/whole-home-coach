/* =========================================================
   Whole-Home Coach: "The Whole-Home Visit (12 steps)" (0.50.0, The Whole-Home Visit, upgrade 4)
   Shared: identical in both apps. Loaded after js/expert.js.
   ---------------------------------------------------------
   One visit for every trade, as two built-in templates from one source: visitSeed('tech') and visitSeed('sales').
   It is built on The Expert in the Room (js/expert.js): the same steps, captures, questions and finish lines, with only
   what this visit does differently changed here. A change to a shared part of that template reaches both copies.
   What it adds to a process:
     visit: true     the process runs this visit's own rules (VISIT, below)
     step.head       the large heading on the iPad; the step's title moves to the small line above it
     step.special    a screen of its own, drawn by the field app's js/visitui.js:
                     v_areas (step 6), v_score (7), v_options or v_repair (8), v_close or v_fix (10)
     step.sub        a part of another step: the full tune-up lives inside step 6, for heating and cooling technicians
     field.own       drawn by the step's own screen, not in the list of fields
     field.auto      filled in from the other answers (VISIT.sync)
     field.when      {id, is}: the item is there only when another answer is one of these (itemOn, js/tenancy.js)
   VISIT holds the rules: which areas are open, who may do more than look, and the answers worked out from the others.
   The process itself is docs/WHOLE_HOME_VISIT.md.
   ========================================================= */
const VISIT_IDS = { tech: 'tpl_visit_tech', sales: 'tpl_visit_sales' };
const VISIT_HEALTH = { yes: 'Yes, go ahead', no: 'No, just what I called about' };
const VISIT_IF_YES = { id: 'v_health', is: [VISIT_HEALTH.yes] };
const VISIT_IF_WIDE = { id: 'v_wide', is: ['yes'] }; // and no "no" to the bridge in step 5 (VISIT.sync)

/* What each area is in this visit: what to look at, and what stays with someone trained for it. The question
   to ask about each one is in js/questions-visit.js. */
const VISIT_AREAS = {
  hvac: {
    look: 'Age on the label, condition outside, water stains, filter',
    leave: ['a technician', 'Opening the equipment, readings and diagnosis'],
  },
  air: {
    look: 'Return, noise, filter size and condition',
    leave: ['a technician', 'Duct condition, leakage and airflow'],
  },
  wh: {
    look: 'Age on the label, rust, water around the pan',
    leave: ['a plumber', 'Pressure, venting, gas and the relief valve'],
  },
  plumb: {
    look: 'Stains, visible pipe type, main shutoff',
    leave: ['a plumber', 'Testing, opening walls and any repair'],
  },
  water: {
    look: 'Scale on fixtures, age of a softener or filter',
    leave: ['someone approved for water', 'The water test'],
  },
  elec: {
    look: 'Panel brand and age from the outside, labels, scorch marks, buzzing',
    leave: ['an electrician', 'Removing the cover, testing and any repair'],
  },
  ins: {
    look: 'Depth and coverage from the attic opening, if it’s safe',
    leave: ['the insulation crew', 'Entering the attic, air sealing and sizing'],
  },
};
/* The areas each technician works on. They only look at the rest. */
const VISIT_OWN = { hvac: ['hvac'], plumbing: ['wh', 'plumb', 'water'], electrical: ['elec'] };

function visitSeed(track) {
  const sales = track !== 'tech';
  const X = expertSeed(),
    at = Object.fromEntries(X.steps.map(s => [s.key, s]));
  const st = 'Job › Whole-Home Visit (mock)';
  const t = (id, label, o) => task(id, label, '', Object.assign({ st }, o || {}));
  const field = (type, id, label, o) => Object.assign({ id, type, label, required: false, st }, o || {});
  const pick = (id, label, options, o) => field('pick', id, label, Object.assign({ options }, o || {}));
  /** Changes one shared step: x.drop removes items, x.set changes some, x.first and x.add put new ones around them. */
  function step(key, x) {
    const s = at[key],
      { drop = [], set = {}, first = [], add = [], ...rest } = x;
    Object.assign(s, rest);
    s.fields = first.concat(
      s.fields.filter(f => !drop.includes(f.id)).map(f => (set[f.id] ? Object.assign({}, f, set[f.id]) : f)),
      add
    );
    return s;
  }
  const ifYes = { when: VISIT_IF_YES };

  step('prepare', {
    head: 'Why did they call?',
    goal: 'Pick why they called. It sets your first question, your bridge to the whole home, and what to check first.',
    exit: {
      on: true,
      text: 'You know why they called and the question you’ll ask better today.',
      done: sales ? ['e_recap', 'e_home', 'e_incent'] : ['e_recap', 'e_home'],
      filled: ['v_lead', 'e_better_q'],
    },
    checkIn: Object.assign({}, at.prepare.checkIn, sales ? {} : { q3: 'You know what you can fix today.' }),
    watchOuts: ['Walking in without knowing why they called'].concat(at.prepare.watchOuts),
    captures: ['Why they called'].concat(at.prepare.captures),
    first: [
      field('lead', 'v_lead', 'Why they called', { required: true, own: 'lead', demo: sales ? 'replace' : 'tuneup' }),
    ],
    drop: ['e_lead', 'e_history'].concat(sales ? [] : 'e_incent'),
    set: { e_home: { label: 'Check the age of the home and what we’ve done there before' } },
  });

  step('arrive', {
    goal: 'Their reason for calling comes first. Let them tell the whole story, then learn why they called us.',
    keyLines: [
      'Thanks for having me out. I see you called about {{their_reason}}. Tell me what’s been going on.',
      '{{lead_question}}',
      'What made now the right time to take care of it?',
      'Out of all the companies out there, what made you call us?',
      'And what else?',
      'So you called us because {{reason_1}}, {{reason_2}} and {{reason_3}}. Did I get that right?',
      'Is it possible we’re the company you’ve been looking for?',
      'If they say “It depends on your price”: Sure, but you won’t do anything if it doesn’t make sense, right?',
    ],
    first: [t('v_story', 'Let them tell the whole story, starting with their reason for calling')],
  });

  step('introduction', {
    head: 'Introduce every trade',
    time: '2–3 min',
    goal: 'Tell them who you are, tie one fact to their reason, then name every trade you offer. Keep the trades to 30 seconds.',
    purpose:
      'They should never call someone else because they didn’t know you did it. A short introduction tied to what they told you also makes it easier to answer honestly in discovery.',
    coach: 'Start with their reason, then name every trade the same way every time. Keep the trades to 30 seconds.',
    keyLines: [
      'I’m here for {{their_reason}}, and that’s where we’ll start. So you know, we take care of the whole home: {{trades_offered}}. A lot of people don’t realize one company can look after all of it. If you ever have a question about any of those, you can ask me.',
      'A little about me and about us: {{company_story_facts}}',
      'You mentioned {{reason_1}}. What that means for you: {{company_story_effect}}',
      '{{company_promise}}',
    ],
    checkIn: {
      q1: 'At least one fact about us is tied to a reason they gave.',
      q2: 'They know everything your company does.',
      q3: 'Price can wait: they know their reason comes first.',
    },
    exit: {
      on: true,
      text: 'They know every trade you offer, and one fact is tied to a reason they gave.',
      done: ['e_trades'],
      filled: ['e_tied'],
    },
    watchOuts: [
      'A long company history nobody asked for',
      'Naming a trade your company doesn’t offer',
      'Turning the list of trades into a pitch',
    ],
    first: [t('e_trades', 'Name every trade your company offers', { required: true })],
    set: {
      e_future: { label: 'Say what working with us looks like' },
      e_proof: {
        options: ['Company story', 'Reviews and ratings', 'Certifications', 'Years in business', 'Our promise'],
        demo: ['Company story', 'Our promise'],
      },
    },
  });

  step('contract', {
    head: 'Ask permission',
    goal: 'Ask if you can check the whole home, then agree on the three questions and who decides. Never skipped, never pressured.',
    coach:
      'Their reason comes first. Ask for the health check, wait for the yes, then name the three questions. A no is fine: take care of what they called about.',
    keyLines: [
      'Here’s how I’d like to do this. First I’ll take care of {{their_reason}}. While I’m here, I’d also like to do a quick health check of the main systems in your home. It takes {{health_check_time}}, it doesn’t cost anything, and you keep the scorecard. Would that be ok?',
      'If they said yes to the health check: If I find anything, I’ll show you and tell you whether it’s something for now, for later, or nothing to worry about.',
      'If they said yes to the health check: Then it comes down to three questions. Are we the right company? Do we have the right solution? Is the price fair? If any one is a no, just tell me. That’s ok too. Fair enough?',
      'Who else would want to be part of the decision?',
    ],
    exit: {
      on: true,
      text: 'A yes or a no to the health check, a spoken yes to the plan, and everyone who decides is known.',
      equals: at.contract.exit.equals,
      filled: ['v_health', 'e_dm'],
    },
    watchOuts: ['Starting the health check without a yes', 'Pushing after a no'].concat(at.contract.watchOuts),
    captures: ['Their answer about the health check'].concat(at.contract.captures),
    first: [
      pick('v_health', 'What did they say about the health check?', [VISIT_HEALTH.yes, VISIT_HEALTH.no], {
        required: true,
        demo: VISIT_HEALTH.yes,
        big: true,
        say: 'No problem at all. Let’s take care of {{their_reason}}.',
      }),
    ],
    set: { e_three: ifYes, e_terms: ifYes, e_agreed: ifYes },
  });

  step('discovery', {
    head: 'Start with their reason',
    goal: 'Start with their reason and climb the ladder on it. Then ask permission, and ask one question about each part of the home.',
    coach: sales
      ? 'Stay on their reason until its ladder is finished: Facts → Effect → Future → Fix. Then ask permission and widen to the home. Come back to their reason before you qualify. No budget questions before that.'
      : 'Stay on their reason until its ladder is finished: Facts → Effect → Future → Fix. Then ask permission and widen to the home. Come back to their reason before you look at anything.',
    keyLines: [
      'How long has that been going on?',
      'When you say “{{quote}},” what does that look like?',
      'How does that affect {{person}}?',
      'If nothing changes, where do you see that heading?',
      'If that were fixed, what would be different for you?',
      'You mentioned {{top_pain}}, {{pain_2}} and {{pain_3}}. Did I get that right?',
    ],
    exit: Object.assign({}, at.discovery.exit, {
      text: 'Their reason has reached Fix, every area is asked about or left for the walk, and they confirmed your summary.',
    }),
    watchOuts: [
      'Asking about the rest of the home before their reason is finished',
      'Asking about it without a yes',
    ].concat(at.discovery.watchOuts),
    drop: sales ? [] : ['e_qualify', 'e_timing', 'e_others', 'e_budget'],
    set: {
      e_situation: { label: 'Current situation: how long it’s been going on, how long here, who lives here' },
      e_mustasks: {
        label: 'Ask one question about each area, or finish them during the walk',
        when: VISIT_IF_WIDE,
      },
      e_ladder: { label: 'Climb the ladder on their reason: Facts → Effect → Future → Fix' },
      e_summary: { label: 'Come back to their reason, summarize, and get a yes' },
    },
    add: [
      t('v_home_story', 'Ask about the home: how long they’ll stay, what’s been replaced, what’s next', {
        when: VISIT_IF_WIDE,
      }),
      field('longtext', 'v_home_plans', 'Their plans for the home, in their words', {
        when: VISIT_IF_WIDE,
        demo: 'Staying at least ten years. The roof was done in 2021, the kitchen is next.',
      }),
    ],
  });

  step('assessment', {
    head: 'Start with {{their_reason}}',
    special: 'v_areas',
    goal: 'Look at their problem first, with them beside you. Then check the rest of the home, if they said yes.',
    coach:
      'Invite them along: “Come with me. You know this house better than I do.” Say what you see, not what’s wrong.',
    keyLines: ['If they said yes to the health check: {{lead_bridge}}'],
    checkIn: {
      q1: 'You looked thoroughly and started with what they called about.',
      q2: 'Their reason is handled or diagnosed, and every area is rated.',
      q3: 'They have seen what you saw, so nothing later is a surprise.',
    },
    exit: { on: true, text: 'Their reason comes first, and every open area is checked.', done: ['v_checked'] },
    watchOuts: [
      'Diagnosing out loud instead of saying what you see',
      'Opening or testing something you’re not trained for',
      'Leaving an area out because they didn’t mention it',
    ],
    captures: ['A rating and photos for each area'],
    drop: ['e_rooms', 'e_outdoor', 'e_panel', 'e_return', 'e_attic', 'e_tstat', 'e_whole'],
    set: { e_findings: { label: 'What you found, tied to their words', required: false } },
    add: [
      t('v_checked', 'Check every area', { required: true, auto: true, own: 'areas' }),
      field('longtext', 'v_fixed', 'What you found and fixed', { own: 'areas', demo: 'Example answer' }),
    ],
  });

  step('findings', {
    special: 'v_score',
    goal: 'Their problem first, then the whole home. Start with what’s healthy, and keep it simple.',
    keyLines: [
      'You called about {{their_reason}}, so let’s start there. Here’s what I found, and here’s why it’s been happening.',
      'Does that help explain {{quote}}?',
      'If they said yes to the health check: Here’s your whole-home health scorecard. Everything we looked at falls into one of four groups: healthy, keep an eye on it, plan for it, and take care of it now.',
      'Of everything we looked at, what matters most to you?',
    ],
    watchOuts: at.findings.watchOuts.concat('Leading with problems: start with what’s healthy'),
  });

  if (sales)
    step('options', {
      title: 'Options',
      head: 'Which of these three doesn’t fit?',
      special: 'v_options',
      goal: 'Show what each option covers and let them take one away. No prices yet: they open in step 10.',
      purpose:
        'People own the choices they make. Seeing what each option takes care of, before any price, keeps the choice about their home.',
      coach:
        'Ask what matters most, show the three options, then ask which one doesn’t fit. Don’t lead with a discount: the bundle adds to the work.',
      keyLines: [
        'You don’t have to do any of this at once. The point is that nothing in your home catches you off guard. Which of these matters most to you?',
        'If they said yes to the health check: You can do just what you called about, and that’s fine. Which of these three doesn’t fit?',
        'If they say “How much is it?”: I’ll show you every price in a minute. First I want to be sure it’s the right work.',
      ],
      checkIn: {
        q1: 'You told them they can do just what they called about.',
        q2: 'They know what each option takes care of, and kept the two that fit.',
        q3: 'They know every price is coming, right after the check-in.',
      },
      watchOuts: [
        'Talking about price before the check-in',
        'Adding something the health check doesn’t support',
        'Leading with the free items instead of the work',
      ],
      drop: ['e_range'],
      set: { e_two: { auto: true, own: 'options', label: 'The options they kept' }, e_standards: { required: false } },
    });
  else
    step('options', {
      title: 'Options',
      head: 'The repair, then the plan',
      special: 'v_repair',
      comm: false,
      qe: { on: false, stage: null },
      goal: 'Recommend the repair you can do today, then set up someone for anything bigger. Prices wait for step 10.',
      purpose:
        'You fix what’s in your trade. Anything bigger goes to someone who can show them real options, so nobody has to guess.',
      psychology:
        'A homeowner trusts the person who fixed the problem. Setting the next visit yourself, while you’re there, passes that trust on.',
      coach: 'The repair first. Then turn over anything bigger, with a day, a time and their words.',
      keyLines: [
        'You don’t have to do any of this at once. The point is that nothing in your home catches you off guard. Which of these matters most to you?',
        'If they say “What would a new one cost?”: That’s a good question, and I want you to get a real answer, not a guess. Someone can measure the home and show you what your options would cost. Which day works better?',
      ],
      checkIn: {
        q1: 'You recommended only what they need.',
        q2: 'They know what you can fix today and what can wait.',
        q3: 'They heard no replacement price from you, and know who will show them one.',
      },
      exit: {
        on: true,
        text: 'They know what you can fix today, and anything bigger has a next step.',
        done: ['v_repair_talk'],
        filled: ['v_turn'],
      },
      watchOuts: ['Guessing at a replacement price', 'Leaving without a day for the turnover'],
      captures: ['Repairs you recommend', 'The turnover: day, time and their words'],
      drop: at.options.fields.map(f => f.id),
      add: [
        t('v_repair_talk', 'Go over the repair, and what can wait'),
        pick('v_turn', 'Turnover', ['Set for a day', 'They said not now', 'Nothing to turn over'], {
          required: true,
          own: 'repair',
          demo: 'Set for a day',
        }),
        field('text', 'v_turn_day', 'What they agreed to', { own: 'repair', demo: 'Thursday' }),
        field('text', 'v_turn_time', 'Time', { own: 'repair', demo: '10:00 AM' }),
        field('text', 'v_turn_words', 'Pass on their words', { own: 'repair', demo: 'The upstairs is like an oven' }),
      ],
    });

  step('checkin', {
    keyLines: [
      'How do you feel about us so far?',
      'How comfortable are you with {{lead_source}}?',
      'Does this plan take care of what you called about, and what matters most to you in the home?',
    ],
  });

  if (sales)
    step('close', {
      title: 'The close',
      head: 'Which of these two is the best fit?',
      special: 'v_close',
      goal: 'Show the estimate, with the options they kept side by side, and ask which one fits best.',
      coach:
        'Every price, each free item and what it’s worth, rebates and the monthly payment. Then one question: which one is the best fit? If price is the only thing left, ask for a table close.',
      keyLines: [
        'You said if we’re the right company, with the right solution, at a fair price, you’d want to get this taken care of.',
        'If they said yes to the health check: Which of these two do you think is the best fit?',
        'Does the investment make sense for what it gives you?',
        'If they say “It’s only the price”: Would it be ok if I called my manager to see if there’s anything real we can do?',
        'Which day works best for the install?',
      ],
      watchOuts: at.close.watchOuts.concat(
        'Asking for a table close before price is the only thing left',
        'Offering a change that isn’t real'
      ),
      captures: at.close.captures.concat('A table close: the original price, the new price and who approved it'),
      set: {
        e_choice: { auto: true, own: 'close' },
        e_open: { own: 'close' },
        e_net: { label: 'Show each option they kept: every item, what’s free, rebates and the monthly payment' },
      },
    });
  else
    step('close', {
      title: 'The close',
      head: 'Today’s repair',
      special: 'v_fix',
      comm: false,
      qe: { on: false, stage: null },
      goal: 'Show the price of the repair and get a yes. Anything bigger has a day on the calendar.',
      purpose: 'With the company and the solution settled, the last question is whether the price is fair.',
      psychology:
        'Closing on the agreement they made at the start makes the decision theirs. A clear price for one repair is easy to decide on.',
      coach: 'Show the price, stop talking, and let them answer. The price of a repair doesn’t move.',
      keyLines: [
        'You said if we’re the right company, with the right solution, at a fair price, you’d want to get this taken care of. Would you like me to take care of it today?',
      ],
      checkIn: {
        q1: 'They said you would do a good job.',
        q2: 'They said the repair fixes what they called about.',
        q3: 'They said the price of the repair is fair.',
      },
      exit: {
        on: true,
        text: 'Today’s work is approved, or the next step is on the calendar.',
        filled: ['e_choice'],
      },
      watchOuts: ['Quoting a replacement', 'Changing the price to get a yes'],
      captures: ['What they approved today', 'Which question is still open'],
      drop: ['e_net', 'e_which', 'e_contract', 'e_install'],
      set: { e_choice: { auto: true, own: 'fix', label: 'What they approved today, or the open question' } },
      first: [t('v_price_shown', 'Show the price of the repair before you start')],
    });

  step('objections', {
    title: 'Objections',
    goal: 'Find which of the three questions isn’t a yes, resolve it, and ask again.',
    coach: sales
      ? 'Company, solution or price? If price is the only thing left, go back to step 10 and ask for a table close. That’s the one place a price can move.'
      : 'Company, solution or price? If they want to talk about something bigger, set up the turnover.',
    keyLines: [
      'If they say “I only called about this”: You’re right, and that’s what we’re here to finish. The rest is just for you to have, so there are no surprises. Would you like me to leave it with you?',
      'If they say “Are you trying to sell me something?”: Fair question. I’ll show you what I see, and you decide what to do with it, if anything.',
      'If they say “We can’t do all of this”: You don’t need to. Which one would bother you most if it failed?',
      'If they say “We need to think about it”: I hear you. Which part would you like to think through?',
    ],
    checkIn: Object.assign({}, at.objections.checkIn, {
      q3: 'If price is the only open question, you know it for sure.',
    }),
    watchOuts: [
      'Arguing with the objection instead of finding which question is open',
      'Offering to change a price here',
    ],
  });

  step('afteryes', {
    title: 'After the yes, or the no',
    goal: 'They keep the plan either way. Set the next visit, and write down what the next person needs.',
    coach:
      'Recap what happens next, remind them why they chose in their words, and set the next visit before you leave.',
    keyLines: at.afteryes.keyLines.concat('You keep everything I showed you today, whatever you decide.'),
    exit: {
      on: true,
      text: 'The outcome is recorded, the next step is set, and your notes are in.',
      done: ['e_recapscope', 'e_notes'],
      filled: ['f_outcome'],
    },
    set: {
      e_sign: {
        label: sales ? 'If it’s a yes: sign the agreement and financing' : 'If it’s a yes: get the approval signed',
        required: false,
      },
      e_recapscope: {
        label: sales
          ? 'Recap what they chose, what’s left for later, and what happens next'
          : 'Recap what you did today and what happens next',
      },
      e_installday: { required: false, label: sales ? 'Walk through install day' : 'Walk through the next visit' },
      e_notes: { label: 'Enter ages, photos, ratings, their words and their plans the same day' },
    },
    add: [
      pick(
        'f_outcome',
        'Outcome',
        ['Sold today', 'Follow-up scheduled', sales ? 'Not sold' : 'Only what they called about'],
        {
          required: true,
          st: 'Job › Outcome tag',
          demo: 'Sold today',
        }
      ),
      field('text', 'f_fu', 'Next visit, or when to check in', { demo: 'In six months' }),
    ],
  });

  return {
    id: VISIT_IDS[sales ? 'sales' : 'tech'],
    track: sales ? 'sales' : 'tech',
    builtin: true,
    visit: true,
    name: `The Whole-Home Visit: ${sales ? 'Salespeople' : 'Technicians, plumbers and electricians'} (12 steps)`,
    version: 1,
    rev: 2,
    parts: X.parts,
    questions3: X.questions3,
    steps: X.steps.flatMap(s => (s.key === 'assessment' && !sales ? [s].concat(visitTuneUp()) : [s])),
    ...(sales ? {} : { pricebook: samplePricebook() }),
  };
}
/* The tune-up's own checks (js/process-seed.js), as parts of step 6. The rating already asks the age and the filter. */
function visitTuneUp() {
  return seed()
    .steps.filter(s => ['equip', 'indoor', 'outdoor', 'hp', 'gas'].includes(s.key))
    .map(s =>
      Object.assign(s, {
        sub: 'x_assessment',
        area: 'hvac',
        triggers: [],
        fields: s.fields.filter(f => !['f_age', 'f_filter'].includes(f.id)),
      })
    );
}

const VISIT = (() => {
  const on = proc => !!(proc && proc.visit);
  const active = () => typeof P !== 'undefined' && on(P) && typeof F !== 'undefined' && !!F && !!F.data;
  const data = () => (active() ? F.data : {});
  const tech = () => typeof P !== 'undefined' && !!P && P.track === 'tech';
  const card = () => LeadCards.of(data());
  /** Their answer about the health check: 'yes', 'no' or '' while nobody has asked. */
  const health = d => Object.keys(VISIT_HEALTH).find(k => VISIT_HEALTH[k] === (d || data()).v_health) || '';
  /** Whoever runs the visit. A technician without a trade does the heating and cooling. Null: nobody limited. */
  function person() {
    const p = Trades.onVisit();
    if (tech()) return p && p.role === 'tech' ? p : { role: 'tech', trade: 'hvac' };
    return p && p.role === 'sales' ? p : null;
  }
  const trade = () => (tech() ? person().trade : null);
  /** The areas to check, in this lead's order. Until they say yes to the health check, only what they called about. */
  const areas = () => (health() === 'yes' ? LeadCards.order(card()) : LeadCards.reasonAreas(card()));
  function isOpen(m) {
    if (m === 'load') return !tech() && Trades.canSell(person(), 'hvac') && areas().includes('hvac');
    if (m === 'score' || m === 'bundle') return health() === 'yes';
    return areas().includes(m);
  }
  /** May this person do more than look here? The tune-up for a technician, the water test for sales approved for it. */
  const handsOn = m =>
    tech() ? m === 'hvac' && trade() === 'hvac' : m === 'water' && Trades.canSell(person(), 'water');
  const own = m => tech() && (VISIT_OWN[trade()] || []).includes(m);
  const fullTuneUp = () => active() && handsOn('hvac') && isOpen('hvac');
  const steps = () => P.steps.filter(s => s.sub && s.on !== false);
  /** The parts of the tune-up for this system, or none. */
  const tuneUp = () =>
    fullTuneUp() ? steps().filter(s => !s.cond || !s.cond.length || s.cond.includes(data().f_systype)) : [];
  /** Both check-in questions are a yes. Before that, no price shows anywhere in this visit. */
  const pricesOpen = () => data().e_yes_company === 'Yes' && data().e_yes_solution === 'Yes';

  /** What the question coach needs (js/questions-visit.js): why they called, the areas in this lead's order, what they
      agreed to, and what the person tapped in step 5 (v_q: flags only, never their words). */
  function talk() {
    if (!active()) return null;
    const c = card(),
      q = data().v_q || {};
    return {
      reason: LeadCards.reasonAreas(c),
      order: LeadCards.talk(c),
      say: c ? c.say : '',
      ask: c ? c.ask : '',
      health: health(),
      bridge: q.bridge || '',
      done: !!q.done,
      walk: !!q.walk,
      recap: q.recap || '',
      marks: q.marks || {},
    };
  }

  /** Answers that follow from the others. extra: more of them from the field app's own screens (js/visitui.js). */
  function sync(extra) {
    if (!active()) return;
    const d = F.data,
      set = (k, v) => (v ? (d[k] = v) : delete d[k]);
    // the lead card stays as it was when they picked it, whatever Admin changes later
    if (!d.v_lead) delete d.__lead;
    else if (!d.__lead || d.__lead.id !== d.v_lead) set('__lead', LeadCards.byId(d.v_lead));
    set('v_full', fullTuneUp() ? 'yes' : '');
    const t = talk();
    set('v_wide', t.health === 'yes' && t.bridge !== 'no' ? 'yes' : '');
    set('v_talk', t.reason.length ? { reason: t.reason, order: t.order } : null); // the score is worked out from these later
    for (const [k, v] of Object.entries(extra || {})) set(k, v);
  }
  return {
    on,
    active,
    tech,
    card,
    health,
    person,
    trade,
    areas,
    isOpen,
    handsOn,
    own,
    fullTuneUp,
    tuneUp,
    pricesOpen,
    talk,
    sync,
  };
})();
if (typeof window !== 'undefined') window.VISIT = VISIT;
