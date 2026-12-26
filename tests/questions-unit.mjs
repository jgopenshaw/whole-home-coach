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
console.log(`${n - fails.length}/${n} passed`);
if (fails.length) {
  console.log('FAILED:\n - ' + fails.join('\n - '));
  process.exit(1);
}
console.log('ALL QUESTION ENGINE TESTS PASSED');
