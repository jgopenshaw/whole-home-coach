// Upgrade 29: the AI's live next question and its guard. Run: deno test --allow-env next_test.ts
import {
  guard,
  NEXT_MODEL,
  nextPrompt,
  nextSystem,
  quotedIn,
  rejectReason,
  SCHEMA,
  takesFallback,
  type NextInput,
} from './next.ts';

const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};
const base = (o: Partial<NextInput> = {}): NextInput => ({
  track: 'sales',
  stage: 'uncover',
  step: 'Deep discovery',
  buyer: 'driver',
  lines: [
    { who: 'rep', text: "Who in the house has the hardest time when it's hot?" },
    { who: 'homeowner', text: "My mom lives with us. She's 82 and the heat really gets to her." },
  ],
  state: {
    must: ['system', 'comfort', 'dust', 'bills', 'household'],
    asked: ['household'],
    topics: { household: { rung: 'facts', pain: 2 } },
    priority: null,
    contract: 'agreed',
    quotes: ['My mom lives with us'],
  },
  rules: { question: 'How does that affect your mom?', rung: 'effect', topic: 'household', why: 'They named someone' },
  principles: null,
  facts: null,
  avoid: ['trust me'],
  ...o,
});

Deno.test('Haiku by default, for speed; no fallback setting for Haiku', () => {
  ok(NEXT_MODEL === 'claude-haiku-5-5' && !takesFallback(NEXT_MODEL), NEXT_MODEL);
  ok((SCHEMA.required as string[]).join() === 'question,rung,topic,why,alternates', 'schema');
});

Deno.test("the system prompt: the six rules, this buyer, the company's principles and don't-say list", () => {
  const s = nextSystem(base());
  ok(
    s.includes('One question. No stacking') &&
      s.includes('Neutral. Never') &&
      s.includes('20 words or fewer') &&
      s.includes('Never state facts'),
    'rules'
  );
  ok(s.includes('as: Get to the point') && s.includes('Short and results-first'), 'buyer');
  ok(s.includes('guiding principles') && s.includes('"trust me"'), 'principles and avoid list');
  ok(nextSystem(base({ buyer: 'neutral' })).includes('Not read yet'), 'no buyer read');
  ok(
    nextSystem(
      base({ buyerData: { style: 'Step by step', backup: null, first: 'How I got there first', detail: null } })
    ).includes('How this customer decides: Step by step'),
    'buyer picks'
  );
});

Deno.test("the prompt: stage, call state, their words, the lines and the rules engine's pick", () => {
  const p = nextPrompt(base());
  ok(
    p.includes('Stage: uncover (discovery') &&
      p.includes('Already asked: household') &&
      p.includes('household: rung facts, pain 2/3'),
    'state'
  );
  ok(
    p.includes('Upfront agreement: agreed') &&
      p.includes('"My mom lives with us"') &&
      p.includes('Homeowner: My mom lives with us'),
    'words'
  );
  ok(p.includes('The rules engine suggests: "How does that affect your mom?" (effect)'), 'rules pick');
  ok(
    nextPrompt(base({ stage: 'commit', state: { priority: 'My mom being okay in the heat' } })).includes(
      '#1 priority, in their words: "My mom being okay in the heat"'
    ),
    'priority'
  );
});

Deno.test('guard: a good question passes; the six rules reject the rest', () => {
  ok(rejectReason('How does that affect your mom?', base()) === null, 'good');
  ok(/rule: .*closed/.test(rejectReason('Did that affect your mom?', base()) || ''), 'closed');
  ok(
    /rule: .*leading/.test(rejectReason('Are you happy with how your mom handles the heat?', base()) || ''),
    'leading'
  );
  ok(
    /rule: .*stacked/.test(
      rejectReason('How does that affect your mom? And how long has it been like that?', base()) || ''
    ),
    'stacked'
  );
  ok(/rule: .*trailing_or/.test(rejectReason('Is it getting worse, or?', base()) || ''), 'trailing or');
  ok(
    /rule: .*telling/.test(rejectReason('We find most systems fail in July. What would you do?', base()) || ''),
    'telling'
  );
  ok(
    /rule: .*budget_early/.test(rejectReason('What budget do you have in mind?', base()) || ''),
    'budget in discovery'
  );
  ok(
    /rule: .*budget_early/.test(
      rejectReason('What budget do you have in mind?', base({ track: 'tech', stage: 'qualify' })) || ''
    ),
    'budget on a tech visit'
  );
  ok(
    rejectReason('Does this fix "My mom lives with us"?', base({ stage: 'present' })) === null,
    'a confirm question with their words, in present'
  );
});

Deno.test('guard: quoted words must be words the homeowner said', () => {
  ok(quotedIn('You said "an oven" and “the couch”. What then?').join('|') === 'an oven|the couch', 'quotes found');
  ok(
    rejectReason('You said "the heat really gets to her". How does that affect your mom?', base()) === null,
    'their words'
  );
  ok(
    /quote not said/.test(
      rejectReason('You said "she can barely breathe". How does that affect your mom?', base()) || ''
    ),
    'invented quote'
  );
  const rep = base({
    lines: [
      { who: 'rep', text: 'Is it "unbearable" upstairs?' },
      { who: 'homeowner', text: 'It gets warm.' },
    ],
  });
  ok(
    /quote not said/.test(rejectReason('You said "unbearable". What does that look like?', rep) || ''),
    "the rep's own words are not their words"
  );
});

Deno.test("guard: the don't-say list", () => {
  ok(rejectReason('Trust me, what would it mean to fix this?', base()) === "don't-say list", 'avoid');
});

Deno.test('guard: the whole answer, tidied; failing alternates dropped', () => {
  const g = guard(
    {
      question: 'How does that affect your mom?',
      rung: 'effect',
      topic: 'household',
      why: 'She named her mom',
      alternates: [
        { text: 'Who has it hardest when that happens?', style: 'softer' },
        { text: "Don't you want her comfortable?", style: 'deeper' },
        { text: 'How does that affect your mom?', style: 'deeper' },
      ],
    },
    base()
  );
  ok(
    g.next && g.next.alternates.length === 1 && g.next.alternates[0].text === 'Who has it hardest when that happens?',
    JSON.stringify(g)
  );
  const bad = guard(
    { question: 'Are you happy with that?', rung: 'effect', topic: 'household', why: 'x', alternates: [] },
    base()
  );
  ok(bad.next === null && /leading/.test(bad.reason || ''), JSON.stringify(bad));
  const odd = guard(
    {
      question: 'How does that affect your mom?',
      rung: 'sideways' as never,
      topic: 'weather' as never,
      why: 'x'.repeat(400),
      alternates: null as never,
    },
    base()
  );
  ok(
    odd.next &&
      odd.next.rung === 'none' &&
      odd.next.topic === 'general' &&
      odd.next.why.length <= 120 &&
      odd.next.alternates.length === 0,
    JSON.stringify(odd)
  );
});

Deno.test('the top rung is "fix"; "tie" from an older phone or answer is read as fix', () => {
  const v = base({ state: { topics: { comfort: { rung: 'tie', pain: 3 } } } });
  ok(nextPrompt(v).includes('comfort: rung fix, pain 3/3'), nextPrompt(v));
  const g = guard(
    { question: 'How does that affect your mom?', rung: 'tie', topic: 'household', why: 'x', alternates: [] },
    base()
  );
  ok(g.next?.rung === 'fix', JSON.stringify(g));
  ok(!JSON.stringify(SCHEMA).includes('"tie"') && nextSystem(base()).includes('then fix'), 'schema and prompt');
});
