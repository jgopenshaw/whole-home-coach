// The Question Engine (field-app/js/questions.js), replayed against real role-play lines.
//  - signals and quotes from homeowner answers
//  - rep habit flags (stacked, trailing or, closed, leading, move-on, telling, skipped rung)
//  - the next question: digs on "fine", climbs the ladder on a door, bridges to must-asks, then outcome and recap
//  - the buyer type changes the questions (wording, length, permission, how far ladders climb), never the rules
//  - every suggested question passes the six rules; every quote is the homeowner's words
// Run: node tests/questions-unit.mjs
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
const root = resolve(new URL('..', import.meta.url).pathname);
const ctx = { window: {}, console };
vm.createContext(ctx);
// the engine's files, in the order the apps load them (index.html)
const FILES = [
  'questions-library.js',
  'questions-company.js',
  'questions-discovery.js',
  'questions-practice.js',
  'questions-expert.js',
  'questions-visit.js',
  'questions-written.js',
  'questions.js',
];
for (const f of FILES) vm.runInContext(readFileSync(join(root, 'field-app/js', f), 'utf8'), ctx, { filename: f });
const Q = ctx.window.Questions;
const fails = [];
let n = 0;
const ok = (name, c, d) => {
  n++;
  if (!c) {
    console.log('FAIL ' + name + (d !== undefined ? ' ' + JSON.stringify(d) : ''));
    fails.push(name);
  }
};
const run = (lines, opts) => {
  const s = Q.newState(Object.assign({ track: 'sales', month: 12 }, opts));
  for (const l of lines) Q.update(s, l);
  return s;
};
const R = t => ({ sp: 'R', text: t }),
  H = t => ({ sp: 'H', text: t });
const flagsOf = s => ((s.lastRep && s.lastRep.flags) || []).map(f => f.type);

// ---- the shared copies are identical
for (const f of FILES)
  ok(
    'field and console copies are identical: ' + f,
    readFileSync(join(root, 'field-app/js', f), 'utf8') === readFileSync(join(root, 'leader-console/js', f), 'utf8')
  );
// both apps load the engine's files in the same order
for (const app of ['field-app', 'leader-console']) {
  const html = readFileSync(join(root, app, 'index.html'), 'utf8');
  const at = FILES.map(f => html.indexOf(`<script src="js/${f}">`));
  ok(
    app + ' loads the engine files in order',
    at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])),
    at
  );
}

// ---- the library itself passes the rules
for (const q of Q.QE_LIBRARY) {
  if (/\{(quote|person|number)\}/.test(q.text)) continue;
  const c = Q.checkQuestion(q.text.replace('{season}', 'this past summer'), {
    stage: q.stage === 'qualify' ? 'qualify' : q.stage,
    track: q.track === 'tech' ? 'tech' : 'sales',
  });
  ok(
    'library passes the rules: ' + q.id,
    c.ok,
    c.flags.map(f => f.type)
  );
}
const ids = Q.QE_LIBRARY.map(q => q.id);
ok('library ids are unique', new Set(ids).size === ids.length);
for (const k in Q.QE_MUSTASKS)
  for (const b in Q.QE_MUSTASKS[k]) {
    const c = Q.checkQuestion(Q.QE_MUSTASKS[k][b].replace('{season}', 'this past summer'), {
      stage: 'uncover',
      buyer: b === 'any' ? 'neutral' : b,
    });
    ok(
      `must-ask passes the rules: ${k}/${b}`,
      c.ok,
      c.flags.map(f => f.type)
    );
  }

// ---- signals
let a = Q.tagAnswer('It was fine. It still runs, so no complaints really.');
ok('"fine" is a surface answer', a.signals.includes('surface'), a.signals);
a = Q.tagAnswer(
  'Oh, yeah, actually. A capacitor two summers ago, and then something with the fan motor last year. I think it was about $900 between the two.'
);
ok('$900 is a number', a.signals.includes('number') && a.numbers.some(x => x.raw.includes('$900')), a);
a = Q.tagAnswer("Well... my mom lives with us. She's 82, and the heat really gets to her.");
ok('mom is a person', a.signals.includes('person') && a.people[0].toLowerCase() === 'my mom', a);
a = Q.tagAnswer("A lot, honestly. I dust on Saturday and by Wednesday there's a gray film on the TV stand.");
ok(
  '"film" is a vivid word, quoted word for word',
  a.signals.includes('vivid_word') && a.quotes.length && a.quotes.every(q => a.text.includes(q)),
  a
);
a = Q.tagAnswer("It's an old one, but it got us through. I figure I'll just run it till it dies.");
ok('run it till it dies = plan to wait', a.signals.includes('wait_plan'), a.signals);
a = Q.tagAnswer("It worked. Look, I just bought the tune-up deal. I'm not looking to buy anything today.");
ok('skeptic', a.signals.includes('skeptic'), a.signals);
a = Q.tagAnswer("Ugh, probably the same, or worse. I guess we'd need to actually look at it.");
ok('buying signal', a.signals.includes('buying_signal'), a.signals);
a = Q.tagAnswer("That's more than I was expecting.");
ok('price objection', a.objection === 'price', a);
a = Q.tagAnswer('A couple of years, maybe. About the time the noise started, now that I think about it.');
ok('self link', a.signals.includes('self_link'), a.signals);

// ---- rep habits
let s = run([
  R('How did the system treat you this past summer?'),
  H('Pretty good, I think. It seemed to run nonstop in July.'),
  R('Is it running more than it used to, or?'),
]);
ok('trailing "or" is flagged', flagsOf(s).includes('trailing_or'), flagsOf(s));
s = run([
  R('How do you feel about your summer power bills?'),
  H('July was close to $450.'),
  R('Ooh, $400. Are you happy with that?'),
]);
ok('"are you happy with" is leading', flagsOf(s).includes('leading'), flagsOf(s));
s = run([
  R('Where in the home is it uncomfortable?'),
  H('A couple of years now. My wife complains about the dust.'),
  R('Got it.'),
]);
ok('"Got it." after a door is a move-on', flagsOf(s).includes('move_on'), flagsOf(s));
s = run([
  R('How did your system treat you last summer?'),
  H('Ah, it was fine. It still runs, so no complaints really.'),
  R('Oh, good. Did anybody wake up with allergies or stuffy in the mornings?'),
]);
ok('"Oh, good" then a new topic after "fine" is a move-on', flagsOf(s).includes('move_on'), flagsOf(s));
ok('"Did anybody…" is closed', flagsOf(s).includes('closed'), flagsOf(s));
s = run([R('Okay, got it. Have you noticed any dust building up in the house?')]);
ok('"Have you noticed any dust" is closed', flagsOf(s).includes('closed'), flagsOf(s));
s = run([R('How did the summer how did the system work this summer? How did it treat you this summer, last summer?')]);
ok('stacked question is flagged', flagsOf(s).includes('stacked'), flagsOf(s));
s = run([R('Sure. We find most catastrophic failures start off as those small little problems that go unsolved.')]);
ok('telling is flagged', flagsOf(s).includes('telling'), flagsOf(s));
s = run([
  R('How did your system treat you last summer?'),
  H('It runs and runs and the house still sits around 80.'),
  R('If nothing changes, what does next summer look like?'),
]);
ok('jumping from facts to future skips a rung', flagsOf(s).includes('skipped_rung'), flagsOf(s));
s = run([R('How do you feel about your summer power bills?')]);
ok('a clean must-ask has no flags', flagsOf(s).length === 0, flagsOf(s));

// ---- the next question (neutral buyer)
s = run([
  R('How has the system been treating you this past summer?'),
  H('Ah, it was fine. It still runs, so no complaints really.'),
]);
let nx = Q.next(s);
ok(
  'after "fine" the engine digs, never agrees',
  nx &&
    nx.rung === 'facts' &&
    !/^oh,? good/i.test(nx.question) &&
    /worked on|wish it wasn|repairs|great/i.test(nx.question),
  nx
);
s = run([
  R('Have you had any repairs done to it over the last couple of years?'),
  H(
    'Oh, yeah, actually. A capacitor two summers ago, and then something with the fan motor last year. I think it was about $900 between the two.'
  ),
]);
nx = Q.next(s);
ok('after $900 in repairs the engine climbs (effect)', nx && nx.rung === 'effect', nx);
s = run([
  R("Who in the house has the hardest time when it's hot?"),
  H(
    "Well... my mom lives with us. She's 82, and the heat really gets to her. Last time it went out, she wasn't doing well at all."
  ),
]);
nx = Q.next(s);
ok(
  'after "my mom" the engine asks about her (effect)',
  nx && nx.rung === 'effect' && /your mom/i.test(nx.question),
  nx
);
s = run([
  R('Where in the home is it uncomfortable?'),
  H(
    "Oh, a few years now. It's mostly my daughter's room. By late afternoon it's probably five or six degrees warmer than downstairs."
  ),
  R('How does that affect your daughter?'),
  H("She hates it. She ends up sleeping on the couch half the summer, and she can't study up there after school."),
]);
nx = Q.next(s);
ok('after the effect rung the engine asks the future rung', nx && nx.rung === 'future', nx);
ok(
  'the future question names her daughter or next summer',
  nx && /daughter|next summer|next year|july/i.test(nx.question),
  nx
);
// all must-asks and a full ladder -> outcome, then the recap in their words
s = run([
  R('How has the system been treating you this past summer?'),
  H('It was fine.'),
  R('Where in the home is it uncomfortable?'),
  H("My daughter's room is like an oven by five o'clock."),
  R('How does that affect your daughter?'),
  H('She hates it. She sleeps on the couch half the summer.'),
  R('If nothing changes, what does next summer look like?'),
  H('Same thing, probably worse. She has exams next year.'),
  R('How much dust do you notice building up between cleanings?'),
  H('Not too bad, honestly.'),
  R('How do you feel about your summer power bills?'),
  H("They're high, but it's Arizona."),
  R("Who in the house has the hardest time when it's hot?"),
  H('Just us four, the kids mostly.'),
]);
for (const k of ['system', 'comfort', 'dust', 'bills', 'household'])
  ok('must-ask marked asked: ' + k, s.topics[k] && s.topics[k].asked, s.topics[k]);
nx = Q.next(s);
ok('discovery covered -> outcome or recap', nx && ['outcome', 'summary', 'ladder'].includes(nx.stage), nx);
const sm = Q.summary(s);
ok('recap uses their words', /oven|couch/.test(sm.text) && /Did I get that right\?$/.test(sm.text), sm);
// bridge to the next must-ask when nothing is open
s = run([R('How has the system been treating you this past summer?'), H('Not too bad.')]);
s.lastAnswer = null;
nx = Q.next(s);
ok('with nothing open, the next unasked must-ask comes', nx && nx.must && nx.topic !== 'system', nx);
// objections and pushback
s = run([R('How does that sound so far?'), H("That's more than I was expecting.")]);
nx = Q.next(s);
ok('price objection -> a price question, not a rebuttal', nx && nx.stage === 'objection' && nx.topic === 'price', nx);
s = run([
  R('How has the system been treating you this past summer?'),
  H("It's an old one, but it got us through. I figure I'll just run it till it dies."),
]);
nx = Q.next(s);
ok(
  'plan to wait -> what is the plan if it goes out',
  nx && nx.topic === 'wait' && /plan|hardest/i.test(nx.question),
  nx
);
s = run(
  [
    R('How did the system work for you last summer?'),
    H("It worked. Look, I just bought the tune-up deal. I'm not looking to buy anything today."),
  ],
  { track: 'tech' }
);
nx = Q.next(s);
ok('skeptic -> take the pressure off', nx && nx.topic === 'skeptic', nx);
s = run([
  R('If nothing changes, what does next summer look like?'),
  H("Ugh, probably the same, or worse. My daughter's room is an oven. I guess we'd need to actually look at it."),
]);
nx = Q.next(s);
ok('buying signal -> stop digging (summary stage)', nx && nx.stage === 'summary', nx);

// ---- buyer types change the questions, never the rules
const comfortAns = [
  R('Where in the home is it uncomfortable?'),
  H(
    "The back bedroom, our office. By three o'clock it's stuffy, maybe four or five degrees warmer than the rest of the house."
  ),
];
const by = {};
for (const b of ['neutral', 'driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged']) {
  const st = run(comfortAns, { buyer: b });
  by[b] = Q.next(st);
  ok(`${b}: a question comes`, !!by[b], by[b]);
  if (by[b]) {
    ok(`${b}: it passes the rules`, Q.checkQuestion(by[b].question, st).ok, Q.checkQuestion(by[b].question, st).flags);
    ok(`${b}: it says how to ask this buyer`, by[b].buyer === b && !!by[b].how, by[b]);
  }
}
const words = t => t.split(/\s+/).length;
ok('driver: short (12 words or fewer)', by.driver && words(by.driver.question) <= 12, by.driver);
ok(
  'analytical: numbers or facts',
  by.analytical && /how (many|long|often|warm)|degrees|how much|cost/i.test(by.analytical.question),
  by.analytical
);
ok(
  'driver and socializer get different wordings',
  by.driver && by.socializer && by.driver.question !== by.socializer.question,
  [by.driver, by.socializer]
);
// must-ask wording follows the buyer
const blank = b => {
  const st = Q.newState({ track: 'sales', month: 12, buyer: b });
  st.permissionAsked = true;
  return Q.next(st);
};
ok(
  'driver must-ask is the driver wording',
  blank('driver').question === 'How did the system hold up this past summer?',
  blank('driver')
);
ok(
  'analytical must-ask is the analytical wording',
  blank('analytical').question === 'How has the system performed this past summer?',
  blank('analytical')
);
ok(
  '"this summer" in July',
  Q.next(Q.newState({ month: 7 })).question.includes('this summer') &&
    !Q.next(Q.newState({ month: 7 })).question.includes('past')
);
// relater and disengaged: permission first
ok(
  'relater: permission first',
  Q.next(Q.newState({ buyer: 'Step by step' })).id === 'permission',
  Q.next(Q.newState({ buyer: 'Step by step' }))
);
ok('disengaged: permission first', Q.next(Q.newState({ buyer: 'Disengaged buyer' })).id === 'permission');
ok('driver: no permission step', Q.next(Q.newState({ buyer: 'Get to the point' })).id !== 'permission');
// buyer set from the visit data, and changed mid-visit
let st = Q.newState({ buyer: { f_bstyle: 'Show the work' } });
ok('buyer from visit data', st.buyer === 'analytical', st.buyer);
Q.setBuyer(st, 'Paint the picture');
ok('buyer changes mid-visit', st.buyer === 'socializer', st.buyer);
ok('unknown buyer -> neutral', Q.newState({ buyer: 'Wizard' }).buyer === 'neutral');
// ready buyer: fewer must-asks
ok('ready buyer: dust is not a must-ask', !Q.QE_BUYERS.ready.must.includes('dust'));
// disengaged: no future-cost push on a topic they did not open as a worry
st = run(
  [
    R('How did the system do this past summer?'),
    H('The office runs warm, maybe four degrees.'),
    R('How long has that been going on?'),
    H('A couple of years.'),
    R('How is that affecting you?'),
    H('It is annoying.'),
  ],
  { buyer: 'disengaged' }
);
nx = Q.next(st);
ok('disengaged: no future push unless they opened it', !nx || nx.rung !== 'future', nx);
// the person question beats any other for every buyer
for (const b of ['driver', 'analytical', 'relater']) {
  const t = run(
    [
      R("Who in the house has the hardest time when it's hot?"),
      H("My mom lives with us. She's 82 and the heat really gets to her."),
    ],
    { buyer: b }
  );
  const x = Q.next(t);
  ok(`${b}: after "my mom" the question is about her`, x && /your mom/i.test(x.question), x);
}

// ---- stages and tracks
st = Q.newState({ track: 'tech', stage: 'qualify' });
ok('no qualify questions on the tech track', Q.next(st) === null);
ok(
  'budget question flagged outside qualify',
  !Q.checkQuestion('What budget did you have in mind?', { stage: 'uncover', track: 'sales' }).ok
);
ok(
  'budget question flagged on tech track',
  !Q.checkQuestion('What budget did you have in mind?', { stage: 'qualify', track: 'tech' }).ok
);
st = Q.newState({ stage: 'inspect' });
nx = Q.next(st);
ok('inspect stage -> show and ask', nx && nx.stage === 'inspect', nx);
st = Q.newState({ track: 'tech', stage: 'turnover' });
nx = Q.next(st);
ok('tech turnover stage', nx && nx.stage === 'turnover', nx);

// ---- every suggestion in a long run passes the rules and never repeats
st = Q.newState({ track: 'sales', month: 12, buyer: 'relater' });
const seen = new Set();
const answers = [
  'Sure.',
  'It was fine.',
  "Mostly my daughter's room, it's like an oven.",
  'A few years now.',
  'She hates it, she sleeps on the couch.',
  'Same thing, probably worse.',
  'Honestly, a film on everything by Wednesday.',
  'A couple of years.',
  'My husband sneezes every morning.',
  'More of the same.',
  'July was $400.',
  'It keeps going up.',
  'Just us.',
  'Comfort, for sure.',
];
for (const ans of answers) {
  const x = Q.next(st);
  if (!x) break;
  ok(
    'suggestion passes the rules: ' + x.question,
    Q.checkQuestion(x.question, st).ok || x.stage === 'summary',
    Q.checkQuestion(x.question, st).flags
  );
  ok('no repeats: ' + x.question, !seen.has(x.question));
  seen.add(x.question);
  Q.update(st, R(x.question));
  Q.update(st, H(ans));
}
for (const q of st.quotes)
  ok(
    'quote is their words: ' + q.text,
    answers.some(t => t.includes(q.text)),
    q
  );

// ---- practice: scenario cards, the scripted homeowner and the practice score
const S = Q.QE_SCENARIOS;
ok('six scenario cards', Object.keys(S).join('') === 'ABCDEF');
for (const k in S) {
  const c = S[k];
  ok(
    `card ${k}: a buyer type, a brief and a hidden fact`,
    Q.QE_BUYERS[c.buyer] && c.brief && c.hidden.fact && c.hidden.say && typeof c.hidden.re.test === 'function',
    c
  );
  for (const t in c.script)
    ok(
      `card ${k}/${t}: short, facts, effect and future answers`,
      ['s', 'f', 'e', 'u'].every(r => typeof c.script[t][r] === 'string' && c.script[t][r]),
      c.script[t]
    );
}
const practice = (card, buyer) => {
  const s = Q.newState({ track: 'sales', month: 12, buyer: buyer || S[card].buyer });
  s.practice = { card, mood: S[card].mood, hidden: false };
  return s;
};
const say = (s, q) => {
  Q.update(s, R(q));
  const r = Q.scriptAnswer(s.practice.card, q, s);
  s.practice.mood = r.mood;
  if (r.revealed_hidden) s.practice.hidden = true;
  Q.update(s, H(r.answer));
  return r;
};
st = practice('A');
let r1 = say(st, 'Did it have any problems?');
ok(
  'scripted: a closed question gets the short answer',
  r1.answer === S.A.script.system.s || r1.answer.split(' ').length <= 8,
  r1
);
ok('scripted: a closed question never finds the hidden fact', !r1.revealed_hidden);
r1 = say(st, 'What repairs have you had in the last couple of years?');
ok('scripted: the right open question finds the hidden fact', r1.revealed_hidden && /\$900/.test(r1.answer), r1);
r1 = say(st, 'What repairs have you had in the last couple of years?');
ok('scripted: the hidden fact comes out once', !r1.revealed_hidden, r1);
st = practice('F');
r1 = say(st, 'How did the system hold up this past summer?');
ok('scripted: a guarded homeowner starts short', r1.answer === S.F.script.system.s, r1);
r1 = say(st, 'How did the summer go? How has the system been running?');
ok('scripted: a stacked question gets an answer to the last part only', r1.answer && !/mom/i.test(r1.answer), r1);
r1 = say(st, 'We find most failures start as small problems.');
ok('scripted: a statement gets a short "Okay"', /^(Okay|Mm-hm)\.$/.test(r1.answer), r1);
r1 = say(st, "Who in the house has the hardest time when it's hot?");
ok(
  'scripted: card F hides the mom until asked who lives there',
  r1.revealed_hidden && /my mom lives with us/i.test(r1.answer),
  r1
);
r1 = say(st, 'What happened with your mom last time?');
ok('scripted: the effect rung gets feelings and people', /urgent care/.test(r1.answer), r1);
r1 = say(st, 'If nothing changes, what does next summer look like?');
ok('scripted: the future rung gets their worry', /before it breaks/.test(r1.answer), r1);
let sc = Q.practiceScore(st);
ok(
  'practice score adds up to its lines and stays within 100',
  sc.total === sc.lines.reduce((t, l) => t + l.pts, 0) &&
    sc.total <= 100 &&
    sc.lines.map(l => l.max).reduce((a, b) => a + b) === 100,
  sc
);
ok('practice score: hidden fact found = 10', sc.lines.find(l => l.key === 'hidden').pts === 10 && sc.hidden);
ok(
  'practice score: the statement and the stacked question are habits',
  sc.habits.some(h => h.type === 'telling') && sc.habits.some(h => h.type === 'stacked'),
  sc.habits
);
ok('practice score: a statement is not counted as a question', sc.questions === 5, sc.questions);
st = practice('E');
ok(
  'practice must-asks follow the buyer (Ready: 3)',
  /of 3 asked/.test(Q.practiceScore(st).lines[0].why),
  Q.practiceScore(st).lines[0]
);
st = practice('B', 'analytical');
ok('any card can be practiced as any buyer type', st.buyer === 'analytical');
ok(
  'findsHidden matches the card rule',
  Q.findsHidden('F', 'Who lives here with you?') && !Q.findsHidden('F', 'How are your bills?')
);
// a perfect-ish run on card D scores high
st = practice('D');
for (const q of [
  'How has the system been treating you this past summer?',
  'How much dust do you notice building up between cleanings?',
  'How long has that been going on?',
  'Who has it hardest when that happens?',
  'If nothing changes, what does next summer look like?',
  'Where in the home is it uncomfortable?',
  'How do you feel about your summer power bills?',
  'How does everyone in the house handle the heat?',
])
  say(st, q);
sc = Q.practiceScore(st);
ok('a clean run on card D scores 85 or more', sc.total >= 85, sc);
// ---- upgrade 28: tapped answers (no audio), the recap stage, cards that keep their hidden fact
st = Q.newState({ track: 'sales', month: 12 });
Q.update(st, R('Where in the home is it uncomfortable?'));
Q.update(st, { tag: { topic: 'comfort', signals: ['vivid_word'] } });
ok(
  'a tapped answer counts as an answer on its topic',
  st.lastAnswer && st.lastAnswer.topic === 'comfort' && st.topics.comfort.pain >= 1,
  st.lastAnswer
);
ok('nothing is quoted from a tap', st.quotes.length === 0);
nx = Q.next(st);
ok('after a tapped strong answer the engine climbs', nx && ['facts', 'effect'].includes(nx.rung), nx);
st = Q.newState({ track: 'sales', month: 12 });
Q.update(st, { tag: { topic: 'system', signals: ['wait_plan'] } });
nx = Q.next(st);
ok('a tapped "wants to wait" -> the plan question', nx && nx.topic === 'wait', nx);
st = run([
  R('Where in the home is it uncomfortable?'),
  H("My daughter's room is like an oven by five o'clock."),
  R('How do you feel about your summer power bills?'),
  H('July was $400 and I hate it.'),
]);
st.stage = 'summary';
nx = Q.next(st);
ok('summary stage: the recap in their words first', nx && nx.id === 'summary.recap' && /oven/.test(nx.question), nx);
Q.update(st, R(nx.question));
Q.update(st, H('Yes, that is right.'));
nx = Q.next(st);
ok('summary stage: then what matters most', nx && /matters most/.test(nx.question), nx);
st = Q.newState({ month: 12, stage: 'outcome' });
nx = Q.next(st);
ok('outcome stage: an outcome question', nx && nx.stage === 'outcome', nx);
// card F keeps the mom hidden until the right question; card C keeps the rattle in the noise answers
for (const t in S.F.script)
  if (t !== 'household')
    for (const r of ['s', 'f', 'e', 'u'])
      ok(`card F ${t}/${r} does not mention Mom`, !/\bmom\b|mother/i.test(S.F.script[t][r]), S.F.script[t][r]);
for (const t in S.C.script)
  if (t !== 'noise')
    for (const r of ['s', 'f', 'e', 'u'])
      ok(`card C ${t}/${r} does not mention the rattle`, !/rattl/i.test(S.C.script[t][r]), S.C.script[t][r]);
// ---- presenting with their words and the upfront agreement
const visit = buyer => {
  const v = Q.newState({ track: 'sales', month: 12, buyer });
  v.stage = 'frame';
  Q.update(v, R('Before I look at anything, what had you reach out to us?'));
  Q.update(v, H('The upstairs is miserable and the bills are crazy.'));
  return v;
};
st = visit('Step by step');
nx = Q.next(st);
ok(
  'opening: the upfront agreement once they have said why they called',
  /right company, the right solution and a fair price/.test(nx.question) && st.contract === null,
  nx
);
Q.update(st, R(nx.question));
ok('the agreement is marked asked', st.contract === 'asked');
Q.update(st, H('No, that sounds fair.'));
ok('a yes is recorded as agreed', st.contract === 'agreed');
ok(
  'a short yes to the agreement is not a surface answer to dig into',
  !st.lastAnswer.signals.includes('surface'),
  st.lastAnswer.signals
);
let st2 = visit('');
Q.update(st2, R(Q.next(st2).question));
Q.update(st2, H('Well, I would want to see the price first.'));
ok('a concern leaves the agreement open', st2.contract === 'open', st2.contract);
st.stage = 'uncover';
for (const [r, h] of [
  ['Where in the home is it uncomfortable?', "My daughter's room is like an oven by five o'clock."],
  ['How does that affect your daughter?', 'She sleeps on the couch half the summer.'],
  ['How do you feel about your summer power bills?', 'July was $420 and I hate it.'],
]) {
  Q.update(st, R(r));
  Q.update(st, H(h));
}
st.stage = 'summary';
nx = Q.next(st);
ok('recap first', nx.id === 'summary.recap', nx);
Q.update(st, R(nx.question));
Q.update(st, H('Yes.'));
nx = Q.next(st);
ok('then their #1 priority', /matters most/.test(nx.question), nx);
Q.update(st, R(nx.question));
Q.update(st, H('Yes.'));
ok('a bare "yes" is not a priority', st.priority === null && st.awaitPriority === true, st.priority);
Q.update(st, H('My daughter being able to sleep in her own room.'));
ok(
  'the priority is kept in their words, on the pain it belongs to',
  st.priority &&
    st.priority.text === 'My daughter being able to sleep in her own room' &&
    st.priority.topic === 'comfort',
  st.priority
);
const br = Q.brief(st);
ok(
  'brief: the #1 priority first, then pains in their words, with who it affects',
  br.pains[0].top &&
    br.pains[0].topic === 'comfort' &&
    br.pains[0].person === 'your daughter' &&
    br.pains.some(p => p.topic === 'bills' && /\$420/.test(p.quote)) &&
    br.contract === 'agreed',
  br
);
const present = b => {
  const v = JSON.parse(JSON.stringify(st));
  Q.setBuyer(v, b);
  v.stage = 'present';
  return Q.next(v);
};
ok(
  'present (Step by step): their priority, about the person, in their words',
  /^You said "My daughter being able to sleep in her own room"\. How would this be for your daughter\?$/.test(
    present('Step by step').question
  ),
  present('Step by step')
);
ok(
  'present (Get to the point): short, in their words',
  /^Does this fix "My daughter being able to sleep in her own room"\?$/.test(present('Get to the point').question),
  present('Get to the point')
);
ok(
  'present (Show the work): how the option handles it',
  /How does this option handle that\?$/.test(present('Show the work').question),
  present('Show the work')
);
ok(
  'present: the other pains are the alternates, in their words',
  present('Step by step').alternates.some(a => /\$420/.test(a.text)),
  present('Step by step').alternates
);
st.stage = 'present';
const seenP = [];
for (let i = 0; i < 4; i++) {
  const x = Q.next(st);
  if (!x) break;
  seenP.push(x.question);
  Q.update(st, R(x.question));
  Q.update(st, H('That would help a lot.'));
}
ok(
  'present: every pain checked once, then which option fits their priority',
  seenP.some(t => /\$420/.test(t)) &&
    seenP.some(t =>
      /^Which of these takes care of "My daughter being able to sleep in her own room" best\?$/.test(t)
    ) &&
    new Set(seenP).size === seenP.length,
  seenP
);
for (const t of seenP)
  ok('present question passes the rules: ' + t, Q.checkQuestion(t, st).ok, Q.checkQuestion(t, st).flags);
st.stage = 'commit';
const seenC = [];
for (let i = 0; i < 3; i++) {
  const x = Q.next(st);
  seenC.push([x.question, x.why]);
  Q.update(st, R(x.question));
  Q.update(st, H('Yes.'));
}
ok(
  'close: back to the agreement, one part at a time, with their priority',
  /right company/.test(seenC[0][0]) &&
    seenC[1][0] === 'Does this solution take care of "My daughter being able to sleep in her own room"?' &&
    /fair for what it solves/.test(seenC[2][0]),
  seenC
);
ok(
  'close: says it is going back to what they agreed',
  seenC.every(([, w]) => /^Back to what you agreed up front: (right company|right solution|fair price)$/.test(w)),
  seenC
);
ok(
  'think-it-over goes back to the three things',
  Q.QE_LIBRARY.some(
    q => q.stage === 'objection' && q.topic === 'think' && /company, the solution, or the price/.test(q.text)
  )
);
st = Q.newState({ track: 'tech', month: 12 });
st.stage = 'commit';
ok('no sales close questions on the tech track', !Q.next(st) || !/right company/.test(Q.next(st).question));

// ---- the company's library (upgrade 31) ----
{
  ok(
    'library: a good company question passes',
    Q.libCheck({
      stage: 'uncover',
      topic: 'comfort',
      rung: 'effect',
      track: 'both',
      text: 'What does a hot afternoon look like for {person}?',
    }).ok
  );
  const bad = [
    [
      { stage: 'uncover', topic: 'comfort', track: 'both', text: "Wouldn't you agree a new system is better?" },
      'leading',
    ],
    [{ stage: 'uncover', topic: 'comfort', track: 'both', text: 'Is it hot?' }, 'closed'],
    [{ stage: 'uncover', topic: 'comfort', track: 'both', text: 'How old is it and when was it serviced?' }, 'stacked'],
    [{ stage: 'frame', topic: 'general', track: 'sales', text: 'What budget did you have in mind?' }, 'budget_early'],
  ];
  for (const [x, rule] of bad) {
    const c = Q.libCheck(x);
    ok('library: turned away (' + rule + ')', !c.ok && c.rule === rule, c);
  }
  ok(
    'library: unknown stage, topic, slot or too long are turned away',
    !Q.libCheck({ stage: 'x', topic: 'general', track: 'both', text: 'What happened?' }).ok &&
      !Q.libCheck({ stage: 'frame', topic: 'weather', track: 'both', text: 'What happened?' }).ok &&
      !Q.libCheck({ stage: 'frame', topic: 'general', track: 'both', text: 'What about {pet}?' }).ok &&
      !Q.libCheck({ stage: 'frame', topic: 'general', track: 'both', text: 'What ' + 'x'.repeat(160) + '?' }).ok
  );
  const r = Q.applyLibrary({
    hidden: ['frame.general.-.s1', 'no.such.id'],
    added: [
      {
        id: 'co.1',
        stage: 'frame',
        topic: 'general',
        track: 'sales',
        text: 'What brought you to call us this week?',
        fit: ['driver', 'nope'],
      },
      { id: 'co.2', stage: 'frame', topic: 'general', track: 'sales', text: 'Do you like it?' },
    ],
  });
  ok(
    'library: keeps good questions, drops bad ones and unknown ids',
    r.hidden === 1 && r.added === 1 && r.rejected.length === 1,
    r
  );
  ok(
    'library: hidden questions are not suggested',
    !Q.library().some(q => q.id === 'frame.general.-.s1') &&
      Q.library().some(q => q.id === 'co.1' && q.company && q.fit.join() === 'driver')
  );
  let st = Q.newState({ track: 'sales', month: 12 });
  st.stage = 'frame';
  ok(
    'library: the company wording wins when it fits',
    Q.next(st).question === 'What brought you to call us this week?',
    Q.next(st)
  );
  st = Q.newState({ track: 'tech', month: 12 });
  st.stage = 'frame';
  ok(
    'library: a sales-only company question is not offered on a tech visit',
    Q.next(st).question !== 'What brought you to call us this week?'
  );
  Q.applyLibrary({});
  ok('library: an empty library is the built-in one', Q.library() === Q.QE_LIBRARY);
}

// ---- the discovery score (upgrade 32) ----
{
  const mk = rows =>
    rows.map(([sp, text], i) => ({ sp, text, at: '0:' + String(i * 5).padStart(2, '0'), ms: i * 5000 }));
  const good = Q.discoveryScore(
    mk([
      ['R', 'What had you reach out to us?'],
      ['H', 'The upstairs is like an oven by five and my daughter sleeps up there.'],
      ['R', 'How does that affect your daughter?'],
      ['H', "She can't sleep, she ends up on the couch most nights."],
      ['R', 'If nothing changes, what happens next summer?'],
      ['H', 'Honestly we would have to move her room.'],
      ['R', 'How much dust do you notice building up between cleanings?'],
      ['H', "A lot, there's a gray film on everything by Wednesday."],
      ['R', 'How do you feel about your summer power bills?'],
      ['H', 'They were $412 in August.'],
      ['R', 'How old is the system, roughly?'],
      ['H', 'About 15 years.'],
      ['R', 'So you mentioned your daughter and the bills. Of everything, what matters most to fix first?'],
      ['H', 'My daughter sleeping.'],
    ]),
    { track: 'sales', buyer: 'Step by step' }
  );
  const thin = Q.discoveryScore(
    mk([
      ['R', 'Is it working okay?'],
      ['H', "It's fine, the upstairs is kind of an oven at night."],
      ['R', 'Okay, do you want a new one or just a repair?'],
      ['H', 'Not sure.'],
      ['R', "I'll take a look at the unit and show you some options."],
    ]),
    { track: 'sales' }
  );
  ok(
    'discovery: parts add to 100',
    good.parts.reduce((t, p) => t + p.max, 0) === 100 && thin.parts.reduce((t, p) => t + p.max, 0) === 100
  );
  ok('discovery: a good conversation beats a thin one', good.total > thin.total + 25, [good.total, thin.total]);
  ok(
    'discovery: the thin call has a missed door with a dig, and closed questions',
    thin.missed.length === 1 && /\?$/.test(thin.missed[0].ask) && thin.habits.closed >= 1,
    thin
  );
  ok(
    'discovery: missed-door questions hold no quotes',
    [good, thin].every(d => d.missed.every(m => !/"/.test(m.ask || '')))
  );
  ok(
    'discovery: the best question is a deep one',
    good.best && /next summer|affect your daughter/.test(good.best.text),
    good.best
  );
  ok(
    'discovery: recap and #1 priority counted on sales',
    good.priority && good.parts.find(p => p.key === 'recap').pts >= 5
  );
  const tech = Q.discoveryScore(
    mk([
      ['T', 'What has the system been doing?'],
      ['H', 'Making a clunk at night.'],
    ]),
    { track: 'tech' }
  );
  ok(
    'discovery: tech has no recap part and still adds to 100',
    !tech.parts.some(p => p.key === 'recap') && tech.parts.reduce((t, p) => t + p.max, 0) === 100
  );
  ok(
    'discovery: an answer to the #1 priority question is not a missed door',
    !good.missed.some(m => m.ms === 13 * 5000)
  );
}

// ---- the questions to ask better next time (0.45.0) ----
{
  const run = (rows, track = 'sales') =>
    Q.discoveryScore(
      rows.map(([sp, text], i) => ({ sp, text, at: '0:' + String(i * 5).padStart(2, '0'), ms: i * 5000 })),
      { track }
    );
  const kinds = d => d.weak.map(w => w.kind).join();
  const words = id => Q.expertRow(id).text;
  const three = [
    ['R', 'How old is the system and when was it last serviced?'],
    ['H', 'Not sure.'],
    ['R', 'Okay. Do you have a lot of dust?'],
    ['H', 'No.'],
    ['R', 'Great. Are you happy with your power bills?'],
    ['H', 'Sure.'],
  ];
  let d = run(three);
  ok('weak: two at most; leading before closed before two at once', kinds(d) === 'leading,closed', d.weak);
  ok(
    'weak: only the question is kept, with the template question on the same subject',
    d.weak[0].text === 'Are you happy with your power bills?' &&
      words(d.weak[0].better) === 'How do you feel about your summer power bills?' &&
      words(d.weak[1].better) === 'How much dust do you notice building up between cleanings?' &&
      d.weak[0].ms === 20000,
    d.weak
  );
  d = run(three.slice(0, 2));
  ok(
    'weak: two at once',
    kinds(d) === 'stacked' && words(d.weak[0].better) === 'How old is the system, as far as you know?',
    d.weak
  );
  d = run([
    ['R', 'Do you have a lot of dust?'],
    ['H', 'No.'],
    ['R', 'Is it an older system?'],
    ['H', 'Yes.'],
  ]);
  ok('weak: the same habit is not shown twice', d.weak.length === 1, d.weak);
  const door = said =>
    run([
      ['R', 'Are you happy with your power bills?'],
      ['H', 'Sure.'],
      ['R', 'What has the system been doing?'],
      ['H', said],
      ['R', 'Got it. What color is the dust?'],
      ['H', 'Some.'],
    ]);
  d = door('The upstairs is like an oven every night.');
  ok(
    'weak: a missed opening comes first, with a question that goes deeper into it',
    kinds(d) === 'opening,leading' && d.weak[0].topic === 'comfort' && d.weak[0].better === 'x5.30',
    d.weak
  );
  ok(
    'weak: moving on is right when they mention health',
    kinds(door('The upstairs is like an oven and my mom has asthma.')) === 'leading'
  );
  ok('weak: a number is not an opening they missed', kinds(door('About 12 years, I think.')) === 'leading');
  d = run([
    ['R', 'Is your husband still in the hospital?'],
    ['H', 'Yes.'],
    ['R', 'Do you like it here?'],
    ['H', 'Yes.'],
  ]);
  ok(
    'weak: a painful question is never kept; no template question fits the other, so there is none',
    d.weak.length === 1 && d.weak[0].text === 'Do you like it here?' && d.weak[0].better === null,
    d.weak
  );
  ok('weak: technician visits keep none', run(three, 'tech').weak.length === 0);
  // every better question is open, needs no words from the visit, and passes the six rules
  const src = readFileSync(join(root, 'field-app/js/questions-discovery.js'), 'utf8');
  const ids = [...new Set(src.match(/x5\.\d+/g))];
  const st = Q.newState({ track: 'sales' });
  ok(
    'weak: every better question can be asked as it is',
    ids.length > 20 &&
      ids.every(id => {
        const r = Q.expertRow(id);
        return r && r.type === 'open' && !r.text.includes('{{') && Q.checkQuestion(r.text, st).ok;
      }),
    ids
  );
  ok(
    'weak: each rung has a deeper question',
    [null, 'facts', 'effect', 'future', 'fix'].map(Q.deeper).join() === 'x5.30,x5.30,x5.40,x5.50,x5.54'
  );
  // the template's own lines are not habits
  const flagged = Q.QE_EXPERT.filter(q => q.type !== 'label' && q.text.includes('?')).filter(q => {
    const r = run([
      ['R', q.text.replace(/\{\{\w+\}\}/g, 'the upstairs')],
      ['H', 'Yes.'],
    ]);
    return r.weak.length || r.habits.closed || r.habits.leading || r.open !== r.questions;
  });
  ok(
    'template lines are not marked as closed or leading, and count as open',
    flagged.length === 0,
    flagged.map(q => q.id)
  );
  d = run([
    ['R', 'Is this the one you want?'],
    ['H', 'Yes.'],
  ]);
  ok('…but a closed question that only looks like one still is', d.habits.closed === 1 && d.open === 0, d);
}

// ---- the learning loop (upgrade 33) ----
{
  const st0 = () => {
    const s = Q.newState({ track: 'sales', month: 12 });
    s.stage = 'frame';
    return s;
  };
  const before = Q.next(st0());
  const frame = Q.QE_LIBRARY.filter(
    q => q.stage === 'frame' && q.track !== 'tech' && q.id !== before.id && q.fit.length === 0 && !/\{/.test(q.text)
  );
  const other =
    Q.QE_LIBRARY.find(q => q.stage === 'frame' && q.track === 'sales' && q.id !== before.id && !q.fit.length) ||
    frame[0];
  const stats = {
    on: true,
    questions: {
      [before.id]: { n: 40, opened: 4 },
      [other.id]: { n: 40, opened: 36 },
      'situation.system.facts.1': { n: 40, opened: 16 },
    },
  };
  const sum = Q.applyYield(stats);
  ok('learning: totals', sum.questions === 3 && sum.answers === 120 && sum.avg === 47, sum);
  ok(
    'learning: a question that opens more is suggested over one that rarely does',
    Q.yieldBonus(other.id) === 3 && Q.yieldBonus(before.id) === -3 && Q.next(st0()).id !== before.id,
    [Q.next(st0()).id, before.id, other.id]
  );
  Q.applyYield({ on: true, questions: { [before.id]: { n: 5, opened: 0 } } });
  ok('learning: fewer than 8 answers moves nothing', Q.yieldBonus(before.id) === 0 && Q.next(st0()).id === before.id);
  Q.applyYield({
    on: true,
    questions: { [before.id]: { n: 40, opened: 30, by: { driver: [10, 1] } }, [other.id]: { n: 40, opened: 10 } },
  });
  ok(
    'learning: per buyer type once it has 8 answers from that type',
    Q.yieldBonus(before.id, 'driver') < 0 && Q.yieldBonus(before.id, 'relater') > 0
  );
  Q.applyYield(Object.assign({}, stats, { on: false }));
  ok('learning: switched off, nothing moves', Q.yieldBonus(other.id) === 0 && Q.next(st0()).id === before.id);
  Q.applyYield({ on: true, questions: { [before.id]: { n: 40, opened: 0 } } });
  const s2 = st0();
  s2.stage = 'uncover';
  ok('learning: never breaks the six rules or skips must-asks', Q.checkQuestion(Q.next(s2).question, s2).ok);
  Q.applyYield({});
}
// Plain buyer labels: today's label, the key, and the one-word name an older visit saved all mean the same type.
{
  ok(
    'buyer labels: a plain label, a key and an older saved name give the same type',
    Q.buyerKey('Step by step') === 'relater' &&
      Q.buyerKey('relater') === 'relater' &&
      Q.buyerKey('Relater') === 'relater' &&
      Q.buyerKey('Show the work') === 'analytical' &&
      Q.buyerKey('Ready buyer') === 'ready' &&
      Q.buyerKey({ f_bstyle: 'Get to the point' }) === 'driver' &&
      Q.buyerKey('Paint the picture') === 'socializer' &&
      Q.buyerKey('') === 'neutral'
  );
  ok(
    'buyer labels: an older saved name shows as the plain label; unknown text is kept',
    Q.buyerLabel('Analytical') === 'Show the work' &&
      Q.buyerLabel('Socializer') === 'Paint the picture' &&
      Q.buyerLabel('None') === 'None'
  );
  const shown = Object.values(Q.QE_BUYERS)
    .map(b => b.name)
    .join(' | ');
  ok(
    'buyer labels: no outside personality-system names on screen',
    !/Driver|Socializer|Relater|Analytical/.test(shown),
    shown
  );
}
// ---- the ladder's top rung is "fix"; anything saved as "tie" is read as fix
ok('the rungs', Q.rung('tie') === 'fix' && Q.rung('effect') === 'effect' && Q.rung(null) === null);
ok(
  'no library question says tie, and the ids did not change',
  !Q.QE_LIBRARY.some(q => q.rung === 'tie') && ['1', '2', '3'].every(i => ids.includes('ladder.any.tie.' + i))
);
{
  const r = Q.applyLibrary({
    hidden: ['ladder.any.tie.3'],
    added: [
      { id: 'co.1', stage: 'ladder', topic: 'any', rung: 'tie', track: 'both', text: 'What would solving it change?' },
    ],
  });
  ok(
    'a company question saved as tie loads as fix',
    r.hidden === 1 && Q.library().find(q => q.id === 'co.1').rung === 'fix',
    r
  );
  Q.applyLibrary(null);
  const s = run([
    R('How has the system been treating you?'),
    H('The bedroom is like an oven.'),
    R('What would it mean for your daughter if this were solved?'),
  ]);
  ok('asking what solving it would mean is the fix rung', s.lastRep.rung === 'fix', s.lastRep);
  ok(
    'their words with "if nothing changes" is a future question',
    run([R('You said "like an oven". If nothing changes, what does next July look like?')]).lastRep.rung === 'future'
  );
}

// ---- The Expert in the Room: its own library and order (js/questions-expert.js)
{
  const E = Q.QE_EXPERT;
  const VALS = {
    company_name: 'Demo Home Services',
    office_call_label: 'call the office',
    top_pain: 'the bedroom is an oven',
    pain_2: 'the bills',
    pain_3: 'the dust',
    reason_1: 'the reviews',
    reason_2: 'my neighbor',
    reason_3: 'you called back',
    quote: 'like an oven',
    person: 'My daughter',
    room: 'The upstairs bedroom',
    priority: 'quiet',
    desired_outcome: 'sleep through the night',
    lead_source: 'Partner program',
  };
  const step = (key, x, opts) =>
    Q.setExpert(Q.newState(Object.assign({ track: 'sales', month: 12 }, opts)), Object.assign({ key }, x));
  /** Ask what the engine suggests and answer it, until it has nothing left. Returns every suggestion. */
  const play = (s, answers, max) => {
    const out = [];
    for (let i = 0; i < (max || 60); i++) {
      const r = Q.next(s);
      if (!r) break;
      out.push(r);
      Q.update(s, R([r.question, r.then].filter(Boolean).join(' ')));
      if (r.scripted && !r.then) continue;
      const hit = (answers || []).find(([re]) => re.test(r.question));
      Q.update(s, H(hit ? hit[1] : 'Okay.'));
    }
    return out;
  };
  const idsOf = list => list.map(r => r.id);

  // The Whole-Home Visit: no price range before the check-in, and no office call in the upfront contract
  for (const [key, id] of [
    ['options', 'x8.10'],
    ['introduction', 'x3.08'],
  ]) {
    const asked = visit =>
      idsOf(play(step(key, { values: VALS, visit, kept: ['comfort', 'bills', 'air'] }), [], 80)).includes(id);
    ok(`expert: ${id} is asked in this template and never on The Whole-Home Visit`, asked(false) && !asked(true));
  }

  // the library itself
  const range = (step, from, to) =>
    Array.from({ length: to - from + 1 }, (_, i) => `x${step}.${String(from + i).padStart(2, '0')}`);
  const BRIEF = [
    [2, 1, 19],
    [3, 1, 8],
    [4, 1, 13],
    [5, 1, 7],
    [5, 10, 27],
    [5, 30, 36],
    [5, 40, 44],
    [5, 50, 54],
    [5, 60, 62],
    [5, 65, 73],
    [5, 75, 76],
    [5, 80, 88],
    [5, 90, 92],
    [5, 110, 115], // The Whole-Home Visit
    [5, 120, 123],
    [7, 1, 12],
    [8, 1, 18],
    [9, 1, 7],
    [10, 1, 11],
    [11, 1, 6],
    [11, 10, 13],
    [11, 20, 22],
    [11, 30, 37],
    [11, 40, 42],
    [11, 50, 51],
    [11, 60, 63],
  ].flatMap(r => range(...r));
  const have = E.map(q => q.id);
  ok(
    'expert: every question of the brief is loaded once, plus the second half of 5.80',
    JSON.stringify([...have].sort()) === JSON.stringify([...BRIEF, 'x5.80b'].sort()),
    { missing: BRIEF.filter(i => !have.includes(i)), extra: have.filter(i => !BRIEF.includes(i)), n: have.length }
  );
  ok(
    'expert: every question is tagged as a seed, with a step, a stage and a known type',
    E.every(
      q =>
        q.source === 'seed' &&
        (Q.QE_FLOW[q.set] || ['discovery', 'objections'].includes(q.set)) &&
        q.stage &&
        ['open', 'confirm', 'permission', 'label', 'scripted'].includes(q.type)
    )
  );
  const bad = E.map(q => {
    const s = step(q.set, { vals: VALS }, { stage: q.stage });
    if (q.stage === 'qualify') s.qualify = true;
    const text = Q.fill(q, s, null);
    return text && Q.rowOk(q, text, s) ? null : q.id + ': ' + text;
  }).filter(Boolean);
  ok('expert: every question passes the rules', !bad.length, bad);
  ok(
    'expert: the rules still catch a bad one',
    !Q.rowOk({ type: 'open' }, 'Are you happy with the system?', step('discovery')) &&
      !Q.rowOk({ type: 'confirm' }, 'Does this fix the dust, or?', step('checkin'))
  );
  const text = id => E.find(q => q.id === id).text;
  ok(
    'expert: the approved rewrites are the ones loaded',
    text('x2.10') === 'What did they tell you about their experience with us?' &&
      text('x5.15') === 'Who in the home is most sensitive to the heat or dust?' &&
      text('x9.01') === 'How do you feel about us as a company so far?' &&
      text('x9.04') === 'Do these two options fix {{top_pain}} and {{pain_2}}?' &&
      text('x11.12') === 'What happened the last time you got three bids?'
  );
  ok(
    'expert: other templates never get these questions, and it never gets theirs',
    !Q.library().some(q => have.includes(q.id)) &&
      play(step('discovery')).every(r => have.includes(r.id) || r.id === 'summary.recap')
  );
  ok('expert: a step this version does not know uses the general library', !!Q.next(step('unknown_step')));

  // nothing made up: with nothing captured, no step shows a placeholder or a hole
  for (const key of [...Object.keys(Q.QE_FLOW), 'discovery', 'objections'])
    for (const open of key === 'objections' ? Object.keys(Q.QE_OBJECTION_FLOW) : [null]) {
      const shown = play(
        step(key, { open, company: 'yes', solution: 'yes', isolated: true, agreed: true, partner: true })
      );
      const all = shown.flatMap(r => [r.question, r.then || '', ...r.alternates.map(a => a.text)]);
      ok(
        `expert: ${key}${open ? ' (' + open + ')' : ''} with nothing captured shows no blanks`,
        shown.length > 0 && !all.some(t => /\{|\}|undefined|null|""|\s[?.,]/.test(t)),
        all
      );
    }
  ok(
    'expert: a missing value uses the shorter wording',
    Q.fill(
      E.find(q => q.id === 'x9.04'),
      step('checkin', { vals: { top_pain: 'the dust' } }),
      null
    ) === 'Do these two options fix "the dust"?'
  );
  ok(
    'expert: or the question is not shown',
    Q.fill(
      E.find(q => q.id === 'x9.04'),
      step('checkin'),
      null
    ) === null
  );

  // step 4: a set line that never takes a customer detail
  {
    const s = step('contract', { vals: VALS });
    const got = play(s, [[/three things/, 'Yes, that sounds right.']]);
    ok(
      'step 4: the three things first, as words to say, then its question',
      got[0].id === 'x4.01' && got[0].scripted && got[0].then === "Does that sound like what you're looking for too?",
      got[0]
    );
    ok(
      'step 4: in order, with no customer detail',
      idsOf(got).join() === 'x4.01,x4.05,x4.09,x4.10' &&
        !got.some(r => /oven|bills|dust|reviews|daughter/.test(r.question)),
      got.map(r => r.question)
    );
    const more = idsOf(play(step('contract', { bids: true, missing: true })));
    ok(
      'step 4: the bids line and "can they join us" only when they apply',
      more.includes('x4.13') && more.includes('x4.11') && !idsOf(got).includes('x4.13') && !idsOf(got).includes('x4.11')
    );
  }

  // step 2: price or other bids brought up early
  {
    const s = step('arrive');
    Q.next(s);
    Q.update(s, R('What had you reach out to us?'));
    Q.update(s, H('We are getting a few quotes. We want other bids first.'));
    ok('step 2: other bids: agree first, then ask what they compare', Q.next(s).id === 'x2.16', Q.next(s));
    const p = step('arrive');
    Q.update(p, R('What had you reach out to us?'));
    Q.update(p, H('Well, it depends on your price.'));
    ok('step 2: "it depends on your price" gets the price guard line', Q.next(p).id === 'x2.18', Q.next(p));
    ok('step 2: and no price questions', !idsOf(play(p)).some(i => /^x11\.3/.test(i)));
    ok(
      'step 2: their reasons are played back only once there are two',
      !idsOf(play(step('arrive', { vals: { reason_1: 'the reviews' } }))).includes('x2.14') &&
        play(step('arrive', { vals: { reason_1: 'the reviews', reason_2: 'my neighbor' } })).find(r => r.id === 'x2.14')
          .question === 'So you invited us because "the reviews" and "my neighbor". Did I get that right?'
    );
  }

  // step 5: the sub-stages, for every buyer type
  const TALK = [
    [/treating you/, 'It runs all day.'],
    [/uncomfortable/, "My daughter's bedroom is like an oven."],
    [/dust do you/, 'It is on everything, I hate it.'],
    [/power bills/, 'We paid $400 in July.'],
    [/Who lives here/, 'My wife and two kids.'],
    [/talked to/, 'We talked to one other company.'],
  ];
  for (const buyer of Object.keys(Q.QE_BUYERS)) {
    const s = step('discovery', {}, { buyer });
    const got = play(s, TALK);
    const subs = got.map(r => Q.subOf(r));
    const first = k => subs.indexOf(k);
    ok(
      `step 5 (${buyer}): situation, must-asks, outcome, qualify, summary, in that order`,
      first('situation') === 0 &&
        subs.lastIndexOf('situation') < first('must') &&
        subs.lastIndexOf('must') < first('outcome') &&
        subs.lastIndexOf('outcome') < first('qualify') &&
        subs.lastIndexOf('qualify') < first('summary'),
      subs
    );
    ok(`step 5 (${buyer}): all five must-asks`, got.filter(r => r.must).length === 5);
    const budget = got.findIndex(r => /invest|budget|\bpay\b|monthly|financ/i.test(r.question));
    ok(
      `step 5 (${buyer}): no budget question before Qualify`,
      budget > first('qualify') &&
        !got.slice(0, first('qualify')).some(r => r.alternates.some(a => /monthly|invest/.test(a.text))),
      idsOf(got)
    );
    ok(`step 5 (${buyer}): nothing is asked twice`, new Set(idsOf(got)).size === got.length, idsOf(got));
    // a buyer who has checked out is never pushed to the future or the fix (js/questions-library.js)
    const light = buyer === 'disengaged';
    ok(
      `step 5 (${buyer}): ${light ? 'no push past effect' : 'the top pain reaches Fix'}`,
      s.topics.comfort.rung === (light ? 'effect' : 'fix'),
      s.topics
    );
    ok(
      `step 5 (${buyer}): who lives there is not played back as a problem`,
      /oven/.test(got.find(r => r.id === 'summary.recap').question) &&
        !/two kids/.test(got.find(r => r.id === 'summary.recap').question)
    );
    ok(
      `step 5 (${buyer}): every part is ticked at the end`,
      Q.subProgress(s, null).every(x => x.done || (light && x.key === 'ladder')),
      Q.subProgress(s, null)
    );
  }
  {
    const s = step('discovery', { done: { situation: true } });
    ok('step 5: ticking a sub-stage moves on', Q.subOf(Q.next(s)) === 'must');
    Q.update(s, R('Where in the home is it uncomfortable?'));
    Q.update(s, H("My daughter's bedroom is like an oven."));
    const r = Q.next(s);
    ok(
      'step 5: a door they open is climbed at once',
      Q.subOf(r) === 'ladder' && /your daughter/.test(r.question) && r.alternates.length === 2,
      r
    );
    const strip = Q.subProgress(s, 'ladder');
    ok(
      'step 5: the strip counts the must-asks and marks where you are',
      strip.length === 6 && strip[1].n === 1 && strip[1].of === 5 && strip.find(x => x.now).key === 'ladder',
      strip
    );
    ok('step 5: no strip on other steps', Q.subProgress(step('contract'), null).length === 0);
    const alone = play(step('discovery', { done: { situation: true, must: true, ladder: true, outcome: true } }), [
      [/live with this decision/, "Just me, it's my call."],
    ]);
    ok(
      'step 5: "just me" skips how they decide together',
      idsOf(alone).includes('x5.80') && !idsOf(alone).includes('x5.80b'),
      idsOf(alone)
    );
    const known = idsOf(
      play(
        step('discovery', { done: { situation: true, must: true }, has: { timing: true, quotes: true, budget: true } })
      )
    );
    ok('step 5: what the rep has written down is not asked again', !known.some(i => /^x5\.8[2-7]$/.test(i)), known);
    const s2 = step('discovery');
    ok(
      'step 5: the rule check blocks a budget question before Qualify',
      !Q.checkQuestion('What budget do you have in mind?', s2).ok
    );
  }

  // the whole-home switch
  {
    const extra = Q.QE_WHOLE_HOME.map(x => x[0]);
    const off = play(step('discovery'), TALK),
      on = play(step('discovery', { whole: true }), TALK);
    ok('whole-home off: none of the four extra must-asks', !off.some(r => extra.includes(r.topic)));
    ok(
      'whole-home on: all four, after the five',
      on
        .filter(r => r.must)
        .map(r => r.topic)
        .slice(5)
        .join() === extra.join(),
      on.filter(r => r.must).map(r => r.topic)
    );
    ok('whole-home on: the count goes to nine', Q.mustKeys(step('discovery', { whole: true })).length === 9);
  }

  // step 9: the partner question
  {
    const vals = { lead_source: 'Partner program', top_pain: 'the dust' };
    ok(
      'step 9: the partner question for a partner lead',
      idsOf(play(step('checkin', { vals, partner: true }))).includes('x9.03')
    );
    ok('step 9: and for no other lead', !idsOf(play(step('checkin', { vals }))).includes('x9.03'));
    ok('step 9: no price before two yeses', !idsOf(play(step('checkin', { vals, company: 'yes' }))).includes('x9.07'));
    ok(
      'step 9: a no on the company asks what they need to see',
      idsOf(play(step('checkin', { vals, company: 'no' }))).includes('x9.05')
    );
  }

  // step 11: the office call
  {
    const office = ['x11.61', 'x11.62', 'x11.63'];
    const yes = { company: 'yes', solution: 'yes', agreed: true, open: 'price', vals: VALS };
    const price = (x, answer) =>
      play(step('objections', Object.assign({}, yes, x)), [[/what else would keep/, answer]]);
    const good = price({}, 'Nothing else, just the price.');
    ok(
      'step 11: price in order, and the office call last',
      idsOf(good).join() === ['x11.01', 'x11.02', 'x11.30', 'x11.33', 'x11.34', 'x11.36', ...office].join(),
      idsOf(good)
    );
    ok(
      'step 11: the office call has its chip and the reminder; nothing before it does',
      good.every(r => office.includes(r.id) === (!!r.note && r.chip === 'Price is the only open question')) &&
        good.filter(r => r.note).length === 3
    );
    const none = (name, list) =>
      ok('step 11: no office call ' + name, !idsOf(list).some(i => office.includes(i)), idsOf(list));
    none('when something else is open', price({}, 'Well, my wife needs to see it.'));
    none('on a no with a but', price({}, 'Nothing else, but I want to look at another brand.'));
    none('when the company is not a yes', price({ company: 'no' }, 'Nothing else.'));
    none('when the solution was never confirmed', price({ solution: null }, 'Nothing else.'));
    none('before the isolating question is answered', price({}, 'Hm.'));
    for (const open of ['quotes', 'spouse', 'timing', 'think', 'solution', 'company'])
      none(`on the ${open} objection`, play(step('objections', Object.assign({}, yes, { open, isolated: true }))));
    ok('step 11: the rep can mark the price as isolated', idsOf(price({ isolated: true }, 'Okay.')).includes('x11.62'));
    ok(
      'step 11: the upfront agreement is quoted only if there was one',
      !idsOf(price({ agreed: false }, 'Nothing else, just the price.')).some(i => i === 'x11.01' || i === 'x11.63')
    );
    ok('step 11: nothing to ask until they object', Q.next(step('objections')) === null);
    const s = step('findings', { vals: VALS });
    Q.update(s, R('What surprises you about that?'));
    Q.update(s, H('Nothing, but we need to think about it.'));
    ok('an objection on another step is met with step 11 questions', Q.next(s).id === 'x11.03', Q.next(s));
  }

  // field captures (0.44.0): the rep's #1 pain, the paired priorities, mirroring
  {
    const s = step('discovery', { kept: ['bills', 'comfort'], done: { situation: true, must: true } });
    ok(
      'kept pains: the ladder starts on the #1, though neither was heard',
      Q.next(s).topic === 'bills' && Q.next(s).stage === 'ladder',
      Q.next(s)
    );
    Q.setExpert(s, Object.assign({}, s.expert, { kept: ['comfort', 'bills'] }));
    ok('kept pains: a new #1 is climbed first', Q.next(s).topic === 'comfort', Q.next(s));
    const ladder = st => Q.subProgress(st).find(x => x.key === 'ladder').done;
    s.topics.bills.rung = 'future';
    ok('the ladder part waits for the #1, not for another pain', !ladder(s));
    s.topics.comfort.rung = 'future';
    ok('the ladder part is done once the #1 reaches Future', ladder(s));
    const odd = step('discovery', { kept: [null, 'bills'] });
    odd.topics.bills.rung = 'fix';
    ok('a #1 with no known topic never counts as climbed because of another pain', !ladder(odd));

    const pairs = play(step('options', { vals: VALS })).filter(r => r.pair);
    ok(
      'step 8: every paired question gives its two choices, and says which of three it is',
      pairs.length === 3 &&
        pairs[1].pair.join('|') === 'Fresher air|Getting rid of hot and cold spots' &&
        pairs.map(r => r.label).join() === '1 of 3,2 of 3,3 of 3',
      pairs
    );
    for (const [said, want] of [
      ["It's like an oven up there.", 'Like an oven?'],
      ['She sleeps on the couch all summer.', 'All summer?'],
      ['Our power bill was $480 in July.', '$480 in July?'],
      ['It wakes up my daughter.', 'Daughter?'],
      ['Yes.', null],
      ['It really bothers me.', null],
      ['She has asthma and the dust makes it worse.', null],
      ['It was hard since my dad passed away.', null],
      ['We lost him last summer.', null],
      ['Honestly we can barely afford the bills now.', null],
      ['He got laid off this spring.', null],
      ['What do you mean by that?', null],
    ])
      ok('mirror: ' + said, Q.mirror(said) === want, Q.mirror(said));
  }

  // buyer types change the order, not the questions
  ok(
    'step 7: a buyer type gets the question that suits it first',
    play(step('findings', { vals: VALS }, { buyer: 'driver' })).some(r => r.id === 'x7.12') &&
      play(step('findings', { vals: VALS }, { buyer: 'socializer' })).some(r => r.id === 'x7.11') &&
      play(step('findings', { vals: VALS }, { buyer: 'analytical' })).some(r => r.id === 'x7.06')
  );
}
// ---- questions the AI wrote (0.46.0): counted, cleaned, and used by the whole company once added
{
  const step = (extra, opts) => {
    const s = Q.newState(Object.assign({ track: 'sales', month: 7 }, opts));
    return Q.setExpert(s, Object.assign({ key: 'discovery' }, extra));
  };
  /** The AI's question takes the place of the coach's next one, and the rep asks it. */
  const askAi = (s, x, said) => {
    const rules = Q.next(s);
    Q.suggestWritten(s, rules, Object.assign({ id: 'ai.1', topic: rules.topic, rung: rules.rung }, x));
    Q.update(s, R(said || x.question));
    return rules;
  };
  const OPEN = [R('Where in the home is it uncomfortable?'), H("My daughter's room is like an oven.")];
  const feed = (s, lines) => (lines.forEach(l => Q.update(s, l)), s);

  // counting
  const s = feed(step({ done: { situation: true } }), OPEN);
  const rules = askAi(s, {
    question: 'What does bedtime look like for your daughter on the hottest nights?',
    rung: 'effect',
  });
  ok('the coach wanted the Effect question', rules.stage === 'ladder' && rules.rung === 'effect', rules);
  ok('an AI ladder question has its rung', s.lastRep.rung === 'effect' && s.lastRep.topic === rules.topic, s.lastRep);
  Q.update(s, H('She sleeps on the couch most nights.'));
  ok('an AI ladder question moves the coach to the next rung', Q.next(s).rung === 'future', Q.next(s));
  ok(
    'the clean copy: no words of theirs, answered and opened',
    JSON.stringify(s.written) ===
      JSON.stringify([
        {
          text: 'What does bedtime look like for {{person}} on the hottest nights?',
          stage: 'ladder',
          rung: 'effect',
          answered: true,
          opened: true,
        },
      ]),
    s.written
  );
  {
    const t = step({ done: { situation: true, ladder: true } });
    const r = askAi(t, { question: 'What has the system been like to live with lately?' });
    ok(
      'an AI rewording ticks the must-ask it replaced',
      r.must && r.topic === 'system' && Q.mustAsked(t, 'system') && Q.next(t).topic !== 'system',
      [r, t.lastRep]
    );
    ok('a must-ask is not kept for review', t.written.length === 0, t.written);
    const u = step({ done: { situation: true, ladder: true } });
    askAi(u, { question: 'What has the dust been like lately?', topic: 'dust' });
    ok('an AI question about something else leaves the must-ask open', !Q.mustAsked(u, 'system'), u.topics);
  }
  {
    const t = step({ done: { situation: true, ladder: true, must: true } });
    const r = askAi(t, { question: 'What do you want most when this is finished?', rung: null });
    ok('an AI question covers the outcome', r.stage === 'outcome' && Q.next(t).stage !== 'outcome', Q.next(t));
    ok('and is kept as an outcome question', t.written[0].stage === 'outcome' && t.written[0].rung === null, t.written);
  }
  {
    const t = feed(step({ done: { situation: true } }), OPEN);
    askAi(t, { question: 'What does bedtime look like for your daughter?', rung: 'effect' }, 'What time is dinner?');
    ok('a question the rep did not ask is not kept or counted', !t.written.length && !t.lastRep.rung, t.lastRep);
    const v = feed(step({ done: { situation: true } }), OPEN);
    askAi(
      v,
      {
        question: 'What does bedtime look like for your daughter?',
        alternates: [{ text: 'What do you notice first when the nights get hot?', style: 'softer' }],
        rung: 'effect',
      },
      'What do you notice first when the nights get hot?'
    );
    ok("the AI's other wording counts too", v.written.length === 1 && v.lastRep.rung === 'effect', v.written);
    const w = feed(Q.newState({ track: 'sales', month: 7 }), OPEN);
    askAi(w, { question: 'What does bedtime look like for your daughter on the hottest nights?', rung: 'effect' });
    ok('on another template it counts but is not kept', w.lastRep.rung === 'effect' && !w.written.length, w.lastRep);
  }

  // cleaning: a blank for every customer detail, or nothing is kept
  const clean = (text, heard) => Q.cleanWritten({ text, stage: 'ladder', rung: 'effect' }, heard || []);
  for (const [said, want] of [
    ['You said "it never cools down." Who notices it first?', 'You said {{quote}}. Who notices it first?'],
    [
      'When you say “like an oven,” what is that like for your wife?',
      'When you say {{quote}}, what is that like for {{person}}?',
    ],
    ['How is that affecting your mother-in-law at night?', 'How is that affecting {{person}} at night?'],
    ["What are the nights like in your oldest daughter's room?", "What are the nights like in {{person}}'s room?"],
    ['How is the heat in the back bedroom affecting you?', 'How is the heat in {{room}} affecting you?'],
  ])
    ok('cleaned: ' + said, clean(said) === want, clean(said));
  for (const [why, said, heard] of [
    ['a name', 'How is Martha sleeping at night?'],
    ['a name that is also a word', 'Will, how does that affect you?'],
    ['a name at the end', 'What bothers you most, Summer?'],
    ['a number', 'What is it like when it gets to 85 in there?'],
    ['a number word', 'What was it like when all eleven of you slept there?'],
    ['a price', 'How do you feel about a $400 bill?'],
    ['he or she', 'How does she sleep on hot nights?'],
    ['a street', 'What is it like on Maple Street at night?'],
    ['a pet', 'How does the parrot handle the heat?'],
    ['a detail of their life', 'What happens when you cook for the church group?'],
    ['health', 'How is the dust affecting your asthma?'],
    ['loss', 'What has it been like since he passed away?'],
    ['a painful quote', 'You said "we lost my husband." What has that been like?'],
    ['money trouble', 'What is it like when you struggle with the bills?'],
    ['a painful answer just before', 'What was that like?', ['My dad passed away in that room.']],
    [
      'their words without quotes',
      'What is it like when you wake up hot every night?',
      ['We wake up hot every night in July.'],
    ],
    ['a closed question', 'Is that affecting you?'],
    ['two questions', 'How long has that been going on? What have you tried?'],
    ['another blank', 'What does {{customer_name}} think?'],
  ])
    ok('not kept: ' + why, clean(said, heard) === null, clean(said, heard));
  ok(
    'the server check turns away anything the phone should not have sent',
    [
      'How is Martha sleeping?',
      'What does {{person}} think of 1234 Maple?',
      'What does {{phone}} mean to you?',
      '',
      null,
    ].every(text => !Q.writtenOk({ text, stage: 'ladder', rung: 'effect' }, []).ok) &&
      !Q.writtenOk({ text: 'How does that feel?', stage: 'must', rung: null }, []).ok &&
      !Q.writtenOk({ text: 'How does that feel?', stage: 'ladder', rung: null }, []).ok
  );
  // the list itself: no names, relatives, rooms, numbers, health or money trouble
  const everyday = [...Q.EVERYDAY];
  ok(
    'the everyday list holds nothing about a person',
    everyday.every(w => /^[a-z']+$/.test(w) && !Q.painful(w)) &&
      !everyday.some(w =>
        /^(he|she|his|her|him|hers|mom|dad|wife|husband|son|daughter|kids?|baby|two|three|ten|bedroom|kitchen|street|mark|rose|hope|grace|joy|may|june|april|august|doctor|church)$/.test(
          w
        )
      )
  );
  ok(
    "the template's own ladder and outcome questions use only everyday words",
    Q.QE_EXPERT.filter(q => ['ladder', 'outcome'].includes(q.stage) && q.type === 'open').every(q =>
      (
        q.text
          .replace(/\{\{\w+\}\}/g, ' ')
          .toLowerCase()
          .match(/[a-z']+/g) || []
      ).every(w => Q.EVERYDAY.has(w))
    )
  );

  // added to the library: every rep's Expert steps, nobody else's
  const row = (id, text, extra) =>
    Object.assign(
      {
        id,
        set: 'discovery',
        source: 'engine',
        stage: 'ladder',
        topic: 'comfort',
        rung: 'effect',
        track: 'sales',
        text,
      },
      extra
    );
  const BED = 'What does bedtime look like for {{person}} on the hottest nights?';
  const lib = Q.applyLibrary({
    added: [
      row('co.1', BED),
      row('co.2', 'What does {{person}} say when you talk about {{person}}?'),
      row('co.3', 'Are you happy with {{room}}?'),
      row('co.4', 'What does the house feel like?', { set: 'contract' }),
      row('co.5', 'What does the house feel like?', { stage: 'must' }),
    ],
  });
  ok(
    'the library takes the good one and turns the rest away',
    lib.expert === 1 && lib.added === 0 && lib.rejected.length === 4,
    lib
  );
  ok("it is not mixed into the other templates' library", !Q.library().some(q => q.id === 'co.1'));
  const mom = [R('Where in the home is it uncomfortable?'), H("It's hot upstairs and my mom sleeps up there.")];
  const later = feed(step({ done: { situation: true } }), mom);
  const offered = r => [r.id].concat(r.alternates.map(a => a.id));
  const nx = Q.next(later);
  ok('a later visit offers it with their own person', offered(nx).includes('co.1') && nx.rung === 'effect', nx);
  ok(
    'filled with the person this homeowner named',
    Q.fill(Q.expertAdded()[0], later, 'comfort') === 'What does bedtime look like for your mom on the hottest nights?'
  );
  const alone = feed(step({ done: { situation: true } }), [mom[0], H("It's like an oven upstairs.")]);
  ok('held back when nobody was named', Q.fill(Q.expertAdded()[0], alone, 'comfort') === null);
  Q.update(later, R('What does bedtime look like for your mom on the hottest nights?'));
  ok('asked and counted like any library question', later.lastRep.lib === 'co.1' && later.lastRep.rung === 'effect');
  const score = Q.discoveryScore(
    [
      { sp: 'R', text: 'What does bedtime look like for your mom on the hottest nights?', ms: 0 },
      { sp: 'H', text: 'She goes to sleep on the couch, it is miserable.', ms: 5000 },
    ],
    { track: 'sales' }
  );
  ok('the learning loop hears it by its id', score.uses.length === 1 && score.uses[0].id === 'co.1', score.uses);
  Q.applyLibrary({ added: [row('co.1', 'How is {{person}} sleeping when it gets hot?')] });
  const kids = feed(step({ done: { situation: true } }), [mom[0], H("It's hot upstairs and my kids sleep up there.")]);
  ok(
    'a question about one person is held back for "your kids"',
    Q.fill(Q.expertAdded()[0], kids, 'comfort') === null && Q.fill(Q.expertAdded()[0], later, 'comfort') !== null
  );
  ok(
    'the closest question they have',
    Q.closest({ text: 'How is {{person}} sleeping these nights?', stage: 'ladder', rung: 'effect' }).id === 'co.1'
  );
  Q.applyLibrary(null);
  ok(
    'the closest one in the template',
    Q.closest({ text: BED, stage: 'ladder', rung: 'effect' }).text === 'How does that affect {{person}}?'
  );
}

/* ---------- The Whole-Home Visit (0.51.0): from their reason to the whole home ---------- */
{
  vm.runInContext(readFileSync(join(root, 'field-app/js/lead-cards.js'), 'utf8'), ctx, { filename: 'lead-cards.js' });
  const LC = ctx.window.LeadCards,
    H = text => ({ sp: 'H', text });
  const visitFor = (id, o) => {
    const c = LC.byId(id);
    return Object.assign(
      { reason: LC.reasonAreas(c), order: LC.talk(c), say: c.say, ask: c.ask, health: 'yes', bridge: '' },
      o
    );
  };
  /** One whole Discovery: the rep asks what the coach suggests, `answer(r)` is what they say. */
  function walk(id, o = {}) {
    const visit = visitFor(id, o.visit),
      x = { key: 'discovery', visit, vals: {}, done: {} },
      s = Q.newState({ track: o.track || 'tech', month: 7, buyer: o.buyer }),
      out = [];
    Q.setExpert(s, x);
    for (const l of o.before || []) Q.update(s, l);
    for (let i = 0; i < 60; i++) {
      const r = Q.next(s);
      if (!r) break;
      out.push(r);
      if (r.yesNo) {
        if (r.yesNo === 'bridge') out.reasonRung = Object.values(s.topics).map(T => T.rung);
        visit[r.yesNo] = (o.say || {})[r.yesNo] || 'yes';
        Q.setExpert(s, x);
        continue;
      }
      Q.update(s, { sp: 'R', text: [r.before, r.question].filter(Boolean).join(' ') });
      Q.update(s, H((o.answer && o.answer(r)) || (r.visitStage === 'story' ? 'Eleven years.' : 'About the same.')));
    }
    out.s = s;
    return out;
  }
  const stages = l => l.map(r => r.visitStage).filter((x, i, a) => x !== a[i - 1]);
  const areasOf = l => l.filter(r => r.visitStage === 'trades').map(r => r.area);

  // docs/WHOLE_HOME_VISIT.md, "The order of the trades"
  const ORDER = {
    tuneup: 'air,ins,elec,wh,plumb,water',
    duct: 'hvac,ins,elec,wh,water,plumb',
    ins: 'hvac,air,elec,wh,plumb,water',
    repair: 'air,ins,elec,wh,plumb,water',
    replace: 'air,ins,elec,wh,plumb,water',
    plumbing: 'plumb,water,elec,hvac,air,ins',
    water: 'wh,plumb,elec,hvac,air,ins',
    electrical: 'hvac,wh,air,ins,plumb,water',
  };
  for (const [id, order] of Object.entries(ORDER))
    for (const track of ['tech', 'sales']) {
      const l = walk(id, { track });
      ok(`visit: ${id} (${track}) asks about the areas in its order`, areasOf(l).join() === order, areasOf(l));
      ok(
        `visit: ${id} (${track}) keeps the order of the stages`,
        stages(l).join() ===
          ['reason', 'bridge', 'story', 'trades', 'back'].concat(track === 'sales' ? 'qualify' : [], 'after').join(),
        stages(l)
      );
      ok(`visit: ${id} (${track}) reaches Fix before the bridge`, (l.reasonRung || []).includes('fix'), l.reasonRung);
      const asks = l.filter(r => !r.yesNo).map(r => r.question);
      const bad = asks.filter(t => !Q.checkQuestion(t, { stage: 'uncover', qualify: true }).ok);
      ok(`visit: ${id} (${track}) asks only questions that pass the rules`, !bad.length, bad);
      ok(`visit: ${id} (${track}) never asks the same thing twice`, new Set(asks).size === asks.length, asks);
      const money = l.filter(r => /investment|budget|afford|worth to you/i.test(r.question)).map(r => r.visitStage);
      ok(
        `visit: ${id} (${track}) keeps money for Qualify`,
        money.every(x => x === 'qualify'),
        money
      );
    }
  ok(
    'visit: a card whose order was changed in Admin is followed as it is',
    LC.talk(
      Object.assign(LC.clone(LC.byId('repair')), {
        first: ['hvac', 'water'],
        then: ['wh', 'elec', 'air', 'ins', 'plumb'],
      })
    ).join() === 'hvac,water,wh,elec,air,ins,plumb'
  );

  // the done-when: a duct cleaning call, there and back
  const says = r =>
    ({
      facts: 'About two years.',
      effect: "My son's allergies are worse.",
      future: 'It gets worse.',
      fix: "He'd sleep.",
    })[r.rung] ||
    { wh: 'The hot water is a nightmare. It runs out before the second shower.' }[r.area] ||
    (r.id === 'visit.open0' ? "There's dust everywhere." : null);
  const duct = walk('duct', { answer: says });
  ok(
    'visit: "dust everywhere" goes through all six stages',
    stages(duct).join() === 'reason,bridge,story,trades,doors,trades,back,after',
    stages(duct)
  );
  ok(
    'visit: the bridge says their words back',
    /^You said ‘dust everywhere\.’/.test(duct.find(r => r.yesNo === 'bridge').question)
  );
  const doors = duct.filter(r => r.visitStage === 'doors');
  ok(
    'visit: the open door is climbed to Future and no further',
    doors.map(r => r.rung).join() === 'facts,effect,future' && doors.every(r => r.topic === 'hot_water'),
    doors.map(r => [r.topic, r.rung])
  );
  ok(
    'visit: and back to the dust, before anything else',
    duct.find(r => r.yesNo === 'recap').question ===
      'You called about the duct cleaning, and you said ‘dust everywhere.’ You also told me ‘the hot water is a nightmare.’ Did I get that right?',
    duct.find(r => r.yesNo === 'recap').question
  );

  // what they brought up counts; a no is a no
  const early = walk('duct', { before: [H('The breaker trips all the time, and our water tastes like chlorine.')] });
  ok(
    'visit: an area they brought up is not asked again',
    areasOf(early).join() === 'hvac,ins,wh,plumb',
    areasOf(early)
  );
  ok(
    'visit: and its open door waits for the bridge',
    stages(early).indexOf('doors') > stages(early).indexOf('bridge'),
    stages(early)
  );
  ok(
    'visit: no to the health check stays on their reason',
    stages(walk('duct', { visit: { health: 'no' } })).join() === 'reason,back,after'
  );
  ok(
    'visit: no to the bridge goes back to their reason',
    stages(walk('duct', { say: { bridge: 'no' } })).join() === 'reason,bridge,back,after'
  );
  ok('visit: the rest can wait for the walk', !areasOf(walk('duct', { visit: { walk: true } })).length);
  const calm = walk('duct', { buyer: 'Not engaged', answer: says });
  ok(
    'visit: nobody is bridged before Fix, whatever the buyer type',
    (calm.reasonRung || []).includes('fix'),
    calm.reasonRung
  );
  {
    const s = Q.newState({ track: 'tech', month: 7 }),
      x = { key: 'discovery', visit: visitFor('duct', { done: true }), vals: {}, done: {} };
    Q.setExpert(s, x);
    Q.next(s);
    Q.update(s, { sp: 'R', text: 'While I’m here, would it be ok if I asked about a few other things in the home?' });
    Q.update(s, H('Sure.'));
    ok('visit: only a tap crosses the bridge', Q.next(s).yesNo === 'bridge');
    Q.update(s, H('Wait, there is a burning smell in the garage.'));
    ok('visit: something unsafe comes first', Q.next(s) === null && s.hold.kind === 'unsafe', s.hold);
    s.hold = null;
    ok('visit: and then the bridge again', Q.next(s).yesNo === 'bridge');
  }

  // what an answer is about
  const st = Q.newState({ track: 'tech' });
  Q.setVisit(st, visitFor('duct'));
  const HEARD = [
    ['The hot water runs out.', 'hot_water'],
    ['There is a leak.', ''],
    ['There is a leak under the kitchen sink.', 'plumbing'],
    ['The lights flicker in the kitchen.', 'electrical'],
    ['Our water tastes like chlorine.', 'water_quality'],
    ['We never added insulation.', 'insulation'],
    ['Upstairs is hot, but the hot water is fine.', 'system,hot_water'],
    ['The smoke detectors chirp.', ''],
    ['We have solar panels and a hot tub.', ''],
    ['Dust everywhere.', 'dust'],
    ['The AC drain line was wet.', 'system'],
  ];
  for (const [text, want] of HEARD)
    ok(`visit: hears "${text}"`, Q.topicsOf(text, st).join() === want, Q.topicsOf(text, st));
  ok('visit: other templates hear what they always did', Q.topicsOf('We never added insulation.').join() === '');
  const holds = text => {
    const s = Q.newState({ track: 'tech' });
    Q.setVisit(s, visitFor('repair'));
    Q.update(s, H(text));
    return (s.hold || {}).kind || '';
  };
  for (const [text, want] of [
    ['We have no cooling.', 'cooling'],
    ['The AC stopped last night.', 'cooling'],
    ['The AC quit two summers ago.', ''],
    ['I smell gas by the water heater.', 'unsafe'],
    ['The outlet sparked.', 'unsafe'],
    ['There is no burning smell.', ''],
    ['We have no complaints.', ''],
  ])
    ok(`visit: safety first for "${text}"`, holds(text) === want, holds(text));
  for (const [text, want] of [
    ['What would a new one run me?', true],
    ['How much does it cost to replace it?', true],
    ['What did the new roof look like?', false],
    ['How much is the tune-up?', false],
    ['When was it replaced?', false],
  ])
    ok(`visit: "${text}" ${want ? 'is' : 'is not'} about the price of a new one`, Q.asksNew(text) === want);

  // the score after the visit
  const lines = [
    ['R', 'What are you noticing that made you think about the ducts?'],
    ['H', "There's dust everywhere."],
    ['R', 'How long has that been going on?'],
    ['H', 'Two years.'],
    ['R', 'How is that affecting you?'],
    ['H', 'I clean twice a week.'],
    ['R', 'How well is your hot water keeping up?'],
    ['H', "It's fine."],
  ].map(([sp, text]) => ({ sp, text }));
  const data = {
    v_talk: { reason: ['air'], order: LC.talk(LC.byId('duct')) },
    v_health: 'Yes, go ahead',
    v_q: { bridge: 'yes' },
  };
  const must = d => Q.discoveryScore(lines, { track: 'tech', visit: Q.visitOf(d) }).must;
  ok(
    'visit: the score counts the seven areas after a yes',
    must(data).length === 7 &&
      must(data)
        .filter(m => m.asked)
        .map(m => m.label)
        .join() === 'Air and ducts,Water heater',
    must(data)
  );
  ok(
    'visit: and only their reason after a no',
    must(Object.assign({}, data, { v_health: 'No, just what I called about' })).length === 1
  );
  ok(
    'visit: a tapped area does not raise the score',
    must(Object.assign({}, data, { v_q: { bridge: 'yes', marks: { plumb: true } } })).filter(m => m.asked).length === 2
  );
  ok(
    'visit: earlier visits and other templates score as before',
    Q.visitOf({ v_health: 'Yes, go ahead' }) === null && Q.visitOf(null) === null
  );
}
console.log(`${n - fails.length}/${n} passed`);
if (fails.length) {
  console.log('FAILED:\n - ' + fails.join('\n - '));
  process.exit(1);
}
console.log('ALL QUESTION ENGINE TESTS PASSED');
