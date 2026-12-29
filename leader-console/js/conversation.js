/* Whole-Home Coach: the visit conversation (shared: identical in both apps).
   The demo's scripted conversation, the live transcript, customer priorities and the coach's cues.
   Loaded right after js/core.js. */
/* =========================================================
   Live conversation (simulated voice transcription).
   Each line: [speaker, text, {fill, cue, tp (topic), tone, hl (emphasized words), signal, ask}]
   ========================================================= */
const SPK = { T: 'Dylan (tech)', R: 'Dylan (rep)', H: 'Karen', H2: 'Tom', M: 'Live mic', L: 'Lead' };
// customer priority topics: the generic set the server also scores with (scoring.js SCORE_TOPICS)
const TOPICS = window.Scoring ? Scoring.SCORE_TOPICS : {};
const TONEW = { stressed: 2, worried: 2, 'raised pitch': 1.5, emphatic: 1.5, calm: 0 };
const TX = {
  arrive: [
    [
      'T',
      "Hi, I'm Dylan with Demo Home Services. Is it OK if my app listens today so my team can help me in real time?",
    ],
    ['H', "Sure, that's fine."],
    ['T', 'What made today the day you called us?'],
    [
      'H',
      'Honestly the upstairs is miserable. The bedrooms run five or six degrees hotter, and our August bill was $412.',
      {
        tp: ['comfort', 'bills'],
        tone: 'stressed',
        hl: ['miserable', '$412'],
        fill: {
          f_concern: 'Upstairs bedrooms run 5 to 6 degrees hotter. August bill was $412.',
          f_comfort: ['Uneven rooms', 'High bills'],
        },
        cue: 'Heard "miserable" with stress on the upstairs. Filled their concern. Ask how long they plan to stay.',
      },
    ],
    ['T', 'How long are you planning to be in the house?'],
    [
      'H2',
      "We're not going anywhere. Kids are in school here, and I work from home upstairs, so the upstairs really matters.",
      {
        tp: ['comfort'],
        tone: 'emphatic',
        hl: ['upstairs really matters'],
        fill: { f_stay: '5+ yrs' },
        cue: 'Second mention of the upstairs, from Tom this time. Long-term owners with a home office: comfort will outweigh price.',
      },
    ],
  ],
  equip: [
    ['T', 'This looks like the original system. About fourteen years old.'],
    [
      'H',
      "The builder put it in. Nobody's touched it except a guy who added freon two years ago. Is it on its last legs?",
      {
        tp: ['reliability'],
        tone: 'worried',
        hl: ['last legs'],
        cue: 'Refrigerant added before usually means a leak. Watch subcooling on the outdoor step. They are already wondering about system life.',
      },
    ],
  ],
  indoor: [
    ['H', "Is that what's been making the clicking noise when it starts?", { tp: ['noise'], tone: 'calm' }],
    ['T', 'Could be. This capacitor is reading low.'],
    [
      'H',
      'Honestly we change the filter whenever we remember.',
      { cue: 'Filter habit noted. 90-day filter reminders go in the follow-up plan.' },
    ],
  ],
  outdoor: [
    ['H2', 'That cottonwood out front sheds all over the unit every spring.'],
    [
      'T',
      "Yeah, the coil is packed on two sides. I'll show you a photo.",
      { cue: 'Seasonal coil cleaning fits this home. Tagged for a spring reminder.' },
    ],
    [
      'H',
      'Would a clean coil help the upstairs at all? It is so hot up there.',
      {
        tp: ['comfort', 'bills'],
        tone: 'raised pitch',
        hl: ['so hot up there'],
        cue: 'Third time the upstairs has come up. It is their number one issue.',
      },
    ],
  ],
  hp: [['T', 'Switching it to heat now to check the defrost.']],
  gas: [
    [
      'H',
      "Wait, we don't actually have a carbon monoxide detector. Should we?",
      {
        tp: ['safety'],
        tone: 'raised pitch',
        hl: ["don't actually have"],
        cue: 'Say yes. No CO alarm is a safety item: it fails "CO monitor installed" and prices an $89 install.',
      },
    ],
    ['T', "You should, one on each floor. I'll note it."],
  ],
  review: [
    [
      'H',
      'The CO thing really scares me with the kids in the house.',
      {
        tp: ['safety'],
        tone: 'worried',
        hl: ['really scares me'],
        cue: 'Strong worry about CO and the kids. Lead the review with the safety items.',
      },
    ],
    [
      'H2',
      'Be honest. How much life does this system really have left?',
      {
        tp: ['reliability'],
        tone: 'emphatic',
        hl: ['really have left'],
        signal: true,
        cue: 'Buying signal: second question about system life. Present the replacement option seriously.',
      },
    ],
  ],
  present: [
    [
      'H2',
      "That's more than I was expecting. Can you do any better on the price?",
      {
        tp: ['price'],
        tone: 'calm',
        cue: 'Price objection. More than 5% off needs Marcus. Tap "Ask Marcus" to request the sign-today discount.',
        ask: 'present',
      },
    ],
    [
      'H',
      "As long as the upstairs gets fixed and we get the CO alarms, I'm happy.",
      {
        tp: ['comfort', 'safety'],
        tone: 'emphatic',
        hl: ['upstairs gets fixed', 'CO alarms'],
        signal: true,
        cue: 'She named her two priorities again. Point to the airflow evaluation and the CO monitor in option 2.',
      },
    ],
    [
      'H',
      'If we did option two, could you come Thursday?',
      { signal: true, cue: 'Closing signal. Confirm Thursday and move to close.' },
    ],
  ],
  /* sales rep track demo (Alvarez family, replacement consult). Lines are written to set off the live coach triggers. */
  buyer: [
    ['R', "What's going on with the system, and why look at it now?"],
    [
      'H',
      "Well, it started in June. First the upstairs got warm, then our daughter couldn't sleep in her room, and after that Tom moved his desk downstairs because his office was too hot. We just want everyone comfortable again.",
      { tp: ['comfort'], tone: 'stressed', hl: ["couldn't sleep"] },
    ],
    ['R', 'Walk me through the house. Where and when is it least comfortable?'],
    [
      'H',
      "Emma's room is the worst at night, and Tom's office upstairs in the afternoon. The kids' playroom downstairs is fine, so they all end up down there.",
      { tp: ['comfort'] },
    ],
    ['R', 'When this is finished, what has to be true for you to say it was the right call?'],
    ['H', "That everyone sleeps through the night again, and we don't have any regrets about it.", { tp: ['comfort'] }],
    ['R', 'Think of your last big purchase for the house. How did you decide?'],
    ['H', 'The roof. Tom and I talked it over for a few weeks, and we took our time.'],
    ['R', 'Who else will live with this decision, and how do you like to make it together?'],
    ['H', 'Tom, for sure. We need to talk first. We always decide together.'],
    ['R', 'Would you like my recommendation first, or how I got there first?'],
    ['H', 'Walk me through how you got there, please.'],
    ['R', 'And how much detail is useful to you: the short version or all of it?'],
    ['H', 'All of it. I want to understand it before Tom calls in.'],
  ],
  warmup: [
    [
      'R',
      "Hi Karen, I'm Dylan. Thanks for having me back after the tune-up. Is it OK if my app listens so my team can help me in real time?",
    ],
    ['H', 'Sure. Come on in, mind the dog.'],
    [
      'R',
      "Before anything, we've got a great financing special this month, zero percent for 18 months on a new system.",
    ],
    ['H', "Okay. My husband isn't here, he's at work until six.", { tp: ['price'] }],
    [
      'R',
      "No problem. Here's how I'd like to spend our time: a few questions, a walk through the house together, then a few custom options, and we decide together if there's a fit. Can Tom join by phone when we get to options?",
    ],
    ['H', 'Yes, he can call in.'],
  ],
  discovery: [
    ['R', 'How has the system been for you?'],
    ['H', "It's fine, I guess."],
    [
      'R',
      'Great. So the way these systems work, your current unit is a single stage, it runs full blast or not at all, and a two stage or variable speed system would modulate, the newer ones are far more efficient and quieter, and there are rebates and a lot of options we can talk about later once I see the ductwork and the attic and how the returns are laid out.',
    ],
    ['H', 'Okay.'],
    ['R', 'What would you change about how the house feels?'],
    [
      'H',
      'Honestly the upstairs is miserable. The bedrooms are so hot, and our August bill was $412.',
      { tp: ['comfort', 'bills'], tone: 'stressed', hl: ['miserable', '$412'] },
    ],
    [
      'H',
      "And it's loud. It clunks every time it starts. Tom works from home upstairs and says he can't think.",
      { tp: ['noise', 'comfort'], tone: 'emphatic', hl: ["can't think"] },
    ],
  ],
  audit: [
    ['R', 'Your static pressure is 0.78 and the SEER on this unit is maybe 10.'],
    ['H', 'I have no idea what that means.'],
    [
      'R',
      "Fair. It means the system can't pull the heat out of the upstairs, which is why those bedrooms are hot and why the bill is so high. Come look at this return with me.",
    ],
    ['H', "Oh wow, that's tiny for the whole upstairs.", { tp: ['comfort'] }],
  ],
  summary: [
    [
      'R',
      'So you want the upstairs even, the bills down, and a quieter start-up. And what we found is the small return and a 14 year old system. Did I get that right?',
    ],
    ['H', "Yes, that's exactly it."],
  ],
  options: [
    ['R', "Let me start with the basic option, it's the cheapest. It's a straight swap for $9,400."],
    ['H', "Wow, that's a lot more than I expected.", { tp: ['price'], tone: 'raised pitch', hl: ['a lot more'] }],
    [
      'R',
      'Let me show you all three. The Best option is $189 a month and fixes the upstairs completely with a variable speed system and a new return.',
    ],
  ],
  objections: [
    ['H2', "Hi, it's Tom on speaker. What would the monthly payment be on the middle one?", { tp: ['price'] }],
    [
      'R',
      'About $149 a month. Other than the payment, is there anything else that would keep you from moving forward?',
    ],
    ['H', 'We did get other quotes. And I want to talk it over with Tom properly.', { tp: ['price'] }],
    [
      'H2',
      'If it fixes my office upstairs, the payment is fine.',
      { tp: ['comfort'], tone: 'emphatic', hl: ['fixes my office'] },
    ],
  ],
  salesclose: [
    ['R', 'Which option would you like to move forward with?'],
    ['H', "Let's do it, the middle one. When can you install?", { signal: true }],
    ['R', 'Tuesday the 15th at 8. Let me walk you through the scope line by line and the financing terms.'],
  ],
  close: [
    ['T', "Thursday at 8 works. I'll get your signature here."],
    [
      'H',
      'Great. And please send me that thing about where to put the CO alarms.',
      { tp: ['safety'], tone: 'calm', cue: 'Added to follow-up: send the CO alarm placement guide.' },
    ],
  ],
};
function clock() {
  const t = Math.max(0, Math.floor((Date.now() - (F.t0 || Date.now())) / 1000));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
function later(fn, ms) {
  const id = setTimeout(fn, ms);
  F.timers.push(id);
  return id;
}
function linesFor(s) {
  if (P.visit && s.key === 'discovery') return []; // their answers follow the questions instead (js/visitask.js, DEMO)
  let l = TX[s.key] || (window.HH && HH.TX[s.key]) || [];
  if (trackOf(P) !== 'tech') l = l.map(x => (x[0] === 'T' ? ['R', x[1], x[2]] : x));
  return l;
}
function playStep() {
  const s = curStep();
  if (!s || F.consent !== 'yes' || F.played[s.key] || F.listen === 'mic' || (F.job && !F.job.demo)) return;
  F.played[s.key] = true;
  const lines = linesFor(s);
  let i = 0;
  const myF = F;
  const go = () => {
    if (F !== myF || i >= lines.length) return;
    const [sp, text, o = {}] = lines[i++];
    F.tx.push({ at: clock(), sp, text, o, step: s.title, si: s.id });
    if (window.AutoFill) AutoFill.line(text, s);
    if (o.fill)
      for (const k in o.fill) {
        const v = F.data[k];
        if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) {
          F.data[k] = Array.isArray(o.fill[k]) ? o.fill[k].slice() : o.fill[k];
          F.heard[k] = true;
        }
      }
    if (o.cue) {
      F.cue = { text: o.cue, ask: o.ask, signal: o.signal, at: clock() };
      F.tx.push({ cue: o.cue, at: clock() });
    }
    if (o.signal) F.signals.push(text);
    refresh();
    later(go, F.auto ? 1700 : 2800);
  };
  later(go, 900);
}
/* The visit's transcript in the shared scoring shape (scoring.js): role, time, step, topics. */
const ROLE_OF = { T: 'employee', R: 'employee', H: 'customer', H2: 'customer', M: 'unknown' };
function atMs(at) {
  const m = /^(\d+):(\d\d)$/.exec(at || '');
  return m ? (+m[1] * 60 + +m[2]) * 1000 : null;
}
function visitLines() {
  return F.tx
    .filter(l => !l.cue && l.text)
    .map(l => ({
      ms: l.ms != null ? l.ms : atMs(l.at),
      at: l.at,
      rid: l.rid || null,
      role: ROLE_OF[l.sp] || 'other',
      label: l.sp,
      text: l.text,
      tone: (l.o && l.o.tone) || null,
      tp: (l.o && l.o.tp) || null,
      relevance: 'conversation',
      sid: l.si || (stepByTitle(l.step) || {}).id || null,
    }));
}
function stepByTitle(t) {
  return t ? (P.steps || []).find(s => s.title === t) : null;
}
/** Customer priorities: only customer lines count (and unlabeled live-mic lines); a stressed tone or a line said
 *  louder than usual counts more. Same rule as the server (scoring.js prioritiesFrom). */
function priorities() {
  if (!window.Scoring) return [];
  return Scoring.prioritiesFrom(visitLines()).map(p =>
    Object.assign(p, {
      tones: p.emphasis ? ['emphasis'] : [],
      quotes: p.quotes.map(q => Object.assign({ who: 'Customer' }, q)),
    })
  );
}
function prioRows(list, max) {
  const top = list[0] ? list[0].score : 1;
  return list
    .slice(0, max || 6)
    .map(
      p =>
        `<div class="prow"><b style="font-weight:600">${esc(TOPICS[p.key].label)}</b><span class="sc">${p.score.toFixed(1)}</span><div class="bar"><i style="width:${Math.round((p.score / top) * 100)}%"></i></div><small>Said ${p.mentions}×${p.emphasis ? ` · ${p.emphasis}× with emphasis` : ''}</small></div>`
    )
    .join('');
}
const ADDRESSES = [
  [/static|return|duct|plenum|airflow|system,/i, ['comfort', 'bills']],
  [/coil/i, ['bills', 'comfort']],
  [/CO |combustion|flame|gas valve|flue|limit/i, ['safety']],
  [/CO monitor/i, ['safety']],
  [/capacitor|start kit/i, ['noise', 'reliability']],
  [/matched system|16 SEER2/i, ['reliability', 'bills', 'comfort']],
  [/Comfort Club/i, ['reliability']],
];
function speaksTo(t) {
  const s = new Set();
  for (const l of t.lines) for (const [re, tps] of ADDRESSES) if (re.test(l.name)) tps.forEach(x => s.add(x));
  return [...s];
}
function prioReminder(where) {
  const pr = priorities();
  if (!pr.length) return '';
  const top = pr.slice(0, 3);
  const q = top[0].quotes.find(x => x.text) || {};
  return `<div class="cue"><div class="cue-h"><span>${where === 'present' ? 'Remind before you present' : 'What matters most to them'}</span><span class="pill ai">From voice</span></div>
    <div style="font-size:var(--fs-s)">Ranked by how often they raised it and how they said it. ${where === 'present' ? `Open with <b>${esc(TOPICS[top[0].key].short.toLowerCase())}</b>; ${esc(q.who || 'they')} said "${esc(q.text || '')}"` : ''}</div>
    <div class="prio">${prioRows(top, 3)}</div></div>`;
}
function hlText(l) {
  let t = esc(l.text);
  for (const h of (l.o && l.o.hl) || []) {
    t = t.replace(esc(h), `<mark>${esc(h)}</mark>`);
  }
  return t;
}
function txLine(l) {
  if (l.cue) return `<div class="txcue"><b>Coach</b> · ${esc(l.cue)}</div>`;
  const ho = l.sp !== 'T';
  const o = l.o || {};
  return `<div class="tx ${ho ? 'ho' : ''}"><span class="sp"><span class="mono">${l.at}</span>${esc(SPK[l.sp])}${o.tone && o.tone !== 'calm' ? `<span class="tone">${esc(o.tone)}</span>` : ''}${o.tp && ho ? o.tp.map(t => `<span class="pill plain" style="font-size:var(--fs-xs)">${esc(TOPICS[t].short)}</span>`).join('') : ''}</span><span>${hlText(l)}</span></div>`;
}
function transcriptHTML() {
  return `<div class="msgs">${F.consent !== 'yes' ? '<div class="empty">Homeowner declined recording. Coach works from what you type.</div>' : F.tx.length ? F.tx.map(txLine).join('') : '<div class="empty">Listening. The transcript appears here as the conversation happens.</div>'}</div>
  ${priorities().length ? `<div style="padding:8px 12px;border-top:1px solid var(--line)"><div class="eyebrow" style="margin-bottom:6px">What matters to them so far</div><div class="prio">${prioRows(priorities(), 3)}</div></div>` : ''}`;
}
function liveBarHTML() {
  if (F.consent !== 'yes' || F.listen === 'type')
    return `<div class="livebar" style="cursor:default"><span class="pill plain">Typing mode</span><span class="last">${F.consent !== 'yes' ? 'Homeowner declined recording' : 'Listening is off in Settings'}</span></div>`;
  if (F.listen === 'mic' && F.micState && F.micState !== 'listening') {
    const stuck = /^(paused|error|stopped)/.test(F.micState);
    return `<button class="livebar" data-act="${stuck ? 'micresume' : 'openlive'}"><span class="pill warn">Mic ${esc(F.micState)}</span><span class="last">${stuck ? 'Tap to start listening again' : 'Tap to see the transcript'}</span></button>`;
  }
  const last = [...F.tx].reverse().find(l => !l.cue);
  return `<button class="livebar" data-act="openlive"><span class="rec"></span><b>Listening</b><span class="mono">${clock()}</span><span class="last">${last ? esc(SPK[last.sp].split(' ')[0]) + ': ' + esc(last.text) : 'Waiting for the conversation…'}</span></button>`;
}
function cueHTML() {
  if (!F.cue) return '';
  const c = F.cue;
  return `<div class="cue ${c.warn ? 'warn' : ''}"><div class="cue-h"><span>${c.warn ? 'Coach caught a missed step' : c.trig ? 'Coach prompt · ' + esc(c.trig) : c.signal ? 'Coach heard a buying signal' : 'Coach heard'}${c.at ? ` · ${c.at}` : ''}</span><button data-act="dismisscue" aria-label="Dismiss">✕</button></div>
   <div>${esc(c.text)}</div>
   <div class="speaks"><span>Also spoken in your earbud</span>${c.back ? `<button class="btn small" data-act="goback" data-sid="${c.back}" style="margin-left:auto">Go back now</button>` : ''}${c.ask ? `<button class="btn small" data-act="suggestk" data-k="${c.ask}" style="margin-left:auto">Ask ${LEAD}</button>` : ''}</div></div>`;
}
function guideHTML() {
  if (F.guide) {
    const s = stepById(F.guide.sid);
    return `<div class="guide"><div class="who"><span class="avatar">MR</span><b>${LEAD}</b><span class="pill info">Sales lead</span></div><div>${esc(F.guide.text)}</div><button class="btn primary small" data-act="goguide">Go to "${esc(s ? s.title : 'step')}"</button></div>`;
  }
  if (F.returnIdx != null && F.returnIdx !== F.idx) {
    const s = visibleSteps()[F.returnIdx];
    return `<div class="guide"><div>Finish the missed items here, then pick up where you were.</div><button class="btn small" data-act="resume">Back to "${esc(s ? s.title : '')}"</button></div>`;
  }
  return '';
}
function missedFor(s) {
  return s.fields.filter(f => f.required && itemOn(f, F.data) && !isAnswered(f));
}
function aiCatchMissed(s) {
  if (!s) return;
  const miss = missedFor(s);
  if (!miss.length) return;
  F.aiCaught[s.id] = true;
  F.cue = {
    warn: true,
    back: s.id,
    at: clock(),
    text: `You moved on from "${s.title}" with ${miss.length} required item${miss.length > 1 ? 's' : ''} open: ${miss.map(f => f.label).join(', ')}. ${LEAD} can see this.`,
  };
}
function liveMissed() {
  if (F.screen === 'brief') return [];
  const vs = visibleSteps();
  const upto = F.screen === 'step' ? F.idx : vs.length;
  const out = [];
  vs.forEach((s, i) => {
    if (i < upto || (F.returnIdx != null && i < F.returnIdx)) {
      const m = missedFor(s);
      if (m.length)
        out.push({
          sid: s.id,
          step: s.title,
          what: m.map(f => f.label).join(', ') + ' not recorded',
          by: F.aiCaught[s.id] ? 'AI caught' : 'Process rule',
          state: F.guided[s.id],
        });
    }
  });
  return out;
}
const wait = ms => new Promise(r => later(r, ms));
const AUTOSKIP = { s_brief: ['f_dm'], s_indoor: ['Duct static pressure'], ss_disc: ['k_stay'] };
function seedFor(track) {
  if (typeof TRACK_DEFS !== 'undefined' && TRACK_DEFS[track]) return TRACK_DEFS[track].seed();
  return track === 'sales' && typeof salesSeed === 'function' ? salesSeed() : seed();
}
function trackOf(p) {
  return (p && p.track) || 'tech';
}
async function autoplay() {
  if (F.auto) return;
  if (F.screen === 'sync') {
    F.timers.forEach(clearTimeout);
    F = freshVisit();
  }
  F.auto = true;
  F.consent = 'yes';
  const me = F;
  if (F.screen !== 'step') {
    F.screen = 'step';
    F.idx = 0;
    F.t0 = Date.now();
  }
  refresh();
  while (F === me && F.auto && F.screen === 'step') {
    const s = curStep();
    playStep();
    await wait(linesFor(s).length * 1700 + 1200);
    if (F !== me || !F.auto) break;
    if (F.guide) {
      await wait(1200);
      ACT.goguide();
      await wait(1500);
      const g = curStep();
      demoFillOnly(g, missedFor(g));
      F.guided[g.id] = 'fixed';
      refresh();
      await wait(1500);
      ACT.resume();
      await wait(800);
      continue;
    }
    demoFill(s);
    for (const k of AUTOSKIP[s.id] || []) {
      const f = s.fields.find(x => x.id === k || x.label === k);
      if (f) delete F.data[f.id];
    }
    if (s.special === 'proposal' && !F.leadDiscount) {
      refresh();
      ask(SCRIPTS.present[0].q, SCRIPTS.present[0]);
      await wait(4200);
      if (F !== me || !F.auto) break;
    }
    refresh();
    await wait(1600);
    if (F !== me || !F.auto) break;
    if (F.guide) continue;
    aiCatchMissed(s);
    const vs = visibleSteps();
    if (F.idx < vs.length - 1) F.idx++;
    else {
      F.screen = 'sync';
      F.auto = false;
    }
    refresh();
    await wait(700);
  }
  F.auto = false;
  refresh();
}
function demoFillOnly(s, fields) {
  const keep = {};
  for (const f of s.fields) if (!fields.includes(f) && F.data[f.id] !== undefined) keep[f.id] = F.data[f.id];
  demoFill(s);
  for (const f of s.fields)
    if (!fields.includes(f)) {
      if (f.id in keep) F.data[f.id] = keep[f.id];
      else delete F.data[f.id];
    }
}
