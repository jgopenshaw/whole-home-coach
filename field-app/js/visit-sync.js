/* =========================================================
   Whole-Home Coach visit record (field app)
   ---------------------------------------------------------
   Turns what happens on the phone into database rows, as it
   happens, through the Backend outbox (js/backend.js):
     interactions, consent_events, transcript_segments
     (device_live), step_events, checklist_results,
     coach_events, priorities, options, scores,
     integration_syncs.
   capture() compares the visit with what was already sent
   and queues only what is new, so it is cheap to call often.
   Also: sign-in screen, recording consent flow, starting and
   stopping the recorder (js/recorder.js).
   Off (nothing sent) until the backend is set up and the
   person signed in; the demo keeps working as before.
   ========================================================= */
const VS = (() => {
  const KIND = { tech: 'in_home_visit', sales: 'sales_consult', csr: 'inbound_call', outbound: 'outbound_call' };
  const ROLE_TRACK = { tech: 'tech', sales: 'sales', csr: 'csr', agent: 'outbound' };
  // States where every party to a conversation must agree to recording (in person or by phone; some apply only to
  // one or the other). Whole-Home Coach asks everyone, in every state; this list only labels the visit for the audit trail.
  // Confirm with counsel before relying on it.
  const ALL_PARTY = ['CA', 'CT', 'DE', 'FL', 'IL', 'MD', 'MA', 'MI', 'MT', 'NV', 'NH', 'OR', 'PA', 'WA'];
  const SCRIPT_V = 'consent-v1';
  const SCRIPT =
    "Before we get started: I use an app that records our conversation, so my coach can help me get everything right for you, and so we keep an accurate record of what we found. Is it okay with you, and everyone here, if I record today's visit?";
  const CONFIRM = "Just so it's on the recording: you're okay with me recording our visit today?";

  function live() {
    return Backend.on && !!Backend.me();
  }
  function st() {
    return (
      F.vs ||
      (F.vs = { tx: 0, coach: 0, cons: 0, stepN: 0, at: '', missed: {}, guided: {}, chk: {}, fired: {}, fd: '' })
    );
  }
  function guessState() {
    const j = F.job || {};
    const m = String(j.address || '').match(/,\s*([A-Z]{2})\b(?:\s+\d{5})?\s*$/);
    if (m) return m[1];
    const t = (Backend.me() || {}).tenant;
    return (t && t.states && t.states[0]) || '';
  }

  /* ---------- interaction ---------- */
  function ensure() {
    if (!live() || !F.job) return null;
    if (!F.iid) {
      F.iid = Backend.uuid();
      F.consentState = F.consentState || guessState();
    }
    return F.iid;
  }
  // Customer identity goes to the customers table only; the visit keeps a reference (see docs/DATA_PRIVACY.md)
  function custRef() {
    const j = F.job || {};
    return String(j.customerId || j.id || '');
  }
  function customerRow() {
    const j = F.job || {};
    const a = String(j.address || '');
    const zip = (a.match(/\b(\d{5})(?:-\d{4})?\b(?!.*\d{5})/) || [])[1] || null;
    return {
      external_ref: custRef(),
      name: j.people || (j.real ? 'Customer' : j.home) || 'Customer',
      address: j.real ? null : a || null,
      city: j.city || null,
      phone: j.phone || null,
      email: j.email || null,
      state: F.consentState || guessState() || null,
      postal_code: zip,
    };
  }
  function jobNoPII() {
    const j = F.job || {};
    return {
      id: j.id,
      track: j.track || 'tech',
      time: j.time,
      booked: j.booked,
      heat: j.heat,
      city: j.city || undefined,
      state: j.state || undefined,
    };
  }
  function fieldData() {
    return {
      job: jobNoPII(),
      data: noPhotos(F.data),
      chosen: F.chosen,
      fired: F.fired,
      aiCaught: F.aiCaught,
      guided: F.guided,
      heard: F.heard,
      listen: F.listen,
      process: { id: P.id || null, name: P.name, version: P.version, publishedAt: P.publishedAt || null },
      qe: window.QEUI ? QEUI.record() : undefined,
      written: window.QEUI ? QEUI.written() : undefined,
      captures: window.CAPS ? CAPS.record() : undefined, // what they told us (js/captures.js)
      prepare: window.PREP ? PREP.record() : undefined, // the question to ask better today (js/prepare.js)
      exits: F.exits && Object.keys(F.exits).length ? F.exits : undefined, // finish lines (PR 5)
      turnover: window.TURNS ? TURNS.record() : undefined, // the turnover this visit came from (js/turnover-send.js)
      person: F.person || undefined, // the trades of whoever ran it, as they were that day (js/trades.js)
    }; // their #1 priority and pains in their own words, and the upfront agreement
  }
  function interactionRow(extra) {
    const tr = trackOf(P);
    return Object.assign(
      {
        id: F.iid,
        client_ref: F.iid,
        customer_ref: custRef() || null,
        track: tr,
        kind: KIND[tr] || 'in_home_visit',
        external_job_id: F.job && F.job.id,
        process_snapshot: { id: P.id || null, name: P.name, version: P.version, publishedAt: P.publishedAt || null },
        location_state: F.consentState || null,
        started_at: F.t0 ? new Date(F.t0).toISOString() : new Date().toISOString(),
        status: 'in_progress',
        field_data: fieldData(),
        app_version: (window.CONFIG || {}).APP_VERSION,
        device: { native: !!(window.Rec && Rec.native), ua: navigator.userAgent.slice(0, 160) },
      },
      extra || {}
    );
  }

  /* ---------- diff and queue ---------- */
  function capture(final) {
    if (!live() || !F.iid || !F.job) return;
    const s = st(),
      iid = F.iid;
    // the customer, then the interaction, so every child row has its parent
    if (!s.cust && custRef()) {
      Backend.put('customers', [customerRow()], 'tenant_id,external_ref', false, 'cust:' + custRef());
      s.cust = 1;
    }
    const fd = JSON.stringify(fieldData());
    if (fd !== s.fd || final) {
      s.fd = fd;
      Backend.put('interactions', interactionRow(final || {}), 'id', false, 'int:' + iid);
    }

    if (P.visit && window.HOMES) HOMES.save(s); // the scorecard and home plan, for the next visit
    if (P.visit && window.TURNS) TURNS.save(s); // what this visit hands to someone else

    // consent (append only)
    const cl = F.consentLog || [];
    if (cl.length > s.cons) {
      Backend.put(
        'consent_events',
        cl.slice(s.cons).map(c => Object.assign({ interaction_id: iid }, c)),
        'id',
        true
      );
      s.cons = cl.length;
    }
    // transcript and cues
    if (F.tx.length > s.tx) {
      const segs = [],
        cues = [];
      F.tx.slice(s.tx).forEach((l, k) => {
        const i = s.tx + k;
        if (l.cue) cues.push({ interaction_id: iid, kind: 'cue', actor: 'rule', text: l.cue, client_ref: 'cue:' + i });
        else if (l.text && F.listen !== 'demo') {
          const ms = l.ms != null ? l.ms : 0;
          segs.push({
            interaction_id: iid,
            source: 'device_live',
            start_ms: ms,
            end_ms: ms + Math.round((l.sec || 2) * 1000),
            speaker: 'unknown',
            text: l.text,
            tone: (l.o && l.o.tone) || null,
            engine: 'moonshine:' + (window.Listen ? Listen.modelKey() : ''),
            recording_id: l.rid || null,
            client_ref: 'd:' + i,
          });
        }
      });
      if (segs.length) Backend.put('transcript_segments', segs, 'interaction_id,source,client_ref', true);
      if (cues.length) Backend.put('coach_events', cues, 'interaction_id,client_ref', true);
      s.tx = F.tx.length;
    }
    // coach thread
    if (F.coach.length > s.coach) {
      const rows = F.coach.slice(s.coach).map((m, k) => {
        const kind =
          m.from === 'me'
            ? 'question'
            : m.from === 'ai'
              ? 'ai_answer'
              : m.from === 'lead'
                ? 'leader_message'
                : m.esc
                  ? 'escalation'
                  : 'cue';
        const actor = m.from === 'me' ? 'employee' : m.from === 'ai' ? 'ai' : m.from === 'lead' ? 'leader' : 'rule';
        return {
          interaction_id: iid,
          kind,
          actor,
          text: m.text,
          confidence: m.conf != null ? m.conf / (m.conf > 1 ? 100 : 1) : null,
          payload: Object.assign(
            { src: m.src || null, safety: !!m.safety, train: !!m.train },
            m.cp ? { copilot: m.cp } : {}
          ),
          at: new Date(m.t || Date.now()).toISOString(),
          client_ref: 'co:' + (s.coach + k),
        };
      });
      Backend.put('coach_events', rows, 'interaction_id,client_ref', true);
      s.coach = F.coach.length;
    }
    // live triggers (sales / CSR / call center)
    const fired = Object.entries(F.fired || {}).filter(([k]) => !s.fired[k]);
    if (fired.length) {
      Backend.put(
        'coach_events',
        fired.map(([k, f]) => ({
          interaction_id: iid,
          kind: 'trigger',
          actor: 'rule',
          text: f.text || f.label || k,
          payload: f,
          client_ref: 'tr:' + k,
        })),
        'interaction_id,client_ref',
        true
      );
      fired.forEach(([k]) => (s.fired[k] = 1));
    }
    // steps
    const vs = visibleSteps();
    const at = F.screen === 'step' ? 'step:' + (vs[F.idx] && vs[F.idx].id) : F.screen;
    if (at !== s.at) {
      const rows = [];
      const prevId = s.at.startsWith('step:') ? s.at.slice(5) : null;
      if (prevId) {
        const pi = vs.findIndex(x => x.id === prevId),
          ci = F.screen === 'step' ? F.idx : vs.length;
        if (ci > pi)
          rows.push({
            interaction_id: iid,
            step_id: prevId,
            step_title: (stepById(prevId) || {}).title,
            event: 'completed',
            actor: 'employee',
            client_ref: 'st:' + s.stepN++,
          });
      }
      if (F.screen === 'step' && vs[F.idx])
        rows.push({
          interaction_id: iid,
          step_id: vs[F.idx].id,
          step_title: vs[F.idx].title,
          event: F.returnIdx != null ? 'returned' : 'entered',
          actor: 'employee',
          client_ref: 'st:' + s.stepN++,
        });
      if (rows.length) Backend.put('step_events', rows, 'interaction_id,client_ref', true);
      s.at = at;
    }
    const miss = liveMissed().filter(m => !s.missed[m.sid]);
    if (miss.length) {
      Backend.put(
        'step_events',
        miss.map(m => ({
          interaction_id: iid,
          step_id: m.sid,
          step_title: m.step,
          event: 'missed',
          actor: m.by === 'AI caught' ? 'ai' : 'rule',
          detail: { what: m.what },
          client_ref: 'ms:' + m.sid,
        })),
        'interaction_id,client_ref',
        true
      );
      miss.forEach(m => (s.missed[m.sid] = 1));
    }
    const gd = Object.keys(F.guided || {}).filter(k => !s.guided[k]);
    if (gd.length) {
      Backend.put(
        'step_events',
        gd.map(k => ({
          interaction_id: iid,
          step_id: k,
          step_title: (stepById(k) || {}).title,
          event: 'guided_back',
          actor: 'leader',
          client_ref: 'gb:' + k,
        })),
        'interaction_id,client_ref',
        true
      );
      gd.forEach(k => (s.guided[k] = 1));
    }
    // every answer, reading, check and photo (latest value)
    const chk = [];
    for (const sx of P.steps)
      for (const f of sx.fields || []) {
        const v = F.data[f.id];
        if (v === undefined) {
          if (s.chk[f.id] !== undefined) {
            chk.push(itemRow(sx, f, null));
            delete s.chk[f.id];
          }
          continue;
        }
        const key = JSON.stringify(v);
        if (s.chk[f.id] === key) continue;
        s.chk[f.id] = key;
        chk.push(itemRow(sx, f, v));
      }
    if (chk.length)
      Backend.put(
        'checklist_results',
        chk.map(r => Object.assign({ interaction_id: iid }, r)),
        'interaction_id,step_id,item_id'
      );
    // know your buyer: type labels, question ids and counts for learning (never anyone's words)
    if (window.BUYERUI) BUYERUI.capture(iid);
  }
  function itemRow(s, f, v) {
    const isPhoto = Array.isArray(v) && v[0] && typeof v[0] === 'object' && 'name' in v[0];
    const val = isPhoto ? v.map(x => ({ name: x.name })) : v;
    const r = v && typeof v === 'object' && !Array.isArray(v) ? v.r : null;
    return {
      step_id: s.id,
      item_id: f.id,
      label: f.label,
      kind: f.type,
      value: val === undefined ? null : val,
      passed: r === 'pass' ? true : r === 'fail' ? false : null,
      required: !!f.required,
      unit: f.unit || null,
      st_field: f.st || null,
      updated_at: new Date().toISOString(),
    };
  }

  /* ---------- end of visit: outcome, scores, priorities, options, ServiceTitan record ---------- */
  function finish(payload) {
    if (!live() || !F.iid) return;
    const tr = trackOf(P),
      iid = F.iid;
    let sold = null;
    const rows = [];
    try {
      if (tr === 'sales') {
        const sc = salesScore(F, Object.values(F.fired || {}), null);
        rows.push({
          interaction_id: iid,
          scorecard: 'sales_100',
          total: sc.total,
          max: 100,
          tier: sc.tier && (sc.tier.name || sc.tier.label || String(sc.tier)),
          items: sc.cats,
          strengths: sc.win ? [sc.win.label] : [],
          improvements: (sc.takeaways || []).map(t => t.text || t.label || String(t)),
          scored_by: 'rule',
        });
      }
      {
        const c = compliance(P, F.data, Object.values(F.fired || {})); // every track: required items done (pod checklist completion, review queue)
        rows.push({
          interaction_id: iid,
          scorecard: 'compliance',
          total: c.pct,
          max: 100,
          items: { req: c.req, done: c.done, critical: c.critItems },
          scored_by: 'rule',
        });
      }
      if (tr === 'tech') {
        const sc = scoreCard();
        const ad = sc.cats[0];
        rows.push({
          interaction_id: iid,
          scorecard: 'process_adherence',
          total: ad[1],
          max: 100,
          items: { missed: sc.miss },
          improvements: (sc.miss || [])
            .slice(0, 1)
            .map(m => (typeof m === 'string' ? m : (m.what || '') + (m.step ? ' (' + m.step + ')' : ''))),
          scored_by: 'rule',
        });
        if (sc.sc) {
          const t = sc.sc; // the real 100-point technician score; moments carry times, not words
          rows.push({
            interaction_id: iid,
            scorecard: 'tech_visit',
            total: t.total,
            max: 100,
            tier: t.tier,
            strengths: t.strengths,
            improvements: t.improvements,
            items: { lines: t.lines, missed: t.missed, labeled: t.labeled },
            scored_by: 'rule',
          });
        }
      }
      if (tr === 'tech' || P.visit) {
        const pr = proposal();
        const tier = pr.tiers.find(t => t.key === F.chosen);
        Backend.put(
          'options',
          pr.tiers.map((t, i) => ({
            interaction_id: iid,
            position: i,
            title: t.name,
            price: t.total || null,
            items: t.lines || null,
            chosen: t.key === F.chosen,
          })),
          'interaction_id,position'
        );
        if (/sold/i.test(F.data.f_outcome || '') && tier) sold = tier.total || null;
      }
    } catch (e) {
      console.warn('score', e);
    }
    if (rows.length) Backend.put('scores', rows, 'interaction_id,scorecard,scored_by');
    try {
      const pr = priorities();
      if (pr.length)
        Backend.put(
          'priorities',
          pr.slice(0, 8).map((p, i) => ({
            interaction_id: iid,
            topic: p.key,
            weight: p.score,
            rank: i + 1,
            evidence: p.quotes.slice(0, 6),
            source: 'rule',
          })),
          'interaction_id,topic,source'
        );
    } catch (e) {}
    capture({
      status: 'completed',
      ended_at: new Date().toISOString(),
      outcome: (payload && payload.outcome) || F.data.f_outcome || null,
      summary: (payload && payload.summary) || null,
      sold_amount: sold,
    });
    // the server scores the visit again from the full recording when it arrives; ask now too, so a visit
    // without a recording still gets its server score (function "rescore")
    Backend.call('rescore', { interaction_id: iid });
    // post-call summary and follow-up draft (function "followup"; it waits for the full transcript when one is coming)
    if (window.FU) FU.request(iid);
    // signed-in visits copy the job notes for the tech to paste; nothing claims a sync that did not happen
    if (payload)
      Backend.put(
        'integration_syncs',
        [
          payload.copied
            ? {
                interaction_id: iid,
                system: 'job_notes',
                status: 'copied',
                request: { notes: payload.notes, outcome: payload.outcome || null },
              }
            : { interaction_id: iid, system: 'servicetitan', status: 'simulated', request: payload },
        ],
        'id',
        true
      );
  }

  /* ---------- recording ---------- */
  async function startRecording(onState, onPcm) {
    ensure();
    capture();
    const r = await Rec.start({ interactionId: F.iid, onState, onPcm });
    F.rid = r.id;
    F.recT0 = Date.now();
    return r;
  }
  async function stopRecording() {
    if (window.Rec && Rec.active()) {
      const r = await Rec.stop();
      capture();
      return r;
    }
    return null;
  }

  /* ---------- consent ---------- */
  function logConsent(decision, method, extra) {
    F.consentLog = F.consentLog || [];
    F.consentLog.push(
      Object.assign(
        {
          id: Backend.on ? Backend.uuid() : String(Date.now()),
          decision,
          method,
          parties: F.consentParties || [],
          all_parties: decision === 'granted',
          state: F.consentState || null,
          all_party_state: F.consentState ? ALL_PARTY.includes(F.consentState) : null,
          script_version: SCRIPT_V,
          disclosure_text: method === 'verbal_on_recording' ? CONFIRM : SCRIPT,
          at: new Date().toISOString(),
        },
        extra || {}
      )
    );
  }
  function consentHTML() {
    const tr = trackOf(P),
      phone = ['csr', 'outbound'].includes(tr);
    const stt = F.consentState || guessState() || '';
    const done =
      F.consent === 'yes'
        ? `<div class="banner pass"><span>✓</span><span><b>Recording consent given</b>${(F.consentParties || []).length ? ' by ' + esc(F.consentParties.join(', ')) : ''}. After you start, confirm it once more on the recording.</span></div>`
        : F.consent === 'no'
          ? `<div class="banner warn"><span>✕</span><span><b>Declined.</b> Nothing will be recorded. Coach works from what you type and tap.</span></div>`
          : '';
    return `<div class="q consentq"><div class="q-label"><span>Recording consent <span class="star">*</span></span><span class="pill plain">${phone ? 'Disclosed at call start' : 'Ask before you start'}</span></div>
      <div class="q-help">Read this out loud to everyone who will be part of the conversation. Record only if every one of them says yes.</div>
      <blockquote class="script">"${esc(SCRIPT)}"</blockquote>
      <div class="consent-row"><label class="lbl"><span>Customer's state</span><select class="input" id="consentState">${[
        '',
        ...new Set([stt, ...ALL_PARTY, 'AZ', 'CO', 'GA', 'NC', 'NJ', 'NY', 'OH', 'TN', 'TX', 'UT', 'VA']),
      ]
        .filter((x, i, a) => a.indexOf(x) === i)
        .sort()
        .map(x => `<option value="${x}" ${x === stt ? 'selected' : ''}>${x || 'Choose'}</option>`)
        .join('')}</select></label>
        <label class="lbl" style="flex:1"><span>Who agreed (first names)</span><input class="input" id="consentNames" placeholder="e.g. Karen, Tom" value="${esc((F.consentParties || []).join(', '))}"></label></div>
      ${stt && ALL_PARTY.includes(stt) ? `<div class="tip">${esc(stt)} requires every person's consent. If someone joins later, ask them too.</div>` : ''}
      <div class="chips"><button data-act="consent2" data-o="yes" class="${F.consent === 'yes' ? 'on' : ''}">Everyone agreed</button><button data-act="consent2" data-o="no" class="${F.consent === 'no' ? 'on' : ''}">Someone said no: don't record</button></div>
      ${done}</div>`;
  }
  /** On the step screen while recording: confirm on the recording, add a person, or stop if asked. */
  function consentBarHTML() {
    if (F.consent !== 'yes' || !F.recOn) return '';
    const confirmed = (F.consentLog || []).some(c => c.method === 'verbal_on_recording');
    return `<div class="cue consentbar">${
      confirmed
        ? ''
        : `<div class="cue-h"><span>Say this now, so consent is on the recording</span></div><div>"${esc(CONFIRM)}"</div>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn primary small" data-act="consentok">They said yes</button><button class="btn small danger" data-act="consentstop">They said no: stop</button></div>`
    }
      ${confirmed ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><small class="muted" style="flex:1">Consent on the recording ✓. Someone new joined? Ask them too.</small><button class="btn small" data-act="consentadd">Someone joined</button><button class="btn small danger" data-act="consentstop">Customer asked to stop</button></div>` : ''}</div>`;
  }
  function readConsentInputs() {
    const s = document.getElementById('consentState');
    if (s) F.consentState = s.value || null;
    const n = document.getElementById('consentNames');
    if (n)
      F.consentParties = n.value
        .split(/[,;]+/)
        .map(x => x.trim())
        .filter(Boolean)
        .slice(0, 8);
  }

  /* ---------- sign-in screen ---------- */
  const SI = { email: '', sent: false, busy: false, err: '' };
  // keep the typed email so a screen redraw (for example the save line updating) never wipes it
  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'siEmail') SI.email = e.target.value;
  });
  function signInHTML() {
    return `<div class="page signin"><header class="pagehead"><h1 class="hello" style="margin:0">Sign in to Whole-Home Coach</h1></header>
      <div class="card set"><div class="tip">Use the work email your pod leader added to the team. We email you a 6-digit code, or a sign-in link: open the link on this device and you're in. You stay signed in on this phone.</div>
      <label class="lbl"><span>Work email</span><input class="input" id="siEmail" type="email" autocomplete="email" inputmode="email" value="${esc(SI.email)}" ${SI.sent ? 'disabled' : ''}></label>
      ${SI.sent ? `<label class="lbl"><span>6-digit code from the email</span><input class="input mono" id="siCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8"></label>` : ''}
      ${SI.err || Backend.status().signInError ? `<div class="cue warn" style="margin-top:8px" id="siErr">${esc(SI.err || Backend.status().signInError)}</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">${SI.sent ? `<button class="btn primary" data-act="siverify" ${SI.busy ? 'disabled' : ''}>Sign in</button><button class="btn" data-act="sireset">Use another email</button>` : `<button class="btn primary" data-act="sisend" ${SI.busy ? 'disabled' : ''}>Send me a code</button>`}
      ${!Backend.status().signedIn ? '<button class="btn" data-act="sidemo">Try the demo instead</button>' : ''}</div></div></div>`;
  }
  function needsSignIn() {
    return Backend.on && !Backend.status().signedIn && !Services.store.get('whcoach_demo_ok', false);
  }
  /** After sign-in: name, role and pod code come from the team list. */
  function applyMember() {
    const m = Backend.me();
    if (!m) return;
    Services.store.set('whcoach_tech_name', m.full_name);
    if (m.tenant)
      Services.store.set(
        'whcoach_tenant',
        Object.assign({}, typeof TENANT_DEMO !== 'undefined' ? TENANT_DEMO : {}, {
          id: m.tenant.id,
          name: m.tenant.name,
          units: [],
        })
      );
    const tr = ROLE_TRACK[m.role];
    if (tr && tr !== role()) {
      Services.store.set('whcoach_role', tr);
    }
    if (
      m.team &&
      m.team.pod_code &&
      window.Relay &&
      Relay.normalize(Relay.code()) !== Relay.normalize(m.team.pod_code)
    ) {
      Relay.setCode(m.team.pod_code);
      if (window.LIVE) LIVE.start();
    }
    // real visits use the real microphone, never the demo conversation
    if (Services.transcription.mode() === 'demo') {
      Services.transcription.setMode('mic');
      Services.transcription.setEngine(
        Services.transcription.deviceSupported() || (window.Rec && Rec.native) ? 'device' : 'apple'
      );
    }
  }

  Object.assign(ACT, {
    consent2: a => {
      readConsentInputs();
      const o = a.dataset.o;
      if (o === 'yes') {
        if (F.consent !== 'yes') logConsent('granted', 'verbal');
        F.consent = 'yes';
      } else {
        if (F.consent !== 'no') logConsent('declined', 'verbal');
        F.consent = 'no';
        if (F.recOn) stopListening();
      }
      ensure();
      capture();
      renderField._keep = true;
      renderField();
    },
    consentok: () => {
      logConsent('granted', 'verbal_on_recording', {
        recording_id: F.rid || null,
        offset_ms: F.recT0 ? Date.now() - F.recT0 : null,
      });
      capture();
      refresh();
    },
    consentadd: () => {
      const n = prompt('First name of the person who joined and agreed:');
      if (!n) return;
      F.consentParties = (F.consentParties || []).concat(n.trim());
      logConsent('granted', 'verbal_on_recording', {
        parties: [n.trim()],
        all_parties: false,
        recording_id: F.rid || null,
        offset_ms: F.recT0 ? Date.now() - F.recT0 : null,
      });
      capture();
      refresh();
    },
    consentstop: () => {
      logConsent('revoked', 'verbal', {
        recording_id: F.rid || null,
        offset_ms: F.recT0 ? Date.now() - F.recT0 : null,
      });
      F.consent = 'no';
      stopListening();
      F.micState = null;
      toast('Recording stopped. What was recorded before stays saved.');
      capture();
      refresh();
    },
    sisend: async () => {
      SI.email = (document.getElementById('siEmail').value || '').trim();
      if (!/.+@.+\..+/.test(SI.email)) {
        SI.err = 'Enter your work email.';
        render();
        return;
      }
      SI.busy = true;
      SI.err = '';
      render();
      try {
        await Backend.sendCode(SI.email);
        SI.sent = true;
      } catch (e) {
        SI.err = e.message;
      }
      SI.busy = false;
      render();
    },
    siverify: async () => {
      const code = (document.getElementById('siCode').value || '').trim();
      SI.busy = true;
      SI.err = '';
      render();
      try {
        await Backend.verifyCode(SI.email, code);
        applyMember();
        SI.sent = false;
        toast('Signed in as ' + Backend.me().full_name);
        boot(true);
      } catch (e) {
        SI.err = e.message;
      }
      SI.busy = false;
      render();
    },
    sireset: () => {
      SI.sent = false;
      SI.err = '';
      render();
    },
    sidemo: () => {
      Services.store.set('whcoach_demo_ok', true);
      render();
    },
    signout: async () => {
      if (F.recOn) {
        toast('Stop recording first');
        return;
      }
      if (Backend.status().signedIn) await Backend.signOut();
      Services.store.set('whcoach_demo_ok', false);
      V.view = 'today';
      render();
    },
    uploadnow: () => {
      Backend.flush();
      if (window.Rec) Rec.flush();
      toast('Sending now');
    },
  });

  // keep sending while a visit runs, also when the screen is not being redrawn
  setInterval(() => {
    try {
      if (F.job && F.iid && F.screen !== 'brief') capture();
    } catch (e) {
      console.warn('capture', e);
    }
  }, 3000);

  return {
    live,
    ensure,
    capture,
    finish,
    fieldData, // what the visit row carries (read by tests)
    startRecording,
    stopRecording,
    consentHTML,
    consentBarHTML,
    signInHTML,
    needsSignIn,
    applyMember,
    readConsentInputs,
    ALL_PARTY,
    SCRIPT,
  };
})();
window.VS = VS;
