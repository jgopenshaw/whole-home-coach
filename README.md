# Whole-Home Coach

Real-time sales coaching for in-home service companies, built on the Pod Coach foundation (field app + leader console, live link, recording, coaching) with a whole-home inspection built in: the **Home Health sections**.

This is a separate product from Pod Coach. It runs side by side with it and shares nothing at run time: its own storage keys (`whcoach_`), live-link channel and encryption salt, pod code, offline cache, Android app id (`com.wholehomecoach.field`) and, once connected, its own Supabase project. Phones can have both apps installed.

## Home Health (new in 0.1.0)

`js/homehealth.js` (shared, identical in both apps) adds Home Health sections as process steps:

| Section | What the tech or rep records |
|---|---|
| Cooling & heating | System type, age, refrigerant, size, visual findings; technicians also amps, static pressure, capacitor |
| Air quality & return dust | Filter, filter condition, return plenum, blower wheel, conditions |
| Water heater | Type, age, condition |
| Water quality | Hardness, TDS, softener and its age, drinking water |
| Attic insulation | Type, three depth readings, condition (R-value calculated) |
| Heat load | Envelope inputs; block-load estimate and recommended size for each system, with a breakdown by heat source |
| Electrical panel | Brand (flagged brands capped as a safety item), age, service size, surge protection, condition |
| Home Score review | Every section scored 0 to 100 and weighted into one Home Score; each has a rating, worst first |
| Home Health bundle | The base job (what they called about), the projects the findings support, the free bonuses they unlock, and the estimate with rebates and the monthly payment |

- **Process builder (console):** add any section with "+ Home Health", switch any step on or off ("Turn step off"), and switch individual inspection items off. Publish sends it to phones as before.
- **Templates:** the technician template ("Whole-home tune-up visit") runs Air quality, Water heater, Water quality, Electrical and the Home Score review after the HVAC checks, with Cooling, Insulation and Heat load included but off. The sales consultant template ("Whole-home consultative sales") runs every section after the audit and the bundle before Good / Better / Best.
- **Several HVAC systems per home:** cooling and air quality are recorded per system; each system has its own square footage, attic exposure and floor, and its own heat load and sizing score.
- **Prices and bonuses (console > Admin > Bundles and bonuses):** see *Bundles, free bonuses and the estimate* below.
- **Coach:** each section shows "Coach suggests" moves built from the findings and what the homeowner said (dust tied to the return, hot rooms tied to the attic, hard water tied to the water heater, flagged panel as safety first, price isolation on the bundle).
- **Live monitor:** the phone sends its Home Score with its visit state; the console shows it on the visit.
- **Demo:** "Run sales demo" and "Run tune-up demo" walk through the Home Health sections with a sample two-system home and sample conversation.

| Folder | What | Runs on |
|---|---|---|
| `field-app/` | The app techs and reps use on the job: runs the leader's process step by step, records the whole conversation (with consent), live coach, checklist, options, ServiceTitan wrap-up | iPhone and Android (via `mobile/`), or a browser |
| `mobile/` | The field app as a native iOS and Android app, with the native recorder that keeps recording with the screen off | iOS 16+, Android 8+ |
| `leader-console/` | The pod leader's console: live monitor, Visits (recordings, transcripts, consent, scores, notes), Team, process builder, coaching, dashboards | Any computer browser (static site, e.g. Netlify) |
| [`website/`](website/README.md) | The marketing website: separate from the product, no sign-in, no database | Any browser (its own Netlify site) |
| `backend/` | Supabase: Postgres database with per-company security, sign-in, audio storage, recording and transcription function, de-identified learning store | Supabase (hosted) |
| `docs/` | [The Whole-Home Visit](docs/WHOLE_HOME_VISIT.md), [Question Engine](docs/QUESTION_ENGINE.md), [Admin console](docs/ADMIN_CONSOLE.md), [AI integration](docs/AI_INTEGRATION.md), [customer data and AI training](docs/DATA_PRIVACY.md), [recording and consent](docs/RECORDING_AND_CONSENT.md) | |
| `tests/browser/` | End-to-end browser checks of both apps against a recording fake backend, plus `homehealth-e2e.mjs` for the Home Health sections | |

## Full test pass and fixes (0.34.1)

- **No sample data on a real account, anywhere.** Signed in:
  - **Live monitor:** shows only real iPads on the pod code ("No visits live right now" when there are none) and the signed-in leader's own name.
  - **Dashboards and Call insights:** say they don't run on real data yet and link to Scoreboard and Visits.
  - **Coaching:** shows a visit's coaching only after a real visit. The console points to each visit page. The objection brainstorm and the sample role-play are demo only.
  - **Settings:** shows the real company, not the sample business units.
- **Process builder:** Home Health steps no longer fail to open, and their on/off switches are full size. The Home Health styles now load at start, not only on the iPad's steps.
- **Bigger tap targets:** Dismiss on coach prompts and Move up/down in the builder.
- **New tests:**
  - `tests/browser/ui-sweep-e2e.mjs`: every screen of both apps at iPad portrait, landscape and mini, and two laptop sizes. It checks for covered buttons, anything off the screen, cut-off words and buttons with no handler; `--clicks` also presses every kind of button.
  - `tests/browser/data-routing-e2e.mjs`: signed in, every screen reads the right tables and functions, opening a screen writes nothing, each save goes to its own table, and no sample data shows.

## Admin console (new in 0.34.0)

- A new **Admin** tab in the leader console. Managers and admins change what is checked on each whole-home screen: show, hide and reorder checks, reword checks and findings, choose who sees each one (technicians, comfort consultants or everyone), change scoring and add new checks. The iPads pick up the changes at sign-in.
- Company values, approved facts and the don't-say list, the question library and Home Health pricing moved here from Settings.
- Two levels: platform defaults for every company, and each company's own copy. The don't-say list combines both. Platform admins are added once in the SQL editor. See docs/ADMIN_CONSOLE.md.

## Heat load fix (0.53.1)

- Typing 0 for the wall R-value (no insulation) now counts as a bare wall, about R-4. Before, it was treated as R-13. Leaving it blank still assumes R-13.

## Turnovers, and how visits are run (new in 0.53.0)

- **One calm prompt when a job should go to someone else:** the reason, the words to say, and a time to set before leaving. It comes up when the homeowner asks what a new one costs, a repair reaches the limit, or a system reaches its age. A technician, plumber or electrician never sees a replacement price.
- **The next person knows why they're there:** Today shows the visit, and one page has the reason for the call, the homeowner's own words, who decides, ages, photos, ratings, the home plan and what was promised. "Start this visit" carries it all over.
- **Two salespeople, one bundle:** the first keeps the relationship, the plan and the bundle. The second adds their trade to it. The prices and free bonuses can be held for 30 days or until the second visit is done, whichever is later.
- **Every water call includes a water test,** or a visit with someone approved for water, or the homeowner's no.
- **Turnovers page in the console:** each one waits until the office taps "It's on the calendar".
- **The Scoreboard opens on "How visits are run":** completed checks, yeses to the check, turnovers with a time, and plans with a next visit, by role, plus the reviews and complaints that mention pressure (added by hand). The sales numbers are behind "Results".
- Migration `20261229000037_turnovers.sql`. See docs/VISIT_TEMPLATE.md, docs/ADMIN_CONSOLE.md and docs/DATA_PRIVACY.md. Tests: `tests/browser/turnovers-e2e.mjs`, `tests/browser/measures-e2e.mjs`, `backend/tests/turnovers_test.sql`.

## The scorecard and home plan (new in 0.52.0)

- **Step 7 is the homeowner's scorecard:** healthy areas first, with a rating, a photo, the age and one plain sentence for each. **Show them** opens a clean page to turn around. There is no number score on it.
- **Step 8 starts with the home plan:** now, the next 12 months, and one to five years. The app suggests a column for each item, and the homeowner decides the order. Healthy areas aren't on it.
- **Step 12 gives them both as a PDF,** whether they buy or not. It is made on the device, so it works without internet, and it opens the device's share menu.
- **The next visit to the same home opens the last scorecard.** The app suggests the home by last name and city, or by job number, and the person confirms it with the homeowner. Areas not checked today keep their last rating and its date.
- **No prices** on the scorecard, the plan or the PDF, whoever runs the visit. The estimate stays a separate page in step 10.
- **Company details** has a phone number for homeowners, printed on the PDF.
- Migration `20261229000036_home_scorecards.sql`. See docs/VISIT_TEMPLATE.md and docs/DATA_PRIVACY.md. Tests: `tests/browser/scorecard-e2e.mjs`, `backend/tests/home_scorecards_test.sql`.

## Questions for the whole home (new in 0.51.0)

- **Discovery in The Whole-Home Visit has six stages:** their reason, the bridge, the home story, every trade, open doors, and back to their reason. The coach never brings up the rest of the home before their reason is finished, or without a yes.
- **One question for each area,** in the order that fits why they called. Areas they already brought up are skipped, and the areas nobody asked about always show. What isn't asked at the table comes up in step 6 when that area opens.
- **Safety first:** no cooling or something unsafe holds everything else until it's handled.
- **Set up a salesperson:** technicians, plumbers and electricians get a prompt when the homeowner asks what a new one costs, a repair reaches the limit, or a system reaches its age. No price shows.
- The question score after the visit counts the same areas on the iPad, the console and the server. No migration.
- See docs/QUESTION_ENGINE.md. Tests: `tests/browser/visit-questions-e2e.mjs`, `tests/questions-unit.mjs`.

## The Whole-Home Visit template (new in 0.50.0)

- **Two new built-in templates** with the 12 steps: one for salespeople, one for technicians, plumbers and electricians. Both are built on The Expert in the Room. Neither is on until a leader picks **Use on phones**. The older templates work as before.
- **Lead cards:** in step 1 the rep picks why the homeowner called (the booking suggests one). It sets the first question, the bridge to the whole home and what to check first. Managers and admins edit them in **Admin > Lead cards**.
- **The health check** is asked for in step 4. A no keeps the visit on what they called about; a later yes brings the rest back.
- **Each person sees their part:** the full tune-up for heating and cooling technicians, the water test only for salespeople approved for water, look-only checks everywhere else. There is a new Plumbing area.
- **No price before step 10,** and only after both check-in questions are a yes. Technicians, plumbers and electricians never see a replacement price.
- **The table close:** in step 10 a salesperson can ask for a small, real change (at most 3% of the total). A manager answers on the console's Live monitor. Without a yes, the price stays the same.
- **Company details** has the trades you offer, how long the health check takes, and the table close's limit and approver.
- Migration `20261229000035_visit_template.sql`. See docs/VISIT_TEMPLATE.md. Tests: `tests/browser/visit-template-e2e.mjs`, `backend/tests/visit_template_test.sql`.

## Trades for each person (new in 0.49.0)

- **Team page:** each technician has one trade (heating and cooling, plumbing or electrical). Each salesperson has a list of the trades they are approved to sell (heating and cooling, plumbing, water, electrical, insulation). Only managers and admins change them, and never their own. Technicians start as heating and cooling. Salespeople start with none picked, and the page asks for them; until then nothing is held back.
- **"Your part of this visit"** on the iPad's start screen says what this person checks, prices and turns over. It uses the repair limit from Admin > Turnover rules.
- **The bundle** prices only the trades that salesperson can sell. Other projects the health check supports are listed "For another salesperson" with no price, outside the total and the tiers. A job they called about in another trade is turned over.
- The trades are kept with the visit and work with no signal. Managers and admins are not limited. In the demo, pick them in the field app's Settings.
- Migration `20261229000034_member_trades.sql`. `js/trades.js` is shared; see docs/ADMIN_CONSOLE.md. Tests: `tests/browser/trades-e2e.mjs`, `backend/tests/member_trades_test.sql`.

## Bundles, free bonuses and the estimate (new in 0.48.0)

- **Admin > Bundles and bonuses** replaces Home Health pricing. Managers and admins add, edit, reorder, switch off and remove projects, free bonuses and rebates, and set the tiers, the payment terms and how long an estimate stays good. It is saved in the database for the company; prices saved on a computer before are filled in, ready to save.
- **On the iPad** the rep picks what they called about (the base job). Each project added to it moves the homeowner up a tier. The app shows what they get free, what the next project unlocks, and lets the base job be the free item when Admin allows it. Nothing rated Healthy is suggested, and a bonus they don't need is not offered.
- **The estimate** lists each price, each free item with its real value, the total, rebates and the monthly payment. A rebate either comes off before payment or comes back to them as a check, as Admin sets it. Once shown, an estimate keeps its prices until it runs out.
- Migration `20261229000033_bundle_setup.sql`. The rules are in `js/bundles.js` (shared); see docs/ADMIN_CONSOLE.md.

## Ages, ratings and turnover rules (new in 0.47.0)

- **New rating names:** Healthy, Keep an eye on it, Plan for it, Take care of it now. The score ranges are the same.
- **Age counts as wear.** From an age you set, a system is never rated better than you choose, even with no fault found. A 10-year-old heating and cooling system is rated "Plan for it" and suggested in the bundle; before, that started at 13.
- **Admin > Turnover rules:** the age and lowest rating for five systems, and the repair limit that later upgrades use. Two levels, like the Home Health checks. Migration `20261229000032_turnover_rules.sql`.
- **Softener age** is a new check under Water quality.
- **The whole process** is in docs/WHOLE_HOME_VISIT.md; it is being built in seven upgrades, and this is the first.
- **Tests:** `tests/browser/turnover-rules-e2e.mjs`, `backend/tests/turnover_rules_test.sql`. See docs/ADMIN_CONSOLE.md.

## Questions the coach wrote (new in 0.46.0)

- **Your company's library grows from real visits.** When a rep asks a question the AI wrote in Discovery of The Expert in the Room, a copy with the customer details taken out goes to Admin > Question library. A manager or admin adds it, changes the wording, or says no.
- **Added questions reach every rep** on that step, fill in with each homeowner's own person or words, and work without the AI or a signal.
- **The same page shows the template's own questions**, by step.
- **Fixed:** a question the AI wrote now counts for the ladder and the must-asks, and its tag is readable on the dark card.
- **Privacy:** checked on the phone and again on the server; never in the learning store or another company. Migration `20261227000031_engine_questions.sql`.
- **Tests:** `tests/browser/written-questions-e2e.mjs`, `tests/questions-unit.mjs`, `score_test.ts`, `backend/tests/engine_questions_test.sql`. See docs/EXPERT_IN_THE_ROOM.md.

## Ask one better today (new in 0.45.0)

- **The Prepare step of The Expert in the Room** shows one or two weak questions from the rep's last recorded sales visit, why each was weak, and a better one from the template's own questions. One tap picks it, or the rep writes their own. No AI writes anything here.
- **During the visit** the question shows in the step it belongs to, under the next question, with a check once the app hears it or the rep taps it. The next Prepare step says whether they asked it.
- **Leaders** see “Prepared for this visit” on the visit page.
- **Fairer scores:** the template's own yes/no lines no longer count as closed or leading questions.
- **Privacy:** a rep's questions, weak or best, never go to the learning store. Migration `20261227000030_prepare_step.sql`, which also removes the earlier copies.
- **Tests:** `tests/browser/prepare-e2e.mjs`, `tests/questions-unit.mjs`, `score_test.ts`, `backend/tests/prepare_test.sql`. See docs/EXPERT_IN_THE_ROOM.md.

## The homeowner's words, kept with one tap (new in 0.44.0)

- **The Expert in the Room only.** The app suggests what the homeowner just said; the rep taps Keep or Not this. Reasons, up to three pains with a ladder each, rooms, people, what they want, priorities and the lead source.
- **Used later:** the key lines, the next question, the home assessment and the options use the kept words. The partner question shows only for partner leads.
- **Leaders** see “What they told us” on the visit page.
- **Privacy:** these words never go to the learning store. Migration `20261227000029_captures_stay_home.sql`.
- **Tests:** `tests/browser/field-captures-e2e.mjs`, `tests/questions-unit.mjs`, `backend/tests/captures_test.sql`. See docs/EXPERT_IN_THE_ROOM.md.

## The Expert in the Room asks its own questions (new in 0.43.0)

- **Its own library:** on that template's steps, the Question coach uses 187 questions written for it, in the order of the process. Other templates are unchanged.
- **Say this:** words to say, not a question, show on a light card with the question to ask next.
- **Discovery in parts:** Situation, Must-asks, The ladder, Outcome, Qualify, Summary. No budget questions before Qualify. A switch in the Process builder adds the whole-home must-asks (off by default).
- **The office call** shows only once price is the only open question, with a reminder that any extra incentive must be real and within the company's rules.
- **The ladder's last rung is now Fix** (it was the tie-back), also for the AI. Old data is read as Fix. Migration `20261227000028_fix_rung.sql`.
- **Tests:** `tests/questions-unit.mjs`, `tests/browser/expert-questions-e2e.mjs`, `questions` `next_test.ts`, `backend/tests/question_library_test.sql`. See docs/EXPERT_IN_THE_ROOM.md.

## The learning loop (new in 0.33.0)

- **What it learns:** after each scored call, `rescore` records which library questions were asked and whether each answer opened something (a vivid word, a number, a person, a past event, a worry). Question ids, buyer types and counts only, in `question_uses` (company silo; never the learning store; deleted with the visit).
- **How it uses it:** every phone and console reads `question_yield()` at sign-in. Once a question has 8 or more answers, the engine ranks it up to 3 points higher if it opens more than the company's average, or up to 3 lower if it rarely does; per buyer type once that type has 8 answers. The six rules, must-asks and hidden questions never change.
- **Settings > Question library:** "Learn from our calls" with the totals, and on each question what it opened ("working, asked more", "rarely opens, asked less", or "learning"). Managers can switch learning off; it is saved with the library.
- **Tests:** `backend/tests/question_learning_test.sql`, rescore `score_test.ts`, `tests/questions-unit.mjs`, `tests/browser/learning-e2e.mjs`.

## The discovery score after each call (new in 0.32.0)

- **Scored on the server:** after each full transcript, `rescore` saves a `discovery` scorecard: the conversation replayed through the Question Engine, out of 100: open questions, must-asks covered (for the buyer type), depth on the ladder, openings followed with a question, recap and #1 priority (sales), and habits. It keeps the best question asked (the employee's own words) and up to three missed doors as a moment and a topic, with the question to ask next time. No customer words are kept in the score.
- **Visit page:** the score by part, the best question and the missed doors ("They said: …", "Ask next time: …"), each with a play button.
- **My calls (phone):** "Your questions": the average discovery score and the trend against the 30 days before, the share of open questions, the two most frequent habits with the fix, and the must-ask most often missed, each with **Practice this**. Under each visit: its discovery score, best question and a missed opening. Reads `my_discovery()` (own visits only).
- **Practice this:** opens the practice card with that focus; the result says whether the habit showed up again (or the must-ask was asked).
- **Scoreboard:** a Discovery score tile (new with the Question Engine, so no baseline) and a weekly column.
- **Tests:** `backend/tests/discovery_test.sql`, rescore `score_test.ts`, `tests/questions-unit.mjs`, `tests/browser/discovery-e2e.mjs`.

## Questions in the leader console (new in 0.31.0)

- **Settings > Question library:** browse the questions the Question coach picks from, by stage. Hide any that don't sound like your company and add your own wording (stage, topic, ladder rung, sales or tech, best buyer types). Each new question is checked against the six rules as you type; only managers and admins edit. Saved with `set_question_library` (shape-checked and logged); every phone loads it at sign-in and checks each question again. Must-asks stay on every visit. Demo mode keeps it in the browser.
- **Live monitor > Ask this next:** one tap sends a question to the phone's Question coach: a dig into the homeowner's last words, or a must-ask not asked yet, worded for the buyer. Or write one (it must pass the six rules). On the phone it shows as the next question, marked "From <leader>", until it is asked and answered; one more than 5 minutes late is dropped.
- **Visit page > Questions:** their #1 priority and pains in their words, the upfront agreement, a ready rehash opener, and the questions asked replayed through the engine (how many, how many open, how deep each must-ask went, habits to work on).
- **Tests:** `backend/tests/question_library_test.sql`, `tests/questions-unit.mjs` (library checks), `tests/browser/console-questions-e2e.mjs`.

## Their words through the job (new in 0.30.0)

What the homeowner said stays with the job after the visit, in their words, never reworded into ours.

- **Saved with the visit:** their #1 priority, up to five pains in their own words (and who each affects), the upfront agreement (right company, right solution, fair price) and the buyer type, in `interactions.field_data.qe`.
- **Job notes:** an "In their words" block on every track.
- **Inspection tips (Home Health):** "You said “like an oven by five.” Can I show you something past the filter?" in place of generic lines.
- **Summary and follow-up email:** the AI gets their words; the email opens with their #1 priority as they said it, and when they agreed up front it shows with facts how the option meets the right company, the right solution and a fair price. Never pressure.
- **Rehash and follow-up calls:** the phone asks `earlier_words(job)` (latest earlier visit on the job, same company only, nothing else from it) and the Question coach opens with "When we met, you said “…”. Is that still going on?", then the other pains, then what changed, then which of the three held them back. The card shows what they said at the visit.
- **Defaults by track:** call center discovery qualifies a new lead, or becomes a follow-up when there are earlier words; inbound (CSR) calls have no Question coach unless a leader turns it on.
- **Tests:** `backend/tests/earlier_words_test.sql` (same company reads only the words; other companies, strangers: nothing; never in the learning store), followup `summary_test.ts`/`email_test.ts`, `tests/browser/their-words-e2e.mjs`.

## The AI words the next question (new in 0.29.0)

- **When it runs:** signed in, with recording consent and the company allowing outside AI. After each homeowner answer the card asks Claude Haiku (function `questions`, `action=next`, `QUESTIONS_MODEL`) for a better-worded question.
- **What it sends:** the step, the buyer type, the last 8 lines, the call state (must-asks, ladder, #1 priority, upfront agreement, their words) and the rules engine's pick.
- **Your rules come along:** your guiding principles, approved facts and don't-say list.
- **The guard,** on the server and again on the phone:
  - the same six rules
  - every quote must be the homeowner's own words
  - nothing on the don't-say list

  A question that fails is never shown.
- **On the iPad:** the rules question shows at once, and the AI's replaces it, marked **AI**, only if:
  - it arrives within 2.5 seconds
  - the rep hasn't asked anything yet
  - the homeowner hasn't said more

  At most one call every 6 seconds. Outside AI off, no consent, slow or failed: the rules question stays, with nothing shown. The demo is always rules only.
- **Nothing said is stored.** Each call leaves a `model_runs` row with no text.
- **Tests:**
  - `backend/supabase/functions/questions/next_test.ts`: the prompt, the guard, invented quotes, the don't-say list
  - `tests/browser/ai-question-e2e.mjs`: the swap, a leading answer kept out, slow, stale, the 6-second limit, blocked, no consent, demo

  See docs/QUESTION_ENGINE.md.

## Live Next question card, and presenting with their words (new in 0.28.0)

- **One next question on the visit screen** (`js/qecard.js`, shared), on every step with the Question coach on. It has:
  - the question in large type, its rung and a reason
  - other wording (softer and deeper)
  - **Asked it**, then "Pause. Count to three." until the homeowner answers
  - the must-ask dots for the buyer type, and their own words
  - one quiet habit chip at a time
  - **Quiet** to hide it
- **Built for the buyer type all visit.** It reads the Know your buyer pick again on every change.
- **No audio?** Tap the topic and the kind of answer, and the engine still picks the next question. Nothing is quoted from a tap.
- **Presenting with their words.** Every option check-in quotes a pain they named, and the #1 priority comes first. Example: "You said "like an oven by five o'clock". How would this be for your daughter?"
  - **Upfront agreement:** set it in the opening ("right company, right solution, fair price"), and go back to it at the close, one part at a time, with their priority in their words.
  - **#1 priority:** asked on the recap step and kept in their words.
  - **Present with their words:** a panel on the recap, options and close steps shows the priority, each pain in their words, who it affects, and the agreement.
- **Process builder:** a **Question coach** card on each step (on or off, and which questions it picks), published with the process. Built-in steps have defaults, so there is nothing to restore.
- **Live monitor:** shows each phone's question, dots, #1 priority, agreement and habits.
- **Practice cards:** card F no longer mentions the mother before the right question, card C no longer gives away the rattle, and card E's warranty answer fits any question that finds it.
- **Tests:**
  - `tests/questions-unit.mjs` (377 checks)
  - `tests/browser/qecard-e2e.mjs`

  See docs/QUESTION_ENGINE.md.

## Practice questions (new in 0.27.0)

- **Practice discovery before the call.** Field app > Coaching > **Practice your questions**, on every Coaching page. Pick a scenario card and the buyer type to practice against: Get to the point, Paint the picture, Step by step, Show the work, Ready or Disengaged. The six cards:
  - "It's fine"
  - The hot bedroom
  - The tune-up skeptic
  - The dust
  - The newer system
  - Run it till it dies

  Then ask your questions. The homeowner answers only what you ask, and the hidden fact on each card comes out only when a question finds it.
- **Coach after every question:**
  - the habit flag with a fix (closed, leading, stacked, trailing "or", move-on, telling, skipped rung)
  - a better question to try
  - **Coach, what next?** for the next question for this buyer
- **Score out of 100** (must-asks, three deep, open questions, one at a time, stayed curious, hidden fact), with the two habits to work on.
- **The AI plays the homeowner:** function `questions`, Claude Haiku 5.5, `QUESTIONS_MODEL_PRACTICE`. In the demo, with outside AI off, or when the AI is slow or fails, the scripted homeowner from the shared Question Engine plays it by the same rules.
- **Only the score is kept,** never what was said. Signed in, it goes to `practice_runs` (numbers and fixed labels only, RLS like commitments, never in the learning store). In the demo it stays on the phone.
- **Where it shows:** My calls shows this week's practice and the most common habit. The console's visit page shows the person's last 30 days of practice.
- **Setup:** deploy the new function `questions` (the deploy workflow does it) and the migration `20261220000020_practice_runs.sql`. It uses the same `ANTHROPIC_API_KEY`.
- **Tests:**
  - `tests/questions-unit.mjs`: the cards, the scripted homeowner and the score
  - `backend/supabase/functions/questions/practice_test.ts`
  - `backend/tests/practice_test.sql`
  - `tests/browser/practice-e2e.mjs`

  See docs/QUESTION_ENGINE.md.

## Question Engine core (new in 0.26.0)

- **One next question at a time, from the homeowner's own words.** `js/questions.js` (shared, identical in both apps) is the rules engine behind the coming live question card. It tags each homeowner answer: a surface answer ("it's fine"), a vivid word, a number, a person, a past breakdown, a workaround, a plan to wait, a self-link, a skeptic, a worry, a buying signal, an objection. It keeps their exact words as quotes, tracks the ladder (facts, effect, future) on each topic, and picks the next question. Pushback comes first, then the door they just opened, then an open ladder on a pain they named, then the must-asks (system, comfort, dust, bills, household), then outcome and a recap in their words.
- **Built for the buyer type, all visit long.** The Know your buyer read (`f_bstyle`) changes which wording wins, the word limit, whether permission comes first, and how far ladders climb. For example:
  - Get to the point: short and results-first.
  - Show the work: numbers and history.
  - Step by step: gentle, permission first, each person.
  - Ready buyer: fewer must-asks.
  - Disengaged buyer: no future-cost push unless they raise a worry.

  It follows the read when it changes mid-visit. The rules never change.
- **The six rules on every question:** open, one at a time, neutral, three deep, their words, permission. Also: 20 words at most, no telling, no budget outside a sales visit's qualify step, nothing sensitive.
- **The rep's habits are flagged with a one-line fix:** stacked, trailing "or", closed, leading ("are you happy with"), move-on ("got it" after an open door), telling, skipped rung.
- **The same rules on the server:** copied into `rules.gen.ts` by `scripts/gen-server-rules.mjs`, for later live AI checks and discovery scores.
- **Nothing on screen yet.** The live card, practice mode, the AI layer and the console come in the next upgrades. Tests: `node tests/questions-unit.mjs` (in CI) replays real role-play lines. See docs/QUESTION_ENGINE.md.

## Know your buyer (new in 0.25.0)

- **A new discovery step right after the opening of the sales process.** Five questions find the comfort problem and show how the homeowner decides, together. Two check questions confirm the read before presenting ("recommendation first, or how I got there first?", "short version or all of it?"); the answer beats the read.
- **Coach's read on the iPad**: pace (fast or measured) and focus (results or people) from what the homeowner says, the suggested buyer type (Get to the point, Paint the picture, Step by step, Show the work, or the Ready and Disengaged buyers), a backup style, each person in the room read separately, and the common misreads (a broken system, good manners, doubt, a bad past experience). It waits for two signals from two different answers on each read. It never uses job, age, gender or the house. The tech confirms the type with one tap or picks another.
- **The rest of the visit adapts**: on the summary, options, objections and close steps a card shows how to present to this buyer (open with, options, proof, price, pace, avoid, how to ask) and an opener for this home. Buyer-type triggers coach live (for example "no rounding or trust me" for a show-the-work buyer). Only the delivery changes: the inspection, sizing, recommendation, price and disclosures never do.
- **The AI adapts too**: the follow-up email and coach drafts are written the way this customer decides; the call review gives its own read and says whether the presentation fit.
- **It learns**: each visit saves the type, the reads and the question order (labels and counts only, never anyone's words, never in the learning store). Once a company has 20 visits with a type, the iPads ask the questions that settle the read fastest first, and the Scoreboard shows close rate per type and which way of presenting closes best.
- Built into the sales template (version 3). Any other template can add it from the Process builder with "+ Know your buyer". See docs/KNOW_YOUR_BUYER.md.

## Approved facts and the don't-say list (new in 0.24.0)

- **Settings > Approved facts about your company** (up to 8,000 characters): the only claims any AI may make about the company. Empty means no company claims at all.
- **Settings > Phrases we never use** (up to 50, each up to 120 characters, repeats dropped ignoring case): every AI avoids them. The follow-up email is also scanned (whole words, ignoring case, punctuation and curly apostrophes), and each hit goes first in "Check before sending".
- **Ethics** now also say: company claims only from the approved facts, and never reveal internal information. The call review flags both as risks. The built-in principles add "how we lead a visit".
- Managers and admins only, own company, every change logged, never in the learning store. See docs/AI_GUIDING_PRINCIPLES.md.

## Guiding principles and the follow-up email (new in 0.23.0)

- **Guiding principles for every AI that writes or judges** (summary, follow-up email, call review, coach drafts; not the clean-up). Three blocks:
  - the company's own text: Settings > AI guiding principles, at most 12,000 characters, managers and admins; blank = a built-in default that names no company
  - a fixed communication method
  - fixed ethics rules

  See docs/AI_GUIDING_PRINCIPLES.md. Saving the built-in text unchanged keeps the company on the built-in.
- **Follow-up email:** after the summary and the review, Sonnet writes an email built on what mattered most to the customer: subject under 60 characters, plain text, 120 to 250 words, no exclamation marks. It comes with notes for the tech: what it answers, the customer's three questions, concerns to have ready (with a guiding question each), and what to check before sending. A follow-up already sent is never rewritten; if the call fails, the summary's shorter email stays. It has its own card on the phone, and the console shows it with the notes.

## Post-call review, model choices and the outside-AI switch (new in 0.22.0)

- **Post-call review on Claude Haiku:** one call per finished visit, run at the same times as the summary. It finds the customer's priorities, objections, buying signals, follow-ups, risks, a marketing profile without names, and steps not covered. On sales calls it also gives the 100-point scorecard per line, with a reason and a quote. The scorecard is totaled only when every line is scored, with tiers at 85 and 70. It is shown in the console's **Call review** card. Each run replaces only earlier AI rows.
- **Models:** Sonnet writes the summary, the follow-up and the coach drafts. Haiku does the transcript clean-up (was Opus) and the review. See backend/README.md to change them.
- **Outside AI off per company:** `tenants.outside_ai = false` stops the summary, the review, coach drafts and server transcription for that company. Audio is still stored. Set it with one line of SQL (backend/README.md).

## Coach drafts with leader approval (new in 0.21.0)

- **When a tech is waiting on the leader,** the live monitor shows a **Coach draft** under "waiting on your answer". It is written from the step's goal, items and talking points, the price book (only once it is marked as real; otherwise "Quote on site"), the last lines heard in the home, and this leader's own past replies.
- **The leader decides:** **Send** it, edit it first, type their own reply (recorded as replaced), or **Dismiss** it. Every outcome is saved, and the next drafts follow the leader's edits and typed replies. It copies their writing style only, never a voice.
- **Never drafted:** safety questions (the same words the phones flag).
- **Flagged "Check before sending":** discounts, prices outside the price book and promises.
- **A stats line** shows the last 30 days: drafts, sent as written, edited, not used.
- **Privacy:** saved in `copilot_drafts`, readable by that leader plus managers and admins, never in the learning store. Hidden without `ANTHROPIC_API_KEY`.

## Pilot scoreboard (new in 0.20.0)

- **A Scoreboard tab in the console:** week by week, Monday to Sunday in the company's time zone, for technician and sales visits:
  - **Close rate on opportunity calls.** An opportunity call is a sales consultation, or a technician visit where a replacement is a real option: heating and cooling or the water heater 10+ years old, the electrical panel 25+, or a replacement option shown.
  - **Average ticket.**
  - **Checklist completion.**
  - **Calls coached:** a live message or guide-back, a leader score, or a leader note.
- **Pilot to date** sits on top of the weekly rows, each set next to the baseline.
- **No assumed baseline:** every tile says "Baseline: not entered yet" until a manager or admin enters the company's own pre-pilot numbers and the pilot start date (**Enter baseline**). Blanks stay blank.
- **Who sees what:** pod leaders see their own pod; managers, admins and analysts see the company or any pod.

## My calls and 7-day commitments (new in 0.19.0)

- **A My calls tab on the phone.** It says "[Leader] sees the same scores and notes you see here." It shows this week's commitment and the week's totals (visits, average score, required items done). Below that are the last 30 days of visits, each with the score, the summary headline, one thing done well, one thing to work on, the leader's notes, "Reviewed", and whether the follow-up went out. Tap a visit for its summary and follow-up; an unsent follow-up can still be sent from there. Demo mode shows 3 sample visits, each marked "Sample".
- **Commitments.** A leader sets the week's commitment (with an optional focus area) on the console's visit page. A commitment sent over the live link from a 1-on-1 shows too; the newer one wins.
- **Who sees what:** the tech reads only their own. A pod leader writes for their own pod; managers and admins for anyone in the company. Never across companies.

## Review queue and the 6 AM email (new in 0.18.0)

- **Every morning at 6 AM Arizona** each pod leader gets one email covering yesterday, in the company's time zone (`tenants.settings.timezone`, default America/Phoenix). It lists up to 3 calls to review, each call once: a safety flag first, then the lowest score, then the most required items missed. Spare places go to other calls under 85 or with misses. Then the call to praise and the pod's checklist completion, per person. No customer names. No email on a day with no finished visits.
- **The same queue** sits at the top of the console's Visits page, with **Last day / Last 7 days** and a "Reviewed" marker (a leader scored the call or wrote a note). Each card and each email link opens the call (`#visit/<id>`).
- **The score used** is the best one: the leader's, then the full recording's, then AI, then the phone's.
- **The phone** now saves the required-items count for every track, technicians included.
- **Email setup:** repository secrets `RESEND_API_KEY` and `DIGEST_EMAIL_FROM` (or the health email's `HEALTH_EMAIL_FROM`). `CONSOLE_URL` turns each call into a link. Without the email secrets the workflow prints what it would have sent. Run it by hand from Actions > daily-digest, for a chosen day or as a dry run.

## Post-call summary and follow-up (new in 0.17.0)

- **After every real visit** Claude (Sonnet 5.5, low effort, a strict answer format) writes a summary from the transcript and the visit record: a headline; what the customer cared about, with a quote; findings, safety first, then now, soon and watch; the options with each price as it was presented and the one chosen; the decision and next step; and safety flags. It also writes a follow-up text (under 320 characters) and a short email, using first names and facts only, and never mentioning the recording or coaching.
- **When it runs:** after the full transcript is ready, when the visit is finished, and in the 10-minute sweep (which gives up on a visit after 3 failed tries). A summary written from the phone's live text is written again when the full recording arrives. A follow-up already sent stays as it was sent.
- **Phone:** the wrap-up shows "On the way" and checks every 15 seconds. Then it shows the summary and an editable draft with **Text it**, **Email it** and **Copy**. The tech's own messages or mail app opens. The app records how it went out, and the words as sent if they were changed. Demo mode shows a sample marked "Sample".
- **Console:** a "Summary and follow-up" card on each visit, with **Write it again**.
- **Privacy:** saved in `insights` and never in the AI learning store (a test checks this). Only the server writes AI rows: the tech can't edit or forge the summary. Who can mark the follow-up sent: the tech or their leader.
- **Off without `ANTHROPIC_API_KEY`:** the function answers "off", and the phone hides the card.

## Ethical sales psychology (new in 0.16.0)

- **Optional checklist items** in all four built-in processes (technician, sales, CSR, outbound), each with a "Psychology:" tip: ask permission and say "no" is fine; an implication question; the #1 priority in their words; good news first; a recap; the honest cost of waiting (once); label the concern; the right-to-cancel notice; a calm close; and on systems 10+ years old, the repair-vs-replace math. They are never required, and no existing step or item was reworded.
- **Live prompts:** the homeowner says they are worried (label it); leans toward waiting (cost of waiting, once); the rep talks through the options without a pause (new trigger kind "Rep talks without a pause"); a replacement pitch in the first 10 minutes.
- **Ethics guards:** pressure lines, scare talk and vague social proof get a prompt. On the sales scorecard each pressure or scare line costs 4 points on "Stayed calm" (8 at most). Labeling the concern earns 4 instead of 2 on "Isolated" when the objection was not fully isolated.
- **One place for the words:** every word list is in `js/psychology.js` (shared, loaded before the processes are seeded).
- **Picking it up:** the built-in templates are now version 2. In the builder, a saved built-in shows "A newer built-in version is available"; press **Restore built-in version** and publish.
- Have counsel confirm the right-to-cancel wording for each state you work in.

## Price book, job notes, checks before publishing, real coaching (new in 0.15.0)

- **Price book.** In the console builder, the options step has a Price book card: the three option names, the membership plan, the add-on, the replacement option (from age, what it includes, total, monthly, months, APR) and every check's repair price in one list. A check can be marked "Quote on site" (the built-in CO check is). The price book is published with the process.
- **No made-up prices on a real account.** Until a manager ticks "These are our real prices", a signed-in phone shows "Quote on site" on every option. Demo mode keeps its sample prices.
- **Job notes instead of a pretend sync.** A signed-in visit never says it synced to a field service system. The wrap-up shows job notes (equipment, concern and priorities, every test result with readings, recommendations, options and the chosen one, outcome, follow-up). "Finish visit and copy notes" saves the visit, copies the notes and records it as `copied`. Demo keeps its simulated sync.
- **Checks before publishing.** Problems block publishing (an unnamed step or item, a pick list with fewer than two choices, a low limit above the high limit, a step tied to system types that do not exist, two items with the same id). Warnings can be published anyway (a step with nothing to fill in, a trigger with no words or no prompt, an unpriced check, a price book not marked real). Each line has "Show me". The built-in templates are clean apart from the price book warning on the technician template until real prices are set.
- **Coaching from the real visit.** After a real visit the Coaching page gives three tips from the three weakest score lines. The role-play opens with the customer's own objection at its time, uses their top priority and the price book's option and plan names, and covers price, "think about it", spouse, other quotes and timing. Demo keeps its scripted story.

## Every visit scored again from the full recording (new in 0.14.0)

Before, call scores and "what matters most to the customer" were worked out only on the phone, from live text that stops when the screen goes off. The full transcript that arrives later was never scored, and the technician score's categories were fixed example numbers even on real visits.

- **One set of rules everywhere.** `js/scoring.js` (shared by both apps) holds:
  - the generic customer topics (comfort, energy bills, safety, reliability, budget, noise, air quality, water, timing)
  - customer priorities
  - talk time
  - step timing
  - the real 100-point technician score

  `scripts/gen-server-rules.mjs` copies it, with the scoring parts of `sales.js` and `tenancy.js`, into `backend/supabase/functions/rescore/rules.gen.ts`. CI fails if that copy is out of date.
- **Server re-scoring** (function `rescore`) runs after each full transcript, when the phone finishes a visit, and when a leader presses **Score again**. It saves the score marked as scored from the transcript, the customer's top priorities with the moments they said them, and talk time. Only the server can write transcript scores (a database trigger, tested).
  - **A visit with two recordings:** each recording uses its best transcript, shifted by when it started.
  - **Process steps:** each line belongs to the step the employee was on at that time.
- **Technician visit score, 100 points.** Each line comes with a reason and the call moment it came from:

  | Line | Points | What it looks for |
  |---|---|---|
  | Process adherence | 25 | Required items recorded |
  | Discovery | 15 | Their concern in their words; how long they plan to stay and who decides; open questions before the findings |
  | Listening for priorities | 15 | Came back to their top concern when presenting; recorded it; let them talk |
  | Presenting options | 20 | More than one option; every failed item backed by a reading, note or photo; monthly payments shown |
  | Objection handling | 10 | Asked what was behind it before answering; held the price before any discount |
  | Closing | 15 | Outcome recorded; asked for a decision; next step set |

  Tiers are 85 (strong) and 70 (developing). The phone uses the same rules on a real visit; only the demo shows its example card before the visit is run.
- **Customer priorities.** Only customer lines count; the employee raising a topic doesn't. A line said louder than that speaker's usual, or in a stressed tone, counts as emphasis. TV and other-room voices are left out.
- **No customer words in scores.** Score moments carry a time and a recording, never words; the console shows the transcript line at that moment. Scores go to the learning store as before; quotes stay in `priorities`, which never leaves the company's own tables.
- **Console Review card** on each visit:
  - the score and tier, and who scored it
  - what they did well and what to work on
  - the top customer priorities, each with a ▶ button into the right recording
  - options shown and chosen, and missed steps
  - talk time (share, longest stretch, talk-overs)
  - every score line with its moment
  - **Score again**

  The visit list shows the best score: the leader's own, then the full recording's, then the phone's.
- **Who may write which score:** techs may write only the phone's own score; before, a tech could also write one marked as the leader's. Leader scores need a leader. Transcript and AI scores come from the server only.
- **A recorded failed check now counts as done.** Before, every failed check a tech recorded counted against their process compliance.

## Transcripts know the trade's words and the company's words (new in 0.13.0)

Every transcription request (the full transcript after the call, and live text when it's on) tells Deepgram which words to listen for (keyterms). Three sources, most specific first:
1. **The company's own words:** leader console → Settings → **Transcript vocabulary**, one per line. Use it for brands you install, membership plan and offer names, and your own job words. Pod leaders, managers and admins can edit it; techs see it read-only. It's saved for the whole company through `set_vocabulary` (leaders only; cleans the list) and read with `get_vocabulary`.
2. **The visit's price book:** option names, membership plan, add-ons and replacement lines, once the process has one (Upgrade 13).
3. **Built-in terms for the visit's trades** (`backend/supabase/functions/recording/vocab.ts`):
   - heating and cooling: brands, parts and test words such as superheat, subcooling, static pressure, R-454B and SEER2
   - water heaters and plumbing
   - water treatment
   - electrical panels
   - insulation
   - indoor air quality

   HVAC is always included. Each Home Health section switched on in the visit's process adds its trade, and a whole-home visit gets every trade. When several trades apply, terms are taken in turn from each list, so every trade is represented.

**Limits:** duplicates (ignoring case) are dropped, and the list is capped at 90 terms and about 420 estimated tokens, under Deepgram's 500, company words first. An entry with commas or line breaks is split into separate terms, because Deepgram treats a whole value as one literal term. The list is cached 5 minutes per visit, and the number sent is logged on the transcription's model run. There's no extra cost.

## Live link: Supabase Realtime as a third path (new in 0.12.0)

The live monitor ran only over two free public relays (emqx, hivemq) with no uptime promise. On a network that blocks them, the leader saw nothing.

- **Third path:** once a person is signed in, the phone and the console also join a Supabase Realtime broadcast channel. It carries the same encrypted messages, so Supabase never sees their content, and nothing is stored. Messages that arrive twice (relay and Realtime) are dropped by their id. Guaranteed leader messages and their "got it" work over it too. If the relays can't load at all, the link runs on Realtime alone. `Relay.paths()` reports `{relays, realtime}`.
- **Private to each company:** the channel is private and named `whlive:<company id>:<pod-code hash>`. Migration `20261211000007_live_realtime.sql` adds rules on `realtime.messages`, so only signed-in, active members of that company can join, receive or send. Another company, someone not on a Team page, and a signed-out visitor are all refused. `backend/tests/realtime_test.sql` proves this. Pod Coach's version uses an open channel; this one doesn't.
- **Demo mode:** unchanged, relays only.
- **Setup:** none. Optional: in Supabase, Project Settings > Realtime, turn off "Allow public access" so only private channels can be used.

## Live link holds up on weak signal (new in 0.11.0)

Techs work in basements, attics and homes with one bar. See [docs/CONNECTIVITY.md](docs/CONNECTIVITY.md) for what each part does with weak or no signal.

- **The live view stays current:** only the newest visit snapshot is sent, and newer ones replace a waiting copy instead of queueing. Snapshots are compressed when the console can read them (about 14 KB becomes about 1.9 KB), and sent at most every 2 seconds on 3G or slower. On a 16 kbit/s line, the console now stays at most 5 spoken lines behind the phone, down from 13.
- **Faster reconnect:** a dead connection is found in about 20 seconds. The link reconnects at once when signal, a Wi-Fi/cell switch or the screen comes back.
- **Leader messages always arrive, once:** messages, guidance, discount answers, live prompts and the weekly focus are kept on the console and resent every 4 seconds until the phone confirms, for up to 30 minutes. The console shows "N messages waiting to reach the phone", and tells the leader to call if a message can't get through. The phone applies each message only once, even after a restart. A live prompt that arrives more than 5 minutes late is dropped.
- **Signal banner on the phone:** "No signal", "Weak signal: [leader] has not seen your visit for N minutes", or "No answer from [leader] yet". Nothing shows on a good connection. The console marks "Signal lost" after 45 seconds instead of 90.
- **Recorder in the browser:** each upload times out after 60 seconds, so one stuck upload can't block the rest.

## Pilot dry run plan (new in 0.10.0)

[docs/PILOT_DRY_RUN.md](docs/PILOT_DRY_RUN.md) is the two-day check before the first real customer is recorded. Day 1 is 17 tests on the techs' own phones against the real backend:
- install and phone setup
- a short visit, and a whole-home check with two systems
- a 90-minute visit with the screen off
- dead zone and weak signal
- a phone call, Android closing the app, and a restart mid-visit
- noise, asking the leader, and safety words
- updating, a refused row, the health email, and low storage

Day 2 is 4 tests with the pod leaders: pricing and publishing, the live monitor, reviewing a visit, and a coaching 1-on-1. Each test has a pass condition and says whether a failure blocks launch. There's a results table and a go/no-go rule at the end.

## App download link and update banner (new in 0.9.0)

The Android test build used to be only on a GitHub release of this private repository, which techs can't open on their phones.

- **Download link:** every signed build from `main` (`android-test-build`) is also uploaded to Supabase Storage at `https://<project>.supabase.co/storage/v1/object/public/app/whole-home-coach-field.apk`, along with `latest.json` (`{version, code, url, at}`). The link is printed on the build's summary page in GitHub Actions. Techs open it on the phone and install. There's no GitHub account and no Play Store involved.
- **Update banner:** the Android app reads `latest.json` when it opens and when it comes back, at most every 3 hours. If the build number is newer than its own, the Today screen shows **New version ready** with a **Download** button. The banner never shows while a visit is in progress, and it only offers `https` links. iPhone, the browser and demo mode don't check.
- **Storage bucket:** migration `20261211000006_app_downloads.sql` creates the public bucket `app`, which holds only APKs and JSON up to 150 MB. It's public on purpose: the APK holds only the public anon key, and access is decided by sign-in and row-level security. Only the service role (the build) can upload.
- **Setup:** repository secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (already used by the sweep and health report), and `ANDROID_SIGNING_KEY`. Only signed builds are published, so that each one installs over the last. Without them, the build still goes to the GitHub release as before.

## Daily health email (new in 0.8.0)

Before, nothing told anyone when something broke: a crash, a row the database refused, a recording that stopped, or a phone that stopped syncing.

- **Phones report problems:** app errors, rows the database refused, and recordings the phone stopped early. Reports carry error text, codes, ids and versions only. Before a report is queued, the phone removes email addresses, phone numbers, the row values a database error can repeat, and long quoted text. At most 30 reports an hour per phone.
- **Phones check in:** when the app opens, when it comes back, and every 10 minutes. A check-in records the app version, phone model, whether background recording is allowed, and how many updates and audio pieces are waiting or refused. There's one row per person.
- **Every morning at 7 AM Arizona time (14:00 UTC)**, `.github/workflows/health-report.yml` calls the `health` function. It sends one plain-text report per company covering the last 24 hours:
  - visits, and how many were recorded
  - recordings by status, and recordings stuck or failed in the last 7 days
  - problems the phones reported
  - phones with background recording off, with refused or waiting items, or not seen for a day
  - mixed app versions
- **Who sees what:** the tables are `client_errors` and `member_devices`. Company and person always come from the sign-in. Techs write their own rows but don't read them. Pod leaders read their pod, managers and admins their company, and nothing crosses companies. `health_report()` is for the service role only. `backend/tests/health_test.sql` proves this.
- **Setup:**
  - The morning job needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (the same as the sweep). The report always prints in the job's log.
  - To get it by email, add repository secrets `RESEND_API_KEY` (resend.com), `HEALTH_EMAIL_TO` (one or more addresses, comma-separated) and `HEALTH_EMAIL_FROM` (an address on a domain verified in Resend). `deploy-backend` copies them to Supabase. Without them, nothing is emailed and nothing breaks.

## Recordings never stay stuck (new in 0.7.0)

Before, the full transcript ran in the background of one request, and nothing retried it. A long visit could hit the time limit and stay "Transcribing" forever. A phone lost before it sent "finish" left the recording open. A transcription error was final.

- **Sweep every 10 minutes** (`.github/workflows/sweep-recordings.yml`, which calls the recording function with `?action=sweep`):
  - retries a transcript stuck for 20 minutes or more, or one that failed (up to 3 tries in all)
  - transcribes uploads that are complete but were never transcribed
  - closes a recording when the phone hasn't sent anything for 6 hours, and transcribes the pieces that arrived
  - marks recordings where no audio ever arrived
  - notes recordings with pieces still waiting on a phone after 2 hours
  - transcribes at most 2 recordings per run; the rest wait for the next run
- **Long visits:** the transcription service now fetches the joined audio from a 1-hour private link instead of the function sending the whole file, so long visits stay inside the function's limits.
- **Database** (migration `20261211000004_recording_sweep.sql`): `recordings` gets `status_at`, `attempts` and `last_chunk_at`, kept up to date by triggers. `recordings_to_sweep()` can be called only by the service role (the scheduled job), never by a tech, leader or admin, because it lists every company. `backend/tests/sweep_test.sql` proves this.
- **Setup:** uses the same repository secrets as the nightly audio cleanup, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The sweep does nothing until they are set. Without a Deepgram key, nothing is transcribed (as before).

## Android phone setup (new in 0.6.0)

Phone makers close background apps to save battery, which can stop a recording in the tech's pocket.

- **Settings → Phone setup** (Android only) shows *Allowed* or *Not allowed yet* for background recording, and the phone's make and model. **Allow** opens Android's own "Let app always run in background?" prompt. **Open app settings** opens the app's page in Android Settings. The card also shows the extra step for that phone brand (Samsung, Pixel, Motorola, Xiaomi/Redmi/Poco, OnePlus, Oppo/Realme, Huawei).
- When a recording starts on a phone that isn't set up, the app asks once a day.
- [docs/PHONE_SETUP.md](docs/PHONE_SETUP.md) is the 5-minute install-day checklist for each phone.
- The app asks for the `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` permission. That's fine for an APK installed directly. Google Play allows it only for some app types, so check before publishing there.

## The tech is told when a recording stops (new in 0.5.0)

Android can close the app partway through a visit, or the microphone can fail. Before, the tech wasn't told, and the "recording" notification could even stay on screen.

- **On the phone (Android app).** While a recording runs, the phone checks about every 3 minutes, even with the screen off, that the recorder is still alive and audio is still arriving. If it isn't, a loud notification says "Whole-Home Coach stopped recording. Tap to continue." If the microphone fails (or stops answering for 10 seconds), the recording is closed so everything recorded so far uploads, and the tech gets the same alert. Pressing Stop works as before.
- **In the visit.** The visit says "Recording stopped at 2:14 PM (reason). What was recorded before that is saved. Turn Record back on to keep recording this visit." The Record switch reads "Not recording · Stopped at 2:14 PM. Tap to turn it back on." One tap starts a fresh recording for the same visit. If the app was closed, this shows when it is opened again.
- **Audio not sent.** If the server refuses audio (for example the recording function is not deployed yet), the audio is no longer kept aside silently. Settings shows "Audio not sent" with a "Send audio again" button. The audio stays on the phone until it is sent.
- Android 14 and later don't let an app restart the microphone from the background, so the tech's tap is needed to resume.
- iOS: not covered yet. The iPhone recorder doesn't have the 3-minute check or "Audio not sent", and the app works as before there.

## The save queue never drops a visit (new in 0.4.0)

Every update the phone makes (visit, checklist answer, step, score, note) goes into a save queue on the phone and is sent when there is signal.

- **Where it lives.** The queue is kept in IndexedDB on the phone, so it survives the app closing, the phone restarting and dead zones. Anything left in the old localStorage queue (0.3.0 and earlier) is moved over once, the first time 0.4.0 opens. localStorage is used only if the phone has no IndexedDB. If the phone's storage is full, Settings says so: updates are then kept in memory, still sent, and the warning stays until they are safe.
- **Retries.** Lost signal, timeouts, server errors (5xx), "too many requests" (429) and expired sign-ins are retried for as long as it takes. The wait starts at 2 seconds and doubles up to 60 seconds. These are never dropped. The queue also tries at once when signal comes back or the app is reopened.
- **Timeouts.** Each request is cut off after 30 seconds and tried again.
- **Batching.** Updates waiting for the same table go in one request (up to 200 rows). When the same row was changed several times, only its newest version is sent.
- **Not saved.** Only two kinds of rows are set aside: rows the database refuses outright (for example a check that fails), and rows that get the same answered error 20 times (for example a visit row that is missing). A set-aside row does not hold up the rows behind it. Settings lists them under **Not saved** with a **Try again** button, on the phone and in the console.

## Real visits only (new in 0.3.0)

Signed in to a real account, the field app shows nothing made up:
- **Today** lists only the tech's own visits (from the database) and a **Start a new visit** form: job number from the field service system (saved as the visit's `external_job_id`), visit type, optional customer last name, city and state. The state sets the recording consent rules. The customer's name goes only to the locked `customers` table, never on the visit row or over the live link.
- **Coach questions** all go to the real pod leader. No scripted AI answers and no simulated leader reply. If the leader's console is closed the tech is told at once; if it is open and nobody answers within 2 minutes, the tech is told to keep going and call. Questions with safety words (gas, CO, carbon monoxide, smoke, sparks, shock, burning smell) are flagged as safety items.
- **Failed checks and CO readings** show as system notes, never as AI or leader messages.
- The pod leader's **real first name** is loaded at sign-in (the pod's active `lead` member) and used everywhere the app says who answers.
- Demo-only controls (Fill demo values, suggested questions, the demo conversation option, the Mock data flag) are hidden. The Home Health bundle shows "Quote on site" until the leader sets real prices.
- Demo mode (no backend settings) is unchanged. Tested by `tests/browser/real-visits-e2e.mjs`.

## Answers from the conversation (new in 0.2.0)

`field-app/js/autofill.js` reads every transcribed line (on-device speech, browser speech or the demo) against the questions on the current step and fills the answer boxes: numbers with their units (years, grains, ppm, microfarads, amps, inches, square feet, tons), choices said out loud (heat pump, R-410A, two story, no surge protector), checklist findings (weak airflow, popping, lights dim), pass or fail on checks, dates and times, and the homeowner's own words for notes fields. Each filled answer shows a "Heard" tag with the words it came from, and the transcript notes what was filled.

Typing always works. Settings > Answers from the conversation: **Fill automatically**, **Suggest, I confirm** (each heard answer waits under its question with Use and Skip; good for the first weeks) or **Off, I'll type**. An answer the tech typed or tapped is never overwritten by the conversation. Tested by `tests/browser/autofill-e2e.mjs`.

## Status (foundation: Pod Coach v0.6, December 2026)

- Without backend settings both apps run the demo exactly as before (sample data, nothing saved).
- With `SUPABASE_URL` and `SUPABASE_ANON_KEY` set in each app's `js/config.js`: people sign in with their work email and a 6-digit code, every visit is saved (consent, steps, checklist, transcript, coach events, options, scores), audio uploads in pieces and becomes a full transcript with speaker labels, and the console shows it all.
- Built and checked: database security tests, privacy tests, recording function tests, browser end-to-end tests, Android recorder compiled against the Android 15 framework. Native builds on real phones: through GitHub Actions (`.github/workflows/build.yml`), then on test phones.

## Setup

1. Backend: [backend/README.md](backend/README.md).
2. Phones: [mobile/README.md](mobile/README.md).
3. Leader console on Netlify, deployed from GitHub. No key is ever committed: the site's environment variables are copied into `js/config.js` at deploy time (`scripts/netlify-config.mjs`, run by `netlify.toml`).
   1. Netlify > **Add new site** > **Import an existing project** > **Import from Git** > GitHub > this repository.
   2. **Base directory:** `leader-console`. Leave the build command and publish directory as Netlify reads them from `netlify.toml` (the build command is `node ../scripts/netlify-config.mjs`, publish `.`).
   3. Deploy, then **Site configuration > Environment variables** > add `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Supabase > Project Settings > API: the project URL and the "anon public" key), and `FIELD_APP_URL` (the field app's https address, once it has one).
   4. **Deploys > Trigger deploy > Deploy site**, so the variables take effect. The deploy log shows `js/config.js: set ...; the app runs in live mode (Supabase)`.
4. Field app: a second Netlify site from the same repository. **Base directory:** `field-app`, with `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
   - Without any variables, both sites stay in demo mode exactly as before. A value with a quote, a backslash or a line break, or a URL that isn't `https://`, stops the deploy with a message, and the live site is left as it was.
   - Dragging a folder into Netlify still works: it skips the build, so `js/config.js` is used as it is in the folder.
   - A browser that already opened the site picks up new settings the second time it opens (the app opens from its offline copy first). The Android app gets its settings from its own build (mobile/README.md).
5. Use a new Supabase project for this product (not Pod Coach's), and your own Android signing secret in this repository's GitHub settings.

## Rules

- No "Fix-It" name anywhere in the software. Sample company: "Demo Home Services".
- Never show the names of outside sales methods or personality systems in the product (no named methodologies,
  no personality-type names). Buyer types use the plain labels in `js/buyer.js`.
- Anything company-specific in a template (name, story, promise, prices, the office call) is a Company detail written
  as a placeholder like `{{company_name}}` (`js/company-profile.js`), never typed into the template. The homeowner's
  words are live placeholders like `{{reason_1}}` (`js/guidance.js`); a line needing one not captured yet is held back,
  never filled with a made-up value.
- The Expert in the Room template lives in `js/expert.js`; step guidance (key lines, why it works) in `js/guidance.js`.
- Shared files are identical in both apps (`js/practice.js` is field app only): `js/scoring.js`, `js/core.js`, `js/sales.js`, `js/tenancy.js`, `js/services.js`, `js/coaching.js`, `js/relay.js`, `js/backend.js`, `js/homehealth.js`, `js/questions.js`, `js/qecard.js`. Change one, copy to the other.
- Keep this product separate from Pod Coach: never reuse its storage keys, pod code, app id or Supabase project.
- Never imitate or synthesize a real person's voice. Coach answers in the leader's writing style.
- Bump `APP_VERSION` in both `js/config.js` and `VERSION` in `field-app/sw.js` on each release.
