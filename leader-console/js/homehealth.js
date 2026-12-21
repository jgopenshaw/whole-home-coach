/* Whole-Home Coach: Home Health sections (shared: identical in both apps)
   Home Health sections are process steps (special:'hh', hh:'<section>') that the
   leader adds, switches on or off, and trims item by item in the process builder.
   Sections: cooling & heating, air quality and return dust, water heater, water
   quality, attic insulation, heat load, electrical panel, plus the Home Score
   scorecard and the bundle builder.
   - Homes can have several HVAC systems: cooling and air quality are recorded per
     system; the heat load sizes each system on its own.
   - Visit data lives in F.data.__hh, so it is saved and resumed with the visit.
   - Prices, bonuses, financing and heat load design conditions are set by the
     leader in the console (Settings > Home Health pricing) and sent live to every
     phone on the pod code (relay topic hh/pricing). Defaults below until then.
*/
(function () {
  'use strict';
  const O = (v, l, d = 0, t = '', x = {}) => Object.assign({ v, l, d, t }, x);
  const FL = a => a.map(([v, l, d]) => O(v, l, d));
  const n = v => (v === '' || v == null || isNaN(+v) ? null : +v);
  const filled = v => v != null && v !== '' && !(Array.isArray(v) && !v.length);
  const E = s =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const money = x => '$' + Math.round(x || 0).toLocaleString('en-US');
  const uid = () => 'u' + Math.random().toString(36).slice(2, 9);

  /* ---------------- sections and inspection items ---------------- */
  const MODS = {
    hvac: {
      name: 'Cooling & heating',
      w: 30,
      goal: 'Inspect each HVAC system. Tap every visual finding; technicians add instrument readings.',
      coach: 'Tie what you see back to what they told you: dust, hot rooms, bills.',
      fields: [
        {
          k: 'sysType',
          l: 'System type',
          t: 'seg',
          o: [O('ac', 'AC + gas furnace'), O('hp', 'Heat pump'), O('pkg', 'Package unit')],
          x: 'ac',
        },
        {
          k: 'age',
          l: 'Condenser age',
          t: 'num',
          u: 'yrs',
          rules: [
            ['>', 15, 55, '{v}-year-old system, past the typical 10–15 year life in hot climates'],
            ['>=', 13, 40, '{v} years old: end of typical life in hot climates'],
            ['>=', 10, 25, '{v} years old: entering the replacement window'],
            ['>=', 6, 10, '{v} years old: mid-life'],
          ],
          x: 14,
        },
        {
          k: 'refrig',
          l: 'Refrigerant',
          t: 'seg',
          o: [
            O('r22', 'R-22', 15, 'Uses R-22, no longer produced, so refrigerant repairs are costly'),
            O('r410', 'R-410A'),
            O('a2l', 'R-454B / R-32'),
          ],
          x: 'r410',
        },
        {
          k: 'tons',
          l: 'Current size (tons)',
          t: 'seg',
          o: ['1.5', '2', '2.5', '3', '3.5', '4', '5'].map(v => O(v, v)),
          x: '3',
        },
        { k: 'rla', l: 'Compressor RLA (nameplate)', t: 'num', u: 'A', m: 'tech', x: 18 },
        { k: 'amps', l: 'Measured compressor amps', t: 'num', u: 'A', m: 'tech', x: 20.5 },
        { k: 'spS', l: 'Supply static', t: 'num', u: 'in. w.c.', m: 'tech', x: 0.45 },
        { k: 'spR', l: 'Return static', t: 'num', u: 'in. w.c.', m: 'tech', x: 0.38 },
        { k: 'capR', l: 'Compressor capacitor rated', t: 'num', u: 'µF', m: 'tech', x: 45 },
        { k: 'capM', l: 'Compressor capacitor measured', t: 'num', u: 'µF', m: 'tech', x: 38.2 },
        {
          k: 'vis',
          l: 'Visual findings',
          t: 'flags',
          o: FL([
            ['coilDirty', 'Condenser coil dirty', 8],
            ['evapDirty', 'Evaporator coil dirty / restricted', 10],
            ['oil', 'Oil stains (possible leak)', 12],
            ['ice', 'Ice on lines or coil', 12],
            ['shortCycle', 'Short cycling', 10],
            ['weakAir', 'Weak airflow at registers', 8],
            ['capBulge', 'Capacitor bulging', 12],
            ['burnt', 'Burnt wiring or scorch marks', 15],
            ['rust', 'Cabinet rust or damage', 6],
            ['noise', 'Unusual noise or vibration', 10],
            ['ductLeak', 'Duct leaks or damage', 8],
            ['noCool', 'Not keeping up / long run times', 12],
          ]),
          x: ['coilDirty', 'weakAir'],
        },
      ],
    },
    air: {
      name: 'Air quality & return dust',
      w: 10,
      goal: 'Check the filter, then look past it: the return plenum and the blower wheel.',
      coach: 'A dusty grille is normal. Dust past the filter is what supports duct cleaning.',
      fields: [
        {
          k: 'fType',
          l: 'Filter type',
          t: 'sel',
          o: [
            O('fiberglass', 'Fiberglass (MERV 1–4)', 10, 'Fiberglass filter stops only large particles'),
            O('washable', 'Washable', 8, 'Washable filter: low capture'),
            O('m8', 'Pleated MERV 5–8'),
            O('m11', 'Pleated MERV 9–12'),
            O('m13', 'MERV 13+'),
            O('media', 'Media cabinet'),
            O('none', 'No filter', 35, 'No filter: dust goes straight to the coil and ducts'),
          ],
          x: 'fiberglass',
        },
        {
          k: 'fCond',
          l: 'Filter condition',
          t: 'seg',
          o: [
            O('clean', 'Clean'),
            O('light', 'Light dust', 3, 'Filter lightly loaded'),
            O('dirty', 'Dirty', 12, 'Filter dirty'),
            O('clogged', 'Clogged', 25, 'Filter clogged: restricting airflow'),
          ],
          x: 'dirty',
        },
        {
          k: 'plenum',
          l: 'Return plenum interior',
          t: 'seg',
          o: [
            O('clean', 'Clean'),
            O('light', 'Light film', 5, 'Light dust film inside the return'),
            O('moderate', 'Moderate', 14, 'Moderate dust inside the return past the filter'),
            O('heavy', 'Heavy / matted', 25, 'Heavy, matted dust inside the return'),
          ],
          x: 'moderate',
        },
        {
          k: 'blower',
          l: 'Blower wheel',
          t: 'seg',
          o: [
            O('clean', 'Clean'),
            O('dusty', 'Dusty', 8, 'Dust on the blower wheel'),
            O('caked', 'Caked', 20, 'Blower wheel caked: lower airflow'),
          ],
          x: 'dusty',
        },
        {
          k: 'airFlags',
          l: 'Conditions',
          t: 'flags',
          o: FL([
            ['bypass', 'Gaps around filter', 12],
            ['musty', 'Musty odor at vents', 15],
            ['mold', 'Suspected microbial growth', 30],
            ['pests', 'Pest debris', 20],
            ['leakyReturn', 'Return pulling attic air', 15],
            ['pets', 'Pets in the home', 0],
            ['dustyHome', 'Homeowner reports dust', 5],
          ]),
          x: ['dustyHome'],
        },
      ],
    },
    wh: {
      name: 'Water heater',
      w: 14,
      goal: 'Record type and age; look for leaks, rust and sediment.',
      coach: 'Hard water shortens tank life. Connect it to the water test.',
      fields: [
        {
          k: 'type',
          l: 'Type',
          t: 'seg',
          o: [
            O('gasTank', 'Gas tank'),
            O('elecTank', 'Electric tank'),
            O('tankless', 'Tankless'),
            O('hpwh', 'Heat pump'),
          ],
          x: 'gasTank',
        },
        { k: 'age', l: 'Age', t: 'num', u: 'yrs', x: 11 },
        {
          k: 'whFlags',
          l: 'Condition',
          t: 'flags',
          o: FL([
            ['leak', 'Tank leaking', 50],
            ['rustTank', 'Rust on tank, flue or fittings', 25],
            ['rustyWater', 'Rusty hot water', 15],
            ['rumble', 'Rumbling (sediment)', 10],
            ['tpv', 'T&P valve issue', 15],
            ['noExp', 'No expansion tank', 5],
            ['noHot', 'Runs out of hot water', 10],
          ]),
          x: ['rumble'],
        },
      ],
    },
    water: {
      name: 'Water quality',
      w: 14,
      goal: 'Test hardness and TDS at the kitchen tap; check the softener and drinking water.',
      coach: 'Show them the number. Very hard water can exceed 20 gpg.',
      fields: [
        { k: 'hard', l: 'Hardness', t: 'num', u: 'gpg', x: 17 },
        {
          k: 'tds',
          l: 'TDS',
          t: 'num',
          u: 'ppm',
          rules: [
            ['>', 1000, 25, 'TDS {v} ppm, double the EPA 500 guideline'],
            ['>', 500, 15, 'TDS {v} ppm, above the EPA 500 guideline'],
          ],
          x: 640,
        },
        {
          k: 'soft',
          l: 'Softener',
          t: 'seg',
          o: [
            O('none', 'None'),
            O('working', 'Working'),
            O('bypassed', 'Bypassed / not regenerating', 25, 'Softener installed but not protecting the home'),
            O('saltfree', 'Salt-free conditioner', 10, 'Salt-free conditioner does not remove hardness'),
          ],
          x: 'none',
        },
        {
          k: 'ro',
          l: 'Drinking water RO',
          t: 'seg',
          o: [
            O('yes', 'Installed'),
            O('old', 'Filters overdue', 10, 'RO filters overdue'),
            O('no', 'None', 8, 'No reverse osmosis for drinking water'),
          ],
          x: 'no',
        },
      ],
    },
    ins: {
      name: 'Attic insulation',
      w: 14,
      goal: 'Measure depth in three spots away from the hatch.',
      coach: 'Compare to the target for your climate zone (R-38 by default). Hot upstairs rooms usually start here.',
      fields: [
        {
          k: 'type',
          l: 'Insulation type',
          t: 'sel',
          o: [
            O('bfg', 'Blown fiberglass (R-2.5/in.)', 0, '', { rpi: 2.5 }),
            O('batt', 'Fiberglass batts (R-3.1/in.)', 0, '', { rpi: 3.1 }),
            O('cell', 'Blown cellulose (R-3.5/in.)', 0, '', { rpi: 3.5 }),
            O('none', 'None visible', 0, '', { rpi: 0 }),
          ],
          x: 'bfg',
        },
        { k: 'd1', l: 'Depth spot 1', t: 'num', u: 'in.', x: 6 },
        { k: 'd2', l: 'Depth spot 2', t: 'num', u: 'in.', x: 7 },
        { k: 'd3', l: 'Depth spot 3', t: 'num', u: 'in.', x: 5 },
        {
          k: 'insFlags',
          l: 'Condition',
          t: 'flags',
          o: FL([
            ['gaps', 'Gaps or bare spots', 10],
            ['compressed', 'Compressed or walked on', 5],
            ['damp', 'Damp or rodent damage', 15],
            ['ducts', 'Ducts poorly insulated', 8],
          ]),
          x: ['compressed'],
        },
      ],
    },
    load: {
      name: 'Heat load',
      w: 0,
      goal: 'Describe the home envelope so each system is sized to the home, not to the old equipment.',
      coach: 'A block-load estimate for the conversation, not a full Manual J.',
      fields: [
        { k: 'ht', l: 'Ceiling height (ft)', t: 'seg', o: ['8', '9', '10', '12'].map(v => O(v, v)), x: '9' },
        {
          k: 'win',
          l: 'Window area',
          t: 'seg',
          o: [O('10', 'Light (10%)'), O('15', 'Average (15%)'), O('20', 'Heavy (20%)')],
          x: '15',
        },
        {
          k: 'glass',
          l: 'Glass type',
          t: 'seg',
          o: [O('single', 'Single pane'), O('dual', 'Dual pane'), O('lowE', 'Dual low-E')],
          x: 'dual',
        },
        { k: 'west', l: 'Large west or south glass?', t: 'seg', o: [O('yes', 'Yes'), O('no', 'No')], x: 'yes' },
        {
          k: 'tight',
          l: 'Air tightness',
          t: 'seg',
          o: [O('tight', 'Tight'), O('avg', 'Average'), O('leaky', 'Leaky')],
          x: 'avg',
        },
        { k: 'ducts', l: 'Ducts in the attic?', t: 'seg', o: [O('yes', 'Yes'), O('no', 'No')], x: 'yes' },
        { k: 'occ', l: 'Occupants', t: 'num', x: 4 },
        { k: 'wallR', l: 'Wall R-value', t: 'num', x: 13 },
        { k: 'atticR', l: 'Attic R-value override', t: 'num', u: 'blank uses the insulation section' },
      ],
    },
    elec: {
      name: 'Electrical panel',
      w: 18,
      goal: 'Identify brand, age and service size; look for danger signs.',
      coach: 'A flagged panel is a safety conversation first, a sale second.',
      fields: [
        {
          k: 'brand',
          l: 'Panel brand',
          t: 'sel',
          o: [
            O('squareD', 'Square D'),
            O('siemens', 'Siemens'),
            O('eaton', 'Eaton'),
            O('ge', 'GE'),
            O(
              'fpe',
              'Federal Pacific Stab-Lok',
              0,
              'Federal Pacific Stab-Lok: flagged by inspectors and insurers as a fire hazard',
              { cap: 25 }
            ),
            O('zinsco', 'Zinsco / Sylvania', 0, 'Zinsco panel: flagged by inspectors and insurers as a fire hazard', {
              cap: 25,
            }),
            O('other', 'Other / unknown'),
          ],
          x: 'siemens',
        },
        {
          k: 'age',
          l: 'Panel age',
          t: 'num',
          u: 'yrs',
          rules: [
            ['>', 40, 40, '{v}-year-old panel, past the 25–40 year life'],
            ['>=', 25, 25, '{v} years old: end-of-life range'],
            ['>=', 16, 10, '{v} years old'],
          ],
          x: 24,
        },
        {
          k: 'amps',
          l: 'Service size (amps)',
          t: 'seg',
          o: [
            O('100', '100', 15, '100 A service: little room for a heat pump or EV'),
            O('125', '125', 8, '125 A service'),
            O('150', '150'),
            O('200', '200'),
          ],
          x: '125',
        },
        {
          k: 'surge',
          l: 'Whole-home surge protector?',
          t: 'seg',
          o: [O('yes', 'Yes'), O('no', 'No', 10, 'No whole-home surge protection for HVAC electronics')],
          x: 'no',
        },
        {
          k: 'elFlags',
          l: 'Condition',
          t: 'flags',
          o: FL([
            ['scorch', 'Scorch or burn marks', 40],
            ['hot', 'Breakers hot', 30],
            ['doubleTap', 'Double-tapped breakers', 10],
            ['trips', 'Breakers trip often', 10],
            ['flicker', 'Lights dim when AC starts', 8],
            ['ev', 'Planning an EV charger', 0],
          ]),
          x: ['flicker'],
        },
      ],
    },
  };
  /* ---------------- the company's checks (admin console, 0.34.0) ----------------
     MODS above are the built-in checks. An admin can hide, reword, rescore, reorder and change who sees
     each one, and add new checks; the document comes from the company (or the platform default) and is
     applied on top of the built-in copy kept in BASE. Built-in checks can be hidden but never deleted,
     because the Home Score, heat load and bundle read some of them by key. */
  const BASE = JSON.parse(JSON.stringify(MODS));
  const CKEY = 'whcoach_hh_catalog';
  let CAT = null,
    CATSRC = '';
  const clean = (x, max) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : null);
  const pts = x => (typeof x === 'number' && isFinite(x) ? Math.max(0, Math.min(100, x)) : null);
  function roleOf(f) {
    return f.m === 'tech' ? 'tech' : f.m === 'sales' ? 'sales' : 'both';
  }
  function setRole(f, r) {
    if (r === 'tech' || r === 'sales') f.m = r;
    else delete f.m;
  }
  function okRules(r) {
    return Array.isArray(r)
      ? r
          .filter(
            q => Array.isArray(q) && ['>', '>=', '<', '<='].includes(q[0]) && isFinite(+q[1]) && pts(+q[2]) != null
          )
          .slice(0, 6)
          .map(q => [q[0], +q[1], pts(+q[2]), String(q[3] || '').slice(0, 200)])
      : null;
  }
  function customField(x) {
    if (
      !x ||
      !/^c_[a-z0-9]{2,20}$/.test(x.k || '') ||
      !clean(x.l, 120) ||
      !['num', 'seg', 'sel', 'flags', 'pf'].includes(x.t)
    )
      return null;
    const f = { k: x.k, l: clean(x.l, 120), t: x.t === 'pf' ? 'seg' : x.t, custom: true, kind: x.t };
    if (clean(x.u, 30)) f.u = clean(x.u, 30);
    setRole(f, x.roles);
    const opts = (Array.isArray(x.o) ? x.o : [])
      .filter(o => o && /^[a-z0-9_]{1,30}$/.test(o.v || '') && clean(o.l, 80))
      .slice(0, 20)
      .map(o => O(o.v, clean(o.l, 80), pts(o.d) || 0, clean(o.t, 200) || ''));
    if (x.t === 'pf') {
      const fail = opts.find(o => o.v === 'fail') || O('fail', 'Fail', 10, '');
      f.o = [O('pass', 'Pass'), O('fail', 'Fail', fail.d, fail.t || f.l + ': failed')];
    } else if (x.t === 'num') {
      const r = okRules(x.rules);
      if (r && r.length) f.rules = r;
    } else {
      if (!opts.length) return null;
      f.o = opts;
    }
    return f;
  }
  function applyCatalog(doc, src) {
    CAT = doc && typeof doc === 'object' && doc.sections && typeof doc.sections === 'object' ? doc : null;
    CATSRC = CAT ? src || 'local' : '';
    Object.keys(BASE).forEach(m => {
      const b = JSON.parse(JSON.stringify(BASE[m])),
        c = (CAT && CAT.sections[m]) || {},
        fo = c.fields || {};
      ['name', 'goal', 'coach'].forEach(k => {
        const v = clean(c[k], k === 'name' ? 60 : 400);
        if (v) b[k] = v;
      });
      if (pts(c.w) != null) b.w = pts(c.w);
      let fields = b.fields
        .map(f => {
          const o = fo[f.k] || {};
          if (o.hide === true) return null;
          if (clean(o.l, 120)) f.l = clean(o.l, 120);
          if (clean(o.u, 30)) f.u = clean(o.u, 30);
          if (o.roles) setRole(f, o.roles);
          if (o.o && f.o)
            f.o.forEach(op => {
              const x = o.o[op.v];
              if (!x) return;
              if (clean(x.l, 80)) op.l = clean(x.l, 80);
              if (pts(x.d) != null) op.d = pts(x.d);
              if (typeof x.t === 'string') op.t = x.t.slice(0, 200);
            });
          const r = okRules(o.rules);
          if (r && f.rules) f.rules = r;
          return f;
        })
        .filter(Boolean);
      (Array.isArray(c.custom) ? c.custom : []).forEach(x => {
        const f = customField(x);
        if (f && !fields.some(y => y.k === f.k)) fields.push(f);
      });
      if (Array.isArray(c.order)) {
        const at = k => {
          const i = c.order.indexOf(k);
          return i < 0 ? 1e3 : i;
        };
        fields = fields
          .map((f, i) => [f, i])
          .sort((a, z) => at(a[0].k) - at(z[0].k) || a[1] - z[1])
          .map(x => x[0]);
      }
      Object.assign(MODS[m], { name: b.name, goal: b.goal, coach: b.coach, w: b.w, fields });
    });
  }
  /* What the database returns (hh_catalog()): the company's own checks, else the platform default. */
  function useCatalog(r) {
    const doc = (r && (r.company || r.platform)) || null,
      src = r && r.company ? 'company' : r && r.platform ? 'platform' : 'builtin';
    applyCatalog(doc, src);
    CATSRC = src;
    store.set(CKEY, { doc, src });
    try {
      rerender();
    } catch (e) {}
  }
  /* Calculations that read built-in checks by key: hiding one of these switches that calculation off. */
  const CALC = {
    hvac: {
      keys: ['sysType', 'age', 'refrig', 'tons', 'rla', 'amps', 'spS', 'spR', 'capR', 'capM'],
      notes: [
        'Compressor amps against the nameplate RLA',
        'Total static pressure (supply + return)',
        'Capacitor reading against its rating',
        'System size and age feed the bundle and the heat load',
      ],
    },
    air: { keys: [], notes: [] },
    wh: {
      keys: ['type', 'age'],
      notes: [
        'Water heater age against its expected life (tank or tankless)',
        'Very hard water with no working softener',
      ],
    },
    water: { keys: ['hard', 'soft'], notes: ['Hardness: moderately hard, hard and very hard'] },
    ins: { keys: ['type', 'd1', 'd2', 'd3'], notes: ['Attic R-value from type and depth, against the R-38 target'] },
    load: {
      keys: ['ht', 'win', 'glass', 'west', 'tight', 'ducts', 'occ', 'wallR', 'atticR'],
      notes: ['The heat load sizes each system from these'],
    },
    elec: { keys: [], notes: [] },
  };

  const SPECIAL = {
    score: {
      name: 'Home Score review',
      goal: 'Walk the homeowner through every score, worst first, with the reading or photo behind it.',
      coach: 'Ask: "Which of these worries you most?" Then stop talking.',
    },
    bundle: {
      name: 'Home Health bundle',
      goal: 'Build the bundle that fixes what you found, and show the monthly payment.',
      coach: 'Only include items backed by a finding. Show the monthly option next to the total.',
    },
  };
  const ORDER = ['hvac', 'air', 'wh', 'water', 'ins', 'elec'];
  const ALL = ['hvac', 'air', 'wh', 'water', 'ins', 'load', 'elec', 'score', 'bundle'];
  const PER = new Set(['hvac', 'air']);
  const LV = ['Healthy', 'Plan ahead', 'Within 12 months', 'Act now'];
  const lvl = s => (s >= 85 ? 0 : s >= 70 ? 1 : s >= 50 ? 2 : 3);
  const PILL = ['pass', 'info', 'warn', 'fail'];
  const COL = ['var(--pass)', 'var(--accent)', 'var(--warn)', 'var(--fail)'];

  function step(m, on) {
    const src = MODS[m] || SPECIAL[m];
    return {
      id: 'hh_' + m,
      key: 'hh_' + m,
      title: src.name,
      goal: src.goal,
      coach: src.coach,
      special: 'hh',
      hh: m,
      on: on !== false,
      off: [],
      fields: [],
      triggers: [],
    };
  }

  /* ---------------- pricing (set in the console, sent live to phones) ---------------- */
  const PKEY = 'whcoach_hh_pricing';
  const DEF_DESIGN = { outdoor: 110, indoor: 75, attic: 145, ductAttic: 15, ductOther: 5 };
  function defaults() {
    return {
      sys: { 2: 11000, 2.5: 11500, 3: 12000, 3.5: 12500, 4: 13000, 5: 14000 },
      stage: { single: 1, twoStage: 1.25, variable: 1.45 },
      insRate: 2,
      wh: 3200,
      wt: 4500,
      bonuses: [
        { at: 1, name: 'Air purification upgrade', value: 800 },
        { at: 2, name: 'Duct cleaning', value: 900 },
        { at: 3, name: 'Extended labor warranty', value: 1000 },
      ],
      months: 60,
      apr: 0,
      finLabel: '0% for 60 months',
      design: Object.assign({}, DEF_DESIGN),
    };
  }
  function norm(x) {
    const d = defaults();
    x = x && typeof x === 'object' ? x : {};
    return Object.assign({}, d, x, {
      sys: Object.assign({}, d.sys, x.sys || {}),
      stage: Object.assign({}, d.stage, x.stage || {}),
      design: Object.assign({}, DEF_DESIGN, x.design || {}),
      bonuses: Array.isArray(x.bonuses) ? x.bonuses : d.bonuses,
    });
  }
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  let PR = norm(store.get(PKEY, null));
  {
    const c = store.get(CKEY, null);
    if (c && c.doc) {
      applyCatalog(c.doc, c.src);
      CATSRC = c.src || 'local';
    }
  }
  const pricing = () => PR;
  let sendT = null;
  function savePricing(send) {
    PR.custom = true;
    PR.at = Date.now();
    store.set(PKEY, PR);
    if (send && window.Relay) {
      clearTimeout(sendT);
      sendT = setTimeout(() => {
        if (Relay.connected && Relay.connected())
          Relay.send('hh/pricing', PR, true).then(ok => {
            HH.sent = ok ? Date.now() : 0;
            paintAdmin();
          });
        else {
          HH.sent = 0;
          paintAdmin();
        }
      }, 600);
    }
  }
  function receivePricing(p) {
    if (!p || typeof p !== 'object' || (PR.at && p.at && p.at <= PR.at && PR.custom)) return;
    PR = norm(p);
    store.set(PKEY, PR);
    rerender();
  }
  if (window.Relay && Relay.on)
    try {
      Relay.on('hh/pricing', m => receivePricing(m));
    } catch (e) {}
  // demo mode: the console's admin edits reach the phones on the pod code (signed in, the database is the source)
  if (window.Relay && Relay.on)
    try {
      Relay.on('hh/catalog', m => {
        if (CATSRC === 'company' || CATSRC === 'platform' || CATSRC === 'builtin') return;
        if (m && typeof m === 'object') {
          applyCatalog(m.doc || null, 'local');
          store.set(CKEY, { doc: m.doc || null, src: 'local' });
          rerender();
        }
      });
    } catch (e) {}

  /* ---------------- visit state ---------------- */
  const hasF = () => typeof F !== 'undefined' && F && F.data;
  function st() {
    const d = F.data;
    if (!d.__hh || typeof d.__hh !== 'object')
      d.__hh = { units: [{ id: uid(), name: 'System 1' }], cu: 0, d: {}, b: {}, home: {} };
    const s = d.__hh;
    if (!s.units || !s.units.length) s.units = [{ id: uid(), name: 'System 1' }];
    if (s.cu >= s.units.length) s.cu = 0;
    s.home = s.home || {};
    s.b = s.b || {};
    return s;
  }
  const units = () => st().units;
  const ukey = (m, u) => (PER.has(m) ? m + '@' + units()[u ?? st().cu].id : m);
  const md = (m, u) => st().d[ukey(m, u)] || {};
  const bag = (m, u) => {
    const k = ukey(m, u),
      D = st().d;
    return D[k] || (D[k] = {});
  };
  const unitName = u => (units()[u] && units()[u].name) || 'System ' + (u + 1);
  const procSteps = () => (typeof P !== 'undefined' && P && P.steps ? P.steps : []);
  const isOn = m => procSteps().some(s => s.special === 'hh' && s.hh === m && s.on !== false);
  const stepOf = m => procSteps().find(s => s.special === 'hh' && s.hh === m);
  const techMode = () => (typeof trackOf === 'function' && typeof P !== 'undefined' ? trackOf(P) === 'tech' : true);
  function fieldsOf(m, s) {
    s = s || stepOf(m);
    const off = (s && s.off) || [];
    return (MODS[m] ? MODS[m].fields : []).filter(
      f => !off.includes(f.k) && (!f.m || (f.m === 'sales' ? !techMode() : techMode()))
    );
  }

  /* ---------------- scoring ---------------- */
  const cmp = (v, op, x) =>
    op === '>' ? v > x : op === '>=' ? v >= x : op === '<' ? v < x : op === '<=' ? v <= x : v === x;
  function insR() {
    const d = md('ins');
    const tf = MODS.ins.fields.find(f => f.k === 'type');
    const o = tf && tf.o.find(o => o.v === d.type);
    if (!o) return null;
    if (o.rpi === 0) return 0;
    const ds = [d.d1, d.d2, d.d3].map(n).filter(x => x != null);
    return ds.length ? (ds.reduce((a, b) => a + b, 0) / ds.length) * o.rpi : null;
  }
  function scoreMod(m, u) {
    if (!isOn(m)) return null;
    const d = md(m, u);
    if (!Object.keys(d).length) return null;
    const r = { s: 100, f: [], cap: null },
      ded = (x, t) => {
        r.s -= x;
        r.f.push({ d: x, t });
      };
    fieldsOf(m).forEach(f => {
      const v = d[f.k];
      if (!filled(v)) return;
      if (f.t === 'num' && f.rules) {
        const h = f.rules.find(q => cmp(+v, q[0], q[1]));
        if (h) ded(h[2], h[3].replace('{v}', v));
      }
      if (f.t === 'seg' || f.t === 'sel') {
        const o = f.o.find(o => o.v === v);
        if (o) {
          if (o.cap != null) {
            r.cap = o.cap;
            r.f.push({ d: 99, t: o.t });
          } else if (o.d) ded(o.d, o.t || f.l + ': ' + o.l);
        }
      }
      if (f.t === 'flags' && Array.isArray(v))
        f.o.forEach(o => {
          if (v.includes(o.v) && o.d) ded(o.d, o.t || o.l);
        });
    });
    if (m === 'hvac') {
      const rla = n(d.rla),
        a = n(d.amps);
      if (rla && a != null) {
        const p = (a / rla) * 100;
        if (p >= 110) ded(25, `Compressor at ${p.toFixed(0)}% of RLA: overloaded`);
        else if (p > 100) ded(12, `Compressor at ${p.toFixed(0)}% of RLA`);
      }
      const ss = n(d.spS),
        sr = n(d.spR);
      if (ss != null && sr != null) {
        const t = Math.abs(ss) + Math.abs(sr);
        if (t > 0.8) ded(20, `Total static ${t.toFixed(2)} in.: serious airflow restriction`);
        else if (t > 0.5) ded(10, `Total static ${t.toFixed(2)} in., above the 0.5 rating`);
      }
      const cr = n(d.capR),
        cm = n(d.capM);
      if (cr && cm != null) {
        const dv = (Math.abs(cm - cr) / cr) * 100;
        if (dv > 20) ded(18, `Compressor capacitor ${dv.toFixed(0)}% off rating: failed`);
        else if (dv > 6) ded(10, `Compressor capacitor ${dv.toFixed(0)}% off rating: weakening`);
      }
    }
    if (m === 'wh') {
      const a = n(d.age),
        tl = d.type === 'tankless';
      if (a != null) {
        if (tl ? a >= 20 : a >= 15) ded(55, `${a}-year-old unit, well past its life`);
        else if (!tl && a >= 12) ded(40, `${a} years old: past the 8–12 year tank life`);
        else if (!tl && a >= 9) ded(25, `${a} years old: in the replacement window`);
      }
      const w = md('water');
      if (n(w.hard) > 10.5 && w.soft !== 'working')
        ded(5, 'Very hard water with no working softener speeds up sediment');
    }
    if (m === 'water') {
      const g = n(d.hard);
      if (g != null) {
        if (g > 10.5) ded(25, `Hardness ${g} gpg: very hard`);
        else if (g >= 7) ded(18, `Hardness ${g} gpg: hard`);
        else if (g >= 3.5) ded(8, `Hardness ${g} gpg: moderately hard`);
      }
      if (d.soft === 'none' && g >= 7) ded(15, 'No softener protecting the plumbing and water heater');
    }
    if (m === 'ins') {
      const R = insR();
      if (R != null) {
        const base = R >= 38 ? 100 : R >= 30 ? 85 : R >= 19 ? 60 : R >= 11 ? 40 : 20;
        if (base < 100) ded(100 - base, `About R-${Math.round(R)}, below the R-38 target`);
      }
    }
    if (r.cap != null) r.s = Math.min(r.s, r.cap);
    r.s = Math.max(0, Math.min(100, Math.round(r.s)));
    r.f.sort((a, b) => b.d - a.d);
    return r;
  }
  function scores() {
    const o = {},
      N = units().length;
    ORDER.forEach(m => {
      if (PER.has(m))
        for (let u = 0; u < N; u++) {
          const r = scoreMod(m, u);
          if (r) o[m + ':' + u] = r;
        }
      else {
        const r = scoreMod(m);
        if (r) o[m] = r;
      }
    });
    if (isOn('load'))
      for (let u = 0; u < N; u++) {
        const r = evalFit(u);
        if (r) o['fit:' + u] = r;
      }
    return o;
  }
  function catName(k) {
    const [m, u] = k.split(':');
    const b = m === 'fit' ? 'System sizing' : MODS[m] ? MODS[m].name : m;
    return u != null && units().length > 1 ? b + ': ' + unitName(+u) : b;
  }
  function catW(k) {
    const [m, u] = k.split(':');
    const w = m === 'fit' ? 6 : MODS[m] ? MODS[m].w : 0;
    return u != null ? w / units().length : w;
  }
  function allCats() {
    const N = units().length,
      o = [];
    ORDER.forEach(m => {
      if (!isOn(m)) return;
      if (PER.has(m)) for (let u = 0; u < N; u++) o.push(m + ':' + u);
      else o.push(m);
    });
    if (isOn('load')) for (let u = 0; u < N; u++) o.push('fit:' + u);
    return o;
  }
  function overall(sc) {
    let w = 0,
      t = 0;
    Object.keys(sc).forEach(k => {
      w += catW(k);
      t += catW(k) * sc[k].s;
    });
    return w ? Math.round(t / w) : null;
  }

  /* ---------------- heat load (block estimate) ---------------- */
  const twoStory = () => +(st().home.stories || 1) === 2;
  function floorOf(u) {
    if (!twoStory()) return 'whole';
    const f = units()[u] && units()[u].floor;
    return ['down', 'up', 'both'].includes(f) ? f : units().length === 1 ? 'both' : u === 0 ? 'down' : 'up';
  }
  const ownArea = u => n(units()[u] && units()[u].sqft);
  const homeSqft = () => n(st().home.sqft) || units().reduce((t, _, u) => t + (ownArea(u) || 0), 0) || null;
  function areaFor(u) {
    const own = ownArea(u);
    if (own) return own;
    const tot = n(st().home.sqft);
    if (!tot) return null;
    const N = units().length;
    if (N === 1) return tot;
    const named = units()
        .map((_, i) => ownArea(i))
        .filter(Boolean),
      rest = Math.max(0, tot - named.reduce((a, b) => a + b, 0)),
      un = N - named.length;
    return un && rest ? rest / un : null;
  }
  function defaultAttic(u) {
    const a = areaFor(u) || 0,
      f = floorOf(u);
    return f === 'down' ? 0 : f === 'both' ? a / 2 : a;
  }
  function specFor(u) {
    const f = floorOf(u),
      ov = n(units()[u] && units()[u].attic),
      L = md('load'),
      da = L.ducts !== 'no',
      ceil = ov != null ? ov : defaultAttic(u);
    return { area: areaFor(u), ceil, st: f === 'both' ? 2 : 1, ducts: f === 'down' ? ceil > 0 && da : da, floor: f };
  }
  function loadCalc(u, atticOverride) {
    const sp = specFor(u),
      area = n(sp.area);
    if (!area) return null;
    const L = md('load'),
      ds = PR.design,
      tot = homeSqft() || area,
      dT = (+ds.outdoor || 110) - (+ds.indoor || 75),
      aT = (+ds.attic || 145) - (+ds.indoor || 75);
    const ht = +L.ht || 9,
      winPct = (+L.win || 15) / 100,
      glassF = ({ single: 80, dual: 55, lowE: 38 }[L.glass] || 55) * (L.west === 'yes' ? 1.15 : 1),
      ach = { tight: 0.35, avg: 0.6, leaky: 1 }[L.tight] || 0.6;
    const occ = (n(L.occ) ?? 4) * Math.min(1, area / tot),
      iR = insR(),
      atticR = Math.max(3, atticOverride ?? n(L.atticR) ?? (iR != null ? iR : 19)),
      wallR = n(L.wallR) || 13;
    const foot = area / sp.st,
      perim = 4 * Math.sqrt(foot),
      winA = area * winPct;
    const p = {
      Ceiling: (sp.ceil * aT) / atticR,
      Walls: (Math.max(0, perim * ht * sp.st - winA) * 40 * (dT / 35)) / wallR,
      Windows: winA * glassF,
      'Air leakage': area * ht * ach * 0.018 * dT,
      People: occ * 300,
      'Lights & appliances': 1200 * Math.min(1, area / tot) + 0.4 * area,
    };
    const sub = Object.values(p).reduce((a, b) => a + b, 0);
    p.Ducts = (sub * ((sp.ducts ? +ds.ductAttic : +ds.ductOther) || 0)) / 100;
    const total = sub + p.Ducts,
      tons = total / 12000;
    return {
      p,
      total,
      tons,
      recTons: Math.min(5, Math.max(1.5, Math.ceil((tons - 0.15) * 2) / 2)),
      atticR,
      area,
      ceil: sp.ceil,
      floor: sp.floor,
      over5: tons > 5.15,
    };
  }
  function evalFit(u) {
    const lc = loadCalc(u),
      t = n(md('hvac', u).tons);
    if (!lc || t == null) return null;
    const r = { s: 100, f: [] },
      ded = (x, tx) => {
        r.s -= x;
        r.f.push({ d: x, t: tx });
      };
    const d = t - lc.recTons;
    if (d >= 1)
      ded(40, `${t}-ton system is ${d} tons oversized for an estimated ${lc.recTons}-ton load: short cycling and wear`);
    else if (d > 0.5) ded(20, `${t}-ton system is slightly oversized for a ${lc.recTons}-ton load`);
    else if (d <= -1)
      ded(
        45,
        `${t}-ton system is undersized for an estimated ${lc.recTons}-ton load: it will run nonstop on the hottest days`
      );
    else if (d < -0.5) ded(25, `${t}-ton system is slightly undersized for a ${lc.recTons}-ton load`);
    else r.f.push({ d: 0, t: `${t}-ton system matches the estimated ${lc.recTons}-ton load` });
    if (lc.over5) ded(10, 'Load exceeds 5 tons: consider two systems or zoning');
    r.s = Math.max(0, Math.round(r.s));
    r.f.sort((a, b) => b.d - a.d);
    return r;
  }
  function sizeFor(u) {
    const lc = isOn('load') ? loadCalc(u) : null;
    if (lc) return { tons: String(lc.recTons), src: 'heat load' };
    const h = md('hvac', u);
    if (h.tons) return { tons: h.tons, src: 'current size' };
    const sq = areaFor(u) || 1800;
    return {
      tons: sq < 1000 ? '2' : sq < 1200 ? '2.5' : sq < 1400 ? '3' : sq < 1500 ? '3.5' : sq < 1700 ? '4' : '5',
      src: 'square footage',
    };
  }

  /* ---------------- bundle ---------------- */
  function bundle() {
    const pr = PR,
      sc = scores(),
      b = st().b,
      N = units().length;
    const sizes = Object.keys(pr.sys)
        .filter(k => +pr.sys[k] > 0)
        .sort((a, c) => a - c),
      snap = t => sizes.find(k => +k >= +t - 1e-9) || sizes[sizes.length - 1];
    const sys = units().map((x, u) => {
      const z0 = sizeFor(u),
        z = Object.assign({}, z0, { tons: snap(z0.tons) }),
        k = 'sys_' + x.id,
        c = sc['hvac:' + u],
        h = md('hvac', u),
        fit = sc['fit:' + u],
        stg = b['stage_' + x.id] || 'single';
      return {
        k,
        u,
        stg,
        base: 1,
        name: `${N > 1 ? unitName(u) + ': ' : ''}${z.tons}-ton system replacement`,
        sub: `${c ? `Cooling score ${c.s}: ${LV[lvl(c.s)]}` : 'Not inspected'} · sized by ${z.src}${fit && fit.f[0] && fit.f[0].d > 0 ? ' · ' + fit.f[0].t : ''}`,
        price: Math.round((+pr.sys[z.tons] || 0) * (+pr.stage[stg] || 1)),
        rec: !!(c && (c.s < 70 || n(h.age) >= 13)),
      };
    });
    const attic = Math.round(units().reduce((t, _, u) => t + specFor(u).ceil, 0) || homeSqft() || 0);
    const items = sys.concat([
      {
        k: 'ins',
        name: 'Attic insulation to R-38',
        sub: `${attic.toLocaleString()} sq ft of attic at ${money(pr.insRate)}/sq ft`,
        price: Math.round(attic * (+pr.insRate || 0)),
        rec: !!(sc.ins && sc.ins.s < 85),
      },
      {
        k: 'wh',
        name: 'High-efficiency water heater',
        sub: sc.wh ? `Water heater score ${sc.wh.s}` : 'Not inspected',
        price: +pr.wh || 0,
        rec: !!(sc.wh && sc.wh.s < 70),
      },
      {
        k: 'wt',
        name: 'Whole-home water treatment',
        sub: sc.water ? `Water score ${sc.water.s}` : 'Not inspected',
        price: +pr.wt || 0,
        rec: !!(sc.water && sc.water.s < 70),
      },
    ]);
    items.forEach(i => {
      i.on = b[i.k] == null ? i.rec : b[i.k];
    });
    const adds = items.filter(i => !i.base && i.on).length;
    const bon = (pr.bonuses || []).filter(x => x.name && adds >= +x.at).map(x => [x.name, +x.value || 0]);
    const total = items.filter(i => i.on).reduce((t, i) => t + i.price, 0),
      m = +pr.months || 60,
      r = (+pr.apr || 0) / 1200;
    return { items, bon, adds, total, mo: r ? (total * r) / (1 - Math.pow(1 + r, -m)) : total / m };
  }

  /* ---------------- coach moves from findings + what the homeowner said ---------------- */
  const TAGRX = {
    comfort: /upstairs|too hot|hot up|uneven|bedroom|miserable/i,
    dust: /dust/i,
    bills: /\bbills?\b|power bill|\$\d/i,
    old: /old|last|original|legs|how long/i,
    water: /spot|scale|crust|hard water/i,
    safety: /safe|fire|spark|burn|kids/i,
    price: /price|cost|afford|expensive|cheaper|discount|better on/i,
    bids: /quote|bid|other compan/i,
  };
  function tags() {
    const t = new Set();
    ((hasF() && F.tx) || []).forEach(l => {
      if (!l.text || l.sp === 'T' || l.sp === 'R') return;
      for (const k in TAGRX) if (TAGRX[k].test(l.text)) t.add(k);
    });
    return t;
  }
  const lead = () => (typeof LEAD !== 'undefined' ? LEAD : 'your pod leader');
  /** The homeowner's own words on a topic, from the Question Engine (js/questions.js), or null. Escaped for the screen. */
  function said(k) {
    try {
      if (!hasF() || !window.Questions || !F.qe || !F.qe.st) return null;
      const p = Questions.brief(F.qe.st).pains.find(x => x.topic === k && x.quote);
      return p ? E(p.quote) : null;
    } catch (e) {
      return null;
    }
  }
  const RULES = [
    {
      mod: 'elec',
      when: c => ['fpe', 'zinsco'].includes(md('elec').brand),
      t: 'Safety first: flagged panel',
      say: () =>
        '"Before anything else, I want to show you this panel. Inspectors and insurers flag this brand as a fire risk. Your family\'s safety comes before any comfort upgrade."',
    },
    {
      mod: 'air',
      when: c => c.tags.has('dust') && ['moderate', 'heavy'].includes(md('air').plenum),
      t: 'Tie their dust back to the return',
      say: () =>
        `"${said('dust') ? `You said “${said('dust')}.”` : 'Remember you said the house is dusty?'} Can I show you something past the filter? This is where that dust lives, and it coats the coil and blower too, so the system works harder."`,
    },
    {
      mod: 'air',
      when: c => !c.tags.has('dust'),
      t: 'Ask the dust question',
      say: () => '"How much dust do you notice building up between cleanings?"',
    },
    {
      mod: 'ins',
      when: c => c.tags.has('comfort') && insR() != null && insR() < 30,
      t: 'Hot rooms start in the attic',
      say: () =>
        `"${said('comfort') ? `You said “${said('comfort')}.”` : 'You told me some rooms run hot.'} You have about R-${Math.round(insR() || 0)} up here against an R-38 target, so the attic pushes heat into those rooms all afternoon."`,
    },
    {
      mod: 'hvac',
      when: c => n(md('hvac').age) >= 13 && (c.tags.has('bills') || c.tags.has('comfort') || c.tags.has('old')),
      t: 'Open the replacement conversation',
      say: () =>
        `"At ${E(md('hvac').age)} years, this system is at the end of its typical life. Repairs can keep it running, but they will not fix ${said('bills') ? `“${said('bills')}”` : said('comfort') ? `“${said('comfort')}”` : 'the bills or the rooms you mentioned'}. Would it help to see both paths side by side?"`,
    },
    {
      mod: 'hvac',
      when: c => {
        const d = md('hvac'),
          r = n(d.capR),
          m = n(d.capM);
        return r && m != null && Math.abs(m - r) / r > 0.06;
      },
      t: 'Explain the weak capacitor simply',
      say: () =>
        '"This part helps the compressor start. It is testing well below its rating, so the compressor strains every cycle. These usually fail in the first heat wave."',
    },
    {
      mod: 'water',
      when: c => n(md('water').hard) > 10.5 && md('water').soft !== 'working',
      t: 'Connect hard water to the water heater',
      say: () =>
        `"Your water tested at ${E(md('water').hard)} grains. That scale settles in the water heater and fixtures. A softener protects a new heater too, so it lasts its full life."`,
    },
    {
      mod: 'wh',
      when: c => n(md('wh').age) >= 10 && md('wh').type !== 'tankless',
      t: 'Water heater is in the window',
      say: () =>
        `"Tank heaters usually last 8 to 12 years and this one is ${E(md('wh').age)}. Replacing it as part of the bundle beats paying for an emergency call."`,
    },
    {
      mod: 'load',
      when: c => {
        const r = scores()['fit:' + st().cu];
        return r && r.f[0] && r.f[0].d >= 20;
      },
      t: 'Sizing explains the comfort problem',
      say: () =>
        `"${E(scores()['fit:' + st().cu].f[0].t)}. That is a big part of why some rooms never feel right. The new system should be sized to your home, not copied from the old one."`,
    },
    {
      mod: 'score',
      when: c => Object.values(c.sc).some(r => r.s < 50),
      t: 'Start with the worst score',
      say: () =>
        '"Let\'s start with the one that worries me most for you." Walk worst to best, then ask: "Which of these matters most to you?"',
    },
    {
      mod: 'bundle',
      when: c => c.tags.has('price'),
      t: 'Price came up: isolate it first',
      say: () =>
        `"Setting price aside for a second, does this solve what you wanted solved?" If yes, show the monthly option. Anything beyond your discount authority goes to ${lead()}.`,
    },
    {
      mod: 'bundle',
      when: c => {
        const b = bundle();
        return b.adds > 0 && b.items.some(i => !i.base && !i.on && i.rec);
      },
      t: 'One more recommended item unlocks a bonus',
      say: () =>
        '"Because we found it today, adding this item moves you to the next tier, so you get the next bonus free."',
    },
    {
      mod: '*',
      when: c => c.tags.has('bids'),
      t: 'Handle the other bid',
      say: () =>
        '"When you compare, compare the same things: what is being fixed, the equipment, the warranty, and who does the work. Let me show you ours on each."',
    },
  ];
  function moves(m) {
    const c = { tags: tags(), sc: scores() };
    return RULES.filter(
      r =>
        (r.mod === m || r.mod === '*') &&
        (() => {
          try {
            return r.when(c);
          } catch (e) {
            return false;
          }
        })()
    ).slice(0, 2);
  }

  /* ---------------- field rendering ---------------- */
  const CSS = `.hh-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.hh-grid .w{grid-column:1/-1}@media(max-width:520px){.hh-grid{grid-template-columns:minmax(0,1fr)}}
.hh-lbl{display:block;font-size:13px;font-weight:600;color:var(--muted);margin-bottom:4px}.hh-sys{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.hh-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(50px,1fr) 44px;gap:3px 10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:14px}.hh-row:first-child{border-top:0}
.hh-row small{grid-column:1/-1;color:var(--muted);font-size:12.5px}.hh-row b.n{text-align:right;font-variant-numeric:tabular-nums}
.hh-trk{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.hh-trk i{display:block;height:100%;border-radius:4px}
.hh-ring{display:flex;gap:12px;align-items:center}.hh-ring b{font-size:42px;line-height:1;font-variant-numeric:tabular-nums}
.hh-line{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}.hh-line:first-child{border-top:0}.hh-line .t{flex:1;min-width:160px}.hh-line small{display:block;color:var(--muted);font-size:12.5px}
.hh-tog{width:46px;height:28px;border-radius:15px;border:1px solid var(--line);background:var(--surface-2);position:relative;padding:0;flex:none}.hh-tog::after{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:left .15s}
.hh-tog[aria-checked=true]{background:var(--pass);border-color:var(--pass)}.hh-tog[aria-checked=true]::after{left:20px}
.hh-tot{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;background:var(--ink);color:var(--bg);border-radius:12px;padding:12px 14px}.hh-tot b{font-size:30px;line-height:1;font-variant-numeric:tabular-nums}
.hh-tbl{width:100%;border-collapse:collapse;font-size:13.5px}.hh-tbl th{font-size:11.5px;color:var(--muted);text-align:right;padding:4px;border-bottom:1px solid var(--line)}.hh-tbl th:first-child,.hh-tbl td:first-child{text-align:left}.hh-tbl td{padding:6px 4px;text-align:right;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;white-space:nowrap}
.hh-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px}.hh-cur{outline:2px solid var(--accent)}
.hh-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:14px}.hh-item small{display:block;color:var(--muted);font-size:12.5px}`;
  function css() {
    if (document.getElementById('hhcss')) return '';
    const s = document.createElement('style');
    s.id = 'hhcss';
    s.textContent = CSS;
    document.head.appendChild(s);
    return '';
  }
  // load the styles once at start, so the console's builder, Admin and pricing cards get them too (not only the iPad's steps)
  if (typeof document !== 'undefined' && document.head) css();
  function fieldHTML(m, f, d) {
    const v = d[f.k],
      ak = 'hh|' + ukey(m) + '|' + f.k,
      AF = fn => (window.AutoFill ? AutoFill[fn](ak) : ''),
      lab = `${E(f.l)}${f.u ? ` <span class="muted" style="font-weight:500">(${E(f.u)})</span>` : ''} ${AF('badge')}`;
    const id = `hh-${m}-${f.k}`;
    if (f.t === 'num')
      return `<div class="q"><label class="q-label" for="${id}"><span>${lab}</span></label><input class="input mono" id="${id}" type="number" inputmode="decimal" step="any" data-hhf="${m}" data-k="${f.k}" value="${E(v ?? '')}">${AF('sugg')}</div>`;
    if (f.t === 'sel')
      return `<div class="q"><label class="q-label" for="${id}"><span>${lab}</span></label><select class="select input" id="${id}" data-hhf="${m}" data-k="${f.k}"><option value="">Choose…</option>${f.o.map(o => `<option value="${E(o.v)}" ${v === o.v ? 'selected' : ''}>${E(o.l)}</option>`).join('')}</select>${AF('sugg')}</div>`;
    if (f.t === 'seg')
      return `<div class="q"><div class="q-label"><span>${lab}</span></div><div class="chips">${f.o.map(o => `<button type="button" class="${v === o.v ? 'on' : ''}" aria-pressed="${v === o.v}" data-hh="pick" data-m="${m}" data-k="${f.k}" data-o="${E(o.v)}">${E(o.l)}</button>`).join('')}</div>${AF('sugg')}</div>`;
    if (f.t === 'flags')
      return `<div class="q"><div class="q-label"><span>${lab}</span><span class="muted" style="font-size:12px">Tap what you see</span></div><div class="chips">${f.o
        .map(o => {
          const on = Array.isArray(v) && v.includes(o.v);
          return `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${on}" data-hh="flag" data-m="${m}" data-k="${f.k}" data-o="${E(o.v)}">${E(o.l)}</button>`;
        })
        .join('')}</div>${AF('sugg')}</div>`;
    return '';
  }
  function unitsHTML(m) {
    const s = st(),
      N = units().length,
      cu = units()[s.cu],
      fl = floorOf(s.cu),
      a = areaFor(s.cu);
    return `<div class="q"><div class="q-label"><span>Home and systems</span><span class="muted" style="font-size:12px">Each system is recorded and sized on its own</span></div>
      <div class="hh-grid"><div><label class="hh-lbl" for="hh-sqft">Home square footage</label><input class="input mono" id="hh-sqft" type="number" inputmode="decimal" data-hhh="sqft" value="${E(s.home.sqft ?? '')}" placeholder="e.g. 2200"></div>
      <div><span class="hh-lbl">Stories</span><div class="chips">${['1', '2'].map(x => `<button type="button" class="${String(s.home.stories || '1') === x ? 'on' : ''}" data-hh="stories" data-o="${x}">${x} story</button>`).join('')}</div></div></div>
      <div class="hh-sys" style="margin-top:4px">${units()
        .map(
          (x, u) =>
            `<button type="button" class="btn small ${u === s.cu ? 'primary' : ''}" data-hh="unit" data-u="${u}">${E(x.name)}</button>`
        )
        .join(
          ''
        )}<button type="button" class="btn small" data-hh="addunit" ${N >= 8 ? 'disabled' : ''}>+ Add system</button></div>
      <div class="hh-grid"><div class="w"><label class="hh-lbl" for="hh-uname">System name</label><input class="input" id="hh-uname" data-hhu="name" value="${E(cu.name)}" placeholder="e.g. Upstairs"></div>
      <div><label class="hh-lbl" for="hh-usq">Sq ft this system cools</label><input class="input mono" id="hh-usq" type="number" inputmode="decimal" data-hhu="sqft" value="${E(cu.sqft ?? '')}" placeholder="${!ownArea(s.cu) && a ? Math.round(a) + ' (split from home)' : 'e.g. 1400'}"></div>
      <div><label class="hh-lbl" for="hh-uat">Attic sq ft above it</label><input class="input mono" id="hh-uat" type="number" inputmode="decimal" data-hhu="attic" value="${E(cu.attic ?? '')}" placeholder="${Math.round(defaultAttic(s.cu))} (default)"></div>
      ${
        twoStory()
          ? `<div class="w"><span class="hh-lbl">This system serves</span><div class="chips">${[
              ['down', 'Downstairs'],
              ['up', 'Upstairs'],
              ['both', 'Both floors'],
            ]
              .map(
                ([k, l]) =>
                  `<button type="button" class="${fl === k ? 'on' : ''}" data-hh="floor" data-o="${k}">${l}</button>`
              )
              .join('')}</div></div>`
          : ''
      }
      ${N > 1 ? `<div class="w">${HH.delAsk ? `<span class="muted">Remove ${E(cu.name)} and its readings?</span> <button type="button" class="btn small danger" data-hh="delunit">Remove</button> <button type="button" class="btn small" data-hh="keepunit">Keep</button>` : `<button type="button" class="btn small ghost danger" data-hh="askdel">Remove this system</button>`}</div>` : ''}</div>
      ${m !== 'load' && N > 1 ? `<div class="q-help">Recording ${E(MODS[m].name.toLowerCase())} for <b>${E(cu.name)}</b>.</div>` : ''}</div>`;
  }
  function loadHTML() {
    const rows = units().map((x, u) => ({ x, u, l: loadCalc(u), l38: loadCalc(u, 38), cur: md('hvac', u).tons }));
    if (!rows.some(r => r.l))
      return `<div class="banner ai"><span>◆</span><span>Enter the home's square footage above, or each system's, to see the heat load.</span></div>`;
    const ok = rows.filter(r => r.l),
      ds = PR.design;
    let html = `<div class="q"><div class="q-label"><span>Estimated cooling load by system</span></div><div style="overflow-x:auto"><table class="hh-tbl"><thead><tr><th>System</th><th>Area</th><th>Attic</th><th>Load</th><th>Now</th><th>Needs</th><th>R-38</th></tr></thead><tbody>
      ${rows.map(r => `<tr${r.u === st().cu ? ' style="background:var(--accent-soft)"' : ''}><td>${E(r.x.name)}</td>${r.l ? `<td>${Math.round(r.l.area).toLocaleString()}</td><td>${Math.round(r.l.ceil).toLocaleString()}</td><td>${Math.round(r.l.total).toLocaleString()}</td><td>${r.cur ? E(r.cur) + ' t' : '—'}</td><td><b>${r.l.recTons} t</b></td><td>${r.l38.recTons} t</td>` : '<td colspan="6" class="muted">Needs sq ft</td>'}</tr>`).join('')}</tbody></table></div><div class="q-help">Load in BTU/h. "R-38" is the size needed with the attic insulated to R-38.</div></div>
      <div class="hh-cards">${ok
        .map(r => {
          const mx = Math.max(...Object.values(r.l.p));
          const fl = { down: 'Downstairs', up: 'Upstairs', both: 'Both floors', whole: 'Single story' }[r.l.floor];
          return `<div class="q ${r.u === st().cu ? 'hh-cur' : ''}"><div class="q-label"><span>${E(r.x.name)}</span><span class="pill plain">${fl}</span></div>
        <div style="display:flex;gap:14px;flex-wrap:wrap"><span><b style="font-size:22px">${Math.round(r.l.total).toLocaleString()}</b> <span class="muted">BTU/h</span></span><span><b style="font-size:22px">${r.l.recTons}</b> <span class="muted">tons needed${r.cur ? ' · has ' + E(r.cur) : ''}</span></span></div>
        <div class="q-help">${Math.round(r.l.area).toLocaleString()} sq ft · ${Math.round(r.l.ceil).toLocaleString()} sq ft under attic · attic R-${Math.round(r.l.atticR)}</div>
        <div>${Object.entries(r.l.p)
          .sort((a, b) => b[1] - a[1])
          .map(
            ([k, v]) =>
              `<div class="hh-row" style="grid-template-columns:minmax(0,1fr) minmax(40px,1fr) 64px"><span>${k}</span><div class="hh-trk"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:var(--accent)"></i></div><b class="n">${Math.round(v).toLocaleString()}</b><small>${((v / r.l.total) * 100).toFixed(0)}% of this system's load</small></div>`
          )
          .join('')}</div></div>`;
        })
        .join('')}`;
    if (ok.length > 1) {
      const t = {};
      ok.forEach(r => Object.entries(r.l.p).forEach(([k, v]) => (t[k] = (t[k] || 0) + v)));
      const tot = Object.values(t).reduce((a, b) => a + b, 0),
        mx = Math.max(...Object.values(t));
      html += `<div class="q"><div class="q-label"><span>Whole home</span><span class="muted">${ok.length} systems</span></div><div><b style="font-size:22px">${Math.round(tot).toLocaleString()}</b> <span class="muted">BTU/h · ${(tot / 12000).toFixed(1)} tons combined</span></div>
      <div>${Object.entries(t)
        .sort((a, b) => b[1] - a[1])
        .map(
          ([k, v]) =>
            `<div class="hh-row" style="grid-template-columns:minmax(0,1fr) minmax(40px,1fr) 64px"><span>${k}</span><div class="hh-trk"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:var(--warn)"></i></div><b class="n">${Math.round(v).toLocaleString()}</b></div>`
        )
        .join('')}</div></div>`;
    }
    return (
      html +
      `</div><div class="q-help">Block-load estimate at ${E(ds.outdoor)}°F outdoor and ${E(ds.indoor)}°F indoor (set in the console). Not a full Manual J.</div>`
    );
  }
  function scoreHTML() {
    const sc = scores(),
      ov = overall(sc),
      ks = allCats().sort((a, b) => (sc[a] ? sc[a].s : 101) - (sc[b] ? sc[b].s : 101));
    return `<div class="q"><div class="hh-ring"><b style="color:${ov == null ? 'var(--muted)' : COL[lvl(ov)]}">${ov == null ? '—' : ov}</b><div><b style="font-size:17px">${ov == null ? 'Nothing inspected yet' : 'Home Score · ' + LV[lvl(ov)]}</b><div class="q-help" style="margin:0">Weighted across ${Object.keys(sc).length} sections inspected. Sections switched off in the process are left out.</div></div></div></div>
      <div class="q">${
        ks
          .map(k => {
            const r = sc[k];
            return `<div class="hh-row"><span><b style="font-weight:600">${E(catName(k))}</b></span><div class="hh-trk"><i style="width:${r ? r.s : 0}%;background:${r ? COL[lvl(r.s)] : 'none'}"></i></div><b class="n">${r ? r.s : '—'}</b><small>${r ? (r.f[0] ? E(r.f[0].t) : 'No problems found') + ' · ' + LV[lvl(r.s)] : 'Not inspected'}</small></div>`;
          })
          .join('') || '<div class="empty">No Home Health sections are switched on in this process.</div>'
      }</div>`;
  }
  function bundleHTML() {
    const b = bundle();
    if (window.VS && VS.live() && !PR.custom)
      return `<div class="banner ai"><span>◆</span><span><b>Prices are not set yet.</b> Your pod leader sets them in the console (Settings > Home Health pricing). Until then, quote on site.</span></div><div class="q">${b.items.map(i => `<div class="hh-line"><div class="t"><b>${E(i.name)}</b> ${i.rec ? '<span class="pill warn">Backed by findings</span>' : ''}<small>${E(i.sub)}</small></div><span class="muted">Quote on site</span></div>`).join('')}</div>`;
    return `<div class="q">${b.items
      .map(
        i => `<div class="hh-line"><div class="t"><b>${E(i.name)}</b> ${i.rec ? '<span class="pill warn">Backed by findings</span>' : ''}<small>${E(i.sub)}</small></div><span class="mono"><b>${money(i.price)}</b></span><button type="button" class="hh-tog" role="switch" aria-checked="${i.on}" aria-label="Include ${E(i.name)}" data-hh="bitem" data-k="${i.k}"></button>
      ${
        i.base && i.on
          ? `<div class="chips" style="flex-basis:100%">${[
              ['single', 'Single stage'],
              ['twoStage', '2 stage'],
              ['variable', 'Variable capacity'],
            ]
              .map(
                ([k, l]) =>
                  `<button type="button" class="${i.stg === k ? 'on' : ''}" data-hh="stage" data-k="${i.k}" data-o="${k}">${l}</button>`
              )
              .join('')}</div>`
          : ''
      }</div>`
      )
      .join('')}</div>
      <div class="q"><div class="q-label"><span>Free bonuses (${b.adds} add-on${b.adds === 1 ? '' : 's'})</span></div>${b.bon.length ? b.bon.map(x => `<div class="hh-item"><span>${E(x[0])}</span><span class="pill pass">${money(x[1])} value, free</span></div>`).join('') : '<div class="q-help">Add one add-on to unlock the first bonus.</div>'}</div>
      <div class="hh-tot"><div><span style="opacity:.75;font-size:13px">Bundle total</span><br><b>${money(b.total)}</b></div><div style="text-align:right"><b style="font-size:20px">${money(b.mo)}/mo</b><br><span style="opacity:.75;font-size:12.5px">${E(PR.finLabel)}</span></div></div>
      <div class="q-help">${PR.custom ? 'Prices from the leader console.' : 'Default prices until the leader sets them in the console.'}</div>`;
  }
  function stepHTML(s) {
    css();
    const m = s.hh;
    let body = '';
    if (MODS[m]) {
      const d = bag(m);
      body =
        (PER.has(m) || m === 'load' ? unitsHTML(m) : '') +
        fieldsOf(m, s)
          .map(f => fieldHTML(m, f, d))
          .join('') +
        (m === 'load' ? loadHTML() : '');
    }
    if (m === 'score') body = scoreHTML();
    if (m === 'bundle') body = bundleHTML();
    const r = MODS[m] && m !== 'load' ? scoreMod(m) : null;
    const mv = moves(m);
    return `${r ? `<div class="secthead"><span>${E(MODS[m].name)}${PER.has(m) && units().length > 1 ? ': ' + E(unitName(st().cu)) : ''}</span><span class="pill ${PILL[lvl(r.s)]}">Score ${r.s} · ${LV[lvl(r.s)]}</span></div>` : ''}
      ${mv.map(x => `<div class="cue"><div class="cue-h"><span>Coach suggests</span><span class="pill ai">Home Health</span></div><div><b>${E(x.t)}.</b> ${x.say()}</div></div>`).join('')}
      ${body}
      ${r && r.f.length ? `<div class="q"><div class="q-label"><span>Findings</span></div>${r.f.map(f => `<div class="q-help" style="margin:0;color:${f.d >= 25 ? 'var(--fail)' : f.d >= 12 ? 'var(--warn)' : 'inherit'}">• ${E(f.t)}</div>`).join('')}</div>` : ''}`;
  }
  function done(s) {
    if (!hasF() || !s || s.special !== 'hh') return false;
    const m = s.hh;
    if (m === 'score' || m === 'bundle') return false;
    if (PER.has(m)) return units().some((_, u) => Object.keys(md(m, u)).length > 0);
    return Object.keys(md(m)).length > 0;
  }

  /* ---------------- demo ---------------- */
  const ALT = {
    hvac: {
      sysType: 'hp',
      age: 14,
      refrig: 'r410',
      tons: '2.5',
      rla: 16,
      amps: 16.4,
      spS: 0.52,
      spR: 0.41,
      capR: 40,
      capM: 39.2,
      vis: ['weakAir', 'noCool', 'ductLeak'],
    },
    air: { fType: 'fiberglass', fCond: 'dirty', plenum: 'heavy', blower: 'dusty', airFlags: ['dustyHome'] },
  };
  function fill(m, u, vals) {
    const d = bag(m, u);
    fieldsOf(m).forEach(f => {
      const v = vals ? vals[f.k] : f.x;
      if (v !== undefined) d[f.k] = Array.isArray(v) ? v.slice() : v;
    });
  }
  function demoFill(s) {
    const m = s.hh,
      S = st();
    if (!MODS[m]) return;
    if (!S.home.sqft) {
      S.home.sqft = 2400;
      S.home.stories = '2';
    }
    if (PER.has(m) || m === 'load') {
      if (units().length < 2) {
        units()[0].name = 'Downstairs';
        units()[0].sqft = 1300;
        units().push({ id: uid(), name: 'Upstairs', sqft: 1100 });
      }
    }
    if (PER.has(m)) {
      fill(m, 0);
      fill(m, 1, ALT[m]);
      S.cu = 1;
    } else fill(m);
  }
  const TX = {
    hh_hvac: [
      [
        'T',
        'Upstairs and downstairs each have their own system. The upstairs one is a heat pump, about fourteen years old.',
      ],
      [
        'H',
        'Is it on its last legs? It runs all afternoon in July and that floor is still miserable.',
        {
          tp: ['comfort', 'reliability'],
          tone: 'worried',
          hl: ['last legs', 'miserable'],
          cue: 'Age plus the upstairs complaint. Show repair and replacement side by side later.',
        },
      ],
    ],
    hh_air: [
      ['T', 'Let me pull the filter and look past it, into the return.'],
      [
        'H',
        'Honestly the house is so dusty. I dust on Saturday and it is back by Tuesday.',
        {
          tone: 'stressed',
          hl: ['so dusty'],
          cue: 'Dust named. The return plenum confirms it: tie it back in her words.',
        },
      ],
    ],
    hh_wh: [
      ['H', 'The water heater makes a popping noise sometimes.', { tp: ['noise'] }],
      ['T', 'That is sediment. It is eleven years old, so it is in the replacement window.'],
    ],
    hh_water: [
      ['T', 'Your water tested at seventeen grains. That is very hard.'],
      ['H2', 'That explains the spots on every glass.'],
    ],
    hh_ins: [
      ['T', 'You have about six inches of blown fiberglass up here, around R-15.'],
      [
        'H',
        'Is that why the upstairs is so hot?',
        {
          tp: ['comfort'],
          tone: 'raised pitch',
          hl: ['so hot'],
          cue: 'Third time the upstairs has come up. Tie it to the attic and the heat load.',
        },
      ],
    ],
    hh_load: [
      ['T', 'I size each system to the house itself, not to what is there now.'],
      [
        'H2',
        'The other company just said we would get the same size.',
        { cue: 'Competing bid copied the old size. The heat load is your difference.' },
      ],
    ],
    hh_elec: [
      ['T', 'The panel is about twenty-four years old, 125 amps, with no surge protection.'],
      ['H2', 'The lights do dim when the AC kicks on.'],
    ],
    hh_score: [
      ['T', 'Let me start with the one that matters most for your family.'],
      [
        'H',
        'The upstairs. That is what we care about most.',
        {
          tp: ['comfort'],
          tone: 'emphatic',
          signal: true,
          cue: 'She named the priority. Lead with cooling, insulation and sizing.',
        },
      ],
    ],
    hh_bundle: [
      [
        'H2',
        'That is more than we expected. Can you do any better on the price?',
        { tp: ['price'], cue: 'Price objection. Isolate it first, then show the monthly option.' },
      ],
      ['T', 'Setting price aside for a second, does this fix what you wanted fixed?'],
      ['H', 'It does. The upstairs and the dust are what we care about.', { tp: ['comfort'], signal: true }],
    ],
  };

  /* ---------------- console: builder card, section library, admin pricing ---------------- */
  function builderHTML(s) {
    const m = s.hh;
    if (!MODS[m])
      return `<div class="card" style="display:grid;gap:8px"><h3>${E((SPECIAL[m] || {}).name || 'Home Health')}</h3><div class="tip">${m === 'score' ? 'Builds the Home Score from every Home Health section switched on in this process, worst first.' : 'Builds the bundle from the findings: one system replacement per HVAC system, sized by the heat load, plus insulation, water heater and water treatment when the findings back them. Prices come from Settings > Home Health pricing.'}</div></div>`;
    const off = s.off || [];
    return `<div class="card" style="display:grid;gap:6px"><div class="edhead"><div><h3>Home Health items</h3><div class="tip">Switch off any item you do not want in this process. "Technician" items show only on the technician track, "Comfort consultant" items only on the sales track. To add or reword checks, use the Admin tab. ${PER.has(m) ? 'Recorded separately for each HVAC system in the home.' : ''}</div></div></div>
      ${MODS[m].fields.map(f => `<div class="hh-item"><span>${E(f.l)} ${f.m === 'tech' ? '<span class="pill warn">Technician</span>' : f.m === 'sales' ? '<span class="pill info">Comfort consultant</span>' : ''}<small>${{ num: 'Number' + (f.u ? ' (' + E(f.u) + ')' : ''), seg: 'Buttons', sel: 'Pick list', flags: (f.o || []).length + ' tap-to-flag findings' }[f.t] || ''}${f.rules || (f.o && f.o.some(o => o.d)) ? ' · scored' : ''}</small></span><button type="button" class="hh-tog" role="switch" aria-checked="${!off.includes(f.k)}" aria-label="Include ${E(f.l)}" data-hh="bfield" data-k="${f.k}"></button></div>`).join('')}</div>`;
  }
  function libraryHTML(steps) {
    const have = new Set((steps || []).filter(x => x.special === 'hh').map(x => x.hh)),
      miss = ALL.filter(m => !have.has(m));
    return miss.length
      ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;width:100%"><select class="select" id="hhAdd" aria-label="Home Health section to add" style="flex:1;min-width:0">${miss.map(m => `<option value="${m}">${E((MODS[m] || SPECIAL[m]).name)}</option>`).join('')}</select><button type="button" class="btn small" data-hh="badd">+ Home Health</button></div>`
      : '<span class="tip">All Home Health sections are in this process.</span>';
  }
  function adminHTML() {
    const p = PR,
      pi = (k, v, l, step) =>
        `<label class="lbl"><span>${l}</span><input class="input mono" type="number" step="${step || 1}" data-hhp="${k}" value="${E(v)}"></label>`;
    return `<div class="card" style="display:grid;gap:12px;align-content:start" id="hhAdmin"><h3>Home Health pricing</h3>
      <div class="tip">Prices, bonuses, financing and heat load design conditions for the Home Health bundle. Changes save as you type and go live to every phone on your pod code.</div>
      <div class="tip" id="hhAdminState">${adminState()}</div>
      <span class="eyebrow">System replacement by size (tons)</span><div class="grid2">${Object.keys(p.sys)
        .sort((a, b) => a - b)
        .map(t => pi('sys.' + t, p.sys[t], t + ' ton'))
        .join('')}</div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><input class="input mono" id="hhNewSize" type="number" step="0.5" min="1" placeholder="e.g. 1.5" style="max-width:110px" aria-label="New size in tons"><button type="button" class="btn small" data-hh="addsize">Add size</button><span class="tip">Set a price to 0 to stop offering a size.</span></div>
      <span class="eyebrow">Stage multiplier</span><div class="grid2">${[
        ['single', 'Single stage'],
        ['twoStage', '2 stage'],
        ['variable', 'Variable capacity'],
      ]
        .map(([k, l]) => pi('stage.' + k, p.stage[k], l, 0.01))
        .join('')}</div>
      <div class="grid2">${pi('insRate', p.insRate, 'Insulation per sq ft of attic', 0.01)}${pi('wh', p.wh, 'Water heater')}${pi('wt', p.wt, 'Water treatment')}</div>
      <span class="eyebrow">Free bonuses by number of add-ons</span>${p.bonuses.map((x, i) => `<div style="display:grid;grid-template-columns:64px minmax(0,1fr) 96px auto;gap:6px;align-items:center"><input class="input mono" type="number" min="1" data-hhb="${i}" data-p="at" value="${E(x.at)}" aria-label="Add-ons needed"><input class="input" data-hhb="${i}" data-p="name" value="${E(x.name)}" aria-label="Bonus"><input class="input mono" type="number" data-hhb="${i}" data-p="value" value="${E(x.value)}" aria-label="Value"><button type="button" class="btn small ghost danger" data-hh="delbonus" data-i="${i}" aria-label="Delete bonus">✕</button></div>`).join('')}
      <div><button type="button" class="btn small" data-hh="addbonus">+ Add bonus</button></div>
      <div class="grid2">${pi('months', p.months, 'Financing months')}${pi('apr', p.apr, 'Financing APR %', 0.01)}</div><label class="lbl"><span>Financing label shown to the homeowner</span><input class="input" data-hhp="finLabel" value="${E(p.finLabel)}"></label>
      <span class="eyebrow">Heat load design conditions</span><div class="grid2">${[
        ['outdoor', 'Outdoor design temp (°F)'],
        ['indoor', 'Indoor temp (°F)'],
        ['attic', 'Attic temp, design day (°F)'],
        ['ductAttic', 'Duct gain, ducts in attic (%)'],
        ['ductOther', 'Duct gain, ducts inside (%)'],
      ]
        .map(([k, l]) => pi('design.' + k, p.design[k], l, 'any'))
        .join('')}</div>
      <div><button type="button" class="btn small ghost" data-hh="resetpr">Restore default prices and settings</button></div></div>`;
  }
  function adminState() {
    if (!window.Relay) return 'Saved on this computer.';
    if (HH.sent) return 'Saved and sent to every phone on your pod code.';
    return Relay.connected && Relay.connected()
      ? 'Changes go live to phones as you type.'
      : 'Saved on this computer. Phones get it when the live link connects.';
  }
  function paintAdmin() {
    const e = document.getElementById('hhAdminState');
    if (e) e.textContent = adminState();
  }

  /* ---------------- events ---------------- */
  function rerender() {
    if (typeof renderField === 'function' && typeof V !== 'undefined' && V.view === 'visit') {
      renderField._keep = true;
      renderField();
      return;
    }
    if (typeof renderBuilder === 'function' && typeof V !== 'undefined' && V.view === 'builder') {
      renderBuilder();
      return;
    }
  }
  function save() {
    if (typeof persistVisit === 'function')
      try {
        persistVisit();
      } catch (e) {}
  }
  function builderSave() {
    if (typeof bsave === 'function') bsave();
    if (typeof renderBuilder === 'function') renderBuilder();
  }
  function curB() {
    return typeof B !== 'undefined' && B ? B : null;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hh]');
    if (!b) return;
    const a = b.dataset.hh,
      D = b.dataset;
    e.preventDefault();
    if (a === 'pick') {
      const d = bag(D.m);
      d[D.k] = d[D.k] === D.o ? undefined : D.o;
      if (d[D.k] === undefined) delete d[D.k];
    } else if (a === 'flag') {
      const d = bag(D.m),
        arr = Array.isArray(d[D.k]) ? d[D.k] : [];
      d[D.k] = arr.includes(D.o) ? arr.filter(x => x !== D.o) : arr.concat(D.o);
    } else if (a === 'stories') {
      st().home.stories = D.o;
    } else if (a === 'unit') {
      st().cu = +D.u;
      HH.delAsk = false;
    } else if (a === 'addunit') {
      const N = units().length;
      units().push({ id: uid(), name: twoStory() && N === 1 ? 'Upstairs' : 'System ' + (N + 1) });
      if (twoStory() && N === 1 && /^System \d+$/.test(units()[0].name)) units()[0].name = 'Downstairs';
      st().cu = N;
    } else if (a === 'askdel') HH.delAsk = true;
    else if (a === 'keepunit') HH.delAsk = false;
    else if (a === 'delunit') {
      const s = st(),
        x = units()[s.cu];
      ['hvac', 'air'].forEach(m => delete s.d[m + '@' + x.id]);
      delete s.b['sys_' + x.id];
      units().splice(s.cu, 1);
      s.cu = 0;
      HH.delAsk = false;
    } else if (a === 'floor') {
      units()[st().cu].floor = D.o;
    } else if (a === 'bitem') {
      const it = bundle().items.find(i => i.k === D.k);
      st().b[D.k] = !it.on;
    } else if (a === 'stage') {
      st().b['stage_' + D.k.slice(4)] = D.o;
    }
    /* console */
    else if (a === 'bfield') {
      const s = curB() && bStep(V.sel);
      if (!s) return;
      s.off = s.off || [];
      s.off = s.off.includes(D.k) ? s.off.filter(k => k !== D.k) : s.off.concat(D.k);
      return builderSave();
    } else if (a === 'badd') {
      const Bx = curB(),
        m = (document.getElementById('hhAdd') || {}).value;
      if (!Bx || !m) return;
      const s = step(m);
      const ci = Bx.steps.findIndex(x => /close/.test(x.key || '') || /close/i.test(x.id));
      Bx.steps.splice(ci < 0 ? Bx.steps.length : ci, 0, s);
      V.sel = s.id;
      if (typeof toast === 'function') toast('Added ' + s.title);
      return builderSave();
    } else if (a === 'onoff') {
      const s = curB() && bStep(V.sel);
      if (!s) return;
      s.on = s.on === false;
      if (typeof toast === 'function')
        toast(s.on ? 'Step on: it shows in the field app' : 'Step off: the field app skips it');
      return builderSave();
    } else if (a === 'addsize') {
      const v = n((document.getElementById('hhNewSize') || {}).value);
      if (!v || v < 1 || v > 10) return typeof toast === 'function' && toast('Enter a size in tons');
      if (PR.sys[String(v)] != null) return;
      PR.sys[String(v)] = 0;
      savePricing(true);
      return renderSettingsSafe();
    } else if (a === 'addbonus') {
      PR.bonuses.push({ at: PR.bonuses.length + 1, name: 'New bonus', value: 0 });
      savePricing(true);
      return renderSettingsSafe();
    } else if (a === 'delbonus') {
      PR.bonuses.splice(+D.i, 1);
      savePricing(true);
      return renderSettingsSafe();
    } else if (a === 'resetpr') {
      PR = norm(null);
      savePricing(true);
      PR.custom = false;
      store.set(PKEY, PR);
      if (typeof toast === 'function') toast('Default prices restored and sent');
      return renderSettingsSafe();
    } else return;
    save();
    rerender();
  });
  function renderSettingsSafe() {
    if (
      typeof renderSettings === 'function' &&
      typeof V !== 'undefined' &&
      (V.view === 'settings' || V.view === 'admin')
    )
      renderSettings();
  }
  function onInput(e, commit) {
    const t = e.target,
      D = t.dataset;
    if (D.hhf) {
      const f = (MODS[D.hhf].fields || []).find(x => x.k === D.k);
      const d = bag(D.hhf);
      const v = f && f.t === 'num' ? n(t.value) : t.value;
      if (v == null || v === '') delete d[D.k];
      else d[D.k] = v;
      save();
      if (commit) rerender();
      return true;
    }
    if (D.hhh) {
      const v = n(t.value);
      if (v == null) delete st().home[D.hhh];
      else st().home[D.hhh] = v;
      save();
      if (commit) rerender();
      return true;
    }
    if (D.hhu) {
      const x = units()[st().cu];
      if (D.hhu === 'name') x.name = t.value;
      else {
        const v = n(t.value);
        if (v == null) delete x[D.hhu];
        else x[D.hhu] = v;
      }
      save();
      if (commit) rerender();
      return true;
    }
    if (D.hhp) {
      const [a, b] = D.hhp.split('.');
      if (b) PR[a][b] = +t.value;
      else PR[a] = t.type === 'number' ? +t.value : t.value;
      savePricing(true);
      return true;
    }
    if (D.hhb != null) {
      const x = PR.bonuses[+D.hhb];
      if (!x) return true;
      x[D.p] = D.p === 'name' ? t.value : +t.value;
      savePricing(true);
      return true;
    }
    return false;
  }
  document.addEventListener('input', e => {
    if (e.target.tagName !== 'SELECT') onInput(e, false);
  });
  document.addEventListener('change', e => {
    onInput(e, true);
  });

  window.HH = {
    applyCatalog,
    useCatalog,
    catalog: () => CAT,
    catalogSource: () => CATSRC,
    base: () => JSON.parse(JSON.stringify(BASE)),
    CALC,
    roleOf,
    customField,
    CKEY,
    rerender,
    fieldsOf,
    bag,
    ukey,
    home: () => st().home,
    MODS,
    SPECIAL,
    ALL,
    ORDER,
    step,
    stepHTML,
    done,
    demoFill,
    TX,
    builderHTML,
    libraryHTML,
    adminHTML,
    pricing,
    receivePricing,
    scores,
    overall,
    catName,
    bundle,
    units,
    delAsk: false,
    sent: 0,
    summary() {
      if (!hasF() || !F.data.__hh) return null;
      const sc = scores(),
        ov = overall(sc);
      return {
        score: ov,
        systems: units().length,
        cats: Object.keys(sc).map(k => ({ n: catName(k), s: sc[k].s, top: sc[k].f[0] ? sc[k].f[0].t : '' })),
      };
    },
  };
})();
