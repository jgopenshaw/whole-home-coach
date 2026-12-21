// Upgrade 11: building and capping the keyterm list. Run: deno test vocab_test.ts
// no outside test library: the CI runner and this repo use plain checks
const assertEquals = (a: unknown, b: unknown, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error((m ? m + ': ' : '') + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
const assert = (c: unknown, m = 'assertion failed') => {
  if (!c) throw new Error(m);
};
import {
  addKeyterms,
  buildKeyterms,
  builtInTerms,
  estTokens,
  MAX_TERMS,
  processTerms,
  TOKEN_BUDGET,
  TRADE_TERMS,
  tradesFor,
} from './vocab.ts';

const tokens = (ts: string[]) => ts.reduce((a, t) => a + estTokens(t), 0);

Deno.test('company words come first, then the price book, then built-in terms', () => {
  const t = buildKeyterms({
    company: ['Comfort Club', 'Bryant Evolution'],
    process: { pricebook: { plan: { short: 'Gold Plan' }, names: { good: 'Essentials', best: 'Signature Series' } } },
  });
  assertEquals(t.slice(0, 5), ['Comfort Club', 'Bryant Evolution', 'Gold Plan', 'Essentials', 'Signature Series']);
  assert(t.includes('Trane') && t.includes('superheat'));
});

Deno.test('never more than 90 terms or about 420 tokens, however long the company list', () => {
  const company = Array.from({ length: 300 }, (_, i) => 'Company Word Number ' + i);
  const t = buildKeyterms({ company, trades: ['hvac', 'plumbing', 'water', 'electrical', 'insulation', 'iaq'] });
  assert(t.length <= MAX_TERMS, 'count ' + t.length);
  assert(tokens(t) <= TOKEN_BUDGET, 'tokens ' + tokens(t));
  assertEquals(t[0], 'Company Word Number 0');
  const plain = buildKeyterms({ trades: ['hvac', 'plumbing', 'water', 'electrical', 'insulation', 'iaq'] });
  assert(plain.length <= MAX_TERMS && tokens(plain) <= TOKEN_BUDGET && tokens(plain) < 500);
});

Deno.test("deduplicated ignoring case; the company's spelling wins", () => {
  const t = buildKeyterms({ company: ['TRANE', 'trane', 'Goodman'] });
  assertEquals(
    t.filter(x => x.toLowerCase() === 'trane'),
    ['TRANE']
  );
  assertEquals(t.filter(x => x.toLowerCase() === 'goodman').length, 1);
});

Deno.test('entries with commas or line breaks are split into separate terms (Deepgram takes a value literally)', () => {
  const t = buildKeyterms({ company: ['Comfort Club, Gold Plan\nSmart Vent; Pure Air'], builtIn: [] });
  assertEquals(t, ['Comfort Club', 'Gold Plan', 'Smart Vent', 'Pure Air']);
  assert(t.every(x => !/[,;\n]/.test(x)));
});

Deno.test('junk is dropped: too short, too long, no letters, not text', () => {
  const t = buildKeyterms({ company: ['x', '1234', 'a'.repeat(61), 42, null, '  Ok Term  '], builtIn: [] });
  assertEquals(t, ['Ok Term']);
});

Deno.test('trades: HVAC by default; Home Health sections add theirs; whole-home visits get every trade', () => {
  assertEquals(tradesFor(null, 'Tune-up'), ['hvac']);
  const def = {
    steps: [
      { special: 'hh', hh: 'wh' },
      { special: 'hh', hh: 'elec' },
      { special: 'hh', hh: 'water', off: true },
      { title: 'Close' },
    ],
  };
  assertEquals(tradesFor(def, 'Repair call').sort(), ['electrical', 'hvac', 'plumbing']);
  assertEquals(tradesFor({}, 'Whole-home check').sort(), Object.keys(TRADE_TERMS).sort());
  assertEquals(tradesFor({ trades: ['plumbing', 'bogus'] }, null).sort(), ['hvac', 'plumbing']);
});

Deno.test('each chosen trade is represented, not crowded out by the first list', () => {
  const t = buildKeyterms({ trades: ['hvac', 'plumbing', 'electrical'] });
  assert(t.includes('anode rod') && t.includes('Federal Pacific') && t.includes('Trane'), t.join('|'));
  assertEquals(builtInTerms(['plumbing', 'electrical']).slice(0, 2), [
    TRADE_TERMS.plumbing[0],
    TRADE_TERMS.electrical[0],
  ]);
  const hvacOnly = buildKeyterms({ trades: ['hvac'] });
  assert(!hvacOnly.includes('anode rod'), 'plumbing terms only on plumbing visits');
});

Deno.test('price book: plan, option names, add-ons and replacement lines', () => {
  const pt = processTerms({
    pricebook: {
      plan: { name: 'Peace of Mind Plan (annual)' },
      addons: [{ item: 'Surge Protector' }],
      replace: { lines: [{ name: 'Signature 16 SEER2 (3 ton)' }] },
    },
    vocabulary: ['Zone Pro'],
  });
  assertEquals(pt, ['Peace of Mind Plan', 'Surge Protector', 'Signature 16 SEER2', 'Zone Pro']);
  assertEquals(processTerms({}), []);
});

Deno.test('keyterm is repeated once per term on Nova-3 and left off older models', () => {
  const q = addKeyterms(new URLSearchParams({ model: 'nova-3' }), ['dual run capacitor', 'TXV'], 'nova-3');
  assertEquals(q.getAll('keyterm'), ['dual run capacitor', 'TXV']);
  assert(q.toString().includes('keyterm=dual+run+capacitor'));
  assertEquals(addKeyterms(new URLSearchParams(), ['TXV'], 'nova-2').getAll('keyterm'), []);
});
