/* =========================================================
   Whole-Home Coach: post-call summary and follow-up draft (field app)
   ---------------------------------------------------------
   After a real visit the server writes (functions/followup):
   - a summary: what the customer cared about, findings (safety
     first), options shown, decision, next step, safety flags
   - a follow-up text for the tech to send from their own
     phone (they can edit it first)
   - then a fuller follow-up email built from the customer's
     priorities, the problems found and how the options solve
     them (Part 21), with notes for the tech only: what it
     answers, concerns to have ready with a guiding question
     each, and anything to check before sending.
   The wrap-up screen shows "On the way" and checks every 15
   seconds until it arrives. Nothing goes to the customer unless
   the tech taps Text it or Email it (their own messages or mail
   app opens) or copies it; the app records which, and the words
   as sent if they changed them.
   Demo mode shows a sample marked "Sample", built on the phone.
   ========================================================= */
const FU = (() => {
  const S = {}; // per visit id: {summary, comm, text, loading, tries, timer}
  const live = () => !!(window.Backend && Backend.status().on && Backend.me() && typeof REAL === 'function' && REAL());
  const POLL_MS = 15000,
    MAX_TRIES = 80; // every 15 s, for up to 20 minutes while the screen is open
  let aiOff = false,
    askedFor = null; // without the Claude key on the server the card is not shown at all (asked once per visit)
  async function checkOn(iid) {
    if (askedFor === iid || !window.Backend || !Backend.db()) return;
    askedFor = iid;
    try {
      const { data } = await Backend.db().functions.invoke('followup', { body: { action: 'health' } });
      const off = !!(data && data.ai === 'off');
      if (off !== aiOff) {
        aiOff = off;
        rerender();
      }
    } catch (e) {
      askedFor = null;
    }
  }

  /** Load what the server has written for a visit. */
  async function load(iid) {
    const s = S[iid] || (S[iid] = { tries: 0 });
    if (!window.Backend || !Backend.db() || s.loading) return s;
    s.loading = true;
    try {
      const { data } = await Backend.db()
        .from('insights')
        .select('id, kind, payload, created_at')
        .eq('interaction_id', iid)
        .eq('source', 'ai')
        .in('kind', ['summary', 'communication']);
      for (const r of data || []) {
        if (r.kind === 'summary') s.summary = r.payload;
        else {
          if (!s.comm || s.text == null || s.comm.text === s.text) s.text = r.payload.text;
          if (!s.comm || s.email == null || s.comm.email_body === s.email) s.email = r.payload.email_body || null;
          s.comm = r.payload;
        }
      }
    } catch (e) {
    } finally {
      s.loading = false;
      s.tries++;
    }
    return s;
  }
  /** Keep checking while the screen is open, until the draft arrives. */
  function watch(iid, onReady) {
    const s = S[iid] || (S[iid] = { tries: 0 });
    if (s.timer || (s.comm && (s.comm.email_notes || s.comm.status === 'sent')) || !live() || aiOff) return;
    // the text arrives first, the fuller email a little later: show the text at once, keep checking for the email
    const tick = async () => {
      await load(iid);
      const full = s.comm && (s.comm.email_notes || s.comm.status === 'sent');
      if (full || s.tries > MAX_TRIES || aiOff) {
        clearInterval(s.timer);
        s.timer = null;
        if (s.comm && onReady) onReady();
      } else if (s.comm && !s.shown && onReady) {
        s.shown = true;
        onReady();
      }
    };
    s.timer = setInterval(tick, POLL_MS);
    tick();
  }
  /** Ask the server to write it (queued, so safe with no signal). The server waits for the full transcript. */
  function request(iid) {
    if (window.Backend && Backend.status().on && Backend.me() && iid)
      Backend.call('followup', { action: 'summarize', interaction_id: iid });
  }

  /** Demo: a sample follow-up from what is on the phone. */
  function demoDraft() {
    const me = String(techName()).split(' ')[0];
    const out = F.data.f_outcome || '',
      sold = /sold/i.test(out);
    const fu = F.data.f_fu || F.data.f_install || '';
    const text = `Hi, it's ${me}. Thanks for having me out today. ${
      sold
        ? 'You are all set: we will confirm the install time' + (fu ? ' for ' + fu : '') + ' the day before.'
        : 'I put the options we went over in writing so you can look at them when it suits you.' +
          (fu ? ' I will check in ' + fu + '.' : '')
    } Any questions, just reply here.`;
    return {
      text,
      sample: true,
      email_subject: 'Your visit today and next steps',
      email_body: `Hi,\n\nThank you for having me out today. (Sample: after a real visit this opens with the one or two things you said mattered most.)\n\nWhat I found: (filled in from the call, in plain words, most important first, and what each one means for your safety, comfort and energy bills.)\n\nYour options: (how each option you saw solves those problems.)\n\nNext step: ${fu ? 'I will check in ' + fu + '.' : 'reply here with any questions.'}\n\n${me}`,
      email_notes: {
        built_on: [
          {
            customer_need: 'Sample',
            our_answer:
              "After a real visit, each of the customer's top concerns is listed here with how the email answers it.",
          },
        ],
        back_pocket: [
          {
            concern: 'Price',
            guiding_question: 'What were you hoping to invest to get this taken care of?',
            answer:
              'Sample: after a real visit, likely concerns from the call show here with a guiding question and an honest answer.',
          },
        ],
        check_before_sending: [],
      },
    };
  }
  function demoSummary() {
    return {
      headline: 'Sample: what the summary looks like after a real visit',
      cares_about: [{ topic: 'Comfort', detail: 'Upstairs runs hot in summer', quote: 'upstairs is the main thing' }],
      findings: [
        { item: 'Condensate drain', detail: 'Slow drain at the trap', urgency: 'now' },
        { item: 'Outdoor coil', detail: 'Packed on two sides', urgency: 'soon' },
      ],
      options_shown: [],
      decision: 'Sample only.',
      next_step: { what: 'Follow-up call', who: 'you', when: F.data.f_fu || 'not set' },
      safety_flags: [],
      transcript_source: 'server_final',
      sample: true,
    };
  }

  const e_ = t => esc(String(t == null ? '' : t));
  /** The summary card (wrap-up screen). */
  function summaryHTML(sm) {
    if (!sm) return '';
    const urg = { safety: ['fail', 'Safety'], now: ['fail', 'Now'], soon: ['warn', 'Soon'], watch: ['plain', 'Watch'] };
    return `<div class="q fu-summary" id="fuSummary"><div class="q-label"><span>Summary</span><span class="pill ${sm.sample ? 'plain' : 'ai'}">${sm.sample ? 'Sample' : 'AI'}</span></div>
      <div style="font-size:var(--fs-m);font-weight:600;margin-bottom:6px">${e_(sm.headline)}</div>
      ${(sm.safety_flags || []).length ? `<div class="cue warn" style="margin-bottom:6px"><b>Safety:</b> ${sm.safety_flags.map(e_).join(' · ')}</div>` : ''}
      ${(sm.cares_about || []).length ? `<div class="fu-h">What they cared about</div>${sm.cares_about.map(c => `<div class="fu-li"><b>${e_(c.topic)}</b>: ${e_(c.detail)}${c.quote ? ` <i class="muted">"${e_(c.quote)}"</i>` : ''}</div>`).join('')}` : ''}
      ${
        (sm.findings || []).length
          ? `<div class="fu-h">Findings</div>${sm.findings
              .map(f => {
                const u = urg[f.urgency] || urg.watch;
                return `<div class="fu-li"><span class="pill ${u[0]}">${u[1]}</span> <b>${e_(f.item)}</b>: ${e_(f.detail)}</div>`;
              })
              .join('')}`
          : ''
      }
      ${(sm.options_shown || []).length ? `<div class="fu-h">Options shown</div>${sm.options_shown.map(o => `<div class="fu-li">${o.chosen ? '✓ ' : ''}${e_(o.name)} · ${e_(o.price_text)}</div>`).join('')}` : ''}
      ${sm.decision ? `<div class="fu-h">Decision</div><div class="fu-li">${e_(sm.decision)}</div>` : ''}
      ${sm.next_step ? `<div class="fu-h">Next step</div><div class="fu-li">${e_(sm.next_step.what)} · ${e_(sm.next_step.who)} · ${e_(sm.next_step.when)}</div>` : ''}
      ${sm.transcript_source && sm.transcript_source !== 'server_final' ? '<div class="tip" style="margin-top:6px">Written from the live text on your phone. It is written again from the full recording once that uploads.</div>' : ''}</div>`;
  }
  /** The follow-up draft card. */
  function draftHTML(iid) {
    const s = S[iid] || {};
    const c = s.comm;
    if (!c) return '';
    const sent = c.status === 'sent';
    return `<div class="q fu-draft" id="fuDraft"><div class="q-label"><span>Follow-up for the customer</span><span class="pill ${sent ? 'pass' : c.sample ? 'plain' : 'ai'}">${sent ? 'Sent' : c.sample ? 'Sample' : 'Draft'}</span></div>
      <div class="tip" style="margin-bottom:6px">Read it, change anything you like, then send it from your phone.</div>
      <textarea class="input" rows="6" data-fu="${e_(iid)}" aria-label="Follow-up message" style="width:100%;font-size:var(--fs-m)">${e_(s.text != null ? s.text : c.text)}</textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <button class="btn primary small" data-act="futext" data-iid="${e_(iid)}">Text it</button>
        ${c.email_body ? '' : `<button class="btn small" data-act="fuemail" data-iid="${e_(iid)}">Email it</button>`}
        <button class="btn small" data-act="fucopy" data-iid="${e_(iid)}">Copy</button></div>
      ${sent ? `<div class="tip" style="margin-top:6px">Sent by ${e_(c.channel === 'copied' ? 'copy and paste' : c.channel)}${c.edited ? ' (edited)' : ''}${c.sent_at ? ' · ' + new Date(c.sent_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}</div>` : ''}</div>${emailHTML(iid)}`;
  }
  /** The follow-up email: its own draft, plus notes for the tech that are never sent. */
  function emailHTML(iid) {
    const s = S[iid] || {};
    const c = s.comm || {};
    const n = c.email_notes;
    if (!c.email_body) return '';
    const li = t => `<div class="fu-li">${t}</div>`;
    const sentByEmail = c.status === 'sent' && c.channel === 'email';
    return `<div class="q fu-draft" id="fuEmail"><div class="q-label"><span>Follow-up email</span><span class="pill ${sentByEmail ? 'pass' : c.sample ? 'plain' : 'ai'}">${sentByEmail ? 'Sent' : c.sample ? 'Sample' : 'Draft'}</span></div>
      <div class="tip" style="margin-bottom:6px">Built from what mattered most to the customer. Read it, change anything, then send it from your own email.</div>
      <input class="input" data-fus="${e_(iid)}" aria-label="Email subject" value="${e_(s.subject != null ? s.subject : c.email_subject || 'Your visit today')}" style="width:100%;margin-bottom:6px">
      <textarea class="input" rows="10" data-fue="${e_(iid)}" aria-label="Email" style="width:100%;font-size:var(--fs-m)">${e_(s.email != null ? s.email : c.email_body)}</textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <button class="btn primary small" data-act="fuemail" data-iid="${e_(iid)}">Email it</button>
        <button class="btn small" data-act="fucopyemail" data-iid="${e_(iid)}">Copy</button></div>
      ${n && (n.check_before_sending || []).length ? `<div class="cue warn" id="fuCheck" style="margin-top:8px"><b>Check before sending:</b> ${n.check_before_sending.map(e_).join(' · ')}</div>` : ''}
      ${n && (n.built_on || []).length ? `<details style="margin-top:8px"><summary class="tip">What this email answers</summary>${n.built_on.map(b => li(`<b>${e_(b.customer_need)}</b>: ${e_(b.our_answer)}`)).join('')}</details>` : ''}
      ${n && (n.back_pocket || []).length ? `<details style="margin-top:6px" id="fuBack"><summary class="tip">Concerns to have ready (${n.back_pocket.length})</summary>${n.back_pocket.map(b => li(`<b>${e_(b.concern)}</b><br>Ask: <i>${e_(b.guiding_question)}</i><br>${e_(b.answer)}`)).join('')}</details>` : ''}
      ${!n ? '<div class="tip" style="margin-top:6px">A fuller email built from the call review is on the way.</div>' : ''}</div>`;
  }
  /** Wrap-up screen: summary and draft once ready, else "On the way". */
  function cardHTML() {
    if (!F.sync) return '';
    if (!live()) {
      if (window.VS && VS.live && VS.live()) return ''; // signed in but not ready: never show a sample on a real account
      const iid = 'demo';
      const s = S[iid] || (S[iid] = { comm: demoDraft(), summary: demoSummary() });
      if (s.text == null) s.text = s.comm.text;
      return summaryHTML(s.summary) + draftHTML(iid);
    }
    const iid = F.iid;
    if (!iid) return '';
    checkOn(iid);
    if (aiOff) return '';
    const s = S[iid] || {};
    watch(iid, rerender);
    if (!s.comm)
      return `<div class="q" id="fuWaiting"><div class="q-label"><span>Follow-up for the customer</span><span class="pill plain">On the way</span></div>
      <div class="tip">A summary and a follow-up text are being written from this visit. They show here a few minutes after the recording uploads.</div></div>`;
    return summaryHTML(s.summary) + draftHTML(iid);
  }

  async function sent(iid, channel, text) {
    const s = S[iid];
    if (!s || !s.comm) return;
    const edited = text !== s.comm.text && text !== s.comm.email_body;
    s.comm = Object.assign({}, s.comm, { status: 'sent', channel, edited, sent_at: new Date().toISOString() });
    if (iid !== 'demo' && window.Backend && Backend.db()) {
      try {
        await Backend.db().rpc('mark_followup_sent', { p_interaction: iid, p_channel: channel, p_text: text });
      } catch (e) {}
    }
  }
  const textOf = iid => {
    const s = S[iid] || {};
    return s.text != null ? s.text : (s.comm || {}).text || '';
  };
  const emailOf = iid => {
    const s = S[iid] || {};
    return s.email != null ? s.email : (s.comm || {}).email_body || '';
  };
  function rerender() {
    if (V.view === 'visit') {
      renderField._keep = true;
      renderField();
    } else if (typeof render === 'function') render();
  }
  // the customer's number and email stay in the locked customer record, so the messages app opens without a recipient
  const open = url => {
    try {
      FU.opener(url);
    } catch (e) {}
  };
  Object.assign(ACT, {
    futext: a => {
      const iid = a.dataset.iid,
        t = textOf(iid);
      open('sms:?&body=' + encodeURIComponent(t));
      sent(iid, 'text', t).then(rerender);
    },
    fuemail: a => {
      const iid = a.dataset.iid,
        s = S[iid] || {},
        c = s.comm || {};
      const body = emailOf(iid) || textOf(iid),
        subj = s.subject != null ? s.subject : c.email_subject || 'Your visit today';
      open('mailto:?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body));
      sent(iid, 'email', body).then(rerender);
    },
    fucopyemail: async a => {
      const iid = a.dataset.iid,
        t = emailOf(iid);
      try {
        await navigator.clipboard.writeText(t);
        toast('Copied');
      } catch (e) {
        toast('Select the text and copy it');
      }
      sent(iid, 'copied', t).then(rerender);
    },
    fucopy: async a => {
      const iid = a.dataset.iid,
        t = textOf(iid);
      try {
        await navigator.clipboard.writeText(t);
        toast('Copied');
      } catch (e) {
        toast('Select the text and copy it');
      }
      sent(iid, 'copied', t).then(rerender);
    },
  });
  document.addEventListener('input', e => {
    const t = e.target,
      d = t && t.dataset;
    if (!d) return;
    const s = S[d.fu || d.fue || d.fus];
    if (!s) return;
    if (d.fu) s.text = t.value;
    else if (d.fue) s.email = t.value;
    else if (d.fus) s.subject = t.value;
  });
  return {
    load,
    watch,
    request,
    cardHTML,
    summaryHTML,
    draftHTML,
    state: S,
    POLL_MS,
    opener: url => {
      location.href = url;
    },
  };
})();
window.FU = FU;
