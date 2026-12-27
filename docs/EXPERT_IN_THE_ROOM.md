# The Expert in the Room: In-Home Sales (12 steps)

A built-in process template for sales consultants (`field-app/js/expert.js`, shared with the console). Every company
sees it in the Process Builder, demo mode included. It is not switched on by itself: a leader picks it with
**Use on phones**, or copies it and edits it first.

It is fully generic. Anything company-specific is a company detail written as a placeholder, like `{{company_name}}`,
filled in once in **Admin › Company details** (see `ADMIN_CONSOLE.md`). Live placeholders like `{{reason_1}}` or
`{{top_pain}}` are filled from what the rep captures during the visit.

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

## Coming in the next upgrades

The Question Engine gets this template's question library and the live placeholders; the Prepare step shows the
rep's weakest questions from their last visit; and engine-written questions can be promoted into the library.
