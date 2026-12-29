/* Whole-Home Coach Question Engine: the questions of The Whole-Home Visit (0.51.0, upgrade 5)
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded after js/questions-expert.js and before js/questions.js. Pure: no DOM, no network.
   ---------------------------------------------------------
   From their reason to the whole home (docs/WHOLE_HOME_VISIT.md). Discovery has six stages in this template:
     reason   climb the ladder on what they called about, to Fix or until they're done talking about it
     bridge   their words back, and permission to ask about the rest. Nothing else is asked without a yes
     story    how long here, how long they'll stay, what's been replaced, what's next
     trades   one question for each area, in this lead's order, skipping what they already brought up
     doors    a problem they opened up about, climbed to Future before the next area
     back     their reason first, then what matters most. Salespeople get the Qualify questions after this
   s.visit is what the visit knows (js/visit-template.js, VISIT.talk), null on every other template:
     {reason: [areas], order: [areas], say, ask, health: 'yes'|'no'|'', bridge: 'yes'|'no'|'', done, walk, recap: 'yes'|'no'|'',
      marks: {area: true}}
   s.hold is something to take care of first ({kind, title, text}) until the person taps that it's handled.
   In this template each area has one topic, so "the AC", "upstairs is hot" and "it's loud" are all heating and cooling. */
/* @server-rules:begin questions-visit */
const QE_AREAS = {
  hvac: { topic: 'system', label: 'Heating and cooling', say: 'your heating and cooling', ask: 'x5.122' },
  air: { topic: 'dust', label: 'Air and ducts', say: 'the air and the ducts', ask: 'x5.13' },
  ins: { topic: 'insulation', label: 'Insulation', say: 'your insulation', ask: 'x5.121' },
  elec: { topic: 'electrical', label: 'Electrical', say: 'your electrical', ask: 'x5.19' },
  wh: { topic: 'hot_water', label: 'Water heater', say: 'your water heater', ask: 'x5.17' },
  plumb: { topic: 'plumbing', label: 'Plumbing', say: 'your plumbing', ask: 'x5.120' },
  water: { topic: 'water_quality', label: 'Water quality', say: 'your water', ask: 'x5.18' },
};
const QE_AREA_KEYS = Object.keys(QE_AREAS);
const qeAreaOf = topic => QE_AREA_KEYS.find(k => QE_AREAS[k].topic === topic) || null;
const QE_VISIT_STAGES = [
  ['reason', 'Their reason'],
  ['bridge', 'The bridge'],
  ['story', 'The home story'],
  ['trades', 'Every trade'],
  ['doors', 'Open doors'],
  ['back', 'Back to their reason'],
];
const QE_STORY = ['x5.01', 'x5.02', 'x5.110', 'x5.111'];
const QE_STORY_MORE = ['x5.112', 'x5.113'];
/* The words that belong to one area. They win over the general ones below, so "the hot water runs out" is the water
   heater and not a hot room. A leak alone says nothing: it could be a duct, a pipe or the roof. */
const QE_AREA_RE = [
  [
    'hot_water',
    /\bhot water\b|\bwater heater|\btankless\b|\b(cold|hot|warm|lukewarm|second|long)\b[^.!?]{0,20}\bshowers?\b|\bshowers?\b[^.!?]{0,25}\b(cold|hot|warm|lukewarm)\b/i,
  ],
  [
    'water_quality',
    /\b(hard|tap|drinking|bottled|soft|softened) water\b|\b(water )?softener\b|\breverse osmosis\b|\bwater (filter|quality|spots|treatment)|\blimescale\b|\bscale (on|build)|\bwater\b[^.!?]{0,25}\b(tast\w+|smell\w*|chlorine|cloudy)\b|\b(tast\w+|smell\w*)\b[^.!?]{0,20}\bwater\b/i,
  ],
  [
    'plumbing',
    /\bplumb|\bpipes?\b|\bfaucets?\b|\btoilets?\b|\bsinks?\b|\bslab leak|\bwater (bill|pressure)\b|\bshut.?off valve|\b(kitchen|shower|tub|bath|floor|main|clogged|slow) drains?\b|\bdrains?\b[^.!?]{0,20}\b(clog\w*|slow|back\w* up)\b|\bsewer\b/i,
  ],
  [
    'electrical',
    /\bbreakers?\b|\bflicker|\boutlets?\b|\belectrical\b|\belectrician\b|\bwiring\b|\b(electric|electrical|breaker|fuse) (panel|box)\b|\bcar charger\b|\bfuses?\b/i,
  ],
  ['insulation', /\binsulat/i],
];
const QE_GENERAL_RE = [
  [
    'dust',
    /\bdust|\bducts?\b|\bductwork\b|\bfuzz|\bsneez|\ballerg|\b(air|ac|a\/c) filters?\b|\bpurifier|\bair quality/i,
  ],
  [
    'system',
    /\ba\/?c\b|\bair condition|\bfurnace\b|\bheat pump|\bthermostat|\b(the|our|this|that) (system|unit)\b|\b(no|the|our) (cooling|heating|heat)\b|\bcompressor\b|\bcapacitor\b|\brefrigerant\b|\bfreon\b|\b(hot|cold|warm|stuffy|freezing|sweat\w*|uncomfortable|degrees|sauna)\b|\blike an oven\b|\bcool (down|off)\b/i,
  ],
  ['bills', /\b(power|electric|energy|utility|summer|gas) bills?\b|\bbills\b/i],
  ['repairs', /\brepairs?\b/i],
];
const QE_NOT_AREA = /\bhot tub\b|\bsolar panels?\b|\bsmoke (alarm|detector)s?\b/gi; // words that would look like an area
/** What one clause is about: the areas it names, else the general words. */
function qeClauseTopics(c) {
  const t = String(c).replace(QE_NOT_AREA, ' '),
    hits = list => list.filter(([, re]) => re.test(t)).map(([k]) => k);
  const own = hits(QE_AREA_RE);
  return own.length ? own.concat(/\bdust/i.test(t) ? 'dust' : []) : hits(QE_GENERAL_RE);
}
/** An answer in pieces, one thought each, exactly as they said it. */
const qeClauses = text =>
  (String(text || '').match(/[^.!?;]+/g) || [])
    .flatMap(x => x.split(/,?\s+(?:but|and|plus)\s+/i))
    .map(x => x.trim().replace(/^[,\s]+|[,\s]+$/g, ''))
    .filter(Boolean);
const qeVisitTopicsOf = text => [...new Set(qeClauses(text).flatMap(qeClauseTopics))];

/* ---- what opens a door: a strong word, a worry, a past event, a workaround, or a problem in plain words ---- */
const QE_PROBLEM =
  /\b(trip(s|ped|ping)?|flickers?|flickering|r[ua]ns? out|running out|leak(s|ed|ing|y)?|clog(s|ged)?|backs? up|drip(s|ping)?|lukewarm|ice cold|scalding|smells?|stinks?|tastes?|every (time|day|night|week)|all the time|constantly|keeps? \w+ing|hottest|never enough|so much|a ton|tons)\b/i;
const QE_DENIED = /\b(no|not|never|none|nothing|without|\w+n['’]?t)\b(?! enough)/i;
function qeOpensDoor(c) {
  const sig = qeTagAnswer(c).signals,
    any = l => l.some(x => sig.includes(x));
  if (any(['vivid_word', 'workaround', 'self_link'])) return true;
  return !QE_DENIED.test(c) && (any(['future_worry', 'past_event']) || QE_PROBLEM.test(c));
}
/* ---- safety and comfort come first ---- */
const QE_HOLDS = {
  unsafe: {
    title: 'That may not be safe',
    re: /\bburning smell|\bsmell(s|ed|ing)?\b[^.!?]{0,20}\b(gas|smoke|burning|burnt|rotten eggs)\b|\bgas (smell|leak)|\bspark(s|ed|ing)\b|\bcarbon monoxide\b|\bscorch|\bgot (a shock|shocked)\b|\b(is|it'?s|started) smoking\b|\bhot to the touch\b|\bflooding\b/i,
  },
  cooling: {
    title: 'They have no cooling',
    re: /\b(no|without|lost( our)?) (cooling|air( conditioning)?|a\/?c|heat)\b|\b(a\/?c|air conditioner|system|unit)\b[^.!?]{0,20}\b(stopped|quit|died|is (out|dead|down)|went out|(is|'s) ?n[o'’]?t (cooling|working)|won['’]?t (turn|come|kick) on)\b/i,
  },
};
const QE_LONG_AGO = /\b(ago|once|before|last (year|summer|winter|month|time)|used to|two summers|in (19|20)\d\d)\b/i;
/** Something to take care of before anything else, or null: {kind, title, text}. */
function qeHoldIn(text) {
  for (const c of String(text || '').match(/[^.!?;]+/g) || [])
    for (const kind of Object.keys(QE_HOLDS))
      if (QE_HOLDS[kind].re.test(c) && !QE_LONG_AGO.test(c) && !(kind === 'unsafe' && QE_DENIED.test(c)))
        return { kind, title: QE_HOLDS[kind].title, text: c.trim() };
  return null;
}
/* The homeowner asks what a new one would cost: the turnover prompt for a technician, plumber or electrician. */
const QE_ASKS_NEW =
  /\b(how much|what('?s| is| would| does| do| are)?)\b[^.!?]{0,40}\b(new (one|system|unit|ac|a\/c|air conditioner|water heater|panel|furnace|heat pump|softener)|replac(e|ing|ement))\b|\b(new (one|system|unit|ac|a\/c|air conditioner|water heater|panel|furnace|heat pump|softener)|replac(e|ing|ement))\b[^.!?]{0,30}\b(cost|run me|run us|price|how much)\b/i;
const QE_MONEY = /\b(cost|costs|price|priced|pay|paying|expensive|afford|money|how much|run me|run us|dollars)\b|\$/i;
const qeAsksNew = text =>
  (String(text || '').match(/[^.!?]+[.!?]*/g) || []).some(x => QE_ASKS_NEW.test(x) && QE_MONEY.test(x));

/* ---- what the visit knows ---- */
/** Complete settings from what the app or a saved visit gives. */
function qeVisitSet(v) {
  if (!v) return null;
  const areas = l => (Array.isArray(l) ? l : []).filter((x, i, a) => QE_AREAS[x] && a.indexOf(x) === i);
  const order = areas(v.order);
  return Object.assign({ say: '', ask: '', health: '', bridge: '', recap: '', done: false, walk: false }, v, {
    reason: areas(v.reason),
    order: order.concat(QE_AREA_KEYS.filter(a => !order.includes(a))),
    marks: v.marks || {},
  });
}
/** The same from a saved visit's answers (field_data.data), for the score. Null for every other template. */
function qeVisitOf(data) {
  const d = data || {};
  if (!d.v_talk || !Array.isArray(d.v_talk.order)) return null;
  const q = d.v_q || {};
  return qeVisitSet({
    reason: d.v_talk.reason,
    order: d.v_talk.order,
    health: /^Yes/.test(d.v_health || '') ? 'yes' : /^No/.test(d.v_health || '') ? 'no' : '',
    bridge: q.bridge,
  });
}
/** The one area they called about. A plumbing call can be the water heater or the pipes: whichever they talked about. */
function qeReasonArea(s) {
  const heard = l => l.filter(a => (s.topics[QE_AREAS[a].topic] || {}).raised);
  const l = s.visit.reason;
  if (s.reasonArea && (!l.length || l.includes(s.reasonArea))) return s.reasonArea;
  const first = (l.length ? heard(l) : s.visit.order.filter(a => a === qeAreaOf(s.firstTopic)))[0];
  if (first) s.reasonArea = first; // once heard, it stays: the ladder must not jump to another area
  return first || l[0] || null;
}
const qeReasonTopic = s => {
  const a = qeReasonArea(s);
  return a ? QE_AREAS[a].topic : 'general';
};
/** The areas besides their reason, in this lead's order. */
const qeOtherAreas = s => s.visit.order.filter(a => a !== qeReasonArea(s));
/** They agreed to talk about the rest of the home. A no to the health check always wins. */
const qeWide = s => s.visit.health !== 'no' && s.visit.bridge === 'yes';
const qeTalked = (s, area) => {
  const T = s.topics[QE_AREAS[area].topic];
  return area === qeReasonArea(s) || !!s.visit.marks[area] || !!(T && (T.asked || T.raised));
};
/** Every area with where it stands: [{area, label, topic, state: 'reason'|'talked'|'left', words}]. */
const qeVisitAreas = s =>
  s.visit
    ? [qeReasonArea(s)]
        .filter(Boolean)
        .concat(qeOtherAreas(s))
        .map(area => ({
          area,
          label: QE_AREAS[area].label,
          topic: QE_AREAS[area].topic,
          state: area === qeReasonArea(s) ? 'reason' : qeTalked(s, area) ? 'talked' : 'left',
          words: qeVisitWords(s, QE_AREAS[area].topic),
        }))
    : [];
/** The topics the score and the console's dots count: their reason, and the other areas once they said yes. */
const qeVisitMust = (s, wide) =>
  [qeReasonTopic(s)].concat(wide ? qeOtherAreas(s).map(a => QE_AREAS[a].topic) : []).filter(k => k !== 'general');
/** The score counts only what was said on the visit, never a tap. */
const qeRaised = (s, topic) => !!(s.topics[topic] && (s.topics[topic].asked || s.topics[topic].raised));
/** Their words about an area, to say back. Never something about health, loss or money trouble. */
function qeVisitWords(s, topic) {
  const T = s.topics[topic];
  if (!T) return null;
  const ok = x => x && !QE_NO_MIRROR.test(x) && !QE_SENSITIVE.test(x);
  const best = T.quotes
    .map(id => s.quotes.find(q => q.id === id))
    .filter(q => q && ok(q.text) && !/["“”]/.test(q.text));
  const vivid = best.filter(q => QE_SIG.vivid.test(q.text) && qeWords(q.text) <= 14).pop();
  const said = vivid ? vivid.text : ok(T.said) ? T.said : best.length ? best.pop().text : null;
  // it goes inside a sentence: "you said ‘the sink backed up’"
  return said
    ? said
        .replace(/[\s,.!?]+$/, '')
        .replace(/^(The|We|It|My|Our|They|There|A|Every|When|She|He)\b/, x => x.toLowerCase())
    : null;
}

/* ---- hearing ---- */
/** How close a line comes to a question, with or without a lead-in ("Thanks, that helps. Can I ask you about …?"). */
const qeAskSim = (text, q) =>
  Math.max(...[text].concat(String(text).match(/[^.!?]+[.!?]*/g) || []).map(x => qeSim(x, q, true)));
const QE_LEAD_IN = /\bcan i ask (you )?about [^?]*\?/gi;
/** The topic of a question the rep just asked. */
function qeVisitRepTopic(s, text, lib, topic) {
  const sug = s.lastSuggestion;
  const same = sug && sug.topic && [sug.text].concat(sug.alts || []).some(t => qeAskSim(text, t) >= 0.6);
  if (same) return sug.topic;
  const area = QE_AREA_KEYS.find(k => qeAskSim(text, qeExpertRow(QE_AREAS[k].ask).text) >= 0.7);
  if (area) return QE_AREAS[area].topic;
  const said = qeVisitTopicsOf(text)[0];
  if (said) return said;
  if (lib && !['ladder', 'dig'].includes(lib.part)) return 'general';
  const last = s.lastAnswer && s.lastAnswer.topic;
  if (qeRungOf(text) || (lib && lib.stage === 'ladder')) return last && last !== 'general' ? last : qeReasonTopic(s);
  return ['comfort', 'noise'].includes(topic) ? 'system' : topic;
}
function qeVisitAsked(s, text, topic, lib) {
  if (lib && lib.stage === 'ladder') (s.climbed[topic] || (s.climbed[topic] = [])).push(lib.id);
  // the area's own question, or the rep's: "How's your plumbing been?" counts, "Can I ask you about your plumbing?" doesn't
  const own = String(text).replace(QE_LEAD_IN, ' '),
    area = qeAreaOf(topic);
  if (!area || !/\?/.test(own)) return;
  if (qeVisitTopicsOf(own).includes(topic) || qeAskSim(own, qeExpertRow(QE_AREAS[area].ask).text) >= 0.7)
    qeTopic(s, topic).asked = true;
}
/** One homeowner answer: what each part of it is about, and which doors it opened. Returns the answer's main topic. */
function qeVisitHeard(s, text, a) {
  const rep = s.lastRep,
    asked = rep && rep.topic ? rep.topic : null,
    reason = qeReasonTopic(s);
  if (a.objection === 'price' && !QE_MONEY.test(text)) {
    // "there's too much dust" is about the dust
    a.objection = null;
    a.signals = a.signals.filter(x => x !== 'objection');
  }
  s.hold = qeHoldIn(text) || s.hold;
  if (qeAsksNew(text)) s.asksNew = text;
  let last = asked && asked !== 'general' ? asked : null;
  const parts = qeClauses(text).map(c => {
    const own = qeClauseTopics(c),
      about = own.length ? own : last ? [last] : [];
    if (about.length) last = about[0];
    return { c, about, own, door: qeOpensDoor(c) };
  });
  a.topics = [...new Set(parts.flatMap(p => p.own))];
  const facts = qeJustFacts(s, a);
  a.at = {};
  for (const p of parts) {
    for (const k of p.about) {
      const T = qeTopic(s, k);
      if (p.own.includes(k) || k === asked) T.raised = true;
      if (!s.firstTopic && qeAreaOf(k)) s.firstTopic = k;
      if (p.door && !facts) {
        T.pain = Math.min(3, T.pain + 1);
        T.door = true;
      }
      const said = p.c
        .replace(/^((well|honestly|yeah|yes|no|oh|so|because|um|uh)[\s,]+)*/i, '')
        .replace(/^((there['’]?s|there is|there are|we['’]?ve got|we have|i have|we get|it['’]?s) )?(just )?/i, '');
      // the first plain phrase about it; a stronger one replaces a weak one, and an answer that names nothing only fills in
      const own = p.own.includes(k),
        better = own ? !T.said || (p.door && !T.strong) : p.door && k === asked && !T.said;
      if (better && qeWords(said) >= 2 && qeWords(said) <= 14) {
        T.said = said;
        T.strong = own && p.door;
      }
    }
    for (const q of a.quotes) if (p.c.includes(q) || q.includes(p.c)) a.at[q] = a.at[q] || p.about[0];
  }
  if (s.topics[reason] && s.topics[reason].raised) s.topics[reason].pain = Math.max(1, s.topics[reason].pain);
  if (
    /did i get that right/i.test((rep || {}).text || '') &&
    /^\W*(no\b|not (quite|really|exactly)|actually)/i.test(text)
  ) {
    s.summarized = false;
    s.recapNo = true;
  }
  // the answer belongs to what was asked, unless every part of it is clearly about something else
  if (asked && asked !== 'general' && parts.some(p => p.about.includes(asked))) return asked;
  return (parts.find(p => p.own.length) || { about: [] }).about[0] || asked || 'general';
}

/** A ladder question that got an answer reached its rung on the area it was about, wherever the answer wandered. */
function qeVisitRung(s) {
  const rep = s.lastRep;
  if (!rep || !rep.rung || !rep.topic || rep.topic === 'general') return;
  const T = qeTopic(s, rep.topic);
  if ((QE_RANK[rep.rung] || 0) > (QE_RANK[T.rung] || 0)) T.rung = rep.rung;
}

/** The same from a tap, when nothing is recorded: what they talked about and whether it opened a door. No words. */
function qeVisitTapped(s, topic, a) {
  const T = qeTopic(s, topic);
  T.raised = true;
  if (a.signals.some(x => ['vivid_word', 'future_worry', 'person'].includes(x))) T.door = true;
}

/* ---- the next question ---- */
const qeVisitClimbed = (s, q, topic) => (s.climbed[topic] || []).includes(q.id);
const QE_SUMMER = ['x5.40', 'x5.41']; // they talk about a hot summer: only for heating and cooling
const QE_LADDER_FIRST = ['x5.20', 'x5.30', 'x5.114', 'x5.50']; // the process's own four
const qeVisitPool = (rows, topic) =>
  rows.filter(q => q.id !== 'x5.54' && (topic === 'system' || !QE_SUMMER.includes(q.id)));
/** The process's own wording first. A question already asked about another area comes last. */
const qeVisitBoost = (s, q) =>
  Object.values(s.climbed).some(l => l.includes(q.id)) ? -50 : QE_LADDER_FIRST.includes(q.id) ? 50 : 0;
const qeStageOut = (r, visitStage, more) => (r ? Object.assign(r, { visitStage }, more) : null);
/** Remember what this suggestion is about: "How long has that been going on?" says it for no one else. */
function qeVisitSuggest(s, r) {
  if (r && s.lastSuggestion)
    Object.assign(s.lastSuggestion, { topic: r.topic, alts: (r.alternates || []).map(x => x.text) });
  return r;
}
/** One row as the next question, with other rows as other wording. */
function qeVisitRow(s, id, visitStage, why, more, others) {
  const q = qeExpertRow(id),
    text = qeExpertFill(q, s, null);
  if (!text || !qeRowOk(q, text, s)) return null;
  s.lastSuggestion = { id, text };
  const alternates = (others || [])
    .filter(x => !s.asked.includes(x))
    .slice(0, 2)
    .map((x, i) => ({ id: x, text: qeExpertRow(x).text, style: i ? 'deeper' : 'softer' }));
  return Object.assign(
    { question: text, id, alternates, rung: q.rung, topic: q.topic, stage: q.stage, why, visitStage, inOrder: true },
    { buyer: s.buyer, how: (QE_BUYERS[s.buyer] || QE_BUYERS.neutral).how, source: 'rules' },
    more
  );
}
/** A line to say with a yes or a no to tap. It stays until one of them is tapped. */
function qeVisitSay(s, id, visitStage, text, more) {
  s.lastSuggestion = { id, text };
  return Object.assign(
    { question: text, id, then: null, scripted: true, inOrder: true, alternates: [], rung: null, topic: 'general' },
    { stage: 'summary', why: '', visitStage, buyer: s.buyer, how: '', source: 'rules' },
    more
  );
}
/** The lead card's first question. One that asks two things ("What happened, and what have you…?") is asked in two. */
function qeOpeners(ask) {
  const t = String(ask || '').trim(),
    m = /^([^?]+?),? and ((?:how|what|where|when|why|who|which)\b[^?]*\?)$/i.exec(t);
  const l =
    m && qeStacked(t.replace(/, and/, ' and')) ? [m[1] + '?', m[2].charAt(0).toUpperCase() + m[2].slice(1)] : [t];
  return l.filter(x => qeCheckQuestion(x, { stage: 'uncover' }).ok);
}
function qeVisitOpener(s, topic) {
  const l = qeOpeners(s.visit.ask),
    open = l.findIndex(
      (x, i) => !s.asked.includes('visit.open' + i) && !s.log.some(y => y.who === 'rep' && qeSim(y.text, x) >= 0.7)
    );
  // they already told the story in step 2: go straight to the ladder. The second half still follows the first
  if (open < 0 || (!open && (s.topics[topic] || {}).raised)) return null;
  s.lastSuggestion = { id: 'visit.open' + open, text: l[open] };
  return Object.assign(
    { question: l[open], id: 'visit.open' + open, alternates: [], rung: null, topic, stage: 'uncover', inOrder: true },
    { why: 'Start with why they called', buyer: s.buyer, how: '', source: 'rules' }
  );
}
/** The next rung on one area, up to a limit, or null when there is nothing left to climb. */
function qeVisitClimb(s, topic, limit, why) {
  if ((QE_RANK[qeTopic(s, topic).rung] || 0) >= QE_RANK[limit]) return null;
  const r = qeClimb(s, topic, why);
  return r && QE_RANK[r.rung] <= QE_RANK[limit] ? r : null;
}
/** Problems they opened up about, besides their reason: the latest one first, then the strongest. */
function qeOpenDoors(s) {
  const reason = qeReasonTopic(s),
    now = s.lastAnswer && s.lastAnswer.topic,
    kept = (s.expert && s.expert.kept) || [];
  return Object.keys(s.topics)
    .filter(k => k !== reason && k !== 'general' && k !== 'household' && QE_TOPIC_LABEL[k])
    .filter(k => (s.topics[k].door || kept.includes(k)) && (QE_RANK[s.topics[k].rung] || 0) < QE_RANK.future)
    .filter(k => !s.closed.includes(k))
    .sort((x, y) => (y === now) - (x === now) || s.topics[y].pain - s.topics[x].pain);
}
const qeStoryLeft = s => (s.expert.done.story ? [] : QE_STORY.filter(id => !s.asked.includes(id)));
const qeAreasLeft = s => (s.visit.walk || s.expert.done.must ? [] : qeOtherAreas(s).filter(a => !qeTalked(s, a)));
const qeSummed = s => s.visit.recap === 'yes' || s.summarized || !!s.expert.done.summary;

function qeVisitReason(s) {
  const topic = qeReasonTopic(s),
    a = s.lastAnswer;
  if (s.reasonDone || s.visit.done || s.expert.done.ladder) return null;
  const open = qeVisitOpener(s, topic);
  if (open) return open;
  if (a && a.topic === topic && a.signals.includes('surface') && !s.dug) {
    s.dug = true;
    const r = qeVisitRow(s, 'x5.68', 'reason', QE_WHY.surface, { topic, inOrder: false });
    if (r && !s.asked.includes('x5.68')) return r;
  }
  return qeVisitClimb(s, topic, 'fix', 'Climb the ladder on their reason');
}
function qeBridgeText(s) {
  const own = qeVisitWords(s, qeReasonTopic(s));
  return `${own ? `You said ‘${own}.’ I want to make sure we get that right. ` : ''}While I’m here, would it be ok if I asked about a few other things in the home?`;
}
function qeRecapText(s) {
  const reason = qeReasonTopic(s),
    own = qeVisitWords(s, reason),
    kept = (s.expert && s.expert.kept) || [];
  const more = Object.keys(s.topics)
    .filter(k => k !== reason && k !== 'general' && (s.topics[k].door || kept.includes(k)))
    .sort((x, y) => s.topics[y].pain - s.topics[x].pain)
    .map(k => qeVisitWords(s, k))
    .filter((x, i, l) => x && x !== own && l.indexOf(x) === i)
    .slice(0, 2);
  const start = s.visit.say
    ? `You called about ${s.visit.say}${own ? `, and you said ‘${own}.’` : '.'}`
    : own
      ? `You told me ‘${own}.’`
      : '';
  const also = more.length ? ` You also told me ‘${more.join('’ and ‘')}.’` : '';
  return start || also ? `${start}${also} Did I get that right?`.trim() : null;
}
/** "Of those, which matters most to you?" needs more than one thing to choose from. */
const qeVisitPriority = s =>
  Object.keys(s.topics).some(k => k !== qeReasonTopic(s) && qeAreaOf(k) && qeRaised(s, k)) ? 'x5.91' : 'x5.54';
/** Back to their reason: the recap until they say yes, then what matters most. */
function qeVisitBack(s) {
  if (!qeSummed(s)) {
    if ((s.recapNo || s.visit.recap === 'no') && !s.asked.includes('x5.115'))
      return qeVisitRow(s, 'x5.115', 'back', 'Let them correct you');
    const text = qeRecapText(s);
    if (text)
      return qeVisitSay(s, 'visit.back', 'back', text, { yesNo: 'recap', next: qeExpertRow(qeVisitPriority(s)).text });
  }
  if (!s.priorityAsked && !s.expert.done.summary) {
    return qeVisitRow(s, qeVisitPriority(s), 'back', 'Get their #1 priority, in their words', {
      topic: 'general',
      rung: null,
    });
  }
  return null;
}
function qeVisitNext(s) {
  const v = s.visit;
  const reason = qeStageOut(qeVisitSuggest(s, qeVisitReason(s)), 'reason');
  if (reason) return reason;
  s.reasonDone = true;
  if (s.hold) return null; // nothing else in the home until it is handled
  if (v.health !== 'no' && !v.bridge)
    return qeVisitSay(s, 'visit.bridge', 'bridge', qeBridgeText(s), { yesNo: 'bridge' });
  if (qeWide(s)) {
    for (const k of qeOpenDoors(s)) {
      const r = qeVisitSuggest(s, qeVisitClimb(s, k, 'future', 'Stay here before the next area'));
      if (r) return qeStageOut(r, 'doors');
      s.closed.push(k); // nothing left to ask about it
    }
    const story = qeStoryLeft(s);
    if (story.length)
      return qeVisitSuggest(
        s,
        qeVisitRow(s, story[0], 'story', 'The home story: four short questions', {}, QE_STORY_MORE)
      );
    for (const area of qeAreasLeft(s)) {
      const A = QE_AREAS[area],
        r = qeVisitRow(s, A.ask, 'trades', `Next area: ${A.label}`, { area, must: true, topic: A.topic });
      if (r)
        return qeVisitSuggest(s, Object.assign(r, { before: `Thanks, that helps. Can I ask you about ${A.say}?` }));
    }
  }
  const back = qeVisitBack(s);
  if (back) return back;
  // salespeople only: who decides, timing, other quotes, and last how they like to handle the investment
  if (s.track === 'sales' && !s.expert.done.qualify) {
    const buyer = qeFlowNext(s, 'discovery', [['buyer', QE_ALL, 'Find out how they like to hear it']]);
    if (buyer) return qeStageOut(buyer, 'qualify');
    s.qualify = true;
    const r = qeFlowNext(s, 'discovery', QE_QUALIFY_FLOW);
    if (r) return qeStageOut(r, 'qualify');
  }
  return v.health === 'yes'
    ? qeStageOut(qeFlowNext(s, 'discovery', [['move_on', 1, 'Ask permission to look at the home']]), 'after')
    : s.asked.includes('x5.123')
      ? null
      : qeVisitRow(s, 'x5.123', 'after', 'Ask permission to look at what they called about');
}
/** The strip above the question: the six stages, or two when they said no to the rest of the home. */
function qeVisitProgress(s, now) {
  const v = s.visit,
    narrow = v.health === 'no' || v.bridge === 'no',
    of = qeOtherAreas(s).length,
    n = qeOtherAreas(s).filter(a => qeTalked(s, a)).length,
    story = QE_STORY.length - qeStoryLeft(s).length,
    trades = qeWide(s) && !qeAreasLeft(s).length;
  const done = {
    reason: !!(s.reasonDone || v.done || s.expert.done.ladder),
    bridge: v.bridge === 'yes',
    story: qeWide(s) && story === QE_STORY.length,
    trades,
    doors: trades && !qeOpenDoors(s).length,
    back: qeSummed(s) && (s.priorityAsked || !!s.expert.done.summary),
  };
  const count = { story: [story, QE_STORY.length], trades: [n, of] };
  return QE_VISIT_STAGES.filter(([k]) => !narrow || k === 'reason' || k === 'back').map(([key, label]) => ({
    key,
    label,
    done: !!done[key],
    now: key === now,
    n: count[key] && qeWide(s) ? count[key][0] : null,
    of: count[key] && qeWide(s) ? count[key][1] : null,
  }));
}
/* @server-rules:end questions-visit */
