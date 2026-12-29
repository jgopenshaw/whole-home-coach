/* =========================================================
   Whole-Home Coach tenancy, roles and process tracks
   (shared: identical in both apps; load after sales.js)
   ---------------------------------------------------------
   The commercial product is multi-tenant SaaS. This file holds
   the client-side shape of that model so the demo already runs
   on it. The server is the real enforcer; nothing here is a
   security boundary.

   1. TENANT: the customer company (tenant) -> business units ->
      teams/pods -> members. In the demo it is sample data; with a
      backend, Services.tenant.load() gets it from the server and
      the tenant comes from the signed-in user's token, never from
      anything the browser picks.
   2. ROLES: every person has one role per tenant. The role decides
      which process track they run and what they may see or do.
   3. TRACK_DEFS: the process tracks. A tenant runs many processes at
      once: one active template per track per team, and any number
      of saved templates. tech = diagnostic workflow (in-home);
      sales = in-home consultative sales; csr = inbound calls and
      booking; outbound = call center lead calls (partner campaigns).
   4. Compliance: every process scores 0-100% from its required items
      and its compliance-critical triggers, the same way for every
      role, so "100% process compliance" means one thing everywhere.
   5. DATA_CLASSES: how each kind of data is labeled for tenant
      silos and for AI learning across tenants.
   ========================================================= */

const DATA_CLASSES = {
  T0: {
    name: 'Tenant restricted',
    desc: "Raw audio, transcripts, names, phone numbers, addresses, notes, photos. Lives only in the tenant's own partition. Never leaves it, never used to train shared models.",
  },
  T1: {
    name: 'Tenant confidential',
    desc: "Processes, scripts, price books, scores, coaching history. Visible only inside the tenant. Trains only that tenant's own coach (its style and process).",
  },
  D1: {
    name: 'De-identified learning data',
    desc: "Transcript segments after PII removal and tenant-identifier removal, tagged with step, outcome and role. Used for the shared base model only if the tenant's contract allows it.",
  },
  A0: {
    name: 'Aggregate benchmarks',
    desc: "Counts and rates across at least 5 tenants (e.g. median close rate by step completion). Never shows one tenant's numbers.",
  },
};

const TENANT_DEMO = {
  id: 'tn_demo',
  name: 'Demo Home Services',
  plan: 'Pilot',
  region: 'US',
  learning: { tenantCoach: true, sharedModel: true, benchmarks: true, consentOnFile: 'Master agreement (sample)' },
  units: [
    {
      id: 'bu_field',
      name: 'Residential HVAC',
      teams: [
        {
          id: 'pod_marcus',
          name: "Marcus's pod",
          kind: 'pod',
          lead: 'Marcus R.',
          tracks: ['tech', 'sales'],
          members: 6,
        },
      ],
    },
    {
      id: 'bu_cc',
      name: 'Contact center',
      teams: [
        { id: 'tm_csr', name: 'Inbound CSR team', kind: 'team', lead: 'Ana L.', tracks: ['csr'], members: 5 },
        {
          id: 'tm_out',
          name: 'Outbound lead gen (partner campaign)',
          kind: 'team',
          lead: 'Chris P.',
          tracks: ['outbound'],
          members: 8,
        },
      ],
    },
  ],
};

/* perms: what a role may do inside its own tenant. Nobody, at any role, can read another tenant's data. */
const ROLES = {
  tech: {
    name: 'Field technician',
    track: 'tech',
    device: 'Phone or tablet',
    perms: ['run_process', 'ask_coach', 'see_own_scores'],
  },
  sales: {
    name: 'Sales consultant',
    track: 'sales',
    device: 'Phone or tablet',
    perms: ['run_process', 'ask_coach', 'see_own_scores'],
  },
  csr: {
    name: 'CSR (inbound calls)',
    track: 'csr',
    device: 'Computer + headset',
    perms: ['run_process', 'ask_coach', 'see_own_scores'],
  },
  agent: {
    name: 'Call center agent (outbound)',
    track: 'outbound',
    device: 'Computer + headset',
    perms: ['run_process', 'ask_coach', 'see_own_scores'],
  },
  lead: {
    name: 'Pod / team leader',
    track: null,
    device: 'Computer',
    perms: ['monitor_team', 'guide_live', 'approve', 'edit_process', 'publish_process', 'see_team_scores', 'coach'],
  },
  manager: {
    name: 'Sales / ops manager',
    track: null,
    device: 'Computer',
    perms: ['monitor_unit', 'edit_process', 'publish_process', 'see_unit_scores', 'coach', 'dashboards'],
  },
  admin: {
    name: 'Company admin',
    track: null,
    device: 'Computer',
    perms: ['manage_users', 'manage_integrations', 'data_settings', 'audit_log', 'dashboards', 'export_data'],
  },
  analyst: { name: 'Analyst (read only)', track: null, device: 'Computer', perms: ['dashboards'] },
  platform: { name: 'Platform staff (NewCo)', track: null, device: 'Computer', perms: ['support_with_ticket'] }, // no tenant data by default; time-boxed access granted by the tenant admin, logged
};

/* Process tracks. seed() gives the built-in template for the track. conv: runs the conversation flow (checklist + live triggers + compliance score) instead of the tech diagnostic flow. */
const TRACK_DEFS = {
  tech: {
    name: 'Technicians',
    sub: 'Diagnostic workflows',
    person: 'tech',
    people: 'techs',
    role: 'tech',
    conv: false,
    party: 'Homeowners',
    st: 'ServiceTitan job',
    seed: () => seed(),
  },
  sales: {
    name: 'Sales consultants',
    sub: 'Consultative in-home sales',
    person: 'rep',
    people: 'reps',
    role: 'sales',
    conv: true,
    party: 'Homeowners',
    st: 'ServiceTitan job',
    seed: () => salesSeed(),
  },
  csr: {
    name: 'CSRs',
    sub: 'Inbound calls and booking',
    person: 'CSR',
    people: 'CSRs',
    role: 'csr',
    conv: true,
    party: 'Caller',
    st: 'ServiceTitan booking',
    seed: () => csrSeed(),
  },
  outbound: {
    name: 'Call center',
    sub: 'Outbound lead calls (partner campaigns)',
    person: 'agent',
    people: 'agents',
    role: 'agent',
    conv: true,
    party: 'Lead',
    st: 'CRM lead record',
    seed: () => outboundSeed(),
  },
};
const TRACK_IDS = Object.keys(TRACK_DEFS);
function trackDef(tr) {
  return TRACK_DEFS[tr] || TRACK_DEFS.tech;
}
function isConv(tr) {
  return !!trackDef(tr).conv;
}
function validTrack(tr) {
  return TRACK_IDS.includes(tr) ? tr : 'tech';
}

/* ---------------- built-in CSR template: inbound call to booked appointment ---------------- */
const ST_CSR = 'ServiceTitan › Booking (mock)';
function csrSeed() {
  const t = (id, l, h, o) => task(id, l, h, Object.assign({ st: ST_CSR }, o || {}));
  const steps = [
    {
      id: 'cs_open',
      key: 'greet',
      title: 'Greeting and disclosure',
      time: 'First 30 sec',
      goal: 'Answer warmly, give your name and the company name, and say the call may be recorded before anything else.',
      coach:
        'Say: "Thanks for calling, this is [name]. This call may be recorded so we can serve you better. How can I help today?"',
      fields: [
        t('c_greet', 'Greet with your name and the company name'),
        t('c_disclose', 'Recording disclosure said at the start of the call', null, { compliance: true }),
        psyItem(
          'k_psy_permission',
          'permission',
          'Ask before the questions ("Is it OK if I ask a few quick questions?")',
          ST_CSR
        ),
        {
          id: 'f_ctype',
          type: 'pick',
          label: 'Caller type',
          options: ['New customer', 'Existing customer', 'Club / plan member'],
          required: true,
          st: ST_CSR,
          demo: 'Existing customer',
        },
      ],
      triggers: [
        trig('t_c_late_disclose', {
          label: 'Talking about the problem before the recording disclosure',
          who: 'rep',
          phrases: ['what seems', "what's going on", 'tell me about'],
          withinMin: 1,
          unlessDone: ['c_disclose'],
          compliance: true,
          prompt: 'Give the recording disclosure now, before you go further.',
        }),
        ...psyTriggers.guards(),
      ],
    },
    {
      id: 'cs_safe',
      key: 'safety',
      title: 'Safety screen',
      time: 'Under 1 min',
      goal: 'Rule out an emergency first: gas smell, CO alarm, burning smell, water near electrical, no heat with vulnerable people in the home.',
      coach:
        'If there is a gas smell or CO alarm: tell them to leave the home and call the gas company or 911, then escalate to the on-call lead.',
      fields: [
        t('c_safety', 'Asked the safety questions'),
        {
          id: 'f_emerg',
          type: 'pick',
          label: 'Emergency?',
          options: ['No', 'Yes: escalated'],
          required: true,
          st: ST_CSR,
          demo: 'No',
        },
      ],
      triggers: [
        trig('t_c_gas', {
          label: 'Caller mentions gas smell, CO or burning',
          who: 'homeowner',
          phrases: ['gas smell', 'smell gas', 'carbon monoxide', 'co alarm', 'burning', 'smoke'],
          compliance: true,
          prompt:
            'Safety first: tell them to leave the home now and call the gas company or 911, then escalate to the on-call lead.',
        }),
      ],
    },
    {
      id: 'cs_need',
      key: 'discovery',
      title: 'Understand the need',
      time: '2-3 min',
      goal: 'Learn what is happening, since when, what they have tried, and what matters most to them (comfort, cost, timing, health).',
      coach:
        'Ask open questions and let them talk: "When did you first notice it? What would make this visit a win for you?"',
      fields: [
        t('c_open', 'Asked open questions about the problem'),
        t('c_priority', 'Asked what matters most to them'),
        psyItem(
          'k_psy_priority',
          'priority',
          'Write their number one priority in their own words for the tech',
          ST_CSR
        ),
        psyItem('k_label', 'label', 'Label the concern before answering it', ST_CSR),
        {
          id: 'f_issue',
          type: 'pick',
          label: 'Issue',
          options: ['No cool', 'No heat', 'Noise', 'High bills', 'Tune-up', 'Replacement quote', 'Other'],
          required: true,
          st: ST_CSR,
          demo: 'No cool',
        },
        {
          id: 'f_cnotes',
          type: 'longtext',
          label: 'Notes for the tech',
          required: true,
          st: ST_CSR,
          demo: 'Upstairs unit, warm air since Sunday. Kids at home. Wants a morning slot.',
        },
      ],
      triggers: [
        trig('t_c_price_phone', {
          label: 'Caller asks for a repair price over the phone',
          who: 'homeowner',
          phrases: ['how much', 'what does it cost', 'price for', 'ballpark'],
          prompt:
            'Do not quote repairs by phone. Explain the diagnostic fee and that the tech will give options with prices before any work.',
        }),
        psyTriggers.worry(),
      ],
    },
    {
      id: 'cs_offer',
      key: 'offer',
      title: 'Membership and offer',
      time: '1 min',
      goal: 'Check plan membership and current offers; offer the plan when it fits what they told you.',
      fields: [
        t('c_member', 'Checked membership status'),
        t('c_offer', 'Offered the plan or current offer when it fits', null, { required: false }),
      ],
    },
    {
      id: 'cs_book',
      key: 'book',
      title: 'Book and set expectations',
      time: '1-2 min',
      goal: 'Book the right slot, confirm address and contact details, explain the arrival window, the fee, and what the tech will do.',
      coach:
        'Read back: address, best phone, arrival window, diagnostic fee, and that the tech will text when on the way.',
      fields: [
        t('c_confirm', 'Confirmed address, phone and email'),
        t('c_fee', 'Explained the diagnostic fee and the arrival window'),
        t('c_dm', 'Asked that decision-makers be home for the visit'),
        { id: 'f_slot', type: 'text', label: 'Booked slot', required: true, st: ST_CSR, demo: 'Tue 8-10 AM' },
        {
          id: 'f_outcome',
          type: 'pick',
          label: 'Outcome',
          options: ['Booked', 'Callback scheduled', 'Not booked'],
          required: true,
          st: ST_CSR,
          demo: 'Booked',
        },
      ],
    },
    {
      id: 'cs_close',
      key: 'close',
      title: 'Close the call',
      time: '30 sec',
      goal: 'Thank them, recap the booking, and ask if there is anything else.',
      fields: [
        t('c_recap', 'Recapped the booking and thanked the caller'),
        psyItem(
          'k_psy_recap',
          'recap',
          'Recap what they told you in their words and ask "Did I get that right?"',
          ST_CSR
        ),
      ],
      triggers: [
        trig('t_c_leave', {
          kind: 'leave',
          label: 'Call ended with required items open',
          prompt: 'Required items are still open on this call. Go back and finish them.',
        }),
      ],
    },
  ];
  leaveUnless(steps);
  return {
    id: 'tpl_csr',
    track: 'csr',
    builtin: true,
    name: 'Inbound call to booked appointment',
    version: 2,
    rev: 2,
    steps,
  };
}

/* ---------------- built-in call center template: outbound lead call (partner campaigns) ---------------- */
const ST_OUT = 'CRM › Lead record (mock)';
function outboundSeed() {
  const t = (id, l, h, o) => task(id, l, h, Object.assign({ st: ST_OUT }, o || {}));
  const steps = [
    {
      id: 'ob_pre',
      key: 'precheck',
      title: 'Before dialing',
      time: 'Before the call',
      goal: "Only call leads you are allowed to call: consent on file for this company, not on the Do Not Call list, inside legal calling hours for the lead's time zone.",
      coach: 'The dialer should block bad calls. This checklist proves it on every call.',
      fields: [
        t('o_consent', 'Consent to be contacted on file for this company', null, { compliance: true }),
        t('o_dnc', 'Number checked against Do Not Call lists', null, { compliance: true }),
        t('o_hours', "Inside calling hours in the lead's time zone", null, { compliance: true }),
      ],
    },
    {
      id: 'ob_open',
      key: 'greet',
      title: 'Opening and disclosure',
      time: 'First 20 sec',
      goal: 'Say who you are, which company you are calling for and why, and that the call is recorded, then ask permission to continue.',
      coach:
        'Say: "Hi, this is [name] calling on behalf of [company] about the home comfort check you asked about. This call is recorded. Is now a good time for two minutes?"',
      fields: [
        t('o_ident', 'Gave your name and the company you call for'),
        t('o_disclose', 'Recording disclosure said', null, { compliance: true }),
        t('o_permission', 'Asked if now is a good time'),
        psyItem('k_psy_permission', 'permission', 'Say "no" is a fine answer', ST_OUT),
      ],
      triggers: [
        trig('t_o_optout', {
          label: 'Lead asks to stop calls',
          who: 'homeowner',
          phrases: ['stop calling', 'do not call', "don't call", 'take me off', 'remove me', 'unsubscribe'],
          compliance: true,
          prompt: 'Honor it now: confirm they will not be called again, mark Do Not Call, and end the call politely.',
        }),
        ...psyTriggers.guards(),
      ],
    },
    {
      id: 'ob_qual',
      key: 'discovery',
      title: 'Qualify',
      time: '1-3 min',
      goal: 'Confirm they own the home, the system age and type, the problem or interest, timing, and who makes the decision.',
      fields: [
        t('o_owner', 'Confirmed homeowner'),
        t('o_need', 'Asked about the problem or interest and the timing'),
        t('o_dm', 'Asked who else is part of the decision'),
        psyItem(
          'k_psy_implication',
          'implication',
          'Ask an implication question: what does the problem lead to?',
          ST_OUT
        ),
        psyItem('k_psy_priority', 'priority', 'Get their number one priority in their own words', ST_OUT),
        {
          id: 'f_age',
          type: 'pick',
          label: 'System age',
          options: ['Under 5 yrs', '5-10 yrs', '10-15 yrs', '15+ yrs', 'Not sure'],
          required: true,
          st: ST_OUT,
          demo: '10-15 yrs',
        },
        {
          id: 'f_interest',
          type: 'pick',
          label: 'Interest',
          options: ['Repair', 'Tune-up', 'Replacement', 'Just checking'],
          required: true,
          st: ST_OUT,
          demo: 'Replacement',
        },
      ],
      triggers: [
        trig('t_o_pitch', {
          label: 'Agent pitches price or equipment before qualifying',
          who: 'rep',
          phrases: ['special', 'discount', 'rebate', 'financing', 'per month', 'brand new system'],
          scope: 'step',
          unlessDone: ['o_need'],
          prompt: 'Qualify first: ask about the problem, timing and decision-makers before any offer.',
        }),
        psyTriggers.worry(),
      ],
    },
    {
      id: 'ob_set',
      key: 'book',
      title: 'Set the appointment',
      time: '1-2 min',
      goal: 'Offer two times, book one with all decision-makers present, confirm address and best phone, and say what happens next.',
      fields: [
        t('o_two', 'Offered two specific times'),
        t('o_confirm', 'Confirmed address, phone and decision-makers for the visit'),
        psyItem('k_label', 'label', 'Label the concern before answering it', ST_OUT),
        psyItem('k_psy_calm', 'calmclose', 'Calm close: offer the times once, then stop talking', ST_OUT),
        { id: 'f_slot', type: 'text', label: 'Appointment set', required: false, st: ST_OUT, demo: 'Thu 4-6 PM' },
        {
          id: 'f_outcome',
          type: 'pick',
          label: 'Outcome',
          options: ['Appointment set', 'Callback', 'Not interested', 'Do Not Call requested', 'Wrong number'],
          required: true,
          st: ST_OUT,
          demo: 'Appointment set',
        },
      ],
      triggers: [
        trig('t_o_notint', {
          label: 'Lead says not interested',
          who: 'homeowner',
          phrases: ['not interested', 'no thanks', "we're good"],
          prompt: 'Respect it. Ask once if a free check later in the season would help; if not, thank them and close.',
        }),
      ],
    },
    {
      id: 'ob_close',
      key: 'close',
      title: 'Wrap-up',
      time: '30 sec',
      goal: 'Recap, thank them, and log the outcome so the CSR and field team get a clean handoff.',
      fields: [
        t('o_recap', 'Recapped and thanked the lead'),
        psyItem('k_psy_recap', 'recap', 'Recap in their words and ask "Did I get that right?"', ST_OUT),
        {
          id: 'f_handoff',
          type: 'longtext',
          label: 'Handoff note for the CSR / tech',
          required: true,
          st: ST_OUT,
          demo: '14-yr-old system, wants replacement options, both owners home Thursday.',
        },
      ],
      triggers: [
        trig('t_o_leave', {
          kind: 'leave',
          label: 'Call ended with required items open',
          prompt: 'Required items are still open on this call. Finish them before the next dial.',
        }),
      ],
    },
  ];
  leaveUnless(steps);
  return {
    id: 'tpl_outbound',
    track: 'outbound',
    builtin: true,
    name: 'Outbound lead call (partner campaign)',
    version: 2,
    rev: 2,
    steps,
  };
}

/* A 'leave' trigger fires only if the call ends with required items open. */
function leaveUnless(steps) {
  const req = steps.flatMap(s => s.fields.filter(f => f.required).map(f => f.id));
  for (const s of steps) for (const t of s.triggers || []) if (t.kind === 'leave') t.unlessDone = req.slice();
}

/* ---------------- process compliance (same rule for every role) ----------------
   score = required items done / required items, in visible steps.
   Any compliance-critical item left open, or compliance-critical trigger fired, caps the score at 50% and marks the call non-compliant. */
/* @server-rules:begin compliance */
/** Is this item asked? An item with when: {id, is} waits for another answer (The Whole-Home Visit). */
const itemOn = (f, data) => !f.when || f.when.is.includes((data || {})[f.when.id]);
/** The steps that apply on this visit, with only the items that are asked. */
function openSteps(proc, data) {
  const d = data || {};
  return ((proc && proc.steps) || [])
    .filter(s => (!s.cond || !s.cond.length || s.cond.includes(d.f_systype)) && (!s.sub || d.v_full === 'yes'))
    .map(s =>
      (s.fields || []).every(f => itemOn(f, d))
        ? s
        : Object.assign({}, s, { fields: s.fields.filter(f => itemOn(f, d)) })
    );
}
function compliance(proc, data, fired) {
  const steps = openSteps(proc, data);
  const per = steps.map(s => {
    const req = s.fields.filter(f => f.required);
    const done = req.filter(f => isDoneVal((data || {})[f.id])).length;
    const critical = s.fields.filter(f => f.compliance && !isDoneVal((data || {})[f.id])).map(f => f.label);
    return { s, req: req.length, done, critical };
  });
  const req = per.reduce((t, x) => t + x.req, 0),
    done = per.reduce((t, x) => t + x.done, 0);
  const critTrig = (fired || []).filter(f => {
    for (const s of steps) for (const t of s.triggers || []) if (t.id === f.tid && t.compliance) return true;
    return false;
  });
  const critItems = per.flatMap(x => x.critical);
  let pct = req ? Math.round((done / req) * 100) : 100;
  if (critItems.length || critTrig.length) pct = Math.min(pct, 50);
  return { pct, req, done, per, critItems, critTrig, ok: pct === 100 && !critItems.length && !critTrig.length };
}
/* @server-rules:end compliance */

/* ---------------- conversation wrap-up for CSR and call center calls ---------------- */
function convSyncItems() {
  const def = trackDef(trackOf(P));
  const c = compliance(P, F.data, Object.values(F.fired || {}));
  const d = F.data;
  const caps = P.steps
    .flatMap(s => s.fields.filter(f => f.type !== 'task' && f.type !== 'photo' && d[f.id] != null && d[f.id] !== ''))
    .map(f => f.label + ': ' + (Array.isArray(d[f.id]) ? d[f.id].join(', ') : d[f.id]));
  return [
    { t: 'Process checklist', d: `${c.done} of ${c.req} required items · compliance ${c.pct}%` },
    { t: 'Captured details', d: caps.join(' · ') || 'Nothing captured' },
    { t: 'Outcome', d: d.f_outcome || 'Not recorded' },
    { t: 'Saved to', d: def.st + ' (mock)' },
  ];
}
function convSummary() {
  const c = compliance(P, F.data, Object.values(F.fired || {}));
  return `Outcome: ${F.data.f_outcome || 'not recorded'}${F.data.f_slot ? ' (' + F.data.f_slot + ')' : ''}. Process compliance ${c.pct}%${c.critItems.length ? '; compliance items open: ' + c.critItems.join('; ') : ''}${c.critTrig.length ? '; compliance alerts: ' + c.critTrig.map(x => x.label).join('; ') : ''}.`;
}

/* ---------------- coaching page for CSR and call center calls ---------------- */
function renderConvCoaching() {
  const def = trackDef(trackOf(P));
  const fired = window.CUR_FIRED || Object.values(F.fired || {});
  const c = compliance(P, F.data, fired);
  const col = n => (n >= 100 ? 'var(--pass)' : n >= 85 ? 'var(--warn)' : 'var(--fail)');
  const who = window.CUR_REP || (typeof techName === 'function' ? techName() : 'Team member');
  $('#app').innerHTML =
    (window.COACH_OPEN || '') +
    `
  <div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">After the call · ${esc(who)} · ${esc(def.name)}</span><h2 style="font-size:var(--fs-3xl)">Process compliance</h2></div>
   <span class="muted" style="font-size:var(--fs-s);max-width:460px">Scored from the checklist and the live triggers. Target is 100% on every call.</span></div>
  <div class="ins">
   <div class="card"><div class="rec-top"><h3>Compliance</h3><span class="price" style="font-size:var(--fs-3xl);color:${col(c.pct)}">${c.pct}<span style="font-size:var(--fs-xl);color:var(--muted)">%</span></span></div>
    <div class="prio" style="margin-top:10px">${c.per
      .filter(x => x.req)
      .map(x => {
        const p = Math.round((x.done / x.req) * 100);
        return `<div class="prow"><b style="font-weight:600">${esc(x.s.title)}</b><span class="sc">${x.done}/${x.req}</span><div class="bar"><i style="width:${p}%;background:${col(p)}"></i></div><small>${x.critical.length ? 'Compliance item open: ' + esc(x.critical.join('; ')) : p === 100 ? 'Complete' : 'Required items open'}</small></div>`;
      })
      .join('')}</div></div>
   <div style="display:grid;gap:16px;align-content:start">
    <div class="card"><h3>${c.ok && !fired.length ? 'Clean call' : c.ok ? 'Notes from the call' : 'Fix on the next call'}</h3><div class="ins-list">
     ${c.critItems.map(t => `<div class="ins-item"><span><b>Compliance:</b> ${esc(t)}</span><span class="pill fail">Required</span></div>`).join('')}
     ${c.critTrig.map(f => `<div class="ins-item"><span><b>${esc(f.label)}.</b> ${esc(f.prompt || '')}</span><span class="src">${esc(f.at || '')}</span></div>`).join('')}
     ${fired
       .filter(f => !c.critTrig.includes(f))
       .map(
         f =>
           `<div class="ins-item"><span><b>${esc(f.label)}.</b> ${esc(f.prompt || '')}</span><span class="src">${esc(f.at || '')}</span></div>`
       )
       .join('')}
     ${c.ok && !fired.length ? '<div class="ins-item"><span>Every required item done and no alerts. Keep it up.</span></div>' : ''}</div></div>
    <div class="card"><h3>Why this matters</h3><div class="tip">Every ${esc(def.person)} on every team is scored the same way: required items done, plus compliance items (disclosures, consent, Do Not Call, safety) that can never be skipped. Leaders see each call on the live monitor and in dashboards.</div></div>
   </div>
   ${typeof qpHTML === 'function' ? qpHTML() : ''}
  </div>` +
    (window.COACH_CLOSE || '');
}
