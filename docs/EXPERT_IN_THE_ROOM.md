# The Expert in the Room: In-Home Sales (12 steps)

A built-in process template for sales consultants (`field-app/js/expert.js`, shared with the console). Every company
sees it in the Process Builder, demo mode included. It is not switched on by itself: a leader picks it with
**Use on phones**, or copies it and edits it first.

It is fully generic. Anything company-specific is a company detail written as a placeholder, like `{{company_name}}`,
filled in once in **Admin › Company details** (see `ADMIN_CONSOLE.md`). Live placeholders like `{{reason_1}}` or
`{{top_pain}}` are filled from what the rep captures during the visit.

The Whole-Home Visit is built on this template: a change to a step, capture, question or finish line they share reaches it
too (see `VISIT_TEMPLATE.md`).

## The three questions

Every customer is asking: **1. Are you the right company? 2. Do you have the right solution? 3. Is the price fair?**
(about 85% / 10% / 5% of the effort). They are named in step 4, built in every step, and closed on in step 10. They
are stored on the process (`questions3`) so every step can refer to them.

## The steps

| # | Part | Step | Earns | Question coach |
|---|---|---|---|---|
| 1 | Earn trust | Prepare | Q1 | off (checklist) |
| 2 | Earn trust | Arrive and connect | Q1 | on |
| 3 | Earn trust | Introduction | Q1 | on |
| 4 | Earn trust | Upfront contract | Q1, Q2, Q3 | on |
| 5 | Find the gap | Discovery | Q2 | on |
| 6 | Find the gap | Home assessment | Q1, Q2 | off (checklist) |
| 7 | Make it simple | Present findings | Q2 | on |
| 8 | Make it simple | Present options | Q2 | on |
| 9 | Commit | Check in before price | Q1, Q2 | on |
| 10 | Commit | Investment and close | Q3 | on |
| 11 | Commit | Objections and the office call | any | on |
| 12 | Commit | After the yes | Q1 | off (checklist) |

## What each step carries

Besides the usual title, goal, coach tip, checklist and live triggers:

| Field | What it holds |
|---|---|
| `part` | Earn trust, Find the gap, Make it simple or Commit |
| `earns` | Which of the three questions it builds (`q1`, `q2`, `q3`) |
| `purpose` | Why the step exists |
| `psychology` | Why it works |
| `keyLines` | Suggested wording, with placeholders |
| `checkIn` | What a yes to each of the three questions looks like in this step |
| `exit` | The gate to the next step: `text`, plus the checklist items that must be done, fields that must be filled and choices that must be picked |
| `watchOuts` | Common mistakes to flag |
| `captures` | What the app records in this step |
| `comm` / `qe` | A communication step: the Question coach is on, with its stage |
| `questionSet` | The step's questions in the library (`expert.<key>`) |

## Step guidance on the phone and in the builder (0.40.0)

Any template's steps can carry this guidance; the Expert template has it on every step.

- **Phone:** under the goal, chips show which of the three questions the step builds. Key lines sit under the next
  question. A line that needs the homeowner's words (`{{reason_1}}`, `{{top_pain}}`, …) waits until they are captured:
  the card says how many lines will appear and what to capture, then shows the line with their words in blue. A line
  written `If they say “…”: …` shows the homeowner's words as a small label above the reply. Company details show
  their value, or the amber “Fill this in” marker. “Why this step works” folds at the bottom of the step (purpose, why
  it works, watch-outs, and what a yes to each question looks like); it stays open or closed for the visit.
- **Builder:** the Step guidance card edits part, builds, purpose, why it works, key lines (with Insert menus for the
  homeowner's words and company details, put in at the caret), the check-in, watch-outs and what the app records. A
  step with no guidance shows a single “Add step guidance” button.
- **Live placeholders** and the capture fields that fill them are listed in `js/guidance.js` (`GUIDE_LIVE`,
  `GUIDE_FIELD_PH`); a field may also name its placeholder with `ph`.
- **AI:** the company name, story facts, story effect, promise and proof points from Company details are added to the
  company's approved facts for every AI call. Price ranges, the office call label, lead sources and appointment length
  are never sent.

## Finish lines (exit tests) (0.41.0)

Each step's `exit` says what “finished” means: `{on, text, done, filled, equals, sendBack}` (`js/exits.js`).

- **Phone:** the finish line shows under the goal, with a check once it is reached. Next before it is reached opens
  “Before you move on” with what is still open. “Finish this step” closes it; “Move on anyway” asks why (the homeowner
  moved us ahead, we covered it earlier, it doesn’t apply in this home, or something else with a few words).
- **Step 9:** a no on the company or the solution shows one tap back to the step named in `sendBack` (Introduction,
  Present findings). Going back clears that answer so it is asked again, and the send-back is noted.
- **Saved with the visit** in `field_data.exits`: reached, moved on with the reason, or sent back. Managers see a
  Finish lines section in the visit review.
- **Builder:** the Finish line card turns it on or off, sets the text, the items the app checks, what a pick's
  answer must be, and where another answer sends the rep. On for every step of this template (also copies saved
  before 0.41.0); off on other templates until a leader turns it on.

## Template drafts shared between admins (0.42.0)

Signed in as a leader, manager or admin, the Process Builder saves each template for the company a moment after an
edit (`save_template_draft`), and loads the company's drafts when the console starts and, at most once a minute, when
the builder opens (`list_template_drafts`). Code: `leader-console/js/drafts.js`; database:
`20261227000027_template_drafts.sql` (`rev`, `updated_by`).

- **Save line** under the template name: saved for your company (with the time), saving, offline (saved on this
  computer, catches up when back online), or demo (this computer only). Reps keep templates on their own computer.
- **Cards** say who changed each template last.
- **Two people, one template:** each save names the revision it started from. If someone saved in between, nothing is
  overwritten; the console asks: load their version, keep both (mine as a copy), or keep mine and replace theirs.
  A second computer that never saved a template takes the company's version unless it has newer edits, then asks.
- **Deleting** a template hides it for the whole company (`archive_template`); the row and its published versions stay.
- **Publishing** is unchanged and moves the revision on; the console picks the new revision up before its next save.

## The template's own questions (0.43.0)

The Question coach uses this template's own library on its steps (`js/questions-expert.js`): 187 questions, all marked
`source: 'seed'`. A step finds them through its `questionSet`. Other templates keep the general library.

- **Order:** each step goes through its parts (`QE_FLOW`), and each part asks one to three questions. The buyer type
  changes which wording comes first. An objection on any step is met with step 11's questions.
- **Placeholders** come from the visit's captures and from Company details. A question missing one uses its shorter
  wording, or is not shown. The Upfront contract lines never take a customer detail.
- **Words to say** (type `scripted`) show as “Say this”, with the question to ask after them, **Said it** and **Skip**.
- **Discovery** shows its parts above the question: Situation, Must-asks (with a count), The ladder, Outcome (with the
  buyer check), Qualify, Summary. The order is: what they just opened, a ladder still open, then the next part. Ticking
  a part's checklist item moves on. Budget and payment questions wait for Qualify.
- **Other bids and price, early:** step 2 has its own lines for “we're getting other quotes” and “it depends on your
  price”. Price is not worked before Qualify.
- **The partner question** (9.03) and its key line show only when the lead source picked in step 1 is marked as a
  partner in Company details.
- **The office call** (11.61 to 11.63) shows only when the company and the solution are both a yes and price is the only
  open question: the homeowner said nothing else is in the way, or the rep picked the price as the open question and ticked “isolate it”. Every one of its
  lines carries the reminder that any extra incentive must be real and within the company's rules. 11.63 quotes the
  upfront agreement, so it also needs that agreement.
- **Whole-home must-asks:** in the builder, Discovery's Question coach card has a switch for noise, hot water, water
  quality and electrical. Off by default; saved on the step as `qe.wholeHome`.
- **The AI's wording** is used only in Discovery, on the part the rep is in. The other steps keep the template's words.

Every question is checked against the six rules by `tests/questions-unit.mjs`. Two lines have an approved exception or
a changed wording: see the comments and `allow` in the file.

## Field captures (0.44.0)

What the homeowner says is kept in their own words with one tap, and later steps use it. Code:
`field-app/js/captures.js` (field app only). The words go in the template's own fields, so finish lines and key lines
work as before, and copies of the template work too.

- **The app suggests, the rep decides.** Each homeowner answer is read right after the Question Engine has read it. A
  suggestion waits in a “Heard just now” box with **Keep** and **Not this**. Nothing goes into the visit before Keep. With no
  audio, or with “Off, I'll type” in Settings, the rep types.
- **Step 1, lead source:** one tap from Company details. Optional. An empty list shows the “Fill this in” marker.
- **Step 2, why they called us:** up to three reasons.
- **Step 5, what bothers them:** up to three pains. The first is #1; **Make it #1** changes it. Each shows its ladder
  (the engine's rung for that topic) and what to ask next. The coach climbs #1 first, and the step's finish line waits for
  #1 to reach Future. Two pains on the same topic share one ladder.
- **Step 5, where and who, what they want:** rooms and people as chips. The room marked “start here” is where step 6 begins.
- **Step 8, priorities:** the paired questions show their two choices as buttons, with **Both matter** and **Skip**. The first
  priority is the one used in the key lines.
- **Discovery ticks its own checklist** as each part is finished. An item the rep unticks stays unticked.
- **Mirroring tip:** on the ladder, their last one to three words as a question. It never shows when they mention health, loss
  or money trouble (`QE_NO_MIRROR` in `js/questions-expert.js`), and the coach does not play those words back either.
- **Automatic filling** (`js/autofill.js`) no longer writes in the fields that hold their words. Short picks, such as
  Other bids and Timing, are filled only by phrases that clearly mean them.
- **Saved with the visit** in `field_data.captures`. Leaders see “What they told us” on the visit page, with the must-asks that
  were not asked. Older visits keep the short “In their words” list. The kept pains also replace the engine's guesses in
  `field_data.qe`, which the job notes, the follow-up email and later calls use.
- **Privacy:** these words never go to the learning store. See `DATA_PRIVACY.md`.

## The Prepare step (0.45.0)

Step 1 shows the rep a question from their last visit to ask better today. Code: `field-app/js/prepare.js` (field app
only). It draws the fields `e_better_q` and `e_recap`, so the finish line works as before, and copies of the template
work too.

- **What it reviews:** the latest sales visit in the last 30 days that has been scored since 0.45.0. One still being scored is
  skipped, so the visit before it shows, with its date.
- **Which questions:** up to two, each a different habit: a missed opening first, then leading, closed and two at once. How they
  are chosen: `QUESTION_ENGINE.md`, "The questions to ask better next time".
- **The better question** is one of the template's own, on the same subject. When none fits, the tip shows and the rep
  writes their own. “Write my own” is always there, with a gentle tip from the six rules.
- **Nothing to review:** a starter question. **Nothing weak:** their best question, and one a level deeper. **No signal:** the last
  review kept on this device, for this person only. **Demo mode:** a sample, marked as one.
- **During the visit** the question shows in the step whose question set has it (Discovery for the rep's own), under the Next
  question card. It never replaces the next question. It gets a check when the app hears it (60% of the words) or the
  rep taps it. Saying it on the Prepare step is practice and does not count.
- **Saved with the visit** in `field_data.prepare`. Leaders see “Prepared for this visit”; if the phone did not hear the
  question, the console looks for it in the transcript.
- **Privacy:** these questions never go to the learning store. See `DATA_PRIVACY.md`.

## Questions the coach wrote (0.46.0)

In Discovery the AI may word a better question than the template's. When a rep asks one, a manager can add it to the company's library, and every rep gets it.

1. **The phone keeps a clean copy** (`js/questions-written.js`). The homeowner's words, the person and the room become the blanks `{{quote}}`, `{{person}}` and `{{room}}`. What is left may only use words on a fixed everyday list (`QE_EVERYDAY`), may not repeat four words in a row the homeowner said, and may not touch health, loss or money trouble. If anything fails, nothing is kept. Only ladder and outcome questions are kept, and only with recording consent.
2. **The server checks it again** against the whole conversation (`writtenQuestions` in the `rescore` function) and saves it in `engine_questions`. It keeps nothing without consent or when the company has outside AI off.
3. **A manager or admin reviews it** in Admin > Question library, under Written by the coach: Add to library, Change wording or Not this one. Nothing is added by itself. The list gives totals, never the rep or the visit.
4. **An added question joins the Discovery questions** of this template for that company, with `source: engine` and `set: discovery` in `tenants.question_library`. It works without the AI, is held back when a blank can't be filled, and the learning loop ranks it (its uses are counted under its own id).

The same page lists the template's own questions by step. They are read only.

Deleting a visit deletes what it added to the review list. A question already in the library stays: it holds no customer words. New must-asks can't be added this way, and the AI writes no questions outside Discovery that could be.
