/* =========================================================
   Whole-Home Coach: the Effective Question Engine (shared: identical in both apps)
   ---------------------------------------------------------
   Gives the rep or tech ONE next best question at a time, built from what
   the homeowner just said. It coaches questions only: it never writes a
   pitch, states a fact or invents a detail. Core belief: customers believe
   what they say, not what we tell them.

   1. QE_LIBRARY: the built-in question library (stage, topic, ladder rung,
      track, tags, and which buyer types a wording fits).
   2. QE_MUSTASKS: the five must-ask topics (system, comfort, dust, bills,
      household), each with a wording per buyer type.
   3. QE_BUYERS: how the questions change for each buyer type (Get to the point,
      Paint the picture, Step by step, Show the work, Ready, Disengaged): which wordings
      win, the word limit, whether permission comes first, how far each
      ladder climbs. Only the questions change; the rules never do.
   4. qeTagAnswer(): signals in a homeowner answer (surface, vivid word,
      number, person, past event, workaround, plan to wait, self-link,
      skeptic, future worry, buying signal, objection), plus quotes lifted
      word for word.
   5. qeNewState() / qeUpdate() / qeSetBuyer(): the call state (stage, ladder per
      topic, must-asks asked, quote bank, home facts, buyer type).
   6. qeCheckQuestion(): the six rules on any question. qeReviewRep(): habit
      flags on the rep's own line (stacked, trailing or, closed, leading,
      move-on, telling, skipped rung), each with a one-line fix.
   7. qeNext(): the next question, two alternates, the rung, the topic and
      a reason, in priority order. qeSummary(): the recap in their words.

   Pure: no DOM, no network, no F/P/V globals, so the phone, the console
   and the server (scripts/gen-server-rules.mjs) all run the same rules.

   The engine is in eight files, loaded in this order:
     questions-library.js    1-3 above: stages, buyer types, the library, the must-asks
     questions-company.js    the company's own library and the learning loop
     questions-discovery.js  the discovery score after a call
     questions-practice.js   practice scenario cards and the scripted homeowner
     questions-expert.js     the questions and rules of The Expert in the Room (used only by that template)
     questions-visit.js      the order of the questions in The Whole-Home Visit (used only by that template)
     questions-written.js    questions the AI wrote: counting them, and the clean copies a company can keep
     questions.js            4-7 above: signals, the call state, the six rules, the next question
   Library ids are stable: add new questions at the end of a group.
   ========================================================= */
/* @server-rules:begin questions */
/* ---- signals in a homeowner answer ---- */
const QE_TOPIC_RE = [
  [
    'household',
    /\b(my|our) (mom|mother|dad|father|wife|husband|daughter|son|kids?|baby|youngest|oldest|grand\w*|partner|spouse|parents?|mother-in-law|father-in-law)\b|\blives? with (us|me)\b|\bthe kids\b/i,
  ],
  ['dust', /\bdust|\bdirt|\bfilm\b|\bfuzz|\bsneez|\ballerg|\bfilters?\b|\bpurifier|\bcough|\bair quality/i],
  ['noise', /\bloud|\bnois|\bclunk|\brattl|\bbang|\bhum\b|\bhumming|\bsqueal|\bclick/i],
  [
    'repairs',
    /\brepair|\bfixed\b|\bcapacitor|\bmotor\b|\bcompressor|\brefrigerant|\bfreon|\bleak|\bservic(e|ed)\b|\breplaced\b/i,
  ],
  ['bills', /\bbills?\b|\bpower bill|\belectric|\butility|\$\s?\d|\bdollars\b|\bbucks\b|\bper month\b|\ba month\b/i],
  [
    'comfort',
    /\bhot\b|\bcold\b|\bwarm|\bstuffy|\bbedroom|\bupstairs|\bdownstairs|\boffice\b|\broom\b|\bdegrees?\b|\boven\b|\bsauna\b|\bfreezing|\bsweat|\buncomfortable|\bkeep up\b|\bcouch\b/i,
  ],
  [
    'system',
    /\bsystem\b|\bunit\b|\bac\b|\ba\/c\b|\bair condition|\bruns?\b|\brunning\b|\bkept up\b|\bkeeps up\b|\bcycl|\bshuts? off\b|\bworks?\b|\byears old\b/i,
  ],
];
function qeTopicsOf(text, s) {
  if (s && s.visit) return qeVisitTopicsOf(text); // The Whole-Home Visit hears every area (js/questions-visit.js)
  const t = String(text || '');
  return QE_TOPIC_RE.filter(([, re]) => re.test(t)).map(([k]) => k);
}
const QE_SIG = {
  surface:
    /(^|[.!?]\s+)(\W*(oh|ah|eh|um|uh|well|yeah|yes|honestly|look)\W*)*(it'?s |it was |pretty |just )?(fine|good|ok(ay)?|alright|great|no complaints|nothing major|not really|nope|no|it runs|it works|it worked|it still runs|still runs|works fine|runs fine|can'?t complain|not bad)\b/i,
  vivid:
    /\b(oven|sauna|freezing|nonstop|non-stop|never (shuts|stops|turns) off|runs and runs|film\b|fuzz|clunk|rattle|bang|miserable|hate[sd]?\b|awful|nightmare|exhausting|sweat(y|ing)?\b|couch|cranky|can'?t (sleep|think|focus|keep up|study)|terrible|worst|kill me|scares? me|scared|embarrass|brutal|unbearable)/i,
  person:
    /\b(my|our) (mom|mother|dad|father|wife|husband|daughter|son|kids?|baby|youngest|oldest|little one|grand\w*|partner|spouse|parents?|mother-in-law|father-in-law)\b/i,
  past: /\b(went out|quit|broke( down)?|died|stopped working|was out|were without|without (ac|air|a\/c|cooling|heat)|gave out)\b/i,
  pastWhen: /\b(once|last (year|summer|time|july|august)|ago|before|that time|two summers|a few years)\b/i,
  workaround:
    /\b(turn(ed)?( it)? (down|up)|crank(ed|ing)?|desk fan|a fan\b|fans? (going|running)|purifier|close (the )?blinds|keep the door|bought (the|a|one|those)|tried|change(d)? the filter|expensive filters|space heater|window unit)\b/i,
  wait: /\b(run it (till|until|into)|wait (until|till) it (breaks|dies|quits)|ride it out|limp it along|get one more year|till it dies|until it dies|into the ground)\b/i,
  selfLink:
    /\b(now that i think about it|come to think of it|never thought|hadn'?t thought|didn'?t realize|i guess (it|that) adds up|about the (same )?time|that'?s when)\b/i,
  skeptic:
    /\b(not (looking|here) to buy|just (bought )?(the|a) tune.?up|sales ?pitch|don'?t (want|need) (anything|to buy)|not buying|upsell|not buying anything)\b/i,
  worry: /\b(worried|worry|scared|nervous|concerned|afraid|anxious|warranty|what if|don'?t want to mess)\b/i,
  buying:
    /\b((we|i)('d)? (need|should|have) to (actually )?(look at|do something|fix|deal with)|i'?d (really )?(like|love|want) to (fix|get|know|see)|show me|what are (my|the|our) options|i want to know|if you find (something|anything)|maybe i shouldn'?t (just )?wait|need to look at this|let'?s do (that|it))\b/i,
};
const QE_OBJ = [
  [
    'price',
    /too (much|expensive|high)|more than (i|we) (expected|wanted|thought|was expecting)|can(not|'t) afford|(better|lower) price|cheaper|a lot of money/i,
  ],
  ['think', /think (about|it over)|sleep on it|not sure yet/i],
  [
    'spouse',
    /(talk|check) (it over )?with my (wife|husband|spouse|partner)|my (wife|husband|spouse|partner) (isn'?t|is not|has to|needs to)/i,
  ],
  ['quotes', /other (quotes?|bids?|compan)|another quote|get(ting)? (more|a few) quotes|shop(ping)? around/i],
  ['timing', /not (right )?now|next (year|month|season)|not the right time|maybe later|not in a rush|no rush/i],
  ['repair', /just (repair|fix) it|can'?t you (just )?(repair|fix)/i],
];
const QE_NUM =
  /(\$\s?\d[\d,]*(\.\d+)?|\b\d+(\.\d+)?\s*(degrees?|years?|yrs?|months?|days?|hours?|dollars?|bucks|grand|percent|%|tons?)\b|\b(two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\s+(degrees|years|days|months|hours|summers)\b|\b\d{2,}\b)/gi;

function qeWords(t) {
  return String(t || '')
    .split(/\s+/)
    .filter(Boolean).length;
}
/** The clause of `text` around a match, verbatim, at most `max` words (so a quote is always a substring of what they said). */
function qeClause(text, re, max) {
  const t = String(text || ''),
    m = re.exec(t);
  if (!m) return null;
  let a = m.index,
    b = m.index + m[0].length;
  while (a > 0 && !/[.!?;:]/.test(t[a - 1])) a--;
  while (b < t.length && !/[.!?;:]/.test(t[b])) b++;
  let c = t
    .slice(a, b)
    .trim()
    .replace(/^(and|but|so|oh|well|yeah|honestly|um|uh)[\s,]+/i, '')
    .replace(/[\s,]+$/, '');
  const w = c.split(/\s+/);
  if (w.length > (max || 14)) {
    const hit = c.toLowerCase().indexOf(m[0].toLowerCase());
    const before = c.slice(0, hit).split(/\s+/).filter(Boolean).length;
    const start = Math.max(0, Math.min(before - 4, w.length - (max || 14)));
    c = w
      .slice(start, start + (max || 14))
      .join(' ')
      .replace(/[\s,]+$/, '');
  }
  return c && String(text).includes(c) ? c : null;
}
/** Signals, quotes, numbers and people in one homeowner answer. */
function qeTagAnswer(text) {
  const t = String(text || '').trim(),
    low = t.toLowerCase(),
    sig = [];
  const objection = (QE_OBJ.find(([, re]) => re.test(t)) || [])[0] || null;
  if (objection) sig.push('objection');
  if (QE_SIG.skeptic.test(t)) sig.push('skeptic');
  if (QE_SIG.wait.test(t)) sig.push('wait_plan');
  if (QE_SIG.buying.test(t)) sig.push('buying_signal');
  if (QE_SIG.person.test(t)) sig.push('person');
  if (QE_SIG.past.test(t) && (QE_SIG.pastWhen.test(t) || /\b(was|were|went|had)\b/i.test(t))) sig.push('past_event');
  if (QE_SIG.workaround.test(t)) sig.push('workaround');
  if (QE_SIG.selfLink.test(t)) sig.push('self_link');
  if (QE_SIG.worry.test(t)) sig.push('future_worry');
  if (QE_SIG.vivid.test(t)) sig.push('vivid_word');
  const numbers = [];
  let m;
  QE_NUM.lastIndex = 0;
  while ((m = QE_NUM.exec(t))) {
    const raw = m[0].trim();
    if (/^\d+$/.test(raw) && +raw < 10) continue;
    numbers.push({
      raw,
      value: parseFloat(raw.replace(/[^\d.]/g, '')) || null,
      unit: (raw.match(/[a-z%]+$/i) || [''])[0].toLowerCase() || (raw.startsWith('$') ? '$' : ''),
    });
  }
  if (numbers.length) sig.push('number');
  if (!sig.length && qeWords(t) <= 16 && QE_SIG.surface.test(low)) sig.push('surface');
  const quotes = [];
  const take = re => {
    const c = qeClause(t, re, 14);
    if (c && qeWords(c) >= 3 && !quotes.includes(c)) quotes.push(c);
  };
  if (sig.includes('vivid_word')) take(QE_SIG.vivid);
  if (sig.includes('person')) take(QE_SIG.person);
  if (sig.includes('past_event')) take(QE_SIG.past);
  if (sig.includes('number')) take(new RegExp(numbers[0].raw.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&')));
  if (sig.includes('future_worry')) take(QE_SIG.worry);
  if (sig.includes('workaround')) take(QE_SIG.workaround);
  const pm = t.match(QE_SIG.person);
  const people = pm ? [pm[0]] : [];
  return { text: t, signals: sig, objection, quotes, numbers, people, topics: qeTopicsOf(t) };
}
const QE_DOORS = [
  'vivid_word',
  'number',
  'person',
  'past_event',
  'workaround',
  'self_link',
  'future_worry',
  'wait_plan',
  'skeptic',
];

/* ---- the call state ---- */
const QE_REP_SP = ['T', 'R', 'rep', 'employee', 'tech'],
  QE_HO_SP = ['H', 'H2', 'homeowner', 'customer'];
/** opts: {track:'sales'|'tech', month:1-12, stage, buyer} */
function qeNewState(opts) {
  const o = opts || {};
  const s = {
    track: o.track === 'tech' ? 'tech' : 'sales',
    month: o.month || null,
    stage: o.stage || 'uncover',
    buyer: 'neutral',
    topics: {},
    asked: [],
    quotes: [],
    people: [],
    facts: {},
    lastRep: null,
    lastAnswer: null,
    lastSuggestion: null,
    permissionAsked: false,
    summarized: false,
    priorityAsked: false,
    objection: null,
    buying: false,
    log: [],
    priority: null,
    awaitPriority: false,
    contract: null,
    expert: null, // The Expert in the Room: this step's settings and captures (qeSetExpert)
    qualify: false, // Discovery has reached Qualify: budget questions may show
    isolated: null, // price is the only open question (step 11)
    awaitIsolated: false,
    covered: [], // stages an AI question covered ('outcome'): it is in no library, so its id says nothing
    visit: null, // The Whole-Home Visit: the areas, their order and what they agreed to (js/questions-visit.js)
    climbed: {}, // the ladder questions asked, by topic
    closed: [], // doors with nothing left to ask
    shrugs: 0, // short answers in a row about their reason
    written: [], // clean copies of the AI questions the rep asked (js/questions-written.js)
  }; // their #1 priority in their words; the upfront agreement: null | 'asked' | 'agreed' | 'open'
  qeSetBuyer(s, o.buyer);
  return s;
}
/** Set or change the buyer type mid-visit ("Get to the point", "Ready buyer", the visit data {f_bstyle}, or a key). */
function qeSetBuyer(state, v) {
  state.buyer = qeBuyerKey(v);
  return state;
}
function qeTopic(s, k) {
  return s.topics[k] || (s.topics[k] = { rung: null, pain: 0, quotes: [], asked: false, opened: false });
}
function qeSeason(s) {
  const m = s.month;
  return m && m >= 6 && m <= 9 ? 'this summer' : 'this past summer';
}
/** Rung of a rep question from its words (library match first). */
function qeRungOf(text) {
  const t = String(text || '').toLowerCase();
  if (
    !/if nothing changes/.test(t) &&
    /\b(were|was|is|got) (fixed|solved)\b|\bfixing (that|this|it)\b|\bworth to you\b/.test(t)
  )
    return 'fix';
  if (
    /if nothing changes|next (summer|year|july)|in a couple of years|where does that leave|having waited|what happens if|if it (went|goes|quit)/.test(
      t
    )
  )
    return 'future';
  if (
    /affect|impact|hardest|what'?s that like|what (was|were) .* like|sleeping|bother|cost(ing)? you|stopped you/.test(t)
  )
    return 'effect';
  if (
    /how long|how often|how (warm|hot|cold|much|many|old|fast)|when (was|did|does)|what have you tried|tell me more|what kind|look like|when you say|is it running more|creeping|changed over/.test(
      t
    )
  )
    return 'facts';
  return null;
}
function qeSim(a, b, keepQuotes) {
  const w = x =>
    new Set(
      (keepQuotes
        ? String(x || '').toLowerCase()
        : String(x || '')
            .toLowerCase()
            .replace(/"[^"]*"/g, ' ')
      ).match(/[a-z']+/g) || []
    );
  const A = w(a),
    B = w(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.max(A.size, B.size);
}
function qeMatchLibrary(text, s) {
  let best = null,
    score = 0;
  if (s.expert) {
    // an Expert step matches its own questions only
    for (const q of qeExpertRows(s)) {
      const said = qeExpertFill(q, s, null) || q.text;
      const sc = Math.max(qeSim(text, said, true), q.then ? qeSim(text, said + ' ' + qeExpertRow(q.then).text) : 0);
      if (sc > score) {
        score = sc;
        best = q;
      }
    }
    return score >= 0.6 ? best : null;
  }
  // after a visit the whole call is replayed without its steps: the company's own Expert questions are matched here
  const own = s.knowTemplate && QE_CUSTOM.expert.length ? qeTemplateRow(text, QE_CUSTOM.expert) : null;
  if (own) return own;
  for (const q of qeLib()) {
    const sc = qeSim(text, q.text);
    if (sc > score) {
      score = sc;
      best = q;
    }
  }
  for (const k of QE_MUSTASK_KEYS)
    for (const b in QE_MUSTASKS[k]) {
      const sc = qeSim(text, QE_MUSTASKS[k][b].replace('{season}', qeSeason(s)));
      if (sc > score) {
        score = sc;
        best = { id: 'must.' + k, stage: 'uncover', topic: k, rung: null, must: true };
      }
    }
  return score >= 0.6 ? best : null;
}
function qeIsRep(line, s) {
  const sp = line.sp || line.role || line.speaker;
  if (QE_REP_SP.includes(sp)) return true;
  if (QE_HO_SP.includes(sp)) return false;
  // on-device speech has no speaker: a question, or a line like a library question, is the rep; the line after a rep question is the homeowner
  if (/\?\s*$/.test(String(line.text || ''))) return true;
  if (qeMatchLibrary(line.text, s)) return true;
  return false;
}
/** Feed one conversation line {sp?, text, at?}, or a tapped answer {tag:{topic, signals[]}} when there is no audio.
    Returns the state (changed in place). */
function qeUpdate(s, line) {
  if (!line || (!line.text && !line.tag)) return s;
  const text = String(line.text || '').trim();
  if (!line.tag && qeIsRep(line, s)) {
    const lib = qeMatchLibrary(text, s);
    const ai = qeWrittenAsked(s, text); // an AI question counts as the one it replaced
    const rung = (ai && ai.rung) || ((lib && lib.must) || (ai && ai.must) ? null : (lib && lib.rung) || qeRungOf(text));
    const ansTopic = s.lastAnswer && s.lastAnswer.topic;
    const mustKey =
      lib && (lib.must || lib.stage === 'must')
        ? lib.topic
        : lib && QE_MUSTASK_KEYS.includes(lib.topic) && lib.stage !== 'ladder'
          ? lib.topic
          : null;
    const topics = qeTopicsOf(text, s);
    const libTopic =
      lib && lib.topic !== 'any' && lib.topic !== 'general' && QE_TOPIC_LABEL[lib.topic] ? lib.topic : null; // objection kinds are not topics
    const aiTopic = ai && ai.topic !== 'general' && QE_TOPIC_LABEL[ai.topic] ? ai.topic : null;
    let topic = aiTopic || mustKey || libTopic || (rung && ansTopic) || topics[0] || ansTopic || 'general';
    if (s.visit) topic = qeVisitRepTopic(s, text, lib, topic);
    const allowed = qeAllowed(text, s);
    const flags = qeReviewRep(s.lastAnswer, text, s).filter(f => !allowed.includes(f.type));
    if (lib && lib.id && !s.asked.includes(lib.id)) s.asked.push(lib.id);
    if (
      s.lastSuggestion &&
      qeSim(text, s.lastSuggestion.text, /"/.test(s.lastSuggestion.text)) >= 0.6 &&
      !s.asked.includes(s.lastSuggestion.id)
    )
      s.asked.push(s.lastSuggestion.id);
    if (mustKey && !s.visit) qeTopic(s, mustKey).asked = true;
    if (s.visit) qeVisitAsked(s, text, topic, lib);
    if (ai && ai.must) qeTopic(s, ai.must).asked = true;
    if (ai && ai.stage === 'outcome') s.covered.push('outcome');
    if (lib && lib.id && /^(frame|summary)\./.test(lib.id) && /okay if|ok if/i.test(lib.text)) s.permissionAsked = true;
    if (/is it (okay|ok|alright) if i ask/i.test(text)) s.permissionAsked = true;
    if (/did i get that right|is that right\?/i.test(text)) s.summarized = true;
    if (/which (of those|matters most)|what matters most|most important|bothers you most/i.test(text)) {
      s.priorityAsked = true;
      s.awaitPriority = true;
    }
    if (QE_CONTRACT_RE.test(text) && s.contract !== 'agreed') s.contract = 'asked';
    if (lib && lib.set) qeExpertAsked(s, lib);
    const written = ai ? qeKeepWritten(s, ai) : null;
    s.lastRep = { text, topic, rung, lib: (lib && lib.id) || null, flags, written };
    s.log.push({ who: 'rep', text, flags: flags.map(f => f.type), at: line.at || null });
    return s;
  }
  // a tapped answer has signals and a topic but no words: nothing is quoted
  const a = line.tag
    ? {
        text: '',
        signals: (line.tag.signals || []).slice(),
        objection: line.tag.objection || null,
        quotes: [],
        numbers: [],
        people: [],
        topics: line.tag.topic ? [line.tag.topic] : [],
        tapped: true,
      }
    : qeTagAnswer(text);
  const rep = s.lastRep;
  // the answer's topic: what was asked, unless they clearly talk about something else
  let topic =
    rep && rep.topic && rep.topic !== 'general' && (a.topics.includes(rep.topic) || !a.topics.length)
      ? rep.topic
      : a.topics[0] || (rep && rep.topic) || 'general';
  if (topic === 'household' && rep && QE_TOPIC_LABEL[rep.topic] && rep.topic !== 'general' && rep.topic !== 'household')
    topic = rep.topic; // "my husband sneezes" answers the dust question
  if (rep && qeWholeHome(s).includes(rep.topic)) topic = rep.topic; // "it runs cold after two showers" answers the hot water question
  if (s.visit) topic = line.tag ? line.tag.topic || topic : qeVisitHeard(s, text, a);
  if (s.visit && line.tag) qeVisitTapped(s, topic, a);
  a.topic = topic;
  qeExpertHeard(s, text, a);
  // a short yes or no to a permission or agreement question is an answer, not a surface answer to dig into
  if (
    rep &&
    (QE_CONTRACT_RE.test(rep.text) ||
      QE_PERMIT.test(rep.text) ||
      /did i get that right|is that right\?|anything i missed/i.test(rep.text))
  )
    a.signals = a.signals.filter(x => x !== 'surface');
  const T = qeTopic(s, topic);
  T.opened = true;
  if (s.visit) qeVisitRung(s);
  if (rep && rep.rung && rep.topic === topic && (QE_RANK[rep.rung] || 0) > (QE_RANK[T.rung] || 0)) T.rung = rep.rung;
  if (rep && rep.rung && rep.topic === 'general' && (QE_RANK[rep.rung] || 0) > (QE_RANK[T.rung] || 0))
    T.rung = rep.rung;
  const doors = a.signals.filter(x => QE_DOORS.includes(x)).length;
  qeWrittenAnswer(s, doors > 0);
  const facts = qeJustFacts(s, a); // an answer to a home fact question is not a pain, or a quote to play back
  if (!facts && (!s.visit || line.tag))
    T.pain = Math.min(
      3,
      T.pain +
        (a.signals.includes('vivid_word') ? 1 : 0) +
        (a.signals.includes('person') ? 1 : 0) +
        (a.signals.includes('past_event') ? 1 : 0) +
        (a.signals.includes('future_worry') ? 1 : 0) +
        (a.signals.includes('number') && /bills|repairs|comfort/.test(topic) ? 1 : 0) +
        (doors && !T.pain ? 1 : 0)
    );
  for (const q of facts ? [] : a.quotes) {
    if (!s.quotes.some(x => x.text === q)) {
      const id = 'q' + (s.quotes.length + 1);
      const about = (a.at && a.at[q]) || topic;
      s.quotes.push({ id, topic: about, text: q, at: line.at || null });
      qeTopic(s, about).quotes.push(id);
    }
  }
  for (const p of a.people)
    if (!s.people.some(x => x.raw.toLowerCase() === p.toLowerCase()))
      s.people.push({ raw: p, topic, your: p.replace(/^(my|our)\b/i, 'your') });
  for (const n of a.numbers) {
    if (/years?|yrs?/.test(n.unit) && /old|age|system|unit/i.test(text) && n.value && n.value < 40)
      s.facts.system_age_years = n.value;
    if ((n.unit === '$' || /dollars|bucks/.test(n.unit)) && topic === 'repairs') s.facts.repair_spend = n.value;
  }
  if (a.objection) s.objection = a.objection;
  else if (a.signals.includes('skeptic')) s.objection = 'skeptic';
  else if (a.signals.includes('wait_plan')) s.objection = 'wait';
  if (a.signals.includes('buying_signal')) s.buying = true;
  // the answer to "which matters most": their #1 priority, in their words
  if (s.awaitPriority && !line.tag) {
    // a person they named earlier points to the pain it was about ("my daughter" -> her hot room)
    const per = a.people
      .map(p => s.people.find(x => x.raw.toLowerCase() === p.toLowerCase()))
      .find(x => x && x.topic !== 'household');
    const pt =
      (per && per.topic) ||
      a.topics.find(k => QE_TOPIC_LABEL[k] && k !== 'general' && k !== 'system' && k !== 'household') ||
      a.topics.find(k => k === 'household') ||
      qeTopPain(s) ||
      topic;
    const bare = qeWords(text) <= 4 && QE_AGREE_RE.test(text); // "Yes." is not a priority
    const said = bare ? null : a.quotes[0] || (qeWords(text) <= 14 ? text.replace(/[.!?]+$/, '') : null);
    if (!bare) s.priority = { topic: pt, text: said };
    s.awaitPriority = bare && s.awaitPriority;
  } else if (s.awaitPriority && line.tag) {
    s.priority = { topic: line.tag.topic || qeTopPain(s) || topic, text: null };
    s.awaitPriority = false;
  }
  // the answer to the upfront agreement
  if (s.contract === 'asked')
    s.contract = QE_AGREE_RE.test(text) || (line.tag && line.tag.signals.includes('buying_signal')) ? 'agreed' : 'open';
  s.lastAnswer = a;
  s.log.push({ who: 'homeowner', signals: a.signals, topic, at: line.at || null });
  return s;
}

/* ---- the upfront agreement: right company, right solution, fair price ---- */
const QE_CONTRACT_RE =
  /right (company|solution).*(fair|price)|any reason (we|you) (wouldn'?t|would not)|work together|move forward\b.*\b(company|solution|price)/i;
const QE_AGREE_RE =
  /\b(no reason|sounds (good|fair|right)|that'?s fair|fair enough|deal|makes sense|of course|absolutely|sure|yes|yeah|yep|okay|ok)\b/i;
/* ---- the six rules ---- */
const QE_PERMIT =
  /^(so,?\s*|okay,?\s*|and\s*)?(can|may|could) i (show|ask|take|walk|share|grab|get)|^(so,?\s*)?is it (ok|okay|alright) if|^did i (get|miss)|^would (it|you) (help|make sense|like|want|rather)|^does that (sound|address|work|solve)|^(are they able|can they|could they|do you feel|is there anything i missed|is there any reason)|^does (this|that|the) (solution|option|investment|price|one|fix|take care|cover|solve|address)|^does (this|that) (fix|take care|cover|solve|address)|^(earlier|weekdays|mornings)\b|^(absolutely|of course|that makes sense|that'?s (fair|an option)|smart|we can|no pressure)\b/i;
const QE_CLOSED =
  /^(so,?\s*|okay,?\s*|and\s*|oh,?\s*)?(is|are|was|were|do|does|did|have|has|had|can|could|will|should|any|anything)\b/i;
const QE_CHOICE = /, or\b|\brather\b|^(so,?\s*)?is it the [\w\s]+ or the\b/i; // "X, or Y?" offers a choice: not a closed question
const QE_LEADING =
  /\bdon'?t you\b|\bwouldn'?t (it|you)\b|\bare you happy\b|\bhappy with\b|\bmust be\b|,\s*right\s*\?|\bisn'?t it\b|\baren'?t you\b|\bshouldn'?t you\b|\bdon'?t you think\b/i;
const QE_TELLING =
  /\b(we find|studies show|most (people|systems|homes|catastrophic)|(^|[.!]\s+)you (need|should|have to|really should)\b|it'?s (going to|gonna) (fail|break|die)|start(s)? (off )?as (small|little)|the reason is|percent\b|%)/i;
const QE_BUDGET =
  /\b(budget|afford|price range|how much (do|can|would|are) you (want|willing|able)? ?(to )?spend|set money aside|monthly payment)\b/i;
const QE_SENSITIVE =
  /\b(diagnos|medication|illness|disease|cancer|died|death|divorce|debt|bankrupt|lost (his|her|their) job)\w*/i;
const QE_FIX = {
  stacked: 'One question, then stop. Pick the one you want answered most.',
  trailing_or: 'End on the question mark. Drop the "or" and count to three.',
  closed: 'Open it up: start with what, where, how or which.',
  leading: 'Keep it neutral: "How do you feel about…" instead of "Are you happy with…".',
  long: 'Shorten it: one idea, under 20 words.',
  long_for_buyer: 'This buyer wants it shorter. Cut it to the core question.',
  telling: 'That is telling. Ask a question that lets them say it instead.',
  not_question: 'Turn it into a question and let them answer.',
  budget_early: 'Budget is for the qualify step of a sales visit, never on a tech visit.',
  sensitive: "Stay with what they offered. Don't probe health, grief or money hardship.",
  move_on: 'They just opened a door. Climb it: "How long…?" or "How is that affecting you?"',
  skipped_rung: 'You jumped to the future. Ask how it affects them first.',
};
function qeFlag(type) {
  return { type, fix: QE_FIX[type] };
}
function qeStacked(t) {
  if ((t.match(/\?/g) || []).length > 1) return true;
  if (/\b(this|last|past) (summer|year|week|month)\W+(this|last|past) (summer|year|week|month)/i.test(t)) return true;
  if (
    (t.match(/\b(how|what|where|when|why|who|which) (did|does|do|is|are|was|were|has|have|would|can|could)\b/gi) || [])
      .length >= 2
  )
    return true;
  return (
    /\b(how|what|where|when|why|who|which)\b[^?]*\b(and|or) (how|what|where|when|why|who|which) (is|are|was|do|did|does|has|have|would)\b/i.test(
      t
    ) && !/^you (said|mentioned)/i.test(t)
  );
}
/** The six rules on a question (a suggestion or the rep's own). ctx: the state (stage, track, buyer). */
function qeCheckQuestion(text, ctx) {
  const s = ctx || {},
    t = String(text || '').trim(),
    flags = [];
  const body = t.replace(/^(you said|you mentioned)[^.]*\.\s*/i, ''); // a tie-back's quote is theirs; rules apply to the question part
  if (!/\?\s*$/.test(t) && !/^tell me (more|about)\b/i.test(t)) flags.push(qeFlag('not_question'));
  if (qeStacked(body)) flags.push(qeFlag('stacked'));
  if (/,?\s*\bor\s*\??\s*$/i.test(t)) flags.push(qeFlag('trailing_or'));
  if (QE_CLOSED.test(body) && !QE_PERMIT.test(body) && !QE_CHOICE.test(body)) flags.push(qeFlag('closed'));
  if (QE_LEADING.test(t)) flags.push(qeFlag('leading'));
  const w = qeWords(body.replace(/"[^"]*"|“[^”]*”/g, 'that')),
    buyer = QE_BUYERS[s.buyer] || QE_BUYERS.neutral; // their quoted words don't count toward the limit
  if (w > 20 && s.stage !== 'summary' && !/^(so you mentioned)/i.test(t)) flags.push(qeFlag('long'));
  else if (w > buyer.maxWords + 4 && s.stage !== 'summary') flags.push(qeFlag('long_for_buyer'));
  if (QE_TELLING.test(t)) flags.push(qeFlag('telling'));
  const early = s.expert ? qeBeforeQualify(s) : s.stage && s.stage !== 'qualify';
  if (QE_BUDGET.test(t) && (s.track === 'tech' || early)) flags.push(qeFlag('budget_early'));
  if (QE_SENSITIVE.test(t)) flags.push(qeFlag('sensitive'));
  const hard = flags.filter(f => f.type !== 'long_for_buyer');
  return { ok: !hard.length, flags };
}
const QE_ACK =
  /^(oh,?\s*)?(got it|gotcha|okay|ok|good|oh good|great|perfect|cool|alright|all right|sounds good|nice|sure|yep|yeah)\b[.!,]?/i;
/** Habit flags on the rep's own line, given the homeowner answer before it (tagAnswer result or null). */
function qeReviewRep(prev, repText, s) {
  const t = String(repText || '').trim(),
    flags = [],
    st = s || {};
  const hasQ = /\?/.test(t);
  let q = hasQ ? t : '';
  for (let i = 0; i < 4 && QE_ACK.test(q); i++) q = q.replace(QE_ACK, '').trim();
  if (hasQ) {
    if (qeStacked(q)) flags.push(qeFlag('stacked'));
    if (/,?\s*\bor\s*\??\s*$/i.test(q)) flags.push(qeFlag('trailing_or'));
    if (QE_LEADING.test(q)) flags.push(qeFlag('leading'));
    else if (QE_CLOSED.test(q) && !QE_PERMIT.test(q) && !QE_CHOICE.test(q)) flags.push(qeFlag('closed'));
  } else if (qeWords(t) > 5 && QE_TELLING.test(t)) flags.push(qeFlag('telling'));
  const door = prev && prev.signals && prev.signals.some(x => QE_DOORS.includes(x) || x === 'surface');
  if (door && QE_ACK.test(t)) {
    const qTopics = qeTopicsOf(q, st);
    if (!hasQ || (prev.topic && qTopics.length && !qTopics.includes(prev.topic) && !qeRungOf(q)))
      flags.push(qeFlag('move_on'));
  }
  if (hasQ && qeRungOf(q) === 'future') {
    const topic = (prev && prev.topic) || 'general';
    const T = st.topics && st.topics[topic];
    if (
      T &&
      T.pain > 0 &&
      (QE_RANK[T.rung] || 0) < QE_RANK.effect &&
      !(prev && prev.signals && prev.signals.some(x => ['person', 'past_event', 'future_worry'].includes(x)))
    )
      flags.push(qeFlag('skipped_rung'));
  }
  return flags;
}

/* ---- choosing the next question ---- */
function qeFill(q, s, topic) {
  if (q.set) return qeExpertFill(q, s, topic);
  let t = q.text.replace('{season}', qeSeason(s));
  if (t.includes('{quote}')) {
    const qs = s.quotes.filter(x => x.topic === topic);
    const qq = (qs.length ? qs : s.quotes).slice(-1)[0];
    if (!qq) return null;
    t = t.replace('{quote}', qq.text.replace(/[.!?]+$/, ''));
  }
  if (t.includes('{person}')) {
    const ps = s.people.filter(x => x.topic === topic);
    const p = (ps.length ? ps : s.people).slice(-1)[0];
    if (!p) return null;
    t = t.replace('{person}', p.your);
  }
  if (t.includes('{number}')) {
    const n = s.lastAnswer && s.lastAnswer.numbers[0];
    if (!n) return null;
    t = t.replace('{number}', n.raw);
  }
  return t;
}
/** Score a library question for this buyer: topic fit, the buyer's preferred tags and wordings, length. */
function qeScore(q, s, topic, text) {
  const b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral;
  let sc = 0;
  if (q.topic === topic && !(q.company && q.set)) sc += 3; // most Expert questions are for any topic: one of the company's gets no head start
  for (const tg of q.tags) if (b.prefer.includes(tg)) sc += 2;
  if (q.fit.includes(b.key)) sc += 3;
  if (b.key !== 'neutral' && q.fit.length && !q.fit.includes(b.key)) sc -= 1;
  if (qeWords(text) > b.maxWords) sc -= 3;
  if (/\{(quote|person)\}/.test(q.text)) sc += 1; // their words beat ours
  if (q.company) sc += 1; // the company's own wording, when it fits as well
  sc += qeYieldBonus(q.id, b.key); // what has opened homeowners up on this company's calls (upgrade 33)
  return sc;
}
function qeAsked(s, q, text, topic) {
  if (s.visit && s.expert && q.stage === 'ladder') return qeVisitClimbed(s, q, topic);
  return s.asked.includes(q.id) || s.log.some(l => l.who === 'rep' && qeSim(l.text, text) >= 0.7);
}
function qePool(s, stage, topic, rung) {
  const rows = (s.expert ? qeExpertRows(s) : qeLib()).filter(
    q =>
      q.stage === stage &&
      (q.track === 'both' || q.track === s.track || (s.expert && s.visit)) && // one visit for every trade
      (rung === undefined || q.rung === rung) &&
      (topic == null ||
        q.topic === topic ||
        q.topic === 'any' ||
        q.topic === 'general' ||
        (topic === 'household' && q.text.includes('{{person}}'))) // "my mom is always hot" is about her and the heat
  );
  return s.visit && s.expert ? qeVisitPool(rows, topic) : rows;
}
/** Best three fillable, unasked, rule-passing questions from a pool, ordered for this buyer. */
function qeRank(s, pool, topic) {
  const out = [];
  for (const q of pool) {
    const text = qeFill(q, s, topic);
    if (!text || qeAsked(s, q, text, topic)) continue;
    if (!qeRowOk(q, text, s)) continue;
    out.push({ q, text, sc: qeScore(q, s, topic, text) + (s.visit ? qeVisitBoost(s, q) : 0) });
  }
  out.sort((a, b) => b.sc - a.sc);
  return out;
}
function qeOut(s, ranked, o) {
  if (!ranked.length) return null;
  const first = ranked[0],
    rest = ranked.slice(1);
  const gentle = rest.find(r => r.q.tags.includes('gentle') || r.q.tags.includes('people')) || rest[0];
  const deeper =
    rest.find(
      r => r !== gentle && (r.q.tags.includes('numbers') || r.q.tags.includes('story') || r.q.tags.includes('results'))
    ) || rest.find(r => r !== gentle);
  const alts = [
    gentle && { text: gentle.text, style: 'softer', id: gentle.q.id },
    deeper && { text: deeper.text, style: 'deeper', id: deeper.q.id },
  ].filter(Boolean);
  const res = {
    question: first.text,
    id: first.q.id,
    alternates: alts,
    rung: o.rung || first.q.rung || null,
    topic: o.topic || first.q.topic,
    stage: o.stage || first.q.stage,
    why: o.why,
    buyer: s.buyer,
    how: (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).how,
    source: 'rules',
  };
  s.lastSuggestion = { id: first.q.id, text: first.text };
  return res;
}
function qeMust(s, key, why) {
  const b = s.buyer,
    w = QE_MUSTASKS[key][b] || QE_MUSTASKS[key].any;
  const text = w.replace('{season}', qeSeason(s));
  // the other buyer wordings of the same must-ask are the alternates
  const alts = Object.keys(QE_MUSTASKS[key])
    .filter(k => k !== b && QE_MUSTASKS[key][k] !== w)
    .map(k => QE_MUSTASKS[key][k].replace('{season}', qeSeason(s)))
    .filter(x => x !== text && qeCheckQuestion(x, s).ok)
    .slice(0, 2)
    .map((x, i) => ({ text: x, style: i ? 'deeper' : 'softer', id: 'must.' + key }));
  s.lastSuggestion = { id: 'must.' + key, text };
  return {
    question: text,
    id: 'must.' + key,
    alternates: alts,
    rung: null,
    topic: key,
    stage: 'uncover',
    why,
    buyer: b,
    how: (QE_BUYERS[b] || QE_BUYERS.neutral).how,
    source: 'rules',
    must: true,
  };
}
function qeNextRung(T, a, buyer) {
  const cur = QE_RANK[T.rung] || 0,
    sig = (a && a.signals) || [];
  let r = cur + 1;
  if (sig.includes('future_worry')) r = Math.max(r, QE_RANK.future);
  else if ((sig.includes('person') || sig.includes('past_event')) && cur < QE_RANK.effect) r = QE_RANK.effect;
  if (buyer === 'disengaged' && r === QE_RANK.future && !sig.includes('future_worry') && !sig.includes('past_event'))
    return null; // no future-cost push unless they opened it
  return QE_RUNGS[r - 1] || null;
}
function qeClimb(s, topic, why) {
  const T = qeTopic(s, topic),
    a = s.lastAnswer && s.lastAnswer.topic === topic ? s.lastAnswer : null;
  // a person named who wasn't in the last question: ask how it affects them first, for every buyer
  const newPerson =
    a &&
    a.people.some(
      p => !(s.lastRep && s.lastRep.text.toLowerCase().includes(p.toLowerCase().replace(/^(my|our) /, '')))
    );
  if (newPerson) {
    const all = qeRank(s, qePool(s, 'ladder', topic, 'effect'), topic),
      named = all.filter(r => r.q.text.includes('{person}'));
    // the Expert library has one question about a person: its other wordings are the rest of the rung
    const ranked = s.expert && named.length ? named.concat(all.filter(r => !named.includes(r))) : named;
    const r = qeOut(s, ranked, { rung: 'effect', topic, stage: 'ladder', why });
    if (r) return r;
  }
  // someone who isn't engaged is never pushed on the future; in The Whole-Home Visit their reason still reaches Fix
  const rung = qeNextRung(T, a, s.buyer) || (s.visit && T.rung === 'effect' ? 'fix' : null);
  if (!rung) return null;
  const pool = qePool(s, 'ladder', topic, rung);
  const ranked = qeRank(s, pool, topic);
  // after a person is named, a question about that person comes first (for every buyer)
  if (a && a.signals.includes('person')) {
    const i = ranked.findIndex(r => r.q.text.includes('{person}'));
    if (i > 0) ranked.unshift(ranked.splice(i, 1)[0]);
  }
  return qeOut(s, ranked, { rung, topic, stage: 'ladder', why });
}
function qeTopPain(s) {
  const kept = (s.expert && s.expert.kept) || [];
  if (kept.length) return kept[0]; // the rep marked their #1
  let best = null;
  for (const k in s.topics) {
    const T = s.topics[k];
    if (k === 'general') continue;
    if (!best || T.pain > s.topics[best].pain) best = k;
  }
  return best && s.topics[best].pain > 0 ? best : null;
}
/** Their most vivid words on a topic (else their longest). */
function qeBestQuote(s, k) {
  const T = s.topics[k];
  if (!T) return null;
  const qs = T.quotes.map(id => s.quotes.find(x => x.id === id)).filter(x => x && (!s.visit || qeOpensDoor(x.text))); // strong words and a number say the most; more context beats less; the latest wins a tie
  const sc = (q, i) =>
    (QE_SIG.vivid.test(q.text) ? 2 : 0) +
    (/\$\s?\d|\d+\s*(degrees?|years?|dollars?|%)/i.test(q.text) ? 2 : 0) +
    Math.min(qeWords(q.text), 12) / 10 +
    i / 100;
  return (
    qs
      .map((q, i) => [q, sc(q, i)])
      .sort((x, y) => y[1] - x[1])
      .map(x => x[0])[0] || null
  );
}
/** What to present with: their #1 priority, each pain in their words (priority first, then by pain), who it affects, and the upfront agreement. */
function qeBrief(s) {
  const pr = s.priority && s.priority.topic;
  const keys = Object.keys(s.topics).filter(
    k => k !== 'general' && QE_TOPIC_LABEL[k] && (s.topics[k].pain > 0 || s.topics[k].quotes.length || k === pr)
  );
  keys.sort((x, y) => (y === pr) - (x === pr) || s.topics[y].pain - s.topics[x].pain);
  const pains = keys.map(k => {
    const q = qeBestQuote(s, k);
    const p = s.people.filter(x => x.topic === k).slice(-1)[0];
    return {
      topic: k,
      label: QE_TOPIC_LABEL[k],
      pain: s.topics[k].pain,
      rung: s.topics[k].rung,
      quote: k === pr && s.priority.text ? s.priority.text : q ? q.text.replace(/[.!?]+$/, '') : null,
      person: p ? p.your : null,
      top: k === pr,
    };
  });
  // the same words never show twice (the priority answer is also filed under the person it names)
  const seen = new Set();
  return {
    priority: s.priority,
    contract: s.contract,
    pains: pains.filter(p => {
      if (!p.quote) return true;
      const k = p.quote.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }),
  };
}
function qeMk(s, id, text, why, stage, alts) {
  if (s.asked.includes(id) || s.log.some(l => l.who === 'rep' && qeSim(l.text, text, true) >= 0.8)) return null; // their quoted words make it a different question
  if (!qeCheckQuestion(text, s).ok) return null;
  s.lastSuggestion = { id, text };
  return {
    question: text,
    id,
    alternates: (alts || []).filter(a => a && a.text !== text).slice(0, 2),
    rung: null,
    topic: 'general',
    stage,
    why,
    buyer: s.buyer,
    how: (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).how,
    source: 'rules',
  };
}
/** Presenting options: lead with their #1 priority, then check each option against each pain in their own words, phrased for the buyer. */
function qePresentNext(s) {
  const br = qeBrief(s),
    b = s.buyer;
  if (br.pains.length && !s.priorityAsked) {
    const r = qeMk(
      s,
      'present.priority',
      'Of everything you told me, what matters most to fix first?',
      'Lead with their #1 priority',
      'present'
    );
    if (r) return r;
  }
  const ask = p => {
    if (!p.quote) return p.topic === 'household' ? null : `How does this take care of ${p.label} for you?`;
    if (b === 'driver' || b === 'ready') return `Does this fix "${p.quote}"?`;
    if (b === 'analytical') return `You said "${p.quote}". How does this option handle that?`;
    if ((b === 'relater' || b === 'socializer') && p.person)
      return `You said "${p.quote}". How would this be for ${p.person}?`;
    return `You said "${p.quote}". How would this change that for you?`;
  };
  const qs = br.pains
    .slice(0, 3)
    .map(p => ({ p, text: ask(p), id: 'present.pain.' + p.topic }))
    .filter(
      x =>
        x.text &&
        !s.asked.includes(x.id) &&
        qeCheckQuestion(x.text, s).ok &&
        !s.log.some(l => l.who === 'rep' && qeSim(l.text, x.text, true) >= 0.8)
    );
  if (qs.length) {
    const x = qs[0];
    return qeMk(
      s,
      x.id,
      x.text,
      (x.p.top ? 'Their #1 priority' : 'A pain they named') + ', in their words',
      'present',
      qs.slice(1).map((y, i) => ({ text: y.text, style: i ? 'deeper' : 'softer', id: y.id }))
    );
  }
  const top = br.pains[0];
  if (top && top.quote) {
    const r = qeMk(
      s,
      'present.choice',
      `Which of these takes care of "${top.quote}" best?`,
      'Let them pick by what matters to them',
      'present'
    );
    if (r) return r;
  }
  return null;
}
/** The close: back to the upfront agreement, one part at a time, with their #1 priority in their words. */
function qeCommitNext(s) {
  const br = qeBrief(s),
    top = br.priority && br.priority.text ? br.priority.text : br.pains[0] && br.pains[0].quote;
  const lead = s.contract === 'agreed' ? 'Back to what you agreed up front: ' : 'Back to the three things: ';
  const parts = [
    ['commit.company', "Do you feel we're the right company to take care of this for you?", 'right company'],
    [
      'commit.solution',
      top ? `Does this solution take care of "${top}"?` : 'Does this solution take care of what matters most to you?',
      'right solution',
    ],
    ['commit.price', 'Does the investment feel fair for what it solves?', 'fair price'],
  ];
  for (const [id, text, part] of parts) {
    const r = qeMk(s, id, text, lead + part, 'commit');
    if (r) return r;
  }
  return null;
}
/** A rehash or follow-up call: what they said at the earlier visit (priority, pains in their words, the agreement). */
function qeSetEarlier(s, earlier) {
  const e = earlier && typeof earlier === 'object' ? earlier : null;
  s.earlier = e
    ? {
        priority: e.priority ? String(e.priority).slice(0, 200) : null,
        contract: ['agreed', 'open', 'asked'].includes(e.contract) ? e.contract : null,
        pains: (Array.isArray(e.pains) ? e.pains : [])
          .filter(p => p && p.quote)
          .slice(0, 5)
          .map(p => ({
            topic: String(p.topic || 'general'),
            quote: String(p.quote).slice(0, 200),
            person: p.person ? String(p.person).slice(0, 40) : null,
          })),
        at: e.at || null,
      }
    : null;
  return s;
}
/** Follow-up and rehash calls: open with their own words from the visit, then what changed, then what held them back. */
function qeFollowupNext(s) {
  const e = s.earlier;
  if (!e) return null;
  const top = e.priority || (e.pains[0] && e.pains[0].quote);
  if (top) {
    const r = qeMk(
      s,
      'followup.priority',
      `When we met, you said "${top}". Is that still going on?`,
      'Open with their own words from the visit',
      'followup'
    );
    if (r) return r;
  }
  for (const p of e.pains.filter(p => p.quote !== top).slice(0, 2)) {
    const r = qeMk(
      s,
      'followup.pain.' + p.topic,
      `Last time you mentioned "${p.quote}". How has that been since?`,
      'Another pain they named at the visit',
      'followup'
    );
    if (r) return r;
  }
  {
    const r = qeMk(
      s,
      'followup.changed',
      "What's changed with the system since we last talked?",
      'What changed since the visit',
      'followup'
    );
    if (r) return r;
  }
  if (e.contract === 'agreed') {
    const r = qeMk(
      s,
      'followup.contract',
      'Of the right company, the right solution and a fair price, which one held you back?',
      'They agreed to the three up front: find the one that stopped them',
      'followup'
    );
    if (r) return r;
  }
  return null;
}
const QE_WHY = {
  vivid_word: 'They used a vivid word',
  number: 'They gave a number',
  person: 'They named someone',
  past_event: 'They told you what happened',
  workaround: 'They told you a workaround',
  self_link: 'They just connected it themselves',
  future_worry: 'They named a worry',
  surface: '"Fine" is a surface answer: dig',
};
/** The ladder: the topic the last answer opened, then an open ladder on a pain they named. topLimit: how far an open
    ladder on their top pain goes. */
function qeLadderNext(s, a, topLimit) {
  const b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral;
  // 3. the last answer opened a door: climb that topic
  if (a && a.signals.some(x => QE_DOORS.includes(x)) && a.topic) {
    const sig = a.signals.find(x => QE_WHY[x]);
    const T = qeTopic(s, a.topic);
    const top = qeTopPain(s);
    const limit = a.topic === top ? 'fix' : b.climb; // every buyer climbs their top pain; Ready and Disengaged buyers stop sooner elsewhere
    if ((QE_RANK[T.rung] || 0) < QE_RANK[limit]) {
      const r = qeClimb(s, a.topic, QE_WHY[sig] || 'Climb the ladder');
      if (r) return r;
    }
  }
  // 4. an open ladder on a stated pain, their #1 first
  const topPain = qeTopPain(s);
  const order = Object.keys(s.topics)
    .filter(k => k !== 'general' && s.topics[k].pain > 0)
    .sort((x, y) => (y === topPain) - (x === topPain) || s.topics[y].pain - s.topics[x].pain);
  for (const k of order) {
    const T = s.topics[k];
    const top = k === order[0];
    const limit = top ? topLimit : b.climb;
    if ((QE_RANK[T.rung] || 0) < QE_RANK[limit]) {
      const r = qeClimb(s, k, 'Back to a pain they named');
      if (r) {
        r.backTo = true;
        return r;
      }
    }
  }
  return null;
}
/** The next best question for this moment and this buyer. Returns {question, alternates[], rung, topic, stage, why, buyer, how, source} or null. */
function qeNext(s) {
  const a = s.lastAnswer,
    b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral;
  // The Expert in the Room has its own library and order (js/questions-expert.js)
  if (s.expert) return qeExpertNext(s);
  // 1. an objection or pushback just happened
  if (
    a &&
    s.objection &&
    (a.signals.includes('objection') || a.signals.includes('skeptic') || a.signals.includes('wait_plan'))
  ) {
    const r = qeOut(s, qeRank(s, qePool(s, 'objection', s.objection), s.objection), {
      topic: s.objection,
      stage: 'objection',
      why: "They pushed back: ask, don't argue",
    });
    if (r) return r;
  }
  // 2. a buying signal: stop digging, summarize, ask what matters most, ask permission
  if (a && a.signals.includes('buying_signal')) {
    if (!s.summarized && qeSummary(s).items.length >= 2) {
      const sm = qeSummary(s);
      s.lastSuggestion = { id: 'summary.recap', text: sm.text };
      return {
        question: sm.text,
        id: 'summary.recap',
        alternates: [],
        rung: null,
        topic: 'general',
        stage: 'summary',
        why: 'They are ready: recap in their words',
        buyer: s.buyer,
        how: b.how,
        source: 'rules',
      };
    }
    const r = qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
      stage: 'summary',
      why: 'They are ready: confirm what matters most',
    });
    if (r) return r;
  }
  // the recap step: their words back, then what matters most, then permission to move on
  if (s.stage === 'summary') {
    if (!s.summarized && qeSummary(s).items.length) {
      const sm = qeSummary(s);
      s.lastSuggestion = { id: 'summary.recap', text: sm.text };
      return {
        question: sm.text,
        id: 'summary.recap',
        alternates: [],
        rung: null,
        topic: 'general',
        stage: 'summary',
        why: 'Recap in their words',
        buyer: s.buyer,
        how: b.how,
        source: 'rules',
      };
    }
    if (!s.priorityAsked) {
      const pq = qePool(s, 'summary', 'general').find(q => /matters most/.test(q.text));
      if (pq) {
        const r = qeMk(s, pq.id, pq.text, 'Get their #1 priority, in their words', 'summary');
        if (r) return r;
      }
    }
    const r = qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
      stage: 'summary',
      why: 'Ask permission to move on',
    });
    if (r) return r;
  }
  if (s.stage === 'outcome') {
    const r = qeOut(s, qeRank(s, qePool(s, 'outcome', 'general'), qeTopPain(s) || 'general'), {
      stage: 'outcome',
      why: 'Ask what they want',
    });
    if (r) return r;
  }
  // the opening of a sales visit: once they have said why they called, set the upfront agreement
  if (s.stage === 'frame' && s.track === 'sales' && s.contract == null && s.log.some(l => l.who === 'homeowner')) {
    const c = qePool(s, 'frame', 'general').find(q => QE_CONTRACT_RE.test(q.text));
    if (c && !s.asked.includes(c.id)) {
      const r = qeMk(s, c.id, c.text, 'Set the upfront agreement: right company, right solution, fair price', 'frame');
      if (r) return r;
    }
  }
  if (s.stage === 'present') {
    const r = qePresentNext(s);
    if (r) return r;
  }
  if (s.stage === 'commit' && s.track === 'sales') {
    const r = qeCommitNext(s);
    if (r) return r;
  }
  if (s.stage === 'followup') {
    const r = qeFollowupNext(s);
    if (r) return r;
  }
  // stages that are not discovery use their own pool
  if (['frame', 'inspect', 'reframe', 'present', 'commit', 'turnover', 'followup', 'qualify'].includes(s.stage)) {
    if (s.stage === 'qualify' && s.track === 'tech') return null;
    const r = qeOut(s, qeRank(s, qePool(s, s.stage, null), (a && a.topic) || 'general'), {
      stage: s.stage,
      why: 'Next question for this step',
    });
    if (r) return r;
  }
  // permission first for the buyers who need it
  if (b.permission && !s.permissionAsked && ['uncover', 'situation'].includes(s.stage) && !s.asked.length) {
    const text = QE_PERMISSION[s.buyer] || QE_PERMISSION.any;
    s.lastSuggestion = { id: 'permission', text };
    return {
      question: text,
      id: 'permission',
      alternates: [],
      rung: null,
      topic: 'general',
      stage: 'frame',
      why: `${b.name}: ask permission before you start`,
      buyer: s.buyer,
      how: b.how,
      source: 'rules',
    };
  }
  // 2b. a surface answer: dig on the same topic
  if (a && a.signals.includes('surface')) {
    const r = qeOut(s, qeRank(s, qePool(s, 'uncover', null, 'facts'), a.topic), {
      rung: 'facts',
      topic: a.topic,
      stage: 'uncover',
      why: QE_WHY.surface,
    });
    if (r) return r;
  }
  // 3 and 4. climb the ladder
  const up = qeLadderNext(s, a, 'future');
  if (up) return up;
  // 5. an unasked must-ask (this buyer's set)
  for (const k of b.must)
    if (!qeTopic(s, k).asked && !s.asked.includes('must.' + k)) return qeMust(s, k, 'Must-ask: ' + QE_TOPIC_LABEL[k]);
  // 6. desired outcome, then the recap, then what matters most
  if (!s.covered.includes('outcome') && !s.asked.some(id => /^outcome\./.test(id))) {
    const r = qeOut(s, qeRank(s, qePool(s, 'outcome', 'general'), qeTopPain(s) || 'general'), {
      stage: 'outcome',
      why: 'Discovery is covered: ask what they want',
    });
    if (r) return r;
  }
  if (!s.summarized && qeSummary(s).items.length) {
    const sm = qeSummary(s);
    s.lastSuggestion = { id: 'summary.recap', text: sm.text };
    return {
      question: sm.text,
      id: 'summary.recap',
      alternates: [],
      rung: null,
      topic: 'general',
      stage: 'summary',
      why: 'Recap in their words',
      buyer: s.buyer,
      how: b.how,
      source: 'rules',
    };
  }
  if (!s.priorityAsked)
    return qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
      stage: 'summary',
      why: 'Get their number one priority',
    });
  return qeOut(s, qeRank(s, qePool(s, 'summary', 'general'), 'general'), {
    stage: 'summary',
    why: 'Ask permission to move on',
  });
}
/** The recap in their words, by pain: "So you mentioned …, … and …. Did I get that right?" */
function qeSummary(s) {
  const keys = Object.keys(s.topics)
    .filter(k => k !== 'general' && s.topics[k].quotes.length)
    .sort((x, y) => s.topics[y].pain - s.topics[x].pain)
    .slice(0, 3);
  const items = keys.map(k => {
    const q = qeBestQuote(s, k);
    return { topic: k, text: q ? q.text.replace(/[.!?]+$/, '') : QE_TOPIC_LABEL[k] };
  });
  const list =
    items.length > 1
      ? items
          .slice(0, -1)
          .map(i => `"${i.text}"`)
          .join(', ') + ` and "${items[items.length - 1].text}"`
      : items.length
        ? `"${items[0].text}"`
        : '';
  const text =
    s.buyer === 'driver' || s.buyer === 'ready'
      ? `So: ${list}. Is that right?`
      : `So you mentioned ${list}. Did I get that right?`;
  return { text, items, follow: 'Of those, which matters most to you?' };
}
/* @server-rules:end questions */

if (typeof window !== 'undefined')
  window.Questions = {
    QE_LIBRARY,
    QE_MUSTASKS,
    QE_BUYERS,
    QE_STAGES,
    buyerKey: qeBuyerKey,
    buyerLabel: qeBuyerLabel,
    tagAnswer: qeTagAnswer,
    newState: qeNewState,
    setBuyer: qeSetBuyer,
    update: qeUpdate,
    checkQuestion: qeCheckQuestion,
    reviewRep: qeReviewRep,
    next: qeNext,
    summary: qeSummary,
    QE_SCENARIOS,
    scriptAnswer: qeScriptAnswer,
    findsHidden: qeFindsHidden,
    practiceScore: qePracticeScore,
    brief: qeBrief,
    setEarlier: qeSetEarlier,
    bestQuote: qeBestQuote,
    discoveryScore: qeDiscoveryScore,
    HABIT_FIX: QE_FIX,
    HABIT_NAME: QE_HABIT_NAME,
    applyYield: qeApplyYield,
    yieldOf: qeYieldOf,
    yieldBonus: qeYieldBonus,
    applyLibrary: qeApplyLibrary,
    libCheck: qeLibCheck,
    library: qeLib,
    QE_LIB_TOPICS,
    QE_EXPERT,
    QE_WHOLE_HOME,
    rung: qeRung,
    rowOk: qeRowOk,
    setExpert: qeSetExpert,
    priceOnly: qePriceOnly,
    QE_FLOW,
    QE_OBJECTION_FLOW,
    fill: qeExpertFill,
    mustKeys: qeMustKeys,
    mustAsked: qeMustAsked,
    mirror: qeMirror,
    expertRow: qeExpertRow,
    deeper: qeDeeper,
    painful: qePainful,
    asks: qeAsks,
    alike: qeSim,
    season: qeSeason,
    topicsOf: qeTopicsOf,
    QE_AREAS,
    visitAreas: qeVisitAreas,
    visitOf: qeVisitOf,
    setVisit: (s, v) => (s.visit = qeVisitSet(v)),
    visitAsk: area => qeExpertRow(QE_AREAS[area].ask).text,
    visitRung: (s, topic) => (s.topics[topic] && s.topics[topic].rung) || null,
    asksNew: qeAsksNew,
    justFacts: qeJustFacts,
    subOf: qeSubOf,
    subProgress: qeSubProgress,
    suggestWritten: qeSuggestWritten,
    cleanWritten: qeCleanWritten,
    writtenOk: qeWrittenOk,
    writtenTopic: qeWrittenTopic,
    closest: qeClosest,
    exampleFill: qeExampleFill,
    SLOT_LABEL: QE_SLOT_LABEL,
    EVERYDAY: QE_EVERYDAY,
    expertAdded: () => QE_CUSTOM.expert,
  };
