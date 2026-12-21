// Upgrade 16: the 6 AM review email. Run: deno test digest_test.ts
import { digestEmail, greet, type Pod } from './digest.ts';

const eq = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};
const has = (t: string, s: string, m: string) =>
  ok(t.includes(s), m + ': missing ' + JSON.stringify(s) + ' in ' + t.slice(0, 400));

const card = (id: string, why: string, extra = {}) => ({
  id,
  employee: 'Jordan Ellis',
  track: 'tech',
  started_at: '2026-12-10T17:30:00Z',
  job: '48213',
  outcome: null,
  score: 41,
  missed_required: 0,
  missed_steps: 0,
  safety: [] as string[],
  headline: 'Weak capacitor, thinking it over',
  why,
  ...extra,
});
const pod: Pod = {
  tenant: 'Sample Home Services',
  team: 'Pod A',
  day: '2026-12-10',
  leaders: [{ name: 'Rosa Diaz', email: 'rosa@example.com' }],
  queue: {
    team: 'Pod A',
    visits: 5,
    checklist: { required: 40, done: 35, pct: 88 },
    by_member: [{ employee: 'Jordan Ellis', visits: 5, required: 40, done: 35, pct: 88, avg_score: 74 }],
    review: [
      card('a', 'Safety: CO 35 ppm at the furnace', { safety: ['CO 35 ppm'] }),
      card('b', 'Lowest score: 41/100'),
    ],
    praise: card('c', 'Best call: 96/100', { score: 96 }),
  },
};

Deno.test('subject names the pod, the count, a safety flag and the day', () => {
  eq(
    digestEmail(pod, 'https://console.example.com/')!.subject,
    'Pod A: 2 calls to review, safety flag · Thursday, Dec 10',
    'subject'
  );
});
Deno.test('text: the picks in Arizona time with links, the praise, checklist completion per person', () => {
  const e = digestEmail(pod, 'https://console.example.com/')!;
  has(
    e.text,
    '- Jordan Ellis, 10:30 AM, job 48213. Safety: CO 35 ppm at the furnace. Weak capacitor, thinking it over. Score 41/100\n  https://console.example.com/#visit/a',
    'first pick'
  );
  has(e.text, 'Call to praise:', 'praise');
  has(e.text, 'Pod checklist completion: 88% (35 of 40 required items)', 'completion');
  has(e.text, '- Jordan Ellis: 88% on 5 visits, average score 74', 'per person');
  has(e.html, '#b4261a', 'safety in red');
  has(e.html, 'Whole-Home Coach daily review', 'product name');
});
Deno.test('no visits: no email; nothing to review says so; no link without a console address', () => {
  eq(digestEmail({ ...pod, queue: { ...pod.queue, visits: 0 } }, ''), null, 'empty day');
  const e = digestEmail({ ...pod, queue: { ...pod.queue, review: [], praise: null } }, '')!;
  has(e.text, 'Nothing needs review', 'nothing to review');
  ok(!e.text.includes('http'), 'no links');
  ok(!digestEmail(pod, 'javascript:alert(1)')!.text.includes('javascript:'), 'only https links');
});
Deno.test('html escapes what people typed; greeting uses the first name', () => {
  ok(!digestEmail({ ...pod, team: '<Pod>' }, '')!.html.includes('<Pod>'), 'escaped');
  eq(greet('Rosa Diaz'), 'Good morning Rosa,', 'greeting');
});
