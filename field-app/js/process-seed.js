/* Whole-Home Coach: the built-in tune-up process (shared: identical in both apps).
   The sample technician process every new company starts from: steps, checks, ranges and job-form fields.
   Loaded before js/core.js, which starts with seed() as the current process. */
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
