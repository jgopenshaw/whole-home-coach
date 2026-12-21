/* Whole-Home Coach Question Engine: practice: scenario cards, the scripted homeowner, the practice score
   (shared: identical in both apps; also run on the server, see scripts/gen-server-rules.mjs).
   Loaded before js/questions.js, which uses it. Pure: no DOM, no network. */
/* @server-rules:begin questions-practice */
/* ---- practice: scenario cards, a scripted homeowner, and the practice score ----
   The AI homeowner (functions/questions, action=practice) plays these cards. The scripted homeowner below plays them
   in the demo, when the company has outside AI off, and as the fallback when the AI is slow or fails. Both follow the
   same rules: answer only what was asked; a closed or leading question gets a short answer; a stacked question gets an
   answer to the last part only; the hidden fact comes out only when a question finds it; warm up when the rep is
   curious, cool down when they push. Each card has a buyer type; the rep can practice any card as any buyer type.
   Script rows per topic: s = short (closed or leading question), f = facts, e = effect, u = future. */
const QE_SCENARIOS = {
  A: {
    key: 'A',
    title: '"It\'s fine"',
    buyer: 'analytical',
    track: 'both',
    age: 14,
    mood: 'neutral',
    brief:
      'System is 14 years old. Two repairs in the last two years, about $900 total (a capacitor two summers ago, the fan motor last year). You think it is fine because it still runs. You give precise facts when asked precise questions.',
    hidden: {
      fact: 'Two repairs in two years, about $900',
      find: 'a question about repairs, service or what has been spent',
      re: /repair|fixed|worked on|servic|spent|put into|last (time|tech)|hiccup|wish it wasn/i,
      say: 'Oh, actually, yes. A capacitor two summers ago, and then something with the fan motor last year. About $900 between the two.',
    },
    script: {
      system: {
        s: "It's fine. It still runs, so no complaints really.",
        f: "It runs. It's 14 years old. It does seem to run longer in the afternoons than it used to.",
        e: "It's fine for us, honestly. I just watch the bill.",
        u: "Probably more of the same. It's 14 years old, so who knows.",
      },
      repairs: {
        s: 'Yeah, a couple.',
        f: 'A capacitor two summers ago and the fan motor last year. About $900 between the two.',
        e: 'Not great. I keep thinking each fix is the last one, and then something else goes.',
        u: "Another few hundred a year, and then one day it just dies in July. That's what worries me, honestly.",
      },
      bills: {
        s: "They're fine.",
        f: 'July went from about $280 a few years ago to $340 this year.',
        e: "It's sixty bucks a month I'd rather keep.",
        u: "Higher again, I'd guess.",
      },
      comfort: {
        s: "It's fine.",
        f: 'The upstairs runs about two degrees warmer by late afternoon.',
        e: 'Not a big deal. We spend evenings downstairs.',
        u: 'Same as now, I suppose.',
      },
      dust: {
        s: 'Normal, I think.',
        f: "About a week after I dust it's back.",
        e: "It's just cleaning.",
        u: 'Same as now.',
      },
      household: {
        s: 'Just us.',
        f: 'My wife and me. We both work days.',
        e: 'We handle the heat fine.',
        u: 'Same as now.',
      },
    },
  },
  B: {
    key: 'B',
    title: 'The hot bedroom',
    buyer: 'socializer',
    track: 'both',
    age: 11,
    mood: 'neutral',
    brief:
      'System is 11 years old. Your daughter\'s upstairs room is 5 to 6 degrees warmer than downstairs by late afternoon. You assume that is "just how the house is". You like to tell stories and talk about your family.',
    hidden: {
      fact: 'Your daughter sleeps on the couch half the summer and has exams next year',
      find: 'a question about how the hot room affects her',
      re: /(affect|hardest|like for|sleep|study|how does).*(her|daughter|she)|(her|daughter).*(affect|sleep|study)/i,
      say: "She hates it. She ends up sleeping on the couch half the summer, and she can't study up there after school. She has big exams next year.",
    },
    script: {
      system: {
        s: 'Pretty good!',
        f: 'Eh, it was fine. The upstairs gets a little warm though.',
        e: "Everyone just piles downstairs in the evening, it's kind of a running joke.",
        u: "Probably the same. It's just how the house is, I think.",
      },
      comfort: {
        s: 'A little, yeah.',
        f: "Mostly my daughter's room. By late afternoon it's probably five or six degrees warmer than downstairs. It's like an oven up there.",
        e: 'She hates it. She ends up sleeping on the couch half the summer.',
        u: "Honestly, more of the same, probably worse. She's got exams next year and I don't want her on the couch again.",
      },
      dust: { s: 'Not really.', f: "Normal, I'd say. I dust on the weekend.", e: "It's fine.", u: 'Same as now.' },
      bills: {
        s: "They're okay.",
        f: 'July was around $320, which I guess is normal for Arizona?',
        e: "We don't love it, but everyone's are high.",
        u: 'About the same.',
      },
      household: {
        s: 'Four of us.',
        f: "Me, my husband and our two kids. My daughter's room is the one upstairs.",
        e: 'My daughter gets the worst of it, for sure.',
        u: 'Same thing again next summer.',
      },
      repairs: {
        s: 'Not really.',
        f: 'Nothing big. One service call a couple years ago.',
        e: "It's been okay.",
        u: 'No idea.',
      },
    },
  },
  C: {
    key: 'C',
    title: 'The tune-up skeptic',
    buyer: 'disengaged',
    track: 'tech',
    age: 16,
    mood: 'guarded',
    brief:
      'You bought a cheap tune-up and expect an upsell. System is 16 years old. It makes a clunk then a hum when it starts, and there is a new rattle this year. Your wife hates the noise, especially at night. You warm up if the tech is curious, not pushy.',
    hidden: {
      fact: 'A new rattle this year, on top of the clunk and hum',
      find: 'a curious question about what it does or sounds like',
      re: /nois|sound|loud|wish it wasn|doing that|hear|clunk|rattl/i,
      say: "Honestly? It's loud. A clunk, then a hum. And there's a new rattle this year that wasn't there before.",
    },
    script: {
      system: {
        s: "It works. I just bought the tune-up deal. I'm not looking to buy anything.",
        f: "It works. It's 16 years old, so I figure the noise is just what it does now.",
        e: 'It wakes me up at night sometimes. My wife hates it.',
        u: "Louder, I guess. I'm starting to wonder if something's about to go.",
      },
      noise: {
        s: 'Kind of.',
        f: 'A clunk when it kicks on, then a hum. And a new rattle the last year or so.',
        e: 'It wakes me up at night, and we turn the TV up every time it kicks on. My wife hates it.',
        u: 'Probably the same noise, only worse, and maybe it quits in the middle of July.',
      },
      dust: {
        s: 'Not really.',
        f: "Huh. Actually my wife says she dusts the bedroom and a couple of days later it's back.",
        e: "She's sneezing more and cleaning more, and she gives me that look.",
        u: 'More dust, more sneezing.',
      },
      bills: {
        s: "They're high, but it's Arizona.",
        f: 'July was about $380. It used to be under $300.',
        e: "That's eighty bucks a month more, for a system that's louder than it used to be.",
        u: 'Bills keep climbing, I guess.',
      },
      comfort: { s: "It's fine.", f: 'It keeps up, mostly.', e: "We're fine.", u: 'Same.' },
      household: {
        s: 'Me and my wife.',
        f: 'Just me and my wife.',
        e: "She's the one who notices everything.",
        u: 'Same.',
      },
      repairs: { s: 'Nope.', f: 'Nothing big that I know of.', e: "It's been okay.", u: 'No idea.' },
    },
  },
  D: {
    key: 'D',
    title: 'The dust',
    buyer: 'relater',
    track: 'both',
    age: 9,
    mood: 'neutral',
    brief:
      'System is 9 years old. Dust comes back within days of cleaning. Your husband sneezes most mornings and your youngest gets stuffy in summer. You have not connected any of it to the system. You are warm, careful and talk about each person in the house.',
    hidden: {
      fact: 'Your husband sneezes every morning and your youngest is stuffy all summer',
      find: 'a question about who in the house is affected',
      re: /who|anyone|everyone|family|husband|kids?|sleep|breath|morning|affect/i,
      say: 'Well, my husband sneezes most mornings, and our youngest gets stuffy all summer. We just thought it was seasonal.',
    },
    script: {
      system: {
        s: 'Pretty good, I think.',
        f: 'It kept up most days, though it seemed to run pretty much nonstop in July.',
        e: "It's okay. I just want everyone comfortable.",
        u: 'Probably the same.',
      },
      dust: {
        s: 'Some, yes.',
        f: "A lot, honestly. I dust on Saturday and by Wednesday there's a film on everything.",
        e: "It's exhausting. It feels like I'm cleaning just to stay even.",
        u: "Me chasing dust, him sneezing every morning, our little one stuffy all summer. I hadn't thought about it being the AC.",
      },
      comfort: {
        s: 'Not really.',
        f: 'The house is pretty even, maybe the back room is a bit warm.',
        e: "It's fine.",
        u: 'Same as now.',
      },
      bills: { s: "They're okay.", f: 'Around $300 in July.', e: 'We manage.', u: 'Same, I think.' },
      household: {
        s: 'Four of us.',
        f: 'My husband, our two kids and me.',
        e: 'My husband sneezes most mornings, and our youngest gets stuffy a lot.',
        u: 'More of the same, I suppose. I worry about the kids.',
      },
      repairs: {
        s: 'No.',
        f: 'Nothing major. I change the filter when I remember.',
        e: "It's been fine.",
        u: 'No idea.',
      },
    },
  },
  E: {
    key: 'E',
    title: 'The newer system',
    buyer: 'ready',
    track: 'both',
    age: 4,
    mood: 'neutral',
    brief:
      'System is 4 years old and runs great. No maintenance plan. You worry about protecting the warranty, but only say so if asked about the future or protecting it. Your home office in the back bedroom runs 4 to 5 degrees warm in the afternoon. You know what you want and like short, clear questions.',
    hidden: {
      fact: 'You worry about losing the warranty without maintenance',
      find: 'a question about protecting the system or the future',
      re: /protect|warranty|future|plan|keep it|last|maintain|maintenance/i,
      say: "Honestly, I worry about the warranty. I've been meaning to look into a maintenance plan, and I don't want to mess it up.",
    },
    script: {
      system: {
        s: 'Great, actually.',
        f: "Great. We put it in about four years ago and it's been running perfectly.",
        e: 'It does its job.',
        u: "Should be fine, it's new.",
      },
      comfort: {
        s: 'Pretty much.',
        f: "The back bedroom, our office. By three it's stuffy, maybe four or five degrees warmer than the rest of the house.",
        e: "I'm sweaty on Zoom calls, and I get less done after lunch. I turn it down to 72 and then the rest of the house freezes.",
        u: "Same thing. Me sweating through calls and a big power bill. I'd love to fix that office.",
      },
      bills: {
        s: "Higher than I'd like.",
        f: 'Around $350 in July, and I know part of that is me cranking it down for the office.',
        e: "It's money I'm spending on one room.",
        u: 'More of the same.',
      },
      dust: {
        s: 'Not too bad.',
        f: 'A little on the furniture after a week or so. Pretty normal, I think.',
        e: "It's fine.",
        u: 'Same.',
      },
      household: {
        s: 'Two of us.',
        f: 'My wife and me. I work from home nine to five.',
        e: "I'm the one who feels it in the office.",
        u: 'Same.',
      },
      repairs: { s: 'None.', f: "No repairs. It's four years old.", e: 'None.', u: 'Hopefully none.' },
    },
  },
  F: {
    key: 'F',
    title: 'Run it till it dies',
    buyer: 'driver',
    track: 'both',
    age: 18,
    mood: 'guarded',
    brief:
      'System is 18 years old. Your plan is to run it into the ground. Your 82-year-old mother lives with you and struggles in the heat; the last outage two days in 115 degrees ended with her at urgent care. You only share that if asked who lives there or who would struggle. You are short and direct.',
    hidden: {
      fact: 'Your 82-year-old mother lives with you and ended up at urgent care in the last outage',
      find: 'a question about who lives there or who would struggle in the heat',
      re: /who (lives|else|is home|in the house|would|has)|anyone .*(heat|struggle|hard)|hardest|struggle/i,
      say: "Well... my mom lives with us. She's 82, and the heat really gets to her. Last time it went out she ended up at urgent care.",
    },
    script: {
      system: {
        s: 'It works.',
        f: "It's an old one, but it got us through. I figure I'll just run it till it dies.",
        e: "For me? I'd manage. I can tough it out a few days.",
        u: 'Call somebody, I guess. Get it fixed or get a new one.',
      },
      household: {
        s: 'Three of us.',
        f: 'Me, my wife, and my mom lives with us.',
        e: 'It was awful. Took two days to get someone out. She got dizzy and confused and we took her to urgent care.',
        u: "Same thing, or worse. She's older now. Maybe I need to look at this before it breaks.",
      },
      dust: {
        s: 'Some.',
        f: "More than I'd like. The vents have that gray fuzz around them.",
        e: "It's annoying. I'm dusting all the time.",
        u: 'More coughing, more dusting.',
      },
      bills: {
        s: 'Not great.',
        f: 'July was close to $450. It keeps creeping up.',
        e: 'We cut back on eating out.',
        u: "Bills keep going up and I'm still waiting for the thing to die.",
      },
      comfort: {
        s: 'It keeps up.',
        f: 'It keeps up, mostly. The back bedroom gets warm.',
        e: 'We get by.',
        u: 'Same.',
      },
      repairs: {
        s: 'A few.',
        f: 'A couple of small ones. Nothing big.',
        e: 'It adds up.',
        u: 'More of them, probably.',
      },
    },
  },
};
const QE_MOODS = ['guarded', 'neutral', 'warming', 'open'];
/** The scripted homeowner's answer to the rep's line, for a card and this practice state (does not change the state). */
function qeScriptAnswer(card, repText, s) {
  const t = String(repText || '').trim(),
    c = QE_SCENARIOS[(card && card.key) || card] || QE_SCENARIOS.A;
  const flags = qeReviewRep(s && s.lastAnswer, t, s || {}).map(f => f.type);
  const q = flags.includes('stacked') // a stacked question: they answer the last part
    ? t
        .split('?')
        .map(x => x.trim())
        .filter(Boolean)
        .pop() || t
    : t;
  const mood = (s && s.practice && s.practice.mood) || c.mood || 'neutral';
  const revealed = !!(s && s.practice && s.practice.hidden);
  if (!/\?/.test(t) && !/^tell me more/i.test(t))
    return { answer: mood === 'guarded' ? 'Okay.' : 'Mm-hm.', revealed_hidden: false, mood };
  if (/okay if|ok if|would you (still )?(want|like)|can i (show|ask)|let you know/i.test(q) && !c.hidden.re.test(q))
    return {
      answer: mood === 'guarded' ? "...Sure, I guess. As long as it's not a sales pitch." : 'Sure, go ahead.',
      revealed_hidden: false,
      mood: QE_MOODS[Math.min(3, QE_MOODS.indexOf(mood) + 1)],
    };
  if (!revealed && c.hidden.re.test(q) && !flags.includes('closed') && !flags.includes('leading'))
    return { answer: c.hidden.say, revealed_hidden: true, mood: QE_MOODS[Math.min(3, QE_MOODS.indexOf(mood) + 1)] };
  const lib = qeMatchLibrary(q, s || { month: null });
  const topics = qeTopicsOf(q);
  const prevTopic = s && s.lastAnswer && s.lastAnswer.topic;
  const topic =
    (lib && lib.must && lib.topic) ||
    (lib && c.script[lib.topic] && lib.topic) ||
    topics.find(k => c.script[k]) ||
    (prevTopic && c.script[prevTopic] ? prevTopic : null) ||
    'system';
  const row = c.script[topic] || c.script.system;
  if (flags.includes('closed') || flags.includes('leading'))
    return { answer: row.s, revealed_hidden: false, mood: mood === 'open' ? 'warming' : mood };
  if (mood === 'guarded') return { answer: row.s, revealed_hidden: false, mood: 'neutral' };
  const rung = (lib && lib.rung) || qeRungOf(q);
  const T = s && s.topics && s.topics[topic];
  const ans =
    rung === 'future' || rung === 'tie' ? row.u : rung === 'effect' ? row.e : T && T.opened && !rung ? row.e : row.f;
  return { answer: ans, revealed_hidden: false, mood: QE_MOODS[Math.min(3, QE_MOODS.indexOf(mood) + 1)] };
}
/** Does this rep question find the card's hidden fact? (The AI's claim is checked against the same rule.) */
function qeFindsHidden(card, repText) {
  const c = QE_SCENARIOS[(card && card.key) || card];
  return !!(c && c.hidden.re.test(String(repText || '')));
}
/** The practice score, 100 points, from the engine state after a practice run. */
function qePracticeScore(s) {
  const b = QE_BUYERS[s.buyer] || QE_BUYERS.neutral,
    reps = s.log.filter(l => l.who === 'rep'),
    qs = reps.filter(l => /\?/.test(l.text) || /^tell me more/i.test(l.text));
  const count = k => reps.reduce((n, l) => n + l.flags.filter(f => f === k).length, 0);
  const lines = [];
  const L = (key, label, pts, max, why) =>
    lines.push({ key, label, pts: Math.max(0, Math.min(max, Math.round(pts))), max, why });
  const must = b.must.filter(k => s.topics[k] && s.topics[k].asked);
  L(
    'must',
    'Must-asks for this buyer',
    (25 * must.length) / b.must.length,
    25,
    `${must.length} of ${b.must.length} asked` +
      (must.length < b.must.length
        ? ': missed ' +
          b.must
            .filter(k => !must.includes(k))
            .map(k => QE_TOPIC_LABEL[k])
            .join(', ')
        : '')
  );
  const top = qeTopPain(s),
    T = top && s.topics[top],
    tr = T ? QE_RANK[T.rung] || 0 : 0;
  const others = Object.keys(s.topics).filter(
    k => k !== top && k !== 'general' && (QE_RANK[s.topics[k].rung] || 0) >= QE_RANK.effect
  ).length;
  L(
    'ladder',
    'Dug three deep',
    (tr >= 3 ? 15 : tr === 2 ? 10 : tr === 1 ? 5 : 0) + Math.min(10, others * 5),
    25,
    top
      ? `Top pain (${QE_TOPIC_LABEL[top] || top}) reached ${T.rung || 'no rung'}; ${others} other ladder${others === 1 ? '' : 's'} past facts`
      : 'No pain uncovered yet'
  );
  const bad = qs.filter(l => l.flags.includes('closed') || l.flags.includes('leading')).length;
  L(
    'open',
    'Open, neutral questions',
    qs.length ? (20 * (qs.length - bad)) / qs.length : 0,
    20,
    `${qs.length - bad} of ${qs.length} questions open and neutral`
  );
  const one = count('stacked') + count('trailing_or');
  L(
    'one',
    'One question, then stop',
    10 - 5 * one,
    10,
    one ? `${one} stacked or trailing "or"` : 'Every question stood alone'
  );
  const cur = count('move_on') + count('telling') + count('skipped_rung');
  L(
    'curious',
    'Stayed curious',
    10 - 5 * cur,
    10,
    cur
      ? `${count('move_on')} move-on, ${count('telling')} telling, ${count('skipped_rung')} skipped rung`
      : 'No move-ons or telling'
  );
  const hid = !!(s.practice && s.practice.hidden);
  L('hidden', 'Found the hidden fact', hid ? 10 : 0, 10, hid ? 'Found it' : 'Not found');
  const total = lines.reduce((n, l) => n + l.pts, 0);
  const kinds = ['closed', 'leading', 'stacked', 'trailing_or', 'move_on', 'telling', 'skipped_rung'];
  const habits = kinds
    .map(k => ({ type: k, count: count(k), fix: QE_FIX[k] }))
    .filter(h => h.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2);
  return { total, lines, habits, questions: qs.length, hidden: hid, buyer: s.buyer };
}
/* @server-rules:end questions-practice */
