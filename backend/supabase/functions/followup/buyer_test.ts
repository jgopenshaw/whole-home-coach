// Know your buyer: the AI adapts delivery to how the customer decides. Run: deno test --allow-env buyer_test.ts
const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};
const has = (t: string, s: string, m = '') => {
  if (!t.includes(s)) throw new Error((m ? m + ': ' : '') + 'missing ' + JSON.stringify(s) + ' in ' + t.slice(0, 400));
};
import { buyerLine, buyerOf, buyerOfData, buyerWriting, styleKey, styleLabel, BUYER_REVIEW } from '../_shared/buyer.ts';
import { buildPrompt } from './summary.ts';
import { analysisSystem, SCHEMA, tidyBuyer, tidyAnalysis, type Analysis } from './analyze.ts';
import { buildEmailPrompt, type EmailInput } from './email.ts';
import { buildPrompt as draftPrompt, type DraftInput } from '../copilot/draft.ts';

const picks = (style: string, extra: Record<string, string> = {}) => [
  { label: 'How they decide', item_id: 'f_bstyle', kind: 'pick', value: style, passed: null, unit: null },
  ...Object.entries(extra).map(([k, v]) => ({
    label: k,
    item_id: k,
    kind: 'pick',
    value: v,
    passed: null,
    unit: null,
  })),
  { label: 'Run capacitor', item_id: 'cap', kind: 'check', value: { r: 'fail', v: 5.9 }, passed: false, unit: 'µF' },
];
const visit = (checklist: unknown[]): EmailInput => ({
  company: 'Sample Home Services',
  employee: 'Jordan Ellis',
  track: 'sales',
  visitType: null,
  outcome: 'Thinking it over',
  soldAmount: null,
  customerFirst: 'Karen',
  startedAt: '2026-12-11T15:00:00Z',
  checklist: checklist as EmailInput['checklist'],
  options: [{ title: 'Repair and protect', price: 1450, chosen: false }],
  priorities: [],
  transcript: [{ start_ms: 1000, speaker: 'customer', text: 'We need to talk first.', tone: null }],
  transcriptSource: 'full recording',
  summary: null,
  review: { priorities: [], objections: [], followup_actions: [] },
  principles: null,
});

Deno.test('no buyer type recorded: nothing about buyer types in any prompt', () => {
  const v = visit([
    { label: 'Run capacitor', item_id: 'cap', kind: 'check', value: { r: 'fail' }, passed: false, unit: null },
  ]);
  ok(buyerOf(v.checklist) === null, 'no picks, no buyer');
  ok(!/buyer type|how this customer decides/i.test(buildPrompt(v)), 'visit record');
  ok(!/how this customer decides/i.test(buildEmailPrompt(v)), 'email');
});

Deno.test('the recorded type goes in the visit record once, and the email is shaped for it', () => {
  const v = visit(
    picks('Step by step', { f_bbackup: 'Paint the picture', f_border: 'How I got there first', f_bdetail: 'All of it' })
  );
  const rec = buildPrompt(v);
  has(rec, 'Buyer type recorded by the employee: Step by step (backup Paint the picture).');
  has(rec, 'asked for how we got there first');
  has(rec, 'all of it');
  ok(!/f_bstyle|Buyer type \(lead style\): Step by step/.test(rec), 'the pick is not repeated as a checklist line');
  const e = buildEmailPrompt(v);
  has(e, 'How this customer decides: Step by step (backup Paint the picture)');
  has(e, 'Open with how we reached the recommendation', 'their own answer (how we got there) beats the type');
  has(e, 'calm and unhurried');
  has(e, 'Only the delivery adapts');
  has(e, 'Never mention the buyer type to the customer');
});

Deno.test('each style changes the delivery, never the recommendation or price', () => {
  const d = buyerWriting({ style: 'Get to the point', backup: null, first: null, detail: null }, 'email');
  has(d, 'Open with the recommendation, the price and the soonest date');
  has(d, 'brisk');
  has(d, 'Shall we pick a date?');
  const a = buyerWriting({ style: 'Show the work', backup: null, first: null, detail: null }, 'email');
  has(a, 'numbers itemized, nothing rounded');
  has(a, 'trust me');
  const s = buyerWriting(
    { style: 'Paint the picture', backup: null, first: 'Recommendation first', detail: 'Short version' },
    'email'
  );
  has(s, 'Open with the recommendation.');
  has(s, 'Detail: short.');
  for (const t of [d, a, s])
    has(t, 'The recommendation, scope, price, options and disclosures stay exactly as on record');
  has(buyerWriting({ style: 'Disengaged buyer', backup: null, first: null, detail: null }, 'email'), 'No push');
  has(
    buyerWriting({ style: 'Ready buyer', backup: null, first: null, detail: null }, 'email'),
    'say plainly whether it fits the home'
  );
  ok(
    buyerWriting({ style: 'Karen is nervous', backup: null, first: null, detail: null }, 'email') === '',
    'unknown text is ignored'
  );
});

Deno.test('the review judges the buyer from what was said only, and stays inside the allowed values', () => {
  has(analysisSystem(null), 'never from job, age, gender, the house or the neighborhood');
  has(BUYER_REVIEW, 'delivery_matched');
  // deno-lint-ignore no-explicit-any
  const sch = (SCHEMA as any).properties.buyer;
  ok(
    sch && sch.properties.style.enum.includes('Step by step') && sch.properties.style.enum.includes('unclear'),
    'schema enum'
  );
  ok((SCHEMA as { required: string[] }).required.includes('buyer'), 'buyer required');
  const b = tidyBuyer({
    pace: 'slow',
    focus: 'people',
    style: 'Grumpy',
    readiness: 'maybe',
    backup: 'Get to the point',
    evidence: [
      { text: 'a', at: '0:01' },
      { text: 'b', at: '0:02' },
      { text: 'c', at: '0:03' },
      { text: 'd', at: '0:04' },
    ],
    recorded: 'Step by step',
    delivery_matched: 'yes' as unknown as boolean,
    note: 'x'.repeat(400),
  });
  ok(
    b.pace === 'unclear' &&
      b.focus === 'people' &&
      b.style === 'unclear' &&
      b.readiness === 'none' &&
      b.backup === 'Get to the point',
    'values clamped ' + JSON.stringify(b)
  );
  ok(b.evidence.length === 3 && b.delivery_matched === null && b.note.length === 300, 'trimmed');
  const a = tidyAnalysis(
    {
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
    } as unknown as Analysis,
    { ...visit([]), steps: [] }
  );
  ok(a.buyer.style === 'unclear', 'a review without a buyer section still gets one');
});

Deno.test("coach drafts get the buyer from the phone's data and advise the tech for that buyer", () => {
  const b = buyerOfData({ f_bstyle: 'Show the work', f_border: 'Recommendation first', other: 'Karen said hi' });
  ok(b && b.style === 'Show the work' && b.first === 'Recommendation first', 'from data');
  ok(buyerOfData({}) === null && buyerOfData(null) === null, 'none');
  const v: DraftInput = {
    company: 'Sample Home Services',
    leaderName: 'Morgan Reyes',
    techName: 'Jordan Ellis',
    track: 'sales',
    question: 'They want 10% off.',
    step: null,
    process: null,
    recent: [],
    heard: [],
    replies: [],
    edits: [],
    buyer: b,
  };
  const p = draftPrompt(v);
  has(p, 'How this customer decides: Show the work');
  has(p, 'Open with the recommendation.');
  has(p, 'advice to the tech');
  ok(!/How this customer decides/.test(draftPrompt({ ...v, buyer: null })), 'no buyer, no guidance');
  ok(buyerLine(null) === '', 'empty line');
});

Deno.test("plain buyer labels: older saved names still work and show as today's label", () => {
  ok(
    styleKey('Step by step') === 'relater' && styleKey('relater') === 'relater' && styleKey('Relater') === 'relater',
    'key'
  );
  ok(styleKey('Ready buyer') === 'ready buyer' && styleKey('None') === null && styleKey('') === null, 'other values');
  ok(styleLabel('Analytical') === 'Show the work' && styleLabel('None') === 'None', 'label');
  const old = buyerOf(picks('Relater', { f_bbackup: 'Socializer' }));
  ok(
    old && old.style === 'Step by step' && old.backup === 'Paint the picture',
    'a visit saved before the plain labels'
  );
  has(buyerWriting(old, 'email'), 'How this customer decides: Step by step (backup Paint the picture)');
  ok(
    !/Driver|Socializer|Relater|Analytical/.test(buyerWriting(old, 'email') + BUYER_REVIEW),
    'no old names reach the AI'
  );
});
