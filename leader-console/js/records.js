/* =========================================================
   Leader console: real records (needs the backend)
   ---------------------------------------------------------
   Visits : every saved conversation of the pod, newest first.
            Open one to play the recording, read the
            transcript (who said what, click a line to hear
            it), and see consent, steps, checklist, coach
            events and scores. Add a note or your own score.
   Team   : who is in the pod, add people by email (they
            sign in with a 6-digit code), switch people off.
   Sign-in: same email + code as the phones.
   What anyone can see is decided by the database.
   ========================================================= */
/* Practice runs (upgrade 27): this person's last 30 days of practice questions. Scores and habit counts only;
   nothing said in practice is stored. Readable by the person, their pod leader, managers and admins. */
const REC_HABIT = {
  closed: 'Closed questions',
  leading: 'Leading questions',
  stacked: 'Stacked questions',
  trailing_or: 'Trailing "or"',
  move_on: 'Moving on too soon',
  telling: 'Telling, not asking',
  skipped_rung: 'Skipping a rung',
};
const REC_PRACTICE = {};
async function recLoadPractice(mid) {
  if (REC_PRACTICE[mid] !== undefined) return;
  REC_PRACTICE[mid] = 'loading';
  try {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data, error } = await Backend.db()
      .from('practice_runs')
      .select(
        'card,buyer,score,created_at,n_closed,n_leading,n_stacked,n_trailing_or,n_move_on,n_telling,n_skipped_rung'
      )
      .eq('member_id', mid)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(50);
    REC_PRACTICE[mid] = error ? [] : data || [];
  } catch (e) {
    REC_PRACTICE[mid] = [];
  }
  if (RECS.sel && RECS.bundle) renderVisit();
}
function recPracticeHTML(emp) {
  const rows = REC_PRACTICE[emp.id];
  if (rows === undefined) recLoadPractice(emp.id);
  const first = esc((emp.name || '').split(' ')[0] || 'They');
  if (!Array.isArray(rows))
    return `<div class="card" id="recPractice" style="display:grid;gap:8px"><h3>Practice questions</h3><div class="muted">Loading…</div></div>`;
  if (!rows.length)
    return `<div class="card" id="recPractice" style="display:grid;gap:8px"><h3>Practice questions</h3><div class="tip">${first} has not practiced in the last 30 days. Practice is on their phone under Coaching.</div></div>`;
  const avg = Math.round(rows.reduce((t, r) => t + r.score, 0) / rows.length),
    best = Math.max(...rows.map(r => r.score));
  const t = {};
  for (const r of rows) for (const k in REC_HABIT) t[k] = (t[k] || 0) + (r['n_' + k] || 0);
  const habits = Object.keys(t)
    .filter(k => t[k])
    .sort((a, b) => t[b] - t[a])
    .slice(0, 2);
  const bname = k => (window.Questions && Questions.QE_BUYERS[k] ? Questions.QE_BUYERS[k].name : k);
  return `<div class="card" id="recPractice" style="display:grid;gap:8px"><h3>Practice questions</h3>
    <div class="tip">Last 30 days: ${rows.length} run${rows.length > 1 ? 's' : ''}, average ${avg}/100, best ${best}/100. Only scores are kept, never what was said.</div>
    ${habits.length ? `<div>${habits.map(k => `<div class="ins-item"><span><b>${esc(REC_HABIT[k])}</b> ×${t[k]}</span></div>`).join('')}</div>` : ''}
    <div>${rows
      .slice(0, 5)
      .map(
        r =>
          `<div class="ins-item"><span>Card ${esc(r.card)} · ${esc(bname(r.buyer))}</span><span class="src">${r.score}/100 · ${fmtWhen(r.created_at)}</span></div>`
      )
      .join('')}</div></div>`;
}

const RECS = {
  list: null,
  sel: null,
  bundle: null,
  audio: {},
  member: '',
  loading: false,
  err: '',
  team: null,
  src: '',
};

function signedIn() {
  return window.Backend && Backend.status().signedIn;
}
function needsSignIn() {
  return window.Backend && Backend.on && !signedIn();
}
function gated() {
  return needsSignIn() && !Services.store.get('whcoach_console_demo', false);
}
function notLive(what) {
  return `<div class="card" style="max-width:640px"><h3>${what}</h3><div class="tip">${window.Backend && Backend.on ? 'Sign in to see your pod.' : 'Available once the database is connected: set SUPABASE_URL and SUPABASE_ANON_KEY in js/config.js (see backend/README.md). The other tabs keep working with sample data.'}</div></div>`;
}
const fmtMs = ms => {
  ms = Math.max(0, ms | 0);
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const fmtWhen = t =>
  t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

/* ---------- sign-in ---------- */
const CSI = { email: '', sent: false, busy: false, err: '' };
function renderSignIn() {
  $('#app').innerHTML =
    `<div class="card" style="max-width:460px;margin:40px auto;display:grid;gap:10px"><h3>Sign in to the leader console</h3>
    <div class="tip">Use the work email on the team list. We email you a 6-digit code, or a sign-in link: open the link in this browser and you're in.</div>
    <label class="lbl"><span>Work email</span><input class="input" id="csiEmail" type="email" value="${esc(CSI.email)}" ${CSI.sent ? 'disabled' : ''}></label>
    ${CSI.sent ? '<label class="lbl"><span>6-digit code</span><input class="input mono" id="csiCode" inputmode="numeric" maxlength="8"></label>' : ''}
    ${CSI.err || Backend.status().signInError ? `<div class="cue warn" id="csiErr">${esc(CSI.err || Backend.status().signInError)}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${CSI.sent ? `<button class="btn primary" data-act="csiverify" ${CSI.busy ? 'disabled' : ''}>Sign in</button><button class="btn" data-act="csireset">Use another email</button>` : `<button class="btn primary" data-act="csisend" ${CSI.busy ? 'disabled' : ''}>Send me a code</button>`}
    <button class="btn" data-act="csidemo">Look at the demo instead</button></div></div>`;
}

/* ---------- Visits ---------- */
async function loadVisits() {
  RECS.loading = true;
  RECS.err = '';
  let q = Backend.db()
    .from('interaction_list')
    .select('*')
    .order('started_at', { ascending: false, nullsFirst: false })
    .limit(150);
  if (RECS.member) q = q.eq('member_id', RECS.member);
  const { data, error } = await q;
  RECS.loading = false;
  if (error) RECS.err = error.message;
  RECS.list = data || [];
  if (!RECS.team) await loadTeam(true);
}
function renderVisits() {
  if (!signedIn()) {
    $('#app').innerHTML = notLive('Visits');
    return;
  }
  if (RECS.list === null && !RECS.loading) {
    loadVisits().then(() => {
      if (V.view === 'visits') renderVisits();
    });
  }
  if (window.__openVisit) {
    const id = window.__openVisit;
    window.__openVisit = null;
    return openVisit(id);
  } // link from the daily review email
  if (RECS.sel) return renderVisit();
  const ppl = ((RECS.team && RECS.team.members) || []).filter(m => ['tech', 'sales', 'csr', 'agent'].includes(m.role));
  const rows = RECS.list || [];
  const recPill = r =>
    !r.recording_status
      ? '<span class="pill plain">No audio</span>'
      : `<span class="pill ${r.recording_status === 'transcribed' ? 'pass' : r.recording_status === 'failed' ? 'fail' : 'warn'}">${esc({ recording: 'Recording', uploading: 'Uploading', uploaded: 'Audio saved', processing: 'Transcribing', transcribed: 'Transcript ready', failed: 'Audio problem', deleted: 'Deleted' }[r.recording_status] || r.recording_status)}</span>`;
  $('#app').innerHTML =
    `<div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">${esc((Backend.me().team || {}).name || (Backend.me().tenant && Backend.me().tenant.name) || '')}</span><h2 style="font-size:var(--fs-3xl)">Visits</h2></div>
    <div style="display:flex;gap:8px;align-items:center"><select class="input" id="recMember" style="max-width:220px"><option value="">Everyone</option>${ppl.map(m => `<option value="${m.id}" ${RECS.member === m.id ? 'selected' : ''}>${esc(m.full_name)}</option>`).join('')}</select><button class="btn" data-act="recreload">Refresh</button></div></div>
    ${RECS.err ? `<div class="cue warn">${esc(RECS.err)}</div>` : ''}
    ${typeof queueHTML === 'function' ? queueHTML() : ''}
    <div class="card" style="padding:0;overflow:auto"><table class="rtable"><thead><tr><th>When</th><th>Who</th><th>Customer</th><th>Type</th><th>Consent</th><th>Recording</th><th>Length</th><th>Score</th><th>Status</th></tr></thead><tbody>
    ${
      RECS.loading && !rows.length
        ? '<tr><td colspan="9" class="muted">Loading…</td></tr>'
        : rows.length
          ? rows
              .map(
                r => `<tr data-act="recopen" data-id="${r.id}" style="cursor:pointer"><td>${fmtWhen(r.started_at)}</td><td>${esc(r.employee)}</td><td>${esc(r.customer || r.external_job_id || '')}</td><td>${esc((TRACKS[r.track] || {}).name || r.track)}</td>
      <td>${r.consent === 'granted' ? '<span class="pill pass">Yes</span>' : r.consent === 'declined' ? '<span class="pill plain">Declined</span>' : r.consent === 'revoked' ? '<span class="pill warn">Stopped</span>' : '<span class="pill fail">Missing</span>'}</td>
      <td>${recPill(r)}</td><td class="mono">${r.recording_ms ? fmtMs(r.recording_ms) : ''}</td><td>${r.score != null ? Math.round(r.score) : ''}</td><td>${esc(r.status === 'in_progress' ? 'In progress' : r.status === 'completed' ? 'Done' : r.status)}${r.outcome ? ' · ' + esc(r.outcome) : ''}</td></tr>`
              )
              .join('')
          : '<tr><td colspan="9" class="muted">No visits saved yet. They appear here as soon as someone starts a visit on the field app while signed in.</td></tr>'
    }
    </tbody></table></div>`;
}

async function openVisit(id) {
  RECS.sel = id;
  RECS.bundle = null;
  RECS.src = '';
  RECS.sumMsg = '';
  renderVisits();
  const { data, error } = await Backend.db().rpc('interaction_bundle', {
    p_id: id,
    p_transcript_source: RECS.src || null,
  });
  if (error) {
    RECS.err = error.message;
    RECS.sel = null;
    return renderVisits();
  }
  RECS.bundle = data;
  for (const r of data.recordings || [])
    if (r.full_path && !RECS.audio[r.id]) {
      const s = await Backend.db().storage.from('recordings').createSignedUrl(r.full_path, 3600);
      if (s.data) RECS.audio[r.id] = s.data.signedUrl;
    }
  if (V.view === 'visits' && RECS.sel === id) renderVisit();
}
async function reloadTranscript(src) {
  RECS.src = src;
  const { data } = await Backend.db().rpc('interaction_bundle', { p_id: RECS.sel, p_transcript_source: src || null });
  if (data) RECS.bundle = data;
  renderVisit();
}
function renderVisit() {
  const b = RECS.bundle;
  if (!b) {
    $('#app').innerHTML = '<div class="card">Loading the visit…</div>';
    return;
  }
  const i = b.interaction,
    emp = b.employee || {},
    job = (b.field_data || {}).job || {};
  const recs = b.recordings || [];
  const tx = b.transcript || [];
  const srcLabel = {
    server_final: 'Full transcript (after the call, with speakers)',
    server_live: 'Live server text (during the call)',
    device_live: 'Live text from the phone',
    manual: 'Edited',
  };
  const curSrc = (tx[0] && tx[0].source) || '';
  const spk = s =>
    s === 'employee' ? esc(emp.name || 'Employee') : s === 'customer' ? 'Customer' : s === 'other' ? 'Background' : '';
  // lines the server set aside as not part of the visit (TV, radio, other rooms): hidden unless asked for
  const aside = tx.filter(l => l.relevance && l.relevance !== 'conversation');
  const shown = RECS.showBg ? tx : tx.filter(l => !l.relevance || l.relevance === 'conversation');
  const why = l =>
    l.relevance === 'off_topic'
      ? 'AI: not part of the visit'
      : l.relevance_by === 'leader'
        ? 'set aside by a leader'
        : 'far from the phone, not talking with the tech';
  const qual = r => {
    const q = r.audio_quality;
    if (!q) return '';
    const n = (q.background_lines || 0) + (q.off_topic_lines || 0);
    const bgv = (q.speakers || []).filter(x => x.role === 'background').length;
    return n
      ? ` · ${n} background line${n > 1 ? 's' : ''} set aside${bgv ? ' (' + bgv + ' distant voice' + (bgv > 1 ? 's' : '') + ')' : ''}`
      : ' · no background voices found';
  };
  const consent =
    (b.consent || [])
      .map(
        c =>
          `<div class="ins-item"><span><b>${esc({ granted: 'Agreed', declined: 'Declined', revoked: 'Asked to stop' }[c.decision] || c.decision)}</b> · ${esc({ verbal: 'said yes (before recording)', verbal_on_recording: 'confirmed on the recording', on_screen_signature: 'signed on screen', written: 'in writing', prerecorded_disclosure: 'recorded disclosure' }[c.method] || c.method)}${c.parties && c.parties.length ? ' · ' + esc(c.parties.join(', ')) : ''}</span><span class="src">${fmtWhen(c.at)}${c.state ? ' · ' + esc(c.state) + (c.all_party_state ? ' (all-party state)' : '') : ''}</span></div>`
      )
      .join('') || '<div class="cue warn">No consent recorded for this visit.</div>';
  const steps = (b.steps || [])
    .map(
      s =>
        `<div class="ins-item"><span>${esc({ entered: 'Started', completed: 'Finished', missed: 'Missed', guided_back: 'Guided back', returned: 'Went back to', skipped: 'Skipped' }[s.event] || s.event)} <b>${esc(s.step_title || s.step_id)}</b>${s.detail && s.detail.what ? ' · ' + esc(s.detail.what) : ''}</span><span class="src">${new Date(s.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${esc(s.actor)}</span></div>`
    )
    .join('');
  const chk = (b.checklist || [])
    .filter(c => c.value != null)
    .map(
      c =>
        `<div class="ins-item"><span>${c.passed === true ? '✓ ' : c.passed === false ? '✕ ' : ''}${esc(c.label || c.item_id)}</span><span class="src">${esc(typeof c.value === 'object' ? (c.value.r || c.value.v || JSON.stringify(c.value)).toString().slice(0, 60) : String(c.value).slice(0, 60))}</span></div>`
    )
    .join('');
  const coach = (b.coach || [])
    .map(
      c =>
        `<div class="ins-item"><span><b>${esc({ question: 'Asked Coach', ai_answer: 'Coach', leader_message: 'Leader', escalation: 'Sent to leader', cue: 'Cue', trigger: 'Live trigger', guide_back: 'Guided back' }[c.kind] || c.kind)}</b> · ${esc((c.text || '').slice(0, 220))}</span><span class="src">${new Date(c.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>`
    )
    .join('');
  const scores =
    (b.scores || [])
      .map(
        s =>
          `<div class="ins-item"><span><b>${esc({ sales_100: s.scored_by === 'ai' ? 'Sales call score (AI)' : 'Sales call score', tech_visit: 'Technician visit score', compliance: 'Process compliance', process_adherence: 'Process adherence', talk_time: 'Employee talk time %', leader: 'Leader score' }[s.scorecard] || s.scorecard)}</b> · ${s.total != null ? Math.round(s.total) : '–'}${s.max ? ' / ' + s.max : ''}</span><span class="src">${esc(SCORED_BY[s.scored_by] || s.scored_by)}</span></div>`
      )
      .join('') || '<div class="muted">No score yet.</div>';
  const notes = (b.notes || [])
    .map(
      n => `<div class="ins-item"><span>${esc(n.text)}</span><span class="src">${fmtWhen(n.created_at)}</span></div>`
    )
    .join('');
  $('#app').innerHTML =
    `<div class="rec-top" style="margin-bottom:14px"><div><button class="btn small" data-act="recback">‹ All visits</button> <span class="eyebrow">${esc(emp.name || '')} · ${fmtWhen(i.started_at)}</span><h2 style="font-size:var(--fs-2xl)">${esc((b.customer && b.customer.name) || job.home || i.external_job_id || 'Visit')}</h2></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="recjson">Download record (JSON)</button></div></div>
    <div class="ins">
     <div class="card" style="display:grid;gap:10px;grid-column:1/-1"><h3>Recording</h3>
      ${
        recs.length
          ? recs
              .map(
                r => `<div style="display:grid;gap:6px"><div class="tip">${esc({ native_ios: 'iPhone app', native_android: 'Android app', web: 'Browser' }[r.source] || r.source)} · ${r.duration_ms ? fmtMs(r.duration_ms) : 'in progress'} · ${r.chunks_received}${r.chunks_expected ? '/' + r.chunks_expected : ''} pieces received · ${esc(r.status)}${r.error ? ' · ' + esc(r.error) : ''}${(r.gaps || []).length ? ' · ' + r.gaps.length + ' interruption' + (r.gaps.length > 1 ? 's' : '') : ''}${qual(r)}</div>
        ${RECS.audio[r.id] ? `<audio controls preload="metadata" src="${esc(RECS.audio[r.id])}" id="aud_${r.id}" style="width:100%"></audio>` : '<div class="muted">The full audio appears here once every piece has uploaded.</div>'}
        ${['uploaded', 'transcribed', 'failed'].includes(r.status) ? `<div><button class="btn small" data-act="recretx" data-id="${r.id}">Make the full transcript again</button></div>` : ''}</div>`
              )
              .join('')
          : '<div class="muted">No audio for this visit (not recorded, or consent declined).</div>'
      }
     </div>
     ${VISITNUM.visitHTML(i)}
     ${summaryCardHTML(b)}
     ${reviewCardHTML(b)}
     ${typeof buyerVisitCardHTML === 'function' ? buyerVisitCardHTML(b) : ''}
     ${preparedHTML(b)}
     ${toldUsHTML(b)}
     ${visitQuestionsHTML(b)}
     ${finishLinesHTML(b)}
     ${reviewHTML(b)}
     <div class="card" style="display:grid;gap:8px;grid-column:1/-1"><div class="rec-top"><h3>Transcript</h3>
       <select class="input" id="recSrc" style="max-width:340px"><option value="">Best available</option>${Object.keys(
         srcLabel
       )
         .map(k => `<option value="${k}" ${RECS.src === k ? 'selected' : ''}>${srcLabel[k]}</option>`)
         .join('')}</select></div>
      <div class="tip">${tx.length ? esc(srcLabel[curSrc] || '') + '. Click a line to hear it.' : 'No text yet.'}${aside.length ? ` ${aside.length} line${aside.length > 1 ? 's' : ''} set aside as background (TV, radio, other rooms): kept in the record, left out of coaching and AI training. <button class="btn small" data-act="recbg">${RECS.showBg ? 'Hide them' : 'Show them'}</button>` : ''}</div>
      <div class="msgs" style="max-height:420px;overflow:auto">${shown
        .map(l => {
          const bg = l.relevance && l.relevance !== 'conversation';
          return `<div class="tx ${l.speaker === 'employee' ? 'me' : 'ho'}${bg ? ' bg' : ''}" data-act="recseek" data-ms="${l.start_ms}" data-rid="${esc(l.recording_id || '')}" style="cursor:pointer"><span class="sp mono">${fmtMs(l.start_ms)} ${spk(l.speaker)}${l.tone ? ` <span class="tone">${esc(l.tone)}</span>` : ''}${bg ? ` <span class="tone">${esc(why(l))}</span>` : ''}</span><span>${esc(l.text)}</span>${RECS.showBg && l.id && l.speaker !== 'employee' ? `<button class="btn small" data-act="recrel" data-id="${l.id}" data-v="${bg ? 'conversation' : 'background'}">${bg ? 'Part of the visit' : 'Not part of the visit'}</button>` : ''}</div>`;
        })
        .join('')}</div></div>
     <div class="card" style="display:grid;gap:8px"><h3>Recording consent</h3>${consent}</div>
     <div class="card" style="display:grid;gap:8px"><h3>Scores</h3>${scores}
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label class="lbl" style="max-width:120px"><span>Your score (0-100)</span><input class="input" id="recScore" type="number" min="0" max="100"></label><button class="btn" data-act="recscore">Save score</button></div></div>
     <div class="card" style="display:grid;gap:8px"><h3>Process steps</h3>${steps || '<div class="muted">None recorded.</div>'}</div>
     <div class="card" style="display:grid;gap:8px"><h3>Checklist and readings</h3>${chk || '<div class="muted">None recorded.</div>'}</div>
     <div class="card" style="display:grid;gap:8px"><h3>Coach and leader</h3>${coach || '<div class="muted">No coach activity.</div>'}</div>
     ${
       emp.id && ['lead', 'manager', 'admin'].includes((Backend.me() || {}).role)
         ? `<div class="card" id="commitCard" style="display:grid;gap:8px"><h3>7-day commitment for ${esc((emp.name || '').split(' ')[0])}</h3>
      <div class="tip">One habit to work on this week. It shows on their phone under My calls until a newer one replaces it.</div>
      <input class="input" id="recCommit" maxlength="300" placeholder='e.g. Ask "how long do you plan to stay?" on every call' aria-label="Commitment">
      <input class="input" id="recFocus" maxlength="120" placeholder="Focus area (optional), e.g. Discovery" aria-label="Focus area">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn" data-act="reccommit">Save commitment</button>${RECS.commitMsg ? `<span class="tip">${esc(RECS.commitMsg)}</span>` : ''}</div></div>`
         : ''
     }
     ${emp.id ? recPracticeHTML(emp) : ''}
     <div class="card" style="display:grid;gap:8px"><h3>Notes</h3>${notes || '<div class="muted">No notes yet.</div>'}
      <textarea class="input" id="recNote" rows="3" placeholder="Coaching note for this visit"></textarea><div><button class="btn" data-act="recnote">Save note</button></div></div>
    </div>`;
}

/* ---------- What they told us (0.44.0) ----------
   The homeowner's words the rep kept in The Expert in the Room (field_data.captures, js/captures.js on the phone).
   Only on visits that have them; older visits keep the short "In their words" list. */
function toldUsHTML(b) {
  const c = (b.field_data || {}).captures;
  if (!c) return '';
  const quote = t => `“${esc(t)}”`;
  const row = (label, body) => (body ? `<div class="told-row"><b>${label}</b><div>${body}</div></div>` : '');
  const RUNGS = ['facts', 'effect', 'future', 'fix'];
  const ladder = p => {
    if (p.shares) return '<div class="tip">Same topic as the pain above</div>';
    if (!p.topic) return '';
    const at = RUNGS.indexOf(p.rung);
    return `<ol class="told-ladder" aria-label="Ladder">${RUNGS.map((r, i) => `<li class="${i <= at ? 'done' : ''}">${esc(QE_RUNG_LABEL[r])}${i <= at ? ' ✓' : ''}</li>`).join('')}</ol>`;
  };
  const list = v => (Array.isArray(v) ? v : []);
  const reasons = list(c.reasons)
    .map((r, i) => `<div>${i + 1}. ${quote(r.text)}</div>`)
    .join('');
  const pains = list(c.pains)
    .map(
      (p, i) =>
        `<div class="told-pain">${i ? quote(p.text) : `<b>#1 ${quote(p.text)}</b>`}${p.person ? ` · ${esc(String(p.person).replace(/^Their/, 'their'))}` : ''}${p.room ? ` · ${esc(p.room.toLowerCase())}` : ''}${ladder(p)}</div>`
    )
    .join('');
  const parts = list(c.parts)
    .map(
      x =>
        `<span class="pill ${x.done && !(x.of && x.n < x.of) ? 'pass' : 'plain'}">${esc(x.label)}${x.of ? ` ${+x.n || 0} of ${+x.of}` : x.done ? ' ✓' : ''}</span>`
    )
    .join('');
  const missed = list(c.missed);
  return `<div class="card" id="toldUs"><div class="rec-top"><h3>What they told us</h3>${c.lead ? `<span class="muted">Lead source: ${esc(c.lead)}</span>` : ''}</div>
    ${row('Why they called', reasons)}${row('What bothers them', pains)}${row('What they want', c.outcome && quote(c.outcome))}
    ${row('Where to start', c.room && esc(c.room))}${row('People', c.people && esc(c.people))}
    ${row('Priorities', list(c.priorities).map(esc).join(', '))}
    ${row('Discovery', parts && `<div class="told-parts">${parts}</div>${missed.length ? `<div>Not asked: ${missed.map(k => esc(QE_MUST_LABEL[k] || k)).join(', ')}</div>` : ''}`)}</div>`;
}

/* ---------- Prepared for this visit (0.45.0) ----------
   The question the rep picked on the Prepare step (field_data.prepare, js/prepare.js on the phone), the habit it works
   on, and whether they asked it: as the phone heard it, or else in the visit's transcript. */
const PREP_WORK = {
  opening: 'Following openings',
  leading: 'Leading questions',
  closed: 'Closed questions',
  stacked: 'Two questions at once',
  starter: 'Opening people up',
  deeper: 'Going one level deeper',
  own: 'Their own question',
};
function preparedHTML(b) {
  const x = (b.field_data || {}).prepare;
  if (!x || !x.q) return '';
  const said = l =>
    l.speaker === 'employee' && Questions.asks(l.text).some(t => Questions.alike(t, String(x.q), true) >= 0.6);
  const hit = !x.asked && window.Questions ? (b.transcript || []).find(said) : null;
  const result = x.asked
    ? `✓ Asked${x.step ? ' in ' + esc(x.step) : ''}`
    : hit
      ? `✓ Asked at ${esc(fmtMs(hit.start_ms))}`
      : 'Not heard on this visit';
  const row = (label, body) => `<div class="told-row"><b>${label}</b><div>${body}</div></div>`;
  return `<div class="card" id="prepared"><div class="rec-top"><h3>Prepared for this visit</h3></div>
    ${row('Today’s question', `“${esc(x.q)}”`)}${row('Working on', esc(PREP_WORK[x.kind] || PREP_WORK[x.from] || PREP_WORK.own))}
    ${row('Result', `<div class="${x.asked || hit ? 'prep-yes' : ''}">${result}</div>`)}</div>`;
}

/* ---------- Questions on a visit (upgrade 31) ----------
   What the homeowner said, in their words (saved by the phone in field_data.qe), and the questions the employee asked,
   replayed through the Question Engine from the transcript: how many, how many open, how deep each must-ask went,
   and the habits to work on. The full discovery score comes with the call review. */
/** The short list for visits saved before the field captures (0.44.0): what the Question Engine heard. */
const wordsHTML = w => `<span class="eyebrow">In their words</span>
      ${w.priority ? `<div class="qe-pain top"><b>#1 priority</b> “${esc(w.priority)}”</div>` : ''}
      ${(w.pains || [])
        .filter(p => p.quote !== w.priority)
        .map(
          p =>
            `<div class="qe-pain"><b>${esc(QE_MUST_LABEL[p.topic] || p.topic)}</b> “${esc(p.quote)}”${p.person ? ` <span class="muted">· ${esc(String(p.person).replace(/^your /, 'their '))}</span>` : ''}</div>`
        )
        .join('')}`;
function visitQuestionsHTML(b) {
  if (!window.Questions) return '';
  const w = (b.field_data || {}).qe || null,
    i = b.interaction || {},
    data = (b.field_data || {}).data || {};
  const tx = (b.transcript || []).filter(
    l => (!l.relevance || l.relevance === 'conversation') && (l.speaker === 'employee' || l.speaker === 'customer')
  );
  // the same replay the server scores with (rescore, scorecard 'discovery'), here with the lines so a moment can be played
  const d = tx.length
    ? Questions.discoveryScore(
        tx.map(l => ({
          sp: l.speaker === 'employee' ? 'R' : 'H',
          text: l.text,
          at: fmtMs(l.start_ms),
          ms: l.start_ms,
          rid: l.recording_id,
        })),
        {
          track: i.track,
          buyer: data.f_bstyle || (w && w.buyer),
          month: i.started_at ? new Date(i.started_at).getMonth() + 1 : null,
          visit: Questions.visitOf(data),
        }
      )
    : null;
  if (!w && !(d && d.questions)) return '';
  const lineAt = ms => tx.find(l => l.start_ms === ms);
  const seek = (ms, label) => {
    const l = lineAt(ms);
    return `<button class="btn small" data-act="recseek" data-ms="${ms}" data-rid="${esc((l && l.recording_id) || '')}">▶ ${esc(label)}</button>`;
  };
  const top = w && (w.priority || ((w.pains || [])[0] && w.pains[0].quote));
  const words = w
    ? `${(b.field_data || {}).captures ? '' : wordsHTML(w)}
      <div class="tip">Upfront agreement: ${w.contract === 'agreed' ? 'agreed' : w.contract === 'open' ? 'they raised a concern' : w.contract === 'asked' ? 'asked, no clear answer' : 'not set'}${w.buyer && w.buyer !== 'neutral' ? ` · Buyer: ${esc((Questions.QE_BUYERS[w.buyer] || {}).name || w.buyer)}` : ''}</div>
      ${top ? `<div class="tip"><b>Rehash opener:</b> “When we met, you said "${esc(top)}". Is that still going on?”</div>` : ''}`
    : '';
  let disc = '';
  if (d && d.questions) {
    const cls = d.total >= 85 ? 'pass' : d.total >= 70 ? 'warn' : 'fail';
    const bar = p =>
      `<div class="dq-part"><span>${esc(p.label)}</span><span class="dq-bar"><i style="width:${Math.round((100 * p.pts) / p.max)}%"></i></span><b>${p.pts}/${p.max}</b><small class="muted">${esc(p.why)}</small></div>`;
    const must = d.must
      .map(
        m =>
          `<span class="qp-dot${m.asked ? ' on' : ''}${['future', 'fix', 'tie'].includes(m.rung) ? ' deep' : ''}">${esc(m.label || QE_MUST_LABEL[m.k] || m.k)}${m.rung ? ' · ' + esc(QE_RUNG_LABEL[m.rung]) : ''}</span>`
      )
      .join('');
    disc = `<div class="rec-top" style="margin-top:6px"><span class="eyebrow">Discovery</span><span class="pill ${cls}" id="dqTotal">${d.total}/100 · ${esc(d.tier)}</span></div>
      <div class="dq-parts">${d.parts.map(bar).join('')}</div>
      <div class="qp-dots">${must}</div>
      ${d.best ? `<div class="dq-best" id="dqBest"><span class="eyebrow">Best question</span><div>“${esc(d.best.text)}”</div><div class="tip">It opened the most: ${d.best.rung ? esc(QE_RUNG_LABEL[d.best.rung]) + ' rung · ' : ''}${seek(d.best.ms, d.best.at)}</div></div>` : ''}
      ${
        d.missed.length
          ? `<div id="dqMissed"><span class="eyebrow">Missed doors</span>${d.missed
              .map(m => {
                const l = lineAt(m.ms);
                return `<div class="dq-miss"><div>${l ? `They said: “${esc(l.text)}”` : ''} ${seek(m.ms, m.at)}</div>${m.ask ? `<div class="tip"><b>Ask next time:</b> ${esc(m.ask)}</div>` : ''}</div>`;
              })
              .join('')}</div>`
          : d.doors
            ? '<div class="tip">Every opening they gave was followed with a question.</div>'
            : ''
      }`;
  }
  return `<div class="card" id="visitQe" style="display:grid;gap:6px"><h3>Questions</h3>${words}${disc}</div>`;
}

/* ---------- Team ---------- */
async function loadTeam(quiet) {
  const db = Backend.db();
  const [t, m] = await Promise.all([
    db.from('teams').select('*').order('name'),
    db.from('members').select('*').order('full_name'),
  ]);
  RECS.team = { teams: t.data || [], members: m.data || [], err: (t.error || m.error || {}).message || '' };
  if (!quiet && V.view === 'team') renderTeam();
}
function renderTeam() {
  if (!signedIn()) {
    $('#app').innerHTML = notLive('Team');
    return;
  }
  if (!RECS.team) {
    $('#app').innerHTML = '<div class="card">Loading…</div>';
    loadTeam();
    return;
  }
  const me = Backend.me(),
    T = RECS.team;
  const admin = ['admin', 'manager'].includes(me.role);
  const editing = admin && T.members.find(m => m.id === RECS.tradesFor && m.id !== me.id && Trades.of(m));
  if (editing) {
    $('#app').innerHTML = tradesFormHTML(editing);
    return;
  }
  const roles = admin
    ? ['tech', 'sales', 'csr', 'agent', 'lead', 'manager', 'admin', 'analyst']
    : ['tech', 'sales', 'csr', 'agent'];
  const teams = admin ? T.teams : T.teams.filter(t => t.id === me.team_id);
  const byTeam = id => T.members.filter(m => (m.team_id || '') === (id || ''));
  // everyone sees the trades; only managers and admins change them, and never their own (the database checks it too)
  const unpicked = m => m.role === 'sales' && !Trades.of(m).sells.length;
  const waiting = T.members.filter(m => m.active && m.id !== me.id && unpicked(m)).length;
  const trades = m => {
    const p = Trades.of(m);
    if (!p) return '';
    if (unpicked(m)) return '<span class="pill warn">Not picked yet</span>';
    return `<div class="tm-trades">${(p.role === 'tech' ? [p.trade] : p.sells).map(t => `<span class="pill plain">${esc(Trades.name(t))}</span>`).join('')}</div>`;
  };
  const change = m =>
    admin && m.id !== me.id && Trades.of(m)
      ? `<button class="btn small ${unpicked(m) && m.active ? 'primary' : ''}" data-act="tradesedit" data-id="${esc(m.id)}" aria-label="${unpicked(m) ? 'Pick' : 'Change'} trades for ${esc(m.full_name)}">${unpicked(m) ? 'Pick trades' : 'Change trades'}</button>`
      : '';
  const row =
    m => `<tr><td>${esc(m.full_name)}${m.id === me.id ? ' (you)' : ''}</td><td>${esc(m.email)}</td><td>${esc((ROLES[m.role] || {}).name || m.role)}</td><td>${trades(m)}</td><td>${m.user_id ? '<span class="pill pass">Signed in</span>' : '<span class="pill plain">Not yet</span>'}</td>
    <td><div class="tm-acts">${change(m)}${m.id !== me.id && (admin || ['tech', 'sales', 'csr', 'agent'].includes(m.role)) ? `<button class="btn small ${m.active ? '' : 'primary'}" data-act="teamtoggle" data-id="${m.id}">${m.active ? 'Switch off' : 'Switch on'}</button>` : ''}</div></td></tr>`;
  $('#app').innerHTML =
    `<div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">${esc((me.tenant && me.tenant.name) || '')}</span><h2 style="font-size:var(--fs-3xl)">Team</h2></div></div>
    ${T.err ? `<div class="cue warn">${esc(T.err)}</div>` : ''}
    ${admin && waiting ? `<div class="cue warn" id="tradesWaiting" style="margin-bottom:14px"><div><b>${waiting} ${waiting === 1 ? 'salesperson has' : 'salespeople have'} no trades picked yet.</b> Pick what each one is approved to sell. Until then the app holds nothing back for them.</div></div>` : ''}
    <div class="ins">
    ${teams
      .map(
        t => `<div class="card" style="display:grid;gap:8px;grid-column:1/-1"><div class="rec-top"><h3>${esc(t.name)}</h3><span class="pill plain mono" title="Live link code for this pod's phones and console">Pod code ${esc(t.pod_code)}</span></div>
      <table class="rtable"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Trades</th><th>Sign-in</th><th></th></tr></thead><tbody>${byTeam(t.id).map(row).join('') || '<tr><td colspan="6" class="muted">Nobody yet.</td></tr>'}</tbody></table></div>`
      )
      .join('')}
    ${admin && byTeam(null).length ? `<div class="card" style="display:grid;gap:8px;grid-column:1/-1"><h3>Not in a pod</h3><table class="rtable"><tbody>${byTeam(null).map(row).join('')}</tbody></table></div>` : ''}
    <div class="card" style="display:grid;gap:10px;grid-column:1/-1"><h3>Add a person</h3>
     <div class="tip">They install the field app (or open the console), enter this email, and sign in with the 6-digit code we email them. Their name, role and pod come from here.</div>
     <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
      <label class="lbl"><span>Full name</span><input class="input" id="tmName"></label>
      <label class="lbl"><span>Work email</span><input class="input" id="tmEmail" type="email"></label>
      <label class="lbl"><span>Role</span><select class="input" id="tmRole">${roles.map(r => `<option value="${r}">${esc(ROLES[r].name)}</option>`).join('')}</select></label>
      <label class="lbl"><span>Pod</span><select class="input" id="tmTeam">${teams.map(t => `<option value="${t.id}" ${t.id === me.team_id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}${admin ? '<option value="">No pod</option>' : ''}</select></label>
      <button class="btn primary" data-act="teamadd">Add</button></div></div>
    </div>`;
}

/** One person's trades: a technician picks one, a salesperson as many as they are approved for. */
function tradesFormHTML(m) {
  const p = Trades.of(m),
    tech = p.role === 'tech',
    who = esc(m.full_name);
  const opts = tech
    ? Object.entries(TECH_TRADES).map(([t, x]) => [t, Trades.name(t), x.checks, p.trade === t])
    : Object.entries(TRADES).map(([t, x]) => [t, x.name, x.covers, p.sells.includes(t)]);
  return `<div class="card" id="tradesForm" style="display:grid;gap:14px;max-width:640px"><h2 style="font-size:var(--fs-2xl)">${tech ? `What trade is ${who} in?` : `What can ${who} sell?`}</h2>
    <div class="tip">${tech ? 'Technicians have one trade. They fix and price repairs in it, up to your repair limit, and turn over the rest.' : 'Pick every trade they are approved for. They present and price these. Anything else is turned over to another salesperson.'}</div>
    <div class="tm-pick">${opts
      .map(
        ([t, name, sub, on]) =>
          `<label><input type="${tech ? 'radio' : 'checkbox'}" name="tmTrade" value="${t}" ${on ? 'checked' : ''}><span><b>${esc(name)}</b><small>${esc(sub)}</small></span></label>`
      )
      .join('')}</div>
    <label class="lbl" for="tmVouch"><span>One true thing to say about ${who}</span><input class="input" id="tmVouch" maxlength="160" value="${esc(m.vouch || '')}" placeholder="${who} has designed over 400 systems here."></label>
    <div class="tip">Shows when someone turns a job over to ${who}. It has to be true. Write it as a whole sentence, or leave it blank if you’re not sure.</div>
    <div class="cue warn" id="tradesErr" role="alert" hidden></div>
    <div style="display:flex;gap:10px"><button class="btn primary" data-act="tradessave">Save</button><button class="btn" data-act="tradescancel">Cancel</button></div></div>`;
}

/* ---------- actions ---------- */
Object.assign(ACT, {
  csisend: async () => {
    CSI.email = ($('#csiEmail').value || '').trim();
    CSI.busy = true;
    CSI.err = '';
    renderSignIn();
    try {
      await Backend.sendCode(CSI.email);
      CSI.sent = true;
    } catch (e) {
      CSI.err = e.message;
    }
    CSI.busy = false;
    renderSignIn();
  },
  csiverify: async () => {
    CSI.busy = true;
    CSI.err = '';
    const c = ($('#csiCode').value || '').trim();
    renderSignIn();
    try {
      await Backend.verifyCode(CSI.email, c);
      consoleMember();
      CSI.sent = false;
      render();
    } catch (e) {
      CSI.err = e.message;
    }
    CSI.busy = false;
    if (!signedIn()) renderSignIn();
  },
  csireset: () => {
    CSI.sent = false;
    CSI.err = '';
    renderSignIn();
  },
  csidemo: () => {
    Services.store.set('whcoach_console_demo', true);
    render();
  },
  csignin: () => {
    Services.store.set('whcoach_console_demo', false);
    render();
  },
  csignout: async () => {
    await Backend.signOut();
    Services.store.set('whcoach_console_demo', false);
    RECS.list = null;
    RECS.team = null;
    render();
  },
  recreload: () => {
    if (window.RQ) {
      RQ.data = null;
      RQ.loaded = false;
      RQ.err = '';
    }
    RECS.list = null;
    RECS.member = ($('#recMember') || {}).value || '';
    renderVisits();
  },
  recopen: a => {
    RECS.commitMsg = '';
    openVisit(a.dataset.id);
  },
  reccommit: async () => {
    const t = ($('#recCommit').value || '').trim(),
      f = ($('#recFocus').value || '').trim();
    if (!t) return toast('Write the one habit first');
    const { error } = await Backend.db()
      .from('commitments')
      .insert({ member_id: RECS.bundle.employee.id, interaction_id: RECS.sel, text: t, focus: f || null });
    RECS.commitMsg = error ? 'Not saved: ' + error.message : 'Saved. It shows on their phone under My calls.';
    renderVisit();
  },
  recback: () => {
    RECS.sel = null;
    RECS.bundle = null;
    renderVisits();
  },
  recbg: () => {
    RECS.showBg = !RECS.showBg;
    renderVisit();
  },
  recrel: async a => {
    const { error } = await Backend.db().rpc('set_segment_relevance', {
      p_id: +a.dataset.id,
      p_relevance: a.dataset.v,
    });
    if (error) return toast(error.message);
    toast(a.dataset.v === 'conversation' ? 'Moved back into the conversation' : 'Set aside as background');
    reloadTranscript(RECS.src);
  },
  recseek: a => {
    const au = (a.dataset.rid && document.getElementById('aud_' + a.dataset.rid)) || document.querySelector('audio');
    if (au) {
      au.currentTime = (+a.dataset.ms || 0) / 1000;
      au.play().catch(() => {});
    }
  },
  recretx: async a => {
    const r = await Backend.db().functions.invoke('recording?action=retranscribe', {
      body: { recording_id: a.dataset.id },
    });
    toast(
      r.error ? 'Could not start: ' + (r.error.message || r.error) : 'Making the transcript again. Refresh in a minute.'
    );
  },
  recnote: async () => {
    const t = ($('#recNote').value || '').trim();
    if (!t) return;
    const { error } = await Backend.db()
      .from('notes')
      .insert({
        interaction_id: RECS.sel,
        member_id: Backend.me().id,
        about_member_id: RECS.bundle.employee && RECS.bundle.employee.id,
        kind: 'coaching',
        text: t,
      });
    if (error) return toast(error.message);
    toast('Note saved');
    openVisit(RECS.sel);
  },
  recscore: async () => {
    const v = +$('#recScore').value;
    if (!(v >= 0 && v <= 100)) return toast('Enter 0 to 100');
    const { error } = await Backend.db()
      .from('scores')
      .upsert(
        {
          interaction_id: RECS.sel,
          member_id: RECS.bundle.employee && RECS.bundle.employee.id,
          scorecard: 'leader',
          total: v,
          max: 100,
          scored_by: 'leader',
        },
        { onConflict: 'interaction_id,scorecard,scored_by' }
      );
    if (error) return toast(error.message);
    toast('Score saved');
    openVisit(RECS.sel);
  },
  recjson: () => Services.download('visit-' + RECS.sel + '.json', JSON.stringify(RECS.bundle, null, 2)),
  teamadd: async () => {
    const row = {
      full_name: ($('#tmName').value || '').trim(),
      email: ($('#tmEmail').value || '').trim().toLowerCase(),
      role: $('#tmRole').value,
      team_id: $('#tmTeam').value || null,
    };
    if (!row.full_name || !/.+@.+\..+/.test(row.email)) return toast('Enter a name and a work email');
    const { error } = await Backend.db().from('members').insert(row);
    if (error) return toast(/duplicate/.test(error.message) ? 'That email is already on the team list' : error.message);
    toast(row.full_name + ' added. They can sign in now.');
    loadTeam();
  },
  tradesedit: a => {
    RECS.tradesFor = a.dataset.id;
    renderTeam();
    const first = $('#tradesForm input:checked') || $('#tradesForm input');
    if (first) first.focus();
  },
  tradescancel: () => {
    RECS.tradesFor = null;
    renderTeam();
  },
  tradessave: async a => {
    const m = RECS.team.members.find(x => x.id === RECS.tradesFor),
      picked = [...document.querySelectorAll('#tradesForm input:checked')].map(x => x.value),
      tech = m.role === 'tech';
    const say = text => {
      const el = $('#tradesErr');
      if (!el) return toast(text);
      el.textContent = text;
      el.hidden = false;
    };
    if (!picked.length) return say('Pick at least one trade.');
    a.disabled = true;
    const { error } = await Backend.db()
      .rpc('set_member_trades', { p_member: m.id, p_trade: tech ? picked[0] : null, p_sell: tech ? null : picked })
      .then(
        r => r,
        e => ({ error: e })
      );
    const vouch = $('#tmVouch') ? $('#tmVouch').value.trim() : m.vouch || '';
    const second =
      error || vouch === (m.vouch || '')
        ? null
        : (
            await Backend.db()
              .rpc('set_member_vouch', { p_member: m.id, p_text: vouch })
              .then(
                r => r,
                e => ({ error: e })
              )
          ).error;
    a.disabled = false;
    if (error || second) return say('Not saved: ' + (error || second).message);
    RECS.tradesFor = null;
    toast(m.full_name + ': saved. The iPads get it the next time the app opens.');
    await loadTeam();
  },
  teamtoggle: async a => {
    const m = RECS.team.members.find(x => x.id === a.dataset.id);
    const { error } = await Backend.db().from('members').update({ active: !m.active }).eq('id', m.id);
    if (error) return toast(error.message);
    loadTeam();
  },
});
document.addEventListener('change', e => {
  if (e.target.id === 'recMember') {
    RECS.member = e.target.value;
    RECS.list = null;
    renderVisits();
  }
  if (e.target.id === 'recSrc') reloadTranscript(e.target.value);
});

/* After sign-in: the pod's live link code comes from the database, so phones and console match. */
function consoleMember() {
  const m = Backend.me();
  if (!m) return;
  if (m.team && m.team.pod_code && Relay.normalize(Relay.code()) !== Relay.normalize(m.team.pod_code)) {
    Relay.setCode(m.team.pod_code);
    if (window.LINK && LINK.start) LINK.start();
  }
  if (m.tenant)
    Services.store.set('whcoach_tenant', Object.assign({}, TENANT_DEMO, { id: m.tenant.id, name: m.tenant.name }));
  const b = document.querySelector('.brand span');
  if (b) b.textContent = m.tenant ? m.tenant.name : '';
  const f = document.querySelector('.mockflag');
  if (f) {
    f.textContent = 'Signed in: ' + m.full_name;
    f.title = "Signed in to your company's real data.";
  }
  if (m.full_name) LEAD = m.full_name.split(/\s+/)[0]; // the console says whose pod it is: the signed-in leader, not the demo's sample name
}
// keep the open list fresh while visits come in
setInterval(() => {
  if (V.view === 'visits' && signedIn() && !RECS.sel && document.visibilityState === 'visible')
    loadVisits().then(() => {
      if (V.view === 'visits' && !RECS.sel) renderVisits();
    });
}, 30000);

function consoleSaveHTML() {
  const s = Backend.status(),
    L = Backend.notSaved();
  return (
    `<div class="tip">${s.waiting ? s.waiting + ' change' + (s.waiting > 1 ? 's' : '') + ' waiting to send' + (s.error ? ' (' + esc(s.error.slice(0, 90)) + ')' : '') : 'Everything saved'}</div>` +
    (s.storageFull ? `<div class="banner fail" role="alert">${esc(s.storageError)}</div>` : '') +
    (L.length
      ? `<div id="notSaved"><b>Not saved (${L.length})</b><div class="tip">The database would not take these. They are kept on this computer.</div>${L.slice(
          -8
        )
          .map(x => `<div class="tip">${esc(x.what)}: ${esc(x.error)}</div>`)
          .join('')}<button class="btn small primary" data-act="cretrysave">Try again</button></div>`
      : '')
  );
}
function accountHTML() {
  if (!window.Backend || !Backend.on) return '';
  const m = Backend.me();
  return `<div class="card" style="display:grid;gap:10px;grid-column:1/-1"><h3>Account</h3>${m ? `<div class="tip">Signed in as <b>${esc(m.full_name)}</b> (${esc(m.email)}) · ${esc((ROLES[m.role] || {}).name || m.role)} · ${esc((m.team && m.team.name) || 'all pods')} · ${esc((m.tenant && m.tenant.name) || '')}</div>${consoleSaveHTML()}<div><button class="btn" data-act="csignout">Sign out</button></div>` : '<div class="tip">Looking at the demo. Sign in to see your pod\'s real visits and team.</div><div><button class="btn primary" data-act="csignin">Sign in</button></div>'}</div>`;
}

/* ---------- Transcript vocabulary (Settings) ----------
   Words the transcript should get right: brands the company installs, its membership plan and offer names, its
   own job words. Saved for the whole company with set_vocabulary (pod leaders, managers, admins); techs see it
   read-only. The recording function adds the price book's names and built-in terms for the visit's trades. */
const VOCAB = { list: null, busy: false, msg: '', err: false };
async function loadVocab() {
  const { data, error } = await Backend.db().rpc('get_vocabulary');
  VOCAB.list = error ? [] : Array.isArray(data) ? data : [];
  VOCAB.msg = error ? 'Could not load the word list: ' + error.message : '';
  VOCAB.err = !!error;
}
function vocabHTML() {
  if (!signedIn()) return '';
  if (VOCAB.list === null) {
    VOCAB.list = [];
    loadVocab().then(() => {
      if (V.view === 'settings') renderSettings();
    });
  }
  const lead = ['lead', 'manager', 'admin'].includes((Backend.me() || {}).role);
  return `<div class="card" id="vocabCard" style="display:grid;gap:10px;grid-column:1/-1"><h3>Transcript vocabulary</h3>
    <div class="tip">Words the transcript should get right: the brands you install, your membership plan and offer names, the job words your techs use. One per line. Already included: common brands, parts and test words for each trade on the visit (heating and cooling, water heaters, water treatment, electrical panels, insulation, air quality), and the option and plan names in your price book. Changes apply to the next recording.</div>
    <textarea class="input" id="vocabText" rows="6" ${lead ? '' : 'disabled aria-readonly="true"'} placeholder="Comfort Club&#10;Peace of Mind Plan&#10;Pure Air whole-home filter">${esc((VOCAB.list || []).join('\n'))}</textarea>
    ${VOCAB.msg ? `<div class="tip" ${VOCAB.err ? 'role="alert"' : 'role="status"'}>${esc(VOCAB.msg)}</div>` : ''}
    ${lead ? `<div><button class="btn primary" data-act="vocabsave" ${VOCAB.busy ? 'disabled' : ''}>${VOCAB.busy ? 'Saving…' : 'Save words'}</button></div>` : '<div class="tip">Your pod leader sets these.</div>'}</div>`;
}
Object.assign(ACT, {
  vocabsave: async () => {
    const terms = ($('#vocabText').value || '')
      .split(/\n+/)
      .map(s => s.trim())
      .filter(Boolean); // the server also splits commas
    VOCAB.busy = true;
    VOCAB.msg = '';
    renderSettings();
    const { data, error } = await Backend.db().rpc('set_vocabulary', { p_terms: terms });
    VOCAB.busy = false;
    if (error) {
      VOCAB.msg = 'Not saved: ' + error.message;
      VOCAB.err = true;
    } else {
      VOCAB.list = Array.isArray(data) ? data : [];
      VOCAB.err = false;
      VOCAB.msg = `Saved ${VOCAB.list.length} word${VOCAB.list.length === 1 ? '' : 's'}.`;
    }
    renderSettings();
  },
});

/* ---------- Review card (visit page) ----------
   The visit's score (the leader's own, then the full-recording score, then the phone's), what went well and what
   to work on, the customer's top priorities with a play button into the recording, options shown and chosen,
   missed steps, talk time, and every score line with the moment it came from. "Score again" asks the server
   to score the visit again from everything saved (function "rescore"). Moments carry a time and a recording,
   never words: the line shown beside a moment comes from the transcript. */
const REVIEW = { busy: false, msg: '' };
const SCORED_BY = {
  leader: 'Your score',
  transcript: 'From the full recording',
  ai: 'From the AI review',
  rule: 'From the phone',
};
function recOffset(b, rid) {
  const r = (b.recordings || []).find(x => x.id === rid);
  const t0 = Date.parse(b.interaction.started_at || '') || 0;
  return r && t0 ? Math.max(0, Date.parse(r.started_at) - t0) : 0;
}
function lineAt(b, ms, rid) {
  // the transcript line at a visit moment (within 4 s), for the words beside a moment
  let best = null,
    gap = 4000;
  for (const l of b.transcript || []) {
    const at = l.start_ms + (l.recording_id ? recOffset(b, l.recording_id) : 0);
    const g = Math.abs(at - ms);
    if ((!rid || !l.recording_id || l.recording_id === rid) && g < gap) {
      gap = g;
      best = l;
    }
  }
  return best;
}
function playBtn(m, label) {
  return m && m.ms != null
    ? `<button class="btn small" data-act="recplay" data-ms="${m.ms}" data-rid="${esc(m.rid || '')}" aria-label="Play ${esc(label || 'this moment')} at ${esc(m.at || '')}">▶ ${esc(m.at || '')}</button>`
    : m && m.at
      ? `<span class="src">${esc(m.at)}</span>`
      : '';
}
function bestScore(b) {
  const ord = { leader: 0, transcript: 1, ai: 2, rule: 3 };
  const main = (b.scores || [])
    .filter(s => ['leader', 'tech_visit', 'sales_100'].includes(s.scorecard))
    .sort((x, y) => ord[x.scored_by] - ord[y.scored_by] || (x.scorecard === 'tech_visit' ? -1 : 1));
  return (
    main[0] ||
    (b.scores || []).filter(s => s.scorecard === 'compliance').sort((x, y) => ord[x.scored_by] - ord[y.scored_by])[0] ||
    null
  );
}
/* Finish lines (PR 5): which steps the rep finished, where they moved on early and why, and step 9 send-backs.
   Saved by the phone in field_data.exits; nothing shows for a visit without finish lines. */
function finishLinesHTML(b) {
  if (!window.EXIT) return '';
  const r = EXIT.review((b.field_data || {}).exits);
  if (!r.rows.length) return '';
  const num = x => String(x.n || '').padStart(2, '0');
  const notable = r.rows.filter(x => !x.met || (x.sentBack || []).length);
  const row = x => {
    const moved = !x.met && x.reason;
    const back = x.sentBack || [];
    const tag = moved
      ? 'Moved on anyway'
      : back.length
        ? `Sent back ${back.length === 1 ? 'once' : back.length + ' times'}`
        : x.met
          ? 'Reached'
          : 'Not reached';
    return `<div class="fl-row ${moved ? 'moved' : ''}"><div class="fl-top"><b>${esc(num(x))} ${esc(x.title)}</b><span class="fl-tag">${esc(tag)}</span></div>
      <span class="muted">Finish line: ${esc(x.text)}${(x.open || []).length && !x.met ? ` Still open: ${esc(x.open.join(', '))}.` : ''}</span>
      ${moved ? `<span>Reason: <b>${esc(x.reasonLabel || x.reason)}</b>${x.note ? ` · “${esc(x.note)}”` : ''}</span>` : ''}
      ${back.length ? `<span class="muted">${back.map(y => `“${esc(y.answer)}” → ${esc(y.to)}`).join('; ')}</span>` : ''}</div>`;
  };
  const metOnly = r.rows.filter(x => x.met && !(x.sentBack || []).length);
  return `<div class="card" id="finishLines" style="display:grid;gap:12px;grid-column:1/-1">
    <div class="rec-top"><h3>Finish lines</h3><span class="muted">${esc(r.summary)}</span></div>
    ${notable.length ? `<div class="fl-rows">${notable.map(row).join('')}</div>` : '<div class="muted">Every step reached its finish line.</div>'}
    ${metOnly.length ? `<div class="fl-met" aria-label="Reached">${metOnly.map(x => `<span>${esc(num(x))} ✓</span>`).join('')}</div>` : ''}
  </div>`;
}
function reviewHTML(b) {
  const sc = bestScore(b);
  const detail =
    (b.scores || []).find(s => s.scorecard === (sc && sc.scorecard) && s.scored_by === 'transcript') ||
    (b.scores || []).find(s => s.scorecard === (sc && sc.scorecard) && s.items && (s.items.lines || s.items.cats)) ||
    sc;
  const talk =
    ((b.scores || []).find(s => s.scorecard === 'talk_time') || {}).items ||
    (detail && detail.items && detail.items.talk) ||
    null;
  const pr = (b.priorities || []).filter(p => p.source === 'transcript').length
    ? (b.priorities || []).filter(p => p.source === 'transcript')
    : b.priorities || [];
  const topics = window.Scoring ? Scoring.SCORE_TOPICS : {};
  const col = n => (n >= 85 ? 'var(--pass)' : n >= 70 ? 'var(--warn)' : 'var(--fail)');
  const lines =
    detail && detail.items ? detail.items.lines || (detail.items.cats || []).flatMap(c => c.items || []) : [];
  const missed = (detail && detail.items && detail.items.missed) || [];
  const opts = b.options || [];
  const money = n => (n == null ? '' : '$' + Math.round(+n).toLocaleString('en-US'));
  const said = m => {
    if (!m || m.ms == null) return '';
    const l = lineAt(b, m.ms, m.rid);
    return l ? `<div class="muted" style="font-size:var(--fs-xs)">"${esc(String(l.text).slice(0, 160))}"</div>` : '';
  };
  return `<div class="card" id="reviewCard" style="display:grid;gap:12px;grid-column:1/-1">
    <div class="rec-top"><h3>Review</h3><div style="display:flex;gap:8px;align-items:center">${REVIEW.msg ? `<span class="muted" role="status">${esc(REVIEW.msg)}</span>` : ''}<button class="btn" data-act="rescore" ${REVIEW.busy ? 'disabled' : ''}>${REVIEW.busy ? 'Scoring…' : 'Score again'}</button></div></div>
    ${
      sc
        ? `<div style="display:flex;gap:18px;align-items:baseline;flex-wrap:wrap"><span class="price" style="font-size:var(--fs-3xl);color:${col(sc.total)}">${Math.round(sc.total)}<span style="font-size:var(--fs-xl);color:var(--muted)"> / ${sc.max || 100}</span></span>
      <span class="pill ${sc.total >= 85 ? 'pass' : sc.total >= 70 ? 'warn' : 'fail'}">${esc(sc.tier || (sc.total >= 85 ? 'Strong' : sc.total >= 70 ? 'Developing' : 'At risk'))}</span>
      <span class="muted">${esc({ tech_visit: 'Technician visit score', sales_100: 'Sales call score', compliance: 'Process compliance' }[sc.scorecard] || sc.scorecard)} · ${esc(SCORED_BY[sc.scored_by] || sc.scored_by)}</span></div>`
        : '<div class="muted">No score yet. The visit is scored when the phone finishes it and again when the full recording arrives.</div>'
    }
    <div class="ins">
     <div style="display:grid;gap:6px"><b>What they did well</b>${((detail && detail.strengths) || []).map(t => `<div class="ins-item"><span>${esc(t)}</span></div>`).join('') || '<div class="muted">Nothing scored full marks.</div>'}</div>
     <div style="display:grid;gap:6px"><b>What to work on</b>${((detail && detail.improvements) || []).map(t => `<div class="ins-item"><span>${esc(t)}</span></div>`).join('') || '<div class="muted">Nothing to fix from this visit.</div>'}</div>
     <div style="display:grid;gap:6px"><b>What mattered most to the customer</b>${
       pr
         .slice(0, 3)
         .map(p => {
           const q = (p.evidence || [])[0];
           return `<div class="ins-item" data-topic="${esc(p.topic)}"><span><b>${esc((topics[p.topic] || {}).label || p.topic)}</b> · said ${(p.evidence || []).length}×${(p.evidence || []).some(e => e.loud || e.tone) ? ', with emphasis' : ''}${q && q.text ? `<div class="muted" style="font-size:var(--fs-xs)">"${esc(String(q.text).slice(0, 160))}"</div>` : ''}</span>${playBtn(q, (topics[p.topic] || {}).short)}</div>`;
         })
         .join('') || '<div class="muted">No customer priorities heard yet.</div>'
     }</div>
     <div style="display:grid;gap:6px"><b>Options shown</b>${opts.map(o => `<div class="ins-item"><span>${o.chosen ? '<span class="pill pass">Chosen</span> ' : ''}${esc(o.title)}</span><span class="src">${money(o.price)}</span></div>`).join('') || '<div class="muted">No options recorded.</div>'}</div>
     <div style="display:grid;gap:6px"><b>Missed steps</b>${missed.map(m => `<div class="ins-item"><span><b>${esc(m.step)}</b> · ${esc((m.items || []).join(', '))}</span></div>`).join('') || '<div class="muted">Every required item recorded.</div>'}</div>
     <div style="display:grid;gap:6px"><b>Talk time</b>${
       talk && talk.employee_pct != null
         ? `<div class="ins-item"><span>${esc((b.employee || {}).name || 'Employee')} talked ${talk.employee_pct}%, the customer ${100 - talk.employee_pct}%</span></div>
       <div class="ins-item"><span>Longest stretch without the customer: ${fmtMs(talk.longest_ms || 0)}</span>${playBtn(talk.longest_at, 'longest stretch')}</div>
       <div class="ins-item"><span>Talked over the customer ${talk.talkovers || 0}×</span>${playBtn((talk.talkover_at || [])[0], 'a talk-over')}</div>`
         : '<div class="muted">Needs the full recording with speakers.</div>'
     }</div>
    </div>
    ${lines.length ? `<div style="display:grid;gap:6px"><b>Every score line</b>${lines.map(l => `<div class="ins-item"><span><b>${esc(l.label)}</b> <span class="mono">${l.pts} / ${l.max}</span> · ${esc(l.why || '')}${said(l.moment)}</span>${playBtn(l.moment, l.label)}</div>`).join('')}</div>` : ''}
  </div>`;
}
Object.assign(ACT, {
  recplay: a => {
    const b = RECS.bundle,
      ms = +a.dataset.ms || 0,
      rid = a.dataset.rid || '';
    const au = (rid && document.getElementById('aud_' + rid)) || document.querySelector('audio');
    if (!au) return toast('The audio is not ready yet.');
    au.currentTime = Math.max(0, ms - (rid ? recOffset(b, rid) : 0)) / 1000;
    au.play().catch(() => {});
    au.scrollIntoView({ block: 'center' });
  },
  rescore: async () => {
    if (!RECS.sel) return;
    REVIEW.busy = true;
    REVIEW.msg = '';
    renderVisit();
    const { data, error } = await Backend.db().functions.invoke('rescore', { body: { interaction_id: RECS.sel } });
    REVIEW.busy = false;
    REVIEW.msg =
      error || (data && data.error)
        ? 'Could not score it again: ' + ((data && data.error) || error.message)
        : 'Scored again just now.';
    const r = await Backend.db().rpc('interaction_bundle', { p_id: RECS.sel, p_transcript_source: RECS.src || null });
    if (r.data) RECS.bundle = r.data;
    if (V.view === 'visits') renderVisit();
  },
});

/* ---------- Post-call summary and follow-up draft (written by functions/followup, upgrade 15) ---------- */
function summaryCardHTML(b) {
  const ins = b.insights || [];
  const sm = (ins.filter(x => x.kind === 'summary' && x.source === 'ai').pop() || {}).payload;
  const fu = (ins.filter(x => x.kind === 'communication' && x.source === 'ai').pop() || {}).payload;
  const again = `<button class="btn small" data-act="recsum" ${RECS.sumBusy ? 'disabled' : ''}>${sm ? 'Write it again' : 'Write it now'}</button>`;
  const head = `<div class="rec-top"><h3>Summary and follow-up${sm ? ' <span class="pill ai">AI</span>' : ''}</h3>${again}</div>`;
  if (!sm)
    return `<div class="card" id="sumCard" style="display:grid;gap:8px;grid-column:1/-1">${head}<div class="muted">${RECS.sumMsg ? esc(RECS.sumMsg) : 'Written by AI a few minutes after the recording uploads, or when the visit is finished if there is no recording. Needs the Claude key on the server.'}</div></div>`;
  const urg = { safety: ['fail', 'Safety'], now: ['fail', 'Now'], soon: ['warn', 'Soon'], watch: ['plain', 'Watch'] };
  const li = t => `<div class="ins-item"><span>${t}</span></div>`;
  return `<div class="card" id="sumCard" style="display:grid;gap:8px;grid-column:1/-1">${head}
    <div style="font-weight:600">${esc(sm.headline || '')}</div>
    ${(sm.safety_flags || []).length ? `<div class="cue warn"><b>Safety:</b> ${sm.safety_flags.map(esc).join(' · ')}</div>` : ''}
    <div class="ins" style="gap:12px">
     <div style="display:grid;gap:4px"><span class="eyebrow">What they cared about</span>${(sm.cares_about || []).map(c => li(`<b>${esc(c.topic)}</b>: ${esc(c.detail)}${c.quote ? ` <i class="muted">"${esc(c.quote)}"</i>` : ''}`)).join('') || '<div class="muted">None noted.</div>'}</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">Findings</span>${
       (sm.findings || [])
         .map(f => {
           const u = urg[f.urgency] || urg.watch;
           return li(`<span class="pill ${u[0]}">${u[1]}</span> <b>${esc(f.item)}</b>: ${esc(f.detail)}`);
         })
         .join('') || '<div class="muted">None.</div>'
     }</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">Options shown</span>${(sm.options_shown || []).map(o => li(`${o.chosen ? '✓ ' : ''}${esc(o.name)} · ${esc(o.price_text)}`)).join('') || '<div class="muted">None.</div>'}
      <span class="eyebrow" style="margin-top:6px">Decision and next step</span>${li(esc(sm.decision || ''))}${sm.next_step ? li(`${esc(sm.next_step.what)} · ${esc(sm.next_step.who)} · ${esc(sm.next_step.when)}`) : ''}</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">Follow-up ${fu && fu.status === 'sent' ? `<span class="pill pass">Sent by ${esc(fu.channel === 'copied' ? 'copy and paste' : fu.channel)}${fu.edited ? ', edited' : ''}</span>` : '<span class="pill plain">Not sent yet</span>'}</span>
      ${fu ? `<div class="tx me" style="white-space:pre-wrap">${esc(fu.sent_text || fu.text || '')}</div>${fu.email_subject ? `<details ${fu.email_notes ? 'open' : ''} id="sumEmail"><summary class="tip">Email: ${esc(fu.email_subject)}</summary><div style="white-space:pre-wrap;font-size:var(--fs-m)">${esc(fu.email_body || '')}</div>${emailNotesHTML(fu.email_notes)}</details>` : ''}` : '<div class="muted">No draft.</div>'}</div>
    </div>
    <div class="tip">${sm.transcript_source === 'server_final' ? 'From the full recording.' : 'From the live text on the phone; written again once the full recording is transcribed.'} ${RECS.sumMsg ? esc(RECS.sumMsg) : ''}</div></div>`;
}
Object.assign(ACT, {
  recsum: async () => {
    RECS.sumBusy = true;
    RECS.sumMsg = 'Writing it…';
    renderVisit();
    let data = null,
      error = null;
    try {
      ({ data, error } = await Backend.db().functions.invoke('followup', {
        body: { action: 'summarize', interaction_id: RECS.sel, force: true },
      }));
    } catch (e) {
      error = e;
    }
    RECS.sumBusy = false;
    RECS.sumMsg = error
      ? 'Could not write it: ' + (error.message || error)
      : data && data.status === 'off'
        ? 'AI summaries are off: the Claude key is not set on the server (see backend/README.md).'
        : data && data.status === 'blocked'
          ? 'AI is switched off for this company (outside AI providers not allowed).'
          : data && data.status === 'done'
            ? ''
            : 'Not written (' + ((data && data.status) || 'unknown') + ').';
    if (!error && data && data.status === 'done') return openVisit(RECS.sel);
    renderVisit();
  },
});

/* ---------- Call review: post-call AI review (functions/followup, Claude Haiku, Part 20) ---------- */
function reviewCardHTML(b) {
  const ins = (b.insights || []).filter(x => x.source === 'ai');
  const of = k => ins.filter(x => x.kind === k).map(x => x.payload || {});
  const pri = (b.priorities || []).filter(p => p.source === 'ai').sort((a, c) => (a.rank || 99) - (c.rank || 99));
  const sc = (b.scores || []).find(s => s.scorecard === 'sales_100' && s.scored_by === 'ai');
  const obj = of('objection'),
    sig = of('buying_signal'),
    act = of('followup_action'),
    risk = of('risk'),
    mk = of('marketing_segment')[0];
  const missed = (b.steps || []).filter(s => s.actor === 'ai' && s.detail && s.detail.post_call);
  if (!pri.length && !sc && !obj.length && !sig.length && !act.length && !mk) return '';
  const li = t => `<div class="ins-item"><span>${t}</span></div>`;
  const q = (t, at) => (t ? ` <i class="muted">"${esc(t)}"${at ? ' ' + esc(at) : ''}</i>` : '');
  const tierCls = n => (n >= 85 ? 'pass' : n >= 70 ? 'warn' : 'fail');
  const cats = { disc: 'Discovery', pres: 'Presentation', obj: 'Objections', close: 'Closing' };
  return `<div class="card" style="display:grid;gap:8px;grid-column:1/-1"><h3>Call review <span class="pill ai">AI</span></h3>
    ${sc ? `<div><span class="pill ${tierCls(sc.total)}">${Math.round(sc.total)} / 100 · ${esc(sc.tier || '')}</span></div>` : ''}
    <div class="ins" style="gap:12px">
     <div style="display:grid;gap:4px"><span class="eyebrow">What matters most to them</span>${
       pri
         .map(p => {
           const e = (p.evidence || [])[0] || {};
           return li(`<b>${esc(p.topic)}</b>${e.why ? ': ' + esc(e.why) : ''}${q(e.text, e.at)}`);
         })
         .join('') || '<div class="muted">None found.</div>'
     }</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">Objections</span>${obj.map(o => li(`<span class="pill ${o.resolved ? 'pass' : 'warn'}">${o.resolved ? 'Resolved' : 'Open'}</span> <b>${esc(o.objection)}</b>${o.response ? ' · answered: ' + esc(o.response) : ''}${q(o.quote, o.at)}`)).join('') || '<div class="muted">None raised.</div>'}
      <span class="eyebrow" style="margin-top:6px">Buying signals</span>${sig.map(x => li(`${esc(x.signal)}${q(x.quote, x.at)}`)).join('') || '<div class="muted">None noted.</div>'}</div>
     <div style="display:grid;gap:4px"><span class="eyebrow">Follow-up actions</span>${act.map(a => li(`${esc(a.what)} · ${esc(a.who)} · ${esc(a.when)}`)).join('') || '<div class="muted">None.</div>'}
      ${risk.length ? `<span class="eyebrow" style="margin-top:6px">Risks</span>${risk.map(r => li(`${esc(r.risk)}${q(r.quote)}`)).join('')}` : ''}
      ${missed.length ? `<span class="eyebrow" style="margin-top:6px">Steps not covered</span>${missed.map(m => li(`<b>${esc(m.step_title || m.step_id)}</b>: ${esc(m.detail.what || '')}`)).join('')}` : ''}
      ${mk ? `<span class="eyebrow" style="margin-top:6px">Marketing profile</span>${li(`${esc(mk.segment || '')}${(mk.interests || []).length ? ' · interested in ' + esc(mk.interests.join(', ')) : ''}${mk.timeline ? ' · ' + esc(mk.timeline) : ''}${mk.financing_interest ? ' · asked about financing' : ''}`)}` : ''}</div>
     ${
       sc
         ? `<div style="display:grid;gap:4px"><span class="eyebrow">Scorecard</span>${(sc.items || []).map(x => li(`<b>${x.points}/${x.max}</b> ${esc(cats[x.cat] ? cats[x.cat] + ': ' : '')}${esc(x.label || x.id)} · ${esc(x.reason || '')}${q(x.quote, x.at)}`)).join('')}
      ${(sc.strengths || []).length ? `<span class="eyebrow" style="margin-top:6px">Strengths</span>${sc.strengths.map(t => li(esc(t))).join('')}` : ''}
      ${(sc.improvements || []).length ? `<span class="eyebrow" style="margin-top:6px">Work on next</span>${sc.improvements.map(t => li(esc(t))).join('')}` : ''}</div>`
         : ''
     }
    </div>
    <div class="tip">Written by AI after the call (Claude Haiku), from the full recording when there is one. Your own score always counts over it.</div></div>`;
}

// Notes that come with the follow-up email (never sent to the customer): what it answers, the customer's three
// questions, concerns to have ready with a guiding question each, and what to check before sending.
function emailNotesHTML(n) {
  if (!n) return '';
  const li = t => `<div class="ins-item"><span>${t}</span></div>`;
  const tq = n.three_questions || {};
  const q3 = [
    ['Right company', tq.right_company],
    ['Right solution', tq.right_solution],
    ['Fair price', tq.fair_price],
  ].filter(x => x[1]);
  return `<div style="display:grid;gap:4px;margin-top:8px">
    ${(n.check_before_sending || []).length ? `<div class="cue warn"><b>Check before sending:</b> ${n.check_before_sending.map(esc).join(' · ')}</div>` : ''}
    ${(n.built_on || []).length ? `<span class="eyebrow">What the email answers</span>${n.built_on.map(b => li(`<b>${esc(b.customer_need)}</b>: ${esc(b.our_answer)}`)).join('')}` : ''}
    ${q3.length ? `<span class="eyebrow" style="margin-top:6px">The customer's three questions</span>${q3.map(x => li(`<b>${x[0]}:</b> ${esc(x[1])}`)).join('')}` : ''}
    ${(n.back_pocket || []).length ? `<span class="eyebrow" style="margin-top:6px">Concerns to have ready</span>${n.back_pocket.map(b => li(`<b>${esc(b.concern)}</b> · ask: <i>${esc(b.guiding_question)}</i> · ${esc(b.answer)}`)).join('')}` : ''}</div>`;
}

/* ---------- AI guiding principles (Settings, Part 21) ----------
   The company's values and how it leads customers to a decision. Every AI (summary and follow-up, follow-up
   email, call review, coach drafts) builds on them without reciting them. Empty = the built-in default. The
   ethics rules (no false urgency, no scare talk, no fake social proof) always apply and are not edited here. */
const PRIN = { text: null, def: '', facts: '', avoid: [], busy: false, msg: '', fmsg: '', open: false };
async function loadPrinciples() {
  const db = Backend.db();
  const [t, d] = await Promise.all([
    db.from('tenants').select('ai_principles, ai_company_facts, ai_avoid_phrases').maybeSingle(),
    db.functions.invoke('followup', { body: { action: 'principles' } }),
  ]);
  PRIN.text = (t.data && t.data.ai_principles) || '';
  PRIN.facts = (t.data && t.data.ai_company_facts) || '';
  PRIN.avoid = (t.data && t.data.ai_avoid_phrases) || [];
  PRIN.def = (d.data && d.data.default) || '';
  PRIN.msg = t.error ? t.error.message : '';
}
function principlesHTML() {
  if (!signedIn()) return '';
  if (PRIN.text === null) {
    PRIN.text = '';
    loadPrinciples().then(() => {
      if (V.view === 'settings' || V.view === 'admin') renderSettings();
    });
  }
  const can = ['manager', 'admin'].includes((Backend.me() || {}).role);
  const own = !!PRIN.text;
  return `<div class="card" id="prinCard" style="display:grid;gap:10px;grid-column:1/-1"><h3>AI guiding principles <span class="pill ${own ? 'pass' : 'plain'}">${own ? 'Your own' : 'Built-in'}</span></h3>
    <div class="tip">The foundation for everything the AI writes for your company: the follow-up text and email, the call review and coaching, and the coach's draft answers. The AI builds on these without reciting them to customers. Write your values, the questions your customers ask themselves, how you want your people to lead customers to a decision, and your own proof points (years in business, licenses, certifications). Leave it empty to use the built-in principles, which name no company. The ethics rules (no false urgency, no scare talk, no fake reviews or claims) always apply.</div>
    ${
      PRIN.open || own
        ? `<textarea class="input" id="prinText" rows="14" ${can ? '' : 'disabled'} style="font-size:var(--fs-m)">${esc(PRIN.text || PRIN.def)}</textarea>
    <div class="tip">${(PRIN.text || PRIN.def).length.toLocaleString()} of 12,000 characters.</div>`
        : `<div><button class="btn" data-act="prinopen">Show the principles</button></div>`
    }
    ${PRIN.msg ? `<div class="tip">${esc(PRIN.msg)}</div>` : ''}
    ${can && (PRIN.open || own) ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="prinsave" ${PRIN.busy ? 'disabled' : ''}>Save principles</button>${own ? `<button class="btn" data-act="prinreset" ${PRIN.busy ? 'disabled' : ''}>Go back to the built-in principles</button>` : ''}</div>` : !can ? '<div class="tip">Your manager or admin sets these.</div>' : ''}
    <h3 style="margin-top:8px" id="factsHead">Approved facts about your company</h3>
    <div class="tip">The only things the AI may say about your company to a customer: years in business, reviews, partners, licenses, certifications, guarantees and offers. Paste only facts approved for customers. Leave out internal rules such as discount limits, pay or sales numbers. If this and Company details are empty, the AI makes no claims about your company.</div>
    <div class="tip" id="factsProfileNote">The AI also uses your company name, story, promise and proof points from Admin › Company details. Prices there are never sent to the AI.</div>
    <textarea class="input" id="factsText" rows="8" maxlength="8000" ${can ? '' : 'disabled'} style="font-size:var(--fs-m)" placeholder="Example: Locally owned since [year]&#10;Licensed for heating and cooling, plumbing and electrical (license numbers)&#10;[number] five-star reviews on [review site]&#10;[warranty or guarantee, exactly as written in your terms]">${esc(PRIN.facts)}</textarea>
    <h3 style="margin-top:8px">Phrases we never use</h3>
    <div class="tip">One per line, up to 50, each up to 120 characters. The AI never writes these, and the follow-up email check flags them.</div>
    <textarea class="input" id="avoidText" rows="4" ${can ? '' : 'disabled'} style="font-size:var(--fs-m)" placeholder="Example: What can we do to earn your business?&#10;This price is only good today&#10;We'll beat anyone's price">${esc((PRIN.avoid || []).join('\n'))}</textarea>
    ${PRIN.fmsg ? `<div class="tip" id="factsMsg">${esc(PRIN.fmsg)}</div>` : ''}
    ${can ? `<div><button class="btn primary" data-act="factsave" ${PRIN.busy ? 'disabled' : ''}>Save facts and phrases</button></div>` : ''}</div>`;
}
async function savePrinciples(text) {
  PRIN.busy = true;
  renderSettings();
  const { data, error } = await Backend.db().rpc('set_ai_principles', { p_text: text });
  PRIN.busy = false;
  if (error) PRIN.msg = error.message;
  else {
    PRIN.text = data || '';
    PRIN.msg = data ? 'Saved. The AI uses them from the next call.' : 'Back to the built-in principles.';
    PRIN.open = !data ? false : PRIN.open;
  }
  renderSettings();
}
Object.assign(ACT, {
  prinopen: () => {
    PRIN.open = true;
    renderSettings();
  },
  // saving the built-in text unchanged keeps the company on the built-in (so later improvements reach it)
  prinsave: () => {
    const t = ($('#prinText').value || '').trim();
    savePrinciples(t === PRIN.def.trim() ? '' : t);
  },
  prinreset: () => savePrinciples(''),
  factsave: async () => {
    const facts = ($('#factsText').value || '').trim(),
      avoid = ($('#avoidText').value || '')
        .split('\n')
        .map(x => x.trim())
        .filter(Boolean);
    PRIN.busy = true;
    renderSettings();
    let data = null,
      error = null;
    try {
      ({ data, error } = await Backend.db().rpc('set_ai_company', { p_facts: facts, p_avoid: avoid }));
    } catch (e) {
      error = e;
    }
    PRIN.busy = false;
    if (error) PRIN.fmsg = error.message || String(error);
    else {
      PRIN.facts = (data && data.facts) || '';
      PRIN.avoid = (data && data.avoid) || [];
      PRIN.fmsg = 'Saved. The AI uses them from the next call.';
    }
    renderSettings();
  },
});
