/* Whole-Home Coach core: process template, process engine, proposal builder, coach rules,
   simulated conversation and priority detection. Shared by the field app and the leader console. */
/* =========================================================
   Seed process: HVAC tune-up, built from the company's tune-up checklist.
   Ranges, prices and ServiceTitan field names are guesses.
   ========================================================= */
const SYS = [
  'AC + gas furnace',
  'Heat pump + air handler',
  'AC + electric air handler',
  'Dual fuel (heat pump + gas furnace)',
];
const GAS = [SYS[0], SYS[3]],
  HP = [SYS[1], SYS[3]];
const TYPES = {
  task: 'Checklist item',
  check: 'Pass / fail check',
  reading: 'Reading (number)',
  text: 'Short text',
  longtext: 'Notes',
  pick: 'Pick one',
  multi: 'Pick several',
  photo: 'Photo',
};
const TYPEICON = {
  task: '✓',
  check: 'P/F',
  reading: '123',
  text: 'Aa',
  longtext: '¶',
  pick: '◉',
  multi: '☑',
  photo: '▣',
};
let _n = 0;
const nid = p => p + '_' + (++_n).toString(36) + Math.random().toString(36).slice(2, 6);
const ST_TEST = 'Job form › Tune-up test results';

/* stable ids so a saved visit still matches the process after the app restarts */
const slug = s =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
function chk(label, help, o = {}) {
  return Object.assign({ id: o.id || 'c_' + slug(label), type: 'check', label, help, required: true, st: ST_TEST }, o);
}
function seed() {
  const steps = [
    {
      id: 's_brief',
      key: 'arrive',
      title: 'Arrive and set the visit',
      goal: 'Introduce yourself, confirm why they booked, get permission to check the whole system, and agree to walk through what you find together at the end.',
      coach: 'Ask "What made today the day you called us?" and write their answer in their words. No price talk yet.',
      fields: [
        {
          id: 'f_concern',
          type: 'longtext',
          label: "Homeowner's main concern (their words)",
          required: true,
          st: 'Job › Summary',
          demo: 'Upstairs bedrooms run 5 to 6 degrees hotter. Power bill was $412 in August.',
        },
        {
          id: 'f_comfort',
          type: 'multi',
          label: 'Comfort issues mentioned',
          options: ['Uneven rooms', 'High bills', 'Noise', 'Humidity', 'Dust / allergies', 'None'],
          st: 'Job › Tags',
          demo: ['Uneven rooms', 'High bills'],
        },
        {
          id: 'f_stay',
          type: 'pick',
          label: 'How long do they plan to stay in the home?',
          options: ['Under 2 yrs', '2 to 5 yrs', '5+ yrs'],
          st: 'Customer › Custom field (mock)',
          demo: '5+ yrs',
        },
        {
          id: 'f_dm',
          type: 'pick',
          label: 'All decision makers present?',
          options: ['Yes', 'No'],
          required: true,
          st: 'Job › Custom field (mock)',
          demo: 'Yes',
        },
        psyItem(
          'k_psy_permission',
          'permission',
          'Ask permission to check everything and say "no" is a fine answer',
          'Job › Custom field (mock)'
        ),
      ],
      triggers: [psyTriggers.worry(), psyTriggers.replaceEarly(), ...psyTriggers.guards()],
    },
    {
      id: 's_equip',
      key: 'equip',
      title: 'Identify the equipment',
      goal: 'Record what is installed so the right checks appear and the proposal fits this home.',
      coach:
        'Photo both data plates before you open anything. The system type you pick turns the heat pump and gas furnace checks on or off.',
      fields: [
        {
          id: 'f_systype',
          type: 'pick',
          label: 'System type',
          options: SYS.slice(),
          required: true,
          st: 'Equipment › Type',
          demo: SYS[0],
        },
        {
          id: 'f_model',
          type: 'text',
          label: 'Outdoor unit make / model',
          st: 'Equipment › Model',
          demo: 'Goodman GSX130361 (example)',
        },
        {
          id: 'f_age',
          type: 'reading',
          label: 'System age',
          unit: 'yrs',
          required: true,
          st: 'Equipment › Install year',
          demo: 14,
        },
        {
          id: 'f_plate',
          type: 'photo',
          label: 'Data plate photos (indoor and outdoor)',
          st: 'Job › Attachments',
          demo: 2,
        },
        {
          id: 'f_filter',
          type: 'text',
          label: 'Filter size and location',
          st: 'Equipment › Notes',
          demo: '16x25x1, hall return',
        },
      ],
    },
    {
      id: 's_indoor',
      key: 'indoor',
      title: 'Indoor unit and airflow',
      goal: 'Test the air handler or furnace side, the drains and the ductwork. Record a result for every item, and a reading where one is asked for.',
      coach: 'Any fail: add a photo. Photos are what the homeowner sees in the findings review.',
      fields: [
        chk('Thermostat', 'Check proper operation and customer understanding.'),
        chk('Temperature split', 'Return to supply split within range for conditions.', {
          unit: '°F',
          min: 16,
          max: 22,
          demo: { r: 'pass', v: 18 },
        }),
        chk('Filters', 'Check cleanliness; replace if customer has one on site.', {
          rec: { item: 'Replace air filter', price: 35, cat: 'repair' },
        }),
        chk('Blower assembly', 'Check condition and that it is secured.'),
        chk('Blower motor run capacitor', 'If installed. Within manufacturer range (rated 7.5 µF ±6%).', {
          unit: 'µF',
          min: 7.05,
          max: 7.95,
          rec: { item: 'Replace blower run capacitor', price: 245, cat: 'repair' },
          demo: { r: 'fail', v: 5.9, note: 'Reads 5.9 µF against 7.5 rated. Bulging top.' },
        }),
        chk('Blower motor amps', 'Amp draw within manufacturer range.', {
          unit: 'A',
          min: 0,
          max: 4.1,
          demo: { r: 'pass', v: 3.4 },
        }),
        chk('Control board', 'If installed. Verify mounting and no burn marks.'),
        chk('Electrical connections', 'Air handler / furnace connections tight.'),
        chk('Primary drain pan', 'Clean and sloped so the pan drains.'),
        chk('Condensate drain', 'Flush with water to verify drainage and slope.', {
          rec: { item: 'Clear and treat condensate drain', price: 189, cat: 'repair' },
          demo: { r: 'fail', note: 'Slow drain, algae at trap.' },
        }),
        chk('Secondary drain', 'If installed. Pan clean of debris, drain sloped.'),
        chk('Safety overflow switch', 'If installed. Unit shuts down when tripped.', {
          rec: { item: 'Install safety float switch', price: 165, cat: 'safety' },
        }),
        chk('Indoor coil', 'Check cleanliness.', { rec: { item: 'Clean indoor coil', price: 395, cat: 'efficiency' } }),
        chk('Duct work', 'Plenum connection for air leaks; inspect ducts for failure points.', {
          rec: { item: 'Seal plenum connection', price: 225, cat: 'efficiency' },
        }),
        chk('Duct static pressure', 'Check for over-pressurization.', {
          unit: 'in. w.c.',
          min: 0,
          max: 0.5,
          rec: { item: 'Airflow and return evaluation (comfort specialist)', price: 0, cat: 'efficiency' },
          demo: { r: 'fail', v: 0.78, note: 'High static. Return undersized for 3 ton.' },
        }),
        chk('Zone control board', 'Board operation and wire tightness.'),
      ],
    },
    {
      id: 's_outdoor',
      key: 'outdoor',
      title: 'Electrical and outdoor unit',
      goal: 'Test power, protection and the condenser. Compare every amp and capacitor reading against the data plate.',
      coach: 'Low refrigerant means there is a leak. Do not promise a top-off; ask Coach first.',
      fields: [
        chk('Disconnect', 'Lug tightness, no heat damage.', {
          rec: { item: 'Replace disconnect', price: 285, cat: 'safety' },
        }),
        chk('Fuses', 'Correct fuses for the equipment.'),
        chk('Surge protection', 'If installed. Proper install and lights on.', {
          id: 'f_surge',
          rec: { item: 'Install surge protector', price: 395, cat: 'repair' },
          demo: { r: 'na', note: 'None installed.' },
        }),
        chk('Condenser electrical whip', 'Secure, no visual damage.'),
        chk('Condenser thermostat wire', 'Exposed wire free of sun damage.'),
        chk('Outdoor coil', 'Check cleanliness.', {
          rec: { item: 'Chemical clean outdoor coil', price: 289, cat: 'efficiency' },
          demo: { r: 'fail', note: 'Cottonwood packed on two sides.' },
        }),
        chk('Outdoor coil air split', 'Proper working condition.', {
          unit: '°F',
          min: 15,
          max: 25,
          demo: { r: 'pass', v: 21 },
        }),
        chk('Outdoor fan run capacitor', 'If used. Within manufacturer range (rated 5 µF).', {
          unit: 'µF',
          min: 4.7,
          max: 5.3,
          demo: { r: 'pass', v: 4.9 },
        }),
        chk('Outdoor fan bearing', 'Tight, no play, spins free.'),
        chk('Compressor running amps', 'Within manufacturer range (RLA).', {
          unit: 'A',
          min: 0,
          max: 14.1,
          demo: { r: 'pass', v: 12.6 },
        }),
        chk('Compressor in-rush amps', 'Within manufacturer range (LRA).', {
          unit: 'A',
          min: 0,
          max: 73,
          demo: { r: 'pass', v: 61 },
        }),
        chk('Compressor start kit', 'If installed. Functioning.', {
          rec: { item: 'Install hard start kit', price: 325, cat: 'repair' },
          demo: { r: 'na' },
        }),
        chk('Compressor run capacitor', 'If installed. Within manufacturer range (rated 45 µF).', {
          unit: 'µF',
          min: 42.3,
          max: 47.7,
          rec: { item: 'Replace compressor run capacitor', price: 265, cat: 'repair' },
          demo: { r: 'pass', v: 44.1 },
        }),
        chk('Refrigerant', 'Subcooling within range for the metering device.', {
          unit: '°F SC',
          min: 8,
          max: 14,
          rec: { item: 'Leak search before adding refrigerant', price: 349, cat: 'repair' },
          demo: { r: 'pass', v: 10 },
        }),
      ],
    },
    {
      id: 's_hp',
      key: 'hp',
      title: 'Heat pump checks',
      cond: HP.slice(),
      goal: 'Confirm the heat pump changes over and defrosts correctly.',
      coach: 'Only shows when the system has a heat pump.',
      fields: [
        chk('Defrost cycle', 'Check defrost operation (heating tune-up).', {
          rec: { item: 'Replace defrost control', price: 410, cat: 'repair' },
        }),
        chk('Reversing valve', 'Check the valve switches.', {
          rec: { item: 'Reversing valve diagnosis', price: 149, cat: 'repair' },
        }),
      ],
    },
    {
      id: 's_gas',
      key: 'gas',
      title: 'Gas heating checks',
      cond: GAS.slice(),
      goal: 'Confirm the furnace lights, vents and shuts down safely. CO and gas results go to the sales lead automatically if anything is off.',
      coach:
        'Run the furnace at least 10 minutes before the CO reading. Any CO above range is a stop-work safety call.',
      fields: [
        chk('Gas valve', 'Check operation.', { rec: { item: 'Replace gas valve', price: 575, cat: 'safety' } }),
        chk('Ignitor', 'Check operation.', { rec: { item: 'Replace hot surface ignitor', price: 265, cat: 'repair' } }),
        chk('Flue venting', 'Check slope and connections.', {
          rec: { item: 'Repair flue venting', price: 320, cat: 'safety' },
        }),
        chk('Differential pressure (2-stage valve)', 'If 2-stage gas valve. Verify operating correctly.', {
          demo: { r: 'na' },
        }),
        chk('CO reading in home', 'CO detector reading after the unit has run.', {
          id: 'f_co',
          unit: 'ppm',
          min: 0,
          max: 9,
          rec: { item: 'Combustion safety repair', price: null, quote: true, cat: 'safety' },
          demo: { r: 'pass', v: 2 },
        }),
        chk('CO monitor installed', 'Check whether a CO monitor is in the home.', {
          rec: { item: 'Install CO monitor', price: 89, cat: 'safety' },
          demo: { r: 'fail', note: 'No CO alarm on either floor.' },
        }),
        chk('Flame sensor', 'Cleanliness and operation.', {
          unit: 'µA',
          min: 2,
          max: 10,
          rec: { item: 'Clean flame sensor', price: 129, cat: 'repair' },
          demo: { r: 'fail', v: 1.2, note: 'Heavy oxide, flame signal low.' },
        }),
        chk('Furnace safety switches', 'Proper shutdown operation.', {
          rec: { item: 'Replace limit switch', price: 235, cat: 'safety' },
        }),
        chk('Inducer motor amps', 'Amp draw within manufacturer range.', {
          unit: 'A',
          min: 0,
          max: 1.3,
          demo: { r: 'pass', v: 0.9 },
        }),
      ],
    },
    ...(window.HH
      ? [
          HH.step('hvac', false),
          HH.step('air'),
          HH.step('wh'),
          HH.step('water'),
          HH.step('ins', false),
          HH.step('load', false),
          HH.step('elec'),
          HH.step('score'),
        ]
      : []),
    {
      id: 's_review',
      key: 'review',
      title: 'Review findings with the homeowner',
      special: 'findings',
      goal: 'Sit down with the homeowner, show the photo of every failed item, and learn which matters most to them before you show options.',
      coach: 'Lead with safety items, then reliability, then comfort. Ask "Which of these worries you most?"',
      fields: [
        {
          id: 'f_priority',
          type: 'pick',
          label: 'What matters most to them?',
          options: ['Safety', 'Reliability', 'Comfort', 'Lower bills', 'Budget'],
          required: true,
          st: 'Job › Custom field (mock)',
          demo: 'Comfort',
        },
        {
          id: 'f_fin',
          type: 'pick',
          label: 'Interested in monthly payments?',
          options: ['Yes', 'Maybe', 'No'],
          st: 'Customer › Custom field (mock)',
          demo: 'Maybe',
        },
        {
          id: 'f_rnotes',
          type: 'longtext',
          label: 'Notes from the conversation',
          st: 'Job › Summary',
          demo: 'Wife works from home upstairs. Worried about the CO alarm. Asked how long the system has left.',
        },
        psyItem(
          'k_psy_goodnews',
          'goodnews',
          'Share the good news first: what is working well',
          'Job › Custom field (mock)'
        ),
        psyItem(
          'k_psy_priority',
          'priority',
          'Get their number one priority in their own words',
          'Job › Custom field (mock)'
        ),
        psyItem(
          'k_psy_implication',
          'implication',
          'Ask an implication question: what does the problem lead to?',
          'Job › Custom field (mock)'
        ),
      ],
    },
    {
      id: 's_present',
      key: 'present',
      title: 'Present options',
      special: 'proposal',
      goal: "Show the three options built from today's findings, let the homeowner choose, and capture any objection in their words.",
      coach: 'Present all three, top to bottom. Stop talking after the price and let them react.',
      fields: [
        {
          id: 'f_obj',
          type: 'multi',
          label: 'Objections heard',
          options: ['Price', 'Need to think', 'Spouse not here', 'Get other quotes', 'Timing', 'None'],
          st: 'Job › Tags',
          demo: ['Price'],
        },
        psyItem(
          'k_psy_math',
          'math',
          'On systems 10+ years old, show the repair-vs-replace math',
          'Job › Custom field (mock)'
        ),
        psyItem(
          'k_psy_costwait',
          'costwait',
          'If they lean toward waiting, give the honest cost of waiting once',
          'Job › Custom field (mock)'
        ),
        psyItem('k_label', 'label', 'Label the concern before answering it', 'Job › Custom field (mock)'),
        psyItem('k_psy_calm', 'calmclose', 'Calm close: ask once, then stop talking', 'Job › Custom field (mock)'),
      ],
      triggers: [psyTriggers.waiting(), psyTriggers.monologue()],
    },
    {
      id: 's_close',
      key: 'close',
      title: 'Close and set follow-up',
      goal: 'Record the outcome, get the signature if sold, and set a specific follow-up if not.',
      coach: 'Never leave without a date and time for the next touch.',
      fields: [
        {
          id: 'f_outcome',
          type: 'pick',
          label: 'Outcome',
          options: ['Sold today', 'Follow-up scheduled', 'Tune-up only'],
          required: true,
          st: 'Job › Outcome tag',
          demo: 'Sold today',
        },
        { id: 'f_sig', type: 'photo', label: 'Signed estimate', st: 'Estimate › Signature', demo: 1 },
        {
          id: 'f_fu',
          type: 'text',
          label: 'Follow-up date and time',
          st: 'Follow-up task › Due',
          demo: 'Thu Dec 3, 5:30 PM',
        },
        {
          id: 'f_fnotes',
          type: 'longtext',
          label: 'Notes for the follow-up',
          st: 'Follow-up task › Notes',
          demo: 'Install crew to confirm parts. Send CO monitor placement guide.',
        },
        psyItem(
          'k_psy_recap',
          'recap',
          'Recap in their words and ask "Did I get that right?"',
          'Job › Custom field (mock)'
        ),
        psyItem(
          'k_psy_cancel',
          'cancel',
          'If sold, explain the right to cancel before they sign',
          'Job › Custom field (mock)'
        ),
      ],
    },
  ];
  return {
    id: 'tpl_tune',
    track: 'tech',
    builtin: true,
    name: 'Whole-home tune-up visit',
    version: 2,
    rev: 2,
    steps,
    pricebook: samplePricebook(),
  };
}

/* ---------------- state ---------------- */
function load() {
  return Services.process.loadDraft();
}
function save() {
  Services.process.saveDraft(P);
}
let P = seed(); /* replaced by each app at start-up */
const V = { view: '', sel: null, open: null };
const ACT = {};
function freshVisit(job) {
  return {
    job: job || null,
    consent: window.VS && VS.live() ? null : 'yes',
    tx: [],
    played: {},
    heard: {},
    cue: null,
    guide: null,
    guided: {},
    aiCaught: {},
    signals: [],
    timers: [],
    auto: false,
    draft: '',
    sheetTab: 'live',
    t0: null,
    screen: 'brief',
    idx: 0,
    data: {},
    coach: [],
    coachOpen: false,
    unread: 0,
    typing: false,
    chosen: 'recommended',
    leadDiscount: 0,
    present: false,
    flags: {},
    sync: null,
    seenFail: {},
    fired: {},
  };
}
let F = freshVisit();

const $ = s => document.querySelector(s);
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const money = n => (n == null ? 'Quote on site' : '$' + Math.round(n).toLocaleString('en-US'));
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.hidden = true), 2600);
}
const stepById = id => P.steps.find(s => s.id === id);
function fieldById(fid) {
  for (const s of P.steps) for (const f of s.fields) if (f.id === fid) return { s, f };
  return null;
}

/* ---------------- process engine ---------------- */
function visibleSteps() {
  return P.steps.filter(s => s.on !== false && (!s.cond || !s.cond.length || s.cond.includes(F.data.f_systype)));
}
function isAnswered(f) {
  const v = F.data[f.id];
  if (f.type === 'task') return v === 'done';
  if (f.type === 'check') return !!(v && v.r);
  if (f.type === 'multi') return Array.isArray(v) && v.length > 0;
  if (f.type === 'photo') return Array.isArray(v) && v.length > 0;
  return v !== undefined && v !== '' && v !== null;
}
function stepStatus(s) {
  if (s.special === 'hh') {
    const d = window.HH ? HH.done(s) : false;
    return { missing: 0, done: d, any: d };
  }
  const req = s.fields.filter(f => f.required);
  const missing = req.filter(f => !isAnswered(f)).length;
  const any = s.fields.some(isAnswered);
  return { missing, done: any && missing === 0, any };
}
function outOfRange(f, v) {
  if (v === '' || v == null || isNaN(+v)) return false;
  v = +v;
  return (f.min != null && v < f.min) || (f.max != null && v > f.max);
}
function allChecks() {
  const out = [];
  for (const s of visibleSteps()) for (const f of s.fields) if (f.type === 'check') out.push({ s, f, d: F.data[f.id] });
  return out;
}
function findings() {
  return allChecks()
    .filter(x => x.d && x.d.r === 'fail')
    .map(x => ({ ...x, rec: x.f.rec || { item: 'Repair: ' + x.f.label, price: null, cat: 'repair' } }));
}
/* ---------------- price book ----------------
   The options step reads its names and prices from the process's price book (P.pricebook), edited in the leader
   console's process builder and published with the process. Each check's repair price lives on the check itself
   ("if failed, recommend" line). Signed-in phones show "Quote on site" for every price until a leader ticks
   "These are our real prices" (pricebook.set), so sample prices never reach a customer. Demo mode keeps the
   sample prices below. */
function samplePricebook() {
  return {
    set: false,
    names: { essential: 'Fix what we found', recommended: 'Repair and protect', replace: 'Replace the system' },
    plan: {
      name: 'Comfort Club, 1 year (2 tune-ups, priority service)',
      short: 'Comfort Club',
      price: 228,
      repairPct: 15,
    },
    addon: { item: 'Install surge protector', price: 395 },
    replace: {
      fromAge: 10,
      includes: '16 SEER2 matched system, installed; return upgrade for high static; 2 years Comfort Club',
      total: 12850,
      monthly: 149,
      months: 120,
      apr: 9.99,
    },
  };
}
function pbOf(proc) {
  const d = samplePricebook(),
    pb = (proc && proc.pricebook) || {};
  return {
    set: !!pb.set,
    names: Object.assign({}, d.names, pb.names),
    plan: Object.assign({}, d.plan, pb.plan),
    addon: Object.assign({}, d.addon, pb.addon),
    replace: Object.assign({}, d.replace, pb.replace),
  };
}
/** Real prices may be shown: always in the demo; signed in only once a leader marked the price book as real. */
function pricesReal(proc) {
  return !REAL() || pbOf(proc || P).set;
}
const CATORDER = { safety: 0, repair: 1, efficiency: 2 };
const CATLABEL = { safety: 'Safety', repair: 'Reliability', efficiency: 'Comfort and efficiency' };

function proposal() {
  const pb = pbOf(P),
    ok = pricesReal(P),
    pr = v => (ok && v != null && v !== '' ? +v : null);
  const fs = findings().sort((a, b) => CATORDER[a.rec.cat] - CATORDER[b.rec.cat]);
  const repairs = fs.map(x => ({
    name: x.rec.item || 'Repair: ' + x.f.label,
    price: x.rec.quote ? null : pr(x.rec.price),
    quote: !!x.rec.quote,
    cat: x.rec.cat,
  }));
  // a line marked "quote on site" is priced at the home: the total adds up the rest and says so
  const sum = ls =>
    ls.some(l => l.price == null && !l.quote && l.cat !== 'included')
      ? null
      : ls.reduce((t, r) => t + (r.price || 0), 0);
  const base = sum(repairs);
  const addonFid = (fs.find(x => x.rec.item === pb.addon.item) || {}).f;
  const addonCheck = allChecks().find(x => x.f.rec && x.f.rec.item === pb.addon.item);
  const wantAddon = pb.addon.item && addonCheck && addonCheck.d && addonCheck.d.r !== 'pass' && !addonFid;
  const recLines = [...repairs];
  if (wantAddon) recLines.push({ name: pb.addon.item, price: pr(pb.addon.price), cat: 'repair' });
  if (pb.plan.name) recLines.push({ name: pb.plan.name, price: pr(pb.plan.price), cat: 'plan' });
  const recSub = sum(recLines);
  const member = base == null || !ok ? 0 : Math.round((base * (+pb.plan.repairPct || 0)) / 100);
  const lead = recSub == null ? 0 : Math.round((recSub - member) * F.leadDiscount);
  const tiers = [
    {
      key: 'essential',
      name: pb.names.essential,
      sub: 'Every failed item, nothing extra.',
      lines: repairs,
      adj: [],
      total: base,
    },
    {
      key: 'recommended',
      name: pb.names.recommended,
      sub: `Repairs plus ${pb.plan.short || 'the membership plan'}.${+pb.plan.repairPct ? ` Members save ${+pb.plan.repairPct}% on repairs.` : ''}`,
      tag: 'Most chosen',
      lines: recLines,
      adj: (member
        ? [{ name: `${pb.plan.short || 'Plan'} ${+pb.plan.repairPct}% on repairs`, amt: -member }]
        : []
      ).concat(lead ? [{ name: 'Sales lead approved, sign today', amt: -lead, lead: true }] : []),
      total: recSub == null ? null : recSub - member - lead,
    },
  ];
  const age = +F.data.f_age || 0,
    rp = pb.replace;
  if (age >= (+rp.fromAge || 10)) {
    const inc = String(rp.includes || '')
      .split(/;|\n/)
      .map(x => x.trim())
      .filter(Boolean);
    tiers.push({
      key: 'replace',
      name: pb.names.replace,
      sub: `Your system is ${age} years old.`,
      lines: inc.map((n, i) => ({ name: n, price: i === 0 ? pr(rp.total) : 0, cat: i === 0 ? 'replace' : 'included' })),
      adj: [],
      total: pr(rp.total),
      monthly:
        ok && rp.monthly
          ? `or ${money(rp.monthly)}/mo, ${rp.months} months${rp.apr != null && rp.apr !== '' ? ' at ' + rp.apr + '% APR' : ''}`
          : null,
    });
  }
  for (const t of tiers) if (t.total != null && t.lines.some(l => l.quote)) t.plusQuote = true;
  return { fs, tiers, priced: ok };
}

/* ---------------- coach (simulated) ---------------- */
let LEAD = 'Marcus'; // the pod leader's first name: sample name in demo mode, the real leader's after sign-in
/* Signed in to a real account (field app only): no scripted answers, no simulated leader, no sample data. */
function REAL() {
  return !!(window.VS && VS.live());
}
const SAFETY_RX =
  /\b(gas|co|carbon monoxide|smoke|smoking|sparks?|sparking|shock(ed|ing)?|burning smell|smells? (like )?burning|smell of burning)\b/i;
function leadInitials() {
  const w = String(LEAD)
    .replace(/^your /, '')
    .split(/\s+/)
    .filter(Boolean);
  return REAL()
    ? w.length
      ? w
          .map(x => x[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : 'PL'
    : 'MR';
}
const LEAD_WAIT_MS = () => window.WHC_LEAD_WAIT_MS || 120000; // tests shorten it
/* Real account: every question goes to the real pod leader. Nothing answers in their place. */
function realAsk(text) {
  const safety = SAFETY_RX.test(text);
  const online = !!(window.LIVE && LIVE.leaderOnline && LIVE.leaderOnline());
  coachPush({ from: 'me', text, q: 1, safety });
  if (safety) F.flags.safety = true;
  coachPush({
    from: 'sys',
    esc: true,
    safety,
    text:
      (safety
        ? `Safety item sent to ${LEAD}. If anyone could be in danger, get everyone out first and call 911. `
        : `Sent to ${LEAD}. `) +
      (online
        ? 'Their answer shows here.'
        : `${LEAD}'s console is not open right now, so they will see it when they open it. Keep going with the visit, and call ${LEAD} if it cannot wait.`),
  });
  const t = Date.now();
  F.typing = 'lead';
  F.waitQ = { t, text, safety, online };
  const me = F;
  const id = setTimeout(() => {
    if (F !== me || F.typing !== 'lead' || !F.waitQ || F.waitQ.t !== t) return;
    if (window.LIVE && LIVE.leaderOnline && LIVE.leaderOnline())
      coachPush({
        from: 'sys',
        text: `No answer from ${LEAD} after 2 minutes. Keep going with the visit, and call ${LEAD} if it cannot wait.`,
      });
    F.waitQ.nudged = true;
    if (typeof persistVisit === 'function') persistVisit();
    if (typeof refresh === 'function') refresh();
    else renderField();
  }, LEAD_WAIT_MS());
  F.timers.push(id);
  if (typeof persistVisit === 'function') persistVisit();
  renderField();
}
const SCRIPTS = {
  arrive: [
    {
      q: 'They say they only want the $79 tune-up, no upsell.',
      a: 'That works. Say: "Perfect, that is exactly what today is. I check 40-plus points and show you a photo of anything I find. You decide what, if anything, gets done." Then go to equipment.',
      conf: 93,
      src: `${LEAD}'s past replies (23 similar)`,
    },
  ],
  equip: [
    {
      q: 'Data plate is unreadable. How do I get the age?',
      a: 'Use the indoor unit serial number; most brands put the year in the first 2 to 4 digits. If that fails, check for a permit sticker at the panel. Enter your best estimate and add "est." in the model field.',
      conf: 88,
      src: 'Company process v3, tech wiki',
    },
  ],
  indoor: [
    {
      q: 'How do I explain a weak capacitor without sounding salesy?',
      a: 'Show the meter next to the label. "This part helps the blower start. It is rated 7.5 and it is testing 5.9, so the motor is working harder every cycle. These usually fail in the first heat wave. It is a small fix now versus a no-cool call in July."',
      conf: 91,
      src: `${LEAD}'s past replies (31 similar)`,
    },
  ],
  outdoor: [
    {
      q: 'Refrigerant is low. Can I just top it off?',
      esc: 'Refrigerant charge decisions go to the sales lead',
      lead: "Don't top it off. Low means a leak. Offer the leak search first and tell them adding refrigerant without finding the leak is paying twice. If it is R-22, call me before you quote anything.",
      conf: 54,
    },
  ],
  hp: [
    {
      q: "Defrost won't initiate on test. What next?",
      a: 'Jump the test pins for 30 seconds and watch for the reversing valve to shift. If the board never initiates, fail the item and photo the board. Do not quote a board until the sensor is ruled out.',
      conf: 84,
      src: 'Company process v3',
    },
  ],
  gas: [
    {
      q: 'CO detector reads 35 ppm near the furnace.',
      esc: 'Safety: always goes to the sales lead',
      safety: true,
      lead: 'Turn the furnace off and leave it off. Open a window and keep the family out of that area. Do not leave it running for any reason. I am calling you now.',
      conf: null,
    },
  ],
  review: [
    {
      q: 'Homeowner says "we need to think about it."',
      a: 'Ask what part they want to think about: the need, the price, or who does it. Usually it is price. Say: "That is fair. Let me show you the options so you are thinking about real numbers, not a guess."',
      conf: 86,
      src: `${LEAD}'s past replies (57 similar)`,
    },
  ],
  buyer: [
    {
      q: 'How do I tell a Relater from an Analytical?',
      a: 'Both are measured: they pause and want things in order. Listen to what they talk about. A Relater talks about people ("Emma can\'t sleep", "we decide together"). An Analytical talks about results and numbers (temperatures, dates, past repairs). Ask question 3, what has to be true for it to be the right call, and note what comes back first.',
      conf: 90,
      src: 'Know your buyer training',
    },
  ],
  present: [
    {
      q: 'Can I take 10% off if they sign today?',
      esc: 'Discount is above your authority (5%)',
      lead: 'Approved. 10% off option 2 only, signed today. Say: "I asked my manager and he approved 10% if we get you on the schedule today."',
      conf: 61,
      discount: 0.1,
    },
  ],
  close: [
    {
      q: "They want to do it but the spouse isn't home.",
      a: "Hold today's pricing for 48 hours and book a 10 minute call with both of them. Put the call time in the follow-up field so it lands in ServiceTitan as a task.",
      conf: 84,
      src: `${LEAD}'s past replies (19 similar)`,
    },
  ],
};
const KEYWORDS = [
  ['buyer type', 'buyer'],
  ['relater', 'buyer'],
  ['analytical', 'buyer'],
  ['driver', 'buyer'],
  ['socializer', 'buyer'],
  ['capacitor', 'indoor'],
  ['refrigerant', 'outdoor'],
  ['top off', 'outdoor'],
  ['co ', 'gas'],
  ['carbon', 'gas'],
  ['gas', 'gas'],
  ['discount', 'present'],
  ['% off', 'present'],
  ['price', 'present'],
  ['think about', 'review'],
  ['spouse', 'close'],
  ['wife', 'close'],
  ['husband', 'close'],
  ['plate', 'equip'],
  ['age', 'equip'],
  ['upsell', 'arrive'],
  ['defrost', 'hp'],
];
function scriptsFor() {
  const s = curStep();
  return s && SCRIPTS[s.key] ? SCRIPTS[s.key] : SCRIPTS.arrive;
}
function coachPush(m) {
  F.coach.push(Object.assign({ t: Date.now() }, m));
  if (!F.coachOpen && m.from !== 'me') F.unread++;
}
function ask(text, script) {
  if (REAL()) return realAsk(text);
  coachPush({ from: 'me', text });
  let sc = script;
  if (!sc) {
    const low = ' ' + text.toLowerCase() + ' ';
    const hit = KEYWORDS.find(k => low.includes(k[0]));
    sc = hit ? SCRIPTS[hit[1]][0] : null;
  }
  F.typing = 'ai';
  renderField();
  const me = F;
  Services.coach
    .answer({ text, step: curStep() && curStep().title, script: sc, lead: LEAD })
    .then(res => {
      if (F !== me) return;
      F.typing = false;
      if (res.kind === 'ai') {
        coachPush({ from: 'ai', text: res.text, conf: res.conf, src: res.src });
        renderField();
        return;
      }
      coachPush({ from: 'sys', text: `Sent to ${LEAD}. ${res.reason}.`, esc: true, safety: res.safety });
      if (res.safety) F.flags.safety = true;
      F.typing = 'lead';
      renderField();
      // Linked to a live leader console: wait for the real answer (arrives through the live link) instead of the scripted one.
      if (window.LIVE && LIVE.leaderOnline()) return;
      res.leadReply.then(r => {
        if (F !== me) return;
        F.typing = false;
        coachPush({ from: 'lead', text: r.text, train: true });
        if (r.discount) {
          F.leadDiscount = r.discount;
          toast('Discount approved by ' + LEAD + '. Option 2 updated.');
        }
        renderField();
      });
    })
    .catch(() => {
      F.typing = false;
      coachPush({
        from: 'sys',
        text: 'Coach is offline. Your question is saved and goes to ' + LEAD + ' when you reconnect.',
      });
      renderField();
    });
}
function autoFail(f, d) {
  if (F.seenFail[f.id]) return;
  F.seenFail[f.id] = true;
  if (REAL()) {
    // real account: system notes only, never an AI or leader voice
    if (f.id === 'f_co' && outOfRange(f, d.v)) {
      F.flags.safety = true;
      coachPush({
        from: 'sys',
        esc: true,
        safety: true,
        text: `CO reading ${d.v} ppm is above range. This is a safety item and ${LEAD} has been alerted. Follow your company's CO procedure.`,
      });
      return;
    }
    coachPush({ from: 'sys', text: `Finding logged: "${f.label}". Add a photo so it shows in the findings review.` });
    return;
  }
  if (f.id === 'f_co' && outOfRange(f, d.v)) {
    F.flags.safety = true;
    coachPush({
      from: 'sys',
      text: `CO reading ${d.v} ppm is above range. Safety items always go to ${LEAD}.`,
      esc: true,
      safety: true,
    });
    setTimeout(() => {
      coachPush({
        from: 'lead',
        text: 'Turn the furnace off and leave it off. Open a window and keep the family out of that area. I am calling you now.',
        train: true,
      });
      renderField();
    }, 2200);
    return;
  }
  const rec = f.rec ? f.rec.item : 'a repair quote';
  coachPush({
    from: 'ai',
    text: `Logged "${f.label}" as a finding. Add a photo so it shows in the findings review. It will be priced as "${rec}" on the options.`,
    conf: 97,
    src: 'Company process v3',
  });
}

function setCheck(fid, patch) {
  const cur = F.data[fid] || {};
  F.data[fid] = Object.assign({}, cur, patch);
  const fd = fieldById(fid);
  if (F.data[fid].r === 'fail' && fd) autoFail(fd.f, F.data[fid]);
}
function demoFill(s) {
  if (s.special === 'hh') {
    if (window.HH) HH.demoFill(s);
    return;
  }
  for (const f of s.fields) {
    if (f.type === 'task') {
      F.data[f.id] = 'done';
      continue;
    }
    if (f.type === 'check') {
      let d = f.demo ? Object.assign({}, f.demo) : { r: 'pass' };
      if (d.r === 'pass' && f.unit && d.v == null) {
        d.v = f.max != null && f.min != null ? +(((f.min || 0) + f.max) / 2).toFixed(2) : '';
      }
      F.data[f.id] = d;
      if (d.r === 'fail') {
        autoFail(f, d);
        F.data[f.id + '__ph'] = [{ name: 'IMG_' + (4100 + Math.floor(Math.random() * 800)) + '.jpg' }];
      }
    } else if (f.type === 'photo') {
      const n = f.demo || 1;
      F.data[f.id] = Array.from({ length: n }, (_, i) => ({ name: 'IMG_' + (4200 + i * 7) + '.jpg' }));
    } else if (f.demo !== undefined) F.data[f.id] = Array.isArray(f.demo) ? f.demo.slice() : f.demo;
    else if (f.type === 'pick' && f.options && f.options.length) F.data[f.id] = f.options[0];
    else if (f.type === 'multi' && f.options && f.options.length) F.data[f.id] = [f.options[0]];
    else if (f.type === 'text' || f.type === 'longtext') F.data[f.id] = 'Example answer';
    else if (f.type === 'reading') F.data[f.id] = 1;
  }
}
function keepFocus(fn) {
  const a = document.activeElement;
  const id = a && a.id;
  let ss = null,
    se = null;
  try {
    ss = a.selectionStart;
    se = a.selectionEnd;
  } catch (e) {}
  fn();
  if (id) {
    const n = document.getElementById(id);
    if (n && n !== a) {
      n.focus({ preventScroll: true });
      try {
        if (ss != null) n.setSelectionRange(ss, se);
      } catch (e) {}
    }
  }
}
/* =========================================================
   Live conversation (simulated voice transcription).
   Each line: [speaker, text, {fill, cue, tp (topic), tone, hl (emphasized words), signal, ask}]
   ========================================================= */
const SPK = { T: 'Dylan (tech)', R: 'Dylan (rep)', H: 'Karen', H2: 'Tom', M: 'Live mic', L: 'Lead' };
// customer priority topics: the generic set the server also scores with (scoring.js SCORE_TOPICS)
const TOPICS = window.Scoring ? Scoring.SCORE_TOPICS : {};
const TONEW = { stressed: 2, worried: 2, 'raised pitch': 1.5, emphatic: 1.5, calm: 0 };
const TX = {
  arrive: [
    [
      'T',
      "Hi, I'm Dylan with Demo Home Services. Is it OK if my app listens today so my team can help me in real time?",
    ],
    ['H', "Sure, that's fine."],
    ['T', 'What made today the day you called us?'],
    [
      'H',
      'Honestly the upstairs is miserable. The bedrooms run five or six degrees hotter, and our August bill was $412.',
      {
        tp: ['comfort', 'bills'],
        tone: 'stressed',
        hl: ['miserable', '$412'],
        fill: {
          f_concern: 'Upstairs bedrooms run 5 to 6 degrees hotter. August bill was $412.',
          f_comfort: ['Uneven rooms', 'High bills'],
        },
        cue: 'Heard "miserable" with stress on the upstairs. Filled their concern. Ask how long they plan to stay.',
      },
    ],
    ['T', 'How long are you planning to be in the house?'],
    [
      'H2',
      "We're not going anywhere. Kids are in school here, and I work from home upstairs, so the upstairs really matters.",
      {
        tp: ['comfort'],
        tone: 'emphatic',
        hl: ['upstairs really matters'],
        fill: { f_stay: '5+ yrs' },
        cue: 'Second mention of the upstairs, from Tom this time. Long-term owners with a home office: comfort will outweigh price.',
      },
    ],
  ],
  equip: [
    ['T', 'This looks like the original system. About fourteen years old.'],
    [
      'H',
      "The builder put it in. Nobody's touched it except a guy who added freon two years ago. Is it on its last legs?",
      {
        tp: ['reliability'],
        tone: 'worried',
        hl: ['last legs'],
        cue: 'Refrigerant added before usually means a leak. Watch subcooling on the outdoor step. They are already wondering about system life.',
      },
    ],
  ],
  indoor: [
    ['H', "Is that what's been making the clicking noise when it starts?", { tp: ['noise'], tone: 'calm' }],
    ['T', 'Could be. This capacitor is reading low.'],
    [
      'H',
      'Honestly we change the filter whenever we remember.',
      { cue: 'Filter habit noted. 90-day filter reminders go in the follow-up plan.' },
    ],
  ],
  outdoor: [
    ['H2', 'That cottonwood out front sheds all over the unit every spring.'],
    [
      'T',
      "Yeah, the coil is packed on two sides. I'll show you a photo.",
      { cue: 'Seasonal coil cleaning fits this home. Tagged for a spring reminder.' },
    ],
    [
      'H',
      'Would a clean coil help the upstairs at all? It is so hot up there.',
      {
        tp: ['comfort', 'bills'],
        tone: 'raised pitch',
        hl: ['so hot up there'],
        cue: 'Third time the upstairs has come up. It is their number one issue.',
      },
    ],
  ],
  hp: [['T', 'Switching it to heat now to check the defrost.']],
  gas: [
    [
      'H',
      "Wait, we don't actually have a carbon monoxide detector. Should we?",
      {
        tp: ['safety'],
        tone: 'raised pitch',
        hl: ["don't actually have"],
        cue: 'Say yes. No CO alarm is a safety item: it fails "CO monitor installed" and prices an $89 install.',
      },
    ],
    ['T', "You should, one on each floor. I'll note it."],
  ],
  review: [
    [
      'H',
      'The CO thing really scares me with the kids in the house.',
      {
        tp: ['safety'],
        tone: 'worried',
        hl: ['really scares me'],
        cue: 'Strong worry about CO and the kids. Lead the review with the safety items.',
      },
    ],
    [
      'H2',
      'Be honest. How much life does this system really have left?',
      {
        tp: ['reliability'],
        tone: 'emphatic',
        hl: ['really have left'],
        signal: true,
        cue: 'Buying signal: second question about system life. Present the replacement option seriously.',
      },
    ],
  ],
  present: [
    [
      'H2',
      "That's more than I was expecting. Can you do any better on the price?",
      {
        tp: ['price'],
        tone: 'calm',
        cue: 'Price objection. More than 5% off needs Marcus. Tap "Ask Marcus" to request the sign-today discount.',
        ask: 'present',
      },
    ],
    [
      'H',
      "As long as the upstairs gets fixed and we get the CO alarms, I'm happy.",
      {
        tp: ['comfort', 'safety'],
        tone: 'emphatic',
        hl: ['upstairs gets fixed', 'CO alarms'],
        signal: true,
        cue: 'She named her two priorities again. Point to the airflow evaluation and the CO monitor in option 2.',
      },
    ],
    [
      'H',
      'If we did option two, could you come Thursday?',
      { signal: true, cue: 'Closing signal. Confirm Thursday and move to close.' },
    ],
  ],
  /* sales rep track demo (Alvarez family, replacement consult). Lines are written to set off the live coach triggers. */
  buyer: [
    ['R', "What's going on with the system, and why look at it now?"],
    [
      'H',
      "Well, it started in June. First the upstairs got warm, then our daughter couldn't sleep in her room, and after that Tom moved his desk downstairs because his office was too hot. We just want everyone comfortable again.",
      { tp: ['comfort'], tone: 'stressed', hl: ["couldn't sleep"] },
    ],
    ['R', 'Walk me through the house. Where and when is it least comfortable?'],
    [
      'H',
      "Emma's room is the worst at night, and Tom's office upstairs in the afternoon. The kids' playroom downstairs is fine, so they all end up down there.",
      { tp: ['comfort'] },
    ],
    ['R', 'When this is finished, what has to be true for you to say it was the right call?'],
    ['H', "That everyone sleeps through the night again, and we don't have any regrets about it.", { tp: ['comfort'] }],
    ['R', 'Think of your last big purchase for the house. How did you decide?'],
    ['H', 'The roof. Tom and I talked it over for a few weeks, and we took our time.'],
    ['R', 'Who else will live with this decision, and how do you like to make it together?'],
    ['H', 'Tom, for sure. We need to talk first. We always decide together.'],
    ['R', 'Would you like my recommendation first, or how I got there first?'],
    ['H', 'Walk me through how you got there, please.'],
    ['R', 'And how much detail is useful to you: the short version or all of it?'],
    ['H', 'All of it. I want to understand it before Tom calls in.'],
  ],
  warmup: [
    [
      'R',
      "Hi Karen, I'm Dylan. Thanks for having me back after the tune-up. Is it OK if my app listens so my team can help me in real time?",
    ],
    ['H', 'Sure. Come on in, mind the dog.'],
    [
      'R',
      "Before anything, we've got a great financing special this month, zero percent for 18 months on a new system.",
    ],
    ['H', "Okay. My husband isn't here, he's at work until six.", { tp: ['price'] }],
    [
      'R',
      "No problem. Here's how I'd like to spend our time: a few questions, a walk through the house together, then a few custom options, and we decide together if there's a fit. Can Tom join by phone when we get to options?",
    ],
    ['H', 'Yes, he can call in.'],
  ],
  discovery: [
    ['R', 'How has the system been for you?'],
    ['H', "It's fine, I guess."],
    [
      'R',
      'Great. So the way these systems work, your current unit is a single stage, it runs full blast or not at all, and a two stage or variable speed system would modulate, the newer ones are far more efficient and quieter, and there are rebates and a lot of options we can talk about later once I see the ductwork and the attic and how the returns are laid out.',
    ],
    ['H', 'Okay.'],
    ['R', 'What would you change about how the house feels?'],
    [
      'H',
      'Honestly the upstairs is miserable. The bedrooms are so hot, and our August bill was $412.',
      { tp: ['comfort', 'bills'], tone: 'stressed', hl: ['miserable', '$412'] },
    ],
    [
      'H',
      "And it's loud. It clunks every time it starts. Tom works from home upstairs and says he can't think.",
      { tp: ['noise', 'comfort'], tone: 'emphatic', hl: ["can't think"] },
    ],
  ],
  audit: [
    ['R', 'Your static pressure is 0.78 and the SEER on this unit is maybe 10.'],
    ['H', 'I have no idea what that means.'],
    [
      'R',
      "Fair. It means the system can't pull the heat out of the upstairs, which is why those bedrooms are hot and why the bill is so high. Come look at this return with me.",
    ],
    ['H', "Oh wow, that's tiny for the whole upstairs.", { tp: ['comfort'] }],
  ],
  summary: [
    [
      'R',
      'So you want the upstairs even, the bills down, and a quieter start-up. And what we found is the small return and a 14 year old system. Did I get that right?',
    ],
    ['H', "Yes, that's exactly it."],
  ],
  options: [
    ['R', "Let me start with the basic option, it's the cheapest. It's a straight swap for $9,400."],
    ['H', "Wow, that's a lot more than I expected.", { tp: ['price'], tone: 'raised pitch', hl: ['a lot more'] }],
    [
      'R',
      'Let me show you all three. The Best option is $189 a month and fixes the upstairs completely with a variable speed system and a new return.',
    ],
  ],
  objections: [
    ['H2', "Hi, it's Tom on speaker. What would the monthly payment be on the middle one?", { tp: ['price'] }],
    [
      'R',
      'About $149 a month. Other than the payment, is there anything else that would keep you from moving forward?',
    ],
    ['H', 'We did get other quotes. And I want to talk it over with Tom properly.', { tp: ['price'] }],
    [
      'H2',
      'If it fixes my office upstairs, the payment is fine.',
      { tp: ['comfort'], tone: 'emphatic', hl: ['fixes my office'] },
    ],
  ],
  salesclose: [
    ['R', 'Which option would you like to move forward with?'],
    ['H', "Let's do it, the middle one. When can you install?", { signal: true }],
    ['R', 'Tuesday the 15th at 8. Let me walk you through the scope line by line and the financing terms.'],
  ],
  close: [
    ['T', "Thursday at 8 works. I'll get your signature here."],
    [
      'H',
      'Great. And please send me that thing about where to put the CO alarms.',
      { tp: ['safety'], tone: 'calm', cue: 'Added to follow-up: send the CO alarm placement guide.' },
    ],
  ],
};
function clock() {
  const t = Math.max(0, Math.floor((Date.now() - (F.t0 || Date.now())) / 1000));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
function later(fn, ms) {
  const id = setTimeout(fn, ms);
  F.timers.push(id);
  return id;
}
function linesFor(s) {
  let l = TX[s.key] || (window.HH && HH.TX[s.key]) || [];
  if (trackOf(P) !== 'tech') l = l.map(x => (x[0] === 'T' ? ['R', x[1], x[2]] : x));
  return l;
}
function playStep() {
  const s = curStep();
  if (!s || F.consent !== 'yes' || F.played[s.key] || F.listen === 'mic' || (F.job && !F.job.demo)) return;
  F.played[s.key] = true;
  const lines = linesFor(s);
  let i = 0;
  const myF = F;
  const go = () => {
    if (F !== myF || i >= lines.length) return;
    const [sp, text, o = {}] = lines[i++];
    F.tx.push({ at: clock(), sp, text, o, step: s.title, si: s.id });
    if (window.AutoFill) AutoFill.line(text, s);
    if (o.fill)
      for (const k in o.fill) {
        const v = F.data[k];
        if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) {
          F.data[k] = Array.isArray(o.fill[k]) ? o.fill[k].slice() : o.fill[k];
          F.heard[k] = true;
        }
      }
    if (o.cue) {
      F.cue = { text: o.cue, ask: o.ask, signal: o.signal, at: clock() };
      F.tx.push({ cue: o.cue, at: clock() });
    }
    if (o.signal) F.signals.push(text);
    refresh();
    later(go, F.auto ? 1700 : 2800);
  };
  later(go, 900);
}
/* The visit's transcript in the shared scoring shape (scoring.js): role, time, step, topics. */
const ROLE_OF = { T: 'employee', R: 'employee', H: 'customer', H2: 'customer', M: 'unknown' };
function atMs(at) {
  const m = /^(\d+):(\d\d)$/.exec(at || '');
  return m ? (+m[1] * 60 + +m[2]) * 1000 : null;
}
function visitLines() {
  return F.tx
    .filter(l => !l.cue && l.text)
    .map(l => ({
      ms: l.ms != null ? l.ms : atMs(l.at),
      at: l.at,
      rid: l.rid || null,
      role: ROLE_OF[l.sp] || 'other',
      label: l.sp,
      text: l.text,
      tone: (l.o && l.o.tone) || null,
      tp: (l.o && l.o.tp) || null,
      relevance: 'conversation',
      sid: l.si || (stepByTitle(l.step) || {}).id || null,
    }));
}
function stepByTitle(t) {
  return t ? (P.steps || []).find(s => s.title === t) : null;
}
/** Customer priorities: only customer lines count (and unlabeled live-mic lines); a stressed tone or a line said
 *  louder than usual counts more. Same rule as the server (scoring.js prioritiesFrom). */
function priorities() {
  if (!window.Scoring) return [];
  return Scoring.prioritiesFrom(visitLines()).map(p =>
    Object.assign(p, {
      tones: p.emphasis ? ['emphasis'] : [],
      quotes: p.quotes.map(q => Object.assign({ who: 'Customer' }, q)),
    })
  );
}
function prioRows(list, max) {
  const top = list[0] ? list[0].score : 1;
  return list
    .slice(0, max || 6)
    .map(
      p =>
        `<div class="prow"><b style="font-weight:600">${esc(TOPICS[p.key].label)}</b><span class="sc">${p.score.toFixed(1)}</span><div class="bar"><i style="width:${Math.round((p.score / top) * 100)}%"></i></div><small>Said ${p.mentions}×${p.emphasis ? ` · ${p.emphasis}× with emphasis` : ''}</small></div>`
    )
    .join('');
}
const ADDRESSES = [
  [/static|return|duct|plenum|airflow|system,/i, ['comfort', 'bills']],
  [/coil/i, ['bills', 'comfort']],
  [/CO |combustion|flame|gas valve|flue|limit/i, ['safety']],
  [/CO monitor/i, ['safety']],
  [/capacitor|start kit/i, ['noise', 'reliability']],
  [/matched system|16 SEER2/i, ['reliability', 'bills', 'comfort']],
  [/Comfort Club/i, ['reliability']],
];
function speaksTo(t) {
  const s = new Set();
  for (const l of t.lines) for (const [re, tps] of ADDRESSES) if (re.test(l.name)) tps.forEach(x => s.add(x));
  return [...s];
}
function prioReminder(where) {
  const pr = priorities();
  if (!pr.length) return '';
  const top = pr.slice(0, 3);
  const q = top[0].quotes.find(x => x.text) || {};
  return `<div class="cue"><div class="cue-h"><span>${where === 'present' ? 'Remind before you present' : 'What matters most to them'}</span><span class="pill ai">From voice</span></div>
    <div style="font-size:13.5px">Ranked by how often they raised it and how they said it. ${where === 'present' ? `Open with <b>${esc(TOPICS[top[0].key].short.toLowerCase())}</b>; ${esc(q.who || 'they')} said "${esc(q.text || '')}"` : ''}</div>
    <div class="prio">${prioRows(top, 3)}</div></div>`;
}
function hlText(l) {
  let t = esc(l.text);
  for (const h of (l.o && l.o.hl) || []) {
    t = t.replace(esc(h), `<mark>${esc(h)}</mark>`);
  }
  return t;
}
function txLine(l) {
  if (l.cue) return `<div class="txcue"><b>Coach</b> · ${esc(l.cue)}</div>`;
  const ho = l.sp !== 'T';
  const o = l.o || {};
  return `<div class="tx ${ho ? 'ho' : ''}"><span class="sp"><span class="mono">${l.at}</span>${esc(SPK[l.sp])}${o.tone && o.tone !== 'calm' ? `<span class="tone">${esc(o.tone)}</span>` : ''}${o.tp && ho ? o.tp.map(t => `<span class="pill plain" style="font-size:10.5px">${esc(TOPICS[t].short)}</span>`).join('') : ''}</span><span>${hlText(l)}</span></div>`;
}
function transcriptHTML() {
  return `<div class="msgs">${F.consent !== 'yes' ? '<div class="empty">Homeowner declined recording. Coach works from what you type.</div>' : F.tx.length ? F.tx.map(txLine).join('') : '<div class="empty">Listening. The transcript appears here as the conversation happens.</div>'}</div>
  ${priorities().length ? `<div style="padding:8px 12px;border-top:1px solid var(--line)"><div class="eyebrow" style="margin-bottom:6px">What matters to them so far</div><div class="prio">${prioRows(priorities(), 3)}</div></div>` : ''}`;
}
function liveBarHTML() {
  if (F.consent !== 'yes' || F.listen === 'type')
    return `<div class="livebar" style="cursor:default"><span class="pill plain">Typing mode</span><span class="last">${F.consent !== 'yes' ? 'Homeowner declined recording' : 'Listening is off in Settings'}</span></div>`;
  if (F.listen === 'mic' && F.micState && F.micState !== 'listening') {
    const stuck = /^(paused|error|stopped)/.test(F.micState);
    return `<button class="livebar" data-act="${stuck ? 'micresume' : 'openlive'}"><span class="pill warn">Mic ${esc(F.micState)}</span><span class="last">${stuck ? 'Tap to start listening again' : 'Tap to see the transcript'}</span></button>`;
  }
  const last = [...F.tx].reverse().find(l => !l.cue);
  return `<button class="livebar" data-act="openlive"><span class="rec"></span><b>Listening</b><span class="mono">${clock()}</span><span class="last">${last ? esc(SPK[last.sp].split(' ')[0]) + ': ' + esc(last.text) : 'Waiting for the conversation…'}</span></button>`;
}
function cueHTML() {
  if (!F.cue) return '';
  const c = F.cue;
  return `<div class="cue ${c.warn ? 'warn' : ''}"><div class="cue-h"><span>${c.warn ? 'Coach caught a missed step' : c.trig ? 'Coach prompt · ' + esc(c.trig) : c.signal ? 'Coach heard a buying signal' : 'Coach heard'}${c.at ? ` · ${c.at}` : ''}</span><button data-act="dismisscue" aria-label="Dismiss">✕</button></div>
   <div>${esc(c.text)}</div>
   <div class="speaks"><span>Also spoken in your earbud</span>${c.back ? `<button class="btn small" data-act="goback" data-sid="${c.back}" style="margin-left:auto">Go back now</button>` : ''}${c.ask ? `<button class="btn small" data-act="suggestk" data-k="${c.ask}" style="margin-left:auto">Ask ${LEAD}</button>` : ''}</div></div>`;
}
function guideHTML() {
  if (F.guide) {
    const s = stepById(F.guide.sid);
    return `<div class="guide"><div class="who"><span class="avatar">MR</span><b>${LEAD}</b><span class="pill info">Sales lead</span></div><div>${esc(F.guide.text)}</div><button class="btn primary small" data-act="goguide">Go to "${esc(s ? s.title : 'step')}"</button></div>`;
  }
  if (F.returnIdx != null && F.returnIdx !== F.idx) {
    const s = visibleSteps()[F.returnIdx];
    return `<div class="guide"><div>Finish the missed items here, then pick up where you were.</div><button class="btn small" data-act="resume">Back to "${esc(s ? s.title : '')}"</button></div>`;
  }
  return '';
}
function missedFor(s) {
  return s.fields.filter(f => f.required && !isAnswered(f));
}
function aiCatchMissed(s) {
  if (!s) return;
  const miss = missedFor(s);
  if (!miss.length) return;
  F.aiCaught[s.id] = true;
  F.cue = {
    warn: true,
    back: s.id,
    at: clock(),
    text: `You moved on from "${s.title}" with ${miss.length} required item${miss.length > 1 ? 's' : ''} open: ${miss.map(f => f.label).join(', ')}. ${LEAD} can see this.`,
  };
}
function liveMissed() {
  if (F.screen === 'brief') return [];
  const vs = visibleSteps();
  const upto = F.screen === 'step' ? F.idx : vs.length;
  const out = [];
  vs.forEach((s, i) => {
    if (i < upto || (F.returnIdx != null && i < F.returnIdx)) {
      const m = missedFor(s);
      if (m.length)
        out.push({
          sid: s.id,
          step: s.title,
          what: m.map(f => f.label).join(', ') + ' not recorded',
          by: F.aiCaught[s.id] ? 'AI caught' : 'Process rule',
          state: F.guided[s.id],
        });
    }
  });
  return out;
}
const wait = ms => new Promise(r => later(r, ms));
const AUTOSKIP = { s_brief: ['f_dm'], s_indoor: ['Duct static pressure'], ss_disc: ['k_stay'] };
function seedFor(track) {
  if (typeof TRACK_DEFS !== 'undefined' && TRACK_DEFS[track]) return TRACK_DEFS[track].seed();
  return track === 'sales' && typeof salesSeed === 'function' ? salesSeed() : seed();
}
function trackOf(p) {
  return (p && p.track) || 'tech';
}
async function autoplay() {
  if (F.auto) return;
  if (F.screen === 'sync') {
    F.timers.forEach(clearTimeout);
    F = freshVisit();
  }
  F.auto = true;
  F.consent = 'yes';
  const me = F;
  if (F.screen !== 'step') {
    F.screen = 'step';
    F.idx = 0;
    F.t0 = Date.now();
  }
  refresh();
  while (F === me && F.auto && F.screen === 'step') {
    const s = curStep();
    playStep();
    await wait(linesFor(s).length * 1700 + 1200);
    if (F !== me || !F.auto) break;
    if (F.guide) {
      await wait(1200);
      ACT.goguide();
      await wait(1500);
      const g = curStep();
      demoFillOnly(g, missedFor(g));
      F.guided[g.id] = 'fixed';
      refresh();
      await wait(1500);
      ACT.resume();
      await wait(800);
      continue;
    }
    demoFill(s);
    for (const k of AUTOSKIP[s.id] || []) {
      const f = s.fields.find(x => x.id === k || x.label === k);
      if (f) delete F.data[f.id];
    }
    if (s.special === 'proposal' && !F.leadDiscount) {
      refresh();
      ask(SCRIPTS.present[0].q, SCRIPTS.present[0]);
      await wait(4200);
      if (F !== me || !F.auto) break;
    }
    refresh();
    await wait(1600);
    if (F !== me || !F.auto) break;
    if (F.guide) continue;
    aiCatchMissed(s);
    const vs = visibleSteps();
    if (F.idx < vs.length - 1) F.idx++;
    else {
      F.screen = 'sync';
      F.auto = false;
    }
    refresh();
    await wait(700);
  }
  F.auto = false;
  refresh();
}
function demoFillOnly(s, fields) {
  const keep = {};
  for (const f of s.fields) if (!fields.includes(f) && F.data[f.id] !== undefined) keep[f.id] = F.data[f.id];
  demoFill(s);
  for (const f of s.fields)
    if (!fields.includes(f)) {
      if (f.id in keep) F.data[f.id] = keep[f.id];
      else delete F.data[f.id];
    }
}

/* ---------- Real microphone (on-device speech model, or browser speech as backup) ----------
   No speaker labels yet. Priorities come from repeated topic words, weighted by emphasis
   when the on-device engine measured a phrase as louder or higher than the speaker's norm. */
function micLine(text, meta) {
  if (!text) return;
  const tp = window.Scoring ? Scoring.tagTopics(text) : [];
  const o = tp.length ? { tp } : {};
  if (meta && meta.tone) o.tone = meta.tone;
  F.tx.push({
    at: clock(),
    sp: 'M',
    text,
    o,
    step: curStep() ? curStep().title : '',
    si: curStep() ? curStep().id : '',
    sec: (meta && meta.sec) || null,
    ms:
      meta && meta.ms != null
        ? meta.ms
        : window.Rec && Rec.active()
          ? Math.max(0, Rec.elapsedMs() - Math.round(((meta && meta.sec) || 2) * 1000))
          : F.t0
            ? Date.now() - F.t0
            : 0,
    rid: window.Rec && Rec.active() ? Rec.info().id : null,
  });
  if (window.AutoFill) AutoFill.line(text);
  if (tp.length) {
    const pr = priorities();
    const top = pr[0];
    if (top && top.mentions >= 2 && tp.includes(top.key))
      F.cue = {
        text: `"${TOPICS[top.key].label}" has come up ${top.mentions} times. Keep it in mind when you present.`,
        at: clock(),
      };
  }
  refresh();
}

Object.assign(ACT, {
  openlive: () => {
    F.coachOpen = true;
    F.sheetTab = 'live';
    F.unread = 0;
    renderField._keep = true;
    renderField();
  },
  stab: a => {
    F.sheetTab = a.dataset.t;
    renderField._keep = true;
    renderField();
  },
  dismisscue: () => {
    F.cue = null;
    renderField._keep = true;
    renderField();
  },
  consent: a => {
    F.consent = a.dataset.o;
    renderField();
  },
  goback: a => {
    const vs = visibleSteps();
    const i = vs.findIndex(s => s.id === a.dataset.sid);
    if (i < 0) return;
    F.returnIdx = F.idx;
    F.idx = i;
    F.cue = null;
    renderField();
  },
  goguide: () => {
    const vs = visibleSteps();
    const i = vs.findIndex(s => s.id === F.guide.sid);
    F.guided[F.guide.sid] = 'back';
    if (i >= 0) {
      if (F.returnIdx == null) F.returnIdx = F.idx;
      F.idx = i;
    }
    F.guide = null;
    refresh();
  },
  resume: () => {
    const s = curStep();
    if (s && !missedFor(s).length) F.guided[s.id] = 'fixed';
    F.idx = F.returnIdx;
    F.returnIdx = null;
    refresh();
  },
  guide: a => {
    const sid = a.dataset.sid;
    const s = stepById(sid);
    const miss = missedFor(s);
    const text = `Go back to "${s.title}" before you present. ${miss.map(f => f.label).join(' and ')} ${miss.length > 1 ? 'are' : 'is'} not recorded, and I need it for the options.`;
    F.guide = { sid, text };
    F.guided[sid] = 'sent';
    coachPush({ from: 'lead', text });
    toast('Sent to Dylan. It shows at the top of his screen.');
    refresh();
  },
  mguide: a => {
    const t = TEAM.find(x => x.id === a.dataset.t);
    const m = t.miss[+a.dataset.i];
    m.state = 'sent';
    toast(`Sent to ${t.name}`);
    renderMonitor();
    setTimeout(() => {
      m.state = 'fixed';
      t.lastIdx = 0;
      t.lines.unshift(['T', `(Went back to "${m.step}")`]);
      if (V.view === 'monitor') renderMonitor();
      toast(`${t.name} went back to "${m.step}"`);
    }, 3200);
  },
  selt: a => {
    V.mon = a.dataset.t;
    renderMonitor();
  },
  approve: a => {
    const t = TEAM.find(x => x.id === a.dataset.t);
    t.status = 'ai';
    t.statusText = 'Approved by you · 8% sign-today';
    toast(`Approved for ${t.name}. Saved as a training example.`);
    renderMonitor();
  },
  autoplay: () => autoplay(),
  stopauto: () => {
    F.auto = false;
    toast('Demo paused.');
    refresh();
  },
  monmsg: () => {
    const v = (V.msgDraft || '').trim();
    if (!v) return;
    const id = V.mon || 'dylan';
    if (id === 'dylan') {
      coachPush({ from: 'lead', text: v });
    } else {
      const t = TEAM.find(x => x.id === id);
      t.lines.push(['L', v]);
    }
    V.msgDraft = '';
    toast('Sent');
    renderMonitor();
  },
});

function curStep() {
  return F.screen === 'step' ? visibleSteps()[F.idx] : null;
}
