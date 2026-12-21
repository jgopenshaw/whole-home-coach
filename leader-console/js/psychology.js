/* =========================================================
   Whole-Home Coach ethical sales psychology
   (shared: identical in both apps; load before sales.js, core.js and tenancy.js,
   so the word lists exist before any built-in process is seeded)
   ---------------------------------------------------------
   1. PSY_WORDS: every word list the psychology items and the ethics
      guards listen for, in one place. Edit here, then press
      "Restore built-in version" in the builder to pick them up.
   2. psyItem(): optional checklist items. Each carries a short
      "Psychology:" tip that says what to do and why it is fair to
      the homeowner. They are never required and never rename or
      reword an existing step.
   3. psyTriggers: live coach prompts (homeowner worry, leaning
      toward waiting, a rep monologue through the options, a
      replacement pitch in the first 10 minutes) and the ethics
      guards (pressure lines, scare talk, vague social proof).
   Nothing here imitates a voice or pushes a sale: the method is
   permission, the homeowner's own words, honest numbers and a calm
   close. Counsel should confirm the right-to-cancel wording for each
   state before it is used on calls.
   ========================================================= */
/* A live coach trigger with its defaults (used by every built-in process and by the builder's "Add trigger"). */
function trig(id, o) {
  return Object.assign(
    {
      id,
      kind: 'phrase',
      who: 'anyone',
      phrases: [],
      also: [],
      unless: [],
      scope: 'visit',
      withinMin: null,
      unlessDone: [],
      threshold: 50,
      minWords: 60,
      maxWords: 6,
      repeat: false,
      on: true,
    },
    o
  );
}

const PSY_WORDS = {
  // the homeowner says they are worried: label it before solving it
  worry: [
    'worried',
    'worry',
    'worries',
    'scared',
    'nervous',
    'concerned',
    'afraid',
    'anxious',
    'stressed',
    'stress me',
    'keeps me up',
    'freaks me out',
    'makes me nervous',
  ],
  // the homeowner leans toward waiting
  waiting: [
    'wait until',
    'wait till',
    'hold off',
    'put it off',
    'next year',
    'after summer',
    'after the summer',
    'after winter',
    'after the holidays',
    'not right now',
    'not ready',
    'maybe later',
    'limp it along',
    'get one more year',
    'ride it out',
    'push it off',
  ],
  // a replacement pitch (rep)
  replace: [
    'new system',
    'replace the system',
    'replace your system',
    'replacement',
    'brand new unit',
    'new unit',
    'whole new system',
    'time to replace',
    'needs to be replaced',
    'change out',
    'changeout',
  ],
  // pressure lines (rep): urgency the homeowner did not ask for
  pressure: [
    'today only',
    'only good today',
    'only good for today',
    'expires today',
    'sign today',
    'sign tonight',
    'decide today',
    'decide right now',
    'decide now',
    'price goes up tomorrow',
    'price goes up',
    "won't last",
    'last chance',
    'one time offer',
    'one-time offer',
    'only if you sign',
    'can only hold',
    'have to decide',
    'now or never',
    'manager special',
    'before i leave tonight',
  ],
  // scare talk (rep): fear in place of facts
  scare: [
    'could kill you',
    'kill your family',
    'your family could die',
    'going to explode',
    'could explode',
    'blow up',
    'burn your house down',
    'burn the house down',
    'death trap',
    'time bomb',
    "you'll be sorry",
    'you will be sorry',
    'die any day',
    'fall apart any minute',
    'poison your kids',
  ],
  // vague social proof (rep): claims about unnamed others
  social: [
    'everyone in your neighborhood',
    'all your neighbors',
    'all of your neighbors',
    'everybody is getting',
    'everyone is getting',
    'everyone gets',
    'everybody gets',
    'most people choose',
    'most people go with',
    'nobody picks',
    'no one ever picks',
    'everyone on your street',
  ],
  // social proof is fine when it is specific and checkable
  socialOk: ['review', 'reviews', 'survey', 'percent', '%', 'data', 'last year we'],
};

/* Tips: one line each, written to the rep. */
const PSY_TIPS = {
  permission:
    'Psychology: ask before you start ("Is it OK if I look at everything and then we talk?") and say out loud that "no" is a fine answer. People listen better when they know they can say no.',
  implication:
    'Psychology: after they name a problem, ask what it leads to ("When the upstairs is that hot, what does it do to your evenings?"). Their answer, not your pitch, is what makes it matter.',
  priority:
    'Psychology: ask for their number one priority and write it down in their exact words. Use those words later when you show the options.',
  goodnews:
    'Psychology: tell them what is working well before what is not. Honest good news earns trust for the bad news.',
  recap:
    'Psychology: recap what they told you in their words and ask "Did I get that right?" People commit to what they hear themselves agree to.',
  costwait:
    'Psychology: if they lean toward waiting, give the honest cost of waiting once (what happens, how likely, what it costs), then let them decide. Once, with facts, never as a threat.',
  label:
    'Psychology: name the concern before you answer it ("It sounds like the monthly payment is the worry."). Labeling a feeling lowers it; arguing with it raises it.',
  cancel:
    'Psychology: before they sign, tell them plainly about their right to cancel and how. Confident buyers keep their purchase. Confirm the exact wording for your state with your company.',
  calmclose:
    'Psychology: ask once, plainly ("Which option would you like?"), then stop talking. A calm close respects their decision either way.',
  math: 'Psychology: on systems 10+ years old, show the repair-vs-replace math side by side: repair cost now, likely repairs ahead, monthly cost of each option. Let the numbers speak, not you.',
};
function psyItem(id, key, label, st) {
  return {
    id,
    type: 'task',
    label,
    help: PSY_TIPS[key],
    required: false,
    psych: key,
    st: st || 'Job › Sales checklist (mock)',
  };
}

/* Live triggers, added to the built-in processes when they are seeded. */
const psyTriggers = {
  worry: id =>
    trig(id || 't_psy_worry', {
      label: 'Homeowner says they are worried',
      who: 'homeowner',
      phrases: PSY_WORDS.worry.slice(),
      prompt:
        'Label it before you solve it: "It sounds like {phrase} is weighing on you." Then ask what worries them most.',
    }),
  waiting: id =>
    trig(id || 't_psy_waiting', {
      label: 'Homeowner leans toward waiting',
      who: 'homeowner',
      phrases: PSY_WORDS.waiting.slice(),
      prompt:
        'Give the honest cost of waiting once (what can happen, how likely, what it costs), then let them decide. No pressure.',
    }),
  monologue: (id, words) =>
    trig(id || 't_psy_monologue', {
      kind: 'monologue',
      label: 'Rep talks through the options without a pause',
      scope: 'step',
      minWords: words || 120,
      prompt: 'Pause and ask: "Which of these fits what matters most to you?" Let them talk.',
    }),
  replaceEarly: id =>
    trig(id || 't_psy_replace_early', {
      label: 'Replacement pitch in the first 10 minutes',
      who: 'rep',
      phrases: PSY_WORDS.replace.slice(),
      withinMin: 10,
      prompt: 'Too early for a replacement. Finish discovery and the inspection first; let the findings make the case.',
    }),
  pressure: id =>
    trig(id || 't_psy_pressure', {
      label: 'Ethics: pressure line',
      who: 'rep',
      phrases: PSY_WORDS.pressure.slice(),
      repeat: true,
      ethics: true,
      prompt:
        'Take the pressure off: "{phrase}" pushes them. Say "Take the time you need. The offer is in writing." and stay calm.',
    }),
  scare: id =>
    trig(id || 't_psy_scare', {
      label: 'Ethics: scare talk',
      who: 'rep',
      phrases: PSY_WORDS.scare.slice(),
      repeat: true,
      ethics: true,
      prompt:
        'Facts, not fear: replace "{phrase}" with what you measured and what it means. Real safety issues follow the safety procedure.',
    }),
  social: id =>
    trig(id || 't_psy_social', {
      label: 'Ethics: vague social proof',
      who: 'rep',
      phrases: PSY_WORDS.social.slice(),
      unless: PSY_WORDS.socialOk.slice(),
      ethics: true,
      prompt:
        'Only use social proof you can show (reviews, real numbers). Talk about their home and what they told you instead.',
    }),
  guards: () => [psyTriggers.pressure(), psyTriggers.scare(), psyTriggers.social()],
};
