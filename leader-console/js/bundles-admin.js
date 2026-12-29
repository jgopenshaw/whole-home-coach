/* =========================================================
   Admin › Bundles and bonuses (0.48.0): the projects a company bundles and their prices, the free bonuses by tier,
   the rebates and the estimate. The setup and the tier rules are in js/bundles.js; the look and the two levels
   (this company, platform defaults) are the Admin console's (js/admin.js).
   ========================================================= */
const BADM = {
  loaded: false,
  remote: { company: null, platform: null },
  draft: null,
  edit: '', // the id of the project or bonus that is open
  old: false, // the form was filled in from prices saved on this computer before 0.48.0
  dirty: false,
  busy: false,
  msg: '',
};
const BADM_DEMO = { company: 'whcoach_admin_bundles_company', platform: 'whcoach_admin_bundles_platform' };
const BADM_TYPES = { service: 'Service', product: 'Product', warranty: 'Warranty' };
const BADM_PRICED = { flat: 'One flat price', size: 'By system size', sqft: 'Per square foot of attic' };
const BADM_HOW = { before: 'Comes off before payment', check: 'Comes back to them as a check' };
const badmMoney = v => '$' + (+v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const badmLower = x => x.charAt(0).toLowerCase() + x.slice(1);

/* ---------- loading and saving ---------- */
/* A company without its own setup starts from the prices already on this computer, else from the standard projects.
   Signed in, the standard projects come without prices: a sample price must never be saved by accident. */
function admBundlesStart() {
  const r = BADM.remote,
    own = r[ADM.scope],
    company = ADM.scope === 'company',
    old = company && !own ? Bundles.old() : null,
    standard = Bundles.norm(company ? r.platform : null);
  BADM.old = !!old;
  BADM.draft = admClone(own ? Bundles.norm(own) : old || (signedIn() ? Bundles.unpriced(standard) : standard));
  BADM.edit = '';
  BADM.dirty = false;
  BADM.msg = '';
}
async function admBundlesLoad() {
  BADM.loaded = true;
  let error = null;
  if (!signedIn())
    BADM.remote = {
      company: Services.store.get(BADM_DEMO.company, null),
      platform: Services.store.get(BADM_DEMO.platform, null),
    };
  else {
    const r = await Backend.db()
      .rpc('bundle_setup')
      .then(
        x => x,
        e => ({ error: e })
      );
    if (r && r.data) BADM.remote = { company: r.data.company || null, platform: r.data.platform || null };
    else error = (r && r.error && r.error.message) || 'no answer from the server';
  }
  // never show (or save over) a setup that could not be read
  if (error) Object.assign(BADM, { draft: null, msg: 'The bundles could not be loaded: ' + error });
  else admBundlesStart();
  if (V.view === 'admin' && ADM.tab === 'bundles') renderAdmin();
}
/** What is wrong with the draft in plain words, or ''. */
function admBundlesProblem(d) {
  const ok = (v, min, max) => typeof v === 'number' && isFinite(v) && v >= min && v <= max,
    whole = (v, min, max) => ok(v, min, max) && Number.isInteger(v),
    money = v => ok(v, 0, Bundles.MAX.money);
  for (const [list, what] of [
    [d.projects, 'project'],
    [d.bonuses, 'bonus'],
    [d.rebates, 'rebate'],
  ]) {
    if (list.some(x => !x.name.trim())) return `Give every ${what} a name.`;
    const bad = list.find(x => !money(what === 'bonus' ? x.value : x.amount));
    if (bad) return `${bad.name}: enter an amount in dollars, from 0 to 1,000,000.`;
  }
  const size = Object.keys(d.sys).find(k => !money(d.sys[k]));
  if (size) return `${size} ton: enter a price in dollars, or 0 to stop offering it.`;
  if (Object.values(d.stage).some(v => !ok(v, 0.1, 10))) return 'Stage multipliers go from 0.1 to 10.';
  if (!whole(d.days, 1, Bundles.MAX.days)) return 'An estimate can stay good for 1 to 365 days.';
  if (!whole(d.finance.months, 1, 600)) return 'Enter the months to pay as a whole number, from 1 to 600.';
  if (!ok(d.finance.apr, 0, 100)) return 'Enter the APR as a percent, from 0 to 100.';
  if (!d.finance.label.trim()) return 'Enter the payment terms the homeowner sees.';
  if (Object.values(d.design).some(v => !ok(v, 0, 200))) return 'Heat load conditions go from 0 to 200.';
  return '';
}
async function admBundlesSave(reset) {
  const scope = ADM.scope,
    problem = reset ? '' : admBundlesProblem(BADM.draft);
  if (problem) {
    BADM.msg = 'Not saved. ' + problem;
    renderAdmin();
    return;
  }
  const doc = reset ? null : Bundles.norm(BADM.draft);
  BADM.busy = true;
  renderAdmin();
  let data = doc,
    error = null;
  if (!signedIn()) Services.store.set(BADM_DEMO[scope], doc);
  else
    try {
      ({ data, error } =
        scope === 'platform'
          ? await Backend.db().rpc('set_platform_default', { p_key: 'bundle_setup', p_value: doc })
          : await Backend.db().rpc('set_bundle_setup', { p_setup: doc }));
    } catch (e) {
      error = e;
    }
  BADM.busy = false;
  if (error) {
    BADM.msg = 'Not saved: ' + (error.message || error);
    renderAdmin();
    return;
  }
  BADM.remote[scope] = data || null;
  if (reset && scope === 'company') Bundles.forgetOld();
  if (signedIn()) Bundles.useRemote(BADM.remote);
  else Bundles.useLocal(BADM.remote.company || BADM.remote.platform || null);
  Bundles.send();
  admBundlesStart();
  BADM.msg =
    (reset ? 'Standard setup restored. ' : 'Saved. ') +
    (signedIn()
      ? 'iPads on your pod code use it now, the others the next time the app opens. Estimates already shown stay as they are.'
      : 'Sent to demo phones on your pod code.');
  renderAdmin();
}

/* ---------- rendering ---------- */
function admBundlesStatus() {
  const own = BADM.remote[ADM.scope],
    demo = signedIn() ? '' : ' (demo: saved on this computer)';
  if (ADM.scope === 'platform')
    return `Every company without its own setup starts from these projects and bonuses. Your prices are never shown to them${demo}.`;
  if (own) return `Your company uses its own setup${demo}.`;
  return signedIn()
    ? 'Your company has no prices yet, so reps quote on site. Set your prices and save.'
    : `These are sample prices${demo}. Your first save makes your own copy.`;
}
const badmFinding = x => (x.finding === 'always' ? 'Fits every home' : esc(BUNDLE_FINDINGS[x.finding]));
const badmDis = () => (admCanEdit() ? '' : 'disabled');
/** A labeled input that writes to the draft at a path like "projects.0.name". */
function badmInput(path, label, value, { num, step, wide } = {}) {
  return `<label class="co-f ${wide ? 'wide' : ''}"><span class="co-l">${label}</span><input class="input ${num ? 'mono' : ''}" ${num ? `type="number" inputmode="decimal" min="0" step="${step || 'any'}"` : 'maxlength="80"'} value="${esc(value ?? '')}" data-bu="${path}" ${badmDis()}></label>`;
}
function badmSelect(path, label, value, options, wide) {
  return `<label class="co-f ${wide ? 'wide' : ''}"><span class="co-l">${label}</span><select class="select input" data-bu="${path}" ${badmDis()}>${Object.entries(
    options
  )
    .map(([k, l]) => `<option value="${esc(k)}" ${String(value) === k ? 'selected' : ''}>${esc(l)}</option>`)
    .join('')}</select></label>`;
}
const badmSwitch = (path, on, label, help = '') =>
  `<label class="bu-check"><input type="checkbox" data-bu="${path}" ${on ? 'checked' : ''} ${badmDis()}><span><b>${label}</b>${help ? `<small>${help}</small>` : ''}</span></label>`;
const badmMove = (kind, x) =>
  admCanEdit()
    ? `<span class="bu-move"><button type="button" class="btn small ghost" data-act="bumove" data-kind="${kind}" data-id="${x.id}" data-d="-1" aria-label="Move ${esc(x.name)} up">↑</button><button type="button" class="btn small ghost" data-act="bumove" data-kind="${kind}" data-id="${x.id}" data-d="1" aria-label="Move ${esc(x.name)} down">↓</button></span>`
    : '';
const badmEditBtn = x =>
  admCanEdit()
    ? `<button type="button" class="btn small" data-act="buedit" data-id="${x.id}" aria-label="Edit ${esc(x.name)}">Edit</button>`
    : '';
const badmEditFoot = (kind, x) =>
  `<div class="bu-acts"><button type="button" class="btn primary" data-act="buedit" data-id="">Done</button><button type="button" class="btn" data-act="buon" data-kind="${kind}" data-id="${x.id}">${x.on ? 'Switch off' : 'Switch on'}</button><button type="button" class="btn ghost danger" data-act="buremove" data-kind="${kind}" data-id="${x.id}">Remove</button></div>`;

function badmProjectHTML(p, i) {
  const d = BADM.draft,
    at = 'projects.' + i;
  if (BADM.edit !== p.id) {
    const priced = p.price === 'size' ? Object.values(d.sys).some(v => v > 0) : p.amount > 0;
    const price = !priced
      ? 'No price yet'
      : { size: 'By system size', sqft: `${badmMoney(p.amount)} per sq ft`, flat: badmMoney(p.amount) }[p.price];
    const tags = [
      p.on ? '' : 'Off',
      p.base && p.on ? 'Can be base job' : '',
      p.giveaway && p.on ? 'Can be given away' : '',
      p.counts ? '' : 'No tier',
    ].filter(Boolean);
    return `<div class="bu-row ${p.on ? '' : 'off'}">${badmMove('projects', p)}<div class="bu-name"><b>${esc(p.name)}</b><small>${esc(BUNDLE_TRADES[p.trade])} · ${badmFinding(p)}</small></div><div class="bu-tags">${tags.map(t => `<span class="pill plain">${t}</span>`).join('')}</div><span class="bu-price ${priced ? '' : 'none'}">${price}</span>${badmEditBtn(p)}</div>`;
  }
  const sizes = Object.keys(d.sys).sort((a, b) => a - b);
  return `<div class="bu-edit"><div class="co-grid">${badmInput(at + '.name', 'Name the homeowner sees', p.name, { wide: true })}
      ${badmSelect(at + '.trade', 'Trade', p.trade, BUNDLE_TRADES)}${badmSelect(at + '.price', 'How it is priced', p.price, BADM_PRICED)}
      ${p.price === 'size' ? '' : badmInput(at + '.amount', p.price === 'sqft' ? 'Price per square foot of attic ($)' : 'Price ($)', p.amount, { num: true })}
      ${badmSelect(at + '.finding', 'What the health check has to find', p.finding, BUNDLE_FINDINGS)}</div>
    ${
      p.price === 'size'
        ? `<div><b>Price by system size</b><div class="tip">Shared by every project priced this way. Set a price to 0 to stop offering that size.</div></div><div class="co-grid three">${sizes.map(t => badmInput('sys|' + t, t + ' ton ($)', d.sys[t], { num: true })).join('')}</div>
      <div class="bu-acts"><input class="input mono" id="buNewSize" type="number" step="0.5" min="1" max="10" placeholder="e.g. 1.5" aria-label="New size in tons"><button type="button" class="btn small" data-act="busize">Add a size</button></div>
      <div><b>Stage multiplier</b><div class="tip">The price by size is multiplied by this.</div></div><div class="co-grid three">${badmInput('stage.single', 'Single stage', d.stage.single, { num: true })}${badmInput('stage.twoStage', '2 stage', d.stage.twoStage, { num: true })}${badmInput('stage.variable', 'Variable capacity', d.stage.variable, { num: true })}</div>`
        : ''
    }
    <div>${badmSwitch(at + '.base', p.base, 'It can be the base job', 'The homeowner can call about it.')}
    ${badmSwitch(at + '.counts', p.counts, 'It counts toward a tier when added')}
    ${badmSwitch(at + '.giveaway', p.giveaway, 'It can be given away as the base job', "Free when they add other projects. It takes that tier's bonus spot.")}</div>
    ${badmEditFoot('projects', p)}</div>`;
}
function badmBonusHTML(x) {
  const d = BADM.draft,
    i = d.bonuses.indexOf(x),
    at = 'bonuses.' + i;
  if (BADM.edit !== x.id) {
    const same = badmLive(x.tier).filter(b => b.group && b.group === x.group).length;
    const how = !x.on ? 'Off' : x.group && same > 1 ? `They pick one (choice ${x.group})` : 'Included';
    return `<div class="bu-row ${x.on ? '' : 'off'}">${badmMove('bonuses', x)}<div class="bu-name"><b>${esc(x.name)}</b><small>${BADM_TYPES[x.type]} · ${badmFinding(x)} · ${x.per === 'system' ? 'Once per system' : 'Once'}</small></div><div class="bu-tags"><span class="pill plain">${how}</span></div><span class="bu-price ${x.value > 0 ? '' : 'none'}">${x.value > 0 ? badmMoney(x.value) : 'No value yet'}</span>${badmEditBtn(x)}</div>`;
  }
  const tiers = Object.fromEntries(Array.from({ length: d.tiers }, (_, t) => [t + 1, 'Tier ' + (t + 1)]));
  const projects = Object.assign(
    { '': 'Not one of the projects' },
    Object.fromEntries(d.projects.map(p => [p.id, p.name]))
  );
  return `<div class="bu-edit"><div class="co-grid">${badmInput(at + '.name', 'Name the homeowner sees', x.name, { wide: true })}
      ${badmSelect(at + '.type', 'Type', x.type, BADM_TYPES)}${badmInput(at + '.value', 'Real value ($)', x.value, { num: true })}
      ${badmSelect(at + '.tier', 'Unlocked by', x.tier, tiers)}${badmSelect(at + '.group', 'Included, or part of a choice', x.group, { '': 'Included', A: 'Choice A: they pick one', B: 'Choice B: they pick one', C: 'Choice C: they pick one' })}
      ${badmSelect(at + '.finding', 'What the health check has to find', x.finding, BUNDLE_FINDINGS)}${badmSelect(at + '.per', 'How it is counted', x.per, { once: 'Once for the home', system: 'Once for each system' })}
      ${badmSelect(at + '.project', 'Same as this project (not offered free when they are already getting it)', x.project, projects, true)}</div>
    ${badmEditFoot('bonuses', x)}</div>`;
}
/** The bonuses of a tier a homeowner can really get: on, with a value. */
const badmLive = t => BADM.draft.bonuses.filter(b => b.on && b.tier === t && b.value > 0);
/** What each tier gives, in plain words, and a warning for a tier that can give nothing. */
function badmPreviewHTML() {
  const d = BADM.draft,
    warn = [];
  const and = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0] || '');
  const count = ['', 'One added project', 'Two', 'Three', 'Four', 'Five'];
  const lines = Array.from({ length: d.tiers }, (_, i) => {
    const t = i + 1,
      live = badmLive(t),
      groups = new Map();
    live.forEach(b => {
      const k = b.group || b.id;
      groups.set(k, (groups.get(k) || []).concat(badmLower(b.name)));
    });
    const parts = [...groups.values()].map(l => (l.length > 1 ? `their choice of ${l.join(' or ')}` : l[0]));
    if (!live.length) warn.push(`Tier ${t} has no bonus yet.`);
    else if (live.length === 1 && live[0].finding !== 'always')
      warn.push(
        `If a home doesn't need the ${badmLower(live[0].name)}, tier ${t} gives them nothing. Add a second choice, so there is always something.`
      );
    return `<p><b>${count[t]}${t === d.tiers && t > 1 ? ' or more' : ''}:</b> ${esc((t > 1 ? (parts.length ? 'all of that, plus ' : 'the same') : parts.length ? '' : 'nothing yet') + and(parts))}.</p>`;
  });
  return `<h3>What the homeowner gets</h3>${lines.join('')}${warn.map(w => `<div class="bu-warn">${esc(w)}</div>`).join('')}`;
}
function admBundlesHTML() {
  if (!BADM.loaded) admBundlesLoad();
  if (!BADM.draft)
    return `<div class="card"><div class="tip" id="badmMsg">${esc(BADM.msg || 'Loading…')}</div>${BADM.msg ? '<div><button class="btn" data-act="bureload">Try again</button></div>' : ''}</div>`;
  const d = BADM.draft,
    can = admCanEdit(),
    add = (act, label, more = '') =>
      can ? `<button type="button" class="btn" data-act="${act}" ${more}>${label}</button>` : '';
  const tierSub = t =>
    ['one added project', 'two added projects', 'three added projects', 'four added projects', 'five added projects'][
      t - 1
    ] + (t === d.tiers ? ', or more' : '');
  const tiers = Array.from({ length: d.tiers }, (_, i) => {
    const list = d.bonuses.filter(b => b.tier === i + 1);
    return `<div><div class="bu-tier"><b>Tier ${i + 1}</b><span class="tip">${tierSub(i + 1)}</span></div>${list.map(badmBonusHTML).join('') || '<div class="tip">No bonus yet.</div>'}</div>`;
  }).join('');
  const lastEmpty = d.tiers > 1 && !d.bonuses.some(b => b.tier === d.tiers);
  return `<div class="co-wrap">${
    BADM.old
      ? '<div class="cue"><div><b>This computer has prices saved from before.</b> They are filled in below. Check them, then save them for the company.</div></div>'
      : `<div class="tip" id="badmStatus">${admBundlesStatus()}</div>`
  }
    <div class="card co-card"><h3>Projects that can be bundled</h3>
      <div class="tip">What they called about is the base job. Each project added to it moves them up a tier. Only projects the health check supports are suggested.</div>
      <div>${d.projects.map(badmProjectHTML).join('')}</div><div>${add('buaddproject', 'Add a project')}</div></div>
    <div class="card co-card"><h3>Free bonuses</h3>
      <div class="tip">A bonus on its own is included. Two or more in the same choice: the homeowner picks one, and the app suggests the one the findings support best.</div>
      ${tiers}<div class="bu-acts">${add('buaddbonus', 'Add a bonus')}${d.tiers < Bundles.MAX.tiers ? add('butier', 'Add a tier', 'data-d="1"') : ''}${lastEmpty ? add('butier', `Remove tier ${d.tiers}`, 'data-d="-1"') : ''}</div></div>
    <div class="card co-card bu-preview" id="badmPreview">${badmPreviewHTML()}</div>
    <div class="card co-card"><h3>The estimate</h3><div class="co-grid">
      ${badmInput('days', 'Good for (days)', d.days, { num: true, step: 1 })}${badmInput('finance.months', 'Months to pay', d.finance.months, { num: true, step: 1 })}
      ${badmInput('finance.apr', 'APR (%)', d.finance.apr, { num: true })}${badmInput('finance.label', 'Payment terms they see', d.finance.label)}</div></div>
    <div class="card co-card"><h3>Rebates</h3><div class="tip">Reps pick from this list on the estimate and can change the amount for that home.</div>
      <div>${d.rebates
        .map(
          (r, i) =>
            `<div class="bu-reb">${badmInput(`rebates.${i}.name`, 'Rebate', r.name)}${badmInput(`rebates.${i}.amount`, 'Usual amount ($)', r.amount, { num: true })}${badmSelect(`rebates.${i}.how`, 'How it is paid', r.how, BADM_HOW)}${can ? `<button type="button" class="btn ghost danger" data-act="buremove" data-kind="rebates" data-id="${r.id}" aria-label="Remove ${esc(r.name)}">Remove</button>` : ''}</div>`
        )
        .join('')}</div><div>${add('buaddrebate', 'Add a rebate')}</div>
      <div class="tip"><b>Comes off before payment:</b> the utility pays your company. It lowers what they pay and the monthly payment.<br><b>Comes back to them as a check:</b> they pay the full amount. The estimate shows the check separately, with their cost after it.</div></div>
    <div class="card co-card"><h3>Heat load conditions</h3><div class="tip">Used to size each system. Set them for your area.</div><div class="co-grid three">
      ${badmInput('design.outdoor', 'Outdoor design temp (°F)', d.design.outdoor, { num: true })}${badmInput('design.indoor', 'Indoor temp (°F)', d.design.indoor, { num: true })}${badmInput('design.attic', 'Attic temp, design day (°F)', d.design.attic, { num: true })}${badmInput('design.ductAttic', 'Duct gain, ducts in attic (%)', d.design.ductAttic, { num: true })}${badmInput('design.ductOther', 'Duct gain, ducts inside (%)', d.design.ductOther, { num: true })}</div></div>
    ${BADM.msg ? `<div class="tip" id="badmMsg" role="status">${esc(BADM.msg)}</div>` : ''}
    <div class="co-foot">${
      can
        ? `<span class="pill warn" id="badmDirty" ${BADM.dirty ? '' : 'hidden'}>Unsaved changes</span>${BADM.remote[ADM.scope] || BADM.old ? '<button class="btn ghost" data-act="bureset">Restore standard setup</button>' : ''}<button class="btn primary" data-act="busave" ${BADM.busy || !(BADM.dirty || BADM.old) ? 'disabled' : ''}>${ADM.scope === 'platform' ? 'Save for every company' : 'Save for the company'}</button>`
        : '<span class="tip">Read only: managers and admins make changes.</span>'
    }</div></div>`;
}

/* ---------- changes ---------- */
// typing changes the draft without redrawing (keeps the cursor); a pick list or a checkbox redraws, since rows depend on it
function badmChange(e) {
  const el = e.target.closest && e.target.closest('[data-bu]');
  if (!el || !BADM.draft) return;
  const redraw = el.tagName === 'SELECT' || el.type === 'checkbox';
  if (redraw !== (e.type === 'change')) return;
  const path = el.dataset.bu.split(/[.|]/),
    size = el.dataset.bu.startsWith('sys|');
  const key = size ? el.dataset.bu.slice(4) : path.pop();
  const at = size ? BADM.draft.sys : path.reduce((o, k) => o[k], BADM.draft);
  if (el.type === 'checkbox') at[key] = el.checked;
  else if (el.type === 'number') at[key] = el.value.trim() === '' ? null : +el.value;
  else at[key] = key === 'tier' ? +el.value : el.value;
  badmTouched();
  if (redraw) return renderAdmin();
  const preview = document.getElementById('badmPreview');
  if (preview) preview.innerHTML = badmPreviewHTML();
}
function badmTouched() {
  BADM.dirty = true;
  const save = document.querySelector('[data-act=busave]'),
    pill = document.getElementById('badmDirty');
  if (save) save.disabled = false;
  if (pill) pill.hidden = false;
}
document.addEventListener('input', badmChange);
document.addEventListener('change', badmChange);
const badmId = p => p + '_' + Math.random().toString(36).slice(2, 10);
function badmAdd(kind, row, most) {
  const l = BADM.draft[kind];
  if (l.length >= most) return toast(`That is the most this list can hold (${most})`);
  l.push(row);
  if (kind !== 'rebates') BADM.edit = row.id;
  badmTouched();
  renderAdmin();
}
Object.assign(ACT, {
  buedit: b => {
    BADM.edit = b.dataset.id;
    renderAdmin();
  },
  bumove: b => {
    const l = BADM.draft[b.dataset.kind],
      i = l.findIndex(x => x.id === b.dataset.id),
      step = +b.dataset.d;
    // a bonus moves within its tier
    let j = i + step;
    while (l[j] && l[j].tier !== l[i].tier) j += step;
    if (!l[j]) return;
    [l[i], l[j]] = [l[j], l[i]];
    badmTouched();
    renderAdmin();
  },
  buon: b => {
    const x = BADM.draft[b.dataset.kind].find(y => y.id === b.dataset.id);
    x.on = !x.on;
    badmTouched();
    renderAdmin();
  },
  buremove: b => {
    const d = BADM.draft,
      { kind, id } = b.dataset;
    d[kind] = d[kind].filter(x => x.id !== id);
    if (kind === 'projects') d.bonuses.forEach(x => x.project === id && (x.project = ''));
    BADM.edit = '';
    badmTouched();
    renderAdmin();
  },
  buaddproject: () =>
    badmAdd(
      'projects',
      {
        id: badmId('p'),
        name: 'New project',
        trade: 'hvac',
        price: 'flat',
        amount: 0,
        finding: 'always',
        base: false,
        counts: true,
        giveaway: false,
        on: true,
      },
      Bundles.MAX.projects
    ),
  buaddbonus: () =>
    badmAdd(
      'bonuses',
      {
        id: badmId('b'),
        name: 'New bonus',
        type: 'service',
        value: 0,
        tier: BADM.draft.tiers,
        group: '',
        finding: 'always',
        per: 'once',
        project: '',
        on: true,
      },
      Bundles.MAX.bonuses
    ),
  buaddrebate: () =>
    badmAdd('rebates', { id: badmId('r'), name: 'New rebate', amount: 0, how: 'check' }, Bundles.MAX.rebates),
  butier: b => {
    BADM.draft.tiers += +b.dataset.d;
    badmTouched();
    renderAdmin();
  },
  busize: () => {
    const v = +(document.getElementById('buNewSize') || {}).value;
    if (!(v >= 1 && v <= 10) || v * 4 !== Math.round(v * 4)) return toast('Enter a size from 1 to 10 tons');
    if (String(v) in BADM.draft.sys) return toast('That size is already in the list');
    BADM.draft.sys[String(v)] = 0;
    badmTouched();
    renderAdmin();
  },
  busave: () => admBundlesSave(false),
  bureset: () => {
    if (
      window.confirm(
        ADM.scope === 'platform'
          ? 'Restore the standard setup for every company without its own?'
          : `Restore the standard setup? Your company's projects, prices and bonuses are removed${signedIn() ? ', and reps quote on site until you set prices again' : ''}.`
      )
    )
      admBundlesSave(true);
  },
  bureload: () => {
    BADM.msg = '';
    admBundlesLoad();
    renderAdmin();
  },
});
