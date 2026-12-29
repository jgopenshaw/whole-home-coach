// Upgrade 12: server re-scoring. Run: deno test score_test.ts
import { buildLines, scoreVisit } from './score.ts';
import { SCORECARD, SC_TIERS } from './rules.gen.ts';

const eq = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

const T0 = '2026-12-12T15:00:00.000Z';
const at = (sec: number) => new Date(Date.parse(T0) + sec * 1000).toISOString();
// a small technician process: arrive / discovery / inspect / present options / close
const TECH = {
  track: 'tech',
  steps: [
    {
      id: 's_arrive',
      title: 'Arrive and greet',
      fields: [{ id: 'k_intro', type: 'task', label: 'Introduced yourself', required: true }],
    },
    {
      id: 's_disc',
      title: 'Discovery',
      fields: [
        { id: 'f_concern', type: 'longtext', label: "Homeowner's main concern (their words)", required: true },
        { id: 'k_stay', type: 'pick', label: 'How long they plan to stay', required: false },
        { id: 'f_dm', type: 'pick', label: 'All decision makers present?', required: true },
      ],
    },
    {
      id: 's_inspect',
      title: 'Inspect the system',
      fields: [
        { id: 'c_cap', type: 'check', label: 'Capacitor', required: true },
        { id: 'c_static', type: 'check', label: 'Static pressure', required: true },
        { id: 'c_furnace', type: 'check', label: 'Furnace burners', required: true },
      ],
      cond: [],
    },
    { id: 's_present', title: 'Present options', special: 'proposal', fields: [] },
    {
      id: 's_close',
      title: 'Close',
      fields: [
        { id: 'f_outcome', type: 'pick', label: 'Outcome', required: true },
        { id: 'f_next', type: 'text', label: 'Next step', required: false },
      ],
    },
  ],
};
const steps = [
  ['s_arrive', 0],
  ['s_disc', 60],
  ['s_inspect', 300],
  ['s_present', 900],
  ['s_close', 1300],
].map(([s, t]) => ({ step_id: s, event: 'entered', at: at(t as number) }));
type Seg = [number, string, string, Record<string, unknown>?];
function segs(list: Seg[], rid = 'r1', source = 'server_final') {
  return list.map(([sec, who, text, o = {}], i) => ({
    id: i + 1,
    recording_id: rid,
    source,
    start_ms: sec * 1000,
    end_ms: sec * 1000 + Math.max(1500, text.split(' ').length * 380),
    speaker: who === 'T' ? 'employee' : who === 'C' ? 'customer' : who === 'X' ? 'other' : 'unknown',
    speaker_label: who === 'T' ? '0' : who === 'C' ? '1' : '2',
    text,
    tone: null,
    relevance: 'conversation',
    level_db: -30,
    ...o,
  }));
}
const GOOD: Seg[] = [
  [62, 'T', 'What made you call us today?'],
  [66, 'C', 'Honestly the upstairs bedrooms are too hot and our power bill was $412 in August.'],
  [80, 'T', 'How long do you plan to stay in this home?'],
  [84, 'C', 'At least ten more years.'],
  [90, 'T', 'Who else is part of the decision on something like this?'],
  [95, 'C', "My husband, he's on the phone with us."],
  [110, 'T', 'How has the upstairs been at night?'],
  [114, 'C', "It's miserable upstairs, the kids can't sleep up there.", { level_db: -18 }],
  [130, 'C', 'Upstairs is the main thing for us.', { level_db: -29 }],
  [140, 'C', 'We also hear a clunk.', { level_db: -31 }],
  [905, 'T', 'Since the upstairs comfort matters most, here are three options that fix the upstairs.'],
  [930, 'T', 'The middle one is $149 a month and adds a return to the upstairs.'],
  [960, 'C', "That's more than I expected."],
  [965, 'T', 'What part of it feels like more than you expected?'],
  [970, 'C', "Just the monthly, but if it fixes upstairs it's fine."],
  [1305, 'T', 'Which option would you like to go with?'],
  [1310, 'C', "Let's do the middle one."],
  [1315, 'T', "Great, I'll get you scheduled for install on Tuesday at 8."],
];
const GOOD_DATA = {
  k_intro: 'done',
  f_concern: 'Upstairs too hot, $412 bill',
  k_stay: '10+ years',
  f_dm: 'Yes',
  c_cap: { r: 'fail', v: 5.9, note: 'Reads 5.9 against 7.5' },
  c_static: { r: 'fail', v: 0.78 },
  c_furnace: { r: 'pass' },
  f_outcome: 'Sold today',
  f_next: 'Install Tuesday 8 AM',
};
const visit = (o: Record<string, unknown> = {}) => ({
  interaction: {
    id: 'i1',
    tenant_id: 't1',
    track: 'tech',
    status: 'completed',
    started_at: T0,
    outcome: 'Sold today',
    member_id: 'm1',
  },
  field_data: { data: GOOD_DATA },
  process: TECH,
  recordings: [{ id: 'r1', started_at: T0, status: 'transcribed' }],
  segments: segs(GOOD),
  steps,
  checklist: [],
  options: [
    { title: 'Repair', price: 450 },
    { title: 'Repair and protect', price: 1450, items: { monthly: 149 }, chosen: true },
    { title: 'Replace', price: 11800 },
  ],
  discount: null,
  ...o,
});

Deno.test('line mapping: roles, phone speaker codes, times from the visit start', () => {
  const l = buildLines(visit());
  eq(l.length, GOOD.length, 'all lines');
  eq([l[0].role, l[0].sp, l[0].at, l[1].role, l[1].sp], ['employee', 'T', '01:02', 'customer', 'H'], 'first lines');
  eq(buildLines(visit({ interaction: { ...visit().interaction, track: 'sales' } }))[0].sp, 'R', 'sales employee is R');
});

Deno.test('step timing: each line belongs to the step the employee was on', () => {
  const l = buildLines(visit());
  eq([l[0].sid, l[10].sid, l[15].sid], ['s_disc', 's_present', 's_close'], 'steps by time');
});

Deno.test('two recordings in one visit: the second is shifted by its start; each uses its best source', () => {
  const v = visit({
    recordings: [
      { id: 'r1', started_at: T0 },
      { id: 'r2', started_at: at(1200) },
    ],
    segments: [
      ...segs(GOOD.slice(0, 4)),
      ...segs([[0, 'C', 'live text that the full transcript replaces']], 'r1', 'server_live'),
      ...segs(
        [
          [105, 'T', 'Which option would you like to go with?'],
          [110, 'C', 'The middle one.'],
        ],
        'r2',
        'server_live'
      ),
    ],
  });
  const l = buildLines(v);
  ok(!l.some(x => /replaces/.test(x.text)), 'recording 1 uses its full transcript only');
  const ask = l.find(x => /Which option/.test(x.text))!;
  eq([ask.ms, ask.at, ask.rid, ask.sid], [1305000, '21:45', 'r2', 's_close'], 'recording 2 shifted by 20 minutes');
});

Deno.test('background voices are left out: a TV line about safety is not a customer priority', () => {
  const v = visit({
    segments: [
      ...segs(GOOD),
      ...segs(
        [
          [200, 'C', 'Breaking news: gas leak downtown, carbon monoxide warning', { relevance: 'background' }],
          [210, 'X', 'safety safety safety carbon monoxide'],
        ],
        'r1'
      ),
    ],
  });
  const out = scoreVisit(v);
  ok(!out.priorities.some(p => p.topic === 'safety'), 'no safety priority from the TV or another voice');
  eq(out.priorities[0].topic, 'comfort', 'top priority is comfort');
});

Deno.test('priorities: only customer lines count; a louder line counts as emphasis', () => {
  const out = scoreVisit(visit());
  const comfort = out.priorities.find(p => p.topic === 'comfort')!;
  ok(
    comfort.evidence.some((q: { loud: boolean }) => q.loud),
    'the louder line is marked'
  );
  // the employee saying "upstairs" twice does not add mentions: 4 customer lines mention comfort
  eq(comfort.evidence.length, 4, 'customer mentions only');
  ok(
    out.priorities.every(p => typeof p.weight === 'number' && p.rank >= 1),
    'weights and ranks'
  );
});

Deno.test('a good technician visit scores strong, every line with a reason', () => {
  const out = scoreVisit(visit());
  const t = out.scores.find(s => s.scorecard === 'tech_visit')!;
  ok(
    t.total >= 85,
    'total ' +
      t.total +
      ' ' +
      JSON.stringify(t.items.lines.map((x: { id: string; pts: number; why: string }) => [x.id, x.pts, x.why]))
  );
  eq(t.tier, 'Strong', 'tier');
  eq(
    t.items.lines.map((x: { id: string; max: number }) => [x.id, x.max]),
    [
      ['adherence', 25],
      ['discovery', 15],
      ['listening', 15],
      ['options', 20],
      ['objections', 10],
      ['closing', 15],
    ],
    'lines and points'
  );
  ok(
    t.items.lines.every((x: { why: string }) => x.why.length > 10),
    'reasons'
  );
  ok(t.items.lines.find((x: { id: string }) => x.id === 'closing').moment.ms === 1305000, 'closing moment is the ask');
  ok(
    out.scores.some(s => s.scorecard === 'compliance' && s.total === 100),
    'compliance 100'
  );
  ok(
    out.scores.some(s => s.scorecard === 'talk_time'),
    'talk time saved'
  );
});

Deno.test('The Whole-Home Visit: only what was asked for counts, the tune-up only for whoever does it', () => {
  const proc = {
    track: 'tech',
    visit: true,
    steps: [
      {
        id: 'x_contract',
        title: 'Upfront contract',
        fields: [
          { id: 'v_health', type: 'pick', label: 'Health check', required: true },
          {
            id: 'e_three',
            type: 'task',
            label: 'The three questions',
            required: true,
            when: { id: 'v_health', is: ['Yes, go ahead'] },
          },
        ],
      },
      { id: 'x_assessment', title: 'Home assessment', fields: [] },
      {
        id: 's_indoor',
        title: 'Indoor unit',
        sub: 'x_assessment',
        fields: [{ id: 'c_split', type: 'check', label: 'Temperature split', required: true }],
      },
    ],
  };
  const total = (data: Record<string, unknown>) =>
    scoreVisit(visit({ process: proc, field_data: { data } })).scores.find(s => s.scorecard === 'compliance')!.total;
  eq(total({ v_health: 'No, just what I called about' }), 100, 'after a no, nothing else is owed');
  eq(total({ v_health: 'Yes, go ahead' }), 50, 'after a yes, the three questions are');
  eq(total({ v_health: 'Yes, go ahead', e_three: 'done' }), 100, 'a plumber owes no tune-up');
  eq(total({ v_health: 'Yes, go ahead', e_three: 'done', v_full: 'yes' }), 67, 'whoever does the tune-up owes it');
});
Deno.test('a talk-over visit: interruptions counted, listening and objection handling drop', () => {
  const TALK: Seg[] = [
    [
      62,
      'T',
      'So these systems are single stage and the newer ones modulate and there are rebates and a lot of options we can talk about once I see the ductwork and the attic and the returns and how they are laid out in this house.',
    ],
    [64, 'C', 'The upstairs is hot.'],
    [
      70,
      'T',
      'Right, and the efficiency ratings are SEER2 now which changes how we compare equipment and what qualifies for the incentives this year from the utility and the manufacturer.',
    ],
    [72, 'C', 'Okay.'],
    [905, 'T', 'Here is a replacement at eleven thousand eight hundred.'],
    [920, 'C', "That's too expensive."],
    [922, 'T', 'I can do a ten percent discount today.'],
  ];
  const out = scoreVisit(
    visit({
      segments: segs(TALK),
      field_data: {
        data: { k_intro: 'done', f_dm: 'Yes', c_cap: { r: 'fail' }, c_static: { r: 'pass' }, c_furnace: { r: 'pass' } },
      },
      options: [{ title: 'Replace', price: 11800 }],
      interaction: { ...visit().interaction, outcome: null },
    })
  );
  const t = out.scores.find(s => s.scorecard === 'tech_visit')!;
  const ln = (id: string) => t.items.lines.find((x: { id: string }) => x.id === id);
  ok(t.items.talk.talkovers >= 1, 'talk-over counted: ' + JSON.stringify(t.items.talk));
  ok(t.items.talk.employee_pct >= 80, 'employee talked most');
  eq(ln('objections').pts, 0, 'no question before answering, discount before holding price');
  ok(ln('listening').pts <= 5, 'listening low: ' + ln('listening').pts);
  ok(t.total < 70, 'at risk: ' + t.total);
  eq(t.tier, 'At risk', 'tier');
  ok(t.improvements.length >= 1 && t.improvements.length <= 3, 'up to 3 improvements');
});

Deno.test("sales visit: the 100-point sales scorecard, from the transcript and the phone's answers", () => {
  const SALES = {
    track: 'sales',
    steps: [
      {
        id: 'ss_disc',
        title: 'Discovery',
        fields: ['k_open', 'k_probe', 'k_stay', 'k_emotion', 'k_dm', 'k_agenda'].map(id => ({
          id,
          type: 'task',
          label: id,
          required: true,
        })),
        triggers: [
          {
            id: 't_obj_price',
            kind: 'phrase',
            who: 'homeowner',
            scope: 'visit',
            phrases: ['too expensive', 'more than i expected'],
            also: [],
            unless: [],
            label: 'Price objection',
          },
        ],
      },
      {
        id: 'ss_close',
        title: 'Close',
        fields: ['k_ask', 'k_isolate'].map(id => ({ id, type: 'task', label: id, required: true })),
      },
    ],
  };
  const out = scoreVisit(
    visit({
      interaction: { ...visit().interaction, track: 'sales' },
      process: SALES,
      steps: [
        { step_id: 'ss_disc', event: 'entered', at: at(0) },
        { step_id: 'ss_close', event: 'entered', at: at(900) },
      ],
      field_data: {
        data: {
          k_open: 'done',
          k_probe: 'done',
          k_stay: 'done',
          k_emotion: 'done',
          k_dm: 'done',
          k_agenda: 'done',
          k_ask: 'done',
          k_isolate: 'done',
        },
      },
    })
  );
  const s = out.scores.find(x => x.scorecard === 'sales_100')!;
  ok(s && s.total > 0 && s.total <= 100, 'sales total ' + (s && s.total));
  eq(
    s.items.cats.map((c: { key: string; max: number }) => [c.key, c.max]),
    SCORECARD.map((c: { key: string; max: number }) => [c.key, c.max]),
    'same categories as the app'
  );
  ok(
    ['Strong / high-converting', 'Developing / needs tuning', 'At risk / core habits missing'].includes(s.tier),
    'app tier names'
  );
  eq(
    SC_TIERS.map((t: { min: number }) => t.min),
    [85, 70, 0],
    'tiers 85 / 70'
  );
  const calm = s.items.cats.flatMap((c: { items: unknown[] }) => c.items).find((i: { id: string }) => i.id === 'calm');
  ok(calm.moment && calm.moment.ms === 960000 && !('text' in calm.moment), 'objection moment is a time, no words');
  ok(!out.scores.some(x => x.scorecard === 'tech_visit'), 'no technician score on a sales call');
});

Deno.test("CSR call: compliance only, from the phone's answers", () => {
  const CSR = {
    track: 'csr',
    steps: [
      {
        id: 'c1',
        title: 'Greeting',
        fields: [
          { id: 'k_greet', type: 'task', label: 'Greeting', required: true },
          { id: 'k_dnc', type: 'task', label: 'Recording disclosure', required: true, compliance: true },
        ],
      },
    ],
  };
  const out = scoreVisit(
    visit({
      interaction: { ...visit().interaction, track: 'csr' },
      process: CSR,
      field_data: { data: { k_greet: 'done' } },
      steps: [],
      options: [],
    })
  );
  const c = out.scores.find(x => x.scorecard === 'compliance')!;
  eq([c.total, c.items.critical], [50, ['Recording disclosure']], 'a compliance item open caps the score at 50');
  ok(!out.scores.some(x => x.scorecard === 'tech_visit' || x.scorecard === 'sales_100'), 'no visit or sales score');
});

Deno.test('scores never hold customer words; only priorities keep quotes', () => {
  const out = scoreVisit(visit());
  const scoresText = JSON.stringify(out.scores);
  for (const phrase of ['miserable', '$412', "kids can't sleep", 'middle one', 'ten more years'])
    ok(!scoresText.includes(phrase), 'scores contain: ' + phrase);
  ok(JSON.stringify(out.priorities).includes('miserable'), 'priorities keep the quote for the play button');
});

Deno.test('no process and no transcript: no crash, nothing invented', () => {
  const out = scoreVisit({
    interaction: { id: 'i2', track: 'tech', started_at: T0 },
    segments: [],
    recordings: [],
    steps: [],
    checklist: [],
    options: [],
  });
  eq(out.scores, [], 'no scores without a process or speakers');
  eq(out.priorities, [], 'no priorities');
});

// Upgrade 14: the server runs the same new trigger kind and the same ethics scoring as the phone.
import { evalTriggers, salesScore } from './rules.gen.ts';
Deno.test('monologue trigger: fires on a long rep stretch, quiet when the homeowner answers in between', () => {
  const proc = {
    steps: [
      {
        id: 'o',
        title: 'Options',
        fields: [],
        triggers: [{ id: 't_m', kind: 'monologue', scope: 'step', minWords: 40, unlessDone: [], on: true }],
      },
    ],
  };
  const words = (n: number) => Array(n).fill('option').join(' ');
  const long = [
    { sp: 'R', text: words(25), si: 'o', at: '10:00' },
    { sp: 'R', text: words(20), si: 'o', at: '10:20' },
  ];
  eq(
    evalTriggers(proc, { tx: long, data: {}, screen: 'step', idx: 0, order: ['o'] }).map((f: { key: string }) => f.key),
    ['t_m'],
    'long stretch fires'
  );
  const broken = [long[0], { sp: 'H', text: 'Which one is quieter?', si: 'o', at: '10:10' }, long[1]];
  eq(
    evalTriggers(proc, { tx: broken, data: {}, screen: 'step', idx: 0, order: ['o'] }).length,
    0,
    'a homeowner reply resets it'
  );
});
Deno.test(
  'sales scorecard: pressure or scare lines cost 4 each on Stayed calm (8 at most); labeling gives 4 on Isolated',
  () => {
    const calm = (fired: { tid: string }[], data: Record<string, string> = { k_listen: 'done' }) =>
      salesScore({ tx: [], data }, fired, null).cats.flatMap((c: { items: { id: string; pts: number }[] }) => c.items);
    const pt = (items: { id: string; pts: number }[], id: string) => items.find(i => i.id === id)!.pts;
    eq(pt(calm([]), 'calm'), 10, 'no guard lines');
    eq(pt(calm([{ tid: 't_psy_pressure' }]), 'calm'), 6, 'one pressure line');
    eq(
      pt(calm([{ tid: 't_psy_pressure' }, { tid: 't_psy_scare' }, { tid: 't_psy_pressure' }]), 'calm'),
      2,
      'capped at 8'
    );
    const obj = [{ tid: 't_obj_price' }];
    eq(pt(calm(obj, {}), 'isolate'), 2, 'objection heard, not isolated, not labeled');
    eq(pt(calm(obj, { k_label: 'done' }), 'isolate'), 4, 'labeled but not isolated');
    eq(pt(calm(obj, { k_label: 'done', k_isolate: 'done' }), 'isolate'), 10, 'isolated');
  }
);

// Upgrade 32: the discovery score
Deno.test('discovery: scored from the conversation, with no customer words kept', () => {
  const out = scoreVisit(visit());
  const d = out.scores.find(s => s.scorecard === 'discovery');
  ok(d, 'a discovery score');
  ok(d.total > 0 && d.total <= 100 && typeof d.tier === 'string', 'total and tier');
  eq(
    d.items.parts.reduce((t: number, p: { max: number }) => t + p.max, 0),
    100,
    'parts add to 100'
  );
  ok(d.items.questions >= 5 && d.items.open <= d.items.questions, 'questions counted');
  ok(
    d.items.best && /\?$/.test(d.items.best.text) && d.items.best.moment && d.items.best.moment.at,
    'the best question, with its moment'
  );
  const words = JSON.stringify(d);
  // a family role ("your husband") can appear in a suggested question; their own words, numbers and names never do
  for (const w of ['miserable', '\\$412', 'kids can.t sleep', 'clunk', 'on the phone'])
    ok(
      !new RegExp(w).test(words),
      'no customer words: ' + w + ' in ' + (words.match(new RegExp('.{60}' + w + '.{30}')) || [''])[0]
    );
  for (const m of d.items.missed)
    ok(m.moment && m.topic && !/"/.test(m.ask || ''), 'a missed door is a moment, a topic and a quote-free question');
});
Deno.test('discovery: The Whole-Home Visit counts their reason, and the other areas after a yes', () => {
  const lines = [
    ['employee', 'What are you noticing that made you think about the ducts?'],
    ['customer', "There's dust everywhere."],
    ['employee', 'How long has that been going on?'],
    ['customer', 'About two years.'],
    ['employee', 'How well is your hot water keeping up?'],
    ['customer', 'It runs out before the second shower.'],
  ];
  const must = (data: Record<string, unknown>) =>
    scoreVisit({
      interaction: { track: 'tech', started_at: T0 },
      field_data: { data },
      segments: lines.map(([speaker, text], i) => ({
        id: i,
        source: 'device_live',
        start_ms: i * 4000,
        speaker,
        text,
      })),
    }).scores.find(s => s.scorecard === 'discovery')!.items.must as { label?: string; asked: boolean }[];
  const v_talk = { reason: ['air'], order: ['air', 'hvac', 'ins', 'elec', 'wh', 'water', 'plumb'] };
  const yes = must({ v_talk, v_health: 'Yes, go ahead', v_q: { bridge: 'yes' } });
  eq(yes.length, 7, 'all seven areas');
  eq(
    yes.filter(m => m.asked).map(m => m.label),
    ['Air and ducts', 'Water heater'],
    'what they talked about'
  );
  eq(must({ v_talk, v_health: 'No, just what I called about' }).length, 1, 'only their reason');
  eq(must({ v_health: 'Yes, go ahead' }).filter(m => m.label).length, 0, 'a visit from before scores as it did');
});

Deno.test('discovery: none when the employee asked no questions', () => {
  const out = scoreVisit(
    visit({
      segments: segs([
        [62, 'T', "I'll take a look at the system now."],
        [66, 'C', 'Okay.'],
      ]),
    })
  );
  ok(!out.scores.some(s => s.scorecard === 'discovery'), 'no score without questions');
});
Deno.test('discovery: a better conversation scores higher', () => {
  const thin = scoreVisit(
    visit({
      segments: segs([
        [62, 'T', 'Is it working okay?'],
        [66, 'C', "It's fine, the upstairs is kind of an oven at night."],
        [70, 'T', 'Okay, so do you want a new one or just a repair?'],
        [75, 'C', 'Not sure.'],
      ]),
    })
  );
  const good = scoreVisit(visit());
  const t = thin.scores.find(s => s.scorecard === 'discovery'),
    g = good.scores.find(s => s.scorecard === 'discovery');
  ok(t && g && g.total > t.total, `good ${g?.total} > thin ${t?.total}`);
  ok(t.items.missed.length >= 1 && t.items.habits.closed >= 1, 'the thin call: a missed door and closed questions');
});

// 0.45.0: the weak questions themselves, for the employee's next Prepare step
Deno.test('discovery: up to two of their own weak questions on a sales visit', () => {
  const v = visit({
    segments: segs([
      [62, 'T', 'Is it working okay?'],
      [66, 'C', "It's fine, the upstairs is kind of an oven at night."],
      [70, 'T', 'Okay, so do you want a new one or just a repair?'],
      [75, 'C', 'Not sure.'],
    ]),
  });
  eq(scoreVisit(v).scores.find(s => s.scorecard === 'discovery').items.weak, [], 'none on a technician visit');
  const sales = scoreVisit({ ...v, interaction: { ...v.interaction, track: 'sales' } });
  const w = sales.scores.find(s => s.scorecard === 'discovery').items.weak;
  eq(
    w.map((x: { kind: string; better: string }) => [x.kind, x.better]),
    [
      ['opening', 'x5.30'],
      ['closed', 'x5.10'],
    ],
    'the habit and the better question'
  );
  for (const x of w) {
    ok(/\?$/.test(x.text) && x.moment.at, 'their question and when they asked it');
    ok(!/oven|not sure/i.test(JSON.stringify(x)), "never the homeowner's answer");
  }
});

// Upgrade 33: the learning loop
Deno.test('learning: library questions asked and what each answer opened, ids and counts only', () => {
  const out = scoreVisit(
    visit({
      segments: segs([
        [62, 'T', 'How old is the system, roughly?'],
        [66, 'C', 'About 15 years.'],
        [70, 'T', 'Who lives here with you?'],
        [74, 'C', 'My mom and my two kids.'],
        [80, 'T', 'When was it last serviced?'],
        [84, 'C', 'Not sure.'],
      ]),
    })
  );
  ok(out.uses.length === 3, 'uses recorded: ' + JSON.stringify(out.uses));
  for (const u of out.uses) {
    ok(
      /^[a-z0-9_.-]{1,60}$/.test(u.question_id) &&
        ['sales', 'tech'].includes(u.track) &&
        typeof u.opened === 'boolean' &&
        typeof u.answered === 'boolean',
      'shape: ' + JSON.stringify(u)
    );
    eq(
      Object.keys(u).sort(),
      ['answered', 'buyer', 'doors', 'open_question', 'opened', 'question_id', 'real_answer', 'track'],
      'only ids, labels and counts'
    );
  }
  ok(
    out.uses.some(u => u.opened),
    'at least one answer opened something'
  );
  eq(scoreVisit(visit({ segments: segs([[62, 'T', "I'll take a look now."]]) })).uses, [], 'no questions, no uses');
});

Deno.test('questions the AI wrote: checked again before they are saved', () => {
  const visit = (written: unknown, said = 'It gets hot at night.') =>
    scoreVisit({
      interaction: { track: 'sales', started_at: T0 },
      field_data: { written },
      segments: [
        { id: 1, source: 'device_live', start_ms: 1000, speaker: 'employee', text: 'How is that affecting you?' },
        { id: 2, source: 'device_live', start_ms: 5000, speaker: 'customer', text: said },
      ],
    }).written;
  const q = { stage: 'ladder', rung: 'effect', answered: true, opened: true };
  eq(
    visit([{ ...q, text: 'What does bedtime look like for {{person}} on hot nights?', name: 'Martha', opened: 'yes' }]),
    [
      {
        text: 'What does bedtime look like for {{person}} on hot nights?',
        stage: 'ladder',
        rung: 'effect',
        opened: false,
        topic: 'comfort',
      },
    ],
    'a clean copy is kept, with nothing extra the phone sent'
  );
  for (const text of [
    'How is Martha sleeping?',
    'What happens at 1234 Maple?',
    'How do you feel about her asthma?',
    '{{phone}}?',
    '',
  ])
    eq(visit([{ ...q, text }]), [], 'turned away: ' + text);
  eq(visit([{ ...q, text: 'How does that feel?', stage: 'must' }]), [], 'only ladder and outcome questions');
  eq(
    visit([{ ...q, text: 'What is it like when you wake up hot every night?' }], 'We wake up hot every night.'),
    [],
    "the homeowner's own words, found in the whole conversation"
  );
  const unknown = (text: string) =>
    scoreVisit({
      interaction: { track: 'sales', started_at: T0 },
      field_data: { written: [{ ...q, text: 'What is it like when you wake up hot every night?' }] },
      segments: [{ id: 1, source: 'device_live', start_ms: 1000, speaker: 'unknown', text }],
    }).written.length;
  eq(
    unknown('what is it like when you wake up hot every night'),
    1,
    'speaker unknown: the rep asking it is not the homeowner'
  );
  eq(unknown('we wake up hot every night'), 0, "speaker unknown: the homeowner's words still count");
  eq(visit('x'), [], 'not a list');
  eq(visit(undefined), [], 'nothing sent');
});

Deno.test("a question the company added is scored under its own id, for that company's visit only", () => {
  const visit = (library: unknown) =>
    scoreVisit({
      interaction: { track: 'sales', started_at: T0 },
      library,
      segments: [
        {
          id: 1,
          source: 'device_live',
          start_ms: 1000,
          speaker: 'employee',
          text: 'What does bedtime look like for your mom on hot nights?',
        },
        {
          id: 2,
          source: 'device_live',
          start_ms: 5000,
          speaker: 'customer',
          text: 'She is miserable, she sleeps on the couch.',
        },
      ],
    }).uses.map((u: { question_id: string }) => u.question_id);
  const text = 'What does bedtime look like for {{person}} on hot nights?';
  const added = [
    { id: 'co.e1', set: 'discovery', stage: 'ladder', rung: 'effect', topic: 'comfort', track: 'sales', text },
  ];
  eq(visit({ added }), ['co.e1'], 'their company');
  eq(visit(undefined), [], "the next company's visit does not see it");
});
