/* =========================================================
   Whole-Home Coach: "The Expert in the Room: In-Home Sales (12 steps)" (Expert in the Room, PR 3)
   ---------------------------------------------------------
   A built-in process template for the sales track. Every company sees it in the Process Builder (demo too), can copy
   it and edit any step. It is fully generic: anything company-specific is a company detail written as a placeholder,
   like {{company_name}} (Admin › Company details); a placeholder the company has not filled in shows on the phone as a
   "Fill this in" marker. Live placeholders ({{reason_1}}, {{top_pain}}, …) are filled from what the rep captures in the
   visit; until captured, the text that needs one is not shown.

   Process level: the three questions every customer is asking (questions3), named in step 4, built in every step and
   closed on in step 10; the close and objection steps quote them back.
   Each step, beside the usual title, goal, coach tip, checklist (fields) and live triggers, carries:
     part        Earn trust | Find the gap | Make it simple | Commit
     earns       which of the three questions it builds: ['q1'], ['q2'], ['q3'], or several
     purpose     why the step exists (training and coach view)
     psychology  why it works (training and coach view)
     keyLines    suggested wording, with placeholders
     checkIn     the three-question check for this step: what a yes to each question looks like here
     exit        the finish line: {on, text, done: [task ids], filled: [field ids], equals: {field: value},
                 sendBack: {field: {answer: step id}}}; Next checks it, and moving on early needs a reason (js/exits.js)
     watchOuts   common mistakes to flag
     captures    what the app records in this step
     fields      a pick with from: 'lead_sources' takes its choices from Company details
     comm        true: a communication step, the Question coach is on (qe.on)
     questionSet the step's questions in the library ('expert.<key>', js/questions-expert.js)
     qe.wholeHome  Discovery only: also ask the whole-home must-asks (off unless a leader turns it on)
   ========================================================= */
const EXPERT_ID = 'tpl_expert';
const EXPERT_PARTS = ['Earn trust', 'Find the gap', 'Make it simple', 'Commit'];
const EXPERT_QUESTIONS = [
  { id: 'q1', text: 'Are you the right company?', short: 'Right company', effort: 85 },
  { id: 'q2', text: 'Do you have the right solution?', short: 'Right solution', effort: 10 },
  { id: 'q3', text: 'Is the price fair?', short: 'Fair price', effort: 5 },
];
const ST_EXPERT = 'Job › Sales checklist (mock)';

function expertSeed() {
  const t = (id, label, help, o) => task(id, label, help, Object.assign({ st: ST_EXPERT }, o || {}));
  const text = (id, label, o) =>
    Object.assign({ id, type: 'text', label, required: false, st: 'Job › Custom field (mock)' }, o || {});
  const long = (id, label, o) => Object.assign(text(id, label), { type: 'longtext' }, o || {});
  const pick = (id, label, options, o) =>
    Object.assign({ id, type: 'pick', label, options, required: false, st: 'Job › Custom field (mock)' }, o || {});
  const multi = (id, label, options, o) => Object.assign(pick(id, label, options), { type: 'multi' }, o || {});
  // Know your buyer's own picks (pace, focus, how they decide), so the buyer features work in discovery
  const buyerFields = () =>
    window.BUYER
      ? BUYER.step()
          .fields.filter(f => ['f_bpace', 'f_bfocus', 'f_bstyle'].includes(f.id))
          .map(f => Object.assign({}, f, { required: f.id === 'f_bstyle' }))
      : [];
  const step = o =>
    Object.assign(
      {
        triggers: [],
        keyLines: [],
        watchOuts: [],
        captures: [],
        qe: { on: !!o.comm, stage: o.stage || null },
        questionSet: 'expert.' + o.key,
      },
      o
    );

  const steps = [
    /* ---------------- Part One: Earn trust ---------------- */
    step({
      id: 'x_prepare',
      key: 'prepare',
      title: 'Prepare',
      part: 'Earn trust',
      earns: ['q1'],
      comm: false,
      time: 'Before you arrive',
      goal: 'Walk in knowing the lead and the home, with sharper questions than last time.',
      purpose:
        'Preparation lets you listen instead of scrambling for facts. Reviewing last appointment’s questions builds skill through small, specific corrections.',
      psychology:
        'A homeowner decides in the first minutes whether you know what you are doing. Knowing their home and their reason for calling before you knock shows respect, and frees your attention for them.',
      coach: 'Pick one or two questions from your last appointment to ask better today. Small, specific fixes add up.',
      keyLines: ['Confirming our time today. Will everyone who decides on the home be there?'],
      checkIn: {
        q1: 'You arrive on time, prepared, and already know why they called.',
        q2: 'You know the home well enough to ask sharp questions.',
        q3: 'You have today’s incentives and financing ready.',
      },
      exit: {
        on: true,
        text: 'Lead, home and incentives are loaded, and one improved question is chosen.',
        done: ['e_recap', 'e_lead', 'e_home', 'e_incent'],
        filled: ['e_better_q'],
      },
      watchOuts: [
        'Walking in cold, reading the lead notes at the door',
        'Skipping the review of your last appointment',
        'Not asking that every decision-maker be there',
      ],
      captures: ['Lead source', 'The improved question for today'],
      fields: [
        t('e_recap', 'Review your last appointment’s recap and pick 1–2 questions to ask better today'),
        t('e_lead', 'Read the lead source and notes'),
        pick('e_lead_source', 'How did this lead reach us?', [], { from: 'lead_sources', demo: 'Referral' }),
        t('e_history', 'Read any service history and tech findings', '', { required: false }),
        t('e_home', 'Look up the home: square feet, year built, stories, systems'),
        t('e_incent', 'Load current incentives and financing'),
        t('e_confirm', 'Confirm the time and ask that all decision-makers be there'),
        text('e_better_q', 'The question I will ask better today', {
          required: true,
          demo: 'How is that affecting you?',
        }),
      ],
    }),
    step({
      id: 'x_arrive',
      key: 'arrive',
      title: 'Arrive and connect',
      part: 'Earn trust',
      earns: ['q1'],
      comm: true,
      stage: 'frame',
      time: 'First 5–10 min',
      goal: 'Learn why they called us and what they liked about us, and remind them they chose us for a reason.',
      purpose:
        'Their reasons for choosing us are the strongest proof we have. Hearing them out loud, in their own words, starts the appointment on why they want us here.',
      psychology:
        'People believe what they say. Their reasons for choosing us become their own proof for the first question: are you the right company?',
      coach:
        'Agree, ask permission, ask why us, get two or three reasons with “What else?”, play them back, then ask: “Is it possible we’re the company you’ve been looking for?”',
      keyLines: [
        'I hear you. That’s smart. This is a big decision.',
        'Can I ask you a quick question?',
        'Out of all the companies out there, what made you invite us out?',
        'And what else?',
        'So you invited us because {{reason_1}}, {{reason_2}} and {{reason_3}}. Did I get that right?',
        'Is it possible we’re the company you’ve been looking for?',
        'If they say “It depends on your price”: Sure, but you won’t do anything if it doesn’t make sense, right?',
        'Since we meet your requirements for what a good company looks like, let’s just work together to come up with the right solution at the right price.',
      ],
      checkIn: {
        q1: 'They told you, in their words, why they chose us.',
        q2: 'You know what had them reach out now.',
        q3: 'If price came up, they agreed they won’t do anything that doesn’t make sense.',
      },
      exit: {
        on: true,
        text: 'At least two reasons captured in their words.',
        filled: ['e_reason1', 'e_reason2'],
      },
      watchOuts: [
        'Talking about equipment or price before you know why they called',
        'Taking the first reason and moving on: ask “What else?”',
        'Not playing their reasons back to them',
      ],
      captures: ['Reasons for calling (their words)', 'What they liked about us', 'Getting other bids', 'Price guard'],
      fields: [
        t('e_permission', 'Ask permission before your questions'),
        t('e_whyus', 'Ask why they invited us, and get two or three reasons with “What else?”'),
        t('e_playback', 'Play their reasons back and ask if we are the company they have been looking for'),
        text('e_reason1', 'Reason 1, in their words', { required: true, demo: 'You were recommended by our neighbor' }),
        text('e_reason2', 'Reason 2, in their words', { required: true, demo: 'Your techs are your own employees' }),
        text('e_reason3', 'Reason 3, in their words', { demo: 'You showed up when you said you would' }),
        long('e_liked', 'What they liked about us', { demo: 'The reviews, and that someone answered the phone' }),
        pick('e_bids', 'Other bids', ['Only seeing us', 'Getting other bids', 'Not sure'], {
          demo: 'Getting other bids',
        }),
        pick('e_priceguard', 'Price came up early', ['No', 'Yes: “It depends on your price”'], { demo: 'No' }),
      ],
      triggers: [
        trig('t_x_price_early', {
          label: 'Rep talks price or equipment in the first minutes',
          who: 'rep',
          phrases: PRICE_WORDS.slice(),
          withinMin: 8,
          unlessDone: ['e_whyus'],
          prompt: 'Not yet. First learn why they called us and what they liked about us.',
        }),
      ],
    }),
    step({
      id: 'x_intro',
      key: 'introduction',
      title: 'Introduction',
      part: 'Earn trust',
      earns: ['q1'],
      comm: true,
      stage: 'frame',
      time: '3–5 min',
      goal: 'Give the homeowner enough comfort to answer honestly in discovery. The first step in building credibility.',
      purpose:
        'Discovery only works when they are comfortable telling you the truth. A short, specific introduction tied to what they told you earns that comfort.',
      psychology:
        'It follows the same ladder as your questions: facts, then what the facts mean for them, then what working with us looks like. A fact tied to their own reason lands; a list of brags does not.',
      coach:
        'Keep it short. Facts, then what they mean for them, then the future. Tie at least one fact to a reason they gave you.',
      keyLines: [
        'Facts: A little about me and about us: {{company_story_facts}}',
        'Effect: You mentioned {{reason_1}}. What that means for you: {{company_story_effect}}',
        'Future: {{company_promise}}',
        'Price: Most homes like yours come in around {{price_range_typical}}, with a range from {{price_range_low}} to {{price_range_high}}.',
        'What questions do you have about us before we go on?',
      ],
      checkIn: {
        q1: 'At least one fact about us is tied to a reason they gave.',
        q2: 'They know what working with us will look like.',
        q3: 'They have heard a realistic price range, so nothing later is a shock.',
      },
      exit: {
        on: true,
        text: 'You have tied at least one fact to a reason the homeowner gave.',
        filled: ['e_tied'],
      },
      watchOuts: [
        'A long company history nobody asked for',
        'Facts with no “what that means for you”',
        'Skipping the price range, so the price later is a shock',
      ],
      captures: ['Which proof points were used', 'The reason a fact was tied to'],
      fields: [
        t('e_facts', 'Share the facts: you, your background, the company'),
        t('e_effect', 'Tie a fact to a reason they gave: what it means for them'),
        t('e_future', 'Say what working with us looks like, and give the price range'),
        multi(
          'e_proof',
          'Proof points used',
          ['Company story', 'Reviews and ratings', 'Certifications', 'Years in business', 'Our promise', 'Price range'],
          { demo: ['Company story', 'Our promise', 'Price range'] }
        ),
        text('e_tied', 'The reason you tied a fact to', { required: true, demo: 'Your techs are your own employees' }),
      ],
    }),
    step({
      id: 'x_contract',
      key: 'contract',
      title: 'Upfront contract',
      part: 'Earn trust',
      earns: ['q1', 'q2', 'q3'],
      comm: true,
      stage: 'frame',
      time: '2–3 min',
      goal: 'A comfortable agreement on the three questions, the terms, and who decides. Never skipped, never pressured.',
      purpose:
        'Everyone is quietly asking three questions: are you the right company, do you have the right solution, and is the price fair. Naming them up front makes the rest of the visit about answering them.',
      psychology:
        'The questions are intuitive and give the homeowner every way out. They say in their own words that the process will meet their needs, so a yes at the end is their decision, not a push.',
      coach:
        'Say the three questions, agree the terms, ask who else decides. Give them every way out: “If any one is a no, just tell me. That’s ok too.”',
      keyLines: [
        'Usually when people invite me out, they’re trying to figure out three things: are we the right company, do we have the right solution, and is the price fair.',
        'Does that sound like what you’re looking for too?',
        'If all three are a yes, we’ll pick an install date. If any one is a no, just tell me. That’s ok too.',
        'Fair enough?',
        'This usually takes {{typical_appointment_length}}. How much time do you have set aside for today?',
        'If all three are a yes, who else would want to be part of the decision?',
      ],
      checkIn: {
        q1: 'They agreed to tell you if we are not the right company.',
        q2: 'They agreed to tell you if the solution is not right.',
        q3: 'They agreed to tell you if the price is not fair, and to pick a date if all three are a yes.',
      },
      exit: {
        on: true,
        text: 'A spoken yes to the questions and the terms, and all decision-makers known.',
        equals: { e_agreed: 'Yes to the three questions and the terms' },
        filled: ['e_dm'],
      },
      watchOuts: [
        'Skipping it because it feels awkward',
        'Rushing it or pushing for the yes',
        'Not finding out who else decides',
      ],
      captures: ['Agreement (yes or not yet)', 'Decision-makers present', 'Decision-makers missing, and the plan'],
      fields: [
        t('e_three', 'Name the three questions: right company, right solution, fair price'),
        t('e_terms', 'Agree the terms: all three yes means an install date; any no, they just say so'),
        t('e_time', 'Ask how much time they have', '', { required: false }),
        t('e_whodecides', 'Ask who else would be part of the decision'),
        pick('e_agreed', 'Agreement', ['Yes to the three questions and the terms', 'Not yet'], {
          required: true,
          demo: 'Yes to the three questions and the terms',
        }),
        pick('e_dm', 'Decision-makers', ['All here', 'One joining later', 'One missing: plan set'], {
          required: true,
          demo: 'All here',
        }),
        text('e_dm_plan', 'If someone is missing: the plan', { demo: '' }),
      ],
      triggers: [
        trig('t_x_partner_missing', {
          label: 'Homeowner mentions a missing partner or spouse',
          who: 'homeowner',
          phrases: ['wife', 'husband', 'spouse', 'partner'],
          also: ['not here', "isn't here", 'not home', 'at work', 'out of town', "can't make", 'away'],
          prompt: 'Ask who else would be part of the decision, and how they can join for options and price.',
        }),
      ],
    }),

    /* ---------------- Part Two: Find the gap ---------------- */
    step({
      id: 'x_discovery',
      key: 'discovery',
      title: 'Discovery',
      part: 'Find the gap',
      earns: ['q2'],
      comm: true,
      stage: 'uncover',
      time: '20–30 min',
      goal: 'Help them say what bothers them and expand on it, so they see the problem is bigger, more persistent and more important than they thought, and also solvable.',
      purpose:
        'The solution is only right if it fixes what matters to them. Discovery finds that, in their words, and how much it matters.',
      psychology:
        'People act on problems they have described themselves. Climbing from facts to what it does to them, to what happens if nothing changes, to what fixing it would mean, lets them see the size of the problem on their own.',
      coach:
        'In order: current situation, must-asks, climb the ladder (Facts → Effect → Future → Fix), desired outcome, how they decide, qualify, then summarize. No budget questions before Qualify.',
      keyLines: [
        'How has the system been treating you this past summer?',
        'When you say “{{quote}},” what does that look like?',
        'How does that affect {{person}}?',
        'If nothing changes, what does next summer look like?',
        'If that were fixed, what would be different for you?',
        'If we got this right, what would be different for you?',
        'You mentioned {{top_pain}}, {{pain_2}} and {{pain_3}}. Did I get that right?',
        'Would it be ok if we took a look at the home together, starting with {{room}}?',
      ],
      checkIn: {
        q1: 'They are answering openly, so they trust you enough to tell the truth.',
        q2: 'The top pain has reached at least Future, ideally Fix, and they confirmed your summary.',
        q3: 'You know how they like to handle the investment, asked only in Qualify.',
      },
      exit: {
        on: true,
        text: 'All must-asks asked, the top pain has reached Future (ideally Fix), and the summary is confirmed.',
        done: ['e_mustasks', 'e_ladder', 'e_summary'],
        filled: ['e_top_pain', 'e_outcome'],
      },
      watchOuts: [
        'Agreeing with a surface answer (“It’s fine”) instead of digging',
        'Telling or diagnosing during discovery',
        'Asking about budget or financing before Qualify',
        'Moving on with “Got it” when they open a door',
        'Skipping a rung on the ladder',
      ],
      captures: [
        'Home profile',
        'Must-ask coverage',
        'Ladder rung per pain',
        'Their words (quotes)',
        'People named',
        'Desired outcome',
        'How they decide',
        'Decision-makers',
        'Timing',
        'Other quotes',
        'Budget preference',
      ],
      fields: [
        t('e_situation', 'Current situation: how long here, who lives here, the system’s age and history'),
        t('e_mustasks', 'Ask every must-ask: system experience, comfort, dust, power bills, household'),
        t('e_ladder', 'Climb the ladder on the top pain: Facts → Effect → Future → Fix'),
        t('e_outcome_q', 'Ask for the desired outcome'),
        t('e_qualify', 'Qualify: decision, timing, other quotes, how they like to handle the investment'),
        t('e_summary', 'Summarize their top three and get a yes'),
        text('e_top_pain', 'Top pain, in their words', {
          required: true,
          demo: 'The upstairs bedroom is like an oven',
        }),
        text('e_pain2', 'Second pain, in their words', { demo: 'The power bills are crazy' }),
        text('e_pain3', 'Third pain, in their words', { demo: 'Dust everywhere a day after cleaning' }),
        long('e_quote', 'Their most vivid words', { demo: 'Our daughter sleeps on the couch all summer' }),
        text('e_person', 'People they named', { demo: 'Their daughter' }),
        text('e_room', 'Rooms they named', { demo: 'The upstairs bedroom' }),
        long('e_outcome', 'Desired outcome, in their words', {
          required: true,
          demo: 'Everyone sleeps upstairs again, and the bills stop climbing',
        }),
        ...buyerFields(),
        pick('e_timing', 'Timing', ['Now', 'This season', 'Next season', 'Not sure'], { demo: 'This season' }),
        pick('e_others', 'Other quotes', ['None', 'One', 'Several'], { demo: 'One' }),
        pick('e_budget', 'How they like to handle the investment', ['All at once', 'Monthly', 'Not discussed'], {
          demo: 'Monthly',
        }),
      ],
    }),
    step({
      id: 'x_assessment',
      key: 'assessment',
      title: 'Home assessment',
      part: 'Find the gap',
      earns: ['q1', 'q2'],
      comm: false,
      time: '20–30 min',
      goal: 'Design the correct solution and establish expertise. Leave with a solution for every top concern, even if some are outside the budget.',
      purpose:
        'The right solution comes from the home, not a price sheet. A thorough look, starting where they hurt, is also the clearest proof that you know what you are doing.',
      psychology:
        'Starting in the rooms they named shows you listened. Photos let them see what you see, so the findings are theirs to agree with, not yours to argue.',
      coach:
        'Say what you see, not what’s wrong. Advisors don’t diagnose. Photograph every crushed, kinked or unsealed duct.',
      keyLines: ['Let’s start in {{room}}, since that’s where you said it’s worst.'],
      checkIn: {
        q1: 'You looked thoroughly and started where they told you it hurts.',
        q2: 'Every top pain has a finding and a solution.',
        q3: 'You noted what fits their budget and what may not.',
      },
      exit: {
        on: true,
        text: 'Every top pain has at least one linked photo or finding, and a solution.',
        done: ['e_rooms', 'e_attic'],
        filled: ['e_findings'],
      },
      watchOuts: [
        'Diagnosing out loud instead of saying what you see',
        'Skipping the attic or the return',
        'Findings with no link to what they told you',
      ],
      captures: ['Photos and findings, each linked to a pain from discovery'],
      fields: [
        t('e_rooms', 'Start with the rooms they named'),
        t('e_outdoor', 'Outdoor unit, and window size and direction'),
        t('e_panel', 'Electrical panel'),
        t('e_return', 'Return and filter'),
        t('e_attic', 'Attic: unit, drain, ductwork; photograph every crushed, kinked or unsealed duct'),
        t('e_tstat', 'Thermostat'),
        t('e_whole', 'Other home systems, per the whole-home inspection', '', { required: false }),
        { id: 'e_photos', type: 'photo', label: 'Photos', st: 'Job › Attachments (mock)' },
        long('e_findings', 'Findings, each linked to a pain', {
          required: true,
          demo: 'Upstairs bedroom: supply duct crushed in the attic. Bills: system 14 years old. Dust: return leaks.',
        }),
      ],
    }),

    /* ---------------- Part Three: Make it simple ---------------- */
    step({
      id: 'x_findings',
      key: 'findings',
      title: 'Present findings',
      part: 'Make it simple',
      earns: ['q2'],
      comm: true,
      stage: 'reframe',
      time: '10 min',
      goal: 'Make the causes of their problems simple. Spend the most time on the causes of the problems they raised. Don’t get technical unless they want it.',
      purpose: 'They can only choose a solution once they understand what is causing their problems.',
      psychology:
        'Tie each finding to their own words and they connect cause to effect themselves. Simple beats technical: a homeowner who understands feels in control.',
      coach:
        'Recap their top three first. Each finding: show it, tie it to their words, ask how it matches what they’ve been seeing.',
      keyLines: [
        'Before I show you what I found, you mentioned {{top_pain}}, {{pain_2}} and {{pain_3}}. Is that still the order that matters most?',
        'Is this the room you were telling me about?',
        'Does that help explain {{quote}}?',
        'Of everything we looked at, which would you most like to fix?',
      ],
      checkIn: {
        q1: 'They trust what you found because you showed it.',
        q2: 'They agree the findings explain their problems.',
        q3: 'They know what they want fixed first.',
      },
      exit: {
        on: true,
        text: 'They agree the findings explain their problems.',
        equals: { e_agree_findings: 'Yes, it explains it' },
      },
      watchOuts: [
        'Getting technical when they did not ask',
        'Findings that do not tie to their words',
        'Leading with price',
      ],
      captures: ['Which findings they agreed with', 'What they want fixed first'],
      fields: [
        t('e_recap7', 'Recap their top three before showing anything'),
        t('e_tie', 'Tie each finding to their words, with the photo'),
        t('e_first', 'Ask which they would most like to fix'),
        pick(
          'e_agree_findings',
          'Do the findings explain their problems?',
          ['Yes, it explains it', 'Partly', 'Not yet'],
          {
            required: true,
            demo: 'Yes, it explains it',
          }
        ),
        text('e_fix_first', 'What they want fixed first', { demo: 'The upstairs bedroom' }),
      ],
    }),
    step({
      id: 'x_options',
      key: 'options',
      title: 'Present options',
      part: 'Make it simple',
      earns: ['q2'],
      comm: true,
      stage: 'present',
      time: '15 min',
      goal: 'Educate and let them choose. You are invested in solving the problem, not in which option they pick. Don’t shy away from the top option when it fits.',
      purpose:
        'People own the choices they make. Options tied to their priorities let them choose the solution, so it is theirs.',
      psychology:
        'Paired priorities show what matters most without asking for a budget. Narrowing three options to two by removing the one that doesn’t fit is easier and more honest than picking one.',
      coach:
        'Paired priorities, installation standards with photos, the price range, three options tied to their priorities, then let them remove the one that doesn’t fit.',
      keyLines: [
        'Which matters more to you: quiet operation or smaller temperature swings?',
        'How does this one fit what you said about {{priority}}?',
        'Which of these sounds most like what you described when you said {{desired_outcome}}?',
        'Based on what you said matters most, which of these do you think doesn’t fit?',
      ],
      checkIn: {
        q1: 'Your installation standards, with their own photos, show why we do it right.',
        q2: 'Each option solves what they told you they wanted solved.',
        q3: 'They have seen the range and chosen the two that fit.',
      },
      exit: {
        on: true,
        text: 'They have chosen the two options that fit.',
        filled: ['e_two'],
      },
      watchOuts: [
        'Pushing your favorite option',
        'Skipping the top option when it fits',
        'Options not tied to the priorities they chose',
      ],
      captures: ['Priorities they circled', 'The two options they kept'],
      fields: [
        t('e_pairs', 'Ask paired priorities'),
        t('e_standards', 'Show installation standards, linked to their photos'),
        t('e_range', 'Show the price range'),
        t('e_threeopt', 'Present three options tied to their priorities'),
        t('e_narrow', 'Let them remove the one that doesn’t fit'),
        text('e_priorities', 'Priorities they circled', { demo: 'Quiet operation, fresher air' }),
        text('e_two', 'The two options they kept', { required: true, demo: 'Better and Best' }),
      ],
    }),

    /* ---------------- Part Four: Commit ---------------- */
    step({
      id: 'x_checkin',
      key: 'checkin',
      title: 'Check in before price',
      part: 'Commit',
      earns: ['q1', 'q2'],
      comm: true,
      stage: 'present',
      time: '2 min',
      goal: 'Confirm the first two questions are a yes before any price.',
      purpose: 'Price only makes sense once they are sure about the company and the solution.',
      psychology:
        'Two spoken yeses before the numbers mean the price conversation is only about price. A no here is a gift: you know exactly what to go back to.',
      coach: 'Two yeses before any price. A no sends you back to the step that question belongs to.',
      keyLines: [
        'So far, how do you feel about us as a company?',
        'How comfortable are you with {{lead_source}}?',
        'Do these two options fix {{top_pain}} and {{pain_2}}?',
        'So now it just comes down to which one meets your financial needs. Shall we look at that?',
      ],
      checkIn: {
        q1: 'They said yes to the company.',
        q2: 'They said yes to the solution.',
        q3: 'They agreed it now comes down to which option fits their budget.',
      },
      exit: {
        on: true,
        text: 'Two spoken yeses. A no sends the rep back to the relevant step.',
        equals: { e_yes_company: 'Yes', e_yes_solution: 'Yes' },
        sendBack: {
          e_yes_company: { 'No: go back to Earn trust': 'x_intro' },
          e_yes_solution: { 'No: go back to findings and options': 'x_findings' },
        },
      },
      watchOuts: ['Showing price before both yeses', 'Treating a no as failure instead of a direction'],
      captures: ['Yes to the company', 'Yes to the solution'],
      fields: [
        pick('e_yes_company', 'Are we the right company?', ['Yes', 'No: go back to Earn trust'], {
          required: true,
          demo: 'Yes',
        }),
        pick('e_yes_solution', 'Is this the right solution?', ['Yes', 'No: go back to findings and options'], {
          required: true,
          demo: 'Yes',
        }),
      ],
    }),
    step({
      id: 'x_close',
      key: 'close',
      title: 'Investment and close',
      part: 'Commit',
      earns: ['q3'],
      comm: true,
      stage: 'commit',
      time: '10 min',
      goal: 'Show the net cost of both options (after all incentives and rebates, plus monthly), then “this one or that one?”, then close on the upfront contract.',
      purpose: 'With the company and the solution settled, the last question is whether the price is fair.',
      psychology:
        'Net cost and monthly side by side make the comparison honest. Closing on the agreement they made at the start makes the decision theirs.',
      coach:
        'Net cost of both, plus monthly. Then: “Which one do you think is the best fit?” Then close on the upfront contract.',
      keyLines: [
        'Now that you’re comfortable with the company and the solution, which one do you think is the best fit?',
        'Do you feel like we’d do a good job for you?',
        'Does this solve what you wanted solved?',
        'Does the investment make sense for what it gives you?',
        'Which day works best for the install?',
      ],
      checkIn: {
        q1: 'They said again that we would do a good job.',
        q2: 'They said again that it solves what they wanted solved.',
        q3: 'They said the investment makes sense, and picked a date.',
      },
      exit: {
        on: true,
        text: 'A choice and an install date, or an open question flagged.',
        filled: ['e_choice'],
      },
      watchOuts: ['Showing only the total, not net cost and monthly', 'Asking for the sale before the three questions'],
      captures: ['Option chosen', 'Install date', 'Which question is still open'],
      fields: [
        t('e_net', 'Show the net cost of both options, after incentives and rebates, plus monthly'),
        t('e_which', 'Ask which one is the best fit'),
        t('e_contract', 'Close on the upfront contract: company, solution, price'),
        text('e_choice', 'Option chosen, or the open question', { required: true, demo: 'Best' }),
        text('e_install', 'Install date', { demo: 'Next Tuesday' }),
        pick('e_open', 'Question still open', ['None', 'The company', 'The solution', 'The price'], { demo: 'None' }),
      ],
    }),
    step({
      id: 'x_objections',
      key: 'objections',
      title: 'Objections and the office call',
      part: 'Commit',
      earns: ['q1', 'q2', 'q3'],
      comm: true,
      stage: 'objection',
      time: 'As needed',
      goal: 'Find which of the three questions isn’t a yes, resolve it, and ask again. If price is the only thing left and every promotion has been given, make the office call.',
      purpose: 'An objection is one of the three questions still open. Find which one, and you know what to resolve.',
      psychology:
        'Going back to the agreement from the start keeps it fair and calm. Isolating price before any extra help makes sure an incentive solves the real question.',
      coach:
        'Refer back to the upfront contract. Company, solution or price? For price: identify, isolate, resolve, ask, proceed. Any extra incentive must be real and within the company’s rules.',
      keyLines: [
        'I hear you. When we started, we agreed that if the company’s right, the solution’s right and the price is fair, we’d pick a date.',
        'You said you’re comfortable with the company and the solution. So is it the money?',
        'If the price were where you needed it, what else would keep you from moving forward?',
        'Mind if I {{office_call_label}} to see what else we might be able to do?',
      ],
      checkIn: {
        q1: 'If the company is the open question, they said what they need to feel confident.',
        q2: 'If the solution is the open question, they said what it would need to do.',
        q3: 'If price is the only open question, it is isolated before any office call.',
      },
      exit: {
        on: true,
        text: 'A yes, or a warm handoff with an agreed check-in.',
        filled: ['e_obj_outcome'],
      },
      watchOuts: [
        'Arguing with the objection instead of finding which question is open',
        'Making the office call before price is isolated',
        'Offering an incentive that isn’t real or within the company’s rules',
      ],
      captures: ['Which question was open', 'Objection type', 'Outcome', 'Follow-up owner and agreed check-in time'],
      fields: [
        t('e_back', 'Refer back to the upfront contract', '', { required: false }),
        t('e_isolate', 'Find which question is open, and isolate it', '', { required: false }),
        pick('e_obj_q', 'Open question', ['The company', 'The solution', 'The price'], { demo: 'The price' }),
        pick(
          'e_obj_type',
          'Objection',
          ['Price', 'Getting other bids', 'Spouse or other decision-maker', 'Timing', 'The solution', 'The company'],
          { demo: 'Price' }
        ),
        pick('e_obj_outcome', 'Outcome', ['Yes', 'Warm handoff with a check-in', 'No objection'], {
          demo: 'No objection',
        }),
        text('e_followup', 'If no sale: follow-up owner and agreed check-in time', { demo: '' }),
      ],
    }),
    step({
      id: 'x_after',
      key: 'afteryes',
      title: 'After the yes',
      part: 'Commit',
      earns: ['q1'],
      comm: false,
      time: '10 min',
      goal: 'Protect the decision, set expectations, and earn referrals and reviews.',
      purpose: 'The decision is only safe once they know exactly what happens next and remember why they chose.',
      psychology:
        'Reminding them of their own reasons, in their words, protects against second thoughts. People refer when they feel looked after, right after the decision.',
      coach:
        'Recap everything, walk through install day, remind them why they chose in their words, ask for a referral now and a review after install.',
      keyLines: ['You told me {{top_pain}}, and you wanted {{desired_outcome}}. That’s exactly what this does.'],
      checkIn: {
        q1: 'They know who is coming and what install day looks like.',
        q2: 'They know the scope.',
        q3: 'They know the price, the incentives and the financing.',
      },
      exit: {
        on: true,
        text: 'Signed, scheduled, notes entered.',
        done: ['e_sign', 'e_recapscope', 'e_notes'],
      },
      watchOuts: ['Rushing out after the signature', 'Not asking for a referral', 'Notes entered days later'],
      captures: ['Signed', 'Scheduled', 'Referral asked', 'Notes entered'],
      fields: [
        t('e_sign', 'Sign the agreement and financing'),
        t('e_recapscope', 'Recap scope, price, incentives and install date'),
        t('e_installday', 'Walk through install day'),
        t('e_why', 'Remind them why they chose: their top pain and desired outcome, in their words'),
        t('e_referral', 'Ask for a referral now and a review after install'),
        t('e_notes', 'Enter notes the same day'),
      ],
    }),
  ];
  return {
    id: EXPERT_ID,
    track: 'sales',
    builtin: true,
    name: 'The Expert in the Room: In-Home Sales (12 steps)',
    version: 1,
    rev: 3,
    whatsNew:
      'the “three things” line in the Upfront contract, finish lines on every step, and where a no at step 9 sends the rep',
    parts: EXPERT_PARTS.slice(),
    questions3: EXPERT_QUESTIONS.map(q => Object.assign({}, q)),
    steps,
  };
}
