/* Whole-Home Coach Question Engine: questions the AI wrote and a rep asked (0.46.0)
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded before js/questions.js, which uses it. Pure: no DOM, no network.

   1. Counting: an AI question replaces the coach's own, so it does that question's job. Once asked, it moves the
      ladder on, ticks the must-ask, or covers the outcome (qeWrittenJob, qeWrittenAsked).
   2. A clean copy: in Discovery of The Expert in the Room, a ladder or outcome question the rep asked is kept for the
      company's managers to review, with the homeowner's words, the person and the room swapped for blanks
      (qeCleanWritten). If anything is left that is not a plain everyday word, the question is not kept.
      The server runs qeWrittenOk again on every copy, against the whole conversation, before it saves one.
   3. The company's review list and library need: where a question is used, the closest one they have, an example. */
/* @server-rules:begin questions-written */
/* The only words a kept question may use, besides the blanks. Plain words that say nothing about one home: no names,
   numbers, relatives, rooms, places, health or money trouble, no "he" or "she". Add a word only if that stays true. */
const QE_EVERYDAY = new Set(
  (
    'a an the and or but if so then than that this these those it its of in on at to for from with without by as about ' +
    'after before during into out up down off over around between while until since again back away not no yes okay ' +
    'i me we us you your yours yourself they them their someone anyone everyone nobody one ones ' +
    "it's that's there there's here you're you've you'd you'll they're what's how's who's where's when's " +
    'what how when where who which why ' +
    'am is are was were be been being do does did done doing have has had having can could will would should might must ' +
    "isn't aren't wasn't weren't don't doesn't didn't haven't hasn't can't couldn't wouldn't shouldn't won't " +
    'ask asked become bother bothers bothered bothering bring brings causing call called change changes changed changing come ' +
    'comes came coming cost costs costing deal dealing decide describe end ending expect feel feels felt feeling ' +
    'figure find finds found finish finished fix fixed fixing get gets got getting give gives gave go goes going went ' +
    'gone handle handles handling happen happens happened happening hear heard help helps helped helping impact affect ' +
    'affects affected affecting keep keeps kept keeping know knows last lasts leave left let like liked live living ' +
    'look looks looked looking make makes made making manage matter matters mattered mean means meant mention mentioned ' +
    'miss mind move need needs needed notice notices noticed noticing pick plan plans put rely run runs running ran say ' +
    'says said see sees seen saw set show shows showed sit sitting sleep sleeping slept solve solved solving start ' +
    'starts started stay stays staying stop stops stopped take takes took taken talk talked talking tell tells told ' +
    'think thinking thought try tries tried trying turn turns turned understand use uses used using wait waiting wake ' +
    'waking want wants wanted wish work works worked working worry worries worried worrying ' +
    'able alone bad best better big bigger biggest worse worst certain comfort comfortable uncomfortable different ' +
    'difference easy easier hard harder hardest important ideal normal ordinary perfect typical usual usually right ' +
    'wrong good great fine sure real really true willing worth most more less least much many few enough first next ' +
    'long longer often always never ever sometimes only just even still yet already too very quite also else both every ' +
    'each any some all none other another anything something nothing everything alike differently ' +
    'air airflow heat heating cooling cool cooler cold colder coldest hot hotter hottest warm warmer warmest humid ' +
    'humidity stuffy system systems unit equipment thermostat filter filters vent vents dust dusty noise noises noisy ' +
    'far loud louder quiet sound sounds bill bills power energy electric repair repairs repaired replace replaced replacing ' +
    'breakdown breakdowns problem problems issue issues trouble hassle money ' +
    'time times day days night nights week weeks month months year years morning mornings afternoon afternoons evening ' +
    'evenings bedtime today tonight tomorrow weekend weekends summer summers winter winters season middle ' +
    'home house room rooms space place family friend friends company companies project ' +
    'thing things part point lot bit kind way ways sort life experience moment situation choice decision outcome result ' +
    'results challenge concern concerns priority relief rest routine heading'
  ).split(' ')
);
const QE_RELATION =
  '(?:mother|father|sister|brother)-in-law|in-laws|mom|mother|dad|father|wife|husband|daughters?|sons?|kids?|child|children|baby|babies|toddler|teenagers?|teens?|girls?|boys?|grand(?:ma|mother|pa|father|parents|son|sons|daughter|daughters|kids?|child|children|baby)|partner|spouse|parents?|sister|brother|aunt|uncle|cousin|roommate';
const QE_PERSON_SAID = new RegExp(
  `\\byour (?:(?:oldest|youngest|older|younger|little|elderly|newborn|teenage|own) )*(?:${QE_RELATION})\\b`,
  'gi'
);
const QE_ROOM_SAID =
  /\b(?:your|the|that|this) (?:(?:upstairs|downstairs|back|front|main|master|primary|guest|spare|north|south|east|west|corner|home) )*(?:bedroom|office|living room|family room|dining room|bonus room|play ?room|game room|laundry room|kitchen|den|nursery|basement|attic|loft|garage|bathroom|sun ?room|hallway)\b/gi;
const QE_WRITTEN_SLOTS = ['quote', 'person', 'room'];
/* What a blank is called on screen, and what it could sound like. */
const QE_SLOT_LABEL = { quote: 'their words', person: 'the person they named', room: 'the room they named' };
const QE_SLOT_EXAMPLE = { quote: '"it never cools down"', person: 'your mom', room: 'the bedroom' };

const qePlain = t =>
  String(t || '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
const qeWordList = t =>
  qePlain(t)
    .toLowerCase()
    .match(/[a-z']+/g) || [];
/** The question with example words in its blanks. */
const qeExampleFill = text =>
  String(text || '')
    .replace(/["“]\{\{quote\}\}([,.]?)["”]/g, '{{quote}}$1')
    .replace(/\{\{(quote|person|room)\}\}/g, (m, k) => QE_SLOT_EXAMPLE[k]);

/** Does the text repeat four words in a row the homeowner said? Words that say nothing ("what does that look") don't count. */
function qeRepeats(text, heard) {
  const small = new Set([...QE_MIRROR_WEAK, ...'what how when where who which look like feel going would'.split(' ')]);
  const said = (heard || []).map(h => ` ${qeWordList(h).join(' ')} `);
  return text.split(/\{\{\w+\}\}/).some(part => {
    const w = qeWordList(part);
    return w.some((_, i) => {
      const four = w.slice(i, i + 4);
      return four.length === 4 && four.some(x => !small.has(x)) && said.some(h => h.includes(` ${four.join(' ')} `));
    });
  });
}
/** Is this clean copy safe to keep? {ok, reason}. x: {text, stage, rung}. heard: what the homeowner said, as lines.
    Run on the phone and again on the server. */
function qeWrittenOk(x, heard) {
  const no = reason => ({ ok: false, reason });
  const text = qePlain(x && x.text);
  const slots = (text.match(/\{\{\w+\}\}/g) || []).map(m => m.slice(2, -2));
  if (slots.some(k => !QE_WRITTEN_SLOTS.includes(k)) || new Set(slots).size !== slots.length || slots.length > 2)
    return no('blanks');
  const rest = text.replace(/\{\{\w+\}\}('s)?/g, ' _ ').trim();
  if (/[^A-Za-z' _.,?;:-]/.test(rest)) return no('a number or a sign');
  // a capital letter in the middle of a sentence is a name; so is one word and a comma at the start ("Will, how…")
  if (/[^.?\s]\s+(?!I\b|I')[A-Z]/.test(rest)) return no('a name');
  if (/(^|[.?]\s+)(?!(so|okay|and|then)\b)[a-z']+,/i.test(rest)) return no('a name');
  const odd = qeWordList(rest).find(w => !QE_EVERYDAY.has(w));
  if (odd) return no('a word that is not on the everyday list');
  if (qePainful(text)) return no('a painful subject');
  if (qeRepeats(text, heard)) return no("the homeowner's own words");
  const c = qeLibCheck({ set: 'discovery', stage: x.stage, rung: x.rung, topic: 'any', track: 'sales', text });
  return c.ok ? { ok: true } : no(c.reason);
}
/** The question with every customer detail swapped for a blank, or null when that can't be done. */
function qeCleanWritten(x, heard) {
  const said = qePlain(x.text);
  if (qePainful(said) || (heard || []).slice(-1).some(qePainful)) return null;
  const text = said
    .replace(/"[^"]*?([,.]?)"/g, '{{quote}}$1')
    .replace(QE_PERSON_SAID, '{{person}}')
    .replace(QE_ROOM_SAID, '{{room}}');
  return qeWrittenOk(Object.assign({}, x, { text }), heard).ok ? text : null;
}
/** "How is your kids sleeping": does a question written about one person fit the person named here? */
function qePersonFits(text, your) {
  const many = /\b(kids|children|babies|in-laws|\w+[^s]s)$/i.test(your);
  const one = /\b(is|does|has|was|isn't|doesn't) \{\{person\}\}|\{\{person\}\}('s|’s| is| does| has| was)\b/i.test(
    text
  );
  const more = /\b(are|do|have|were|aren't|don't) \{\{person\}\}|\{\{person\}\} (are|do|have|were)\b/i.test(text);
  return many ? !one : !more;
}

/* ---- counting ---- */
/** The job an AI question does: the one of the coach's question it replaces. rules: that suggestion; x: what the AI
    said about its own ({rung, topic}). */
function qeWrittenJob(rules, x) {
  const must = rules.must && x.topic === rules.topic ? rules.topic : null; // about something else: the must-ask is still open
  const ladder = rules.stage === 'ladder';
  return {
    stage: rules.stage,
    rung: rules.must ? null : x.rung || null,
    topic: ladder || must ? rules.topic : x.topic || rules.topic, // the ladder it climbs, whatever the AI calls it
    must,
  };
}
/** Put an AI question on the card in place of the coach's own. x: {question, rung, topic, why, alternates, id}. */
function qeSuggestWritten(s, rules, x) {
  const job = qeWrittenJob(rules, x);
  const sug = Object.assign({}, rules, {
    question: x.question,
    rung: job.rung,
    topic: job.topic,
    why: x.why || rules.why,
    alternates: (x.alternates || []).length ? x.alternates : rules.alternates,
    source: 'ai',
    id: x.id,
  });
  const texts = [x.question].concat((x.alternates || []).map(a => a.text));
  s.lastSuggestion = { id: x.id, text: x.question, ai: Object.assign({ texts }, job) };
  return sug;
}
/** The AI question (or its other wording) the rep just asked, or null. */
function qeWrittenAsked(s, text) {
  const ai = s.lastSuggestion && s.lastSuggestion.ai;
  const said = ai && ai.texts.find(t => qeSim(text, t, /"/.test(t)) >= 0.6);
  return said ? Object.assign({}, ai, { text: said }) : null;
}
/** Keep a clean copy for the company to review. Returns its place in s.written, or null. The AI's wording is kept,
    not what the rep said, which could hold a name. */
function qeKeepWritten(s, ai) {
  if (!s.expert || s.expert.key !== 'discovery') return null;
  if (ai.stage !== 'outcome' && !(ai.stage === 'ladder' && ai.rung)) return null;
  const heard = s.quotes.map(q => q.text).concat((s.lastAnswer && s.lastAnswer.text) || []);
  const rung = ai.stage === 'ladder' ? ai.rung : null;
  const text = qeCleanWritten({ text: ai.text, stage: ai.stage, rung }, heard);
  if (!text || QE_EXPERT.concat(QE_CUSTOM.expert).some(q => qeSim(q.text, text, true) >= 0.9)) return null; // they have it
  s.written = s.written || [];
  const at = s.written.findIndex(w => w.text === text);
  if (at >= 0) return at;
  if (s.written.length >= 12) return null;
  s.written.push({ text, stage: ai.stage, rung, answered: false, opened: false });
  return s.written.length - 1;
}
/** The homeowner answered: did the question open them up? */
function qeWrittenAnswer(s, opened) {
  const w = s.lastRep && s.written && s.written[s.lastRep.written];
  if (!w) return;
  w.answered = true;
  w.opened = w.opened || opened;
}

/* ---- for the review list ---- */
const QE_ABOUT = [
  ['dust', /\bdust|\bfilters?\b/i],
  ['noise', /\bnois|\bloud|\bquiet\b|\bsounds?\b/i],
  ['bills', /\bbills?\b/i],
  ['comfort', /\b(hot|cold|warm|cool|heat|humid|stuffy)|comfortable|\brooms?\b/i],
];
/** The subject of a ladder question, so "how hot does it get" is not asked about dust: a topic, or 'any'. */
function qeWrittenTopic(x) {
  if (x.stage !== 'ladder') return 'general';
  return (QE_ABOUT.find(([, re]) => re.test(x.text)) || ['any'])[0];
}
/** The question for the same spot that is most like this one, from the template and the company's own. */
function qeClosest(x) {
  const own = QE_CUSTOM.expert.concat(QE_EXPERT.filter(q => q.set === 'discovery' && q.type === 'open'));
  const spot = own.filter(q => q.stage === x.stage && (q.rung || null) === (x.rung || null) && q.text !== x.text);
  const like = q =>
    qeSim(q.text, x.text, true) +
    QE_WRITTEN_SLOTS.filter(k => [q, x].every(y => y.text.includes(`{{${k}}}`))).length / 4;
  const near = spot.map(q => [q, like(q)]).sort((a, b) => b[1] - a[1]);
  return near.length ? near[0][0] : null;
}
/* @server-rules:end questions-written */
