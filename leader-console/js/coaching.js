/* =========================================================
   Coaching: post-call score, tips, role-play, objection brainstorm
   ========================================================= */
const RP = {
  title: 'Price objection, without jumping to a discount',
  rounds: [
    {
      ho: "That's more than I was expecting. Can you do any better?",
      opts: [
        [
          'Let me ask my manager what discount I can get you.',
          40,
          'You went to a discount before re-anchoring on value. On the real call this cost 10% that may not have been needed.',
        ],
        [
          'Fair question. Before we talk price, which matters most to you: fixing the upstairs or the CO alarms?',
          95,
          'Strong. You tied price back to what they said mattered most, in their own words.',
        ],
        ['Our prices are the same for everyone.', 50, 'True but it closes the conversation. Ask a question instead.'],
      ],
    },
    {
      ho: "The upstairs, for sure. But that's still a lot of money.",
      opts: [
        [
          'Option 2 is the one that goes after the upstairs: the airflow evaluation plus fixing the coil. As members you also save 15% on every repair.',
          92,
          'Good. You connected the option to their number one issue and stacked value before money.',
        ],
        [
          'We have financing. It could be about $25 a month.',
          68,
          'Useful, but bring payments in after the value is clear, not as the first answer.',
        ],
        ['I understand.', 30, 'Empathy alone stalls the conversation. Follow it with a question or a reason.'],
      ],
    },
    {
      ho: 'Okay. What would it take to get it done this week?',
      opts: [
        [
          'If we put it on the schedule now, I can have the crew here Thursday at 8. Want me to lock that in?',
          96,
          'That is a buying signal and you closed on it. Assumptive and specific.',
        ],
        [
          "I'll email you the quote and you can let me know.",
          30,
          'They asked to buy. Sending a quote lets the moment pass.',
        ],
        [
          'Let me see if my manager can do 10% off to get you in this week.',
          58,
          'They were already buying. A discount here gives away margin for nothing.',
        ],
      ],
    },
  ],
};
const BS = {
  cheaper: {
    title: '"The other guy was almost two grand less."',
    from: 'Jordan P. · Nguyen visit today',
    ideas: [
      {
        who: 'AI',
        text: 'In 31 past calls with this objection, reps who asked "what was included in their quote?" before defending price closed 2.1× more often.',
        votes: 4,
        src: "Marcus's past calls + outcomes",
      },
      {
        who: 'Marcus',
        text: 'Never match. Walk the line items side by side. Most cheaper quotes skip the return upgrade and permit.',
        votes: 5,
      },
      {
        who: 'Jordan',
        text: 'Show the photo of the static pressure reading. When they see the number it stops being about price.',
        votes: 2,
      },
      {
        who: 'AI',
        text: 'Offer the 10-year labor warranty as the difference instead of a discount. Kept average ticket 9% higher in company data (example).',
        votes: 1,
        src: 'Outcome data (mock)',
      },
    ],
  },
  think: {
    title: '"We need to think about it."',
    from: '7 visits this week',
    ideas: [
      {
        who: 'AI',
        text: 'Ask "what part do you want to think about: the need, the price, or us?" It isolates the real objection in 3 of 4 calls.',
        votes: 6,
        src: 'Rilla transcripts (TJ portfolio)',
      },
      { who: 'Marcus', text: 'Book the follow-up before you leave. A date on the calendar beats "call us".', votes: 4 },
    ],
  },
  spouse: {
    title: '"My spouse isn\'t home."',
    from: '3 visits this week',
    ideas: [
      {
        who: 'AI',
        text: 'Offer a 10 minute video call with both of them before you leave the driveway.',
        votes: 3,
        src: "Marcus's past replies",
      },
    ],
  },
};
const AIMORE = [
  'Bring up what they said mattered most before you say any number. Coach can show you their top priority on the options screen.',
  'Use the reading, not the adjective: "0.78 against a 0.5 max" lands better than "your ductwork is bad".',
  'If they mention a competitor by name, ask what they liked about them. It tells you what to stack.',
];
const PLAYBOOK = [];
function rpState() {
  return V.rp || (V.rp = { i: 0, picks: [], typed: '' });
}
/* Role-play from the real visit (signed in): it starts with the customer's own objection from the call, at its
   time, and uses their top priority and the price book's option and plan names. It then covers the other common
   objections: price, think about it, spouse, other quotes, timing. The demo keeps its scripted story (RP). */
function realRP() {
  if (!(typeof REAL === 'function' && REAL()) || !window.Scoring) return null;
  const lines = visitLines(),
    objs = Scoring.findObjections(lines),
    pr = priorities()[0],
    pb = pbOf(P);
  const top = pr ? pr.short.toLowerCase() : 'what they told you matters most',
    opt2 = pb.names.recommended,
    plan = pb.plan.short || 'the membership plan';
  const say = {
    price: "That's more than I was expecting.",
    think: 'We need to think about it.',
    spouse: 'I need to talk it over with my spouse first.',
    quotes: "We're getting a couple of other quotes.",
    timing: "It's not the right time. Maybe next season.",
  };
  const R = {
    price: h => ({
      ho: h,
      opts: [
        [
          `Fair question. Before we talk price, which matters most to you: ${top}, or keeping the cost down today?`,
          95,
          `Strong. You brought it back to ${top} before any number.`,
        ],
        [
          'Let me see what discount I can get you.',
          40,
          'You went to a discount before restating the value. Ask a question first.',
        ],
        [
          'Our prices are the same for everyone.',
          50,
          'True, but it ends the conversation. Ask what feels like too much.',
        ],
      ],
    }),
    think: h => ({
      ho: h,
      opts: [
        [
          'Of course. So I know what to send you, which part do you want to think about: the need, the price, or us?',
          94,
          'Good. You isolated the real concern without pushing.',
        ],
        [
          "Sure, I'll email you the quote.",
          35,
          'The moment passes. Find out what they want to think about and set a time to talk.',
        ],
        ['The price is only good today.', 10, 'That is pressure. Never use false urgency.'],
      ],
    }),
    spouse: h => ({
      ho: h,
      opts: [
        [
          'That makes sense. Could we get them on a quick video call now, or set a time when you are both home?',
          93,
          'Good. You kept both decision makers in the conversation.',
        ],
        ['What if I knock some off so you can decide now?', 30, 'A discount does not solve a missing decision maker.'],
        ["Okay, call us when you're ready.", 35, 'Leave with a time to talk to both of them.'],
      ],
    }),
    quotes: h => ({
      ho: h,
      opts: [
        [
          `That's smart. When you compare, check that each quote fixes ${top}. What would make one of them the right choice for you?`,
          94,
          'Strong. You agreed, gave them a fair way to compare, and asked a question.',
        ],
        ["We'll beat any price.", 20, 'That trains them to shop on price alone and gives away margin.'],
        ["You don't need other quotes.", 25, 'Arguing about other bids costs trust.'],
      ],
    }),
    timing: h => ({
      ho: h,
      opts: [
        [
          `Understood. What happens with ${top} if nothing changes until then? ${opt2} with ${plan} is one way to cover it in the meantime.`,
          92,
          'Good. The honest cost of waiting, and a smaller step, without pressure.',
        ],
        ['This could break any day.', 15, 'Scare talk. Say what you saw and measured instead.'],
        ["Okay, I'll check back next year.", 40, 'Leave with a specific next step.'],
      ],
    }),
  };
  const order = ['price', 'think', 'spouse', 'quotes', 'timing'];
  const first = objs[0];
  const kinds = first ? [first.kind, ...order.filter(k => k !== first.kind)] : order;
  const rounds = kinds.map((k, i) =>
    Object.assign(R[k](i === 0 && first ? first.text : say[k]), { kind: k, from: i === 0 && first ? first : null })
  );
  return {
    title: first
      ? `Their own objection from the call (${first.at}), then the other common ones`
      : 'The common objections, with their top priority',
    real: true,
    rounds,
  };
}
function curRP() {
  return realRP() || RP;
}
/* Technician visit score. A visit that has run is scored live with the shared 100-point rules (scoring.js
   techVisitScore): process adherence 25, discovery 15, listening for priorities 15, presenting options 20,
   objection handling 10, closing 15, each with a reason and the moment it came from. Only the demo, before the
   visit is run, shows the example card. */
function techInput() {
  let opts = [];
  try {
    const pr = proposal();
    opts = pr.tiers.map(t => ({
      title: t.name,
      price: t.total || null,
      monthly: t.monthly || null,
      chosen: t.key === F.chosen,
    }));
  } catch (e) {}
  return { proc: P, data: F.data, lines: visitLines(), options: opts, outcome: F.data.f_outcome || null };
}
function scoreCard() {
  const live = F.screen === 'sync' || (F.screen === 'step' && F.idx > 2) || (typeof REAL === 'function' && REAL());
  if (live && window.Scoring) {
    const sc = Scoring.techVisitScore(techInput());
    const miss = sc.missed.map(m => ({ step: m.step, sid: m.sid, what: m.items.join(', ') + ' not recorded' }));
    return {
      live: true,
      sc,
      overall: sc.total,
      tier: sc.tier,
      cats: sc.lines.map(l => [l.label, Math.round((l.pts / l.max) * 100), l.why, l]),
      miss,
    };
  }
  const cats = [
    ['Process adherence', 92, '1 required item missed'],
    ['Discovery', 90, 'Asked why today, how long they will stay, and who decides'],
    ['Listening for priorities', 86, 'Picked up "comfort" and came back to it'],
    ['Presenting options', 88, 'Showed all three options, top to bottom'],
    ['Objection handling', 64, 'Went to a discount before re-anchoring on value'],
    ['Closing', 94, 'Closed on the "could you come Thursday?" signal'],
  ];
  return {
    live: false,
    cats,
    overall: Math.round(cats.reduce((t, c) => t + c[1], 0) / cats.length),
    miss: [{ step: 'Indoor unit and airflow', what: 'Duct static pressure not recorded' }],
  };
}
function scoreColor(n) {
  return n >= 85 ? 'var(--pass)' : n >= 70 ? 'var(--warn)' : 'var(--fail)';
}
/* Signed in, coaching shows only what came from a real visit (never the demo's sample call, names or scores). */
function coachSignedIn() {
  return !!(window.Backend && Backend.status && Backend.status().signedIn);
}
function coachHasVisit() {
  return !!(typeof F !== 'undefined' && F && F.job && (F.screen === 'sync' || F.screen === 'step'));
}
function renderCoachingEmpty() {
  const onConsole = typeof renderMonitor === 'function';
  keepFocus(() => {
    $('#app').innerHTML =
      (window.COACH_OPEN || '') +
      `<div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">After the call</span><h2 style="font-size:var(--fs-3xl)">Coaching</h2></div></div>
  <div class="ins"><div class="card" style="display:grid;gap:10px;align-content:start">${
    onConsole
      ? `<h3>Coaching on real calls is on each visit page</h3><p class="muted" style="margin:0">Open a call from Visits to see its score and why, what they did well, the discovery score with the best question and missed openings, and to set the week's commitment.</p><div><button class="btn primary" data-act="view" data-v="visits">Open Visits</button></div>`
      : `<h3>Your coaching shows here after a visit</h3><p class="muted" style="margin:0">Finish a visit and this page shows your score, what you did well, three tips from your weakest lines and a role-play built from that call. Your past visits are in My calls.</p>`
  }</div>
  ${!onConsole && typeof qpHTML === 'function' ? qpHTML() : ''}</div>` +
      (window.COACH_CLOSE || '');
  });
}
function renderCoaching() {
  if (coachSignedIn() && !coachHasVisit()) return renderCoachingEmpty();
  if (trackOf(P) === 'sales') return renderSalesCoaching();
  if (typeof isConv === 'function' && isConv(trackOf(P))) return renderConvCoaching();
  const sc = scoreCard();
  const r = rpState();
  const bk = V.bs || 'cheaper';
  const b = BS[bk];
  const RPx = curRP();
  const rd = RPx.rounds[r.i];
  const finished = r.i >= RPx.rounds.length;
  const rpAvg = r.picks.length ? Math.round(r.picks.reduce((t, p) => t + p.s, 0) / r.picks.length) : null;
  keepFocus(() => {
    $('#app').innerHTML =
      (window.COACH_OPEN || '') +
      `
  <div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">After the call · ${coachSignedIn() ? esc((typeof techName === 'function' ? techName() : '') + ' · ' + ((F.job && F.job.home) || 'this visit')) : 'Dylan R. · Alvarez residence'}</span><h2 style="font-size:var(--fs-3xl)">Coaching</h2></div>
   <span class="muted" style="font-size:var(--fs-s);max-width:460px">${sc.live ? "Scored from this visit's transcript and checklist with the same rules the server uses. The full recording scores it again when it arrives." : 'Example score for the demo visit. Run the visit to score it live.'}</span></div>
  <div class="ins">
   <div class="card"><div class="rec-top"><h3>Call score</h3><span class="price" style="font-size:var(--fs-3xl);color:${scoreColor(sc.overall)}">${sc.overall}<span style="font-size:var(--fs-xl);color:var(--muted)"> / 100</span></span></div>
    <div class="prio" style="margin-top:10px">${sc.cats.map(c => `<div class="prow"><b style="font-weight:600">${esc(c[0])}</b><span class="sc">${c[3] ? c[3].pts + ' / ' + c[3].max : c[1]}</span><div class="bar"><i style="width:${c[1]}%;background:${scoreColor(c[1])}"></i></div><small>${esc(c[2])}${c[3] && c[3].moment ? ` <span class="mono">${esc(c[3].moment.at)}</span>` : ''}</small></div>`).join('')}</div>
    ${sc.live ? `<div class="tip" style="margin-top:10px">${esc(sc.tier)}: 85 and up is strong, 70 to 84 is developing.</div>` : '<div class="tip" style="margin-top:10px">Sample: pod average this month 79; Dylan\'s last 10 calls 76 → 84.</div>'}</div>
   <div style="display:grid;gap:16px">
    ${
      sc.live
        ? `<div class="card"><h3>What you did well</h3><div class="ins-list">${sc.sc.strengths.length ? sc.sc.strengths.map(t => `<div class="ins-item"><span>${esc(t)}</span></div>`).join('') : '<div class="ins-item"><span>Nothing scored full marks yet. Pick one thing below for the next visit.</span></div>'}</div></div>
    <div class="card" id="weakTips"><h3>Three tips from this visit</h3><div class="ins-list">${sc.sc.lines
      .slice()
      .sort((a, b) => a.pts / a.max - b.pts / b.max || b.max - a.max)
      .slice(0, 3)
      .map(
        l =>
          `<div class="ins-item"><span><b>${esc(l.label)}</b> <span class="mono">${l.pts}/${l.max}</span> · ${esc(l.tip || l.why)}</span>${l.moment ? `<span class="src">${esc(l.moment.at)}</span>` : ''}</div>`
      )
      .join('')}</div></div>
    <div class="card"><h3>Opportunities</h3><div class="ins-list">${sc.sc.improvements.map(t => `<div class="ins-item"><span>${esc(t)}</span></div>`).join('')}${sc.miss.map(m => `<div class="ins-item"><span>${esc(m.what)} on "${esc(m.step)}".</span><span class="src">Process</span></div>`).join('')}${!sc.sc.improvements.length && !sc.miss.length ? '<div class="ins-item"><span>Nothing to fix from this visit.</span></div>' : ''}</div></div>`
        : `    <div class="card"><h3>What you did well</h3><div class="ins-list">
     <div class="ins-item"><span>Let Karen describe the upstairs in her own words and wrote it down.</span><span class="src">00:24</span></div>
     <div class="ins-item"><span>Showed the meter next to the label on the capacitor instead of just saying "it's bad".</span><span class="src">Indoor</span></div>
     <div class="ins-item"><span>Caught "could you come Thursday?" and closed on it.</span><span class="src">Close</span></div></div></div>
    <div class="card"><h3>Opportunities</h3><div class="ins-list">
     <div class="ins-item"><span>Asked for a discount before tying price back to the upstairs. Practice it below.</span><span class="src">Options</span></div>
     ${sc.miss.map(m => `<div class="ins-item"><span>${esc(m.what)} on "${esc(m.step)}". Without it the airflow option is a guess.</span><span class="src">Process</span></div>`).join('')}
     <div class="ins-item"><span>Didn't mention the CO alarms when presenting, even though Karen raised it twice.</span><span class="src">Voice</span></div></div></div>`
    }
   </div>
   <div class="card"><h3>Coaching tips for your next call</h3><div class="ins-list">
     <div class="ins-item"><span><b>Value before discount.</b> When they push on price, ask which issue matters most and point to the option that fixes it.</span><span class="pill ai">Practice now ↓</span></div>
     <div class="ins-item"><span><b>Name their words back.</b> "You said the upstairs is miserable. This is the part that fixes that."</span><span class="src">${esc(LEAD)}'s style</span></div>
     <div class="ins-item"><span><b>Record every reading before you leave the step.</b> Coach will remind you, but ${esc(LEAD)} sees each skip.</span><span class="src">Process</span></div></div></div>
${typeof qpHTML === 'function' ? qpHTML() : ''}
${coachSignedIn() && !realRP() ? '' : rpHTML()}
${coachSignedIn() ? '' : bsHTML()}
  </div>` +
      (window.COACH_CLOSE || '');
  });
}
function rpHTML() {
  const RPx = curRP();
  const r = rpState();
  const rd = RPx.rounds[r.i];
  const finished = r.i >= RPx.rounds.length;
  const who = RPx.real ? 'Homeowner (AI)' : 'Tom (AI)';
  const rpAvg = r.picks.length ? Math.round(r.picks.reduce((t, p) => t + p.s, 0) / r.picks.length) : null;
  return `   <div class="card" style="display:grid;gap:10px"><div class="rec-top"><h3>Role-play right now</h3><span class="pill ai">${RPx.real ? 'AI plays the homeowner' : 'AI plays Tom'}</span></div>
    <div class="tip" id="rpTitle">Scenario: ${esc(RPx.title)}.${RPx.real ? '' : " Built from the moment on today's call."} Round ${Math.min(r.i + 1, RPx.rounds.length)} of ${RPx.rounds.length}.</div>
    <div class="txbox" style="max-height:none">${r.picks.map((p, i) => `<div class="tx ho"><span class="sp">${who}</span><span>${esc(RPx.rounds[i].ho)}</span></div><div class="tx"><span class="sp">You</span><span>${esc(p.text)}</span></div><div class="txcue"><b>${p.s}/100</b> · ${esc(p.fb)}</div>`).join('')}
     ${!finished ? `<div class="tx ho"><span class="sp">${who}</span><span>${esc(rd.ho)}</span>${rd.from ? ` <span class="mono">said at ${esc(rd.from.at)}</span>` : ''}</div>` : ''}</div>
    ${
      !finished
        ? `<div class="eyebrow">Pick your answer or say your own</div><div style="display:grid;gap:6px">${rd.opts.map((o, i) => `<button class="btn" style="justify-content:flex-start;text-align:left;font-weight:500" data-act="rppick" data-i="${i}">${esc(o[0])}</button>`).join('')}</div>
     <form class="compose" id="rpForm" style="padding:0"><input class="input" id="rpIn" value="${esc(r.typed)}" placeholder="Or type what you'd say (voice in the real app)" autocomplete="off"><button class="btn primary">Answer</button></form>`
        : `<div class="banner ${rpAvg >= 80 ? 'pass' : 'ai'}"><b>Role-play score ${rpAvg}/100.</b>&nbsp;${rpAvg >= 80 ? 'Ready for the next price objection. Saved to your coaching record.' : 'Try again: lead with their priority before any number.'}</div><div><button class="btn" data-act="rpreset">Run it again</button></div>`
    }
   </div>
`;
}
function bsHTML() {
  const bk = V.bs || 'cheaper';
  const b = BS[bk];
  return `   <div class="card full" style="display:grid;gap:12px"><div class="rec-top"><div><h3>Objection brainstorm</h3><div class="tip">Coach, the techs and ${LEAD} work out the best answer together. The winner becomes Coach's playbook.</div></div>
     <div class="switch" role="group" aria-label="Objection">${Object.keys(BS)
       .map(
         k =>
           `<button data-act="bsel" data-k="${k}" aria-pressed="${k === bk}">${k === 'cheaper' ? 'Cheaper quote' : k === 'think' ? 'Think about it' : 'Spouse not home'}</button>`
       )
       .join('')}</div></div>
    <div class="quote" style="font-size:var(--fs-xl)">${esc(b.title)}<div class="tip">${esc(b.from)}</div></div>
    <div style="display:grid;gap:8px">${b.ideas
      .slice()
      .sort((x, y) => (y.best ? 1 : 0) - (x.best ? 1 : 0) || y.votes - x.votes)
      .map(id => {
        const idx = b.ideas.indexOf(id);
        return `<div class="alert" style="${id.best ? 'border-color:var(--pass);background:var(--pass-soft)' : ''}"><div class="alert-h"><span class="who"><span class="avatar ${id.who === 'AI' ? 'ai' : ''}">${id.who === 'AI' ? 'AI' : id.who.slice(0, 2).toUpperCase()}</span><b>${id.who === 'AI' ? 'Coach' : esc(id.who)}</b>${id.who === 'Marcus' ? '<span class="pill info">Pod leader</span>' : id.who === 'AI' ? '' : '<span class="pill plain">Tech</span>'}</span>
      <span style="display:flex;gap:6px;align-items:center">${id.best ? '<span class="pill pass">Best practice · in Coach playbook</span>' : `<button class="btn small" data-act="bvote" data-i="${idx}">▲ ${id.votes}</button><button class="btn small" data-act="bbest" data-i="${idx}">Make best practice</button>`}</span></div>
      <div>${esc(id.text)}</div>${id.src ? `<div class="tip">Source: ${esc(id.src)}</div>` : ''}</div>`;
      })
      .join('')}</div>
    <form class="compose" id="bsForm" style="padding:0;flex-wrap:wrap"><select class="select" id="bsWho" style="width:auto">${[...new Set([typeof techName === 'function' ? techName().split(' ')[0] : LEAD, 'Dylan', 'Marcus', 'Jordan'])].map(n => `<option>${esc(n)}</option>`).join('')}</select><input class="input" id="bsIn" value="${esc(V.bsDraft || '')}" placeholder="Add an idea" autocomplete="off" style="flex:1;min-width:180px"><button class="btn">Add</button><button class="btn" type="button" data-act="bai" style="color:var(--ai);border-color:var(--ai)">Ask Coach for ideas</button></form>
    ${PLAYBOOK.length ? `<div class="banner pass">Coach playbook updated: ${PLAYBOOK.length} new best practice${PLAYBOOK.length > 1 ? 's' : ''}. Coach now suggests ${PLAYBOOK.length > 1 ? 'these' : 'this'} on live calls, in ${LEAD}'s style.</div>` : ''}
   </div>
`;
}
function rpAnswer(text, score, fb) {
  const r = rpState();
  r.picks.push({ text, s: score, fb });
  r.i++;
  r.typed = '';
  renderCoaching();
}
function rpTyped(t) {
  const l = t.toLowerCase();
  let s = 45,
    fb = 'Okay. Next time tie it to what they said mattered most.';
  if (/upstairs|matter|priorit|most/.test(l)) {
    s = 88;
    fb = 'Good. You brought it back to their priority.';
  }
  if (/thursday|schedule|lock|today/.test(l) && rpState().i === 2) {
    s = 92;
    fb = 'Clear close on their signal.';
  }
  if (/discount|% off|manager/.test(l)) {
    s = Math.min(s, 50);
    fb = 'You reached for a discount. Re-anchor on value first.';
  }
  if (
    /only (good|valid) (today|tonight)|price goes up|any day now|break any day|could kill|death trap|everyone in (your|the) neighborhood/.test(
      l
    )
  ) {
    s = 10;
    fb = 'That is pressure or scare talk. Say what you saw and measured, and let them decide.';
  }
  return [s, fb];
}
Object.assign(ACT, {
  rppick: a => {
    const r = rpState();
    const o = curRP().rounds[r.i].opts[+a.dataset.i];
    rpAnswer(o[0], o[1], o[2]);
  },
  rpreset: () => {
    V.rp = null;
    renderCoaching();
  },
  bsel: a => {
    V.bs = a.dataset.k;
    renderCoaching();
  },
  bvote: a => {
    const k = V.bs || 'cheaper';
    BSYNC.op({ op: 'vote', k, id: BS[k].ideas[+a.dataset.i].id });
    renderCoaching();
  },
  bbest: a => {
    const k = V.bs || 'cheaper';
    BSYNC.op({ op: 'best', k, id: BS[k].ideas[+a.dataset.i].id });
    toast(`Added to Coach playbook. ${LEAD} approved.`);
    renderCoaching();
  },
  bai: () => {
    const k = V.bs || 'cheaper';
    const b = BS[k];
    const t = AIMORE[b.ideas.length % AIMORE.length];
    BSYNC.op({
      op: 'add',
      k,
      idea: { id: BSYNC.nid(), who: 'AI', text: t, votes: 0, src: 'Patterns across pod calls (mock)' },
    });
    renderCoaching();
  },
  coachview: () => setView('coaching'),
});
document.addEventListener('submit', e => {
  if (e.target.id === 'rpForm') {
    e.preventDefault();
    const v = $('#rpIn').value.trim();
    if (!v) return;
    const [s, fb] = rpTyped(v);
    rpAnswer(v, s, fb);
  }
  if (e.target.id === 'bsForm') {
    e.preventDefault();
    const v = $('#bsIn').value.trim();
    if (!v) return;
    BSYNC.op({ op: 'add', k: V.bs || 'cheaper', idea: { id: BSYNC.nid(), who: $('#bsWho').value, text: v, votes: 1 } });
    V.bsDraft = '';
    renderCoaching();
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'rpIn') rpState().typed = e.target.value;
  if (e.target.id === 'bsIn') V.bsDraft = e.target.value;
});

/* ---------- Sales rep track: 100-point call scorecard ----------
   Scored from the visit's checklist, transcript and the live coach triggers that fired.
   In the console the pod leader can change any line; the 1-on-1 script (sales-console.js) builds on it. */
function exampleSalesVisit() {
  const proc = salesSeed();
  const order = proc.steps.map(s => s.id);
  const tx = [],
    data = {},
    memo = {};
  let k = 0;
  proc.steps.forEach((s, i) => {
    for (const l of TX[s.key] || []) {
      k += 11;
      tx.push({
        at: String(Math.floor(k / 60)).padStart(2, '0') + ':' + String(k % 60).padStart(2, '0'),
        sp: l[0],
        text: l[1],
        si: s.id,
        o: l[2] || {},
      });
    }
    trigScan(memo, proc, { tx, data, screen: 'step', idx: i, order });
    for (const f of s.fields) {
      if ((AUTOSKIP[s.id] || []).includes(f.id)) continue;
      if (f.type === 'task') data[f.id] = 'done';
      else if (f.demo !== undefined && f.demo !== '') data[f.id] = f.demo;
    }
  });
  trigScan(memo, proc, { tx, data, screen: 'sync', idx: order.length, order });
  return { v: { tx, data, leadDiscount: 0 }, fired: Object.values(memo) };
}
function salesSource() {
  const live = F.screen === 'sync' || (F.screen === 'step' && F.idx >= 1);
  const who = window.CUR_REP || (typeof techName === 'function' ? techName() : 'Dylan R.');
  if (!live) {
    const ex = exampleSalesVisit();
    return {
      live: false,
      who,
      home: 'Alvarez residence',
      job: Services.jobs.byId('st-48255'),
      v: ex.v,
      fired: ex.fired,
      adj: null,
      key: null,
    };
  }
  const key = window.CUR_KEY || null;
  const adj = key ? (Services.store.get('whcoach_score_adj', {}) || {})[key] : null;
  return {
    live: true,
    who,
    home: (F.job && F.job.home) || 'Visit',
    job: F.job,
    v: F,
    fired: window.CUR_FIRED || Object.values(F.fired || {}),
    adj,
    key,
  };
}
function scorecardHTML(sc, edit) {
  return `<div class="card"><div class="rec-top"><h3>Sales call score</h3><span class="price" style="font-size:var(--fs-3xl);color:${scoreColor(sc.total)}">${sc.total}<span style="font-size:var(--fs-xl);color:var(--muted)"> / 100</span></span></div>
   <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px"><span class="pill ${sc.tier.cls}">${esc(sc.tier.name)}</span><span class="tip">${esc(sc.tier.rule)}</span></div>
   ${sc.cats
     .map(
       c => `<div class="sc-cat"><div class="sc-cat-h"><b>${esc(c.name)}</b><span class="mono">${c.pts} / ${c.max}</span></div><div class="bar"><i style="width:${Math.round((c.pts / c.max) * 100)}%;background:${scoreColor((c.pts / c.max) * 100)}"></i></div>
     ${c.items
       .map(
         i => `<div class="sc-item"><span>${esc(i.label)}${i.edited ? ' <span class="pill info" style="font-size:var(--fs-xs)">Edited by ' + esc(LEAD) + '</span>' : ''}</span>
       <span class="pts">${edit ? `<input class="input mono sc-adj" type="number" min="0" max="${i.max}" step="1" data-sadj="${i.id}" value="${i.pts}" aria-label="Points for ${esc(i.label)}" title="Coach's score: ${i.auto}">` : i.pts} / ${i.max}</span>
       <small>${esc(i.why || '')}</small>${i.moment && i.moment.text ? `<span class="moment">${i.moment.at ? esc(i.moment.at) + ' · ' : ''}"${esc(i.moment.text)}"</span>` : ''}</div>`
       )
       .join('')}</div>`
     )
     .join('')}
   ${edit ? '<div class="tip" style="margin-top:8px">Coach scores each line from the checklist, the transcript and the live triggers. Change any number to override it; the coach\'s score shows on hover.</div>' : ''}
  </div>`;
}
function renderSalesCoaching() {
  const src = salesSource();
  const sc = salesScore(src.v, src.fired, src.adj);
  const edit = typeof oneOnOneHTML === 'function' && !!src.key;
  V.scKey = src.key;
  V.scRep = src.who;
  V.scTech = window.CUR_TECH || (src.key && src.key.startsWith('demo:') ? 'demo' : null);
  V.scFocus = sc.focus ? sc.focus.label : '';
  const commit = typeof oneOnOneHTML !== 'function' ? Services.store.get('whcoach_commit', null) : null;
  const mom = m =>
    m && m.text
      ? `<div class="quote" style="font-size:var(--fs-m);margin-top:6px">${m.at ? `<span class="mono">${esc(m.at)}</span> · ` : ''}"${esc(m.text)}"</div>`
      : '';
  keepFocus(() => {
    $('#app').innerHTML =
      (window.COACH_OPEN || '') +
      `
  <div class="rec-top" style="margin-bottom:14px"><div><span class="eyebrow">After the call · ${esc(src.who)} · ${esc(src.home)} · sales rep track</span><h2 style="font-size:var(--fs-3xl)">Coaching</h2></div>
   <span class="muted" style="font-size:var(--fs-s);max-width:460px">${src.live ? "Scored from this visit's checklist, transcript and live coach triggers." : 'Example score from the demo sales consult. Run a sales visit to score it live.'} Pair every score with the call moment it came from.</span></div>
  <div class="ins">
   ${scorecardHTML(sc, edit)}
   <div style="display:grid;gap:16px;align-content:start">
    ${commit && commit.text ? `<div class="card" style="border-color:var(--ai)"><span class="eyebrow">This week's focus from ${esc(commit.by || LEAD)}</span><h3 style="margin-top:4px">${esc(commit.text)}</h3>${(commit.support || []).length ? `<div class="tip" style="margin-top:6px">Support: ${esc(commit.support.join(', '))}</div>` : ''}</div>` : ''}
    ${sc.win ? `<div class="card"><h3>Win to repeat</h3><div style="margin-top:6px"><b>${esc(sc.win.label)}</b> · ${esc(sc.win.cat)}</div><div class="tip">${esc(sc.win.why || sc.win.desc)}</div>${mom(sc.win.moment)}</div>` : ''}
    <div class="card"><h3>${sc.takeaways.length > 1 ? 'Two takeaways' : 'One takeaway'} for the next call</h3><div class="tip">Feedback is limited to 1 or 2 takeaways per call.</div>
     <div>${sc.takeaways.length ? sc.takeaways.map(t => `<div style="padding:8px 0;border-top:1px solid var(--line)"><div><b>${esc(t.label)}</b> <span class="muted">(${t.pts}/${t.max} · ${esc(t.cat)})</span></div><div class="tip">${esc(t.desc)}</div>${mom(t.moment)}</div>`).join('') : '<div class="empty">Full marks on every line. Refine a talk track or raise the average ticket.</div>'}</div></div>
    <div class="card"><h3>Scorecard tiers</h3><div class="ins-list">${SC_TIERS.map(t => `<div class="ins-item"><span><span class="pill ${t.cls}">${t.min === 85 ? '85–100' : t.min === 70 ? '70–84' : 'Below 70'}</span> <b>${esc(t.name)}</b>. ${esc(t.rule)}</span></div>`).join('')}</div></div>
   </div>
   ${typeof oneOnOneHTML === 'function' ? oneOnOneHTML(sc, src) : ''}
   ${typeof qpHTML === 'function' ? qpHTML() : ''}
   ${coachSignedIn() && !realRP() ? '' : rpHTML()}
   ${coachSignedIn() ? '' : bsHTML()}
  </div>` +
      (window.COACH_CLOSE || '');
  });
}

/* ---------- Brainstorm shared live between the console and every phone (js/relay.js) ----------
   Each change (new idea, vote, "add to playbook") is sent as a small operation to everyone on the pod code.
   The console also keeps the full brainstorm on the relay, so a phone that opens later gets the latest. */
const BSYNC = {
  KEY: 'whcoach_brainstorm_v1',
  rev: 0,
  hub() {
    return typeof renderMonitor === 'function';
  }, // the leader console is the keeper of the full copy
  nid() {
    return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  },
  init() {
    for (const k in BS)
      BS[k].ideas.forEach((x, i) => {
        if (!x.id) x.id = k + '-' + i;
      });
    const saved = Services.store.get(this.KEY, null);
    if (saved && saved.bs) this.load(saved);
  },
  load(st) {
    for (const k in st.bs) {
      if (!BS[k]) BS[k] = st.bs[k];
      else BS[k].ideas = st.bs[k].ideas;
    }
    PLAYBOOK.length = 0;
    for (const k in BS) for (const x of BS[k].ideas) if (x.best) PLAYBOOK.push(x);
    this.rev = st.rev || 0;
  },
  /** Merge a full copy into ours: union of ideas, highest vote count, playbook flags kept. True if anything changed. */
  merge(st) {
    let ch = false;
    for (const k in st.bs) {
      if (!BS[k]) {
        BS[k] = st.bs[k];
        ch = true;
        continue;
      }
      for (const x of st.bs[k].ideas) {
        const y = BS[k].ideas.find(z => z.id === x.id);
        if (!y) {
          BS[k].ideas.push(x);
          ch = true;
          if (x.best) PLAYBOOK.push(x);
        } else {
          if ((x.votes || 0) > (y.votes || 0)) {
            y.votes = x.votes;
            ch = true;
          }
          if (x.best && !y.best) {
            y.best = true;
            PLAYBOOK.push(y);
            ch = true;
          }
        }
      }
    }
    return ch;
  },
  save() {
    this.rev = Date.now();
    Services.store.set(this.KEY, { bs: BS, rev: this.rev });
  },
  apply(o) {
    const b = BS[o.k];
    if (!b) return false;
    if (o.op === 'add') {
      if (!o.idea || b.ideas.some(x => x.id === o.idea.id)) return false;
      b.ideas.push(Object.assign({ votes: 0 }, o.idea));
    } else {
      const x = b.ideas.find(y => y.id === o.id);
      if (!x) return false;
      if (o.op === 'vote') x.votes++;
      else if (o.op === 'best') {
        if (x.best) return false;
        x.best = true;
        PLAYBOOK.push(x);
      }
    }
    this.save();
    return true;
  },
  op(o) {
    if (this.apply(o)) {
      if (window.Relay) Relay.send('coaching/ops', o);
      this.share();
    }
  },
  share() {
    if (this.hub() && window.Relay) Relay.send('coaching/state', { bs: BS, rev: this.rev }, true);
  },
  start() {
    if (!window.Relay || this._on) return;
    this._on = true;
    Relay.on('coaching/ops', o => {
      if (this.apply(o)) {
        this.share();
        if (o.op === 'add' && o.idea)
          toast(`${o.idea.who === 'AI' ? 'Coach' : o.idea.who} added an idea to the brainstorm`);
        if (V.view === 'coaching') renderCoaching();
      }
    });
    Relay.on('coaching/state', st => {
      if (this.hub() || !st || !st.bs) return;
      if (this.merge(st)) {
        this.save();
        if (V.view === 'coaching') renderCoaching();
      }
    });
  },
};
BSYNC.init();
window.BSYNC = BSYNC;
