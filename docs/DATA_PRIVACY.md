# Customer data and AI training

**Rule: no customer data reaches AI training. Everything else about the visit does.**

## Where each kind of data lives

| Data | Where | Goes to AI training? |
|---|---|---|
| Customer name, address, phone, email, ServiceTitan customer id | `customers` table, inside the company's own data area (silo) | **Never** |
| Raw audio | Storage bucket `recordings`, company silo; deleted after the retention period (`tenants.retention_days_audio`, default 730 days) | **Never** |
| Raw transcript | `transcript_segments`, company silo (the leader and the employee use it for coaching) | Only as a **redacted copy** |
| Names of people who agreed to recording | `consent_events`, company silo (legal record) | **Never** |
| Checklist results, readings, equipment, process steps hit or missed, objections, options shown and chosen, prices, outcome, scores, coach events, customer priorities | company silo | Yes, with any free text redacted |
| Post-call summary and follow-up draft (AI-written; may greet the customer by first name) | `insights` (kind `summary` and `communication`, source `ai`), company silo. The transcript and the customer's first name are sent to the Claude API to write it; Anthropic does not train on API data. Only the server writes these rows; the employee can edit the follow-up before sending it from their own phone | **Never** (a test exports a visit and searches the whole learning store for the text) |
| 7-day commitments (the habit a leader and an employee agree on) | `commitments`, company silo. The employee reads their own; their pod leader, managers and admins of the same company write them | **Never** |
| Coach drafts for the leader (AI-written replies to a tech's question during a visit, and what the leader did with them) | `copilot_drafts`, company silo. Readable by the leader it was written for and by managers and admins. The question, the step, recent lines heard and the leader's past written replies are sent to the Claude API to write it. Writing style only, never a voice | **Never** (a test exports a visit and searches the whole learning store) |
| Practice runs (practice questions: a scenario card, the buyer type practiced, the score, its six lines and habit counts) | `practice_runs`, company silo. Numbers and fixed labels only: what was typed or said in practice is never stored. The practice conversation goes to the Claude API (Haiku) to play the homeowner when the company allows outside AI. Read by the person, their pod leader, managers and admins | **Never** |
| Their words (the #1 priority, pains in their own words, who they affect, the upfront agreement, the buyer type) | `interactions.field_data.qe`, company silo, with the visit. Used for the job notes, the summary and follow-up email, and to open a later rehash or follow-up call on the same job (`earlier_words`: only those words, only within the company) | **Never** |
| Question uses (which library question was asked on a call, the buyer type, whether the answer opened something) | `question_uses`, company silo. Ids, labels and counts only, never words. Written only by the server; people see company totals through `question_yield()`. Deleted with the visit | **Never** |
| Questions the AI wrote and a rep asked (0.46.0) | A clean copy only: the homeowner's words, the person and the room are blanks, and every other word is on a fixed everyday list, checked on the phone and again on the server. On the visit (`interactions.field_data.written`) and in `engine_questions`, company silo. Written only by the server, with consent and outside AI on; managers and admins see totals, never the rep or the visit. Deleted with the visit. What they chose is in `engine_question_choices` (no text); one they add is in `tenants.question_library`, company configuration | **Never** (a test exports a visit and searches the whole learning store) |
| The live next question (Question coach with AI) | Nothing stored. While a visit has recording consent and the company allows outside AI, each homeowner answer sends the last 8 conversation lines, the buyer type, the call state (must-asks, ladder, #1 priority, upfront agreement, their quoted words) and the rules engine's question to the Claude API (Haiku) to word the next question. Only a `model_runs` row is kept (stage, buyer, counts, rung and topic; no text) | **Never** |
| Post-call review (AI): customer priorities, objections, buying signals, follow-up actions, risks, a marketing profile without names, steps not covered, the AI sales score | `priorities`, `insights`, `step_events`, `scores` (source/actor/scored_by `ai`), company silo. The transcript goes to the Claude API (Haiku) like the summary's | Priorities (topic, weight, rank), steps and scores only, redacted. Insights never |
| Outside AI switch per company (`tenants.outside_ai`) | When false, nothing of that company goes to Claude or Deepgram: no summary, review, coach drafts, server transcription or clean-up. Audio is still stored. Set by the operator per the customer agreement (`update public.tenants set outside_ai = false where slug = '...';`); a company admin cannot change it from the app | n/a |
| Follow-up email draft and its notes for the employee (what it answers, the three questions, concerns to have ready, what to check) | the visit's `communication` insight (`email_subject`, `email_body`, `email_notes`), company silo. Written by the Claude API (Sonnet); never sent by the server; not rewritten once sent | **Never** |
| The company's approved facts and don't-say phrases | `tenants.ai_company_facts`, `tenants.ai_avoid_phrases`, company configuration, no customer data. Read by the company, written by its managers and admins, every change logged | **Never** |
| The company's AI guiding principles | `tenants.ai_principles`, company configuration, no customer data. Read by the company, written by its managers and admins, every change logged | **Never** |
| Place and time | company silo (full) | Only the first 3 digits of the ZIP code (or the state) and the month |
| Who the employee is | `members`, company silo | Only a random pseudonym and the role |

Visits (`interactions`) point to the customer only by an internal id. The phone writes the customer to `customers` and keeps names and addresses out of the visit record itself.

## Buyer reads (know your buyer)

Table `buyer_reads`: one row per visit with the buyer type Coach suggested and the type the employee confirmed, the backup, pace and focus, how the customer asked to be presented to, and the order the discovery questions were asked in. Every text column takes only its fixed list of values (a check constraint), so no words, names or notes can be stored there. Read: the employee, their pod leader, managers and admins of the company. Write: the employee who ran the visit. Not part of the learning store. `buyer_learning()` gives each company counts only (per question, per type, per way of presenting). Tested in `backend/tests/buyer_reads_test.sql`.

## Table closes (0.50.0)

Table `price_requests`: one row each time a salesperson asks to change a price (the option, the original price, the amount,
the salesperson's reason, who answered and when). It is readable by the salesperson, their pod leader and the company's
managers and admins, written only through checked functions, deleted with the visit, and never copied to the learning store.

## Scorecards and home plans (0.52.0)

Table `home_scorecards`: one row for each visit where the homeowner said yes to the health check: the rating, age and sentence
for each area, why they called (and their words, when the rep keeps them), what was done, the plan and the next visit. No
prices. The customer's name isn't in it; the row points to the visit and the customer.

- **Photos:** one for each area, in the private `media` storage, in the company's own folder. Only people in the company can
  open them. Other photos taken on a visit stay on the device, as before.
- **Who can read it:** whoever can already see the visit. Someone starting a new visit can also find a home in their own
  company by last name and city, or by job number (`find_homes`), and open its last scorecard (`last_scorecard`), because the
  next person at that home needs it.
- **Never in the learning store,** and never sent to an AI service. A test searches the whole learning store for it.
- **Deleted with the visit or the customer.** The photos nobody uses anymore are removed by the daily clean-up (the
  `recording` function's `purge`).
- **The PDF** is made on the device. The app doesn't keep a copy or send it; the person sends it from the share menu.
- **Demo mode** keeps its last few scorecards on the device, without photos. A signed-in account never shows them.

## Turnovers, reviews and complaints (0.53.0)

Table `turnovers`: one row for each job handed to someone else: who sent it, who takes it, the day and time, and the handoff
(why the homeowner called, their words, who decides, ages, ratings, the plan, what was promised).

- **Who can read it:** the sender, the person it goes to, the pod leader of either one, and the company's managers and admins. The person it goes to can open the handoff, not the first visit's recording or transcript.
- **Prices:** a handoff to a technician, plumber or electrician never holds the bundle, and a technician who sent one never sees what it sold for. The database takes both out.
- **Deleted** with the first visit or the customer.
- **On the device:** a copy of the person's own turnovers is kept for when there is no signal, under their own sign-in.

Table `visit_feedback`: reviews and complaints a leader types in. Leaders, managers, admins and analysts read them; a pod
leader only their own pod's. The screen asks them to leave out names, phone numbers and addresses.

Table `visits_left_out`: practice visits left out of the measures.

None of the three is copied to the learning store or sent to an AI service. A test searches the whole learning store for them.

## The learning store

A separate database schema, `learning`, that the apps cannot read or write (no API access, no policies). Only the AI service, with the server key, reads it. A visit is copied there automatically when it is completed, and again when its full transcript with speakers is ready, **only** if the company's agreement allows it (`tenants.ai_tenant_coach` for the company's own coach; `tenants.ai_shared_learning` for the shared model, marked per row as `shared_ok`).

What the copy contains: `learning.interactions` (track, month, ZIP3 region, process version, outcome, sold amount, length, employee pseudonym and role, consent status), `learning.transcript` (redacted, speaker roles only: employee / customer), `learning.checklist`, `learning.steps`, `learning.options`, `learning.scores`, `learning.coach`, `learning.priorities`. All ids are random pseudonyms made with a secret per company, so rows cannot be traced back without that company's secret, and each company's data stays separable for its own coach.

Transcript text is only copied when recording consent was given, and only up to the moment a customer asked to stop.

**The homeowner's words the rep keeps or types are not copied (0.44.0).** `learning.is_their_words()` leaves out of `learning.checklist` every free-text answer on a step of The Expert in the Room (reasons, pains, rooms, people, what they want, priorities and the rest), also in a company's own copy; the lead source, which can name a partner; and, on any other template, a free-text answer whose label says it holds their words. Before 0.44.0 these were copied with names removed; migration `20261227000029_captures_stay_home.sql` also takes those earlier copies out. The visit keeps everything, inside the company. Tested in `backend/tests/captures_test.sql`, which searches the whole learning store.

**The employee's questions are not copied (0.45.0).** The discovery score keeps the employee's best question and up to two weak ones for their next Prepare step. A question can repeat what the homeowner said, so a trigger on `learning.scores` (`learning.no_question_words()`) removes their text on the way in. Before 0.45.0 the best question was copied with names removed; migration `20261227000030_prepare_step.sql` takes those copies out. A question that touches health, loss or money trouble is never kept as a weak one. Only the employee (`my_discovery()`) and people who can already open the visit see them. Tested in `backend/tests/prepare_test.sql`.

## Redaction

Every transcript line and every free-text answer that is copied is passed through `learning.redact`, which replaces:

| Found | Becomes |
|---|---|
| The customer's name, every person who agreed to recording, every staff member's name, the company name | `[NAME]`, `[EMPLOYEE]`, `[COMPANY]` |
| Names introduced in speech ("my daughter Melissa", "Mrs. Ortiz", "my name is Dana") | `[NAME]` |
| Phone numbers, emails | `[PHONE]`, `[EMAIL]` |
| Street addresses, apartment or suite numbers, ZIP codes said out loud | `[ADDRESS]`, `[UNIT]`, `[ZIP]` |
| Card numbers, Social Security numbers, account, policy, invoice numbers | `[CARD]`, `[SSN]`, `[ID]` |

Kept: equipment sizes and ages, model details, prices, technical readings, the conversation itself. Tested example (`backend/tests/learning_test.sql`):

> Hi [NAME], I'm [EMPLOYEE] from [COMPANY]. Is [NAME] home too? | Yes. Call me at [PHONE] or email [EMAIL], we live at [ADDRESS], zip code [ZIP]. | My card is [CARD] and my daughter [NAME] has allergies. Mrs. [NAME] next door replaced hers. | Your 36000 BTU unit is 14 years old; the 16 SEER2 option is $12,400.

**Limits.** Pattern-based redaction catches the identifiers above but cannot catch every possible one (for example an unusual name said in passing with no cue words). Two safeguards:
1. Every export gets a `review_score`; anything suspicious left (long digit runs, "@", "my name is ..." not redacted) plus a random 5% sample lands in `learning.review_queue` for a person to check before training.
2. Before training at scale, add a name-detection model (for example Microsoft Presidio or a fine-tuned NER model) as a second pass. That is a task for the AI team; the hook is `learning.redact`.

## Switching it off, forgetting a customer

- Company switches AI learning off: set both `ai_*` flags false; nothing new is exported. Remove what was exported with `learning.forget_interaction(id)` per visit (or delete the company's rows by `tenant_ref`).
- A customer asks to be forgotten: delete their `customers` row and recordings in the silo, and call `learning.forget_interaction` for each of their visits.
