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
      active: { tech: 'tpl_tune', sales: 'tpl_sales', csr: 'tpl_csr', outbound: 'tpl_outbound' },
      editing: 'tpl_tune',
    };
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
function templatesHTML() {
  const col =
    tr => `<div class="tpl-col"><div class="tpl-colh"><b>${TRACKS[tr].name}</b><span class="muted">${TRACKS[tr].sub}</span></div>
    <div class="tpl-list">${LIB.list
      .filter(t => t.track === tr)
      .map(t => {
        const st = tplState(t);
        return `<div class="tpl ${t.id === B.id ? 'cur' : ''}">
      <button class="tpl-main" data-act="tedit" data-id="${t.id}"><b>${esc(t.name)}</b><small>v${t.version} · ${t.steps.length} steps · ${t.steps.reduce((n, x) => n + x.fields.length, 0)} items${t.steps.some(x => (x.triggers || []).length) ? ` · ${t.steps.reduce((n, x) => n + (x.triggers || []).length, 0)} live triggers` : ''}</small></button>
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
    ${B.builtin && (B.rev || 1) < (seedFor(B.track).rev || 1) ? `<div class="tip" id="builtinNewer" style="margin-top:8px">A newer built-in version of this template is available (new optional psychology items and coach prompts). Press "Restore built-in version" to pick it up, then publish. Your own edits to this template are replaced.</div>` : ''}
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
    ${c.on ? `<div class="lbl"><span>Questions it picks on this step</span><div class="chips" role="radiogroup" aria-label="Question coach stage">${stages.map(k => `<button type="button" role="radio" aria-checked="${c.stage === k}" class="${c.stage === k ? 'on' : ''}" data-act="qebstage" data-k="${k}">${esc(QE_STAGE_LABEL[k])}</button>`).join('')}</div></div>` : '<div class="tip">Off on this step.</div>'}
  </div>`;
}
function renderBuilder() {
  const s = bStep(V.sel) || B.steps[0];
  V.sel = s.id;
  const sales = isConv(B.track);
  const who = TRACKS[B.track].person,
    whos = TRACKS[B.track].people;
  const list = B.steps
    .map(
      (x, i) => `<li><button data-act="sel" data-sid="${x.id}" aria-current="${x.id === s.id}">
    <span class="num">${String(i + 1).padStart(2, '0')}</span>
    <span style="min-width:0"><span class="t" id="lt-${x.id}">${esc(x.title)}</span>
    <span class="meta">${x.on === false ? '<span class="pill plain">Off</span>' : ''}${x.special === 'hh' ? '<span class="pill warn">Home Health</span>' : `<span>${x.fields.length} item${x.fields.length === 1 ? '' : 's'}</span>`}${(x.triggers || []).length ? `<span class="pill ai">${x.triggers.length} trigger${x.triggers.length > 1 ? 's' : ''}</span>` : ''}${x.cond && x.cond.length ? '<span class="pill warn">Conditional</span>' : ''}${x.special && x.special !== 'hh' ? `<span class="pill ai">${x.special === 'proposal' ? 'Builds options' : 'Shows findings'}</span>` : ''}</span></span></button></li>`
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
      <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="pill info">Version ${B.version}</span><span class="pill plain">${B.steps.length} steps · ${B.steps.reduce((t, x) => t + x.fields.length, 0)} items</span></div></div>
    <ol class="steplist">${list}</ol>
    <div class="rail-foot"><button class="btn small" data-act="addstep">+ Add step</button>${typeof buyerBuilderButton === 'function' ? buyerBuilderButton(B.steps) : ''}${window.HH ? HH.libraryHTML(B.steps) : ''}</div>
   </aside>
   <section class="editor">
    ${pubChecksHTML()}
    <div class="card" style="display:grid;gap:14px">
      <div class="edhead"><div><span class="eyebrow">Step ${B.steps.indexOf(s) + 1} of ${B.steps.length}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn small" data-act="mvstep" data-d="-1" ${B.steps.indexOf(s) === 0 ? 'disabled' : ''}>Move up</button>
          <button class="btn small" data-act="mvstep" data-d="1" ${B.steps.indexOf(s) === B.steps.length - 1 ? 'disabled' : ''}>Move down</button>
          <button class="btn small ${s.on === false ? 'primary' : ''}" data-hh="onoff" title="Switched-off steps are skipped in the field app">${s.on === false ? 'Turn step on' : 'Turn step off'}</button>
          <button class="btn small danger" data-act="delstep">Delete</button>
          ${CONFIG.FIELD_APP_URL ? `<a class="btn small" href="${esc(CONFIG.FIELD_APP_URL)}" target="_blank" rel="noopener">Open field app ↗</a>` : ''}</div></div>
      ${typeof buyerBuilderNote === 'function' ? buyerBuilderNote(s) : ''}
      <div class="grid2" style="grid-template-columns:minmax(0,3fr) minmax(0,1fr)">
        <label class="lbl"><span>Step name</span><input class="input" id="st-title" data-b="title" value="${esc(s.title)}" style="font-size:18px;font-weight:600"></label>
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
      ${s.special && s.special !== 'hh' ? `<div class="banner ai">${s.special === 'proposal' ? 'The app builds three options on this step from every failed check, using each item\'s "if failed, recommend" line and price.' : 'The app shows every failed check with its photo and reading on this step, ordered safety first.'}</div>` : ''}
    </div>
    ${qeBuilderHTML(s, who)}
    ${s.special === 'hh' && window.HH ? HH.builderHTML(s) : ''}
    ${s.special === 'proposal' ? pricebookHTML(B) : ''}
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
  const open = V.open === f.id;
  const types = Object.keys(TYPES)
    .map(t => `<option value="${t}" ${t === f.type ? 'selected' : ''}>${TYPES[t]}</option>`)
    .join('');
  let detail = '';
  if (open) {
    const hasRange = f.type === 'check' || f.type === 'reading';
    detail = `<div class="fr-detail">
      <label class="lbl"><span>Instructions for the tech</span><input class="input" id="fh-${f.id}" data-fb="help" data-fid="${f.id}" value="${esc(f.help || '')}"></label>
      ${f.type === 'pick' || f.type === 'multi' ? `<label class="lbl"><span>Choices (comma separated)</span><input class="input" id="fo-${f.id}" data-fb="options" data-fid="${f.id}" value="${esc((f.options || []).join(', '))}"></label>` : ''}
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
      <select class="select" id="ft-${f.id}" data-fb="type" data-fid="${f.id}" aria-label="Item type">${types}</select>
      <label class="req"><input type="checkbox" id="frq-${f.id}" data-fb="required" data-fid="${f.id}" ${f.required ? 'checked' : ''}> Required</label>
      <div style="display:flex;gap:2px"><button class="btn small ghost" data-act="openfield" data-fid="${f.id}">${open ? 'Close' : 'Details'}</button><button class="btn small ghost danger" data-act="delfield" data-fid="${f.id}" aria-label="Delete item">✕</button></div>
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
  return Services.process
    .publish(t)
    .then(r => {
      if (r.process && r.process.publishedAt) t.publishedAt = r.process.publishedAt;
      LIB.active[t.track] = t.id;
      libSave();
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
    .catch(e => toast('Publish failed: ' + e.message));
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
Object.assign(ACT, {
  /* templates */
  qebon: () => {
    const s = bStep(V.sel);
    if (!s) return;
    const c = QEUI.conf(s, B.track);
    s.qe = { on: !c.on, stage: c.stage };
    bsave();
    renderBuilder();
  },
  qebstage: a => {
    const s = bStep(V.sel);
    if (!s) return;
    s.qe = { on: true, stage: a.dataset.k };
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
    const fresh = seedFor(B.track);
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
/* =========================================================
   Live monitor (pod leader)
   ========================================================= */
const T0 = Date.now();
const TEAM = [
  { id: 'dylan', name: 'Dylan R.', live: true },
  {
    id: 'jordan',
    name: 'Jordan P.',
    home: 'Nguyen residence',
    job: 'AC replacement consult',
    mins: 38,
    stepN: 7,
    heat: 'Hot',
    value: 14200,
    status: 'need',
    statusText: 'Asking you for 8% off to close',
    miss: [
      {
        step: 'Review findings with the homeowner',
        what: 'Step skipped. Went straight from checks to price.',
        by: 'AI caught',
      },
    ],
    lines: [
      ['H', 'We got two other quotes already, honestly.'],
      ['T', 'Totally fair. Can I show you what is different about ours?'],
      ['H', 'The other guy was almost two grand less.'],
      ['T', 'Let me check with my manager on what I can do.'],
    ],
  },
  {
    id: 'alexis',
    name: 'Alexis M.',
    home: 'Brooks residence',
    job: 'Tune-up',
    mins: 22,
    stepN: 3,
    heat: 'Warm',
    value: 0,
    status: 'ai',
    statusText: 'Coach answered 4, none sent to you',
    miss: [],
    lines: [
      ['T', 'Your temperature split is right where it should be.'],
      ['H', 'Good, it has been running a lot.'],
      ['T', 'I am going to check the drain line next.'],
    ],
  },
  {
    id: 'sam',
    name: 'Sam T.',
    home: 'Ortiz residence',
    job: 'Tune-up, gas furnace',
    mins: 47,
    stepN: 6,
    heat: 'Warm',
    value: 0,
    status: 'ai',
    statusText: 'Coach handling',
    miss: [{ step: 'Gas heating checks', what: 'CO reading in home not recorded (safety, required)', by: 'AI caught' }],
    lines: [
      ['T', 'Furnace lights fine, flame looks good.'],
      ['H', 'Do we need to do anything with the vent?'],
      ['T', 'Vent slope looks right. I am moving on to options.'],
    ],
  },
  {
    id: 'riley',
    name: 'Riley K.',
    home: 'Chen residence',
    job: 'Tune-up',
    mins: 64,
    stepN: 9,
    heat: 'Cold',
    value: 0,
    status: 'ai',
    statusText: 'Wrapping up',
    miss: [{ step: 'Close and set follow-up', what: 'Tune-up only, no follow-up date set', by: 'Process rule' }],
    lines: [
      ['H', 'We will think about the coil cleaning.'],
      ['T', 'No problem, here is my card.'],
    ],
  },
];
const STEPNAMES = [
  'Arrive and set the visit',
  'Identify the equipment',
  'Indoor unit and airflow',
  'Electrical and outdoor unit',
  'Gas heating checks',
  'Review findings with the homeowner',
  'Present options',
  'Close and set follow-up',
];
function dylanCard() {
  const vs = visibleSteps();
  const s = curStep();
  const miss = liveMissed();
  const pr = proposal();
  const tier = pr.tiers.find(t => t.key === F.chosen);
  const pending = F.typing === 'lead';
  return {
    id: 'dylan',
    name: 'Dylan R.',
    home: 'Alvarez residence',
    job: trackOf(P) === 'sales' ? 'Sales consult · replacement options (demo)' : 'Tune-up · AC + gas furnace',
    live: true,
    started: F.screen !== 'brief',
    mins: F.t0 ? Math.floor((Date.now() - F.t0) / 60000) : 0,
    clock: F.t0 ? clock() : '—',
    stepLabel: F.screen === 'brief' ? 'Not started' : F.screen === 'sync' ? 'Visit complete' : s.title,
    stepN: F.screen === 'sync' ? vs.length : F.screen === 'step' ? F.idx + 1 : 0,
    of: vs.length,
    heat: F.signals.length > 1 ? 'Hot' : 'Warm',
    value: pr.fs.length && tier ? tier.total : 0,
    status: F.flags.safety || pending ? 'need' : 'ai',
    statusText: F.flags.safety
      ? 'Safety flag'
      : pending
        ? 'Waiting on your answer'
        : F.auto
          ? 'Demo running · Coach handling'
          : 'Coach handling',
    miss,
    txs: F.tx.filter(l => !l.cue),
  };
}
function mockCard(t) {
  const el = Math.floor((Date.now() - T0) / 1000);
  const of = 9;
  const shown = t.lines.slice(0, Math.min(t.lines.length, 1 + (Math.floor(el / 7) % t.lines.length)));
  return Object.assign({}, t, {
    started: true,
    clock: String(t.mins + Math.floor(el / 60)).padStart(2, '0') + ':' + String(el % 60).padStart(2, '0'),
    stepLabel: STEPNAMES[Math.min(t.stepN - 1, STEPNAMES.length - 1)],
    of,
    miss: t.miss.filter(m => m.state !== 'fixed').concat([]),
    allMiss: t.miss,
    txs: shown.map((l, i) => ({ sp: l[0], text: l[1], at: '' })),
  });
}
/* ---------- Real phones over the live link (js/relay.js) ---------- */
const REMOTE = {}; // techId -> {s: latest snapshot, seen: ms}
function remoteCard(id) {
  const r = REMOTE[id],
    s = r.s,
    j = s.job || {};
  const age = Date.now() - r.seen;
  const el = s.t0 ? Math.max(0, Math.floor((Date.now() - s.t0) / 1000)) : 0;
  const lost = s.screen !== 'sync' && age > 45000; // phones resend every 20 s even when nothing changes: two missed = signal lost
  return {
    id: 'r:' + id,
    remote: true,
    techId: id,
    name: s.tech || id,
    home: j.home || 'Visit',
    job: (j.booked || 'Visit') + ' · live phone',
    started: s.screen !== 'brief' || !!s.t0,
    clock: s.t0 ? String(Math.floor(el / 60)).padStart(2, '0') + ':' + String(el % 60).padStart(2, '0') : '—',
    mins: Math.floor(el / 60),
    stepLabel: s.stepLabel,
    stepN: s.screen === 'sync' ? s.of : s.screen === 'step' ? s.idx + 1 : 0,
    of: s.of,
    heat: s.signals > 1 ? 'Hot' : (j.heat || 'Warm').replace(' lead', ''),
    value: 0,
    status: s.safety || s.waiting ? 'need' : 'ai',
    statusText: lost
      ? 'Signal lost ' + Math.round(age / 60000) + ' min ago'
      : s.safety
        ? 'Safety flag'
        : s.waiting
          ? 'Waiting on your answer'
          : s.screen === 'sync'
            ? 'Visit complete'
            : 'Coach handling',
    miss: (s.miss || []).filter(m => m.state !== 'fixed'),
    txs: (s.tx || []).filter(l => !l.cue),
    s,
    lost,
    rec: lost ? 'lost' : recOf(s),
  };
}
function recOf(s) {
  return s.rec || (s.listen === 'mic' && s.micState === 'listening' ? 'on' : 'off');
}
const RECL = {
  on: ['fail', 'Recording'],
  starting: ['warn', 'Mic starting'],
  paused: ['warn', 'Recording paused'],
  blocked: ['warn', 'Mic blocked on phone'],
  error: ['warn', 'Mic problem'],
  off: ['plain', 'Recording off'],
  lost: ['warn', 'Signal lost'],
};
function recPill(r, big) {
  const [cls, t] = RECL[r] || RECL.off;
  return `<span class="pill ${cls}" ${big ? 'style="font-size:14px;padding:5px 12px"' : ''}>${r === 'on' ? '<span class="rec" style="display:inline-block;margin-right:6px"></span>' : ''}${t}</span>`;
}
function cards() {
  const rs = Object.keys(REMOTE)
    .sort((a, b) => REMOTE[b].seen - REMOTE[a].seen)
    .map(remoteCard);
  if (typeof signedIn === 'function' && signedIn()) return rs; // a real account sees only real phones, never the sample team
  return rs.concat(TEAM.filter(t => !(t.live && rs.length)).map(t => (t.live ? dylanCard() : mockCard(t))));
}
function remotePriorities(s) {
  const keep = F.tx;
  F.tx = (s.tx || []).filter(l => !l.cue);
  try {
    return priorities();
  } finally {
    F.tx = keep;
  }
}
function remoteDetailHTML(c) {
  const s = c.s,
    first = c.name.split(' ')[0];
  const lastQ = [...(s.coach || [])].reverse().find(m => m.from === 'me');
  const head = `<div class="card"><div class="rec-top"><div><span class="eyebrow">${esc(c.job)}</span><h2>${esc(c.name)} · ${esc(c.home)}</h2></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${recPill(c.rec, true)}<span class="pill ${c.lost ? 'warn' : 'pass'}">${c.lost ? 'Signal lost' : 'Live from phone'}</span>${typeof buyerChipHTML === 'function' ? buyerChipHTML(s) : ''}${waitingFor(c.techId).length ? `<span class="pill warn" title="Weak signal at the home. Whole-Home Coach keeps resending until the phone confirms.">${waitingFor(c.techId).length} message${waitingFor(c.techId).length > 1 ? 's' : ''} waiting to reach the phone</span>` : ''}${c.rec === 'on' ? `<span class="pill plain">${s.engine === 'apple' ? 'Phone dictation' : 'On-phone speech'}</span>` : c.rec === 'starting' && s.micState ? `<span class="pill plain">${esc(s.micState)}</span>` : ''}</div></div>
    ${
      s.waiting
        ? `<div class="banner fail" style="margin-top:10px;display:grid;gap:8px"><span><b>${esc(first)} is waiting on your answer.</b>${lastQ ? ` "${esc(lastQ.text)}"` : ''}</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn small primary" data-act="rapprove" data-t="${c.techId}" data-d="0.10">Approve 10% sign-today</button><button class="btn small" data-act="rquick" data-t="${c.techId}" data-m="No discount on this one. Hold the price and lead with the value of option 2.">Decline</button><span class="tip">Or type a reply below.</span></div></div>`
        : ''
    }
    ${s.waiting && typeof copilotHTML === 'function' ? copilotHTML(c, lastQ) : ''}
    ${s.safety ? `<div class="banner fail" style="margin-top:10px"><b>Safety flag.</b>&nbsp;Call ${esc(first)}.</div>` : ''}
  </div>`;
  if (!c.started)
    return (
      head +
      `<div class="card"><h3>${esc(first)} has opened the ${esc(c.home)} visit</h3><p class="muted" style="margin:0">The transcript appears here as soon as the visit starts.</p></div>`
    );
  const timeline = (s.steps || [])
    .map(x => {
      const m = c.miss.find(y => y.sid === x.id);
      const cls = x.st;
      return `<li class="${cls}"><span class="dot ${cls}">${cls === 'm' ? '!' : cls === 'd' ? '✓' : ''}</span><span>${esc(x.t)}${m ? `<div class="tip" style="color:var(--fail)">${esc(m.what)}</div>` : ''}</span><span class="muted" style="font-size:12px">${cls === 'c' ? 'now' : ''}</span></li>`;
    })
    .join('');
  const al = (s.miss || []).length
    ? s.miss
        .map(
          m => `<div class="alert"><div class="alert-h"><b>${esc(m.step)}</b><span class="pill ${m.by === 'AI caught' ? 'ai' : 'plain'}">${esc(m.by)}</span></div><div class="tip">${esc(m.what)}</div>
     ${m.state === 'fixed' ? '<span class="pill pass">Fixed by tech</span>' : m.state === 'sent' ? `<span class="pill info">Sent. Waiting for ${esc(first)}</span>` : m.state === 'back' ? '<span class="pill info">Tech went back to it</span>' : `<div><button class="btn small primary" data-act="rguide" data-t="${c.techId}" data-sid="${esc(m.sid)}">Guide ${esc(first)} back to this step</button></div>`}</div>`
        )
        .join('')
    : '<div class="empty">No missed steps. The process is on track.</div>';
  const pr = remotePriorities(s);
  const who = m =>
    m.from === 'me' ? esc(first) + ' asked' : m.from === 'ai' ? 'Coach' : m.from === 'lead' ? 'You' : 'System';
  const thread = (s.coach || []).length
    ? (s.coach || [])
        .map(
          m =>
            `<div class="tx ${m.from === 'me' ? '' : 'ho'}"><span class="sp" style="${m.from === 'lead' ? 'color:var(--accent)' : ''}">${who(m)}${m.esc ? ' <span class="pill fail" style="font-size:10.5px">Sent to you</span>' : ''}</span><span>${esc(m.text)}</span></div>`
        )
        .join('')
    : '<div class="empty">No questions yet.</div>';
  const hhc =
    s.hh && s.hh.cats && s.hh.cats.length
      ? `<div class="card" style="display:grid;gap:8px"><div class="rec-top"><h3>Home Score${s.hh.score != null ? ` · ${s.hh.score}` : ''}</h3><span class="pill plain">${s.hh.systems} system${s.hh.systems > 1 ? 's' : ''}</span></div>${s.hh.cats
          .sort((x, y) => x.s - y.s)
          .map(
            x =>
              `<div class="stitem" style="grid-template-columns:minmax(0,1fr) auto"><div><b style="font-weight:600">${esc(x.n)}</b><small>${esc(x.top || 'No problems found')}</small></div><span class="pill ${x.s >= 85 ? 'pass' : x.s >= 70 ? 'info' : x.s >= 50 ? 'warn' : 'fail'}">${x.s}</span></div>`
          )
          .join('')}</div>`
      : '';
  return (
    head +
    hhc +
    `<div class="cols2">
    <div class="card"><h3>Process</h3><ul class="timeline" style="margin-top:8px">${timeline}</ul></div>
    <div style="display:grid;gap:14px;align-content:start">
      <div class="card" style="display:grid;gap:8px"><h3>Missed-step alerts</h3>${al}</div>
      ${s.proc && (isConv(s.proc.track) || firedList(c.techId).length) ? trigCard(c.techId, first) : ''}
      ${qeMonCard(c)}
      <div class="card"><h3>What matters to the homeowner</h3><div class="tip" style="margin-bottom:8px">From repetition and tone of voice in the conversation.</div>${pr.length ? `<div class="prio">${prioRows(pr)}</div>` : '<div class="empty">Builds as they talk.</div>'}</div>
      <div class="card"><h3>${esc(first)}'s questions and Coach</h3><div class="txbox" style="margin-top:8px;max-height:260px">${thread}</div></div>
    </div></div>
   <div class="card"><div class="rec-top"><h3>Live conversation</h3>${recPill(c.rec)}</div>
    ${c.rec === 'off' && s.screen === 'step' ? `<div class="tip" style="margin-top:6px">${esc(c.name.split(' ')[0])}'s recording switch is off. New words appear here as soon as they turn it on.</div>` : ''}${c.rec === 'blocked' ? `<div class="tip" style="margin-top:6px;color:var(--warn)">The phone blocked the microphone. The app is showing ${esc(c.name.split(' ')[0])} how to allow it.</div>` : ''}
    <div class="txbox" style="margin-top:8px">${(s.tx || []).length ? s.tx.map(l => txLine(l)).join('') : '<div class="empty">Nothing said yet.</div>'}</div>
    <form class="compose" id="monForm" style="padding:10px 0 0"><input class="input" id="monMsg" value="${esc(V.msgDraft || '')}" placeholder="Message ${esc(first)} (shows on their phone right away)" autocomplete="off"><button class="btn primary" data-act="monmsg">Send</button></form>
   </div>`
  );
}
// Kept and resent until the phone says it got it (weak signal in the home), so nothing the leader sends is lost
function rsend(id, obj, note) {
  Relay.sendReliable('tech/' + id + '/inbox', obj).then(ok =>
    toast(ok ? note : 'Saved. It goes to the phone as soon as the live link is back.')
  );
}
function waitingFor(id) {
  return Relay.pending('tech/' + id + '/inbox').filter(p => Date.now() - p.at > 5000);
}
Relay.onAck((p, topic, why) => {
  const id = (p.topic || '').split('/')[1];
  const who = (REMOTE[id] && REMOTE[id].s.tech) || 'the phone';
  if (why === 'expired') toast(`A message to ${who} could not be delivered in 30 minutes. Call them.`);
  else if (Date.now() - p.at > 8000) toast(`Delivered to ${who}`);
  if (V.view === 'monitor') {
    const a = document.activeElement;
    if (!(a && a.id === 'monMsg' && a.value)) renderMonitor();
  }
});
const _monmsg = ACT.monmsg;
Object.assign(ACT, {
  monmsg: () => {
    const id = V.mon || V.monShown || '';
    if (!id.startsWith('r:')) return _monmsg();
    const v = (V.msgDraft || '').trim();
    if (!v) return;
    const r = REMOTE[id.slice(2)];
    rsend(id.slice(2), { type: 'msg', text: v }, 'Sent to ' + (r ? r.s.tech : 'tech'));
    V.msgDraft = '';
    renderMonitor();
  },
  rguide: a => {
    const r = REMOTE[a.dataset.t];
    if (!r) return;
    const m = (r.s.miss || []).find(x => x.sid === a.dataset.sid);
    const step = m ? m.step : 'that step';
    const text = `Go back to "${step}" before you present. Still open there: ${
      m
        ? m.what
            .replace(/ not recorded$/, '')
            .replace(/[?.]$/, '')
            .replace(/[?.]$/, '')
        : 'an item that is not recorded'
    }. I need it for the options.`;
    if (m) m.state = 'sent';
    rsend(
      a.dataset.t,
      { type: 'guide', sid: a.dataset.sid, text },
      'Sent to ' + r.s.tech + '. It shows at the top of their screen.'
    );
    renderMonitor();
  },
  rapprove: a => {
    const r = REMOTE[a.dataset.t];
    const d = +a.dataset.d;
    rsend(
      a.dataset.t,
      {
        type: 'msg',
        text: `Approved. ${Math.round(d * 100)}% off option 2 only, signed today. Say: "I asked my manager and he approved ${Math.round(d * 100)}% if we get you on the schedule today."`,
        discount: d,
      },
      'Approval sent to ' + (r ? r.s.tech : 'tech')
    );
  },
  rquick: a => {
    const r = REMOTE[a.dataset.t];
    rsend(a.dataset.t, { type: 'msg', text: a.dataset.m }, 'Sent to ' + (r ? r.s.tech : 'tech'));
  },
});
/* The Question coach on a live visit: the console's own demo visit, or a phone's snapshot (upgrade 28). */
function qeMonCard(c) {
  if (!window.QEUI) return '';
  if (c.live) {
    if (F.screen !== 'step') return '';
    QEUI.sync(curStep());
    return qeWithAsk(QEUI.monHTML(QEUI.snap(), 'Dylan'), c, QEUI.snap(), 'Dylan');
  }
  const who = String(c.name || '').split(' ')[0];
  return c.s && c.s.qe ? qeWithAsk(QEUI.monHTML(c.s.qe, who), c, c.s.qe, who) : '';
}
/* Ask this next (upgrade 31): the leader sends a question to the phone's Question coach. Quick picks are the must-asks
   not asked yet (worded for the buyer) and a dig into their last words; a typed question must pass the six rules. */
const QEASK = { text: '', to: null };
function qeAskPicks(d) {
  const out = [],
    B = Questions.QE_BUYERS[d.buyer] || Questions.QE_BUYERS.neutral,
    m = new Date().getMonth() + 1,
    season = m >= 6 && m <= 9 ? 'this summer' : 'this past summer';
  for (const x of (d.must || []).filter(x => !x.asked)) {
    const w = Questions.QE_MUSTASKS[x.k];
    if (!w) continue;
    out.push((w[B.key] || w.any || '').replace('{season}', season));
  }
  const last = (d.quotes || []).slice(-1)[0];
  if (last) {
    const words = String(last)
      .replace(/[.!?]+$/, '')
      .split(/\s+/);
    if (words.length <= 10) out.unshift(`When you say "${words.join(' ')}", what does that look like?`);
  }
  const st = Questions.newState({ track: d.track || 'sales' });
  return out
    .filter(t => t && Questions.checkQuestion(t, st).ok)
    .filter((t, i, a) => a.indexOf(t) === i)
    .slice(0, 3);
}
function qeAskCheck(t, d) {
  t = String(t || '').trim();
  if (!t) return { ok: false, reason: '' };
  const r = Questions.checkQuestion(t, Questions.newState({ track: (d && d.track) || 'sales' })),
    f = r.flags.find(f => f.type !== 'long_for_buyer');
  return r.ok
    ? { ok: true, reason: 'Passes the six rules.' }
    : { ok: false, reason: (f && f.fix) || 'It breaks one of the six rules.' };
}
function qeWithAsk(html, c, d, who) {
  if (!html || !d || (d.quiet && !c.live)) return html;
  const id = c.live ? 'dylan' : c.techId || c.id,
    typed = QEASK.to === id ? QEASK.text : '',
    chk = qeAskCheck(typed, d),
    picks = qeAskPicks(d);
  const ask = `<div class="qe-ask" id="qeAsk"><span class="eyebrow">Ask this next</span>
    ${picks.length ? `<div class="picks">${picks.map(p => `<button data-act="qeaskpick" data-t="${esc(id)}" data-q="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
    <div class="row"><input class="input" id="qeAskIn" data-t="${esc(id)}" maxlength="160" placeholder="Or write a question for ${esc(who)}" value="${esc(typed)}"><button class="btn primary" data-act="qeasksend" data-t="${esc(id)}" id="qeAskBtn" ${chk.ok ? '' : 'disabled'}>Send</button></div>
    <div class="tip" id="qeAskChk" style="color:${chk.ok ? 'var(--pass)' : 'var(--muted)'}">${esc(chk.reason || `It shows on ${who}'s screen as the next question.`)}</div></div>`;
  return html.replace(/<\/div>$/, ask + '</div>');
}
function qeAskSend(id, text) {
  text = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return;
  if (id === 'dylan') {
    QEUI.leaderAsk(text, LEAD);
    toast("On Dylan's screen now");
  } else {
    const r = REMOTE[id];
    rsend(id, { type: 'qe_ask', text, _at: Date.now() }, 'Sent to ' + (r ? r.s.tech : 'the phone'));
    if (r && r.s && r.s.qe) r.s.qe = Object.assign({}, r.s.qe, { q: text, lead: true, wait: false });
  } // shown as sent until the phone's next snapshot
  QEASK.text = '';
  QEASK.to = null;
  renderMonitor();
}
document.addEventListener('input', e => {
  const t = e.target;
  if (!t || t.id !== 'qeAskIn') return;
  QEASK.text = t.value;
  QEASK.to = t.dataset.t;
  const c = cards().find(x => (x.live ? 'dylan' : x.techId || x.id) === t.dataset.t),
    d = c && (c.live ? QEUI.snap() : c.s && c.s.qe),
    k = qeAskCheck(t.value, d),
    el = $('#qeAskChk'),
    b = $('#qeAskBtn');
  if (el) {
    el.textContent = k.reason || '';
    el.style.color = k.ok ? 'var(--pass)' : 'var(--muted)';
  }
  if (b) b.disabled = !k.ok;
});
Object.assign(ACT, {
  qeaskpick: a => qeAskSend(a.dataset.t, a.dataset.q),
  qeasksend: a => {
    const k = qeAskCheck(QEASK.text);
    if (k.ok) qeAskSend(a.dataset.t, QEASK.text);
  },
});
function renderMonitor() {
  if (V.view !== 'monitor') return;
  const cs = cards();
  if (!cs.length) {
    // signed in and no phone on the live link yet
    $('#app').innerHTML =
      `<div class="rec-top" style="margin-bottom:12px"><div><span class="eyebrow">Pod leader · ${esc(LEAD)}'s pod · live</span><h2 style="font-size:28px">Live monitor</h2></div></div>
    <div class="card" style="display:grid;gap:8px;max-width:720px"><h3>No visits live right now</h3><p class="muted" style="margin:0">Each visit shows here as soon as a tech starts it on an iPad linked to your pod code${window.Relay && Relay.code && Relay.code() ? ` (<span class="mono">${esc(Relay.code())}</span>)` : ''}: the live conversation, the step they are on, missed-step alerts and questions waiting on you.</p><p class="muted" style="margin:0">Nothing showing during a visit? Check the iPad's pod code in Settings matches yours.</p></div>`;
    return;
  }
  const sel = V.mon || (cs[0] && cs[0].remote ? cs[0].id : 'dylan');
  const c = cs.find(x => x.id === sel) || cs[0];
  V.monShown = c.id;
  const need = cs.filter(x => x.status === 'need').length;
  const missN = cs.reduce((t, x) => t + x.miss.length, 0);
  const real = typeof signedIn === 'function' && signedIn();
  const aiN = real
    ? cs.reduce((t, x) => t + ((x.s && x.s.coach) || []).filter(m => m.from === 'ai').length, 0)
    : 23 + F.coach.filter(m => m.from === 'ai').length + F.tx.filter(l => l.cue).length;
  const escN = real
    ? cs.reduce((t, x) => t + ((x.s && x.s.coach) || []).filter(m => m.from === 'me').length, 0)
    : 2 + F.coach.filter(m => m.from === 'sys').length;
  keepFocus(() => {
    $('#app').innerHTML = `
  <div class="rec-top" style="margin-bottom:12px"><div><span class="eyebrow">Pod leader · ${LEAD}'s pod · live</span><h2 style="font-size:28px">Live monitor</h2></div><span class="muted" style="font-size:13px">Every tech's conversation and process step, updating as they talk</span></div>
  <div class="mon-stats">
    <div class="stat"><b>${cs.filter(x => x.started).length}</b><span>visits live now</span></div>
    <div class="stat"><b style="color:${need ? 'var(--fail)' : 'inherit'}">${need}</b><span>need you</span></div>
    <div class="stat"><b style="color:${missN ? 'var(--warn)' : 'inherit'}">${missN}</b><span>missed-step alerts</span></div>
    <div class="stat"><b>${aiN}<span style="font-size:16px;color:var(--muted)"> / ${escN}</span></b><span>Coach answered / sent to you today</span></div>
  </div>
  <div class="mon">
    <div class="techs">${cs
      .map(x => {
        const last = x.txs[x.txs.length - 1];
        const dots = Array.from({ length: x.of || 9 }, (_, i) => {
          if (x.remote) {
            const st = (x.s.steps || [])[i];
            return `<i class="${st ? st.st : ''}"></i>`;
          }
          const mi =
            x.live &&
            x.miss.length &&
            visibleSteps()
              .slice(0, x.of)
              .findIndex(s => x.miss.some(m => m.sid === s.id)) === i;
          return `<i class="${mi ? 'm' : i < x.stepN - 1 ? 'd' : i === x.stepN - 1 ? 'c' : ''}"></i>`;
        }).join('');
        return `<button class="tech ${x.status === 'need' ? 'need' : x.miss.length ? 'miss' : ''}" data-act="selt" data-t="${x.id}" aria-current="${x.id === c.id}">
        <div class="tech-h"><span class="avatar">${x.name
          .split(' ')
          .map(w => w[0])
          .join(
            ''
          )}</span><div style="flex:1;min-width:0"><b>${esc(x.name)}</b> <span class="muted">· ${esc(x.home)}</span><div class="muted" style="font-size:12.5px">${esc(x.job)}</div></div>${x.started ? `<span class="mono muted" style="font-size:12px">${x.clock}</span>` : ''}</div>
        <div class="row"><span style="font-weight:600">${esc(x.stepLabel)}</span>${x.started && x.stepN ? `<span class="muted">· step ${x.stepN} of ${x.of}</span>` : ''}</div>
        <div class="steps-mini">${dots}</div>
        ${last ? `<div class="last">${(x.live && F.consent === 'yes') || (x.remote && x.rec === 'on') ? '<span class="rec" style="display:inline-block;margin-right:6px"></span>' : ''}"${esc(last.text)}"</div>` : ''}
        <div class="row">${x.remote ? recPill(x.rec) : ''}<span class="pill ${x.status === 'need' ? 'fail' : 'ai'}">${esc(x.statusText)}</span>${x.miss.length ? `<span class="pill warn">${x.miss.length} missed</span>` : ''}<span class="pill plain">${esc(x.heat)}</span>${x.value ? `<span class="pill plain mono">${money(x.value)}</span>` : ''}</div>
      </button>`;
      })
      .join('')}</div>
    <div class="detail">${c.remote ? remoteDetailHTML(c) : detailHTML(c)}</div>
  </div>`;
  });
  const tb = $('.txbox');
  if (tb) tb.scrollTop = tb.scrollHeight;
}
function detailHTML(c) {
  const head = `<div class="card"><div class="rec-top"><div><span class="eyebrow">${esc(c.job)}</span><h2>${esc(c.name)} · ${esc(c.home)}</h2></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${c.live && c.started ? (F.auto ? '<button class="btn small" data-act="stopauto">Pause demo</button>' : F.screen === 'sync' ? '<button class="btn small" data-act="autoplaysales">Run sales demo again</button><button class="btn small" data-act="autoplaytech">Run tune-up demo</button><button class="btn small" data-act="coachview">Score and coach</button>' : '') : ''}</div></div>
    ${c.status === 'need' && !c.live ? `<div class="banner fail" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap;align-items:center"><span><b>${esc(c.statusText)}.</b> Coach is not allowed to approve over 5%.</span><button class="btn small primary" data-act="approve" data-t="${c.id}">Approve 8%</button></div>` : ''}
    ${c.live && F.flags.safety ? `<div class="banner fail" style="margin-top:10px"><b>Safety flag.</b>&nbsp;Coach sent the stop-work instructions. Call Dylan.</div>` : ''}
  </div>`;
  if (c.live && !c.started)
    return (
      head +
      `<div class="card" style="display:grid;gap:12px;justify-items:start"><h3>Dylan hasn't started a visit</h3><p class="muted" style="margin:0">Run a demo to watch a visit play out here in real time: the live transcript, Coach's cues, what matters most to the homeowner, missed-step alerts you can send him back on, and on the sales consult the live coach triggers firing from the transcript.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="autoplaysales">Run sales consult demo (rep track)</button><button class="btn" data-act="autoplaytech">Run tune-up demo (technician)</button></div></div>`
    );
  let timeline = '';
  if (c.live) {
    const vs = visibleSteps();
    timeline = vs
      .map((s, i) => {
        const m = c.miss.find(x => x.sid === s.id);
        const cur = F.screen === 'step' && i === F.idx;
        const done = F.screen === 'sync' || i < F.idx || stepStatus(s).done;
        const cls = m ? 'm' : cur ? 'c' : done ? 'd' : '';
        return `<li class="${cls}"><span class="dot ${cls}">${m ? '!' : done && !cur ? '✓' : ''}</span><span>${esc(s.title)}${m ? `<div class="tip" style="color:var(--fail)">${esc(m.what)}</div>` : ''}</span><span class="muted" style="font-size:12px">${cur ? 'now' : F.guided[s.id] === 'fixed' ? 'fixed' : ''}</span></li>`;
      })
      .join('');
  } else {
    timeline = STEPNAMES.map((n, i) => {
      const m = c.miss.find(x => x.step === n);
      const cls = m ? 'm' : i === c.stepN - 1 ? 'c' : i < c.stepN - 1 ? 'd' : '';
      return `<li class="${cls}"><span class="dot ${cls}">${m ? '!' : i < c.stepN - 1 ? '✓' : ''}</span><span>${esc(n)}${m ? `<div class="tip" style="color:var(--fail)">${esc(m.what)}</div>` : ''}</span><span class="muted" style="font-size:12px">${i === c.stepN - 1 ? 'now' : ''}</span></li>`;
    }).join('');
  }
  const alerts = c.live ? c.miss : c.allMiss || [];
  const al = alerts.length
    ? alerts
        .map((m, i) => {
          const st = c.live ? m.state : m.state;
          return `<div class="alert"><div class="alert-h"><b>${esc(m.step)}</b><span class="pill ${m.by === 'AI caught' ? 'ai' : 'plain'}">${esc(m.by)}</span></div><div class="tip">${esc(m.what)}</div>
     ${st === 'fixed' ? '<span class="pill pass">Fixed by tech</span>' : st === 'sent' ? `<span class="pill info">Sent. Waiting for ${esc(c.name.split(' ')[0])}</span>` : st === 'back' ? '<span class="pill info">Tech went back to it</span>' : `<div><button class="btn small primary" ${c.live ? `data-act="guide" data-sid="${m.sid}"` : `data-act="mguide" data-t="${c.id}" data-i="${i}"`}>Guide ${esc(c.name.split(' ')[0])} back to this step</button></div>`}</div>`;
        })
        .join('')
    : '<div class="empty">No missed steps. The process is on track.</div>';
  const tx = c.live ? F.tx : c.txs;
  const pr = c.live ? priorities() : [];
  const hhs = c.live && window.HH ? HH.summary() : null;
  const hhc =
    hhs && hhs.cats.length
      ? `<div class="card" style="display:grid;gap:8px"><div class="rec-top"><h3>Home Score${hhs.score != null ? ` · ${hhs.score}` : ''}</h3><span class="pill plain">${hhs.systems} system${hhs.systems > 1 ? 's' : ''}</span></div>${hhs.cats
          .sort((x, y) => x.s - y.s)
          .map(
            x =>
              `<div class="stitem" style="grid-template-columns:minmax(0,1fr) auto"><div><b style="font-weight:600">${esc(x.n)}</b><small>${esc(x.top || 'No problems found')}</small></div><span class="pill ${x.s >= 85 ? 'pass' : x.s >= 70 ? 'info' : x.s >= 50 ? 'warn' : 'fail'}">${x.s}</span></div>`
          )
          .join('')}</div>`
      : '';
  return (
    head +
    hhc +
    `<div class="cols2">
    <div class="card"><h3>Process</h3><ul class="timeline" style="margin-top:8px">${timeline}</ul></div>
    <div style="display:grid;gap:14px;align-content:start">
      <div class="card" style="display:grid;gap:8px"><h3>Missed-step alerts</h3>${al}</div>
      ${c.live && (isConv(trackOf(P)) || firedList('demo').length) ? trigCard('demo', 'Dylan') : ''}
      ${qeMonCard(c)}
      ${c.live ? `<div class="card"><h3>What matters to the homeowner</h3><div class="tip" style="margin-bottom:8px">From repetition and tone of voice in the conversation.</div>${pr.length ? `<div class="prio">${prioRows(pr)}</div>` : '<div class="empty">Builds as they talk.</div>'}</div>` : ''}
    </div></div>
   <div class="card"><div class="rec-top"><h3>Live conversation</h3>${c.live && F.consent === 'yes' && F.screen === 'step' ? '<span class="pill fail"><span class="rec"></span>&nbsp;Live</span>' : ''}</div>
    <div class="txbox" style="margin-top:8px">${tx.length ? tx.map(l => (l.sp === 'L' ? `<div class="tx"><span class="sp" style="color:var(--accent)">You → tech</span><span>${esc(l.text)}</span></div>` : c.live ? txLine(l) : `<div class="tx ${l.sp !== 'T' ? 'ho' : ''}"><span class="sp">${l.sp === 'T' ? esc(c.name) + ' (tech)' : 'Homeowner'}</span><span>${esc(l.text)}</span></div>`)).join('') : '<div class="empty">Nothing said yet.</div>'}</div>
    <form class="compose" id="monForm" style="padding:10px 0 0"><input class="input" id="monMsg" value="${esc(V.msgDraft || '')}" placeholder="Message ${esc(c.name.split(' ')[0])} (shows on their screen)" autocomplete="off"><button class="btn primary" data-act="monmsg">Send</button></form>
   </div>`
  );
}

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
  <div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">Alvarez residence · tune-up · parsed by Coach</span><h2 style="font-size:28px">Call insights</h2></div>
   <span class="muted" style="font-size:13px;max-width:460px">${live ? "Built from this visit's live transcript and checklist." : 'Example parse of the demo visit. Run the visit from Live monitor to watch it build.'} Every item shows where it came from.</span></div>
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
function pricebookHTML(t) {
  const pb = pbEnsure(t);
  const checks = t.steps.flatMap(s => (s.fields || []).filter(f => f.type === 'check').map(f => ({ s, f })));
  const inp = (path, label, val, type, extra) =>
    `<label class="lbl"><span>${label}</span><input class="input" ${type === 'number' ? 'type="number" inputmode="decimal" step="any"' : ''} data-pb="${path}" value="${esc(val == null ? '' : val)}" ${extra || ''}></label>`;
  return `<div class="card" id="pricebookCard" style="display:grid;gap:12px">
    <div class="edhead"><div><h3>Price book</h3><div class="tip">The options screen uses these names and prices. They go to the phones when you publish. Until you tick the box below, signed-in phones show "Quote on site" for every price, so sample prices never reach a customer.</div></div>
      <label class="toggle" style="align-items:center;gap:8px;display:flex"><input type="checkbox" data-pbset ${pb.set ? 'checked' : ''}> <b>These are our real prices</b></label></div>
    ${pb.set ? '' : '<div class="banner warn">Not marked as real yet: phones show "Quote on site".</div>'}
    <div class="grid2">${inp('names.essential', 'Option 1 name', pb.names.essential)}${inp('names.recommended', 'Option 2 name', pb.names.recommended)}</div>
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
    <div class="grid2">${inp('replace.months', 'Months', pb.replace.months, 'number')}${inp('replace.apr', 'APR (%)', pb.replace.apr, 'number')}</div>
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
    hasOptions = t.steps.some(s => s.special === 'proposal' && s.on !== false);
  for (const s of t.steps) {
    if (!String(s.title || '').trim()) P_.push({ text: 'A step has no name.', sid: s.id });
    for (const f of s.fields || []) {
      if (!String(f.label || '').trim())
        P_.push({ text: `An item on "${s.title || 'a step'}" has no name.`, sid: s.id, fid: f.id });
      if ((f.type === 'pick' || f.type === 'multi') && (f.options || []).filter(x => String(x).trim()).length < 2)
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
      sid: (t.steps.find(s => s.special === 'proposal') || {}).id,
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
