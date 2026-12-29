/* Leader console: process builder, live monitor, call insights. */
/* ---------------- process templates (library) ----------------
   LIB = {list:[process...], active:{tech:id, sales:id}, editing:id}. B = the template open in the builder.
   P (core.js) stays the process the console's own demo visit runs: the active template of the demo track. */
let LIB = null,
  B = null;
const TRACKS = TRACK_DEFS; // js/tenancy.js: tech, sales, csr, outbound
function tplById(id) {
  return LIB.list.find(t => t.id === id);
}
function tplActive(tr) {
  return tplById(LIB.active[tr]) || LIB.list.find(t => trackOf(t) === tr) || seedFor(tr);
}
function libSave() {
  Services.templates.save(LIB);
  if (window.DRAFTS) DRAFTS.changed(); // signed in: also saved for the company a moment later (js/drafts.js)
}
function bsave() {
  B.editedAt = Date.now();
  libSave();
}
function bStep(id) {
  return B.steps.find(s => s.id === id);
}
function bField(fid) {
  for (const s of B.steps) for (const f of s.fields) if (f.id === fid) return { s, f };
  return null;
}
function bTrig(tid) {
  for (const s of B.steps) for (const t of s.triggers || []) if (t.id === tid) return { s, t };
  return null;
}
/** The built-in templates that came after the first one of each track, by id. */
const ADDED_BUILTINS = {
  [EXPERT_ID]: expertSeed,
  [VISIT_IDS.tech]: () => visitSeed('tech'),
  [VISIT_IDS.sales]: () => visitSeed('sales'),
};
function libInit() {
  let lib = Services.templates.load();
  if (!lib || !Array.isArray(lib.list) || !lib.list.length) {
    const d = Services.process.loadDraft();
    const tune =
      d && Array.isArray(d.steps) ? Object.assign(d, { id: 'tpl_tune', track: 'tech', builtin: true }) : seed();
    const pub = Services.process.currentPublished('tech');
    if (pub && pub.publishedAt && d) tune.publishedAt = pub.publishedAt;
    lib = {
      list: [tune, salesSeed(), csrSeed(), outboundSeed()],
      seen: [],
      active: { tech: 'tpl_tune', sales: 'tpl_sales', csr: 'tpl_csr', outbound: 'tpl_outbound' },
      editing: 'tpl_tune',
    };
  }
  // a built-in template added after this library was made shows up once; deleting it keeps it gone
  lib.seen = Array.isArray(lib.seen) ? lib.seen : [];
  for (const [id, make] of Object.entries(ADDED_BUILTINS)) {
    if (lib.seen.includes(id)) continue;
    if (!lib.list.some(t => t.id === id)) lib.list.push(make());
    lib.seen.push(id);
  }
  lib.list.forEach(t => {
    t.id = t.id || nid('tpl');
    t.track = trackOf(t);
    t.version = t.version || 1;
    t.steps.forEach(s => {
      s.fields = s.fields || [];
    });
  });
  lib.active = lib.active || {};
  for (const tr of TRACK_IDS)
    if (!lib.list.some(t => t.id === lib.active[tr])) {
      const f = lib.list.find(t => t.track === tr) || (lib.list.push(seedFor(tr)), lib.list[lib.list.length - 1]);
      lib.active[tr] = f.id;
    }
  LIB = lib;
  B = tplById(lib.editing) || lib.list[0];
  LIB.editing = B.id;
  libSave();
}
/** The built-in a template came from: by its id, else its track's first one. */
function builtinSeed(t) {
  return t && ADDED_BUILTINS[t.id] ? ADDED_BUILTINS[t.id]() : seedFor(trackOf(t));
}
function tplState(t) {
  const live = LIB.active[t.track] === t.id;
  const dirty = t.publishedAt && t.editedAt && t.editedAt > Date.parse(t.publishedAt);
  return live
    ? t.publishedAt
      ? dirty
        ? ['warn', 'On phones · unpublished edits']
        : ['pass', 'Live on phones']
      : ['info', 'Active · built-in on phones']
    : null;
}
/** The steps the iPad counts: the tune-up inside The Whole-Home Visit's step 6 is part of that step. */
const mainSteps = t => t.steps.filter(s => !s.sub);
const stepNo = s => (s.sub ? '·' : String(mainSteps(B).indexOf(s) + 1).padStart(2, '0'));
/** What the iPad draws by itself on a step. */
const SPECIAL_STEPS = {
  proposal: [
    'Builds options',
    'The app builds three options on this step from every failed check, using each item\'s "if failed, recommend" line and price.',
  ],
  findings: [
    'Shows findings',
    'The app shows every failed check with its photo and reading on this step, ordered safety first.',
  ],
  v_areas: [
    'Health check',
    'The app lists the areas of the home here, what they called about first. Heating and cooling technicians do the full tune-up; everyone else looks, photographs and writes it down. The checks for each area are in Admin › Home Health.',
  ],
  v_score: ['Ratings', 'The app shows the rating of every area that was checked.'],
  v_options: [
    'Three options',
    'The app builds three options from what they called about and what the health check supports, without prices. Set them up in Admin › Bundles and bonuses.',
  ],
  v_repair: [
    'Repair and turnover',
    'The app shows repairs in the person’s own trade and helps them turn over anything bigger. It never shows a replacement price.',
  ],
  v_close: [
    'Estimate',
    'The app shows the estimate for the options they kept, once both check-in questions are a yes. The table close is here, for salespeople only.',
  ],
  v_fix: [
    'Repair price',
    'The app shows the price of the repair once both check-in questions are a yes. It never shows a replacement price.',
  ],
};
function templatesHTML() {
  const col =
    tr => `<div class="tpl-col"><div class="tpl-colh"><b>${TRACKS[tr].name}</b><span class="muted">${TRACKS[tr].sub}</span></div>
    <div class="tpl-list">${LIB.list
      .filter(t => t.track === tr)
      .map(t => {
        const st = tplState(t);
        return `<div class="tpl ${t.id === B.id ? 'cur' : ''}">
      <button class="tpl-main" data-act="tedit" data-id="${t.id}"><b>${esc(t.name)}</b><small>v${t.version} · ${mainSteps(t).length} steps · ${t.steps.reduce((n, x) => n + x.fields.length, 0)} items${t.steps.some(x => (x.triggers || []).length) ? ` · ${t.steps.reduce((n, x) => n + (x.triggers || []).length, 0)} live triggers` : ''}${window.DRAFTS && DRAFTS.byText(t) ? ` · ${esc(DRAFTS.byText(t))}` : ''}</small></button>
      <span class="tpl-side">${st ? `<span class="pill ${st[0]}">${st[1]}</span>` : `<button class="btn small" data-act="tuse" data-id="${t.id}" title="Make this the ${TRACKS[tr].name.toLowerCase()}' process on every phone">Use on phones</button>`}${t.id === B.id ? '<span class="pill plain">Editing</span>' : ''}</span></div>`;
      })
      .join('')}</div>
    <button class="btn small ghost" data-act="tnew" data-tr="${tr}">+ New ${esc(TRACKS[tr].person)} template</button></div>`;
  return `<div class="card tplcard">
    <div class="edhead"><div><span class="eyebrow">Process templates</span><h3>Save processes as templates and switch the one your pod runs</h3>
      <div class="tip">Your company runs all of these at once: each role (technicians, sales consultants, CSRs, call center agents) has one active template per team. "Use on phones" switches it for everyone in that role on the live link; anyone mid-visit gets it on their next visit.</div></div></div>
    <div class="tpl-cols">${TRACK_IDS.map(col).join('')}</div>
    <div class="tpl-edit"><label class="lbl" style="flex:1;min-width:220px"><span>Template name</span><input class="input" id="tplName" value="${esc(B.name)}"></label>
      <button class="btn small" data-act="tdup">Save a copy as a new template</button>
      ${B.builtin ? `<button class="btn small ghost" data-act="reset">Restore built-in version</button>` : ''}
      <button class="btn small ghost danger" data-act="tdel" ${LIB.active[B.track] === B.id ? 'disabled title="Switch the phones to another template first"' : ''}>Delete template</button></div>
    ${window.DRAFTS ? DRAFTS.lineHTML() : ''}
    ${B.builtin && (B.rev || 1) < (builtinSeed(B).rev || 1) ? `<div class="tip" id="builtinNewer" style="margin-top:8px">A newer built-in version of this template is available${builtinSeed(B).whatsNew ? ` (${esc(builtinSeed(B).whatsNew)})` : ''}. Press "Restore built-in version" to pick it up, then publish. Your own edits to this template are replaced.</div>` : ''}
  </div>`;
}
/* Question coach on this step (upgrade 28): on or off, and which kind of questions it picks. Saved on the step as qe {on, stage}
   and published with the process; built-in steps have defaults until a leader changes them. */
function qeBuilderHTML(s, who) {
  if (!window.QEUI) return '';
  const c = QEUI.conf(s, B.track),
    stages = [
      'frame',
      'uncover',
      'outcome',
      'qualify',
      'summary',
      'inspect',
      'reframe',
      'present',
      'commit',
      'turnover',
      'followup',
    ];
  return `<div class="card" id="qeBuild" style="display:grid;gap:10px"><div class="edhead"><div><h3>Question coach <span class="pill ai">Shown in app</span></h3>
    <div class="tip">One next question at a time on this step, built from what the homeowner just said and shaped to the buyer type. The ${esc(who)} can hide it with one tap.</div></div>
    <button class="btn small ${c.on ? '' : 'primary'}" data-act="qebon">${c.on ? 'Turn off' : 'Turn on'}</button></div>
    ${c.on ? `<div class="lbl"><span>Questions it picks on this step</span><div class="chips" role="radiogroup" aria-label="Question coach stage">${stages.map(k => `<button type="button" role="radio" aria-checked="${c.stage === k}" class="${c.stage === k ? 'on' : ''}" data-act="qebstage" data-k="${k}">${esc(QE_STAGE_LABEL[k])}</button>`).join('')}</div></div>${qeMustBuilderHTML(s, c)}` : '<div class="tip">Off on this step.</div>'}
  </div>`;
}
/* Discovery in the Expert template: the must-asks that are always on, and the switch for the whole-home ones (off by
   default). Saved on the step as qe.wholeHome. */
function qeMustBuilderHTML(s, c) {
  if (s.questionSet !== 'expert.discovery' || c.stage !== 'uncover') return '';
  const always = ['System experience', 'Comfort', 'Dust', 'Power bills', 'Household'],
    extra = Questions.QE_WHOLE_HOME.map(x => x[1]),
    on = !!(s.qe && s.qe.wholeHome);
  const list = (label, items, cls) =>
    `<ul class="qeb-must ${cls}" aria-label="${label}">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return `<div class="lbl"><span>Must-asks, always on</span>${list('Must-asks, always on', always, '')}</div>
    <div class="qeb-whole" id="qeWhole"><div class="edhead"><div><b>Whole-home must-asks</b>
      <div class="tip">Also ask about noise, hot water, water quality and electrical. Turn this on if your company works on more than heating and cooling.</div></div>
      <button class="btn small ${on ? 'primary' : ''}" data-act="qebwhole" aria-pressed="${on}" aria-label="Whole-home must-asks">${on ? 'On' : 'Off'}</button></div>
      ${on ? `${list('Whole-home must-asks', extra, 'on')}<div class="tip">Asked after the five above. The rep’s count becomes “Must-asks 4 of 9”.</div>` : ''}</div>`;
}
/* Step guidance (Expert in the Room, PR 4): which of the three questions the step builds, why it exists and why it
   works, key lines with placeholders, the check-in, watch-outs and what the app records. Optional on every template;
   the phone shows key lines under the next question and folds the rest into "Why this step works". */
function guidanceBuilderHTML(s, who) {
  if (!window.GUIDE || s.special === 'hh') return '';
  const has = GUIDE.hasWhy(s) || GUIDE.list(s.keyLines).length || (s.earns || []).length || !!s.part;
  if (!has && V.gOpen !== s.id)
    return `<div class="card" id="guideBuild"><div class="edhead"><div><h3>Step guidance</h3><div class="tip">Optional: key lines, why the step works and what a yes looks like, shown to the ${esc(who)} on this step.</div></div>
      <button class="btn small" data-act="gopen">Add step guidance</button></div></div>`;
  const qs = GUIDE.questions(B),
    earns = s.earns || [],
    c = s.checkIn || {},
    kl = Array.isArray(s.keyLines) ? s.keyLines : [],
    tk = GUIDE.tokens(),
    parts = typeof EXPERT_PARTS !== 'undefined' ? EXPERT_PARTS : [];
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  const line = (
    t,
    i
  ) => `<div class="g-line"><span class="g-num">${i + 1}</span><input class="input" id="gkl-${i}" data-gkl="${i}" value="${esc(t)}" aria-label="Key line ${i + 1}">
    <button class="btn small ghost danger" data-act="gkldel" data-i="${i}" aria-label="Remove key line ${i + 1}">✕</button></div>`;
  return `<div class="card" id="guideBuild" style="display:grid;gap:14px">
    <div class="edhead"><div><h3>Step guidance <span class="pill ai">Shown in app</span></h3>
      <div class="tip">The ${esc(who)} sees key lines under the next question, and “Why this step works” folded at the bottom of the step.</div></div></div>
    <div class="grid2" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr);align-items:end">
      <label class="lbl"><span>Part</span><select class="select" id="g-part" data-g="part">${opt('', 'None', s.part || '')}${parts.map(p => opt(p, p, s.part || '')).join('')}</select></label>
      <div class="lbl"><span>Builds</span><div class="chips" role="group" aria-label="Which of the three questions this step builds">${qs.map(q => `<button type="button" aria-pressed="${earns.includes(q.id)}" class="${earns.includes(q.id) ? 'on' : ''}" data-act="gearn" data-q="${esc(q.id)}">${esc(q.short || q.text)}</button>`).join('')}</div></div></div>
    <div class="grid2">
      <label class="lbl"><span>Purpose: why the step exists</span><textarea class="textarea" id="g-purpose" data-g="purpose" rows="4">${esc(s.purpose || '')}</textarea></label>
      <label class="lbl"><span>Why it works</span><textarea class="textarea" id="g-psychology" data-g="psychology" rows="4">${esc(s.psychology || '')}</textarea></label></div>
    <div class="lbl"><span>Key lines</span>
      <div class="g-lines">${kl.map(line).join('') || '<div class="empty">No key lines yet.</div>'}</div>
      <div class="g-ins"><button class="btn small" data-act="gkladd">+ Add line</button>
        <label class="g-insl"><span>Insert their words</span><select class="select" id="gIns-words" data-gins="1"><option value="">Choose…</option>${tk.words.map(t => opt(t.key, t.label, '')).join('')}</select></label>
        <label class="g-insl"><span>Insert a company detail</span><select class="select" id="gIns-company" data-gins="1"><option value="">Choose…</option>${tk.company.map(t => opt(t.key, t.label, '')).join('')}</select></label></div>
      <div class="tip">Their words show in blue once the ${esc(who)} captures them; until then the line waits. Write “If they say “…”: …” for a reply to something the homeowner says.${B.visit ? ' Start a line with “If they said yes to the health check:” to hold it until they do.' : ''}</div></div>
    <div class="lbl"><span>Check-in: what a yes to each question looks like on this step</span>
      ${qs.map(q => `<label class="g-ci"><span>${esc(q.short || q.text)}</span><input class="input" id="gci-${esc(q.id)}" data-gci="${esc(q.id)}" value="${esc(c[q.id] || '')}"></label>`).join('')}</div>
    <div class="grid2">
      <label class="lbl"><span>Watch out for <small>One per line</small></span><textarea class="textarea" id="g-watch" data-gl="watchOuts" rows="4">${esc(GUIDE.toText(s.watchOuts))}</textarea></label>
      <label class="lbl"><span>What the app records <small>One per line</small></span><textarea class="textarea" id="g-captures" data-gl="captures" rows="4">${esc(GUIDE.toText(s.captures))}</textarea></label></div>
  </div>`;
}
/* Finish line (PR 5): what "finished" means for this step. On, Next asks the rep to finish or give a reason.
   On by default for every step of The Expert in the Room; off on other templates until a leader turns it on. */
function exitBuilderHTML(s, who) {
  if (!window.EXIT || s.special === 'hh') return '';
  const e = s.exit || {},
    on = exitShownOn(s);
  const head = `<div class="edhead"><div><h3>Finish line <span class="pill ai">Shown in app</span></h3>
    <div class="tip">When it is on, Next asks the ${esc(who)} to finish the step or give a reason for moving on. Managers see the reasons in the visit review.</div></div>
    <button class="btn small ${on ? 'primary' : ''}" data-act="xon" aria-pressed="${on}">${on ? 'On' : 'Off'}</button></div>`;
  if (!on) return `<div class="card" id="exitBuild">${head}</div>`;
  const kind = f => (f.type === 'task' ? 'done' : 'filled');
  const checked = f =>
    (f.type === 'task' ? e.done || [] : e.filled || []).includes(f.id) ||
    Object.prototype.hasOwnProperty.call(e.equals || {}, f.id);
  const items = s.fields;
  const row = f => {
    const pickSel =
      f.type === 'pick' && checked(f)
        ? `<select class="select x-eq" id="xeq-${f.id}" data-xeq="${f.id}" aria-label="${esc(f.label)} must be"><option value="">is any answer</option>${(f.options || []).map(o => `<option value="${esc(o)}" ${(e.equals || {})[f.id] === o ? 'selected' : ''}>is “${esc(o)}”</option>`).join('')}</select>`
        : `<span class="x-kind">${kind(f) === 'done' ? 'done' : 'filled in'}</span>`;
    return `<div class="x-row"><label><input type="checkbox" id="xf-${f.id}" data-xf="${f.id}" ${checked(f) ? 'checked' : ''}> <span>${esc(f.label)}</span></label>${pickSel}</div>`;
  };
  const idx = B.steps.indexOf(s),
    earlier = B.steps.slice(0, idx).filter(x => !x.sub);
  const sbRows = Object.entries(e.equals || {}).flatMap(([fid, want]) => {
    const f = s.fields.find(x => x.id === fid);
    return f
      ? (f.options || [])
          .filter(o => o !== want)
          .map(
            o =>
              `<span>“${esc(o)}”</span><select class="select" id="xsb-${f.id}-${(f.options || []).indexOf(o)}" data-xsb="${f.id}" data-o="${esc(o)}"><option value="">Stays on this step</option>${earlier.map(x => `<option value="${esc(x.id)}" ${((e.sendBack || {})[f.id] || {})[o] === x.id ? 'selected' : ''}>${stepNo(x)} ${esc(x.title)}</option>`).join('')}</select>`
          )
      : [];
  });
  return `<div class="card" id="exitBuild" style="display:grid;gap:14px">${head}
    <label class="lbl"><span>What “finished” means</span><input class="input" id="x-text" data-x="text" value="${esc(e.text || '')}" placeholder="e.g. At least two reasons captured in their words."></label>
    ${String(e.text || '').trim() ? '' : '<div class="tip">Write what finished means, or the finish line stays off on the phones.</div>'}
    <div class="lbl"><span>The app checks</span>${items.map(row).join('') || '<div class="empty">Add checklist items or questions first.</div>'}</div>
    ${sbRows.length ? `<div class="lbl"><span>Where another answer sends the ${esc(who)}</span><div class="x-sb">${sbRows.join('')}</div></div>` : ''}
  </div>`;
}
/* On in the builder: on for the phones, or just turned on and still waiting for its text. */
function exitShownOn(s) {
  const e = s.exit || {};
  return EXIT.isOn(s) || (e.on === true && !String(e.text || '').trim());
}
/* The step's finish line, made if it has none yet. */
function bExit(s) {
  if (!s.exit) s.exit = { on: true, text: '', done: [], filled: [], equals: {} };
  return s.exit;
}
function renderBuilder() {
  if (window.DRAFTS) DRAFTS.pull(); // the company's latest drafts, at most once a minute
  const s = bStep(V.sel) || B.steps[0];
  V.sel = s.id;
  const sales = isConv(B.track);
  const who = TRACKS[B.track].person,
    whos = TRACKS[B.track].people;
  const list = B.steps
    .map(
      x => `<li><button data-act="sel" data-sid="${x.id}" aria-current="${x.id === s.id}">
    <span class="num">${stepNo(x)}</span>
    <span style="min-width:0"><span class="t" id="lt-${x.id}">${esc(x.title)}</span>
    <span class="meta">${x.on === false ? '<span class="pill plain">Off</span>' : ''}${x.special === 'hh' ? '<span class="pill warn">Home Health</span>' : `<span>${x.fields.length} item${x.fields.length === 1 ? '' : 's'}</span>`}${(x.triggers || []).length ? `<span class="pill ai">${x.triggers.length} trigger${x.triggers.length > 1 ? 's' : ''}</span>` : ''}${x.cond && x.cond.length ? '<span class="pill warn">Conditional</span>' : ''}${SPECIAL_STEPS[x.special] ? `<span class="pill ai">${SPECIAL_STEPS[x.special][0]}</span>` : ''}${x.sub ? '<span class="pill plain">Part of step 6</span>' : ''}</span></span></button></li>`
    )
    .join('');
  const condOn = !!(s.cond && s.cond.length);
  const fields = s.fields.map((f, i) => fieldRow(s, f, i)).join('');
  const trigs = (s.triggers || []).map((t, i) => trigRow(s, t, i)).join('');
  const nextV = B.version + 1;
  $('#app').innerHTML =
    templatesHTML() +
    `<div class="builder">
   <aside class="rail">
    <div class="rail-head"><span class="eyebrow">${TRACKS[B.track].name} · ${TRACKS[B.track].sub}</span><h2>${esc(B.name)}</h2>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="pill info">Version ${B.version}</span><span class="pill plain">${mainSteps(B).length} steps · ${B.steps.reduce((t, x) => t + x.fields.length, 0)} items</span></div></div>
    <ol class="steplist">${list}</ol>
    <div class="rail-foot"><button class="btn small" data-act="addstep">+ Add step</button>${typeof buyerBuilderButton === 'function' ? buyerBuilderButton(B.steps) : ''}${window.HH ? HH.libraryHTML(B.steps) : ''}</div>
   </aside>
   <section class="editor">
    ${pubChecksHTML()}
    <div class="card" style="display:grid;gap:14px">
      <div class="edhead"><div><span class="eyebrow">${s.sub ? 'Part of step 6, the full tune-up' : `Step ${mainSteps(B).indexOf(s) + 1} of ${mainSteps(B).length}`}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn small" data-act="mvstep" data-d="-1" ${B.steps.indexOf(s) === 0 ? 'disabled' : ''}>Move up</button>
          <button class="btn small" data-act="mvstep" data-d="1" ${B.steps.indexOf(s) === B.steps.length - 1 ? 'disabled' : ''}>Move down</button>
          <button class="btn small ${s.on === false ? 'primary' : ''}" data-hh="onoff" title="Switched-off steps are skipped in the field app">${s.on === false ? 'Turn step on' : 'Turn step off'}</button>
          <button class="btn small danger" data-act="delstep">Delete</button>
          ${CONFIG.FIELD_APP_URL ? `<a class="btn small" href="${esc(CONFIG.FIELD_APP_URL)}" target="_blank" rel="noopener">Open field app ↗</a>` : ''}</div></div>
      ${typeof buyerBuilderNote === 'function' ? buyerBuilderNote(s) : ''}
      <div class="grid2" style="grid-template-columns:minmax(0,3fr) minmax(0,1fr)">
        <label class="lbl"><span>Step name</span><input class="input" id="st-title" data-b="title" value="${esc(s.title)}" style="font-size:var(--fs-xl);font-weight:600"></label>
        <label class="lbl"><span>Time guide</span><input class="input" id="st-time" data-b="time" value="${esc(s.time || '')}" placeholder="e.g. 10–15 min"></label></div>
      <div class="grid2">
        <label class="lbl"><span>What must be accomplished</span><textarea class="textarea" id="st-goal" data-b="goal" rows="3">${esc(s.goal)}</textarea></label>
        <label class="lbl"><span>Coach tip for the ${who} <span class="pill ai">Shown in app</span></span><textarea class="textarea" id="st-coach" data-b="coach" rows="3">${esc(s.coach)}</textarea></label>
      </div>
      ${
        sales
          ? ''
          : `<div class="lbl"><span>When does this step show?</span>
        <div class="cond">
          <label><input type="radio" name="condmode" id="cm-always" data-act="condmode" data-m="always" ${condOn ? '' : 'checked'}> Always</label>
          <label><input type="radio" name="condmode" id="cm-only" data-act="condmode" data-m="only" ${condOn ? 'checked' : ''}> Only when System type is:</label>
        </div>
        ${condOn ? `<div class="cond" style="padding-left:22px">${SYS.map((o, i) => `<label><input type="checkbox" id="cs-${i}" data-act="condsys" data-o="${esc(o)}" ${s.cond.includes(o) ? 'checked' : ''}> ${esc(o)}</label>`).join('')}</div>` : ''}
      </div>`
      }
      ${s.on === false ? '<div class="banner fail">This step is off. The field app skips it until you turn it on and publish.</div>' : ''}
      ${SPECIAL_STEPS[s.special] ? `<div class="banner ai">${SPECIAL_STEPS[s.special][1]}</div>` : ''}
    </div>
    ${qeBuilderHTML(s, who)}
    ${guidanceBuilderHTML(s, who)}
    ${exitBuilderHTML(s, who)}
    ${s.special === 'hh' && window.HH ? HH.builderHTML(s) : ''}
    ${s.special === 'proposal' ? pricebookHTML(B) : s.special === 'v_fix' ? pricebookHTML(B, true) : ''}
    <div class="card" style="display:${s.special === 'hh' ? 'none' : 'grid'};gap:12px">
      <div class="edhead"><div><h3>${sales ? who.charAt(0).toUpperCase() + who.slice(1) + ' checklist and info to capture' : 'Info to capture'}</h3><div class="tip">Each item becomes a ${sales ? 'checklist tick or question' : 'question'} in the app and a value sent to ServiceTitan. Required items that are left open raise a missed-step alert.</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${(sales ? ['task', 'pick', 'text', 'longtext', 'photo'] : ['check', 'reading', 'task', 'pick', 'text', 'photo']).map(t => `<button class="btn small" data-act="addfield" data-t="${t}">+ ${TYPES[t]}</button>`).join('')}</div></div>
      <div>${fields || '<div class="empty">No items yet. Add a checklist item, check, reading, pick list, text or photo.</div>'}</div>
    </div>
    <div class="card" style="display:grid;gap:12px">
      <div class="edhead"><div><h3>Live coach triggers <span class="pill ai">Console</span></h3><div class="tip">Rules the console runs on the live transcript during this step. When one fires, the prompt appears on the live monitor and goes to the ${who}'s phone. Phone transcription has no speaker labels yet, so "Rep" and "Homeowner" rules match anyone's words and talk ratio needs the demo or labeled audio.</div></div>
        <button class="btn small" data-act="addtrig">+ Add trigger</button></div>
      <div>${trigs || '<div class="empty">No triggers on this step.</div>'}</div>
    </div>
    <div class="card howto">
      <h3>Publishing</h3>
      <ol><li>Edits save to this template in this browser as you type.</li>
      <li>Publishing makes a new numbered version and makes this template the ${esc(TRACKS[B.track].name.toLowerCase())}' process on every phone. Close rate and adherence are compared before and after each version.</li>
      <li>Rules marked "always escalate" (discounts over authority, safety, financing) cannot be turned off here.</li>
      <li>If the live link is offline, Publish downloads <span class="mono">${Services.process.fileFor(B.track)}</span>. Put it in the field app folder and redeploy, or send it to ${whos} to import under Settings.</li></ol>
      <div><button class="btn primary" data-act="publish" title="Sends this template to every phone on the live link">Publish version ${nextV} to ${whos}' phones</button> <button class="btn" data-act="exportproc">Download template</button> <label class="btn" for="procImport" style="cursor:pointer">Import file as a template</label><input class="filehide" type="file" id="procImport" accept=".json,application/json"></div>
    </div>
   </section></div>`;
}
function trigRow(s, t, i) {
  const open = V.topen === t.id;
  const csv = a => esc((a || []).join(', '));
  const sel = (key, opts, val) =>
    `<select class="select" id="tg${key}-${t.id}" data-tb="${key}" data-tid="${t.id}">${Object.keys(opts)
      .map(k => `<option value="${k}" ${val === k ? 'selected' : ''}>${esc(opts[k])}</option>`)
      .join('')}</select>`;
  let detail = '';
  if (open) {
    const items = s.fields.filter(f => f.type === 'task' || f.required);
    detail = `<div class="fr-detail">
      <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <label class="lbl"><span>Fires when</span>${sel('kind', TRIG_KINDS, t.kind)}</label>
        ${t.kind === 'phrase' ? `<label class="lbl"><span>Said by</span>${sel('who', TRIG_WHO, t.who)}</label><label class="lbl"><span>Listen</span>${sel('scope', TRIG_SCOPES, t.scope)}</label>` : ''}
        ${t.kind === 'talk' ? `<label class="lbl"><span>Rep talks more than (%)</span><input class="input mono" id="tgth-${t.id}" data-tb="threshold" data-tid="${t.id}" value="${t.threshold ?? 50}" inputmode="decimal"></label><label class="lbl"><span>After at least (words)</span><input class="input mono" id="tgmw-${t.id}" data-tb="minWords" data-tid="${t.id}" value="${t.minWords ?? 60}" inputmode="decimal"></label>` : ''}
        ${t.kind === 'monologue' ? `<label class="lbl"><span>Rep talks without a reply for at least (words)</span><input class="input mono" id="tgmw-${t.id}" data-tb="minWords" data-tid="${t.id}" value="${t.minWords ?? 120}" inputmode="decimal"></label>` : ''}
      </div>
      ${
        t.kind === 'phrase'
          ? `<label class="lbl"><span>Any of these words or phrases (comma separated)</span><input class="input" id="tgph-${t.id}" data-tb="phrases" data-tid="${t.id}" value="${csv(t.phrases)}"></label>
      <div class="grid2"><label class="lbl"><span>And also one of these in the same sentence (optional)</span><input class="input" id="tgal-${t.id}" data-tb="also" data-tid="${t.id}" value="${csv(t.also)}"></label>
        <label class="lbl"><span>But not if the sentence also has (optional)</span><input class="input" id="tgun-${t.id}" data-tb="unless" data-tid="${t.id}" value="${csv(t.unless)}"></label></div>
      <div class="grid2"><label class="lbl"><span>Only in the first N minutes (optional)</span><input class="input mono" id="tgwm-${t.id}" data-tb="withinMin" data-tid="${t.id}" value="${t.withinMin ?? ''}" inputmode="decimal"></label>
        <label class="req" style="align-self:end"><input type="checkbox" id="tgrp-${t.id}" data-tb="repeat" data-tid="${t.id}" ${t.repeat ? 'checked' : ''}> Fire again for each different phrase</label></div>`
          : ''
      }
      ${items.length ? `<div class="lbl"><span>${t.kind === 'leave' ? 'Fires when the rep moves on and these are not all done' : 'Stay quiet once these are all done'}</span><div class="cond">${items.map(f => `<label><input type="checkbox" id="tgud-${t.id}-${f.id}" data-tud="${f.id}" data-tid="${t.id}" ${(t.unlessDone || []).includes(f.id) ? 'checked' : ''}> ${esc(f.label)}</label>`).join('')}</div></div>` : ''}
      <div class="tip">Use {phrase} in the prompt to quote the words that set it off.</div>
    </div>`;
  }
  return `<div class="fieldrow trigrow ${t.on === false ? 'off' : ''}">
    <div class="fr-top" style="grid-template-columns:auto minmax(0,1fr) auto auto">
      <label class="req" title="On or off"><input type="checkbox" id="tgon-${t.id}" data-tb="on" data-tid="${t.id}" ${t.on === false ? '' : 'checked'}> On</label>
      <input class="input" id="tgl-${t.id}" data-tb="label" data-tid="${t.id}" value="${esc(t.label || '')}" aria-label="When this happens" placeholder="When this happens…">
      <span class="pill plain">${esc(TRIG_KINDS[t.kind] || t.kind)}</span>
      <div style="display:flex;gap:2px"><button class="btn small ghost" data-act="opentrig" data-tid="${t.id}">${open ? 'Close' : 'Details'}</button><button class="btn small ghost danger" data-act="deltrig" data-tid="${t.id}" aria-label="Delete trigger">✕</button></div>
    </div>
    <div style="padding:0 10px 10px"><label class="lbl"><span>Prompt for the ${TRACKS[B.track].person}</span><textarea class="textarea" id="tgp-${t.id}" data-tb="prompt" data-tid="${t.id}" rows="2">${esc(t.prompt || '')}</textarea></label></div>${detail}</div>`;
}
function fieldRow(s, f, i) {
  // answers The Whole-Home Visit's own screens and rules read: the wording can change, the choices can't
  const fixed = !!(f.own || f.auto || f.big),
    open = V.open === f.id && !fixed;
  const types = Object.keys(TYPES)
    .map(t => `<option value="${t}" ${t === f.type ? 'selected' : ''}>${TYPES[t]}</option>`)
    .join('');
  let detail = '';
  if (open) {
    const hasRange = f.type === 'check' || f.type === 'reading';
    detail = `<div class="fr-detail">
      <label class="lbl"><span>Instructions for the tech</span><input class="input" id="fh-${f.id}" data-fb="help" data-fid="${f.id}" value="${esc(f.help || '')}"></label>
      ${f.from === 'lead_sources' ? '<div class="tip">The choices are your lead sources, from Admin › Company details.</div>' : f.type === 'pick' || f.type === 'multi' ? `<label class="lbl"><span>Choices (comma separated)</span><input class="input" id="fo-${f.id}" data-fb="options" data-fid="${f.id}" value="${esc((f.options || []).join(', '))}"></label>` : ''}
      ${
        hasRange
          ? `<div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <label class="lbl"><span>Unit</span><input class="input mono" id="fu-${f.id}" data-fb="unit" data-fid="${f.id}" value="${esc(f.unit || '')}" placeholder="${f.type === 'check' ? 'none = no reading' : 'e.g. A'}"></label>
        <label class="lbl"><span>Pass if at least</span><input class="input mono" id="fmin-${f.id}" data-fb="min" data-fid="${f.id}" value="${f.min ?? ''}" inputmode="decimal"></label>
        <label class="lbl"><span>Pass if at most</span><input class="input mono" id="fmax-${f.id}" data-fb="max" data-fid="${f.id}" value="${f.max ?? ''}" inputmode="decimal"></label></div>`
          : ''
      }
      ${
        f.type === 'check'
          ? `<div class="grid2" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)">
        <label class="lbl"><span>If failed, recommend</span><input class="input" id="fr-${f.id}" data-fb="rec.item" data-fid="${f.id}" value="${esc(f.rec ? f.rec.item : '')}" placeholder="Repair: ${esc(f.label)}"></label>
        <label class="lbl"><span>Price (mock)</span><input class="input mono" id="frp-${f.id}" data-fb="rec.price" data-fid="${f.id}" value="${f.rec && f.rec.price != null ? f.rec.price : ''}" inputmode="decimal"></label>
        <label class="lbl"><span>Category</span><select class="select" id="frc-${f.id}" data-fb="rec.cat" data-fid="${f.id}">${['safety', 'repair', 'efficiency'].map(c => `<option value="${c}" ${((f.rec && f.rec.cat) || 'repair') === c ? 'selected' : ''}>${CATLABEL[c]}</option>`).join('')}</select></label></div>`
          : ''
      }
      <label class="lbl"><span>Saves to ServiceTitan as</span><input class="input" id="fst-${f.id}" data-fb="st" data-fid="${f.id}" value="${esc(f.st || '')}"></label>
    </div>`;
  }
  return `<div class="fieldrow">
    <div class="fr-top">
      <div class="movers"><button data-act="mvfield" data-fid="${f.id}" data-d="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>▲</button><button data-act="mvfield" data-fid="${f.id}" data-d="1" aria-label="Move down" ${i === s.fields.length - 1 ? 'disabled' : ''}>▼</button></div>
      <input class="input" id="fl-${f.id}" data-fb="label" data-fid="${f.id}" value="${esc(f.label)}" aria-label="Item name">
      ${fixed ? '<span class="pill plain">Built in</span>' : `<select class="select" id="ft-${f.id}" data-fb="type" data-fid="${f.id}" aria-label="Item type">${types}</select>`}
      <label class="req"><input type="checkbox" id="frq-${f.id}" data-fb="required" data-fid="${f.id}" ${f.required ? 'checked' : ''} ${fixed ? 'disabled' : ''}> Required</label>
      ${fixed ? '<span></span>' : `<div style="display:flex;gap:2px"><button class="btn small ghost" data-act="openfield" data-fid="${f.id}">${open ? 'Close' : 'Details'}</button><button class="btn small ghost danger" data-act="delfield" data-fid="${f.id}" aria-label="Delete item">✕</button></div>`}
    </div>${detail}</div>`;
}
function setPath(obj, path, val) {
  const p = path.split('.');
  if (p.length === 2) {
    obj[p[0]] = obj[p[0]] || { item: '', price: null, cat: 'repair' };
    obj[p[0]][p[1]] = val;
  } else obj[path] = val;
}
function parseFieldVal(key, el) {
  if (key === 'required') return el.checked;
  if (key === 'options')
    return el.value
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
  if (key === 'min' || key === 'max' || key === 'rec.price') {
    const v = el.value.trim();
    return v === '' || isNaN(+v) ? null : +v;
  }
  return el.value;
}

function useTemplate(t, label) {
  if (window.DRAFTS) DRAFTS.pause(); // publishing moves the company's revision on: no draft saves until we have it
  return Services.process
    .publish(t)
    .then(r => {
      if (r.process && r.process.publishedAt) t.publishedAt = r.process.publishedAt;
      LIB.active[t.track] = t.id;
      Services.templates.save(LIB);
      if (window.DRAFTS) DRAFTS.afterPublish(t.id);
      if (V.demoTrack === t.track || (!V.demoTrack && t.track === 'tech')) {
        if (F.screen !== 'step') P = t;
      }
      toast(
        r.delivered === 'phones'
          ? `${label}: "${t.name}" v${t.version} sent to every ${TRACKS[t.track].person} on the live link. Anyone mid-visit gets it next visit.`
          : r.delivered === 'file'
            ? `Live link is offline, so "${t.name}" v${t.version} was saved as ${Services.process.fileFor(t.track)}. Add it to the field app or send it to your team.`
            : `${label}: "${t.name}" v${t.version}.`
      );
      render();
    })
    .catch(e => {
      if (window.DRAFTS) DRAFTS.resume();
      toast('Publish failed: ' + e.message);
    });
}
function tplCopy(t, name) {
  const c = JSON.parse(JSON.stringify(t));
  c.id = nid('tpl');
  c.name = name;
  c.version = 1;
  c.builtin = false;
  delete c.publishedAt;
  delete c.editedAt;
  delete c.via;
  return c;
}
/* Insert a placeholder into the key line last edited (at the caret), or a new line if there is none. */
function gInsert(key) {
  const s = bStep(V.sel);
  if (!s || !key) return;
  if (!Array.isArray(s.keyLines)) s.keyLines = [];
  const tok = '{{' + key + '}}';
  const i = V.gkl && V.gkl.sid === s.id && s.keyLines[V.gkl.i] != null ? V.gkl.i : -1;
  let at;
  if (i < 0) {
    s.keyLines.push(tok);
    at = { i: s.keyLines.length - 1, pos: tok.length };
  } else {
    const t = s.keyLines[i],
      p = Math.min(V.gkl.pos == null ? t.length : V.gkl.pos, t.length);
    s.keyLines[i] = t.slice(0, p) + tok + t.slice(p);
    at = { i, pos: p + tok.length };
  }
  V.gkl = { sid: s.id, i: at.i, pos: at.pos };
  bsave();
  renderBuilder();
  const el = document.getElementById('gkl-' + at.i);
  if (el) {
    el.focus();
    el.setSelectionRange(at.pos, at.pos);
  }
}
Object.assign(ACT, {
  /* shared drafts (PR 6): someone else changed this template */
  dctheirs: () => DRAFTS.resolve('theirs'),
  dccopy: () => DRAFTS.resolve('copy'),
  dcmine: () => DRAFTS.resolve('mine'),
  /* finish line (PR 5) */
  xon: () => {
    const s = bStep(V.sel);
    if (!s) return;
    const wasOn = exitShownOn(s);
    bExit(s).on = !wasOn;
    bsave();
    renderBuilder();
  },
  /* step guidance (PR 4) */
  gopen: () => {
    V.gOpen = V.sel;
    renderBuilder();
  },
  gearn: a => {
    const s = bStep(V.sel);
    if (!s) return;
    const q = a.dataset.q,
      e = Array.isArray(s.earns) ? s.earns.slice() : [];
    s.earns = e.includes(q) ? e.filter(x => x !== q) : e.concat(q);
    bsave();
    renderBuilder();
  },
  gkladd: () => {
    const s = bStep(V.sel);
    if (!s) return;
    s.keyLines = (Array.isArray(s.keyLines) ? s.keyLines : []).concat('');
    V.gkl = { sid: s.id, i: s.keyLines.length - 1, pos: 0 };
    bsave();
    renderBuilder();
    const el = document.getElementById('gkl-' + (s.keyLines.length - 1));
    if (el) el.focus();
  },
  gkldel: a => {
    const s = bStep(V.sel);
    if (!s || !Array.isArray(s.keyLines)) return;
    s.keyLines.splice(+a.dataset.i, 1);
    V.gkl = null;
    bsave();
    renderBuilder();
  },
  /* templates */
  qebon: () => {
    const s = bStep(V.sel);
    if (!s) return;
    const c = QEUI.conf(s, B.track);
    s.qe = Object.assign({}, s.qe, { on: !c.on, stage: c.stage });
    bsave();
    renderBuilder();
  },
  qebstage: a => {
    const s = bStep(V.sel);
    if (!s) return;
    s.qe = Object.assign({}, s.qe, { on: true, stage: a.dataset.k });
    bsave();
    renderBuilder();
  },
  qebwhole: () => {
    const s = bStep(V.sel);
    if (!s) return;
    const c = QEUI.conf(s, B.track);
    s.qe = Object.assign({ on: c.on, stage: c.stage }, s.qe, { wholeHome: !(s.qe && s.qe.wholeHome) });
    bsave();
    renderBuilder();
  },
  tedit: a => {
    B = tplById(a.dataset.id);
    LIB.editing = B.id;
    libSave();
    V.sel = B.steps[0].id;
    V.open = null;
    V.topen = null;
    renderBuilder();
  },
  tuse: a => {
    const t = tplById(a.dataset.id);
    if (!t) return;
    if (t.publishedAt && t.editedAt && t.editedAt > Date.parse(t.publishedAt)) t.version++;
    useTemplate(t, 'Switched');
  },
  tnew: a => {
    const tr = a.dataset.tr;
    const t = {
      id: nid('tpl'),
      track: tr,
      name: 'New ' + TRACKS[tr].person + ' template',
      version: 1,
      steps: [
        {
          id: nid('s'),
          key: 'custom',
          title: 'First step',
          goal: 'Describe what must be accomplished here.',
          coach: '',
          fields: [],
          triggers: [],
        },
      ],
    };
    LIB.list.push(t);
    B = t;
    LIB.editing = t.id;
    libSave();
    V.sel = t.steps[0].id;
    renderBuilder();
    const el = $('#tplName');
    if (el) {
      el.focus();
      el.select();
    }
  },
  tdup: () => {
    const c = tplCopy(B, B.name + ' (copy)');
    LIB.list.splice(LIB.list.indexOf(B) + 1, 0, c);
    B = c;
    LIB.editing = c.id;
    libSave();
    V.sel = c.steps[0].id;
    renderBuilder();
    toast('Saved as a new template. Rename it above.');
    const el = $('#tplName');
    if (el) {
      el.focus();
      el.select();
    }
  },
  tdel: () => {
    if (LIB.active[B.track] === B.id) return toast('Switch the phones to another template first');
    const gone = B;
    LIB.list = LIB.list.filter(t => t !== gone);
    B = tplActive(gone.track);
    LIB.editing = B.id;
    libSave();
    V.sel = B.steps[0].id;
    renderBuilder();
    toast(`Deleted "${gone.name}"`);
  },
  /* builder */
  sel: a => {
    V.sel = a.dataset.sid;
    V.open = null;
    V.topen = null;
    renderBuilder();
  },
  addstep: () => {
    const s = {
      id: nid('s'),
      key: 'custom',
      title: 'New step',
      goal: 'Describe what must be accomplished here.',
      coach: '',
      fields: [],
      triggers: [],
    };
    const i = B.steps.indexOf(bStep(V.sel));
    B.steps.splice(i + 1, 0, s);
    V.sel = s.id;
    bsave();
    renderBuilder();
    const t = $('#st-title');
    if (t) {
      t.focus();
      t.select();
    }
  },
  delstep: () => {
    if (B.steps.length < 2) return toast('A process needs at least one step');
    const i = B.steps.indexOf(bStep(V.sel));
    const gone = B.steps.splice(i, 1)[0];
    V.sel = B.steps[Math.max(0, i - 1)].id;
    bsave();
    if (B === P && F.screen !== 'step') F = freshVisit();
    renderBuilder();
    toast(`Deleted "${gone.title}"`);
  },
  mvstep: a => {
    const i = B.steps.indexOf(bStep(V.sel)),
      j = i + +a.dataset.d;
    if (j < 0 || j >= B.steps.length) return;
    [B.steps[i], B.steps[j]] = [B.steps[j], B.steps[i]];
    bsave();
    renderBuilder();
  },
  condmode: a => {
    const s = bStep(V.sel);
    s.cond = a.dataset.m === 'only' ? (s.cond && s.cond.length ? s.cond : GAS.slice()) : null;
    bsave();
    renderBuilder();
  },
  condsys: a => {
    const s = bStep(V.sel);
    const o = a.dataset.o;
    s.cond = s.cond || [];
    if (a.checked) {
      if (!s.cond.includes(o)) s.cond.push(o);
    } else s.cond = s.cond.filter(x => x !== o);
    bsave();
    renderBuilder();
  },
  addfield: a => {
    const s = bStep(V.sel);
    const t = a.dataset.t;
    const f = {
      id: nid('f'),
      type: t,
      label:
        t === 'task'
          ? 'New checklist item'
          : t === 'check'
            ? 'New check'
            : t === 'reading'
              ? 'New reading'
              : t === 'photo'
                ? 'New photo'
                : t === 'pick'
                  ? 'New question'
                  : 'New field',
      help: '',
      required: t === 'task',
      st: t === 'check' ? ST_TEST : t === 'task' ? ST_SALES : 'Job › Custom field (to map)',
    };
    if (t === 'pick') f.options = ['Option 1', 'Option 2'];
    if (t === 'reading') f.unit = '';
    if (t === 'check') f.rec = { item: '', price: null, cat: 'repair' };
    s.fields.push(f);
    V.open = f.id;
    bsave();
    renderBuilder();
    const el = $('#fl-' + f.id);
    if (el) {
      el.focus();
      el.select();
    }
  },
  delfield: a => {
    const s = bStep(V.sel);
    s.fields = s.fields.filter(f => f.id !== a.dataset.fid);
    bsave();
    renderBuilder();
  },
  mvfield: a => {
    const s = bStep(V.sel);
    const i = s.fields.findIndex(f => f.id === a.dataset.fid),
      j = i + +a.dataset.d;
    if (j < 0 || j >= s.fields.length) return;
    [s.fields[i], s.fields[j]] = [s.fields[j], s.fields[i]];
    bsave();
    renderBuilder();
  },
  openfield: a => {
    V.open = V.open === a.dataset.fid ? null : a.dataset.fid;
    renderBuilder();
  },
  addtrig: () => {
    const s = bStep(V.sel);
    s.triggers = s.triggers || [];
    const t = trig(nid('t'), {
      label: 'Homeowner says…',
      who: 'homeowner',
      phrases: [],
      prompt: 'What the rep should do next.',
    });
    s.triggers.push(t);
    V.topen = t.id;
    bsave();
    renderBuilder();
    const el = $('#tgl-' + t.id);
    if (el) {
      el.focus();
      el.select();
    }
  },
  deltrig: a => {
    const s = bStep(V.sel);
    s.triggers = (s.triggers || []).filter(t => t.id !== a.dataset.tid);
    bsave();
    renderBuilder();
  },
  opentrig: a => {
    V.topen = V.topen === a.dataset.tid ? null : a.dataset.tid;
    renderBuilder();
  },
  reset: () => {
    if (!B.builtin) return;
    const fresh = builtinSeed(B);
    const keep = { id: B.id, publishedAt: B.publishedAt, version: Math.max(B.version, fresh.version) };
    Object.keys(B).forEach(k => delete B[k]);
    Object.assign(B, fresh, keep);
    B.editedAt = Date.now();
    libSave();
    V.sel = B.steps[0].id;
    V.open = null;
    V.topen = null;
    if (B === P && F.screen !== 'step') F = freshVisit();
    renderBuilder();
    toast(`Restored the built-in "${B.name}". Publish to send it to phones.`);
  },
  exportproc: () => {
    Services.download(
      (B.name || 'process').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.json',
      JSON.stringify(B, null, 2)
    );
  },
});
/* The live monitor: js/monitor.js. */
/* =========================================================
   Call insights (parsed from transcript + checklist)
   ========================================================= */
function renderInsights() {
  const live = F.tx.length > 0;
  const d = k => {
    const v = F.data[k];
    if (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) return v;
    const fd = fieldById(k);
    return fd && fd.f.demo !== undefined ? fd.f.demo : '';
  };
  let pr = priorities();
  if (!pr.length && !live) {
    const saveTx = F.tx;
    F.tx = [];
    for (const k in TX) for (const l of TX[k]) F.tx.push({ at: '', sp: l[0], text: l[1], o: l[2] || {} });
    pr = priorities();
    F.tx = saveTx;
  }
  const age = +d('f_age') || 14;
  const fu = d('f_fu') || 'Thu Dec 3, 5:30 PM';
  const filter = d('f_filter') || '16x25x1';
  const src = t => `<span class="src">${esc(t)}</span>`;
  const quote = pr[0] && pr[0].quotes[0];
  $('#app').innerHTML = `
  <div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">Alvarez residence · tune-up · parsed by Coach</span><h2 style="font-size:var(--fs-3xl)">Call insights</h2></div>
   <span class="muted" style="font-size:var(--fs-s);max-width:460px">${live ? "Built from this visit's live transcript and checklist." : 'Example parse of the demo visit. Run the visit from Live monitor to watch it build.'} Every item shows where it came from.</span></div>
  <div class="ins">
   <div class="card"><h3>What matters to them</h3><div class="tip">Ranked by repetition and tone of voice.</div><div class="prio" style="margin-top:12px">${pr.length ? prioRows(pr) : '<div class="empty">Builds as the homeowner talks.</div>'}</div>
    ${quote ? `<div class="quote" style="margin-top:14px">"${esc(quote.text)}"<div class="tip">${esc(quote.who)}${quote.at ? ' · ' + quote.at : ''}</div></div>` : ''}</div>
   <div class="card"><h3>Household and home</h3><div class="ins-list">
    <div class="ins-item"><span>Two adults, school-age kids; Tom works from home upstairs</span>${src('Transcript')}</div>
    <div class="ins-item"><span>Plan to stay: ${esc(d('f_stay'))}</span>${src('Transcript')}</div>
    <div class="ins-item"><span>${esc(d('f_systype'))}, ${age} years old, original builder install</span>${src('Checklist')}</div>
    <div class="ins-item"><span>Refrigerant added about 2 years ago: likely leak history</span>${src('Transcript')}</div>
    <div class="ins-item"><span>Cottonwood tree sheds on the outdoor unit every spring</span>${src('Transcript')}</div>
    <div class="ins-item"><span>Filter changed irregularly (${esc(filter)})</span>${src('Transcript')}</div></div></div>
   <div class="card"><h3>Follow-up actions</h3><div class="ins-list">
    <div class="ins-item"><span><b>Confirm Thursday install</b> and parts</span>${src('Close step')}<small>Install coordinator · ${esc(fu)}</small></div>
    <div class="ins-item"><span><b>Text the CO alarm placement guide</b></span>${src('Transcript')}<small>Automatic · today · she asked for it</small></div>
    <div class="ins-item"><span><b>Airflow and return evaluation</b> for the hot upstairs</span>${src('Finding')}<small>${LEAD} · within 7 days · their #1 issue</small></div>
    <div class="ins-item"><span><b>Replacement conversation</b> (system ${age} yrs, asked about remaining life twice)</span>${src('Signal')}<small>${LEAD} · at the spring tune-up</small></div></div></div>
   <div class="card"><h3>Ongoing communication plan</h3><ul class="plan">
    <li><b>Today</b><span>Thank-you text with findings photos and the option they chose</span></li>
    <li><b>Day 1</b><span>CO alarm placement guide (they asked)</span></li>
    <li><b>Every 90 d</b><span>Filter reminder with size ${esc(filter)}</span></li>
    <li><b>March</b><span>Spring tune-up plus cottonwood coil cleaning reminder</span></li>
    <li><b>Aug</b><span>Bill check-in: compare to last August's $412</span></li>
    <li><b>Sept</b><span>Fall furnace tune-up (Comfort Club)</span></li></ul></div>
   <div class="card full"><h3>Marketing inputs</h3>
    <div class="cols2" style="margin-top:10px">
     <div><div class="eyebrow">Segments and tags</div><div class="tags">${['System 10+ yrs', 'Two-story, hot upstairs', 'High summer bills', 'Works from home', 'Gas furnace', 'Safety-motivated (CO)', 'Price-sensitive', 'Comfort Club member', 'Lead source: $79 tune-up'].map(t => `<span class="pill info">${t}</span>`).join('')}</div>
      <div class="eyebrow" style="margin-top:16px">Campaigns this home fits</div><div class="ins-list">
       <div class="ins-item"><span>Upstairs comfort and zoning</span>${src('Top priority')}</div>
       <div class="ins-item"><span>Replacement nurture, systems 10+ years</span>${src('Checklist + signal')}</div>
       <div class="ins-item"><span>Spring cottonwood coil cleaning (by ZIP)</span>${src('Transcript')}</div>
       <div class="ins-item"><span>Review request after install</span>${src('Positive tone')}</div></div></div>
     <div><div class="eyebrow">Customer's own words (for ads and scripts)</div><div class="ins-list">
       ${['Honestly the upstairs is miserable.', 'I work from home upstairs, so the upstairs really matters.', 'The CO thing really scares me with the kids in the house.'].map(q => `<div class="quote">"${esc(q)}"</div>`).join('')}</div>
      <div class="eyebrow" style="margin-top:16px">Campaign attribution</div><div class="tip" style="margin-top:6px">The $79 tune-up special produced this ${F.data.f_outcome === 'Sold today' || !live ? 'sale' : 'opportunity'}. The sold ticket goes back to the campaign in ServiceTitan so marketing spend is judged on revenue, not leads.</div></div>
    </div></div>
   <div class="card"><h3>Sales intelligence</h3><div class="ins-list">
    <div class="ins-item"><span>Objection: price ("more than I was expecting")</span>${src('Transcript')}<small>Handled with the approved 10% sign-today discount</small></div>
    <div class="ins-item"><span>Buying signals: asked about system life twice; asked "could you come Thursday?"</span>${src('Transcript')}</div>
    <div class="ins-item"><span>Talk time: tech 41%, homeowners 59%</span>${src('Voice (mock)')}</div></div></div>
   <div class="card"><h3>Written back to ServiceTitan</h3><div class="ins-list">
    <div class="ins-item"><span>Job tags: Hot upstairs, CO safety, System 10+ yrs</span>${src('Tags')}</div>
    <div class="ins-item"><span>Customer fields: plans to stay, priority, works from home</span>${src('Custom fields (mock)')}</div>
    <div class="ins-item"><span>Follow-up tasks with owners and dates</span>${src('Tasks')}</div>
    <div class="ins-item"><span>Call summary and top-3 priorities on the job</span>${src('Job notes')}</div></div></div>
  </div>`;
}

/* ---------- Price book (process builder, on the options step) ----------
   Option names, the membership plan, an add-on, the replacement option, and every check's repair price in one
   list. Published with the process: phones use it at their next visit. Signed-in phones show "Quote on site" for
   every price until "These are our real prices" is ticked. */
function pbEnsure(t) {
  t.pricebook = pbOf(t);
  return t.pricebook;
}
/** repairsOnly: The Whole-Home Visit's technician copy prices repairs and nothing else. */
function pricebookHTML(t, repairsOnly) {
  const pb = pbEnsure(t);
  const checks = t.steps.flatMap(s => (s.fields || []).filter(f => f.type === 'check').map(f => ({ s, f })));
  const inp = (path, label, val, type, extra) =>
    `<label class="lbl"><span>${label}</span><input class="input" ${type === 'number' ? 'type="number" inputmode="decimal" step="any"' : ''} data-pb="${path}" value="${esc(val == null ? '' : val)}" ${extra || ''}></label>`;
  return `<div class="card" id="pricebookCard" style="display:grid;gap:12px">
    <div class="edhead"><div><h3>Price book</h3><div class="tip">${repairsOnly ? 'The repairs in step 10 use these names and prices.' : 'The options screen uses these names and prices.'} They go to the phones when you publish. Until you tick the box below, signed-in phones show "Quote on site" for every price, so sample prices never reach a customer.</div></div>
      <label class="toggle" style="align-items:center;gap:8px;display:flex"><input type="checkbox" data-pbset ${pb.set ? 'checked' : ''}> <b>These are our real prices</b></label></div>
    ${pb.set ? '' : '<div class="banner warn">Not marked as real yet: phones show "Quote on site".</div>'}
    ${
      repairsOnly
        ? ''
        : `<div class="grid2">${inp('names.essential', 'Option 1 name', pb.names.essential)}${inp('names.recommended', 'Option 2 name', pb.names.recommended)}</div>
    <div class="grid2">${inp('names.replace', 'Replacement option name', pb.names.replace)}${inp('replace.fromAge', 'Offer replacement from system age (years)', pb.replace.fromAge, 'number')}</div>
    <b>Membership plan</b>
    <div class="grid2">${inp('plan.name', 'Plan as it appears on the option', pb.plan.name)}${inp('plan.short', 'Short name', pb.plan.short)}</div>
    <div class="grid2">${inp('plan.price', 'Plan price ($)', pb.plan.price, 'number')}${inp('plan.repairPct', 'Member discount on repairs (%)', pb.plan.repairPct, 'number')}</div>
    <b>Add-on</b>
    <div class="grid2">${inp('addon.item', 'Add-on (offered when its check does not pass)', pb.addon.item)}${inp('addon.price', 'Add-on price ($)', pb.addon.price, 'number')}</div>
    <b>Replacement option</b>
    <label class="lbl"><span>What it includes (one per line; the first line carries the price)</span><textarea class="textarea" rows="3" data-pb="replace.includes">${esc(
      String(pb.replace.includes || '')
        .split(/;\s*/)
        .join('\n')
    )}</textarea></label>
    <div class="grid2">${inp('replace.total', 'Total ($)', pb.replace.total, 'number')}${inp('replace.monthly', 'Monthly payment ($)', pb.replace.monthly, 'number')}</div>
    <div class="grid2">${inp('replace.months', 'Months', pb.replace.months, 'number')}${inp('replace.apr', 'APR (%)', pb.replace.apr, 'number')}</div>`
    }
    <b>Repair price for every check</b>
    <div class="tbl-wrap"><table><thead><tr><th>Check</th><th>Step</th><th>If failed, recommend</th><th>Price ($)</th><th>Quote on site</th></tr></thead><tbody>
    ${checks.map(({ s, f }) => `<tr><td>${esc(f.label)}</td><td class="muted">${esc(s.title)}</td><td><input class="input" data-pbci="${f.id}" value="${esc((f.rec && f.rec.item) || '')}" placeholder="Repair: ${esc(f.label)}"></td><td><input class="input" type="number" inputmode="decimal" step="any" data-pbc="${f.id}" value="${esc(f.rec && f.rec.price != null ? f.rec.price : '')}" style="max-width:120px" ${f.rec && f.rec.quote ? 'disabled' : ''}></td><td><input type="checkbox" data-pbq="${f.id}" aria-label="Quote ${esc(f.label)} on site" ${f.rec && f.rec.quote ? 'checked' : ''}></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No checks in this process.</td></tr>'}
    </tbody></table></div>
  </div>`;
}
function pbNum(v) {
  v = String(v).trim();
  return v === '' || isNaN(+v) ? null : +v;
}
document.addEventListener('input', e => {
  const t = e.target;
  if (!B) return;
  if (t.dataset.pb) {
    const pb = pbEnsure(B);
    const [a, k] = t.dataset.pb.split('.');
    const num = t.type === 'number';
    pb[a][k] = num
      ? pbNum(t.value)
      : t.dataset.pb === 'replace.includes'
        ? t.value
            .split('\n')
            .map(x => x.trim())
            .filter(Boolean)
            .join('; ')
        : t.value;
    bsave();
    return;
  }
  if (t.dataset.pbc || t.dataset.pbci) {
    const fd = bField(t.dataset.pbc || t.dataset.pbci);
    if (!fd) return;
    fd.f.rec = fd.f.rec || { item: '', price: null, cat: 'repair' };
    if (t.dataset.pbc) fd.f.rec.price = pbNum(t.value);
    else fd.f.rec.item = t.value;
    bsave();
    return;
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (!B || !t.hasAttribute) return;
  if (t.hasAttribute('data-pbset')) {
    pbEnsure(B).set = t.checked;
    bsave();
    renderBuilder();
    return;
  }
  if (t.dataset.pbq) {
    const fd = bField(t.dataset.pbq);
    if (!fd) return;
    fd.f.rec = fd.f.rec || { item: '', price: null, cat: 'repair' };
    fd.f.rec.quote = t.checked;
    bsave();
    renderBuilder();
  }
});

/* ---------- Checks before publishing ----------
   Problems block publishing; warnings can be published anyway. Each line has "Show me". */
function publishChecks(t) {
  const P_ = [],
    W = [];
  const seen = {};
  const isTech = t.track === 'tech',
    hasOptions = t.steps.some(s => ['proposal', 'v_fix'].includes(s.special) && s.on !== false);
  for (const s of t.steps) {
    if (!String(s.title || '').trim()) P_.push({ text: 'A step has no name.', sid: s.id });
    for (const f of s.fields || []) {
      if (!String(f.label || '').trim())
        P_.push({ text: `An item on "${s.title || 'a step'}" has no name.`, sid: s.id, fid: f.id });
      if (
        (f.type === 'pick' || f.type === 'multi') &&
        !f.from &&
        (f.options || []).filter(x => String(x).trim()).length < 2
      )
        P_.push({
          text: `"${f.label || 'A pick list'}" on "${s.title}" needs at least two choices.`,
          sid: s.id,
          fid: f.id,
        });
      if (f.min != null && f.max != null && +f.min > +f.max)
        P_.push({
          text: `"${f.label}" on "${s.title}": the low limit (${f.min}) is above the high limit (${f.max}).`,
          sid: s.id,
          fid: f.id,
        });
      if (seen[f.id])
        P_.push({
          text: `Two items share the id "${f.id}" ("${seen[f.id].label}" and "${f.label}").`,
          sid: s.id,
          fid: f.id,
        });
      else seen[f.id] = f;
      if (
        isTech &&
        hasOptions &&
        f.type === 'check' &&
        f.rec &&
        f.rec.item &&
        !f.rec.quote &&
        (f.rec.price == null || f.rec.price === '')
      )
        W.push({ text: `"${f.label}" on "${s.title}" has no repair price.`, sid: s.id, fid: f.id, price: true });
    }
    const bad = (s.cond || []).filter(o => !SYS.includes(o));
    if (bad.length)
      P_.push({ text: `"${s.title}" shows only for system types that do not exist: ${bad.join(', ')}.`, sid: s.id });
    if (!s.special && !(s.fields || []).length) W.push({ text: `"${s.title}" has nothing to fill in.`, sid: s.id });
    for (const tr of s.triggers || []) {
      if (tr.on === false) continue;
      if (tr.kind === 'phrase' && !(tr.phrases || []).some(p => String(p).trim()))
        W.push({
          text: `Trigger "${tr.label || 'untitled'}" on "${s.title}" has no words to listen for.`,
          sid: s.id,
          tid: tr.id,
        });
      if (!String(tr.prompt || '').trim())
        W.push({ text: `Trigger "${tr.label || 'untitled'}" on "${s.title}" has no prompt.`, sid: s.id, tid: tr.id });
    }
  }
  if (isTech && hasOptions && !pbOf(t).set)
    W.push({
      text: 'The price book is not marked as your real prices: phones will show "Quote on site".',
      sid: (t.steps.find(s => ['proposal', 'v_fix'].includes(s.special)) || {}).id,
      pb: true,
    });
  return { problems: P_, warnings: W };
}
function pubChecksHTML() {
  const c = V.pubCheck;
  if (!c || c.tpl !== B.id) return '';
  const row = (x, kind) =>
    `<div class="ins-item"><span><span class="pill ${kind === 'p' ? 'fail' : 'warn'}">${kind === 'p' ? 'Problem' : 'Warning'}</span> ${esc(x.text)}</span><button class="btn small" data-act="pubshow" data-sid="${esc(x.sid || '')}" data-fid="${esc(x.fid || '')}" data-tid="${esc(x.tid || '')}">Show me</button></div>`;
  return `<div class="card" id="pubChecks" style="display:grid;gap:8px;border-color:${c.problems.length ? 'var(--fail)' : 'var(--warn)'}">
    <div class="rec-top"><h3>${c.problems.length ? `Fix ${c.problems.length} problem${c.problems.length > 1 ? 's' : ''} before publishing` : `${c.warnings.length} warning${c.warnings.length > 1 ? 's' : ''}: you can publish anyway`}</h3><button class="btn small" data-act="pubclose">Close</button></div>
    ${c.problems.map(x => row(x, 'p')).join('')}${c.warnings.map(x => row(x, 'w')).join('')}
    ${c.problems.length ? '' : `<div><button class="btn primary" data-act="publishgo">Publish anyway</button></div>`}</div>`;
}
Object.assign(ACT, {
  publish: () => {
    const c = publishChecks(B);
    if (!c.problems.length && !c.warnings.length) {
      V.pubCheck = null;
      B.version++;
      bsave();
      return useTemplate(B, 'Published');
    }
    V.pubCheck = Object.assign({ tpl: B.id }, c);
    renderBuilder();
    const el = $('#pubChecks');
    if (el) el.scrollIntoView({ block: 'start' });
  },
  publishgo: () => {
    const c = publishChecks(B);
    if (c.problems.length) {
      V.pubCheck = Object.assign({ tpl: B.id }, c);
      return renderBuilder();
    }
    V.pubCheck = null;
    B.version++;
    bsave();
    useTemplate(B, 'Published');
  },
  pubclose: () => {
    V.pubCheck = null;
    renderBuilder();
  },
  pubshow: a => {
    if (a.dataset.sid) V.sel = a.dataset.sid;
    V.open = a.dataset.fid || null;
    V.topen = a.dataset.tid || null;
    renderBuilder();
    const el =
      (a.dataset.fid && ($('#fl-' + a.dataset.fid) || document.querySelector(`[data-pbc="${a.dataset.fid}"]`))) ||
      (a.dataset.tid && $('#tgl-' + a.dataset.tid)) ||
      $('#st-title');
    if (el) {
      el.scrollIntoView({ block: 'center' });
      el.focus();
    }
  },
});
