// Part 20: the post-call review. Run: deno test --allow-env --allow-read analyze_test.ts
const assertEquals = (a: unknown, b: unknown, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ' ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
const assert = (c: unknown, m = 'assert') => {
  if (!c) throw new Error(m);
};
const assertStringIncludes = (t: string, s: string) => {
  if (!t.includes(s)) throw new Error('missing ' + JSON.stringify(s) + ' in ' + t.slice(0, 300));
};
import {
  buildAnalysisPrompt,
  costUsd,
  SALES_SCORECARD,
  stepsOf,
  tidyAnalysis,
  tierOf,
  type Analysis,
  type AnalysisInput,
} from './analyze.ts';

const base: AnalysisInput = {
  company: 'Sample Home Services',
  employee: 'Jordan Ellis',
  track: 'sales',
  visitType: null,
  outcome: 'Thinking it over',
  soldAmount: null,
  customerFirst: 'Karen',
  startedAt: '2026-12-11T15:00:00Z',
  checklist: [],
  options: [{ title: 'Replace the system', price: 12850, chosen: false }],
  priorities: [],
  transcriptSource: 'full recording',
  transcript: [
    { start_ms: 1200, speaker: 'employee', text: 'What made you call us today?' },
    { start_ms: 65000, speaker: 'customer', text: 'The upstairs is way too hot.', tone: 'emphatic' },
  ],
  steps: [
    {
      id: 'ss_disc',
      title: 'Discovery',
      goal: 'Learn what they want to solve',
      required: ['How long they plan to stay'],
    },
  ],
};

const empty: Analysis = {
  priorities: [],
  objections: [],
  buying_signals: [],
  followup_actions: [],
  marketing: { segment: '', interests: [], equipment_age_years: null, timeline: '', financing_interest: false },
  risks: [],
  missed_steps: [],
  scorecard: [],
  strengths: [],
  improvements: [],
};
const allIds = SALES_SCORECARD.flatMap(c => c.items);

Deno.test("scorecard matches the app's sales scorecard (ids, points, total 100)", async () => {
  const src = await Deno.readTextFile(new URL('../../../../field-app/js/sales.js', import.meta.url));
  // read the app's source whatever its formatting (spaces and line breaks between the parts are allowed)
  const block = src.slice(src.search(/const SCORECARD\s*=/), src.search(/const SC_TIERS\s*=/));
  const appItems = [...block.matchAll(/\{\s*id:\s*'(\w+)',\s*label:\s*'([^']+)',\s*max:\s*(\d+)/g)].map(m => ({
    id: m[1],
    label: m[2],
    max: +m[3],
  }));
  assertEquals(
    allIds.map(i => ({ id: i.id, label: i.label, max: i.max })),
    appItems
  );
  assertEquals(
    allIds.reduce((t, i) => t + i.max, 0),
    100
  );
  assert(/\{\s*min:\s*85,\s*name:\s*'Strong \/ high-converting'/.test(src), 'tier 85 in the app');
  assert(/\{\s*min:\s*70,\s*name:\s*'Developing \/ needs tuning'/.test(src), 'tier 70 in the app');
});

Deno.test('tiers: 85 and 70', () => {
  assertEquals(tierOf(85), 'Strong / high-converting');
  assertEquals(tierOf(84), 'Developing / needs tuning');
  assertEquals(tierOf(70), 'Developing / needs tuning');
  assertEquals(tierOf(69), 'At risk / core habits missing');
});

Deno.test('prompt carries the transcript, the steps and, on sales calls, the scorecard', () => {
  const p = buildAnalysisPrompt(base);
  assertStringIncludes(p, '[1:05] CUSTOMER (stressed): The upstairs is way too hot.');
  assertStringIncludes(
    p,
    '- ss_disc: Discovery · goal: Learn what they want to solve · required: How long they plan to stay'
  );
  assertStringIncludes(p, '- tiers (max 10, Presentation: Good / Better / Best)');
  const t = buildAnalysisPrompt({ ...base, track: 'tech' });
  assert(!t.includes('- tiers (max 10'));
  assertStringIncludes(t, 'return an empty scorecard list');
});

Deno.test('tidy: clamps points, drops unknown ids and steps, totals only a complete scorecard', () => {
  const full = allIds.map(i => ({ id: i.id, points: i.max + 5, reason: '', quote: '', at: '' }));
  const a = tidyAnalysis(
    {
      ...empty,
      scorecard: [...full, { id: 'made_up', points: 9, reason: '', quote: '', at: '' }],
      missed_steps: [
        { step_id: 'ss_disc', what: 'never asked' },
        { step_id: 'nope', what: 'x' },
      ],
    },
    base
  );
  assertEquals(a.total, 100);
  assertEquals(a.scorecard.length, allIds.length);
  assertEquals(
    a.missed_steps.map(m => m.step_id),
    ['ss_disc']
  );
  const part = tidyAnalysis({ ...empty, scorecard: full.slice(0, 3) }, base);
  assertEquals(part.total, null);
  const tech = tidyAnalysis({ ...empty, scorecard: full }, { ...base, track: 'tech' });
  assertEquals(tech.scorecard.length, 0);
  assertEquals(tech.total, null);
});

Deno.test('tidy: priorities deduplicated, weight 0..1, at most 5', () => {
  const p = (topic: string, weight: number) => ({
    topic,
    why: '',
    weight,
    quotes: [
      { text: 'a', at: '1:00' },
      { text: 'b', at: '2:00' },
      { text: 'c', at: '3:00' },
    ],
  });
  const a = tidyAnalysis(
    {
      ...empty,
      priorities: [
        p('Upstairs heat', 3),
        p('upstairs heat', 1),
        p('Budget', -1),
        p('a', 0.1),
        p('b', 0.1),
        p('c', 0.1),
        p('d', 0.1),
      ],
    },
    base
  );
  assertEquals(a.priorities.length, 5);
  assertEquals(a.priorities[0].weight, 1);
  assertEquals(a.priorities[1].weight, 0);
  assertEquals(a.priorities[0].quotes.length, 2);
});

Deno.test('steps: only the steps that applied to this system type', () => {
  const def = {
    steps: [
      {
        id: 'a',
        title: 'Greeting',
        fields: [
          { label: 'Name confirmed', required: true },
          { label: 'Optional', required: false },
        ],
      },
      { id: 'g', title: 'Gas furnace', cond: ['Gas furnace'], fields: [] },
      { title: 'no id' },
    ],
  };
  assertEquals(stepsOf(def, { f_systype: 'Heat pump' }), [
    { id: 'a', title: 'Greeting', goal: undefined, required: ['Name confirmed'] },
  ]);
  assertEquals(
    stepsOf(def, { f_systype: 'Gas furnace' }).map(s => s.id),
    ['a', 'g']
  );
  assertEquals(stepsOf(null), []);
});

Deno.test('cost: Haiku list prices, higher rate past 100K prompt tokens', () => {
  assertEquals(costUsd('claude-haiku-5-5', 30000, 3000), 0.0045);
  assertEquals(costUsd('claude-haiku-5-5', 200000, 2000), 0.105);
  assertEquals(costUsd('claude-sonnet-5-5', 30000, 3000), 0.09);
});

Deno.test(
  'the instructions: no names in marketing, risks or priorities; quotes word for word; Whole-Home trades',
  async () => {
    const { SYSTEM } = await import('./analyze.ts');
    assert(
      /No names of customers in marketing, risks or priorities/.test(SYSTEM) && /copied word for word/.test(SYSTEM),
      'rules'
    );
    assert(
      /plumbing, water treatment, electrical/.test(SYSTEM) && !/Pod Coach|Collins|CCM|Wrench/i.test(SYSTEM),
      'trades and names'
    );
  }
);
