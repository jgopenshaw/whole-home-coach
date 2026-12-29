/* Whole-Home Coach Question Engine: The Expert in the Room (the 12-step template): its question library and rules
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded before js/questions.js, which uses it. Pure: no DOM, no network.

   Used only on steps whose questionSet is "expert.<key>" (js/expert.js, and copies of that template). Every other
   template keeps QE_LIBRARY, and an Expert step never uses QE_LIBRARY.

   1. QE_EXPERT: the seed questions, by step and part. Ids are the brief's numbers ("x5.20") and never change.
   2. QE_FLOW, QE_OBJECTION_FLOW: which parts a step goes through, and how many questions each part asks.
   3. qeExpertNext(): the next question on an Expert step. Discovery's ladder is the engine's own (js/questions.js).

   Placeholders: {{live}} ones come from the visit's captures, the rest from Company details. A question with one
   missing uses its `without` wording, or is not shown. Nothing is ever made up. */
/* @server-rules:begin questions-expert */
/* Each row: [number, type, text, options].
   type     open | confirm | permission (these two may be yes/no) | label (a statement, offered as other wording only)
            | scripted (words to say, not a question: the card shows "Say this")
   options  then: the row to ask right after a scripted line; after: words to say after a yes; without: the wording
            when a placeholder is missing; when: shows only then (QE_WHEN); topic; fit: buyer types it suits best;
            isolates: "nothing else" to this one means price is the only open question; allow: rules it may break,
            approved one by one. */
function qeSeed(set, part, stage, rung, rows) {
  return rows.map(([n, type, text, o]) =>
    Object.assign(
      { id: 'x' + n, set, part, stage, rung, topic: 'general', type, text, track: 'sales', tags: [], fit: [] },
      { source: 'seed' },
      stage === 'ladder' ? { topic: 'any' } : {},
      o || {}
    )
  );
}
const QE_EXPERT = [].concat(
  // step 2, Arrive and connect
  qeSeed('arrive', 'opening', 'frame', null, [
    ['2.01', 'open', "Maybe you can tell me a little bit about what's going on first?"],
    ['2.02', 'open', 'What had you reach out to us?'],
    ['2.03', 'open', 'Why did you decide to invite me out today?'],
    ['2.04', 'open', 'What made now the right time to have someone out?'],
    ['2.05', 'open', "What's been on your mind about the system lately?"],
  ]),
  qeSeed('arrive', 'permission', 'frame', null, [['2.06', 'permission', 'Can I ask you a quick question?']]),
  qeSeed('arrive', 'why_us', 'frame', null, [
    ['2.07', 'open', 'Out of all the companies out there, what made you invite us out?'],
    ['2.09', 'open', 'And what else?'],
    ['2.08', 'open', 'What have you heard or read about us that stood out?'],
    ['2.10', 'open', 'What did they tell you about their experience with us?'],
    ['2.11', 'open', 'What matters most to you in the company you choose?'],
    ['2.12', 'open', "When you've had people work in your home before, what made the good ones good?"],
    ['2.13', 'open', "What's gone wrong with contractors you've used in the past?"],
  ]),
  qeSeed('arrive', 'confirm', 'frame', null, [
    [
      '2.14',
      'confirm',
      'So you invited us because {{reason_1}}, {{reason_2}} and {{reason_3}}. Did I get that right?',
      { without: 'So you invited us because {{reason_1}} and {{reason_2}}. Did I get that right?' },
    ],
    ['2.15', 'confirm', "Is it possible we're the company you've been looking for?"],
  ]),
  qeSeed('arrive', 'bids', 'frame', null, [
    ['2.16', 'scripted', "I hear you. That's smart. This is a big decision.", { then: 'x2.17' }],
    ['2.17', 'open', 'When you compare companies, what will you be looking at most?'],
  ]),
  qeSeed('arrive', 'price_guard', 'frame', null, [
    ['2.18', 'confirm', "Sure, but you won't do anything if it doesn't make sense, right?", { allow: ['leading'] }],
    [
      '2.19',
      'scripted',
      "Since we meet your requirements for what a good company looks like, let's just work together to come up with the right solution at the right price.",
    ],
  ]),
  // step 3, Introduction
  qeSeed('introduction', 'facts', 'frame', null, [
    ['3.01', 'open', 'How familiar are you with {{company_name}}?'],
    ['3.02', 'open', 'What do you know about us so far?'],
  ]),
  qeSeed('introduction', 'effect', 'frame', null, [
    ['3.03', 'open', 'You mentioned {{reason_1}}. How important is that to you?'],
    ['3.04', 'open', 'What matters most to you about who works in your home?'],
    ['3.05', 'open', "What would you want to know about the people who'd be in your home?"],
    ['3.06', 'open', "How does that compare with what you've seen from other companies?"],
  ]),
  qeSeed('introduction', 'future', 'frame', null, [
    ['3.07', 'open', 'What questions do you have about us before we go on?'],
    ['3.08', 'confirm', 'Does that sound like a fair way to keep this realistic for you?', { when: 'not_visit' }],
  ]),
  // step 4, Upfront contract: never takes a customer detail
  qeSeed('contract', 'questions', 'frame', null, [
    [
      '4.01',
      'scripted',
      "Usually when people invite me out, they're trying to figure out three things: are we the right company, do we have the right solution, and is the price fair.",
      { then: 'x4.02' },
    ],
    ['4.02', 'confirm', "Does that sound like what you're looking for too?"],
    ['4.03', 'open', 'What else would you want to get out of today?'],
    ['4.04', 'open', 'What would make today a good use of your time?'],
  ]),
  qeSeed('contract', 'terms', 'frame', null, [
    [
      '4.05',
      'scripted',
      "If all three are a yes, we'll pick an install date. If any one is a no, just tell me. That's ok too.",
      { then: 'x4.06' },
    ],
    ['4.06', 'confirm', 'Fair enough?'],
    ['4.07', 'confirm', "Would it be a bad idea to agree that if any one is a no, you'll just tell me?"],
    ['4.08', 'open', 'What would make that feel fair to you?'],
  ]),
  qeSeed('contract', 'time', 'frame', null, [['4.09', 'open', 'How much time do you have set aside for today?']]),
  qeSeed('contract', 'decision_makers', 'frame', null, [
    ['4.10', 'open', 'If all three are a yes, who else would want to be part of the decision?'],
    ['4.12', 'open', 'How do you two usually make decisions like this?'],
  ]),
  qeSeed('contract', 'missing', 'frame', null, [
    [
      '4.11',
      'permission',
      'Can they join us for the last part, when we go over options and price?',
      { when: 'someone_missing' },
    ],
  ]),
  qeSeed('contract', 'bids', 'frame', null, [
    [
      '4.13',
      'confirm',
      "Whether you see one company or five, you're really answering the same three questions. Does that seem fair?",
      { when: 'bids' },
    ],
  ]),
  // step 5, Discovery
  qeSeed('discovery', 'lived', 'situation', null, [
    ['5.01', 'open', 'How long have you lived here?'],
    ['5.02', 'open', 'How long are you planning to stay in the home?'],
  ]),
  qeSeed('discovery', 'household', 'situation', null, [
    ['5.03', 'open', 'Who lives here with you?'],
    ['5.06', 'open', 'How do you usually set the thermostat during the day and at night?'],
    ['5.07', 'open', 'Which rooms do you use the most?'],
  ]),
  qeSeed('discovery', 'system', 'situation', null, [
    ['5.04', 'open', 'How old is the system, as far as you know?'],
    ['5.05', 'open', 'What work has been done on it in the past?'],
  ]),
  qeSeed('discovery', 'must', 'must', null, [
    ['5.10', 'open', 'How has the system been treating you {season}?', { topic: 'system' }],
    ['5.11', 'open', 'Where in the home is it uncomfortable?', { topic: 'comfort' }],
    ['5.12', 'open', 'When is it least comfortable?', { topic: 'comfort' }],
    ['5.13', 'open', 'How much dust do you notice building up between cleanings?', { topic: 'dust' }],
    ['5.14', 'open', 'How do you feel about your summer power bills?', { topic: 'bills' }],
    ['5.15', 'open', 'Who in the home is most sensitive to the heat or dust?', { topic: 'household' }],
    ['5.16', 'open', 'How do you feel about how the system sounds?', { topic: 'noise' }],
    ['5.17', 'open', 'How well is your hot water keeping up?', { topic: 'hot_water' }],
    ['5.18', 'open', 'How do you feel about the water in your home?', { topic: 'water_quality' }],
    [
      '5.19',
      'open',
      "What's your experience been with breakers tripping or lights flickering?",
      { topic: 'electrical' },
    ],
  ]),
  // The Whole-Home Visit only (js/questions-visit.js): the home story, and the areas the must-asks above don't cover
  qeSeed('discovery', 'story', 'situation', null, [
    ['5.110', 'open', 'What have you already replaced or updated?', { when: 'visit' }],
    ['5.111', 'open', "What's next on your list for the house?", { when: 'visit' }],
    ['5.112', 'open', 'What would you hate to have fail without any warning?', { when: 'visit' }],
    ['5.113', 'open', 'When something big needs replacing, how do you like to plan for it?', { when: 'visit' }],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', 'future', [
    ['5.114', 'open', 'If nothing changes, where do you see that heading?', { when: 'visit' }],
  ]),
  qeSeed('discovery', 'missed', 'summary', null, [['5.115', 'open', 'What did I miss?', { when: 'visit' }]]),
  qeSeed('discovery', 'area', 'must', null, [
    ['5.120', 'open', 'When something leaks, where does it usually happen?', { topic: 'plumbing', when: 'visit' }],
    [
      '5.121',
      'open',
      'How does the upstairs feel compared with downstairs in the summer?',
      { topic: 'insulation', when: 'visit' },
    ],
    ['5.122', 'open', 'Which room is the hardest to keep comfortable?', { topic: 'system', when: 'visit' }],
  ]),
  qeSeed('discovery', 'look', 'summary', null, [
    ['5.123', 'open', 'Would it be ok if we took a look at that together?', { when: 'visit' }],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', 'facts', [
    ['5.20', 'open', 'How long has that been going on?'],
    ['5.21', 'open', 'How often does that happen?'],
    ['5.22', 'open', 'How warm does it get in there?', { topic: 'comfort' }],
    ['5.23', 'open', 'When did you first notice it?'],
    ['5.24', 'open', 'Tell me about the last time it happened.'],
    ['5.25', 'open', 'What have you tried so far?'],
    ['5.26', 'open', 'How did that work out?', { when: 'workaround' }],
    ['5.27', 'open', 'When you say "{{quote}}," what does that look like?'],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', 'effect', [
    ['5.30', 'open', 'How is that affecting you?'],
    ['5.31', 'open', "Who's that hardest on?"],
    ['5.32', 'open', 'What was that like?'],
    ['5.33', 'open', 'How does that change how you use {{room}}?', { topic: 'comfort' }],
    ['5.34', 'open', 'How does that affect {{person}}?'],
    ['5.35', 'open', 'What does that cost you, in money or in hassle?'],
    ['5.36', 'open', '{{quote}}. How do you feel about that?'],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', 'future', [
    ['5.40', 'open', 'If nothing changes, what does next summer look like?'],
    ['5.41', 'open', "What's your plan if it goes out in the middle of summer?"],
    ['5.42', 'open', 'How long are you willing to live with that?'],
    ['5.43', 'open', "Where do you see this heading if it's left alone?"],
    ['5.44', 'open', 'You said {{quote}}. If that happened again, what would you do?'],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', 'fix', [
    ['5.50', 'open', 'If that were fixed, what would be different for you?'],
    ['5.51', 'open', 'What would it mean for {{person}} if that were solved?'],
    ['5.52', 'open', 'How would you use {{room}} if it were comfortable?', { topic: 'comfort' }],
    ['5.53', 'open', 'What would solving this be worth to you?'],
    ['5.54', 'open', "Of everything you've mentioned, which matters most to fix?"],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', 'facts', [
    ['5.60', 'open', 'What do you think is causing it?'],
    ['5.61', 'open', 'What have other companies told you about it?'],
    ['5.62', 'open', "What's been done to fix it before?"],
  ]),
  qeSeed('discovery', 'ladder', 'ladder', null, [
    ['5.65', 'label', 'It sounds like {{top_pain}} has really been wearing on you.'],
    ['5.66', 'label', "It seems like {{person}}'s comfort matters a lot to you."],
  ]),
  qeSeed('discovery', 'dig', 'uncover', null, [
    ['5.67', 'open', 'And what else?'],
    ['5.68', 'open', "What's the biggest challenge here for you?"],
  ]),
  qeSeed('discovery', 'outcome', 'outcome', null, [
    ['5.70', 'open', 'If we got this right, what would be different for you?'],
    ['5.71', 'open', 'When this is finished, what has to be true for you to say it was the right call?'],
    ['5.72', 'open', 'What does a perfect outcome look like for you?'],
    ['5.73', 'open', 'What would you want to be able to tell a friend about this project?'],
  ]),
  qeSeed('discovery', 'buyer', 'buyer', null, [
    ['5.75', 'open', 'Would you like my recommendation first, or how I got there first?'],
    ['5.76', 'open', 'How much detail is useful to you, the short version or all of it?'],
  ]),
  qeSeed('discovery', 'decision', 'qualify', null, [
    ['5.80', 'open', 'Who else will live with this decision?'],
    ['5.80b', 'open', 'How do you like to make decisions like this together?', { when: 'not_alone' }],
    ['5.81', 'open', 'Think of your last big purchase for the house. How did you decide?'],
  ]),
  qeSeed('discovery', 'timing', 'qualify', null, [
    ['5.82', 'open', 'What timing are you working with?'],
    ['5.83', 'open', 'What happens if this waits until next season?'],
  ]),
  qeSeed('discovery', 'quotes', 'qualify', null, [
    ['5.84', 'open', 'Who else have you talked to so far?'],
    ['5.85', 'open', "What did you like or not like about what you've seen so far?"],
  ]),
  qeSeed('discovery', 'budget', 'qualify', null, [
    ['5.86', 'open', "When you've done projects like this before, how did you like to handle the investment?"],
    ['5.87', 'open', 'How do you usually prefer to pay for projects like this, all at once or monthly?'],
  ]),
  qeSeed('discovery', 'readiness', 'qualify', null, [
    ['5.88', 'open', 'Is this worth looking at today, or is the timing wrong?'],
  ]),
  qeSeed('discovery', 'recap', 'summary', null, [
    ['5.90', 'confirm', 'You mentioned {{top_pain}}, {{pain_2}} and {{pain_3}}. Did I get that right?'],
    ['5.69', 'confirm', "So what I'm hearing is {{top_pain}}, {{pain_2}} and {{pain_3}}. Did I get that right?"],
  ]),
  qeSeed('discovery', 'priority', 'summary', null, [['5.91', 'open', 'Of those, which matters most to you?']]),
  qeSeed('discovery', 'move_on', 'summary', null, [
    [
      '5.92',
      'permission',
      'Would it be ok if we took a look at the home together, starting with {{room}}?',
      { without: 'Would it be ok if we took a look at the home together?' },
    ],
  ]),
  // step 7, Present findings
  qeSeed('findings', 'recap', 'reframe', null, [
    [
      '7.01',
      'confirm',
      'You mentioned {{top_pain}}, {{pain_2}} and {{pain_3}}. Is that still the order that matters most?',
    ],
  ]),
  qeSeed('findings', 'finding', 'reframe', null, [
    ['7.02', 'confirm', 'Is this the room you were telling me about?', { when: 'room' }],
    ['7.03', 'open', "How does that match what you've been seeing?"],
    ['7.04', 'confirm', 'Does that help explain {{quote}}?'],
    ['7.05', 'label', "It sounds like this is what's been behind {{top_pain}}."],
  ]),
  qeSeed('findings', 'depth', 'reframe', null, [
    ['7.06', 'open', 'Would you like more detail on that, or should I keep moving?', { fit: ['analytical'] }],
    ['7.07', 'open', 'What questions do you have about that?'],
  ]),
  qeSeed('findings', 'reaction', 'reframe', null, [
    ['7.08', 'open', 'What surprises you about that?'],
    ['7.09', 'open', "What concerns you most now that you've seen it?", { fit: ['relater'] }],
  ]),
  qeSeed('findings', 'priority', 'reframe', null, [
    ['7.10', 'open', 'Of everything we looked at, which would you most like to fix?'],
    ['7.11', 'open', "What would it feel like to walk into {{room}} once that's fixed?", { fit: ['socializer'] }],
    ['7.12', 'open', 'Which one should we solve first?', { fit: ['driver'] }],
  ]),
  // step 8, Present options
  qeSeed('options', 'priorities', 'present', null, [
    ['8.01', 'open', 'Which matters more to you: quiet operation or smaller temperature swings?'],
    ['8.02', 'open', 'Which matters more: fresher air or getting rid of hot and cold spots?'],
    ['8.03', 'open', 'Which matters more: better sleep or higher home value?'],
    ['8.04', 'open', 'Which matters more: lower energy cost or lower installed cost?'],
    ['8.05', 'open', 'Which matters more: lowest monthly cost or lowest overall cost?'],
    ['8.06', 'open', 'Which matters more: more comfort or simpler operation?'],
    ['8.07', 'open', 'Which matters more: longer system life or an extended warranty?'],
    ['8.08', 'open', "Which matters more: trouble-free operation or quick response when there's a problem?"],
    ['8.09', 'open', 'Which matters more: lower upfront cost or better service after the sale?'],
  ]),
  qeSeed('options', 'price_range', 'present', null, [
    ['8.10', 'open', 'How does that range sit with what you were expecting?', { when: 'not_visit' }],
  ]),
  qeSeed('options', 'options', 'present', null, [
    ['8.11', 'open', 'How does this one fit what you said about {{priority}}?'],
    ['8.12', 'open', 'Which of these sounds most like what you described when you said {{desired_outcome}}?'],
    ['8.13', 'open', 'What do you like about this option?'],
    ['8.14', 'open', 'What would you change about it?'],
    ['8.15', 'open', 'What questions do you have about how these compare?'],
  ]),
  qeSeed('options', 'narrow', 'present', null, [
    ['8.16', 'open', "Based on what you said matters most, which of these do you think doesn't fit?"],
    ['8.17', 'open', 'Which one do you not want?'],
  ]),
  qeSeed('options', 'check_in', 'present', null, [
    ['8.18', 'confirm', 'Does each of these solve what you told me you wanted solved?'],
  ]),
  // step 9, Check in before price
  qeSeed('checkin', 'company', 'present', null, [
    ['9.01', 'open', 'How do you feel about us as a company so far?'],
    [
      '9.02',
      'confirm',
      'Are we paying attention to the details, communicating well, and taking care of what you need?',
    ],
  ]),
  qeSeed('checkin', 'company_no', 'present', null, [
    ['9.05', 'open', 'What would you need to see to feel good about us?', { when: 'company_no' }],
  ]),
  qeSeed('checkin', 'partner', 'present', null, [
    ['9.03', 'open', 'How comfortable are you with {{lead_source}}?', { when: 'partner' }],
  ]),
  qeSeed('checkin', 'solution', 'present', null, [
    [
      '9.04',
      'confirm',
      'Do these two options fix {{top_pain}} and {{pain_2}}?',
      { without: 'Do these two options fix {{top_pain}}?' },
    ],
  ]),
  qeSeed('checkin', 'solution_no', 'present', null, [
    ['9.06', 'open', "What's missing for this to fully solve {{top_pain}}?", { when: 'solution_no' }],
  ]),
  qeSeed('checkin', 'price', 'present', null, [
    [
      '9.07',
      'permission',
      'So now it just comes down to which one meets your financial needs. Shall we look at that?',
      { when: 'yes_both' },
    ],
  ]),
  // step 10, Investment and close
  qeSeed('close', 'investment', 'commit', null, [['10.01', 'open', 'How does the monthly investment sit with you?']]),
  qeSeed('close', 'choose', 'commit', null, [
    [
      '10.02',
      'open',
      "Now that you're comfortable with the company and the solution, which one do you think is the best fit?",
      { when: 'yes_both' },
    ],
  ]),
  qeSeed('close', 'contract', 'commit', null, [
    ['10.03', 'confirm', "Do you feel like we'd do a good job for you?"],
    ['10.04', 'confirm', 'Does this solve what you wanted solved?'],
    ['10.05', 'confirm', 'Does the investment make sense for what it gives you?'],
  ]),
  qeSeed('close', 'ask', 'commit', null, [
    ['10.11', 'open', 'What, if anything, would keep us from getting you on the calendar?'],
    ['10.07', 'confirm', 'Does this solve it?', { fit: ['driver'], after: "Let's pick a date." }],
    ['10.08', 'confirm', 'Is this the one?', { fit: ['socializer'], after: 'Let me write down what we agreed.' }],
    ['10.09', 'open', 'What would each of you need to feel good about this?', { fit: ['relater'] }],
    ['10.10', 'open', 'Which numbers would you like to check before deciding?', { fit: ['analytical'] }],
  ]),
  qeSeed('close', 'schedule', 'commit', null, [['10.06', 'open', 'Which day works best for the install?']]),
  // step 11, Objections and the office call
  qeSeed('objections', 'back', 'objection', null, [
    [
      '11.01',
      'scripted',
      "I hear you. When we started, we agreed that if the company's right, the solution's right and the price is fair, we'd pick a date.",
      { when: 'agreed' },
    ],
  ]),
  qeSeed('objections', 'think', 'objection', null, [
    ['11.03', 'open', 'What specifically do you want to think through?'],
    ['11.04', 'open', 'What part of it are you unsure about?'],
    ['11.06', 'confirm', "Would it be a bad idea to talk it through now, while I'm here to answer questions?"],
    ['11.05', 'label', "It sounds like something still isn't sitting right."],
  ]),
  qeSeed('objections', 'company', 'objection', null, [
    [
      '11.10',
      'open',
      "Are other bids more about getting enough value, or finding an option we haven't discussed?",
      { when: 'bids' },
    ],
    ['11.12', 'open', 'What happened the last time you got three bids?', { when: 'bids' }],
    ['11.13', 'open', 'What would you need to see from us to feel confident?'],
    ['11.11', 'open', 'What does your gut say about us, about me and about this solution?'],
  ]),
  qeSeed('objections', 'solution', 'objection', null, [
    ['11.22', 'open', 'Which part of the solution are you unsure about?'],
    ['11.20', 'open', 'If this fixes {{top_pain}}, would another product change anything?'],
    ['11.21', 'open', "What would another option need to do that this one doesn't?"],
  ]),
  qeSeed('objections', 'money', 'objection', null, [
    [
      '11.02',
      'confirm',
      "You said you're comfortable with the company and the solution. So is it the money?",
      { when: 'yes_both' },
    ],
  ]),
  qeSeed('objections', 'identify', 'objection', null, [
    ['11.30', 'open', 'Is it the total, the monthly, or something else?'],
    ['11.31', 'open', 'What were you comparing it to?'],
    ['11.32', 'open', 'How far apart are we?'],
    ['11.37', 'label', 'You might be thinking this is more than you planned to spend.'],
  ]),
  qeSeed('objections', 'isolate', 'objection', null, [
    [
      '11.33',
      'open',
      'If the price were where you needed it, what else would keep you from moving forward?',
      { isolates: true },
    ],
  ]),
  qeSeed('objections', 'resolve', 'objection', null, [
    ['11.34', 'open', 'Which matters more to you, a lower monthly or a lower total?', { when: 'isolated' }],
    ['11.35', 'permission', 'Would it help to look at the monthly investment?', { when: 'isolated' }],
  ]),
  qeSeed('objections', 'ask', 'objection', null, [
    ['11.36', 'confirm', 'If we can get it there, would you want to get on the calendar?', { when: 'isolated' }],
  ]),
  qeSeed('objections', 'spouse', 'objection', null, [
    [
      '11.40',
      'open',
      'What do you think {{person}} will want to know?',
      { without: 'What do you think they will want to know?' },
    ],
    ['11.41', 'open', 'What would they say matters most?'],
    ['11.42', 'permission', 'Would it help to call them now and walk through it together?'],
  ]),
  qeSeed('objections', 'timing', 'objection', null, [
    ['11.50', 'open', 'What would need to happen for the timing to be right?'],
    ['11.51', 'open', "What's your plan if it goes out before then?"],
  ]),
  qeSeed('objections', 'mostly_there', 'objection', null, [
    [
      '11.60',
      'scripted',
      "No problem. Why don't I give you a few minutes to talk it over? I need to make a couple of calls anyway.",
    ],
  ]),
  qeSeed('objections', 'office', 'objection', null, [
    ['11.61', 'scripted', 'I have given all the promotions I have available.', { when: 'price_only' }],
    [
      '11.62',
      'permission',
      'Mind if I {{office_call_label}} to see what else we might be able to do?',
      { when: 'price_only' },
    ],
    [
      '11.63',
      'scripted',
      "You agreed in the beginning that if we're the right company, with the right solution and a fair price, we'd do business together. This call is about number three.",
      { when: 'price_agreed' },
    ],
  ])
);

/* ---- the parts of each step: [part, how many questions it asks, why (shown to the rep), the label beside
   "Next question"]. A part whose rows are all gated off, asked or missing words is passed over. ---- */
const QE_ALL = 99;
const QE_FLOW = {
  arrive: [
    ['price_guard', QE_ALL, 'They brought up price: keep the door open', null, 'price_guard'],
    ['bids', 1, 'They are getting other bids: agree first', null, 'bids'],
    ['opening', 2, 'Learn why they called'],
    ['permission', 1, 'Ask permission first', null, 'no_reasons'],
    ['why_us', 3, 'Get two or three reasons, in their words', null, 'no_reasons'],
    ['confirm', QE_ALL, 'Play their reasons back', null, 'reasons'],
  ],
  introduction: [
    ['facts', 1, 'Start with what they know'],
    ['effect', 2, 'Tie it to what matters to them'],
    ['future', QE_ALL, 'Check in before you go on'],
  ],
  contract: [
    ['questions', 1, 'Name the three questions'],
    ['terms', 1, 'Agree the terms'],
    ['bids', 1, 'They are getting other bids'],
    ['time', 1, 'Agree the time'],
    ['decision_makers', 1, 'Find out who decides'],
    ['missing', 1, 'Get everyone there for options and price'],
  ],
  findings: [
    ['recap', 1, 'Their words first'],
    ['finding', 3, 'Tie the finding to what they told you'],
    ['depth', 1, 'Match how much detail they want'],
    ['reaction', 1, 'Hear their reaction'],
    ['priority', 1, 'Find what to fix first'],
  ],
  options: [
    ['priorities', 3, 'What matters most, in pairs'],
    ['price_range', 1, 'Check the range'],
    ['options', 3, 'Tie the option to their words'],
    ['narrow', 1, 'Let them take one away'],
    ['check_in', 1, 'Check the two that are left'],
  ],
  checkin: [
    ['company', 1, 'First yes: the right company'],
    ['company_no', 1, 'Find what the company still needs to show'],
    ['partner', 1, 'The lead came through a partner'],
    ['solution', 1, 'Second yes: the right solution'],
    ['solution_no', 1, 'Find what is missing'],
    ['price', 1, 'Two yeses: now the price'],
  ],
  close: [
    ['investment', 1, 'After you show the net cost'],
    ['choose', 1, 'This one or that one'],
    ['contract', QE_ALL, 'Back to what you agreed up front'],
    ['ask', 1, 'Ask for the decision'],
    ['schedule', 1, 'Pick the date'],
  ],
};
const QE_SITUATION_FLOW = [
  ['lived', 1, 'Their home today'],
  ['household', 1, 'Their home today'],
  ['system', 2, 'Their system today'],
];
const QE_QUALIFY_FLOW = [
  ['decision', 2, 'Who decides, and how'],
  ['timing', 1, 'Their timing', null, 'no_timing'],
  ['quotes', 1, 'Who else they have seen', null, 'no_quotes'],
  ['budget', 1, 'How they like to handle the investment', null, 'no_budget'],
  ['readiness', 1, 'Is it worth looking at today'],
];
const QE_SUMMARY_FLOW = [
  ['recap', 1, 'Recap in their words'],
  ['priority', 1, 'Get their #1 priority, in their words', null, 'no_priority'],
  ['move_on', 1, 'Ask permission to look at the home'],
];
const QE_BACK = ['back', 1, 'Back to what you agreed up front'];
const QE_THINK = [QE_BACK, ['think', 2, 'Find which question is open'], ['mostly_there', 1, 'Give them room']];
const QE_COMPANY = [QE_BACK, ['company', 2, 'Is it the company?']];
const QE_SOLUTION = [QE_BACK, ['solution', 2, 'Is it the solution?']];
const QE_TIMING = [QE_BACK, ['timing', 2, 'Is it the timing?']];
/* By objection kind (QE_OBJ, plus skeptic and wait), and by the open question the rep picked. */
const QE_OBJECTION_FLOW = {
  think: QE_THINK,
  company: QE_COMPANY,
  quotes: QE_COMPANY,
  skeptic: QE_COMPANY,
  solution: QE_SOLUTION,
  repair: QE_SOLUTION,
  spouse: [QE_BACK, ['spouse', QE_ALL, 'Help them bring the other person in']],
  timing: QE_TIMING,
  wait: QE_TIMING,
  price: [
    QE_BACK,
    ['money', 1, 'Find which question is open', 'Price: Identify'],
    ['identify', 1, 'Find what the gap is', 'Price: Identify'],
    ['isolate', 1, 'Make sure price is the only thing left', 'Price: Isolate'],
    ['resolve', 1, 'Solve the part that is in the way', 'Price: Resolve'],
    ['ask', 1, 'Ask again', 'Price: Ask'],
    ['office', QE_ALL, 'They said the company and the solution are right; price isolated', 'Price: Ask'],
  ],
};
const QE_OFFICE_CHIP = 'Price is the only open question';
const QE_OFFICE_NOTE = 'Any extra incentive must be real and within your company’s rules.';

/* The parts of Discovery (step 5), in order. The rep sees them above the question. */
const QE_SUBS = [
  ['situation', 'Situation'],
  ['must', 'Must-asks'],
  ['ladder', 'The ladder'],
  ['outcome', 'Outcome'],
  ['qualify', 'Qualify'],
  ['summary', 'Summary'],
];
/* Extra must-asks when the template's whole-home switch is on (off by default). */
const QE_WHOLE_HOME = [
  ['noise', 'Noise'],
  ['hot_water', 'Hot water'],
  ['water_quality', 'Water quality'],
  ['electrical', 'Electrical'],
];
const QE_THEIR_WORDS = [
  'reason_1',
  'reason_2',
  'reason_3',
  'top_pain',
  'pain_2',
  'pain_3',
  'quote',
  'desired_outcome',
  'priority',
];
const QE_NOTHING_ELSE =
  /^\W*((no|nope|well|honestly|oh|um|uh)\W+)*(no|nope|nothing|none|not really|that'?s (it|all|the only)|(it'?s )?(just|only) the (price|money|cost))\b/i;
const QE_ALONE =
  /\b(just|only) (me|myself)\b|\b(no ?body|no one)\b|\bby myself\b|\bit'?s (just )?my (call|decision)\b/i;
const QE_PRICE_EARLY = /\bdepends (up)?on (your|the) price\b/i;

/** Turn the Expert rules on for a step, or off with null.
    x: {key, whole, partner, vals: {placeholder: text}, done: {sub-stage: true}, company, solution: 'yes'|'no'|null,
        open: an objection kind or null, isolated, agreed, bids, priceEarly, missing, has: {timing, quotes, budget},
        kept: [topics of the pains the rep kept, their #1 first]} */
function qeSetExpert(s, x) {
  const was = s.expert || {};
  const known = x && (QE_FLOW[x.key] || x.key === 'discovery' || x.key === 'objections');
  s.expert = known ? Object.assign({ vals: {}, done: {}, has: {} }, x) : null;
  if (known) s.visit = x.visit ? qeVisitSet(x.visit) : null; // stays on the steps that have no questions of their own
  if (!s.expert) return s;
  // step 11 works on what they just raised, not on something from early in the visit
  if (x.key === 'objections' && was.key !== 'objections')
    s.objection = (s.lastAnswer && s.lastAnswer.objection) || null;
  if (x.open && (x.open !== was.open || !s.objection)) s.objection = x.open; // the rep's pick wins
  // a pain the rep kept is a pain, also when it was typed in and never heard
  for (const k of (x.kept || []).filter(k => k || !s.visit)) {
    const T = qeTopic(s, k);
    T.pain = Math.max(T.pain, 1);
    T.opened = true;
  }
  return s;
}
const qeIsolated = s => s.isolated === true || !!s.expert.isolated;
/** Company and solution are both a yes, and nothing but the price is left. */
function qePriceOnly(s) {
  const x = s.expert;
  return !!x && x.company === 'yes' && x.solution === 'yes' && qeIsolated(s);
}
const QE_WHEN = {
  yes_both: (s, x) => x.company === 'yes' && x.solution === 'yes',
  company_no: (s, x) => x.company === 'no',
  solution_no: (s, x) => x.solution === 'no',
  isolated: s => qeIsolated(s),
  visit: (s, x) => !!x.visit,
  not_visit: (s, x) => !x.visit, // The Whole-Home Visit shows no price before step 10, and has no office call
  price_only: (s, x) => !x.visit && qePriceOnly(s),
  price_agreed: (s, x) => QE_WHEN.price_only(s, x) && QE_WHEN.agreed(s, x), // it quotes the upfront agreement
  partner: (s, x) => !!x.partner,
  agreed: (s, x) => s.contract === 'agreed' || !!x.agreed,
  bids: (s, x) => !!s.heardBids || !!x.bids,
  price_guard: (s, x) => !!s.heardPriceEarly || !!x.priceEarly,
  someone_missing: (s, x) => !!x.missing,
  room: (s, x) => !!String(x.vals.room || '').trim(),
  reasons: (s, x) => !!String(x.vals.reason_1 || '').trim() && !!String(x.vals.reason_2 || '').trim(),
  no_reasons: (s, x) => !String(x.vals.reason_3 || '').trim(),
  workaround: s => !!(s.lastAnswer && s.lastAnswer.signals.includes('workaround')),
  not_alone: s => !s.decidesAlone,
  no_timing: (s, x) => !x.has.timing,
  no_quotes: (s, x) => !x.has.quotes,
  no_budget: (s, x) => !x.has.budget,
  no_priority: s => !s.priorityAsked,
};
const qeWhen = (s, w) => !w || QE_WHEN[w](s, s.expert);
const qeExpertRow = id => QE_EXPERT.find(q => q.id === id) || null;
/** The questions that may show on this step now, with the company's own. Every step can also meet an objection. */
function qeExpertRows(s) {
  if (!s.expert) return [];
  return QE_EXPERT.concat(QE_CUSTOM.expert).filter(
    q => (q.set === s.expert.key || q.set === 'objections') && qeWhen(s, q.when)
  );
}
/** A text with its placeholders filled, or null when one is missing. The homeowner's words go in quotes. */
function qeExpertFillText(text, s, topic) {
  const vals = (s.expert && s.expert.vals) || {};
  const latest = list => list.filter(x => x.topic === topic).slice(-1)[0] || list.slice(-1)[0] || {};
  let missing = false;
  const out = String(text || '')
    .replace('{season}', qeSeason(s))
    .replace(/(["“]?)\{\{\s*([a-z0-9_]+)\s*\}\}/g, (m, open, k) => {
      // what they just said beats what was typed in earlier; words about health, loss or money trouble are not played back
      const heard =
        k === 'quote'
          ? latest(s.quotes.filter(x => !QE_NO_MIRROR.test(x.text))).text
          : k === 'person'
            ? latest(s.people).your
            : null;
      const v = String(heard || vals[k] || '').trim();
      if (!v) missing = true;
      if (k === 'person' || k === 'room')
        return open + v.replace(/\b(my|our|their)\b/gi, 'your').replace(/^(the|a|an)\b/i, w => w.toLowerCase());
      if (!QE_THEIR_WORDS.includes(k)) return open + v;
      const said = v.replace(/[.!?]+$/, '').replace(/"/g, '');
      return open ? open + said : `"${said}"`;
    });
  return missing ? null : out;
}
function qeExpertFill(q, s, topic) {
  if (q.company && q.text.includes('{{person}}')) {
    const your = qeExpertFillText('{{person}}', s, topic);
    if (!your || !qePersonFits(q.text, your)) return null;
  }
  return qeExpertFillText(q.text, s, topic) || (q.without ? qeExpertFillText(q.without, s, topic) : null);
}
/** The six rules on one row (filled in). A scripted line or a label is not a question, so only its follow-up is checked. */
function qeRowOk(q, text, s) {
  if (q.type === 'label') return true;
  if (q.type === 'scripted') return !q.then || qeRowOk(qeExpertRow(q.then), qeExpertRow(q.then).text, s);
  const allow = (q.allow || []).concat(
    'long_for_buyer',
    q.type === 'confirm' || q.type === 'permission' ? ['closed'] : []
  );
  return !qeCheckQuestion(text, s).flags.some(f => !allow.includes(f.type));
}
/** The template row whose question the rep just asked, or null. Compares the question sentence only; one with a blank
    (their own words) matches on the words around the blank. rows: the questions to look in, if not the template's. */
function qeTemplateRow(text, rows) {
  const words = t =>
    String(t)
      .toLowerCase()
      .replace(/’/g, "'")
      .match(/[a-z']+/g) || [];
  for (const said of qeAsks(text)) {
    const heard = new Set(words(said));
    for (const q of rows || QE_EXPERT) {
      const ask = qeAsks(q.text).pop();
      if (!ask) continue;
      const own = words(ask.replace(/\{\{\w+\}\}/g, ' '));
      if (ask.includes('{{') ? own.length >= 4 && own.every(w => heard.has(w)) : qeSim(said, ask, true) >= 0.8)
        return q;
    }
  }
  return null;
}
/** The habits a line may show because the template itself asks it that way. */
function qeAllowed(text, s) {
  const row = s.expert || s.knowTemplate ? qeTemplateRow(text) : null;
  if (!row) return [];
  const yesNo = { confirm: ['closed'], permission: ['closed'], scripted: ['closed', 'long', 'not_question'] }[row.type];
  return (row.allow || []).concat(yesNo || []);
}
/** The next question of a flow, with what else could be asked in the same part. Changes nothing. */
function qeFlowPick(s, set, flow) {
  for (const [part, n, why, label, when] of flow) {
    if (!qeWhen(s, when)) continue;
    const rows = QE_EXPERT.filter(q => q.set === set && q.part === part);
    if (rows.filter(q => q.type !== 'label' && s.asked.includes(q.id)).length >= n) continue;
    const suits = q => (!q.fit.length ? 1 : q.fit.includes(s.buyer) ? 0 : 2);
    const open = rows
      .filter(q => qeWhen(s, q.when))
      .map(q => ({ q, text: qeExpertFill(q, s, null) }))
      .filter(r => r.text && !s.asked.includes(r.q.id) && qeRowOk(r.q, r.text, s))
      .sort((a, b) => suits(a.q) - suits(b.q));
    const first = open.find(r => r.q.type !== 'label');
    if (first) return { first, rest: open.filter(r => r !== first && r.q.id !== first.q.then), why, label, part };
  }
  return null;
}
/** Other wording: a label first when there is one, then what is left of the part. */
function qeFlowAlternates(rest) {
  const say = rest.find(r => r.q.type === 'label');
  const ask = rest.filter(r => r.q.type !== 'label' && r.q.type !== 'scripted');
  return (say ? [say, ask[0]] : ask.slice(0, 2))
    .filter(Boolean)
    .map((r, i) => ({ text: r.text, style: r.q.type === 'label' ? 'say' : i ? 'deeper' : 'softer', id: r.q.id }));
}
/** "Which matters more: fresher air or lower cost?" gives the two choices: ['Fresher air', 'Lower cost']. */
function qePair(q) {
  const m = q.part === 'priorities' && /:\s*(.+?) or (.+)\?$/.exec(q.text);
  return m ? [m[1], m[2]].map(x => x.charAt(0).toUpperCase() + x.slice(1)) : null;
}
function qeFlowNext(s, set, flow) {
  const p = qeFlowPick(s, set, flow);
  if (!p) return null;
  const pair = qePair(p.first.q);
  const { q, text } = p.first,
    then = q.then ? qeExpertRow(q.then).text : null,
    office = p.part === 'office';
  s.lastSuggestion = { id: q.id, text: then ? text + ' ' + then : text };
  return {
    question: text,
    then,
    after: q.after || null,
    scripted: q.type === 'scripted',
    inOrder: true,
    id: q.id,
    alternates: q.type === 'scripted' ? [] : qeFlowAlternates(p.rest),
    rung: null,
    topic: 'general',
    stage: q.stage,
    why: p.why,
    label: p.label || (pair && qePairCount(s, set, p.part, flow)) || null,
    pair,
    chip: office ? QE_OFFICE_CHIP : null,
    note: office ? QE_OFFICE_NOTE : null,
    buyer: s.buyer,
    how: (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).how,
    source: 'rules',
  };
}

/** "2 of 3": which of the part's questions this is. */
function qePairCount(s, set, part, flow) {
  const of = flow.find(f => f[0] === part)[1],
    n = QE_EXPERT.filter(q => q.set === set && q.part === part && s.asked.includes(q.id)).length;
  return `${n + 1} of ${of}`;
}

/* ---- mirroring: their last few words, said back as a question. A tip in Discovery, never on something painful. ---- */
const QE_NO_MIRROR =
  /\b(sick|ill|hospital|surgery|asthma\w*|allerg\w*|doctor|passed away|funeral|widow\w*|grief|griev\w*|laid off|afford|struggl\w*|behind on|tight on money|money('?s| is) tight|bankrupt\w*|chemo\w*|stroke|heart|oxygen|breath\w*|pregnan\w*|disab\w*|migraine\w*|headaches?|health|pain|we lost|lost (him|her|my|our))\b/i;
const QE_MIRROR_TAIL =
  /[\s,]+(up there|down there|in there|out there|there|you know|i guess|i think|though|too|anyway|right now|now|honestly|really|basically)$/i;
const QE_MIRROR_WEAK = new Set(
  "a an the up down out off over and but or so of in on at to for from with by as that this is it's its was were are be been am it he she we i i'm i've i'd they you there just very my our your his her their then than when if because about into gets got get has have had do does did".split(
    ' '
  )
);
function qeMirror(text) {
  const t = String(text || '').trim();
  if (QE_NO_MIRROR.test(t) || QE_SENSITIVE.test(t) || /\?\s*$/.test(t)) return null;
  // the last sentence, without the words people trail off with
  let c = (t.match(/[^.!?;]+/g) || []).pop() || '';
  c = c.trim().replace(/[,\s]+$/, '');
  while (QE_MIRROR_TAIL.test(c)) c = c.replace(QE_MIRROR_TAIL, '');
  const all = c.split(/\s+/).filter(Boolean);
  if (all.length < 3) return null;
  let w = all.slice(-3).map(x => x.replace(/^["“”(]+|["“”),:]+$/g, ''));
  const key = w.findIndex(x => /^(all|every|never|like|no)$/i.test(x));
  if (key > 0) w = w.slice(key);
  while (w.length && QE_MIRROR_WEAK.has(w[0].toLowerCase().replace('’', "'"))) w = w.slice(1);
  if (!w.length || QE_MIRROR_WEAK.has(w[w.length - 1].toLowerCase().replace('’', "'"))) return null;
  if (/^(me|us|i|myself|ourselves)$/i.test(w[w.length - 1])) return null;
  const out = w.join(' ').replace(/\b(my|our)\b/gi, 'your');
  return out.charAt(0).toUpperCase() + out.slice(1) + '?';
}

/* ---- what the engine hears on an Expert step ---- */
/** The rep asked a library question (or a scripted line, with the question after it). */
function qeExpertAsked(s, q) {
  if (q.then && !s.asked.includes(q.then)) s.asked.push(q.then);
  if (q.isolates) s.awaitIsolated = true;
}
/** An answer to a home fact, buyer or qualify question is information: "my wife and two kids" is not a pain, and
    "we talked to one other company" is not an objection. Strong words still are. */
function qeJustFacts(s, a) {
  const row = s.expert && s.lastRep && s.lastRep.lib ? qeExpertRow(s.lastRep.lib) : null;
  return (
    !!row &&
    ['situation', 'buyer', 'qualify'].includes(row.stage) &&
    !a.signals.some(x => ['vivid_word', 'future_worry', 'past_event'].includes(x))
  );
}
function qeExpertHeard(s, text, a) {
  const x = s.expert;
  if (!x) return;
  if (s.lastRep && s.lastRep.lib === 'x5.80') s.decidesAlone = QE_ALONE.test(text);
  if (qeJustFacts(s, a)) {
    a.objection = null;
    a.signals = a.signals.filter(y => y !== 'objection' && y !== 'surface');
  }
  if (a.objection === 'quotes') s.heardBids = true;
  if ((a.objection === 'price' || QE_PRICE_EARLY.test(text)) && qeBeforeQualify(s)) s.heardPriceEarly = true;
  // the answer to the isolating question: is price the only thing left?
  if (a.objection && a.objection !== 'price') s.isolated = false;
  else if (s.awaitIsolated)
    s.isolated =
      (QE_NOTHING_ELSE.test(text) && !/\b(but|except|although|besides)\b/i.test(text)) ||
      (!!a.tapped && a.signals.includes('buying_signal'));
  s.awaitIsolated = false;
}

/* ---- the next question ---- */
/** Budget and financing questions wait for Discovery's Qualify. */
function qeBeforeQualify(s) {
  const k = s.expert && s.expert.key;
  return ['arrive', 'introduction', 'contract'].includes(k) || (k === 'discovery' && !s.qualify);
}
function qeObjectionNext(s, kind) {
  const flow = QE_OBJECTION_FLOW[kind];
  if (!flow) return null;
  // something besides price is in the way: find it instead of working the price
  if (kind === 'price' && s.isolated === false && !s.expert.isolated)
    return qeFlowNext(s, 'objections', QE_OBJECTION_FLOW.think);
  return qeFlowNext(s, 'objections', flow);
}
function qeExpertNext(s) {
  const x = s.expert,
    a = s.lastAnswer;
  if (x.key === 'objections') return qeObjectionNext(s, s.objection);
  const raised =
    a && (a.objection || (a.signals.includes('skeptic') ? 'skeptic' : a.signals.includes('wait_plan') ? 'wait' : null));
  if (raised) {
    // early on, price and other bids have their own lines, and price is not worked before Qualify
    const early = qeBeforeQualify(s);
    const r =
      early && raised === 'price'
        ? qeFlowNext(s, 'arrive', [QE_FLOW.arrive[0]])
        : early && raised === 'quotes'
          ? qeFlowNext(s, 'arrive', [QE_FLOW.arrive[1]])
          : qeFlowNext(
              s,
              'objections',
              (QE_OBJECTION_FLOW[raised] || []).filter(p => p[0] !== 'office')
            );
    if (r) return r;
  }
  if (s.visit && x.key === 'discovery') return qeVisitNext(s);
  return x.key === 'discovery' ? qeExpertDiscovery(s) : qeFlowNext(s, x.key, QE_FLOW[x.key]);
}
/** Discovery, in the brief's order: a buying signal, the ladder on what they just opened, an open ladder, then
    situation, must-asks, desired outcome, buyer check, qualify and summary. */
function qeExpertDiscovery(s) {
  const a = s.lastAnswer,
    done = s.expert.done;
  if (a && a.signals.includes('buying_signal')) {
    const r = qeSummaryNext(s);
    if (r) return r;
  }
  if (a && a.signals.includes('surface')) {
    const r = qeDigNext(s, a);
    if (r) return r;
  }
  if (!done.ladder) {
    const r = qeLadderNext(s, a && qeJustFacts(s, a) ? null : a, 'fix');
    if (r) return r;
  }
  if (!done.situation) {
    const r = qeFlowNext(s, 'discovery', QE_SITUATION_FLOW);
    if (r) return r;
  }
  if (!done.must)
    for (const k of qeMustKeys(s))
      if (!qeMustAsked(s, k)) {
        const rows = qePool(s, 'must', null).filter(q => q.topic === k);
        const r = qeOut(s, qeRank(s, rows, k), { topic: k, stage: 'must', why: 'Must-ask: ' + QE_TOPIC_LABEL[k] });
        if (r) return Object.assign(r, { must: true });
      }
  if (!done.outcome && !qePartAsked(s, 'outcome')) {
    const r = qeOut(s, qeRank(s, qePool(s, 'outcome', null), 'general'), {
      stage: 'outcome',
      why: 'Ask what they want',
    });
    if (r) return r;
  }
  if (!done.qualify) {
    const buyer = qeFlowNext(s, 'discovery', [['buyer', QE_ALL, 'Find out how they like to hear it']]);
    if (buyer) return buyer;
    s.qualify = true;
    const r = qeFlowNext(s, 'discovery', QE_QUALIFY_FLOW);
    if (r) return r;
  }
  return qeSummaryNext(s);
}
/** "It's fine": dig, never agree. */
function qeDigNext(s, a) {
  const row = { comfort: 'x5.12', system: 'x5.05' }[a.topic];
  const rows = [row && qeExpertRow(row), qeExpertRow('x5.68'), qeExpertRow('x5.67')].filter(Boolean);
  const r = qeOut(s, qeRank(s, rows, null), { rung: 'facts', topic: a.topic, stage: 'uncover', why: QE_WHY.surface });
  return r;
}
/** The recap needs their three pains; without them it uses the words the engine heard. */
function qeSummaryNext(s) {
  const recap = qeFlowPick(s, 'discovery', [QE_SUMMARY_FLOW[0]]);
  if (!s.summarized && !recap && !qePartAsked(s, 'recap')) {
    const sm = qeSummary(s);
    if (sm.items.length) {
      const r = qeMk(s, 'summary.recap', sm.text, 'Recap in their words', 'summary');
      if (r) return Object.assign(r, { inOrder: true });
    }
  }
  return qeFlowNext(s, 'discovery', s.summarized ? QE_SUMMARY_FLOW.slice(1) : QE_SUMMARY_FLOW);
}
const qePartAsked = (s, part) =>
  s.covered.includes(part) || QE_EXPERT.concat(QE_CUSTOM.expert).some(q => q.part === part && s.asked.includes(q.id));

/* ---- Discovery's must-asks and sub-stages ---- */
const qeWholeHome = s => (s.expert && s.expert.whole ? QE_WHOLE_HOME.map(x => x[0]) : []);
/** Every must-ask for this visit. The Expert template asks all five of every buyer, then the whole-home ones. */
function qeMustKeys(s) {
  if (s.visit) return qeVisitMust(s, qeWide(s));
  if (!s.expert) return (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).must;
  return QE_MUSTASK_KEYS.concat(qeWholeHome(s));
}
const qeMustAsked = (s, k) =>
  s.visit && qeAreaOf(k)
    ? qeTalked(s, qeAreaOf(k))
    : !!(s.topics[k] && s.topics[k].asked) || s.asked.includes('must.' + k);
/** Which sub-stage a suggestion belongs to. */
function qeSubOf(r) {
  if (r && r.visitStage) return r.visitStage;
  const at = { situation: 'situation', must: 'must', outcome: 'outcome', buyer: 'outcome' };
  return r ? at[r.stage] || (['qualify', 'summary'].includes(r.stage) ? r.stage : 'ladder') : null;
}
/** The strip above the question: [{key, label, done, now, n, of}]. */
function qeSubProgress(s, now) {
  if (!s.expert || s.expert.key !== 'discovery') return [];
  if (s.visit) return qeVisitProgress(s, now);
  const must = qeMustKeys(s),
    n = must.filter(k => qeMustAsked(s, k)).length,
    top = qeTopPain(s),
    tick = s.expert.done;
  const done = {
    situation: tick.situation || !qeFlowPick(s, 'discovery', QE_SITUATION_FLOW),
    must: tick.must || n === must.length,
    ladder: tick.ladder || (!!top && QE_RANK[s.topics[top].rung] >= QE_RANK.future),
    outcome: tick.outcome || qePartAsked(s, 'outcome'),
    qualify: tick.qualify || (!!s.qualify && !qeFlowPick(s, 'discovery', QE_QUALIFY_FLOW)),
    summary: tick.summary || (s.summarized && s.priorityAsked),
  };
  return QE_SUBS.map(([key, label]) => ({
    key,
    label,
    done: !!done[key],
    now: key === now,
    n: key === 'must' ? n : null,
    of: key === 'must' ? must.length : null,
  }));
}
/* @server-rules:end questions-expert */
