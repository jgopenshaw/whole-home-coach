# The Whole-Home Visit template (0.50.0, questions 0.51.0, scorecard 0.52.0, turnovers 0.53.0)

The process in `WHOLE_HOME_VISIT.md`, as two built-in templates: one for **salespeople** and one for **technicians,
plumbers and electricians**. Both come from one source, `js/visit-template.js`, which is built on The Expert in the Room
(`js/expert.js`). A change to a part they share reaches both. Neither is switched on by itself: a leader picks it with
**Use on phones** in the Process builder. Every other template works as before.

## What each step does differently

| Step | On the iPad |
|---|---|
| 1. Prepare | They pick why the homeowner called (a lead card). The booking suggests one |
| 2. Arrive and connect | The first question comes from the lead card |
| 3. The introduction | Names every trade in Admin › Company details |
| 4. The upfront contract | Asks for the health check, and saves the yes or no |
| 5. Discovery | Six stages above the question: their reason, the bridge, the home story, every trade, open doors, and back to their reason (`QUESTION_ENGINE.md`). The areas nobody asked about always show |
| 6. Home assessment | What they called about first, then the other areas in the lead card's order. An area nobody asked about shows its question; the others show the homeowner's words |
| 7. Findings | The ratings. After a no, only what they called about |
| 8. Options | Salespeople: three options, no prices. Everyone else: the repair and the turnover |
| 9. The check-in | The same two questions |
| 10. The close | Salespeople: the estimate, and the table close. Everyone else: the price of the repair |
| 12. After the yes, or the no | The outcome and the next visit |

## The rules

- **A no to the health check** hides the other areas, the scorecard and the bundle. A later yes brings them back, with
  everything already written down.
- **No price shows before step 10,** and step 10 stays closed until both check-in questions are a yes.
- **Who may do what in step 6:** a heating and cooling technician does the full tune-up on heating and cooling. Plumbers
  and electricians work on their own trade and write down what they found and fixed. A salesperson approved for water runs
  the water test. Everyone looks only everywhere else. Salespeople who can sell heating and cooling also get the heat load.
- **Technicians, plumbers and electricians** see repairs in their own trade only, never a replacement price. Heating and
  cooling repair prices come from the template's price book (step 10 in the Process builder). Plumbers and electricians
  type the repair and the price they quoted.
- **The turnover** goes to the next person and to the console. See the next section.

## Turnovers (0.53.0)

A job is a replacement (`sale`), a water test (`test`) or a repair in another trade (`repair`). The first two go to a
salesperson approved for that trade, the last to a technician, plumber or electrician in it (`js/turnover-jobs.js`; the
database checks it again).

**The prompt.** One at a time, with every reason on it: they asked what a new one costs, a repair reached the limit
(Admin › Turnover rules), a system reached its age, something was found in a trade this person doesn't do, or it is a water
call. "Not now" puts it away; it waits in step 8. The words name a person only when one person is the clear choice, and
say a true thing about them only when a manager wrote one on the Team page.

**Setting it up.** Who, a day and a morning, afternoon or evening. The rep checks what goes to the next person, and can
change it. It can be changed or taken back until the second visit starts. With no signal it is saved on the iPad and sent
later.

**A repair at the limit.** Step 10 shows the repair price, "Set the visit" is the main button, and "They want it fixed
today" is the smaller one. Each time that one is used, the console's Turnovers page lists it.

**The next person.** Today shows the visit, and the handoff: why they called, their words, who decides, ages, photos,
ratings, the plan and what was promised. "Start this visit" copies it into the new visit. The person who sent it sees when
the visit is on the calendar and how it went. A technician never sees what the replacement sold for.

**Two salespeople.** The second one's projects go into the first one's bundle, and what the homeowner already bought still
counts toward the free bonus. In step 10 the first can hold the prices and bonuses open for 30 days or until the second
visit is done, whichever is later. If that visit is canceled, 30 days apply.

**A water call** can't be finished without a water test, a visit set with someone approved for water, or the homeowner's no.

## The scorecard, the home plan and the PDF (0.52.0)

Only after a yes to the health check. The field app draws them (`js/scorecard.js`, `js/scorecard-pdf.js`, `js/homes.js`),
so the template itself didn't change and doesn't need to be restored.

**Step 7, the scorecard.** One line for each area that was checked, healthy first; each heating and cooling system has its
own line. The rating is the one from step 6. The sentence comes from the biggest thing found, in plain words; when nothing
was found and age sets the rating, it says the system is working today and at risk of failure at its age. The rep can change
the sentence and pick the photo. If a new finding changes the built-in sentence, the changed one is dropped.

**Step 8, the home plan.** Where each item starts:

| Item | Column |
|---|---|
| Why they called | Now |
| Take care of it now, also when age is the only reason | Now |
| Plan for it, because of something found | Next 12 months |
| Plan for it, because of age alone | One to five years |
| Keep an eye on it | One to five years |
| Healthy | Not on the plan |

An item stays where the homeowner puts it, even when its rating changes later. The plan doesn't change the three options.

**Step 12, the PDF.** The scorecard on one page; the plan, how old each system is and the next visit on the other. It's made on
the device and handed to the share menu, or saved where there is none. The app doesn't send it to the homeowner itself.

**No prices.** Text with a price isn't taken on these screens, a price in other text is taken out, and the database refuses a
scorecard that has one.

**The next visit.** Starting a visit on this template looks for the home: the same last name and city, or a job number. It only
suggests; nothing opens until the person taps **Yes, this one**. Step 6 then shows each area's last rating, age and photo. An
area not checked today stays on the scorecard with its last rating and "Not checked today". The earlier visit keeps its own
scorecard as it was. Opening the last scorecard needs a signal the first time; everything else works without one.

## Lead cards (Admin › Lead cards)

Why homeowners call: tune-up, duct cleaning, attic insulation, repair or no cooling, replacement, plumbing or water
heater, water treatment, electrical. Each card sets the words for their reason, the first question, the bridge to the whole
home, what to check first, the order of the rest, and the job they called about in the bundle. Managers and admins add,
change, move, switch off and remove cards; platform admins set the starting list. Saved with `set_lead_cards` (checked and
logged). iPads keep a copy for when there is no signal. A visit keeps the card as it was when it was picked.

## The table close

The one place a price can move: step 10 of this template, for a salesperson, when price is the only open question.

1. They pick an option, type how much to take off and why it is real, and send it.
2. The request shows at the top of the console's **Live monitor** for whoever may answer. There is no phone alert yet, so
   the app tells the salesperson to call too.
3. Until someone says yes, the price stays the same. That includes no signal, no answer and a no.
4. The original price, the new price, the reason, who approved it and when are saved with the visit.
5. If they switch options, or the option's price changes, the price goes back and they ask again.

The most a price can move is a percent of the option's total before rebates (3 unless Admin changes it, 25 at most).
Managers and admins approve; Admin can add pod leaders, for their own pod. Nobody approves their own request. The database
enforces all of it (`ask_table_close`, `answer_table_close`, table `price_requests`), not the screens. In the demo with no
console open, a sample manager says yes after a moment.

## Tests

`tests/browser/turnovers-e2e.mjs`, `backend/tests/turnovers_test.sql`, `tests/browser/visit-template-e2e.mjs`, `tests/browser/visit-questions-e2e.mjs`, `tests/browser/scorecard-e2e.mjs`,
`backend/tests/home_scorecards_test.sql`, `backend/tests/visit_template_test.sql`, and the visit cases in
`tests/questions-unit.mjs` and `functions/rescore/score_test.ts`.
