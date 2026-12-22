/* Whole-Home Coach: scoring rules (shared: identical in both apps, and copied into the server)
   ---------------------------------------------------------------------------------------------
   One set of rules for the phone, the console and the server re-scoring (backend function "rescore").
   The server's copy is generated from this file and the scoring parts of sales.js and tenancy.js by
   scripts/gen-server-rules.mjs; CI fails if the generated file is out of date. Keep the code between the
   @server-rules markers pure: no DOM, no F/P/V globals, plain inputs in, plain results out.

   Input lines (the same shape everywhere):
     { ms, end, rid, at, role: 'employee'|'customer'|'unknown'|'other', label, text, tone, level_db,
       relevance: 'conversation'|'background'|'off_topic', sid, tp }
   ms/end: from the start of the visit; rid: recording id (for a play button); at: 'mm:ss';
   label: the engine's speaker label; sid: the step the employee was on; tp: topics already tagged.
*/
/* @server-rules:begin scoring */
const SCORE_TOPICS = {
  comfort: {
    label: 'Comfort: rooms too hot, cold or uneven',
    short: 'Comfort',
    re: /upstairs|downstairs|too hot|too cold|hot up|uneven|bedroom|stuffy|comfort|can'?t (cool|heat)|never (cools|warms)/i,
  },
  bills: {
    label: 'Energy bills',
    short: 'Energy bills',
    re: /\bbills?\b|power bill|electric bill|gas bill|utility|energy|\$\d/i,
  },
  safety: {
    label: 'Safety (CO, gas, electrical)',
    short: 'Safety',
    re: /carbon monoxide|\bco\b|gas (leak|smell)|smell (gas|burning)|spark|shock|safe(ty)?\b|fire hazard|on fire|scorch/i,
  },
  reliability: {
    label: 'Reliability and how long it will last',
    short: 'Reliability',
    re: /how long|last(s)? (much )?longer|break(s)? down|broke|keeps? (failing|breaking)|old\b|years old|life(span)?|reliab|replace/i,
  },
  price: {
    label: 'Budget and price',
    short: 'Budget',
    re: /price|cost|afford|budget|expensive|cheaper|discount|payment|financ/i,
  },
  noise: { label: 'Noise', short: 'Noise', re: /nois|click|loud|rattl|bang|clunk|squeal|hum(ming)?\b/i },
  air_quality: {
    label: 'Air quality: dust, allergies, smells, humidity',
    short: 'Air quality',
    re: /dust|allerg|asthma|smell|odor|musty|mold|humid|dry air|air quality|filter/i,
  },
  water: {
    label: 'Water: hot water, hard water, leaks',
    short: 'Water',
    re: /hot water|water heater|hard water|scale|spots|leak|drip|water pressure/i,
  },
  timing: {
    label: 'Timing: how soon, scheduling',
    short: 'Timing',
    re: /how soon|when can|this week|today|tomorrow|schedul|wait(ing)?\b|urgent|asap|before (summer|winter)/i,
  },
};
const SCORE_TONE_W = { stressed: 2, worried: 2, 'raised pitch': 1.5, emphatic: 1.5, calm: 0 };
const SCORE_TIERS = [
  { min: 85, name: 'Strong' },
  { min: 70, name: 'Developing' },
  { min: 0, name: 'At risk' },
];
function scoreTier(n) {
  return SCORE_TIERS.find(t => n >= t.min).name;
}
function tagTopics(text) {
  const t = String(text || '');
  return Object.keys(SCORE_TOPICS).filter(k => SCORE_TOPICS[k].re.test(t));
}
function fmtAt(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function scoreMedian(xs) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
/** Lines that count as the conversation (TV, radio and other rooms left out). */
function convLines(lines) {
  return (lines || []).filter(
    l => l && l.text && (!l.relevance || l.relevance === 'conversation') && l.role !== 'other'
  );
}
function wordsOf(t) {
  return String(t || '')
    .split(/\s+/)
    .filter(Boolean).length;
}
const EMPHASIS_DB = 4; // a line this many dB louder than the same speaker's usual counts as emphasis

/** Customer priorities. Only customer lines count (and unlabeled lines when the engine gave no speakers);
 *  the employee raising a topic does not. A stressed tone or a line louder than that speaker's usual counts
 *  more. Returns [{key,label,short,mentions,score,emphasis,quotes:[{ms,rid,at,text,loud}]}], best first. */
function prioritiesFrom(lines) {
  const heard = convLines(lines).filter(l => l.role === 'customer' || l.role === 'unknown');
  const usual = {};
  const by = {};
  for (const l of heard)
    if (l.level_db != null) {
      const k = l.label || l.role;
      (by[k] = by[k] || []).push(l.level_db);
    }
  for (const k in by) usual[k] = scoreMedian(by[k]);
  const m = {};
  for (const l of heard) {
    const tps = l.tp && l.tp.length ? l.tp.filter(t => SCORE_TOPICS[t]) : tagTopics(l.text);
    if (!tps.length) continue;
    const u = usual[l.label || l.role];
    const loud = l.level_db != null && u != null && by[l.label || l.role].length >= 3 && l.level_db >= u + EMPHASIS_DB;
    const w = Math.max(SCORE_TONE_W[l.tone] || 0, loud ? 1.5 : 0);
    for (const t of tps) {
      const p = (m[t] = m[t] || {
        key: t,
        label: SCORE_TOPICS[t].label,
        short: SCORE_TOPICS[t].short,
        mentions: 0,
        score: 0,
        emphasis: 0,
        quotes: [],
      });
      p.mentions++;
      p.score += 1 + w;
      if (w) p.emphasis++;
      if (p.quotes.length < 6)
        p.quotes.push({
          ms: l.ms == null ? null : l.ms,
          rid: l.rid || null,
          at: l.at || fmtAt(l.ms),
          text: String(l.text).slice(0, 240),
          loud: !!w,
        });
    }
  }
  return Object.values(m).sort((a, b) => b.score - a.score || b.mentions - a.mentions);
}
/** Talk time: who talked how much, the longest stretch the employee talked without the customer, and talk-overs
 *  (the customer starting while the employee was still talking, by more than half a second). */
function talkTime(lines) {
  const cl = convLines(lines).filter(l => l.role === 'employee' || l.role === 'customer');
  const dur = l => (l.end != null && l.ms != null && l.end > l.ms ? l.end - l.ms : wordsOf(l.text) * 400);
  let emp = 0,
    cus = 0,
    run = 0,
    runStart = null,
    longest = 0,
    longestAt = null,
    overs = 0;
  const overAt = [];
  const ord = cl.slice().sort((a, b) => (a.ms || 0) - (b.ms || 0));
  for (let i = 0; i < ord.length; i++) {
    const l = ord[i];
    const d = dur(l);
    if (l.role === 'employee') {
      emp += d;
      if (!run) runStart = l;
      run += d;
      if (run > longest) {
        longest = run;
        longestAt = runStart;
      }
    } else {
      cus += d;
      run = 0;
      const p = ord[i - 1];
      if (p && p.role === 'employee' && p.end != null && l.ms != null && l.ms < p.end - 500) {
        overs++;
        if (overAt.length < 5) overAt.push({ ms: l.ms, rid: l.rid || null, at: l.at || fmtAt(l.ms) });
      }
    }
  }
  const total = emp + cus;
  return {
    employee_ms: Math.round(emp),
    customer_ms: Math.round(cus),
    employee_pct: total ? Math.round((emp / total) * 100) : null,
    longest_ms: Math.round(longest),
    longest_at: longestAt
      ? { ms: longestAt.ms, rid: longestAt.rid || null, at: longestAt.at || fmtAt(longestAt.ms) }
      : null,
    talkovers: overs,
    talkover_at: overAt,
    labeled: cl.length > 0,
  };
}
/** The step the employee was on at a moment: timeline is [{sid, ms}] of step entries, in any order. */
function stepAt(ms, timeline) {
  let cur = null,
    best = -Infinity;
  for (const t of timeline || [])
    if (t.ms <= ms && t.ms > best) {
      best = t.ms;
      cur = t.sid;
    }
  return cur;
}

const OPEN_Q = /^(so,? |and,? |okay,? |ok,? )?(what|how|why|tell me|walk me|describe|help me understand)\b/i;
const OBJECTION_RE =
  /(too (much|expensive|high)|more than (i|we) (expected|wanted|thought)|can(not|'t) afford|think about it|talk (it over|to my (wife|husband|spouse|partner))|other (quotes?|bids?|companies)|get(ting)? (another|more) quotes?|not (right )?now|wait (until|till)|next (year|month)|(better|lower) price|cheaper)/i;
const DISCOUNT_RE = /discount|knock (it |that )?off|\d+ ?% off|take .{0,20} off|best price|price match|come down on/i;
const ASK_RE =
  /which (option|one)|move forward|go ahead (with|today)|get (this|that|it|you) (scheduled|on the (calendar|schedule))|ready to (go|get started)|shall we|want me to (schedule|book|set)|would you like (to|me to) (schedule|book|start)/i;
const NEXT_RE =
  /schedul|install (date|day)|come back|follow(-| )?up|next step|i'?ll (call|send|text|email)|(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|tomorrow at|next week/i;
const STAY_RE =
  /how long (do you|are you|will you) (plan|planning|think|expect)|plan(ning)? (on|to) stay|stay(ing)? in (the|this) (home|house)|years in (the|this) (home|house)/i;
const DECIDE_RE =
  /who (else )?(makes|decides|is (involved|part))|anyone else (who|that|involved)|decision(-| )?makers?|both (of you|be) (here|there|on)|your (wife|husband|spouse|partner) (be|join|available)/i;
const MONTHLY_RE = /(a|per|\/) ?month|monthly|payments? of/i;
function fieldWhere(steps, re) {
  for (const s of steps) for (const f of s.fields || []) if (re.test(f.id + ' ' + (f.label || ''))) return f;
  return null;
}
function filledVal(v) {
  return v != null && v !== '' && !(Array.isArray(v) && !v.length) && v !== 'skip';
}
function visibleStepsOf(proc, data) {
  return ((proc && proc.steps) || []).filter(s => !s.cond || !s.cond.length || s.cond.includes((data || {}).f_systype));
}
function lineMoment(l) {
  return l ? { ms: l.ms == null ? null : l.ms, rid: l.rid || null, at: l.at || fmtAt(l.ms) } : null;
}

/** The 100-point technician visit score. inp: {proc, data, lines, options:[{title,price,monthly,chosen}], outcome}.
 *  Every line has points, a reason and, where one exists, the call moment it came from ({ms, rid, at}).
 *  Moments carry no words: the console shows the line from the transcript, so scores never hold customer words. */
function techVisitScore(inp) {
  const steps = visibleStepsOf(inp.proc, inp.data),
    d = inp.data || {},
    opts = inp.options || [];
  const all = convLines(inp.lines)
    .slice()
    .sort((a, b) => (a.ms || 0) - (b.ms || 0));
  const emp = all.filter(l => l.role === 'employee'),
    cus = all.filter(l => l.role === 'customer' || l.role === 'unknown');
  const labeled = all.some(l => l.role === 'employee' || l.role === 'customer');
  // when the findings and options begin: the first step that presents (proposal, score review, findings, options)
  const presIdx = steps.findIndex(
    s =>
      s.special === 'proposal' ||
      (s.special === 'hh' && /score|bundle/.test(s.hh || '')) ||
      /review|finding|present|option|recommend|repair vs/i.test(s.title || '')
  );
  const presSids = presIdx < 0 ? [] : steps.slice(presIdx).map(s => s.id);
  const firstPres = all.find(l => presSids.includes(l.sid));
  const presMs = firstPres ? firstPres.ms : Infinity;
  const L = [];
  const add = (id, label, max, pts, why, moment, improve) =>
    L.push({
      id,
      label,
      max,
      pts: Math.max(0, Math.min(max, Math.round(pts))),
      why,
      moment: moment || null,
      improve: improve || null,
    });

  // 1. Process adherence (25): required items recorded, in the steps that applied to this system
  {
    const per = steps.map(s => {
      const req = (s.fields || []).filter(f => f.required);
      const open = req.filter(f => !isDoneVal(d[f.id]));
      return { s, req: req.length, open };
    });
    const req = per.reduce((t, x) => t + x.req, 0),
      open = per.flatMap(x => x.open.map(f => ({ step: x.s.title, sid: x.s.id, item: f.label })));
    const pts = req ? (25 * (req - open.length)) / req : 25;
    add(
      'adherence',
      'Process adherence',
      25,
      pts,
      req
        ? `${req - open.length} of ${req} required items recorded${
            open.length
              ? '; missed: ' +
                open
                  .slice(0, 3)
                  .map(o => o.item)
                  .join(', ') +
                (open.length > 3 ? ` and ${open.length - 3} more` : '')
              : ''
          }.`
        : 'This process has no required items.',
      null,
      open.length ? 'Record every required item before moving on: ' + open[0].item + '.' : null
    );
    L.missed = per
      .filter(x => x.open.length)
      .map(x => ({ sid: x.s.id, step: x.s.title, items: x.open.map(f => f.label) }));
  }
  // 2. Discovery (15): concern in their words; how long they plan to stay and who decides; open questions before findings
  {
    const concernF = fieldWhere(steps, /concern|their words|why today|main reason|reason for (the )?call/i);
    const said = cus.find(l => l.ms < presMs && tagTopics(l.text).length);
    const a = (concernF && filledVal(d[concernF.id]) ? 3 : 0) + (said ? 2 : 0);
    const stayF = fieldWhere(steps, /k_stay|plan to stay|how long.*(stay|home|house)/i),
      dmF = fieldWhere(steps, /f_dm|k_dm|decision|decid/i);
    const stayL = emp.find(l => STAY_RE.test(l.text)),
      dmL = emp.find(l => DECIDE_RE.test(l.text));
    const stay = !!(stayL || (stayF && filledVal(d[stayF.id]))),
      dm = !!(dmL || (dmF && filledVal(d[dmF.id])));
    const qs = emp.filter(l => l.ms < presMs && /\?\s*$/.test(l.text) && OPEN_Q.test(l.text.trim()));
    const c = qs.length >= 2 ? 5 : qs.length === 1 ? 3 : 0;
    add(
      'discovery',
      'Discovery',
      15,
      a + (stay ? 2.5 : 0) + (dm ? 2.5 : 0) + c,
      `${a >= 5 ? 'Their concern is on record in their words' : a ? 'Concern partly on record' : 'Their concern was not recorded in their words'}; ${stay && dm ? 'asked how long they plan to stay and who decides' : stay ? 'asked how long they plan to stay, not who decides' : dm ? 'asked who decides, not how long they plan to stay' : 'did not ask how long they plan to stay or who decides'}; ${qs.length} open question${qs.length === 1 ? '' : 's'} before the findings.`,
      lineMoment(said || qs[0] || stayL || dmL),
      c < 5
        ? 'Ask two open "what" or "how" questions before you show any findings.'
        : !stay || !dm
          ? 'Ask how long they plan to stay in the home and who else decides.'
          : null
    );
  }
  // 3. Listening for priorities (15): came back to their top concern when presenting; recorded it; let them talk
  {
    const pr = prioritiesFrom(all);
    const top = pr[0];
    const back = top ? emp.find(l => l.ms >= presMs && tagTopics(l.text).includes(top.key)) : null;
    const concernF = fieldWhere(steps, /concern|their words|priorit|why today|main reason/i);
    const tt = talkTime(all);
    const cpct = tt.employee_pct == null ? null : 100 - tt.employee_pct;
    const talkPts = cpct == null ? 3 : cpct >= 40 ? 5 : cpct >= 30 ? 3 : cpct >= 20 ? 1 : 0;
    add(
      'listening',
      'Listening for priorities',
      15,
      (back ? 6 : 0) + (concernF && filledVal(d[concernF.id]) ? 4 : 0) + talkPts,
      `${top ? (back ? `Came back to "${top.short.toLowerCase()}" when presenting` : `Did not come back to their top concern ("${top.short.toLowerCase()}") when presenting`) : 'No clear customer priority was heard'}; ${concernF && filledVal(d[concernF.id]) ? 'recorded it' : 'concern not recorded'}; ${cpct == null ? 'talk time needs speaker labels' : 'the customer talked ' + cpct + '% of the time'}.`,
      lineMoment(back || (top && top.quotes[0])),
      !back && top
        ? `Open your options with their top concern: ${top.short.toLowerCase()}.`
        : cpct != null && cpct < 30
          ? 'Let them talk more: ask, then wait.'
          : null
    );
  }
  // 4. Presenting options (20): more than one option; every failed item backed by a reading, note or photo; monthly payments
  {
    const n = opts.length;
    const a = n >= 2 ? 8 : n === 1 ? 3 : 0;
    const fails = steps.flatMap(s =>
      (s.fields || []).filter(f => f.type === 'check' && d[f.id] && d[f.id].r === 'fail').map(f => ({ f, v: d[f.id] }))
    );
    const backed = fails.filter(
      x =>
        (x.v.v != null && x.v.v !== '') ||
        (x.v.note && String(x.v.note).trim().length >= 4) ||
        x.v.photo ||
        (x.v.photos && x.v.photos.length)
    );
    const b = fails.length ? (7 * backed.length) / fails.length : 7;
    const monthlyL = emp.find(l => l.ms >= presMs && MONTHLY_RE.test(l.text));
    const mo = opts.some(o => o.monthly) || !!monthlyL;
    add(
      'options',
      'Presenting options',
      20,
      a + b + (mo ? 5 : 0),
      `${n ? n + ' option' + (n > 1 ? 's' : '') + ' shown' : 'No options recorded'}; ${fails.length ? backed.length + ' of ' + fails.length + ' failed items backed by a reading, note or photo' : 'no failed items'}; ${mo ? 'monthly payments shown' : 'no monthly payment shown'}.`,
      lineMoment(monthlyL),
      n < 2
        ? 'Show more than one option so they can choose.'
        : backed.length < fails.length
          ? 'Back every failed item with a reading, a note or a photo.'
          : !mo
            ? 'Show the monthly payment next to each option.'
            : null
    );
  }
  // 5. Objection handling (10): asked what was behind it before answering; held price before discounting
  {
    const obj = cus.find(l => OBJECTION_RE.test(l.text));
    if (!obj) add('objections', 'Objection handling', 10, 10, 'No objections came up.', null, null);
    else {
      const after = emp.filter(l => l.ms > obj.ms);
      const next = after[0];
      const asked = !!(next && /\?\s*$/.test(next.text));
      const disc = after.find(l => DISCOUNT_RE.test(l.text));
      const secondObj = cus.find(l => l.ms > obj.ms && OBJECTION_RE.test(l.text));
      const early = disc && (!asked || !secondObj || disc.ms < secondObj.ms);
      add(
        'objections',
        'Objection handling',
        10,
        (asked ? 6 : 0) + (early ? 0 : 4),
        `${asked ? 'Asked what was behind the objection before answering' : 'Answered the objection without first asking what was behind it'}; ${disc ? (early ? 'offered a discount before holding the price' : 'held the price before discussing a discount') : 'held the price'}.`,
        lineMoment(obj),
        !asked
          ? 'When they object, ask what is behind it before you answer.'
          : early
            ? 'Hold the price and restate the value before any discount.'
            : null
      );
    }
  }
  // 6. Closing (15): outcome recorded; asked for a decision; next step
  {
    const outF = fieldWhere(steps, /f_outcome|outcome/i);
    const out = !!(inp.outcome || (outF && filledVal(d[outF.id])));
    const askL = emp.find(l => ASK_RE.test(l.text));
    const nextF = fieldWhere(steps, /next step|follow(-| )?up|install date|f_slot/i);
    const nextL = emp.find(l => NEXT_RE.test(l.text));
    const nxt = !!(
      nextL ||
      (nextF && filledVal(d[nextF.id])) ||
      /scheduled|follow-up/i.test(String(inp.outcome || (outF && d[outF.id]) || ''))
    );
    add(
      'closing',
      'Closing',
      15,
      (out ? 5 : 0) + (askL ? 5 : 0) + (nxt ? 5 : 0),
      `${out ? 'Outcome recorded' : 'No outcome recorded'}; ${askL ? 'asked for a decision' : 'did not ask for a decision'}; ${nxt ? 'next step set' : 'no next step set'}.`,
      lineMoment(askL || nextL),
      !askL
        ? 'Ask clearly for a decision: "Which option would you like to go with?"'
        : !nxt
          ? 'Leave with a next step: what, who and when.'
          : !out
            ? 'Record the outcome before you leave.'
            : null
    );
  }

  const total = L.reduce((t, x) => t + x.pts, 0);
  const strengths = L.filter(
    x => (x.pts === x.max && x.id !== 'objections') || (x.pts / x.max >= 0.9 && x.id !== 'objections')
  )
    .sort((a, b) => b.max - a.max)
    .slice(0, 3)
    .map(x => x.label + ': ' + x.why.split(';')[0] + '.');
  const improvements = L.filter(x => x.improve)
    .sort((a, b) => a.pts / a.max - b.pts / b.max || b.max - a.max)
    .slice(0, 3)
    .map(x => x.improve);
  return {
    scorecard: 'tech_visit',
    total,
    max: 100,
    tier: scoreTier(total),
    lines: L.map(({ improve, ...x }) => Object.assign(x, { tip: improve })),
    missed: L.missed || [],
    strengths,
    improvements,
    labeled,
  };
}
/** The customer's objections in the call, by kind, in order: price, think about it, spouse, other quotes, timing. */
const OBJECTION_KINDS = [
  [
    'price',
    /too (much|expensive|high)|more than (i|we) (expected|wanted|thought|was expecting)|can(not|'t) afford|(better|lower) price|cheaper|a lot of money/i,
  ],
  ['think', /think (about|it over)|sleep on it|not sure yet/i],
  [
    'spouse',
    /(talk|check) (it over )?with my (wife|husband|spouse|partner)|my (wife|husband|spouse|partner) (isn'?t|is not|has to|needs to)|both of us/i,
  ],
  ['quotes', /other (quotes?|bids?|compan)|another quote|get(ting)? (more|a few) quotes|shop(ping)? around/i],
  ['timing', /not (right )?now|wait (until|till)|next (year|month|season)|not the right time|maybe later/i],
];
function findObjections(lines) {
  const out = [];
  for (const l of convLines(lines)) {
    if (l.role === 'employee') continue;
    for (const [k, re] of OBJECTION_KINDS)
      if (re.test(l.text) && !out.some(o => o.kind === k))
        out.push({
          kind: k,
          ms: l.ms == null ? null : l.ms,
          rid: l.rid || null,
          at: l.at || fmtAt(l.ms),
          text: String(l.text),
        });
  }
  return out;
}
/* @server-rules:end scoring */

if (typeof window !== 'undefined')
  window.Scoring = {
    SCORE_TOPICS,
    tagTopics,
    prioritiesFrom,
    talkTime,
    stepAt,
    techVisitScore,
    scoreTier,
    fmtAt,
    findObjections,
    OBJECTION_KINDS,
  };
