# The Question Engine

The Question Engine gives the rep or tech one next question at a time, built from what the homeowner just said and shaped to how this homeowner decides. It coaches questions only. It never writes a pitch, states a fact or invents a detail.

**Core belief:** customers believe what they say, not what we tell them. So the engine helps the homeowner name their own problems, who they affect, and what happens if nothing changes.

The code is `js/questions.js`, shared and identical in both apps. The server gets the same rules through `scripts/gen-server-rules.mjs`, in `backend/supabase/functions/rescore/rules.gen.ts`. The functions are pure: no screen, no network. The tests are in `tests/questions-unit.mjs` and run in CI.

Practice questions (below) is the first place reps use it. The live iPad card, the AI layer and the console come in later upgrades.

## The six rules

Every suggested question is checked with `qeCheckQuestion()`. A question that breaks a rule is never suggested.

| Rule | Instead of… | Try… |
|---|---|---|
| 1. Ask open questions | Is everything working okay? | What's the system doing that you wish it wasn't? |
| 2. One question, then stop | How old is it, any repairs, how are the bills? | How old is the system, roughly? (count to three) |
| 3. Stay neutral and curious | Are you happy with your power bills? | How do you feel about your summer power bills? |
| 4. Dig three deep | "Okay, great." (moves on) | How long has that been going on? |
| 5. Use their words | So you have a zoning imbalance. | You said the back bedroom is "an oven." |
| 6. Ask permission | You need a new capacitor. | Can I show you something I found? |

The engine also enforces these:

- **Length:** 20 words at most, and less for some buyer types (see below).
- **No telling:** no "we find…", "most systems…" or "you need…".
- **Budget:** budget questions only at the qualify step of a sales visit, and never on a tech visit.
- **Sensitive topics:** no probing of health, grief or money hardship.
- **Allowed yes/no questions:** permission ("Can I show you…?", "Is it okay if…?"), confirmation ("Did I get that right?"), choices ("…, or …?") and scheduling.

## The ladder

| Rung | Goal | For example |
|---|---|---|
| Facts | How big, how long, how often | How long has that been going on? |
| Effect | Who it affects and how | How is that affecting you? How does that affect your mom? |
| Future | The cost of doing nothing | If nothing changes, what does next summer look like? |
| Tie-back | Their words, back to them | You said "like an oven." If nothing changes, what does next July look like? |

## The must-asks

These are asked before the inspection, each in the wording for this buyer type.

| Topic | Default wording |
|---|---|
| System | How has the system been treating you this past summer? ("this summer" from June to September) |
| Comfort | Where in the home is it uncomfortable? |
| Dust | How much dust do you notice building up between cleanings? |
| Bills | How do you feel about your summer power bills? |
| Household | Who in the house has the hardest time when it's hot? |

Dust replaced allergies on purpose. Dust affects both the people and the system, so a later finding (a clogged coil, worn blower bearings, a dirty return) ties back to the homeowner's own words. Allergies and sneezing usually come up on their own.

## Buyer types change the questions, never the rules

The buyer read from Know your buyer (`f_bstyle`) goes into the engine with `qeSetBuyer()`. It is read again whenever it changes during the visit. It changes four things:

- which wording of each question wins
- how long questions may be
- whether permission comes first
- how far each ladder climbs

| Buyer | How the questions change | Word limit | Permission first | Ladders off their top pain |
|---|---|---|---|---|
| Not read yet | One open question, then let them talk | 20 | no | to future |
| Driver | Short and results-first: what it costs them, what it fixes | 12 | no | to future |
| Socializer | Warm and about people and moments; invite the story, then steer | 20 | no | to future |
| Relater | Gentle and unhurried; ask about each person; leave room | 20 | yes | to future |
| Analytical | Precise: numbers, dates, patterns, history | 20 | no | to future |
| Ready buyer | Confirm the why behind what they want; fewer must-asks (comfort, bills, household) | 14 | no | facts and effect only |
| Disengaged buyer | Low pressure, light and curious; no future-cost push unless they raise a worry | 14 | yes | facts only |

For example, the same must-ask comes out differently for each buyer:

- **Driver:** "Which room is the worst?"
- **Analytical:** "Which rooms run warmest compared to the thermostat?"
- **Socializer:** "Which room does everyone avoid on hot afternoons?"

Some things hold for every buyer:

- A person they name gets an effect question about that person first ("How does that affect your mom?").
- Their top pain is always climbed all the way.
- The six rules never change.

## What the engine listens for

`qeTagAnswer()` tags each homeowner answer. Every quote it keeps is the homeowner's exact words.

| Signal | Sounds like | Next move |
|---|---|---|
| Surface | "It's fine." "It runs." | Dig: "When was it last worked on?" Never "Oh, good." |
| Vivid word | "an oven", "nonstop", "a film on everything" | Keep the quote; ask the facts rung on it |
| Number | "5 or 6 degrees", "$900" | Keep it; ask the effect rung |
| Person | "my mom", "my daughter" | Ask the effect rung about that person |
| Past event | "it went out once, two days in 115" | Ask the effect rung, then future |
| Workaround | "I turn it down to 72", "bought a purifier" | "What have you tried so far?" |
| Plan to wait | "run it till it dies" | "That's an option. What's your plan if it goes out in July?" |
| Self-link | "about the time the noise started, now that I think about it" | Ask the effect rung right away |
| Skeptic | "just the tune-up", "not looking to buy" | Take the pressure off, then ask |
| Worry | "I don't want to mess up the warranty" | Ask the future rung on the worry |
| Buying signal | "I guess we'd need to look at it" | Stop digging: recap, ask what matters most, ask permission |
| Objection | price, think about it, spouse, other quotes, timing, "just repair it" | Ask a question, don't rebut |

## The rep's habits

`qeReviewRep()` flags the rep's own line. Each flag comes with a one-line fix.

| Flag | Example |
|---|---|
| Stacked | "How did it treat you this summer, last summer?" |
| Trailing or | "Is it running more than it used to, or?" |
| Closed | "Have you noticed any dust?" |
| Leading | "Are you happy with that?" |
| Move-on | "Got it." or "Oh, good." right after they opened a door |
| Telling | "We find most catastrophic failures start as small problems." |
| Skipped rung | Jumping from facts straight to future |

## How the next question is chosen

`qeNext()` takes the first of these that applies:

1. An objection or pushback was just raised → a question for that objection.
2. A buying signal → stop digging: the recap in their words, then what matters most.
3. A step that isn't discovery (frame, inspect, present, commit, turnover, follow-up) → that step's questions.
4. A Relater or Disengaged buyer, at the start → ask permission first.
5. A surface answer → dig on the same topic.
6. The answer opened a door → climb that topic's ladder.
7. An open ladder on a pain they named → go back to it.
8. A must-ask this buyer hasn't been asked → ask it in this buyer's wording.
9. Then the desired outcome, the recap in their words ("So you mentioned … Did I get that right?"), and "Of those, which matters most to you?"

Each result has these parts:

- the question and two alternates (one softer, one deeper)
- the rung, the topic and the stage
- a few-word reason ("They named someone")
- the buyer type and one line on how to ask this buyer
- `source: 'rules'`

A question already asked is never suggested again in the same visit.

## The library

`QE_LIBRARY` holds the built-in questions. Each one has:

- the stage, the topic and the rung
- the track: sales, tech or both
- tags: results, people, numbers, facts, gentle, story, short, confirm, curious
- the buyer types it fits best

Slots are filled only from what the homeowner actually said:

- `{quote}`: their words
- `{person}`: "your mom"
- `{season}`: "this summer" or "this past summer"

A question whose slot can't be filled is never offered.

Ids look like `ladder.any.effect.2` (with `s` or `t` before the number on sales-only or tech-only groups). They are kept for learning later. **Add new questions at the end of a group; never reorder.** The tests check that every library question passes the six rules.

## Practice questions

Field app > Coaching > **Practise your questions**. It is on every Coaching page: technician, sales and call center.

1. The rep picks a scenario card and the buyer type to practise against: the card's own type or any other.
2. A homeowner answers the rep's questions. The rep types, or speaks with the keyboard's microphone.
3. After each question Coach shows any habit flag with its fix, and a better question to try. A climbed rung gets a "nice, one level deeper".
4. **Coach, what next?** shows the engine's next question for this buyer, with the softer and deeper alternates.
5. **Finish and score** scores the run out of 100 and names the two habits to work on.

**Who plays the homeowner:**

- **The AI** (function `questions`, `action=practice`, Claude Haiku 5.5, `QUESTIONS_MODEL_PRACTICE`), when signed in and the company allows outside AI.
- **The scripted homeowner** in `js/questions.js` (`qeScriptAnswer()`) everywhere else: in the demo, with outside AI off, and when the AI is slow (9 seconds) or fails.

**The homeowner follows the same rules either way:**

- It answers only what was asked.
- A closed or leading question gets a short answer.
- A stacked question gets an answer to its last part.
- A statement gets "Okay."
- The hidden fact comes out only when a question finds it. The server also checks the AI's claim against the card's rule.
- It warms up when the rep is curious and cools down when they push.

### The cards

| Card | Situation | Buyer type | The hidden fact comes out with |
|---|---|---|---|
| A "It's fine" | 14 years old, still runs | Analytical | A question about repairs, service or what was spent ($900 in two years) |
| B The hot bedroom | 11 years old, the daughter's room 5–6 degrees warmer | Socializer | A question about how it affects her (couch half the summer, exams next year) |
| C The tune-up skeptic | 16 years old, cheap tune-up, expects an upsell | Disengaged | A curious question about what it does or sounds like (a new rattle) |
| D The dust | 9 years old, dust back in days | Relater | A question about who in the house is affected (husband sneezing, youngest stuffy) |
| E The newer system | 4 years old, runs great, no plan; the office runs warm | Ready | A question about protecting it or the future (the warranty worry) |
| F Run it till it dies | 18 years old, run it into the ground | Driver | A question about who lives there or who would struggle (82-year-old mother, urgent care) |

### The practice score

`qePracticeScore()` scores a run out of 100:

| Line | Points | What it checks |
|---|---|---|
| Must-asks for this buyer | 25 | Share of this buyer's must-asks that were asked |
| Dug three deep | 25 | The top pain's ladder (future = 15, effect = 10, facts = 5), plus 5 for each other ladder past facts (10 at most) |
| Open, neutral questions | 20 | Share of questions that were not closed or leading |
| One question, then stop | 10 | Minus 5 for each stacked question or trailing "or" |
| Stayed curious | 10 | Minus 5 for each move-on, telling line or skipped rung |
| Found the hidden fact | 10 | Whether the hidden fact came out |

**Saved:** the score, its six lines, the habit counts, the card, the buyer type and whether the AI played. Signed in, this goes to `practice_runs`. In the demo it stays on the phone.

**Never saved:** what was said. The table has no column that can hold words.

**Where it shows:**

- My calls: practice this week, the best score and the most common habit.
- The console's visit page: the person's last 30 days of practice, for their pod leader.
