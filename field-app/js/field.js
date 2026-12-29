/* ---------------- field app ---------------- */
function renderField() {
  persistVisit();
  if (V.view !== 'visit') {
    if (F.screen === 'step') playStep();
    return;
  }
  const body = $('.ph-body'),
    msgs = $('.msgs');
  const st = body ? body.scrollTop : 0;
  const ms = msgs ? msgs.scrollTop : 0;
  const keepScroll = renderField._keep;
  renderField._keep = false;
  if (F.screen === 'step') playStep();
  keepFocus(() => {
    $('#phone').innerHTML = phoneHTML();
    const nb = $('.ph-body');
    if (nb && keepScroll) nb.scrollTop = st;
    const nm = $('.msgs');
    if (nm) nm.scrollTop = nm.scrollHeight;
  });
}
function statusBar() {
  return window.NET ? NET.barHTML() : '';
} // signal banner (js/net.js)
const J = () => F.job || Services.jobs.byId();
function phoneHTML() {
  let inner = '';
  if (F.screen === 'brief') inner = briefHTML();
  else if (F.screen === 'step') inner = stepHTML();
  else inner = syncHTML();
  const coach = F.screen === 'step' && F.coachOpen ? coachHTML() : '';
  return statusBar() + inner + coach + (F.present ? presentHTML() : '');
}
function briefHTML() {
  const j = J();
  return `<div class="ph-head"><div class="ph-head-row"><button class="iconbtn" data-act="home" aria-label="Back to today">‹</button><span class="eyebrow" style="flex:1">${j.real ? 'Started ' + esc(j.time) + ' · ' + esc(j.booked) : 'Today · ' + esc(j.time) + ' appointment'}</span></div><div class="ph-head-row"><h2>${esc(j.home)}</h2>${j.heat ? `<span class="pill ${/Hot/.test(j.heat) ? 'fail' : /Cold/.test(j.heat) ? 'plain' : 'warn'}">${esc(j.heat)}</span>` : ''}</div></div>
  <div class="ph-body"><div class="brief">
    ${
      j.real
        ? `<dl class="kv"><dt>Job</dt><dd class="mono">${esc(j.id)}</dd><dt>Visit type</dt><dd>${esc(j.booked)}</dd>${j.people ? `<dt>${esc(trackDef(trackOf(P)).party)}</dt><dd>${esc(j.people)}</dd>` : ''}<dt>Location</dt><dd>${esc(j.address)}</dd><dt>Process</dt><dd>${esc(P.name)} · v${P.version}</dd><dt>Pod leader</dt><dd>${esc(LEAD)}</dd></dl>`
        : `<dl class="kv"><dt>${esc(trackDef(trackOf(P)).party)}</dt><dd>${esc(j.people)}</dd><dt>Address</dt><dd>${esc(j.address)}</dd><dt>Booked for</dt><dd>${esc(j.booked)}</dd><dt>Process</dt><dd>${esc(P.name)} · v${P.version}</dd><dt>Job</dt><dd class="mono">${esc(j.id.toUpperCase())} (mock)</dd></dl>
    <div class="leadnote"><div class="who"><span class="avatar">MR</span><div><b>${LEAD}</b> <span class="muted">· your sales lead · booked this call</span></div></div>
      <div style="font-size:var(--fs-m)">"${esc(j.leadNote)}"</div></div>`
    }
    ${partHTML()}
    ${listenNote()}
    ${VS.consentHTML()}
    <div class="banner ai"><span>◆</span><span>Coach listens to the conversation, follows every step, and answers in your earbud and on screen. It answers right away when it is sure, and sends anything about discounts, safety or financing to ${LEAD}.</span></div>
  </div></div>
  <div class="ph-foot"><button class="btn primary" data-act="start" style="padding:12px" ${VS.live() && !F.consent ? 'disabled' : ''}>${F.consent === 'yes' && listenMode() !== 'type' ? (VS.live() ? 'Start visit and recording' : 'Start visit and listening') : F.consent ? 'Start visit' : 'Ask for consent first'}</button></div>`;
}
/* What this person checks, prices and turns over, from their trades (js/trades.js). Managers and pod leaders have none. */
function partHTML() {
  const p = Trades.part(Trades.onVisit(), TurnoverRules.get());
  return p && ['tech', 'sales'].includes(trackOf(P))
    ? `<div class="card part" id="myPart"><div class="part-head"><h3>Your part of this visit</h3><span class="pill info">${esc(p.title)}</span></div><dl class="kv"><dt>You check</dt><dd>${esc(p.check)}</dd><dt>You price</dt><dd>${esc(p.price)}</dd><dt>You turn over</dt><dd>${esc(p.over)}</dd></dl></div>`
    : '';
}
function stepHTML() {
  const vs = visibleSteps();
  if (F.idx >= vs.length) F.idx = vs.length - 1;
  const s = vs[F.idx];
  if (P.visit) VISITUI.prepare(s); // The Whole-Home Visit (js/visitui.js)
  if (window.CAPS) CAPS.prepare(s); // reads what is new first, so the whole screen shows the same moment
  if (window.PREP) PREP.prepare(s);
  const stt = stepStatus(s);
  const prog = vs
    .map((x, i) => `<i class="${i < F.idx || stepStatus(x).done ? 'done' : ''} ${i === F.idx ? 'cur' : ''}"></i>`)
    .join('');
  const area = P.visit ? VISITUI.areaHTML(s) : ''; // one area of the home, open in step 6
  if (area) return area;
  const checks = s.fields.filter(f => f.type === 'check');
  const done = checks.filter(isAnswered).length;
  let special = '';
  if (s.special === 'findings') special = findingsHTML();
  if (s.special === 'proposal') special = proposalHTML();
  if (s.special === 'hh' && window.HH) special = HH.stepHTML(s);
  if (P.visit) special = VISITUI.stepHTML(s);
  const big = P.visit ? VISITUI.head(s) : esc(s.title);
  const hidden = P.steps.filter(x => !x.sub && x.cond && x.cond.length && !vs.includes(x));
  return `<div class="ph-head">
    <div class="ph-head-row"><button class="iconbtn" data-act="home" aria-label="Pause visit and go to today">‹</button><span class="eyebrow" style="flex:1">Step ${F.idx + 1} of ${vs.length}${big !== esc(s.title) ? ' · ' + esc(s.title) : ''}${checks.length ? ` · ${done} of ${checks.length} done` : ''}</span>${REAL() ? '' : '<button class="demo" data-act="demofill">Fill demo values</button>'}</div>
    <div class="ph-head-row"><h2>${big}</h2></div>
    <div class="prog">${prog}</div></div>
  ${recBarHTML()}
  <div class="ph-body">
    ${recPanelHTML()}${guideHTML()}${cueHTML()}
    ${F.flags.safety ? `<div class="banner fail"><b>Safety hold.</b>&nbsp;${LEAD} has been alerted. Follow his instructions in Coach.</div>` : ''}
    <div class="goal">${s.time ? `<b>${/^\d/.test(s.time) ? 'About ' : ''}${esc(s.time)}</b>` : ''}${CT(s.goal)}${earnsHTML(s)}</div>${finishLineHTML(s)}${P.visit ? VISITUI.topHTML(s) : ''}${window.PREP ? PREP.cardHTML(s) : ''}${fillinHTML()}${window.BUYERUI ? BUYERUI.cardHTML(s) : ''}${window.QEUI ? QEUI.cardHTML(s) : ''}${window.PREP ? PREP.stripHTML(s) : ''}${window.CAPS ? CAPS.cardsHTML(s) : ''}${keyLinesHTML(s)}${F.consent === 'yes' && (s.fields.some(f => f.type !== 'photo' && f.type !== 'task') || s.special === 'hh') ? AF('strip') : ''}
    ${s.coach ? `<div class="coachtip"><b>Tip</b>${CT(s.coach)}</div>` : ''}
    ${s.id === 's_equip' && F.data.f_systype ? `<div class="banner pass">${hidden.length ? `Skipping ${hidden.map(x => esc(x.title)).join(', ')} for this system type.` : 'All conditional steps apply to this system.'}</div>` : ''}
    ${special}
    ${sendBackHTML(s)}
    ${window.PREP && PREP.on(s) ? '<h3 class="prep-head">Before you go</h3>' : ''}
    ${(window.BUYERUI && BUYER.isStep(s) ? BUYERUI.fields(s) : s.fields)
      .filter(f => itemOn(f, F.data) && !f.own && !f.auto && !(P.visit && VISITUI.drawn(s, f)))
      .filter(f => !(window.CAPS && CAPS.DRAWN.has(f.id)) && !(window.PREP && PREP.on(s) && PREP.DRAWN.has(f.id)))
      .map(fieldHTML)
      .join('')}
    ${whyHTML(s)}
  </div>
  <div class="ph-foot">
    <button class="btn backbtn" data-act="back">${F.idx === 0 ? 'Brief' : 'Back'}</button>
    <button class="coachbtn" data-act="coach" aria-label="Live coach${F.unread ? `, ${F.unread} new` : ''}">Coach${F.unread ? `<span class="badge">${F.unread}</span>` : ''}</button>
    <button class="btn primary" data-act="next">${F.idx === vs.length - 1 ? 'Finish visit' : 'Next'}${stt.missing ? ` <span class="nx-left">(${stt.missing} required left)</span>` : ''}</button>
  </div>${gateHTML(s)}`;
}
// Step text may use company details like {{company_name}}: the value, or an amber "Fill this in" marker if empty.
// Live placeholders like {{reason_1}} show the homeowner's words once captured (step guidance, PR 4).
const CT = t => (window.CompanyProfile ? CompanyProfile.html(t, liveNow()) : esc(t));
const liveNow = () => (window.GUIDE ? GUIDE.live(P.steps, F.data) : {});
/* Step guidance (PR 4): which of the three questions the step builds, its key lines, and "Why this step works". */
function earnsHTML(s) {
  const earns = window.GUIDE && Array.isArray(s.earns) ? s.earns : [];
  if (!earns.length) return '';
  const qs = GUIDE.questions(P);
  return `<div class="earns"><span>Builds</span>${qs.map(q => `<span class="earn ${earns.includes(q.id) ? 'on' : ''}">${esc(q.short || q.text)}</span>`).join('')}</div>`;
}
/* Finish lines (PR 5): the line under the goal, the sheet when Next is tapped early, and step 9's send-back card. */
function finishLineHTML(s) {
  if (!window.EXIT || !EXIT.isOn(s)) return '';
  const ok = EXIT.met(s, F.data);
  return `<div class="finishline ${ok ? 'met' : ''}"><span class="fl-mark" aria-hidden="true">${ok ? '✓' : ''}</span><span><b>Finish line:</b> ${CT(s.exit.text)}${ok ? '<span class="sr">(reached)</span>' : ''}</span></div>`;
}
function gateHTML(s) {
  const g = F.gate;
  if (!g || !window.EXIT || g.sid !== s.id) return '';
  if (g.mode === 'reason') {
    const ok = EXIT.reasonOk(g.reason, g.note);
    return `<div class="gate-bg"></div><section class="gate" role="dialog" aria-modal="true" aria-labelledby="gateH">
      <h2 id="gateH">Why are you moving on?</h2><p class="gate-sub">Pick one. It goes with the visit so your manager can see what happened.</p>
      <div class="gate-reasons" role="radiogroup" aria-label="Reason">${EXIT.REASONS.map(r => `<button role="radio" aria-checked="${g.reason === r.id}" class="${g.reason === r.id ? 'on' : ''}" data-act="gatereason" data-r="${r.id}"><span class="gr-dot" aria-hidden="true"></span>${esc(r.label)}</button>`).join('')}</div>
      <label class="gate-note"><span>A few words${(EXIT.reason(g.reason) || {}).needsNote ? '' : ' (optional)'}</span><input class="input" id="gateNote" data-gnote="1" maxlength="200" value="${esc(g.note || '')}"></label>
      <div class="gate-two"><button class="btn" data-act="gateback">Go back</button><button class="btn primary" data-act="gatego" ${ok ? '' : 'disabled'}>Move on</button></div>
      ${(EXIT.reason(g.reason) || {}).needsNote && !ok ? '<p class="gate-sub">“Something else” needs a few words before Move on works.</p>' : ''}</section>`;
  }
  const open = EXIT.open(s, F.data);
  return `<div class="gate-bg"></div><section class="gate" role="dialog" aria-modal="true" aria-labelledby="gateH">
    <h2 id="gateH">Before you move on</h2>
    <p>The finish line for this step is: <b>${CT(s.exit.text)}</b></p>
    ${open.length ? `<div class="gate-open"><span>Still open</span>${open.map(o => `<div class="gate-item"><span aria-hidden="true"></span>${esc(o.label)}${o.kind === 'equals' ? `: <b>${esc(o.want)}</b>` : ''}</div>`).join('')}</div>` : ''}
    <button class="btn primary big" data-act="gatefinish">Finish this step</button>
    <button class="btn big" data-act="gatemove">Move on anyway</button>
    <p class="gate-sub center">Moving on asks for a short reason. Your manager sees it in the visit review.</p></section>`;
}
function sendBackHTML(s) {
  const sb = window.EXIT ? EXIT.sendBack(s, F.data) : null;
  if (!sb || F.sbStay === s.id + '|' + sb.field + '|' + sb.answer) return '';
  const to = P.steps.find(x => x.id === sb.to);
  if (!to || !visibleSteps().includes(to)) return '';
  const r = window.GUIDE ? GUIDE.live(P.steps, F.data) : {};
  const reasons = ['reason_1', 'reason_2', 'reason_3'].map(k => r[k]).filter(Boolean);
  const f = s.fields.find(x => x.id === sb.field) || {};
  return `<section class="sendback" role="status"><b>Not yet: ${esc(f.label || '')}</b>
    <p>That’s a direction, not a failure. Price waits until they say yes. Go back to ${esc(to.title)} and use what they told you.</p>
    ${reasons.length ? `<div class="sb-words"><span>Their reasons, in their words</span>${reasons.map(esc).join(' · ')}</div>` : ''}
    <div class="sb-acts"><button class="btn primary big" data-act="sendback" data-to="${esc(to.id)}">Go back to ${esc(to.title)}</button><button class="btn big" data-act="sbstay">Stay here</button></div></section>`;
}
function keyLinesHTML(s) {
  if (!window.GUIDE) return '';
  const live = liveNow(),
    r = GUIDE.lines(s, live, P.visit ? VISIT.health() : '');
  if (!r.show.length && !r.held.length) return '';
  const line = l =>
    `<li>${l.when ? `<span class="kl-when">If they say “${esc(l.when)}”</span>` : ''}${CompanyProfile.html(l.text, live)}</li>`;
  return `<section class="keylines" aria-label="Key lines"><div class="kl-head"><h3>Key lines</h3><span>In your own words</span></div>
    ${r.show.length ? `<ol>${r.show.map(line).join('')}</ol>` : ''}
    ${r.held.length ? `<div class="kl-held">${esc(GUIDE.heldNote(r.held))}</div>` : ''}</section>`;
}
function whyHTML(s) {
  if (!window.GUIDE || !GUIDE.hasWhy(s)) return '';
  const open = !!F.whyOpen,
    c = s.checkIn || {},
    qs = GUIDE.questions(P).filter(q => String(c[q.id] || '').trim()),
    watch = GUIDE.list(s.watchOuts);
  const part = (h, body) => `<div class="why-part"><b>${h}</b>${body}</div>`;
  return `<section class="why"><button class="why-toggle" data-act="whytoggle" aria-expanded="${open}"><span>Why this step works</span><span class="why-act">${open ? 'Hide' : 'Show'}</span></button>
    ${
      open
        ? `${String(s.purpose || '').trim() ? part('Purpose', `<p>${CT(s.purpose)}</p>`) : ''}${String(s.psychology || '').trim() ? part('Why it works', `<p>${CT(s.psychology)}</p>`) : ''}${watch.length ? part('Watch out for', `<ul>${watch.map(w => `<li>${CT(w)}</li>`).join('')}</ul>`) : ''}${qs.length ? part('Check-in: what a yes looks like here', `<dl>${qs.map(q => `<dt>${esc(q.short || q.text)}</dt><dd>${CT(c[q.id])}</dd>`).join('')}</dl>`) : ''}`
        : ''
    }</section>`;
}
function fillinHTML() {
  const f = F.fillin && window.CompanyProfile ? CompanyProfile.field(F.fillin) : null;
  if (!f) return '';
  return `<div class="fillcard" role="status"><b>Your company hasn’t filled this in yet</b>
    <span>“${esc(f.marker.charAt(0).toUpperCase() + f.marker.slice(1))}” comes from Admin › Company details in the console. Ask your manager to add it. For now, say it in your own words.</span>
    <div class="fillcard-acts"><button class="btn primary" data-act="fillinok">Got it</button><button class="btn" data-act="fillinremind" data-k="${esc(f.key)}">Remind my manager</button></div></div>`;
}
function photosHTML(f, v) {
  const arr = Array.isArray(v) ? v : [];
  return `<div class="photos">${arr.map(p => `<div class="thumb">${p.src ? `<img src="${p.src}" alt="">` : esc(p.name)}</div>`).join('')}
    ${REAL() ? '' : `<button class="addphoto" data-act="mockphoto" data-fid="${f.id}">+ Photo</button>`}
    <label class="addphoto" style="cursor:pointer" for="file-${f.id}">${REAL() ? '+ Photo' : 'Upload'}</label><input class="filehide" type="file" accept="image/*" id="file-${f.id}" data-file="${f.id}"></div>`;
}
const AF = (fn, k) => (window.AutoFill ? AutoFill[fn](k) : '');
function firstOpenCheck() {
  const s = (P.visit && VISITUI.part()) || curStep();
  const f = s && s.fields.find(x => x.type === 'check' && !(F.data[x.id] || {}).r);
  return f ? f.id : null;
}
function fieldHTML(f) {
  const v = F.data[f.id];
  const star = f.required ? '<span class="star" title="Required">*</span>' : '';
  const help = f.help ? `<div class="q-help">${CT(f.help)}</div>` : '';
  if (f.type === 'check') {
    const d = v || {};
    const oor = f.unit && outOfRange(f, d.v);
    const rng = f.unit
      ? f.min != null && f.max != null && f.min > 0
        ? `${f.min} to ${f.max} ${f.unit}`
        : f.max != null
          ? `max ${f.max} ${f.unit}`
          : f.min != null
            ? `min ${f.min} ${f.unit}`
            : ''
      : '';
    // a Pass folds to one line; Fail and N/A stay open for the note (and photo)
    if (d.r === 'pass' && !(F.openChecks || {})[f.id])
      return `<button class="q qdone" data-act="chkopen" data-fid="${f.id}" aria-label="${esc(f.label)}: Pass. Tap to change"><span class="qdone-t"><b>${esc(f.label)}</b>${d.v != null && d.v !== '' ? `<span class="muted mono">${esc(d.v)} ${esc(f.unit || '')}</span>` : d.note ? `<span class="muted">${esc(d.note)}</span>` : ''}</span><span class="pill pass">✓ Pass</span></button>`;
    const cur = !d.r && f.id === firstOpenCheck();
    return `<div class="q ${d.r === 'fail' ? 'failed' : d.r === 'pass' ? 'passed' : ''}${cur ? ' qcur' : ''}">
      <div class="q-label"><span>${esc(f.label)} ${star}</span><span>${AF('badge', f.id)}${d.r === 'fail' ? '<span class="pill fail">Finding</span>' : ''}</span></div>${AF('sugg', f.id)}${help}
      ${f.unit ? `<div class="reading"><input class="input" inputmode="decimal" id="cv-${f.id}" data-cv="${f.id}" value="${d.v ?? ''}" placeholder="Reading"><span class="mono">${esc(f.unit)}</span><span class="range">${rng ? 'Pass ' + rng : ''}${oor ? ' · <b style="color:var(--fail)">out of range</b>' : ''}</span></div>` : ''}
      <div class="seg"><button data-act="chk" data-fid="${f.id}" data-r="pass" class="${d.r === 'pass' ? 'on-pass' : ''}">Pass</button><button data-act="chk" data-fid="${f.id}" data-r="fail" class="${d.r === 'fail' ? 'on-fail' : ''}">Fail</button><button data-act="chk" data-fid="${f.id}" data-r="na" class="${d.r === 'na' ? 'on-na' : ''}">N/A</button></div>
      ${d.r === 'fail' || d.r === 'na' ? `<input class="input" id="cn-${f.id}" data-cn="${f.id}" value="${esc(d.note || '')}" placeholder="${d.r === 'fail' ? 'What did you find?' : 'Why not applicable?'}">` : ''}
      ${d.r === 'fail' ? photosHTML({ id: f.id + '__ph' }, F.data[f.id + '__ph']) : ''}
    </div>`;
  }
  let ctl = '';
  if (f.from === 'lead_sources') return leadSourceHTML(f, v);
  if (f.type === 'task')
    return `<button class="q task ${v === 'done' ? 'passed' : ''}" data-act="task" data-fid="${f.id}" aria-pressed="${v === 'done'}"><span class="tbox">${v === 'done' ? '✓' : ''}</span><span><span class="q-label" style="margin:0"><span>${esc(f.label)} ${star}</span></span>${help}</span></button>`;
  if (f.type === 'text') ctl = `<input class="input" id="fv-${f.id}" data-fv="${f.id}" value="${esc(v || '')}">`;
  if (f.type === 'longtext')
    ctl = `<textarea class="textarea" id="fv-${f.id}" data-fv="${f.id}" rows="3">${esc(v || '')}</textarea>`;
  if (f.type === 'reading')
    ctl = `<div class="reading"><input class="input" inputmode="decimal" id="fv-${f.id}" data-fv="${f.id}" value="${esc(v ?? '')}"><span class="mono">${esc(f.unit || '')}</span></div>`;
  if (f.type === 'pick' && f.big)
    ctl = `<div class="hintpick">${f.options.map(o => `<button data-act="pick" data-fid="${f.id}" data-o="${esc(o)}" class="${v === o ? 'on' : ''}" aria-pressed="${v === o}"><b>${esc(o)}</b></button>`).join('')}</div>${P.visit ? VISITUI.underHTML(f) : ''}`;
  else if (f.type === 'pick' && f.hints) {
    // options with a hint are large two-line buttons; the rest stay as chips under them
    const btn = o =>
      `<button data-act="pick" data-fid="${f.id}" data-o="${esc(o)}" class="${v === o ? 'on' : ''}" aria-pressed="${v === o}">${f.hints[o] ? `<b>${esc(o)}</b><small>${esc(f.hints[o])}</small>` : esc(o)}</button>`;
    const opts = f.options || [];
    ctl = `<div class="hintpick">${opts
      .filter(o => f.hints[o])
      .map(btn)
      .join('')}</div><div class="chips">${opts
      .filter(o => !f.hints[o])
      .map(btn)
      .join('')}</div>`;
  } else if (f.type === 'pick')
    ctl = `<div class="chips">${(f.options || []).map(o => `<button data-act="pick" data-fid="${f.id}" data-o="${esc(o)}" class="${v === o ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>`;
  if (f.type === 'multi')
    ctl = `<div class="chips">${(f.options || []).map(o => `<button data-act="multi" data-fid="${f.id}" data-o="${esc(o)}" class="${Array.isArray(v) && v.includes(o) ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>`;
  if (f.type === 'photo') ctl = photosHTML(f, v);
  return `<div class="q"><div class="q-label"><span>${CT(f.label)} ${star}</span>${AF('badge', f.id)}</div>${AF('sugg', f.id)}${help}${ctl}</div>`;
}
/** The company's own lead sources (Admin › Company details), one tap. */
function leadSourceHTML(f, v) {
  const names = (CompanyProfile.get().lead_sources || []).map(x => x && x.name).filter(Boolean);
  const chips = names.map(
    o =>
      `<button data-act="pick" data-fid="${f.id}" data-o="${esc(o)}" class="${v === o ? 'on' : ''}" aria-pressed="${v === o}">${esc(o)}</button>`
  );
  return `<div class="q" id="leadSource"><div class="q-label"><span>${CT(f.label)}</span></div>
    ${names.length ? `<div class="chips">${chips.join('')}</div>` : `<div>${CompanyProfile.html('{{lead_sources}}')}</div>`}</div>`;
}
function findingsHTML() {
  const ch = allChecks();
  const p = ch.filter(x => x.d && x.d.r === 'pass').length;
  const fs = findings().sort((a, b) => CATORDER[a.rec.cat] - CATORDER[b.rec.cat]);
  return `${prioReminder('review')}<div class="secthead"><span>What we found</span><button class="btn small ghost" data-act="present">Show homeowner view</button></div>
  <div class="scorebig"><div style="background:var(--pass-soft);color:var(--pass)"><b>${p}</b>passed</div><div style="background:var(--fail-soft);color:var(--fail)"><b>${fs.length}</b>need attention</div><div style="background:var(--surface-2);color:var(--muted)"><b>${ch.length - p - fs.length}</b>N/A or open</div></div>
  ${
    fs.length
      ? fs
          .map(
            x => `<div class="q failed"><div class="q-label"><span>${esc(x.f.label)}</span><span class="pill ${x.rec.cat === 'safety' ? 'fail' : x.rec.cat === 'repair' ? 'warn' : 'info'}">${CATLABEL[x.rec.cat]}</span></div>
    <div class="q-help">${esc(x.d.note || x.f.help)}${x.d.v != null && x.d.v !== '' ? ` · <span class="mono">${esc(x.d.v)} ${esc(x.f.unit || '')}</span>` : ''}</div></div>`
          )
          .join('')
      : '<div class="empty">No failed checks yet. Use "Fill demo values" on the test steps to see findings.</div>'
  }`;
}
function tierHTML(t, inPresent) {
  const sel = F.chosen === t.key;
  return `<div class="tier ${sel ? 'sel' : ''}">
    <div class="tier-head"><h3>${esc(t.name)}</h3>${t.tag ? `<span class="pill info">${t.tag}</span>` : ''}</div>
    <div class="q-help" style="margin:0">${esc(t.sub)}</div>
    ${(() => {
      const pr = priorities();
      const sp = speaksTo(t)
        .filter(k => pr.some(p => p.key === k))
        .sort((a, b) => pr.findIndex(p => p.key === a) - pr.findIndex(p => p.key === b));
      return sp.length
        ? `<div class="speaks"><span>Speaks to what they said:</span>${sp.map(k => `<span class="pill warn">${esc(TOPICS[k].short)}</span>`).join('')}</div>`
        : '';
    })()}
    <div class="lines">${t.lines.map(l => `<div><span>${esc(l.name)}</span><span class="mono">${l.price === 0 ? 'Included' : money(l.price)}</span></div>`).join('')}
    ${t.adj.map(a => `<div class="neg"><span>${esc(a.name)}${a.lead ? ` <span class="pill pass">${LEAD} approved</span>` : ''}</span><span class="mono">−${money(-a.amt)}</span></div>`).join('')}</div>
    <div class="tier-head"><span class="price">${money(t.total)}${t.plusQuote ? '<small style="font-size:var(--fs-s);font-weight:500"> + items quoted on site</small>' : ''}</span>${t.monthly ? `<span class="muted" style="font-size:var(--fs-xs);text-align:right">${t.monthly}</span>` : ''}</div>
    <button class="btn ${sel ? 'primary' : ''}" data-act="choose" data-k="${t.key}">${sel ? 'Chosen' : 'Choose this option'}</button>
  </div>`;
}
function proposalHTML() {
  const pr = proposal();
  if (!pr.fs.length)
    return `<div class="empty">No findings yet, so there is nothing to price.${REAL() ? '' : ' Use "Fill demo values" on the test steps, then come back.'}</div>`;
  return `<div class="secthead"><span>Options for the ${esc(J().home.replace(/ residence$/, ''))} home</span><button class="btn small ghost" data-act="present">Present full screen</button></div>
    ${prioReminder('present')}
    ${
      pr.priced
        ? `<div class="banner ai"><span>◆</span><span>Built from ${pr.fs.length} failed check${pr.fs.length === 1 ? '' : 's'}. Prices come from ${REAL() ? "your company's price book" : 'the sample price book (demo)'}.</span></div>`
        : `<div class="banner warn" id="noPrices"><span>◆</span><span><b>Prices are not set yet.</b> ${esc(LEAD)} sets the price book in the console. Until then every price reads "Quote on site": tell the homeowner you will confirm the price before any work.</span></div>`
    }
    ${pr.tiers.map(t => tierHTML(t)).join('')}`;
}
function presentHTML() {
  const pr = proposal();
  const ch = allChecks();
  const p = ch.filter(x => x.d && x.d.r === 'pass').length;
  return `<div class="present">${statusBar()}<div class="ph-head"><div class="ph-head-row"><h2>Your system check</h2><button class="iconbtn" data-act="present" aria-label="Close">✕</button></div><span class="muted" style="font-size:var(--fs-s)">${esc(J().home.replace(/ residence$/, ''))} home · ${esc(F.data.f_systype || 'System')} · ${F.data.f_age ? esc(F.data.f_age) + ' years old' : ''}</span></div>
   <div class="ph-body">
    <div class="scorebig"><div style="background:var(--pass-soft);color:var(--pass)"><b>${p}</b>points passed</div><div style="background:var(--fail-soft);color:var(--fail)"><b>${pr.fs.length}</b>need attention</div></div>
    ${['safety', 'repair', 'efficiency']
      .map(c => {
        const xs = pr.fs.filter(x => x.rec.cat === c);
        return xs.length
          ? `<div class="secthead"><span>${CATLABEL[c]}</span></div>` +
              xs
                .map(
                  x =>
                    `<div class="q"><div style="display:flex;gap:10px;align-items:center">${(() => {
                      const ph = (F.data[x.f.id + '__ph'] || [])[0];
                      return `<div class="thumb">${ph && ph.src ? `<img src="${ph.src}" alt="">` : 'photo'}</div>`;
                    })()}<div><b>${esc(x.f.label)}</b><div class="q-help" style="margin:0">${esc(x.d.note || x.f.help)}</div></div></div></div>`
                )
                .join('')
          : '';
      })
      .join('')}
    <div class="secthead"><span>Your options</span></div>
    ${pr.tiers.map(t => tierHTML(t, true)).join('')}
   </div></div>`;
}
function coachHTML() {
  const sc = scriptsFor();
  const msgs = F.coach
    .map(m => {
      if (m.from === 'me') return `<div class="msg me"><div class="bubble">${esc(m.text)}</div></div>`;
      if (m.from === 'sys')
        return `<div class="msg sys"><div class="bubble">${m.safety ? '<b style="color:var(--fail)">Safety · </b>' : '↑ '}${esc(m.text)}</div></div>`;
      if (m.from === 'lead')
        return `<div class="msg lead"><div class="who"><span class="avatar">${leadInitials()}</span><b>${esc(LEAD)}</b><span class="pill info">Pod leader</span></div><div class="bubble">${esc(m.text)}</div><div class="msgmeta"><span>Saved as a training example</span></div></div>`;
      return `<div class="msg ai"><div class="who"><span class="avatar ai">AI</span><b>Coach</b><span class="muted" style="font-size:var(--fs-xs)">in ${LEAD}'s style</span></div><div class="bubble">${esc(m.text)}</div><div class="msgmeta"><span class="pill ai">${m.conf}% confident</span><span>Source: ${esc(m.src)}</span></div></div>`;
    })
    .join('');
  return `<div class="scrim" data-act="coach"></div><div class="sheet" role="dialog" aria-label="Coach">
   <div class="sheet-head">${REAL() ? `<span class="avatar">${leadInitials()}</span><h3>Ask ${esc(LEAD)}</h3><span class="pill plain">${window.LIVE && LIVE.leaderOnline && LIVE.leaderOnline() ? 'Console open' : 'Console closed'}</span>` : `<span class="avatar ai">AI</span><h3>Live coach</h3><span class="pill plain">${LEAD} watching</span>`}<button class="iconbtn" data-act="coach" aria-label="Close coach">✕</button></div>
   <div class="sheettabs"><button data-act="stab" data-t="live" aria-pressed="${F.sheetTab !== 'ask'}">Conversation</button><button data-act="stab" data-t="ask" aria-pressed="${F.sheetTab === 'ask'}">${REAL() ? 'Ask ' + esc(LEAD) : 'Ask Coach · ' + LEAD}</button></div>
   ${
     F.sheetTab !== 'ask'
       ? transcriptHTML()
       : `<div class="msgs">${msgs || `<div class="empty">${REAL() ? 'Ask ' + esc(LEAD) + ' anything about this step. Every question goes to ' + esc(LEAD) + '; safety questions are flagged.' : 'Ask anything about this step. Tap a suggestion below to see how Coach answers, and how it hands off to ' + esc(LEAD) + ' when it should.'}</div>`}
   ${F.typing ? `<div class="typing">${F.typing === 'ai' ? 'Coach is drafting…' : REAL() ? 'Waiting for ' + LEAD + '. Keep going; the answer shows here.' : LEAD + ' is typing…'}</div>` : ''}</div>
   ${REAL() ? '' : `<div class="suggest">${sc.map((x, i) => `<button data-act="suggest" data-i="${i}" title="${esc(x.q)}">${esc(x.q)}</button>`).join('')}${SCRIPTS.present !== sc ? `<button data-act="suggestk" data-k="present">${esc(SCRIPTS.present[0].q)}</button>` : ''}</div>`}
   <form class="compose" id="composeForm"><input class="input" id="coachIn" value="${esc(F.draft)}" placeholder="${REAL() ? 'Ask ' + esc(LEAD) + '…' : 'Ask Coach or ' + LEAD + '…'}" autocomplete="off"><button class="btn primary">Send</button></form>`
   }
  </div>`;
}
function salesSyncItems() {
  const vs = visibleSteps();
  const tasks = vs.flatMap(s => s.fields.filter(f => f.type === 'task'));
  const done = tasks.filter(isAnswered).length;
  const d = F.data;
  const photos = Object.keys(d)
    .filter(k => Array.isArray(d[k]) && d[k][0] && d[k][0].name)
    .reduce((t, k) => t + d[k].length, 0);
  return [
    { t: 'Sales checklist', d: `${done} of ${tasks.length} items done, saved to ${ST_SALES}` },
    { t: 'Pain points and priorities', d: (d.f_pains || []).join(', ') || 'None tagged' },
    { t: 'Option and financing', d: `${d.f_option || 'No option recorded'} · ${d.f_fin || 'financing not recorded'}` },
    { t: 'Objections', d: (d.f_obj || []).join(', ') || 'None recorded' },
    {
      t: 'Install handoff',
      d: d.f_install
        ? `Install ${d.f_install}${d.f_handoff ? ' · handoff note written' : ''}`
        : d.f_handoff
          ? 'Handoff note written'
          : 'No install date',
    },
    { t: 'Photos and follow-up', d: `${photos} attachments${d.f_fu ? ` · follow-up ${d.f_fu}` : ''}` },
  ];
}
function salesSummary() {
  const d = F.data;
  const sc = salesScore(F, Object.values(F.fired || {}), null);
  return `Pain points: ${((d.f_pains || []).join(', ') || 'none tagged').toLowerCase()}. Agreed to solve: ${d.f_agreed || 'not recorded'}. Leaned toward: ${d.f_option || 'undecided'}${d.f_fin ? ' (' + d.f_fin.toLowerCase() + ')' : ''}. Objections: ${((d.f_obj || []).join(', ') || 'none recorded').toLowerCase()}. Outcome: ${String(d.f_outcome || 'not recorded').toLowerCase()}${d.f_install ? ', install ' + d.f_install : ''}. Call score ${sc.total}/100 (${sc.tier.name.toLowerCase()}).`;
}
/* ---------- job notes (signed-in visits) ----------
   Nothing is sent to a field service system yet, so a signed-in visit never says "synced". The wrap-up shows the
   job notes; "Finish visit and copy notes" saves the visit and copies them for the tech to paste into the job. */
/** Their #1 priority, their pains in their own words and the upfront agreement, for the job notes (Question Engine). */
function wordsNotes() {
  const r = window.QEUI ? QEUI.record() : null;
  if (!r) return [];
  const out = ['In their words:'];
  if (r.priority) out.push(`- #1 priority: "${r.priority}"`);
  for (const p of r.pains.filter(p => p.quote !== r.priority))
    out.push(
      `- ${{ system: 'System', comfort: 'Comfort', dust: 'Dust', bills: 'Power bills', household: 'Household', repairs: 'Repairs', noise: 'Noise' }[p.topic] || p.topic}: "${p.quote}"${p.person ? ' (' + p.person.replace(/^your /, 'their ') + ')' : ''}`
    );
  if (r.contract)
    out.push(
      `- Upfront agreement (right company, right solution, fair price): ${r.contract === 'agreed' ? 'agreed' : r.contract === 'open' ? 'they raised a concern' : 'asked'}`
    );
  return out.length > 1 ? out : [];
}
/** The tune-up's readings and results, one line each. */
function testNotes() {
  const tested = allChecks().filter(x => x.d && x.d.r);
  if (!tested.length) return [];
  return ['Test results:'].concat(
    tested.map(
      x =>
        `- ${x.f.label}: ${x.d.r === 'pass' ? 'pass' : x.d.r === 'fail' ? 'FAIL' : 'N/A'}${x.d.v != null && x.d.v !== '' ? ' (' + x.d.v + (x.f.unit ? ' ' + x.f.unit : '') + ')' : ''}${x.d.note ? ' · ' + x.d.note : ''}`
    )
  );
}
function jobNotes() {
  const d = F.data,
    j = F.job || {},
    lines = [];
  const add = (k, v) => {
    if (v != null && v !== '' && !(Array.isArray(v) && !v.length))
      lines.push(k + ': ' + (Array.isArray(v) ? v.join(', ') : v));
  };
  lines.push(`Job ${j.id || ''}${j.booked ? ' · ' + j.booked : ''} · ${new Date().toLocaleDateString()}`);
  if (isConv(trackOf(P)) || P.visit) {
    if (P.visit) for (const [k, v] of VISITUI.facts()) add(k, v);
    for (const s of visibleSteps())
      for (const f of s.fields)
        if (!['task', 'photo', 'lead'].includes(f.type) && !f.own && !f.auto && !f.big && itemOn(f, d) && isAnswered(f))
          add(f.label, d[f.id]);
    if (P.visit) lines.push(...testNotes());
    add('Outcome', d.f_outcome);
    add('Next step', d.f_install || d.f_slot || d.f_fu);
    lines.push(...wordsNotes());
    return lines.join('\n');
  }
  add('Equipment', [d.f_systype, d.f_model, d.f_age ? d.f_age + ' years old' : ''].filter(Boolean).join(' · '));
  add('Concern', d.f_concern);
  const pr = priorities()
    .slice(0, 3)
    .map(p => p.short.toLowerCase());
  add(
    'What matters most to them',
    [d.f_priority, ...pr]
      .filter(Boolean)
      .filter((x, i, a) => a.findIndex(y => String(y).toLowerCase() === String(x).toLowerCase()) === i)
      .join(', ')
  );
  lines.push(...wordsNotes());
  lines.push(...testNotes());
  const pp = proposal();
  if (pp.fs.length) {
    lines.push('Recommendations:');
    for (const x of pp.fs)
      lines.push(
        `- ${x.rec.item || 'Repair: ' + x.f.label}${pp.priced && x.rec.price != null ? ' · ' + money(x.rec.price) : ''}`
      );
  }
  if (pp.tiers.length) {
    lines.push('Options shown:');
    for (const t of pp.tiers) lines.push(`- ${t.name}: ${money(t.total)}${F.chosen === t.key ? ' (chosen)' : ''}`);
  }
  add('Objections', d.f_obj);
  add('Outcome', d.f_outcome);
  add('Follow-up', [d.f_fu, d.f_fnotes].filter(Boolean).join(' · '));
  return lines.join('\n');
}
function jobNotesHTML() {
  const s = F.sync,
    outcome = F.data.f_outcome || 'Not recorded',
    sold = outcome === 'Sold today';
  return `<div class="ph-head"><span class="eyebrow">Visit complete</span><div class="ph-head-row"><h2>Wrap-up</h2><span class="pill ${sold ? 'pass' : 'warn'}">${esc(outcome)}</span></div></div>
  <div class="ph-body">
    <div class="q" id="jobNotes"><div class="q-label"><span>Job notes</span><span class="pill plain">Paste into the job</span></div>
      <div class="q-help">Nothing is sent to your field service system from here. Finish the visit to save it and copy these notes, then paste them into the job.</div>
      <pre class="notes" id="jobNotesText" style="white-space:pre-wrap;font:var(--fs-s)/1.45 var(--f-ui);margin:8px 0;max-height:340px;overflow:auto">${esc(jobNotes())}</pre>
      ${
        s && s.copied
          ? `<div class="banner pass" role="status">Visit saved. Notes copied: paste them into the job.</div><button class="btn" data-act="copynotes">Copy the notes again</button>`
          : `<button class="btn primary" data-act="finishcopy">Finish visit and copy notes</button>`
      }</div>
    ${window.FU ? FU.cardHTML() : ''}
    <button class="btn primary" data-act="coachview">See my call score and practice</button>
    <button class="btn" data-act="restart">Done: back to today's jobs</button>
  </div>`;
}
function syncHTML() {
  if (REAL()) return jobNotesHTML();
  if (isConv(trackOf(P)) || P.visit) return salesSyncHTML();
  const pr = proposal();
  const ch = allChecks();
  const tested = ch.filter(x => x.d && x.d.r);
  const tier = pr.tiers.find(t => t.key === F.chosen) || pr.tiers[0];
  const outcome = F.data.f_outcome || 'Not recorded';
  const sold = outcome === 'Sold today';
  const photos = Object.keys(F.data)
    .filter(k => Array.isArray(F.data[k]) && F.data[k][0] && F.data[k][0].name)
    .reduce((t, k) => t + F.data[k].length, 0);
  const items = syncItems(pr, tested, tier, sold, photos);
  const s = F.sync;
  return `<div class="ph-head"><span class="eyebrow">Visit complete</span><div class="ph-head-row"><h2>Wrap-up and sync</h2><span class="pill ${sold ? 'pass' : 'warn'}">${esc(outcome)}</span></div></div>
  <div class="ph-body">
    <div class="q"><div class="q-label"><span>Send to ServiceTitan</span><span class="pill plain">${Services.mode === 'mock' ? 'Simulated' : 'Live'}</span></div>
    <div class="stlist">${items.map((it, i) => `<div class="stitem"><span class="tick ${s && s.done > i ? 'done' : s && s.done === i ? 'busy' : ''}">${s && s.done > i ? '✓' : ''}</span><div><b style="font-weight:600">${esc(it.t)}</b><small>${esc(it.d)}</small></div></div>`).join('')}</div>
    <button class="btn primary" data-act="sync" ${s ? 'disabled' : ''}>${s ? (s.done >= items.length ? 'Synced to ServiceTitan' : 'Syncing…') : 'Sync now'}</button></div>
    <div class="q"><div class="q-label"><span>Follow-up</span></div>
      <dl class="kv"><dt>When</dt><dd>${esc(F.data.f_fu || 'Not set')}</dd><dt>Owner</dt><dd>${sold ? 'Install coordinator' : LEAD}</dd><dt>Why</dt><dd>${esc(F.data.f_fnotes || (sold ? 'Confirm install date' : 'Close open option'))}</dd></dl></div>
    <div class="q"><div class="q-label"><span>Summary for ${LEAD}</span><span class="pill ai">AI draft</span></div>
      <div style="font-size:var(--fs-m)">${esc(summaryText(pr, tested, tier, outcome))}</div></div>
    ${window.FU && s && s.done >= items.length ? FU.cardHTML() : ''}
    <button class="btn primary" data-act="coachview">See my call score and practice</button>
    <button class="btn" data-act="restart">Done: back to today's jobs</button>
  </div>`;
}
function salesSyncHTML() {
  const sales = trackOf(P) === 'sales';
  const items = P.visit ? VISITUI.syncItems() : sales ? salesSyncItems() : convSyncItems();
  const s = F.sync;
  const outcome = F.data.f_outcome || 'Not recorded';
  const sold = outcome === 'Sold today';
  return `<div class="ph-head"><span class="eyebrow">Visit complete</span><div class="ph-head-row"><h2>Wrap-up and sync</h2><span class="pill ${sold ? 'pass' : 'warn'}">${esc(outcome)}</span></div></div>
  <div class="ph-body">
    <div class="q"><div class="q-label"><span>Send to ServiceTitan</span><span class="pill plain">${Services.mode === 'mock' ? 'Simulated' : 'Live'}</span></div>
    <div class="stlist">${items.map((it, i) => `<div class="stitem"><span class="tick ${s && s.done > i ? 'done' : s && s.done === i ? 'busy' : ''}">${s && s.done > i ? '✓' : ''}</span><div><b style="font-weight:600">${esc(it.t)}</b><small>${esc(it.d)}</small></div></div>`).join('')}</div>
    <button class="btn primary" data-act="sync" ${s ? 'disabled' : ''}>${s ? (s.done >= items.length ? 'Synced to ServiceTitan' : 'Syncing…') : 'Sync now'}</button></div>
    <div class="q"><div class="q-label"><span>Next step</span></div>
      <dl class="kv"><dt>${sold ? 'Install' : 'Follow-up'}</dt><dd>${esc((sold ? F.data.f_install : F.data.f_fu) || 'Not set')}</dd><dt>Owner</dt><dd>${sold ? 'Install coordinator' : LEAD}</dd></dl></div>
    <div class="q"><div class="q-label"><span>Summary for ${LEAD}</span><span class="pill ai">AI draft</span></div>
      <div style="font-size:var(--fs-m)">${esc(P.visit ? VISITUI.summary() : sales ? salesSummary() : convSummary())}</div></div>
    ${window.FU && s && s.done >= items.length ? FU.cardHTML() : ''}
    <button class="btn primary" data-act="coachview">See my call score and practice</button>
    <button class="btn" data-act="restart">Done: back to today's jobs</button>
  </div>`;
}
function syncItems(pr, tested, tier, sold, photos) {
  return [
    {
      t: 'Tune-up test results',
      d: `${tested.length} items to ${ST_TEST}: ${tested.filter(x => x.d.r === 'pass').length} pass, ${tested.filter(x => x.d.r === 'fail').length} fail, ${tested.filter(x => x.d.r === 'na').length} N/A, ${tested.filter(x => x.d.v != null && x.d.v !== '').length} readings with units`,
    },
    {
      t: 'Equipment record',
      d: `${F.data.f_systype || 'Type not set'} · ${F.data.f_model || 'model not set'} · ${F.data.f_age ? F.data.f_age + ' yrs' : 'age not set'}`,
    },
    {
      t: 'Estimates',
      d: `${pr.tiers.length} options created${sold ? `, "${tier.name}" marked sold at ${money(tier.total)}` : ''}`,
    },
    { t: 'Photos and signature', d: `${photos} attachments on the job` },
    { t: 'Job summary and tags', d: `Concern, priorities, objections and ${pr.fs.length} finding tags` },
    { t: 'Follow-up task', d: F.data.f_fu ? `Due ${F.data.f_fu}` : 'No date set' },
  ];
}
function summaryText(pr, tested, tier, outcome) {
  const saf = pr.fs.filter(x => x.rec.cat === 'safety').map(x => x.f.label);
  return `${tested.length} points tested, ${pr.fs.length} findings${saf.length ? ` (safety: ${saf.join(', ')})` : ''}. Homeowner cares most about ${String(F.data.f_priority || 'not recorded').toLowerCase()}. Objections: ${(F.data.f_obj || ['none recorded']).join(', ').toLowerCase()}. Chose "${tier.name}" at ${money(tier.total)}. Outcome: ${outcome.toLowerCase()}.${F.leadDiscount ? ' Used your approved 10% sign-today discount.' : ''} System is ${F.data.f_age || '?'} years old; flag for replacement conversation at next visit.`;
}
function recordHTML() {
  const vs = visibleSteps();
  const ch = allChecks();
  const tested = ch.filter(x => x.d && x.d.r);
  const fs = findings();
  const stepsDone = vs.filter(s => stepStatus(s).done).length;
  const missing = vs.slice(0, F.screen === 'step' ? F.idx : vs.length).reduce((t, s) => t + stepStatus(s).missing, 0);
  const ai = F.coach.filter(m => m.from === 'ai').length,
    esc_ = F.coach.filter(m => m.from === 'sys' && m.esc).length;
  const readings = ch.filter(x => x.d && x.d.v != null && x.d.v !== '');
  const pr = proposal();
  const tier = pr.tiers.find(t => t.key === F.chosen);
  return `<div class="card"><div class="rec-top"><div><span class="eyebrow">Live appointment record</span><h2>Alvarez · tune-up</h2></div><span class="muted" style="font-size:var(--fs-s)">What ${LEAD} and ServiceTitan see as the tech works</span></div>
    <div class="stats" style="margin-top:12px">
      <div class="stat"><b>${stepsDone}/${vs.length}</b><span>steps complete</span></div>
      <div class="stat"><b>${tested.length}/${ch.length}</b><span>checks recorded</span></div>
      <div class="stat"><b style="color:${fs.length ? 'var(--fail)' : 'inherit'}">${fs.length}</b><span>findings</span></div>
      <div class="stat"><b>${ai}<span style="font-size:var(--fs-l);color:var(--muted)"> / ${esc_}</span></b><span>AI answered / sent to lead</span></div>
    </div>
    ${missing ? `<div class="banner fail" style="margin-top:12px">Process adherence: ${missing} required item${missing > 1 ? 's' : ''} skipped on earlier steps. ${LEAD} sees this on his board.</div>` : ''}
    ${F.flags.safety ? `<div class="banner fail" style="margin-top:12px"><b>Safety flag raised.</b>&nbsp;${LEAD} alerted.</div>` : ''}
  </div>
  <div class="card"><h3>Test results for ServiceTitan</h3><div class="tip" style="margin-bottom:8px">Saved to the job as "${ST_TEST}" (field name is a placeholder until we map the company's ServiceTitan forms).</div>
    ${tested.length ? `<div class="tbl-wrap"><table><thead><tr><th>Item</th><th>Step</th><th>Result</th><th>Reading</th><th>Note</th></tr></thead><tbody>${tested.map(x => `<tr><td>${esc(x.f.label)}</td><td class="muted">${esc(x.s.title)}</td><td><span class="pill ${x.d.r === 'pass' ? 'pass' : x.d.r === 'fail' ? 'fail' : 'plain'}">${x.d.r === 'na' ? 'N/A' : x.d.r[0].toUpperCase() + x.d.r.slice(1)}</span></td><td class="num">${x.d.v != null && x.d.v !== '' ? esc(x.d.v) + ' ' + esc(x.f.unit || '') : '—'}</td><td class="muted">${esc(x.d.note || '')}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty">Nothing recorded yet. Start the visit in the phone and tap Pass, Fail or N/A, or use "Fill demo values" on each step.</div>`}
  </div>
  <div class="card"><h3>Captured for follow-up</h3>
    <dl class="kv" style="grid-template-columns:150px minmax(0,1fr);margin-top:8px">
      <dt>Concern</dt><dd>${esc(F.data.f_concern || '—')}</dd>
      <dt>System</dt><dd>${esc(F.data.f_systype || '—')}${F.data.f_age ? ` · ${esc(F.data.f_age)} yrs` : ''}</dd>
      <dt>Priority</dt><dd>${esc(F.data.f_priority || '—')}</dd>
      <dt>Objections</dt><dd>${esc((F.data.f_obj || []).join(', ') || '—')}</dd>
      <dt>Option chosen</dt><dd>${pr.fs.length && tier ? `${esc(tier.name)} · ${money(tier.total)}` : '—'}</dd>
      <dt>Outcome</dt><dd>${esc(F.data.f_outcome || '—')}</dd>
      <dt>Follow-up</dt><dd>${esc(F.data.f_fu || '—')}</dd>
    </dl></div>`;
}
