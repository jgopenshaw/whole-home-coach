// Upgrade 19: coach drafts. Run: deno test --allow-env draft_test.ts
import {
  bookAmounts,
  buildPrompt,
  checkFirst,
  editRatio,
  isSafety,
  priceBookText,
  SCHEMA,
  stepContext,
  SYSTEM,
  takesFallback,
  tidy,
  type DraftInput,
} from './draft.ts';

const eq = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

const proc = (set: boolean) => ({
  name: 'Whole-home tune-up visit',
  steps: [
    { title: 'Arrive and set the agenda', goal: 'Set expectations', fields: [] },
    {
      title: 'Options and decision',
      goal: 'Show three options tied to their priorities',
      coach: 'Lead with what they told you matters most.',
      fields: [
        { label: 'Condensate drain', required: true, rec: { item: 'Clear and treat condensate drain', price: 210 } },
        { label: 'CO reading in home', rec: { item: 'Combustion safety repair', price: null, quote: true } },
      ],
    },
  ],
  pricebook: {
    set,
    names: { essential: 'Fix what we found', recommended: 'Repair and protect', replace: 'Replace the system' },
    plan: { name: 'Comfort Club, 1 year', price: 199, repairPct: 15 },
    addon: { item: 'Surge protector', price: 289 },
    replace: { fromAge: 10, includes: 'heat pump and air handler', total: 12850, monthly: 149, months: 120, apr: 9.99 },
  },
});

Deno.test("safety questions are never drafted (the phone's own words)", () => {
  ok(
    isSafety('Customer smells gas by the furnace') &&
      isSafety('CO reading is 35') &&
      isSafety('there were sparks at the panel'),
    'safety'
  );
  ok(!isSafety('Can I offer the plan?') && !isSafety('They want to compare quotes'), 'not safety');
});

Deno.test('price book only once it is real; otherwise Quote on site', () => {
  ok(/no prices may be quoted.*Quote on site/.test(priceBookText(proc(false))), 'not set');
  const t = priceBookText(proc(true));
  ok(
    t.includes('Comfort Club, 1 year $199, members save 15% on repairs') &&
      t.includes('$12,850 or $149/mo for 120 months at 9.99% APR'),
    t
  );
  ok(
    t.includes('Clear and treat condensate drain $210') && t.includes('Combustion safety repair Quote on site'),
    'repairs'
  );
  const ctxOff = stepContext(proc(false), 'Options and decision');
  ok(!/\$210/.test(ctxOff) && /Lead with what they told you/.test(ctxOff), 'no repair price in items when not set');
  ok(/\$210/.test(stepContext(proc(true), 'options and DECISION')), 'step matched loosely, price shown when set');
});

Deno.test('Check before sending: discounts, prices outside the book, promises', () => {
  eq(
    checkFirst('Offer Repair and protect with the Comfort Club for $199.', proc(true)).check,
    false,
    'book price is fine'
  );
  ok(
    checkFirst('Tell them $150 for the plan.', proc(true)).why.some(w => /not in the price book \(\$150\)/.test(w)),
    'price outside the book'
  );
  ok(
    checkFirst('Say $199.', proc(false)).why.some(w => /price book is not set/.test(w)),
    'any price without a real book'
  );
  ok(checkFirst('Give them 10% off if they sign.', proc(true)).check, 'discount');
  ok(checkFirst('We guarantee it lasts 15 years.', proc(true)).check, 'promise');
  const d = tidy(
    {
      answer: 'Knock off $500 today.',
      topic: 'price',
      confidence: 140,
      check_first: false,
      reason: 'Matches past replies',
    },
    proc(true)
  );
  ok(d.check_first && d.reason.startsWith('Check before sending:') && d.confidence === 100, JSON.stringify(d));
  eq(
    tidy({ answer: 'x', topic: 'weird' as never, confidence: -5, check_first: false, reason: '' }).topic,
    'other',
    'unknown topic'
  );
});

Deno.test('book amounts: plan, add-on, replacement, monthly, priced repairs; none when not set', () => {
  eq(
    [...bookAmounts(proc(true))].sort((a, b) => a - b),
    [149, 199, 210, 289, 12850],
    'amounts'
  );
  eq(bookAmounts(proc(false)).size, 0, 'not set');
});

Deno.test("prompt: first names, the leader's replies and edits, what was heard, the question last", () => {
  const v: DraftInput = {
    company: 'Sample Home Services',
    leaderName: 'Rosa Diaz',
    techName: 'Jordan Ellis',
    track: 'tech',
    question: 'They want to think about it',
    step: 'Options and decision',
    process: proc(false),
    recent: [{ from: 'tech', text: 'Showing options now' }],
    heard: [{ from: 'customer', text: "That's more than I expected" }],
    replies: [{ q: 'Spouse not home', a: 'Offer a quick video call. Keep it short.' }],
    edits: [{ q: 'Price?', draft: 'Long answer.', final: 'Short one.' }],
  };
  const p = buildPrompt(v);
  ok(p.includes('Leader: Rosa') && !p.includes('Diaz') && !p.includes('Ellis'), 'first names only');
  ok(
    p.includes('A: Offer a quick video call') &&
      p.includes('Sent instead: Short one.') &&
      p.includes("customer: That's more than I expected"),
    'examples'
  );
  ok(p.trim().endsWith('Jordan asks: They want to think about it'), 'question last');
});

Deno.test('writing style only, never a voice; no other product or company names', () => {
  ok(
    /Imitate their writing only/.test(SYSTEM) &&
      /Quote on site/.test(SYSTEM) &&
      !/voice/i.test(SYSTEM.replace('never a voice', '')),
    'rules'
  );
  ok(!/Pod Coach|Collins|CCM/i.test(SYSTEM), 'names');
});

Deno.test('edit ratio and the strict schema; fallback only for Sonnet and Opus', () => {
  eq(editRatio('Lead with option 2', 'Lead with option 2'), 0, 'same');
  eq(editRatio('a b c d', 'a b x d'), 0.25, 'one word');
  eq([...SCHEMA.required].sort(), Object.keys(SCHEMA.properties).sort(), 'all required');
  ok(takesFallback('claude-sonnet-5-5') && !takesFallback('claude-haiku-5-5'), 'fallback');
});
