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

## Coming in the next upgrades

The builder and phone show purpose, psychology and key lines; exit tests gate each step with an override reason;
template drafts are shared between admins; the Question Engine gets this template's question library and the live
placeholders; the Prepare step shows the rep's weakest questions from their last visit; and engine-written questions
can be promoted into the library.
