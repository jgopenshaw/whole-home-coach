# The Question Engine

The Question Engine gives the rep or tech one next question at a time, built from what the homeowner just said and shaped to how this homeowner decides. It coaches questions only. It never writes a pitch, states a fact or invents a detail.

**Core belief:** customers believe what they say, not what we tell them. So the engine helps the homeowner name their own problems, who they affect, and what happens if nothing changes.

The code is eight files, `js/questions*.js`, shared and identical in both apps (the list is at the top of `js/questions.js`). The server gets the same rules through `scripts/gen-server-rules.mjs`, in `backend/supabase/functions/rescore/rules.gen.ts`. The functions are pure: no screen, no network. The tests are in `tests/questions-unit.mjs` and run in CI.

Reps use it in two places: the **live Next question card** on the visit screen, and **practice questions** on the Coaching page (both below). On live visits the AI can word the question better (below); these rules are its guard and its fallback.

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
| Fix | What solving it would change | If that were fixed, what would be different for you? |

Playing their words back ("You said 'like an oven'…") is a technique, not a rung: any rung can use it. Before 0.43.0 the
last rung was called the tie-back; a question or a visit saved with `tie` is read as Fix.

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

## The Whole-Home Visit: from their reason to the whole home (0.51.0)

This template asks in its own order (`js/questions-visit.js`, drawn by the field app's `js/visitask.js`). The process is
`WHOLE_HOME_VISIT.md`, "From their reason to the whole home". Every other template asks what it always did.

| Stage | What the coach asks | It moves on when |
|---|---|---|
| Their reason | The lead card's question, then the ladder on what they called about | The ladder reaches Fix, or the person taps "They're done talking about this" |
| The bridge | Their words back, then permission | A tap on yes or no. Never a guess from the transcript |
| The home story | How long here, how long they'll stay, what's been replaced, what's next | All four are asked |
| Every trade | One open question for each area, in this lead's order | Every area is asked, came up by itself, was tapped, or is left for the walk |
| Open doors | The ladder on a problem they opened up about, to Future, before the next area | Future, or nothing left to ask |
| Back to their reason | Their reason first, then what matters most | They say yes to the summary |

- **After that,** salespeople get the Qualify questions. Technicians, plumbers and electricians never do.
- **One topic per area.** "Upstairs is hot" and "it's loud" are both heating and cooling. A word that could mean several
  areas ("leak") counts only when the rest of the sentence says which.
- **A no to the health check** (step 4) leaves two stages: their reason, and back to it. A no to the bridge does the same
  and keeps their yes to the health check.
- **Safety and comfort first.** No cooling, or something unsafe, holds the bridge until the person taps "It's handled".
- **The order of the areas** is `LeadCards.talk`: the process's order, or the card's own once a manager changes its order.
- **The turnover prompt** (technicians, plumbers, electricians): they ask what a new one costs, a repair reaches the repair
  limit, or a system reaches its Turnover rules age. It never shows a price.
- **What is kept:** taps are flags in `field_data.data.v_q`, and the areas in `v_talk`. Neither holds their words.
- **The score** counts their reason and, after a yes, the other six areas. A tap doesn't count. Visits saved before 0.51.0
  have no `v_talk` and score as they did.
- **AI wording** is used only on the ladder, for heating and cooling or dust, and only when it stays on that area.

## Buyer types change the questions, never the rules

The buyer read from Know your buyer (`f_bstyle`) goes into the engine with `qeSetBuyer()`. It is read again whenever it changes during the visit. It changes four things:

- which wording of each question wins
- how long questions may be
- whether permission comes first
- how far each ladder climbs

| Buyer | How the questions change | Word limit | Permission first | Ladders off their top pain |
|---|---|---|---|---|
| Not read yet | One open question, then let them talk | 20 | no | to future |
| Get to the point | Short and results-first: what it costs them, what it fixes | 12 | no | to future |
| Paint the picture | Warm and about people and moments; invite the story, then steer | 20 | no | to future |
| Step by step | Gentle and unhurried; ask about each person; leave room | 20 | yes | to future |
| Show the work | Precise: numbers, dates, patterns, history | 20 | no | to future |
| Ready buyer | Confirm the why behind what they want; fewer must-asks (comfort, bills, household) | 14 | no | facts and effect only |
| Disengaged buyer | Low pressure, light and curious; no future-cost push unless they raise a worry | 14 | yes | facts only |

For example, the same must-ask comes out differently for each buyer:

- **Get to the point:** "Which room is the worst?"
- **Show the work:** "Which rooms run warmest compared to the thermostat?"
- **Paint the picture:** "Which room does everyone avoid on hot afternoons?"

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
4. A step-by-step buyer or Disengaged buyer, at the start → ask permission first.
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

Ids look like `ladder.any.effect.2` (with `s` or `t` before the number on sales-only or tech-only groups). They are kept for learning later. **Add new questions at the end of a group; never reorder.** The tests check that every library question passes the six rules. The Fix group keeps its old ids (`ladder.any.tie.2`), so what was learned about those questions is kept.

**The Expert in the Room has its own library and order** (`js/questions-expert.js`, 0.43.0). It is used only on that template's steps, and those steps never use `QE_LIBRARY`. The pains the rep keeps (`kept`, their #1 first) decide which ladder is climbed first (0.44.0). See `EXPERT_IN_THE_ROOM.md`.

## Practice questions

Field app > Coaching > **Practice your questions**. It is on every Coaching page: technician, sales and call center.

1. The rep picks a scenario card and the buyer type to practice against: the card's own type or any other.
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
| A "It's fine" | 14 years old, still runs | Show the work | A question about repairs, service or what was spent ($900 in two years) |
| B The hot bedroom | 11 years old, the daughter's room 5–6 degrees warmer | Paint the picture | A question about how it affects her (couch half the summer, exams next year) |
| C The tune-up skeptic | 16 years old, cheap tune-up, expects an upsell | Disengaged | A curious question about what it does or sounds like (a new rattle) |
| D The dust | 9 years old, dust back in days | Step by step | A question about who in the house is affected (husband sneezing, youngest stuffy) |
| E The newer system | 4 years old, runs great, no plan; the office runs warm | Ready | A question about protecting it or the future (the warranty worry) |
| F Run it till it dies | 18 years old, run it into the ground | Get to the point | A question about who lives there or who would struggle (82-year-old mother, urgent care) |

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

## The live Next question card

The card shows on every process step where the Question coach is on, under the step's goal and the buyer card.

**What it shows:**
- One question in large type, its rung, and a few-word reason.
- **Other wording:** the softer and deeper alternates.
- **Asked it,** or the rep simply asking it, moves on. Then the card says "Pause. Count to three." and waits until the homeowner answers. It never changes the question while they are talking.
- The must-ask dots for this buyer type.
- The homeowner's own words.
- At most one quiet habit chip, for 8 seconds, cleared on a new step.
- **Quiet:** hides it with one tap. Recording and the transcript keep running.

**It follows the buyer type all visit.** The Know your buyer pick (`f_bstyle`) is read again on every change, so the wording follows the buyer from the moment the type is set.

**No audio** (consent declined, or the phone set to typing): the rep taps the topic and what kind of answer it was. The choices are Fine / short, Gave a number, Named someone, Strong words, Worried, Wants to wait, Ready to look. The engine still picks the next question. Nothing is quoted from a tap.

**Which steps it is on.** Each step's process carries `qe: {on, stage}`, set in the console builder's **Question coach** card. Built-in steps have defaults, so no template change is needed:

| Track | Step | Question coach |
|---|---|---|
| Sales | Warm-up | Opening, then the upfront agreement |
| Sales | Know your buyer | Discovery |
| Sales | Discovery | Discovery |
| Sales | Audit | Show and ask |
| Sales | Summary | Recap in their words |
| Sales | Options | Options check-ins |
| Sales | Objections | Options check-ins |
| Sales | Close | Commitment |
| Tech | Arrive | Discovery |
| Tech | Review findings | Show and ask |
| Tech | Present options | Repair or replace |
| Tech | Close | Turnover to a comfort advisor |

Steps without a default (CSR and outbound tracks, the inspection steps, Home Health sections) are off until a leader turns them on.

**The live monitor.** The phone sends a small summary with its live snapshot: the question on screen, the rung, the must-ask dots, their words, the #1 priority, the upfront agreement and the habit counts. The console's live monitor shows it for each phone.

## Presenting with their words

The last part of the visit is built from what the homeowner said:

- **The opening (sales).** Once they have said why they called, the card asks for the upfront agreement: "If it's the right company, the right solution and a fair price, is there any reason we wouldn't move forward?" The answer is recorded:
  - **agreed:** a yes
  - **open:** a concern. The card says to find out which part before presenting.
- **The recap.** Their words back ("So you mentioned …. Did I get that right?"), then "Of those, which matters most to you?"
  - The answer becomes their **#1 priority, in their words**, filed under the pain it belongs to. A person they named earlier points to that pain: "my daughter" points to her hot room.
  - A bare "yes" is not a priority.
- **Options (`present`).** The card leads with the #1 priority, then checks the option against each pain in their own words, phrased for the buyer:

  | Buyer | Check-in |
  |---|---|
  | Get to the point, Ready | Does this fix "…"? |
  | Show the work | You said "…". How does this option handle that? |
  | Step by step, Paint the picture, with a person named | You said "…". How would this be for your daughter? |
  | Others | You said "…". How would this change that for you? |

  The other pains are the alternates. Then: "Which of these takes care of "…" best?"
- **The close (`commit`, sales).** Back to the upfront agreement, one part at a time:
  1. "Do you feel we're the right company to take care of this for you?"
  2. "Does this solution take care of "their #1 priority"?"
  3. "Does the investment feel fair for what it solves?"
- **Think it over.** "Is it the company, the solution, or the price you want to think through?"
- **The card's panel.** On the recap, options, close and objection steps it adds **Present with their words**: the #1 priority, each pain in their words (best quote first: strong words and numbers), who it affects, and where the upfront agreement stands.
- **Word limits.** Quoted words don't count toward the word limit: they are the homeowner's.

## The AI's next question (live visits)

The function `questions`, `action=next`, uses Claude Haiku 5.5 (`QUESTIONS_MODEL`). It writes the rep's next question when all of these are true:

- the rep is signed in
- the homeowner gave recording consent
- the company allows outside AI

**What it sends**, after each homeowner answer:

- the step and its stage
- the buyer type and the Know your buyer picks
- the last 8 conversation lines
- the call state: must-asks asked, ladder per topic, #1 priority, upfront agreement, their quoted words
- the rules engine's own pick

**The guard, on the server:**

- the same six rules as the phone (`qeCheckQuestion` from the shared rules copy)
- every quoted phrase must be words the homeowner actually said, not the rep
- nothing on the company's don't-say list

If the question fails, the answer is dropped (`status: guarded`). Alternates that fail are dropped one by one.

**On the iPad:**

- The rules question shows at once.
- The AI's question replaces it only if all of these hold:
  - it arrives within 2.5 seconds
  - the rep hasn't asked anything yet
  - the homeowner hasn't said more
  - it passes the six rules again on the phone
- It is marked **AI**.
- At most one call every 6 seconds.
- Off, blocked (outside AI off), no consent, slow or failed: the rules question stays and nothing is shown. In the demo it is always rules only.

**Data:**

- Nothing said is stored.
- Each call leaves a `model_runs` row (task `next_question`): stage, buyer, line count, rung and topic, or why it was guarded. No text.
- The company's guiding principles, approved facts and don't-say list shape the wording.

## Their words through the job

The engine's brief (their #1 priority, each pain in their best words, who it affects, the upfront agreement) does not end with the visit.

- `QEUI.record()` saves it with the visit (`field_data.qe`). Under the #1 priority's topic it keeps their own best words too, so the vivid line is not lost behind the priority answer.
- Job notes get an "In their words" block; Home Health tips quote them (`said(topic)`).
- The follow-up functions read it with `wordsOf()` (short strings, at most five pains, known agreement values only) and tell the writing AI to quote, not paraphrase.
- **Follow-up stage.** `Questions.setEarlier(state, words)` loads the earlier visit; on a `followup` step `qeFollowupNext` asks, in order: `followup.priority` "When we met, you said “…”. Is that still going on?", up to two `followup.pain.<topic>` "Last time you mentioned “…”. How has that been since?", `followup.changed`, and when they agreed up front `followup.contract` "Of the right company, the right solution and a fair price, which one held you back?". Each passes the six rules.
- The phone gets the words from `earlier_words(customer_ref, exclude)`: the latest earlier visit on the same job in the same company, those fields only.
- Step defaults are per track (`conf(step, track)`): call center `discovery` is `qualify`, or `followup` when earlier words exist; CSR steps are off by default.

## The company's library

`Questions.applyLibrary({hidden, added})` hides built-in questions by id and adds company questions; `Questions.library()` is what the engine picks from (`qePool`, library matching). Each added question must pass `Questions.libCheck`: a known stage, topic, rung and track, at most 160 characters, only the `{quote}` `{person}` `{season}` `{number}` slots, and the six rules (checked with the slots filled in). Company questions carry the tag `company` and score one point higher when they fit as well as a built-in one. Must-asks are separate and cannot be hidden.

Stored in `tenants.question_library`, changed only through `set_question_library` (managers and admins; shape-checked, logged as `settings.question_library_set`). It is company wording, not customer data, so everyone in the company reads it.

## Questions the AI wrote (0.46.0)

An AI question replaces the coach's own, so once asked it does that question's job: it reaches its ladder rung, ticks the must-ask it reworded, or covers the desired outcome (`qeWrittenJob` in `js/questions-written.js`). If the AI moved to another subject, the must-ask stays open. The AI does not reword the hot water, water quality and electrical must-asks.

In Discovery of The Expert in the Room, a ladder or outcome question the rep asked can join the company's library. How that works, and what is never kept, is in docs/EXPERT_IN_THE_ROOM.md. On other templates an AI question counts but is not kept.

## Ask this next (live monitor)

The leader's question reaches the phone as `{type:'qe_ask', text}` over the live link. `QEUI.leaderAsk(text, from)` makes it the next question (`source: 'leader'`), un-hides the card, and cancels any AI answer still on its way. The snapshot sends `lead: true` back so the monitor shows "Sent by you". Quick picks on the monitor: a dig into the homeowner's last words (10 words or fewer), then the must-asks not asked yet, worded for the buyer; all pass the six rules.

## The discovery score

`Questions.discoveryScore(lines, {track, buyer, month})` replays a whole conversation (`lines`: `{sp: 'R'|'T'|'H', text, at, ms}`) and returns `{total, tier, parts, questions, open, must, habits, best, missed, doors, followed}`. The server runs the same function (`rescore`, scorecard `discovery`); the console runs it on the visit page so each moment can be played.

| Part | Sales | Tech | How |
|---|---|---|---|
| Open questions | 20 | 25 | share of questions that pass the six rules |
| Must-asks covered | 25 | 25 | for the buyer type read on the visit |
| Depth (the ladder) | 20 | 20 | per pain: effect 2, future 3, fix 4, out of 12 |
| Doors followed | 15 | 15 | an answer with a vivid word, number, person, past event, workaround or worry, followed by a question about it |
| Recap and #1 priority | 10 | – | recapped; asked what matters most |
| Habits | 10 | 15 | 3 points off for each stacked, trailing "or", leading, closed, too long, telling, move-on, skipped rung, early budget |

Tiers: 85+ Strong discovery, 70+ Solid discovery, 50+ Developing, below 50 Surface only.

Best question: the open question whose answer opened the most (doors in the answer, plus its rung when the answer was a real one). Missed doors: up to three; each is a moment, a topic and the engine's next question at that moment with any quote replaced by "that". The answer to the recap or the #1 priority question is never a door, and neither are their last words.

The Expert in the Room's own yes/no lines ("Is this the one?") are not habits and count as open: `qeTemplateRow()` finds the line, `qeAllowed()` says which rules it may break (0.45.0).

### The questions to ask better next time

`discoveryScore()` also returns `weak` on sales visits: up to two of the rep's own questions, each a different habit, for the Prepare step of The Expert in the Room (0.45.0). `rescore` saves them in the discovery score.

- **Order (`QE_WEAK`):** a question asked right after an opening they missed, then leading, closed, two at once. A number alone is not a missed opening, and moving on after health, loss or money trouble is right.
- **`better`:** the id of an approved template question. `QE_BETTER` matches what the question is about, then `QE_BETTER_TOPIC` its topic. For a missed opening it is the next rung (`QE_DEEPER`). None fits: null.
- A question with painful words (`qePainful()`) is never kept.

## The learning loop

`discoveryScore()` also returns `uses`: each question the rep asked that matched a library question (`qeMatchLibrary`, 60% word overlap or more), whether it was answered, the doors in the answer, and whether it was a real answer. `rescore` stores them in `question_uses` (replaced on every run).

`Questions.applyYield(question_yield())` loads the company totals. In `qeScore`, `qeYieldBonus(id, buyer)` adds `round((opened rate − company average) × 10)`, capped at ±3, once the question has 8 answers (per buyer type when that type alone has 8). Off when the library's `learn` is false. Questions asked in the rep's own words that match no library question are not counted.
