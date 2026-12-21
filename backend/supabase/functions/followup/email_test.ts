// Part 21: the follow-up email and the guiding principles. Run: deno test --allow-env email_test.ts
const assertEquals = (a: unknown, b: unknown, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ' ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
const assert = (c: unknown, m = 'assert') => {
  if (!c) throw new Error(m);
};
const assertStringIncludes = (t: string, s: string) => {
  if (!t.includes(s)) throw new Error('missing ' + JSON.stringify(s));
};
import { buildEmailPrompt, SCHEMA, systemPrompt, tidyEmail, type Email, type EmailInput } from './email.ts';
import { summarySystem } from './summary.ts';
import { analysisSystem } from './analyze.ts';
import { draftSystem } from '../copilot/draft.ts';
import { DEFAULT_PRINCIPLES, ETHICS, principlesBlock, principlesText } from '../_shared/principles.ts';

const visit: EmailInput = {
  company: 'Sample Home Services',
  employee: 'Jordan Ellis',
  track: 'tech',
  visitType: null,
  outcome: 'Thinking it over',
  soldAmount: null,
  customerFirst: 'Karen',
  startedAt: '2026-12-11T15:00:00Z',
  checklist: [
    {
      label: 'Run capacitor',
      item_id: 'cap',
      value: { r: 'fail', v: 5.9, note: 'rated 7.5' },
      passed: false,
      unit: 'µF',
    },
  ],
  options: [
    { title: 'Fix what we found', price: 389, chosen: false },
    { title: 'Repair and protect', price: 617, chosen: false },
  ],
  priorities: [{ topic: 'upstairs too hot', rank: 1 }],
  transcript: [{ start_ms: 65000, speaker: 'customer', text: 'The upstairs is way too hot.', tone: 'emphatic' }],
  transcriptSource: 'full recording',
  summary: {
    headline: 'Weak capacitor, thinking it over',
    decision: 'Wants to talk it over at home',
    cares_about: [
      { topic: 'Upstairs comfort', detail: 'Bedrooms too hot at night', quote: 'The upstairs is way too hot.' },
    ],
    findings: [{ item: 'Run capacitor', detail: '5.9 of 7.5 µF', urgency: 'now' }],
    options_shown: [{ name: 'Fix what we found', price_text: '$389', chosen: false }],
    next_step: { what: 'Call to answer questions', who: 'the employee', when: 'Friday' },
  },
  review: {
    priorities: [
      { topic: 'upstairs too hot', why: 'raised three times, stressed' },
      { topic: 'monthly budget', why: null },
    ],
    objections: [{ objection: 'Wants to talk to spouse', response: 'Offered to send options', resolved: false }],
    followup_actions: [{ what: 'Call Friday', who: 'employee', when: 'Friday' }],
  },
  principles: null,
};

Deno.test('email prompt builds on the visit, the summary and the review', () => {
  const p = buildEmailPrompt(visit);
  assertStringIncludes(p, 'Customer first name: Karen');
  assertStringIncludes(p, 'Run capacitor (now): 5.9 of 7.5 µF');
  assertStringIncludes(p, '- upstairs too hot (raised three times, stressed)');
  assertStringIncludes(p, '- Wants to talk to spouse · still open · answered with: Offered to send options');
  assertStringIncludes(p, 'Next step: Call to answer questions · the employee · Friday');
  assertStringIncludes(buildEmailPrompt({ ...visit, summary: null }), 'No summary yet');
});

Deno.test(
  "every AI gets the principles, the method and the fixed ethics; a company's own text replaces only the principles",
  () => {
    for (const sys of [systemPrompt(null), summarySystem(null), analysisSystem(null), draftSystem(null)]) {
      assertStringIncludes(sys, 'Our foundation: care, honesty and quality.');
      assertStringIncludes(sys, 'Are we the right company?');
      assertStringIncludes(sys, 'No false urgency');
      assertStringIncludes(sys, 'No fake social proof');
      assertStringIncludes(sys, 'do not quote or recite them');
    }
    const own = systemPrompt('We are Acme. Honesty first.');
    assertStringIncludes(own, 'We are Acme. Honesty first.');
    assert(!own.includes('Are we the right company?'));
    assertStringIncludes(own, ETHICS); // the ethics rules can't be edited away
    assertEquals(principlesText('   '), DEFAULT_PRINCIPLES);
    assertEquals(principlesText('x'.repeat(20000)).length, 12000);
    assert(principlesBlock(null).indexOf('<principles>') < principlesBlock(null).indexOf('</principles>'));
  }
);

Deno.test('tidyEmail keeps the answer inside what the apps expect', () => {
  const e = tidyEmail({
    subject: 'Your visit\nand the upstairs heat!',
    body: '**Hi Karen**,\n\n\n\nThanks.\r\n',
    built_on: [1, 2, 3, 4, 5].map(n => ({ customer_need: 'n' + n, our_answer: 'a' })),
    three_questions: { right_company: 'x', right_solution: '', fair_price: '' },
    back_pocket: [
      { concern: '', guiding_question: '', answer: '' },
      { concern: 'Price', guiding_question: 'What budget did you have in mind?', answer: 'Options from $389' },
    ],
    check_before_sending: ['', 'Confirm Friday'],
  } as Email);
  assertEquals(e.subject, 'Your visit and the upstairs heat');
  assertEquals(e.body, 'Hi Karen,\n\nThanks.');
  assertEquals(e.built_on.length, 4);
  assertEquals(
    e.back_pocket.map(b => b.concern),
    ['Price']
  );
  assertEquals(e.check_before_sending, ['Confirm Friday', 'The email is 3 words; aim for 120 to 250.']);
  assertEquals(tidyEmail({} as Email).subject, 'Your visit today');
});

Deno.test('schema: strict objects, every property required', () => {
  const walk = (o: Record<string, unknown>) => {
    if (o.type === 'object') {
      assertEquals(o.additionalProperties, false);
      assertEquals(new Set(o.required as string[]), new Set(Object.keys(o.properties as object)));
      for (const v of Object.values(o.properties as Record<string, Record<string, unknown>>)) walk(v);
    }
    if (o.type === 'array') walk(o.items as Record<string, unknown>);
  };
  walk(SCHEMA as unknown as Record<string, unknown>);
});

Deno.test('subject under 60 characters, no exclamation marks anywhere, a note outside 120 to 250 words', () => {
  const long = 'Your heat pump check, the upstairs bedrooms and what we found in the attic today';
  const words = (n: number) => Array(n).fill('word').join(' ');
  const e = tidyEmail({
    subject: long,
    body: 'Great to meet you! ' + words(140),
    built_on: [],
    three_questions: { right_company: '', right_solution: '', fair_price: '' },
    back_pocket: [],
    check_before_sending: [],
  });
  assert(e.subject.length < 60 && !/[,\s]$/.test(e.subject), e.subject);
  assert(!/!/.test(e.body) && e.body.startsWith('Great to meet you.'), e.body.slice(0, 40));
  assertEquals(e.check_before_sending, [], 'inside the range: no note');
  assert(
    /aim for 120 to 250/.test(tidyEmail({ subject: 'x', body: words(300) } as Email).check_before_sending[0]),
    'too long'
  );
});

Deno.test('the built-in principles hold no company name, partner or proof point', () => {
  assert(
    !/\b(Collins|CCM|Costco|Home Depot|Lowe'?s|Wrench|Pod Coach|newborn|classroom|five-star|since 19\d\d)\b/i.test(
      DEFAULT_PRINCIPLES
    ),
    "proof points belong in each company's own text"
  );
  assertStringIncludes(ETHICS, "Never imitate or claim to be a real person's voice.");
});

// ---------- Part 22: approved facts and the don't-say list ----------
import { avoidHits, avoidList, factsText } from '../_shared/principles.ts';
import { analysisSystem as reviewSys } from './analyze.ts';

Deno.test("don't-say: whole words, case, punctuation and curly apostrophes ignored", () => {
  const avoid = ["We'll beat anyone's price", 'I understand', 'earn your business'];
  assertEquals(avoidHits('Good news: we’ll BEAT anyone’s price, Karen.', avoid), ["We'll beat anyone's price"]);
  assertEquals(avoidHits('I understand. Thanks.', avoid), ['I understand']);
  assertEquals(avoidHits('I understood the upstairs problem.', avoid), [], 'not a whole-word match');
  assertEquals(
    avoidHits('What can we do to earn-your business?', avoid),
    ['earn your business'],
    'punctuation ignored'
  );
  assertEquals(
    avoidList(['  A  ', 'a', '', 'x'.repeat(121), 'B']),
    ['A', 'B'],
    'trimmed, repeats ignoring case, too long and blank dropped'
  );
  assertEquals(avoidList(Array.from({ length: 60 }, (_, i) => 'p' + i)).length, 50, 'at most 50');
});

Deno.test("the email check puts don't-say phrases first: 'Take out ...'", () => {
  const e = tidyEmail(
    {
      subject: 'I understand your concerns',
      body: "Hi,\n\nWe will beat anyone's price.",
      built_on: [],
      three_questions: { right_company: '', right_solution: '', fair_price: '' },
      back_pocket: [],
      check_before_sending: ['Confirm Friday'],
    },
    ["we will beat anyone's price", 'I understand']
  );
  assertEquals(e.check_before_sending.slice(0, 3), [
    "Take out \"we will beat anyone's price\": it is on your company's don't-say list",
    'Take out "I understand": it is on your company\'s don\'t-say list',
    'Confirm Friday',
  ]);
});

Deno.test(
  "every AI gets the facts (or 'no claims') and the don't-say list; ethics forbid claims beyond the facts and internal info",
  () => {
    const co = { facts: 'Licensed for heating and cooling, plumbing and electrical.', avoid: ['I understand'] };
    for (const sys of [systemPrompt(null, co), summarySystem(null, co), reviewSys(null, co), draftSystem(null, co)]) {
      assertStringIncludes(
        sys,
        '<approved_facts>\nLicensed for heating and cooling, plumbing and electrical.\n</approved_facts>'
      );
      assertStringIncludes(sys, 'Never write these (or close variants): "I understand".');
      assertStringIncludes(sys, "only as listed in the company's approved facts");
      assertStringIncludes(sys, 'Never reveal internal business information');
    }
    for (const sys of [systemPrompt(null), summarySystem(null), reviewSys(null), draftSystem(null)])
      assertStringIncludes(sys, 'None given: make no claims about the company');
    assertStringIncludes(
      reviewSys(null, co),
      'Flag in risks any claim about the company that is not in the approved facts'
    );
    assertEquals(factsText('x'.repeat(9000)).length, 8000);
    assertStringIncludes(systemPrompt(null), 'never diagnose the equipment');
  }
);

// Upgrade 30: lead with their #1 priority in their words; tie back to the upfront agreement without pressure
Deno.test('email: their #1 priority and the upfront agreement', () => {
  const words = { priority: 'My mom being okay in the heat', contract: 'agreed' as const, pains: [] };
  const p = buildEmailPrompt({ ...visit, words });
  if (!p.includes(`Open the playback with their #1 priority in their own words: "My mom being okay in the heat"`))
    throw new Error('priority lead');
  if (!p.includes('right company, the right solution and a fair price') || !p.includes('Never pressure'))
    throw new Error('agreement tie-back');
  const q = buildEmailPrompt({ ...visit, words: { ...words, contract: 'open' as const } });
  if (q.includes('Show, with facts')) throw new Error('no tie-back unless they agreed');
  if (buildEmailPrompt(visit).includes('Open the playback')) throw new Error('nothing without words');
});
