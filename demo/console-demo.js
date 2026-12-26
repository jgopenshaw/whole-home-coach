/* =========================================================
   Whole-Home Coach: pitch demo data for the leader console
   ---------------------------------------------------------
   DEMO BUILD ONLY. scripts/build-pitch-demo.sh puts this file
   in a copy of the console (after js/vendor/supabase.js) for a
   hosted demo. It is never in the real console: index.html in
   leader-console/ does not load it.

   It stands in for the database with sample data so the pages
   that normally need a signed-in account (Visits, review
   queue, Scoreboard, coach drafts, AI settings) can be shown.
   Every page carries a "Sample data" bar. Nothing is saved:
   writes are accepted and thrown away.
   ========================================================= */
(function () {
  window.CONFIG = Object.assign(window.CONFIG || {}, {
    SUPABASE_URL: 'https://sample.invalid',
    SUPABASE_ANON_KEY: 'sample',
    DEMO_PITCH: true,
  });
  const H = 3600e3,
    D = 24 * H,
    now = Date.now();
  const ago = ms => new Date(now - ms).toISOString();
  const TENANT = 't-sample',
    POD = 'pod-north';
  // Each demo console gets its own private pod codes, so no two people's demos ever share a live link.
  const freshCode = () => {
    const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const c = [...crypto.getRandomValues(new Uint8Array(12))].map(x => A[x % A.length]).join('');
    return c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8);
  };
  const me = {
    id: 'm-morgan',
    tenant_id: TENANT,
    team_id: POD,
    role: 'manager',
    full_name: 'Morgan Reyes',
    email: 'morgan@sample.example',
    user_id: 'u-morgan',
    active: true,
  };
  const ppl = [
    ['m-jordan', 'Jordan Ellis', 'tech'],
    ['m-sam', 'Sam Patel', 'sales'],
    ['m-avery', 'Avery Lin', 'tech'],
    ['m-casey', 'Casey Ruiz', 'sales'],
    ['m-taylor', 'Taylor Brooks', 'tech'],
    ['m-riley', 'Riley Shaw', 'lead'],
  ];
  const members = [me].concat(
    ppl.map(([id, n, r]) => ({
      id,
      tenant_id: TENANT,
      team_id: id === 'm-casey' || id === 'm-taylor' ? 'pod-south' : POD,
      role: r,
      full_name: n,
      email: n.split(' ')[0].toLowerCase() + '@sample.example',
      user_id: 'u-' + id,
      active: true,
    }))
  );
  const teams = [
    { id: POD, name: 'North Pod', pod_code: freshCode(), tracks: ['tech', 'sales'] },
    { id: 'pod-south', name: 'South Pod', pod_code: freshCode(), tracks: ['tech', 'sales'] },
  ];

  const V = (id, mid, emp, home, track, out, hrs, score, extra) =>
    Object.assign(
      {
        id,
        employee: emp,
        member_id: mid,
        customer: home,
        track,
        status: 'completed',
        outcome: out,
        started_at: ago(hrs * H),
        consent: 'granted',
        recording_status: 'transcribed',
        recording_ms: (35 + (score % 40)) * 60e3,
        score,
      },
      extra || {}
    );
  const visits = [
    V('v-1', 'm-jordan', 'Jordan Ellis', 'Alvarez residence', 'tech', 'Repair and protect sold', 3, 88),
    V('v-2', 'm-sam', 'Sam Patel', 'Nguyen residence', 'sales', 'Thinking it over', 5, 72),
    V('v-3', 'm-avery', 'Avery Lin', 'Brooks residence', 'tech', 'Tune-up only', 7, 41),
    V('v-4', 'm-casey', 'Casey Ruiz', 'Ortiz residence', 'sales', 'Sold today', 26, 96),
    V('v-5', 'm-taylor', 'Taylor Brooks', 'Chen residence', 'tech', 'Safety repair done', 28, 80),
    V('v-6', 'm-jordan', 'Jordan Ellis', 'Kim residence', 'tech', 'Thinking it over', 30, 66),
    V('v-7', 'm-sam', 'Sam Patel', 'Garcia residence', 'sales', 'Sold today', 50, 91),
    V('v-8', 'm-avery', 'Avery Lin', 'Hughes residence', 'tech', null, 0.6, null, {
      status: 'in_progress',
      recording_status: 'uploading',
      recording_ms: null,
    }),
  ];

  visits.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const ai = { v: 1, model: 'claude-haiku-5-5' };
  const T0 = ago(3 * H);
  const lines = [
    {
      label: 'Process adherence',
      id: 'adherence',
      max: 25,
      pts: 22,
      why: '9 of 10 required items recorded; missed: static pressure.',
      moment: null,
    },
    {
      label: 'Discovery',
      id: 'discovery',
      max: 15,
      pts: 15,
      why: 'Their concern is on record in their words; asked how long they plan to stay and who decides.',
      moment: { ms: 66000, rid: 'r1', at: '01:06' },
    },
    {
      label: 'Listening for priorities',
      id: 'listening',
      max: 15,
      pts: 14,
      why: 'Came back to upstairs comfort when presenting.',
      moment: { ms: 905000, rid: 'r1', at: '15:05' },
    },
    {
      label: 'Presenting options',
      id: 'options',
      max: 20,
      pts: 18,
      why: 'Three options shown, with monthly payments.',
      moment: null,
    },
    {
      label: 'Objection handling',
      id: 'objections',
      max: 10,
      pts: 6,
      why: 'Asked what was behind the price concern; offered a discount before holding the price.',
      moment: { ms: 960000, rid: 'r1', at: '16:00' },
    },
    {
      label: 'Closing',
      id: 'closing',
      max: 15,
      pts: 13,
      why: 'Asked for a decision; next step set.',
      moment: { ms: 1305000, rid: 'r1', at: '21:45' },
    },
  ];
  const tx = [
    [1200, 'employee', "Just so it's on the recording: you're okay with me recording our visit today?"],
    [5200, 'customer', "Yes, that's fine."],
    [40000, 'employee', 'Before I start, what made today the day you called us?'],
    [66000, 'customer', 'The upstairs bedrooms are way too hot, and the bill keeps going up.'],
    [70000, 'customer', 'Our last bill was over four hundred dollars.'],
    [98000, 'employee', 'How long are you planning to stay in this home?'],
    [101000, 'customer', 'At least ten more years. The kids are in school here.'],
    [
      420000,
      'employee',
      'Your run capacitor is reading 3.9 against a 5 rating. That makes the compressor work harder.',
    ],
    [
      905000,
      'employee',
      'You told me the upstairs comfort matters most, so let me show you what each option does for that.',
    ],
    [960000, 'customer', "That's more than I expected."],
    [966000, 'employee', 'Fair. Can I ask what you were hoping to invest?'],
    [1080000, 'customer', 'How soon could you do it?'],
    [1305000, 'employee', 'Which option would you like to go with?'],
    [1309000, 'customer', "Let's do the repair and protect plan."],
  ];
  const SUMMARY = {
    headline: 'Weak run capacitor and a dirty coil; chose Repair and protect',
    cares_about: [
      { topic: 'Comfort', detail: 'Upstairs bedrooms too hot', quote: 'The upstairs bedrooms are way too hot' },
      { topic: 'Bills', detail: 'Last bill over $400', quote: 'over four hundred dollars' },
    ],
    findings: [
      { item: 'Run capacitor', detail: '3.9 µF against 5 rated', urgency: 'now' },
      { item: 'Evaporator coil', detail: 'Dirty; airflow reduced', urgency: 'soon' },
      { item: 'Static pressure', detail: 'Not measured', urgency: 'check' },
    ],
    options_shown: [
      { name: 'Repair', price_text: '$450', chosen: false },
      { name: 'Repair and protect', price_text: '$1,450', chosen: true },
      { name: 'Replace', price_text: '$11,800', chosen: false },
    ],
    decision: 'Chose Repair and protect; work booked for Thursday.',
    next_step: { what: 'Install capacitor and clean coil', who: 'Jordan Ellis', when: 'Thursday 8:00 AM' },
    safety_flags: [],
    transcript_source: 'server_final',
  };
  const NOTES = {
    built_on: [
      {
        customer_need: 'Upstairs too hot',
        our_answer: 'Explains how the capacitor and coil cleaning bring the upstairs back',
      },
      { customer_need: 'High bills', our_answer: 'Shows the efficiency the repair restores' },
    ],
    three_questions: {
      right_company: 'Shows the readings we took and the plan in writing',
      right_solution: 'Ties the repair to the upstairs comfort they asked about',
      fair_price: 'Restates the options as presented, nothing new',
    },
    back_pocket: [
      {
        concern: 'Price',
        guiding_question: 'What were you hoping to invest?',
        answer: 'The monthly plan keeps it under $45 a month',
      },
    ],
    check_before_sending: ['Confirm Thursday 8:00 AM still works'],
  };
  const COMM = {
    purpose: 'followup',
    status: 'draft',
    text: "Hi Karen, it's Jordan. Thanks for having me out today. We're set for Thursday at 8:00 AM to fix the capacitor and clean the coil.",
    email_subject: 'Your upstairs comfort and Thursday visit',
    email_body:
      'Hi Karen,\n\nThank you for having me out today. You told me the upstairs bedrooms were too hot and the bills were climbing, so here is what we found and what happens next.\n\nThe run capacitor reads 3.9 against a 5 rating, which makes the compressor work harder, and the indoor coil is dirty, which cuts airflow upstairs. The Repair and protect plan replaces the capacitor, cleans the coil and covers your two yearly tune-ups.\n\nWe are booked for Thursday at 8:00 AM. If anything changes, reply here or call me.\n\nJordan Ellis',
    email_notes: NOTES,
  };
  // know your buyer: what each sample visit recorded, and the AI's second opinion
  const BUY = {
    'v-1': {
      name: 'Step by step',
      backup: 'Show the work',
      pace: 'Measured',
      focus: 'People',
      order: 'How I got there first',
      key: 'relater',
      q: ['q1', 'q3', 'q4'],
      dec: 'q3',
      conf: 86,
      people: 2,
      matched: true,
      ev: [
        { text: 'At least ten more years. The kids are in school here.', at: '1:41' },
        { text: 'We need to talk first.', at: '4:10' },
      ],
      note: 'Fits what was said. Starting from what each of them told him and going one step at a time worked; keep it.',
    },
    'v-2': {
      name: 'Show the work',
      backup: 'Get to the point',
      pace: 'Measured',
      focus: 'Results',
      order: 'How I got there first',
      key: 'analytical',
      q: ['q1', 'q4', 'q3', 'q5'],
      dec: 'q4',
      conf: 74,
      people: 1,
      matched: false,
      ev: [{ text: 'We compared three quotes line by line.', at: '6:02' }],
      note: 'Fits. The price was rounded ("about twelve") instead of itemized; show the numbers in writing on the follow-up.',
    },
    'v-4': {
      name: 'Get to the point',
      backup: 'Show the work',
      pace: 'Fast',
      focus: 'Results',
      order: 'Recommendation first',
      key: 'driver',
      q: ['q1', 'q3'],
      dec: 'q3',
      conf: 81,
      people: 1,
      matched: true,
      ev: [{ text: 'Just tell me what works and when you can do it.', at: '2:15' }],
      note: 'Fits. Recommendation, price and date up front, brisk: a clean close.',
    },
    'v-7': {
      name: 'Paint the picture',
      backup: 'Step by step',
      pace: 'Fast',
      focus: 'People',
      order: 'Recommendation first',
      key: 'socializer',
      q: ['q1', 'q2', 'q3'],
      dec: 'q2',
      conf: 69,
      people: 2,
      matched: true,
      ev: [{ text: 'We host the whole family every Thanksgiving.', at: '3:30' }],
      note: 'Fits. Painting the holidays with a comfortable house landed well.',
    },
  };
  const bundleOf = id => {
    const v = visits.find(x => x.id === id) || visits[0];
    return {
      interaction: { id: v.id, started_at: v.started_at, track: v.track, status: v.status },
      employee: { id: v.member_id, name: v.employee },
      field_data: { job: { home: v.customer, id: 'Job 4' + v.id.slice(2) + '821' } },
      recordings:
        v.status === 'completed'
          ? [
              {
                id: 'r1',
                started_at: v.started_at,
                source: 'native_ios',
                status: 'transcribed',
                full_path: 'sample/r1.aac',
                chunks_received: 46,
                chunks_expected: 46,
                duration_ms: 1380000,
                gaps: [],
              },
            ]
          : [],
      transcript: tx.map(([ms, sp, text], i) => ({
        id: i + 1,
        start_ms: ms,
        end_ms: ms + 3000,
        speaker: sp,
        text,
        recording_id: 'r1',
        source: 'server_final',
        relevance: 'conversation',
      })),
      consent: [
        {
          decision: 'granted',
          method: 'verbal',
          parties: ['Karen', 'Tom'],
          state: 'AZ',
          all_party_state: false,
          at: v.started_at,
        },
        {
          decision: 'granted',
          method: 'verbal_on_recording',
          parties: ['Karen', 'Tom'],
          state: 'AZ',
          all_party_state: false,
          at: v.started_at,
        },
      ],
      steps: [
        { step_id: 'ss_disc', step_title: 'Discovery', event: 'entered', actor: 'employee', at: v.started_at },
        {
          step_id: 'ss_inspect',
          step_title: 'Inspect the system',
          event: 'missed',
          actor: 'ai',
          detail: { what: 'Static pressure not measured', post_call: true },
          at: v.started_at,
        },
      ],
      checklist: [
        ...(BUY[v.id]
          ? [
              { item_id: 'k_bq1', label: 'Ask Q1', value: 'done' },
              { item_id: 'k_bq3', label: 'Ask Q3', value: 'done' },
              { item_id: 'k_bq4', label: 'Ask Q4', value: 'done' },
              { item_id: 'f_bstyle', label: 'Buyer type (lead style)', value: BUY[v.id].name },
              { item_id: 'f_bbackup', label: 'Backup style', value: BUY[v.id].backup },
              { item_id: 'f_bpace', label: 'Pace', value: BUY[v.id].pace },
              { item_id: 'f_bfocus', label: 'Focus', value: BUY[v.id].focus },
              { item_id: 'f_border', label: 'They want', value: BUY[v.id].order },
            ]
          : []),
        { item_id: 'k1', label: 'Asked why today', value: 'done' },
        { item_id: 'k2', label: 'Capacitor reading', value: '3.9 µF' },
        { item_id: 'k3', label: 'Static pressure', value: '' },
      ],
      coach: [
        {
          kind: 'leader_message',
          text: 'Hold the price first. Lead with what Repair and protect does for the upstairs.',
          at: v.started_at,
        },
      ],
      notes: [],
      options: [
        { title: 'Repair', price: 450, chosen: false },
        { title: 'Repair and protect', price: 1450, chosen: true },
        { title: 'Replace', price: 11800, chosen: false },
      ],
      priorities: [
        {
          topic: 'upstairs comfort',
          weight: 5.5,
          rank: 1,
          source: 'ai',
          evidence: [
            {
              ms: 66000,
              rid: 'r1',
              at: '01:06',
              text: 'The upstairs bedrooms are way too hot',
              why: 'Raised three times, with emphasis',
              loud: true,
            },
          ],
        },
        {
          topic: 'bills',
          weight: 2,
          rank: 2,
          source: 'transcript',
          evidence: [{ ms: 70000, rid: 'r1', at: '01:10', text: 'Our last bill was over four hundred dollars.' }],
        },
      ],
      scores: [
        {
          scorecard: 'tech_visit',
          scored_by: 'transcript',
          total: v.score || 88,
          max: 100,
          tier: 'Strong',
          strengths: [
            'Discovery: their concern is on record in their words.',
            'Closing: asked for a decision and set the next step.',
          ],
          improvements: ['Hold the price and restate the value before any discount.'],
          items: { lines, missed: [{ step: 'Inspect the system', items: ['Static pressure'] }] },
        },
        {
          scorecard: 'talk_time',
          scored_by: 'transcript',
          total: 46,
          max: 100,
          items: {
            employee_pct: 46,
            longest_ms: 42000,
            longest_at: { ms: 905000, rid: 'r1', at: '15:05' },
            talkovers: 1,
            talkover_at: [{ ms: 961000, rid: 'r1', at: '16:01' }],
          },
        },
        {
          scorecard: 'sales_100',
          scored_by: 'ai',
          total: 84,
          max: 100,
          tier: 'Strong',
          items: [
            {
              id: 'drivers',
              points: 9,
              max: 10,
              cat: 'disc',
              label: 'Uncovered emotional and practical drivers',
              reason: 'Asked about comfort, bills and how long they plan to stay',
              quote: 'what made today the day',
              at: '0:40',
            },
          ],
          strengths: ['Tied the options to the upstairs'],
          improvements: ['Hold the price before offering a discount'],
        },
      ],
      insights: [
        ...(BUY[v.id]
          ? [
              {
                kind: 'buyer_read',
                source: 'ai',
                payload: Object.assign(
                  {
                    pace: BUY[v.id].pace.toLowerCase(),
                    focus: BUY[v.id].focus.toLowerCase(),
                    style: BUY[v.id].name,
                    readiness: 'none',
                    backup: BUY[v.id].backup,
                    evidence: BUY[v.id].ev,
                    recorded: BUY[v.id].name,
                    delivery_matched: BUY[v.id].matched,
                    note: BUY[v.id].note,
                  },
                  ai
                ),
              },
            ]
          : []),
        { kind: 'summary', source: 'ai', payload: SUMMARY },
        { kind: 'communication', source: 'ai', payload: COMM },
        {
          kind: 'objection',
          source: 'ai',
          payload: Object.assign(
            {
              objection: 'Price higher than expected',
              type: 'price',
              response: 'Asked what they hoped to invest, then showed the monthly plan',
              resolved: true,
              quote: "That's more than I expected",
              at: '16:00',
            },
            ai
          ),
        },
        {
          kind: 'buying_signal',
          source: 'ai',
          payload: Object.assign(
            { signal: 'Asked about install dates', quote: 'How soon could you do it?', at: '18:00' },
            ai
          ),
        },
        {
          kind: 'followup_action',
          source: 'ai',
          payload: Object.assign(
            { what: 'Confirm Thursday install by text the day before', who: 'employee', when: 'Wednesday' },
            ai
          ),
        },
        {
          kind: 'risk',
          source: 'ai',
          payload: Object.assign({ risk: 'System is 14 years old; replacement likely within 2 years', quote: '' }, ai),
        },
        {
          kind: 'marketing_segment',
          source: 'ai',
          payload: Object.assign(
            {
              segment: 'aging system, comfort-driven',
              interests: ['heat pump', 'zoning'],
              equipment_age_years: 14,
              timeline: 'within 2 years',
              financing_interest: true,
            },
            ai
          ),
        },
      ],
    };
  };

  const monday = t => {
    const d = new Date(t);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const wk = (n, o) =>
    Object.assign(
      {
        week_of: monday(now - n * 7 * D),
        current: n === 0,
        visits: 0,
        opportunity_calls: 0,
        sold: 0,
        close_rate: null,
        avg_ticket: null,
        tickets: 0,
        checklist_pct: null,
        calls_coached: 0,
      },
      o
    );
  const base = {
    close_rate: 34,
    avg_ticket: 4300,
    period: 'Jul-Sep 2026',
    source: 'Sales report',
    updated_by: 'Morgan Reyes',
  };
  const rq = (id, why, extra) => {
    const v = visits.find(x => x.id === id);
    return Object.assign(
      {
        id,
        employee: v.employee,
        track: v.track,
        started_at: v.started_at,
        job: '4' + id.slice(2) + '821',
        score: v.score,
        required: 10,
        done: 9,
        missed_required: 1,
        safety: [],
        headline: SUMMARY.headline,
        why,
      },
      extra || {}
    );
  };
  const tenant = {
    id: TENANT,
    name: 'Sample Home Services',
    states: ['AZ'],
    outside_ai: true,
    ai_principles:
      'Care first: every recommendation starts with what the homeowner told us.\nHonesty: we show readings and photos, never pressure or scare.\nQuality: we explain the right way to do the job, then let them choose.',
    ai_company_facts:
      'Licensed, bonded and insured (license numbers in company settings).\nFull-time employees in every home; no subcontractors.\nWorkmanship warranty: [your warranty terms].\nIn business since [year].',
    ai_avoid_phrases: ['cheapest', 'limited time only', "you'll die", 'act now', 'guaranteed savings'],
  };

  const RPC = {
    my_member: () => me,
    interaction_bundle: a => bundleOf(a.p_id),
    review_queue: a => ({
      visits: a.p_days === 7 ? 23 : 7,
      checklist: { required: 70, done: 62, pct: 89 },
      by_member: [
        { employee: 'Jordan Ellis', visits: 2, pct: 92, avg_score: 77 },
        { employee: 'Sam Patel', visits: 2, pct: 88, avg_score: 82 },
        { employee: 'Avery Lin', visits: 1, pct: 70, avg_score: 41 },
        { employee: 'Casey Ruiz', visits: 1, pct: 100, avg_score: 96 },
        { employee: 'Taylor Brooks', visits: 1, pct: 90, avg_score: 80 },
      ],
      review: [
        rq('v-5', 'Safety: CO 35 ppm at the furnace', {
          safety: ['CO 35 ppm'],
          headline: 'CO reading high at the furnace; repaired and retested',
        }),
        rq('v-3', 'Lowest score: 41/100', {
          done: 6,
          missed_required: 4,
          headline: 'Tune-up only; no findings reviewed with the homeowner',
        }),
        rq('v-2', 'Thinking it over: follow-up due Thursday', {
          headline: 'Replacement consult; spouse not part of the decision yet',
        }),
      ],
      praise: rq('v-4', 'Best call: 96/100', {
        reviewed: true,
        headline: 'Chose the high-efficiency heat pump with zoning',
      }),
    }),
    pilot_scoreboard: () => ({
      timezone: 'America/Phoenix',
      pilot_start: monday(now - 3 * 7 * D),
      baseline: base,
      weeks: [
        wk(3, {
          visits: 21,
          opportunity_calls: 12,
          sold: 5,
          close_rate: 41.7,
          avg_ticket: 5200,
          tickets: 5,
          checklist_pct: 82,
          calls_coached: 6,
        }),
        wk(2, {
          visits: 24,
          opportunity_calls: 14,
          sold: 7,
          close_rate: 50,
          avg_ticket: 6100,
          tickets: 7,
          checklist_pct: 88,
          calls_coached: 9,
        }),
        wk(1, {
          visits: 23,
          opportunity_calls: 13,
          sold: 7,
          close_rate: 53.8,
          avg_ticket: 6734,
          tickets: 7,
          checklist_pct: 93,
          calls_coached: 11,
        }),
        wk(0, {
          visits: 8,
          opportunity_calls: 5,
          sold: 3,
          close_rate: 60,
          avg_ticket: 5900,
          tickets: 3,
          checklist_pct: 90,
          calls_coached: 3,
        }),
      ],
      pilot_total: {
        visits: 76,
        opportunity_calls: 44,
        close_rate: 50,
        avg_ticket: 6050,
        checklist_pct: 89,
        calls_coached: 29,
      },
    }),
    set_pilot_baseline: a => Object.assign(base, a.p_baseline || {}),
    buyer_learning: () => ({
      days: 365,
      visits: 140,
      questions: {
        q1: { asked: 140, decisive: 26 },
        q2: { asked: 118, decisive: 14 },
        q3: { asked: 131, decisive: 55 },
        q4: { asked: 124, decisive: 36 },
        q5: { asked: 107, decisive: 9 },
      },
      styles: {
        relater: { n: 48, sold: 28, kept: 41 },
        analytical: { n: 38, sold: 20, kept: 29 },
        driver: { n: 32, sold: 17, kept: 24 },
        socializer: { n: 22, sold: 11, kept: 16 },
      },
      delivery: {
        relater: { how: { n: 34, sold: 24 }, rec: { n: 14, sold: 4 } },
        analytical: { how: { n: 26, sold: 16 }, rec: { n: 12, sold: 4 } },
        driver: { rec: { n: 21, sold: 13 }, how: { n: 11, sold: 4 } },
        socializer: { rec: { n: 12, sold: 7 }, how: { n: 10, sold: 4 } },
      },
    }),
    copilot_stats: () => ({ drafts: 18, sent: 11, edited: 5, replaced: 2, dismissed: 0 }),
    copilot_record: a => ({ ok: true, status: a.p_status }),
    get_vocabulary: () => ['Repair and protect', 'run capacitor', 'static pressure', 'heat pump'],
    set_vocabulary: a => a.p_terms,
    set_ai_principles: a => {
      tenant.ai_principles = (a.p_text || '').trim() || null;
      return tenant.ai_principles;
    },
    set_ai_company: a => {
      tenant.ai_company_facts = a.p_facts;
      tenant.ai_avoid_phrases = a.p_avoid;
      return { facts: a.p_facts, avoid: a.p_avoid };
    },
    mark_followup_sent: a => ({ status: 'sent', channel: a.p_channel }),
  };
  const ROWS = {
    buyer_reads: Object.entries(BUY).map(([id, b]) => ({
      interaction_id: id,
      suggested_style: b.key,
      confirmed_style: b.key,
      backup_style: b.backup.toLowerCase(),
      confidence: b.conf,
      question_order: b.q,
      decisive_q: b.dec,
      people: b.people,
    })),
    tenants: [tenant],
    teams,
    members,
    interaction_list: visits,
    commitments: [],
    notes: [],
    process_versions: [],
    recordings: [],
    scores: [],
  };
  let nDraft = 0;
  const FN = {
    followup: b =>
      b.action === 'principles'
        ? {
            ok: true,
            default:
              'Built-in principles: care, honesty and quality. Lead with what the homeowner said matters. Never pressure or scare.',
          }
        : b.action === 'health'
          ? { ok: true, ai: 'on' }
          : { ok: true, status: 'done' },
    copilot: b =>
      /gas|smoke|carbon|co\b/i.test(b.question || '')
        ? { ok: true, status: 'safety' }
        : {
            ok: true,
            status: 'drafted',
            id: 'd' + ++nDraft,
            draft:
              'Hold the price for now. Remind them the upstairs is the reason they called, and that Repair and protect fixes it for under $45 a month. If they still want to think, set a call for Thursday at 5:30.',
            topic: 'discount',
            confidence: 84,
            check_first: false,
            reason: 'Based on your past answers about discounts',
          },
  };

  function query(table) {
    let rows = (ROWS[table] || []).slice();
    const o = {
      select() {
        return o;
      },
      order() {
        return o;
      },
      limit() {
        return o;
      },
      in() {
        return o;
      },
      gte() {
        return o;
      },
      lte() {
        return o;
      },
      neq() {
        return o;
      },
      is() {
        return o;
      },
      not() {
        return o;
      },
      or() {
        return o;
      },
      range() {
        return o;
      },
      eq(k, v) {
        if (table !== 'tenants') rows = rows.filter(r => r[k] === undefined || r[k] === v);
        return o;
      },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      single: async () => ({ data: rows[0] || null, error: null }),
      then(res, rej) {
        return Promise.resolve({ data: rows, error: null }).then(res, rej);
      },
      insert: async () => ({ data: null, error: null }),
      upsert: async () => ({ data: null, error: null }),
      delete: () => ({ eq: async () => ({ error: null }) }),
      update: () => ({ eq: async () => ({ error: null }) }),
    };
    return o;
  }
  const session = { access_token: 'sample', user: { id: me.user_id, email: me.email } };
  window.supabase = {
    createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signInWithOtp: async () => ({ error: null }),
        verifyOtp: async () => ({ data: { session } }),
        signOut: async () => ({ error: null }),
      },
      rpc: async (fn, args) => ({ data: RPC[fn] ? RPC[fn](args || {}) : null, error: null }),
      from: query,
      storage: {
        from: () => ({
          createSignedUrl: async () => ({ data: null, error: { message: 'Sample visit: no audio in the demo' } }),
          upload: async () => ({ error: null }),
        }),
      },
      functions: {
        invoke: async (name, opt) => ({
          data: FN[name] ? FN[name]((opt && opt.body) || {}) : { ok: true },
          error: null,
        }),
      },
    }),
  };

  // A live iPad waiting on the leader, so the coach draft can be shown on the Live monitor
  function livePhone() {
    if (typeof REMOTE === 'undefined') return;
    const t0 = window.__demoT0 || (window.__demoT0 = Date.now() - 31 * 60e3),
      at = s => t0 + s * 1000;
    const steps = [
      'Arrive and set the visit',
      'Discovery',
      'Inspect the system',
      'Review findings with the homeowner',
      'Present options',
      'Close and set follow-up',
    ];
    REMOTE['m-taylor'] = {
      seen: Date.now(),
      s: {
        v: 1,
        iid: 'v-live',
        tech: 'Taylor Brooks',
        job: { home: 'Martinez residence', booked: 'Whole-home check', heat: 'Hot lead' },
        screen: 'step',
        t0,
        idx: 4,
        of: 6,
        stepLabel: 'Present options',
        steps: steps.map((t, i) => ({ id: 's' + i, t, st: i < 4 ? 'd' : i === 4 ? 'c' : '' })),
        consent: 'yes',
        rec: 'on',
        miss: [],
        tx: [
          { at: '01:00', sp: 'T', text: 'What made today the day you called us?' },
          { at: '01:10', sp: 'H', text: 'The bedrooms upstairs never cool down, and the bill was $412.' },
          { at: '25:00', sp: 'T', text: 'Here are the three options, starting with what fixes the upstairs.' },
          { at: '28:20', sp: 'H', text: 'The other company was almost two thousand less.' },
          { at: '28:40', sp: 'H', text: 'Can you do ten percent off if we sign today?' },
        ],
        coach: [
          {
            from: 'me',
            text: 'They want 10% off to sign today. Other quote was $2k less. OK to approve?',
            t: at(1740),
          },
        ],
        waiting: true,
        safety: false,
        signals: 2,
        discount: 0,
        proc: { track: 'sales' },
        data: {
          f_bstyle: 'Show the work',
          f_bbackup: 'Get to the point',
          f_border: 'How I got there first',
          f_bdetail: 'All of it',
        },
      },
    };
  }
  window.addEventListener('load', () => {
    const bar = document.createElement('div');
    bar.textContent = 'Sample data · pitch demo · nothing is saved';
    bar.setAttribute('role', 'note');
    bar.style.cssText =
      'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:9999;background:#7a4b00;color:#fff;font:600 12px/1 system-ui,sans-serif;padding:7px 14px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none;letter-spacing:.02em';
    document.body.appendChild(bar);
    livePhone();
    setInterval(() => {
      if (typeof REMOTE !== 'undefined' && REMOTE['m-taylor']) REMOTE['m-taylor'].seen = Date.now();
    }, 10000);
  });
})();
