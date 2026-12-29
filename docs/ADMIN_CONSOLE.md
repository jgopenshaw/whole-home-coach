# Admin console (0.34.0)

The **Admin** tab in the leader console holds everything a company sets up once and changes rarely:

| Tab | What it changes | Who |
|---|---|---|
| Company details | The details templates use in what reps say: company name, story facts and what they mean for the homeowner, the promise, proof points, lead sources (and which are partners), typical appointment length, price ranges, what reps call the office call, the trades you offer, how long the health check takes, the phone number printed on the homeowner's scorecard, and the table close (the most a price can move, and who approves) | Company managers and admins edit; everyone in the company reads |
| Home Health checks | The checks on each whole-home screen (Cooling & heating, Air quality, Water heater, Water, Insulation, Electrical load, Electrical panel, Plumbing) | Company managers and admins; platform admins for every company's defaults |
| Turnover rules | The age from which each system is never rated better than you choose, and the repair limit from which a repair goes to a salesperson | Company managers and admins; platform admins for every company's defaults |
| Lead cards | Why homeowners call, and what each reason sets on The Whole-Home Visit (see `VISIT_TEMPLATE.md`) | Company managers and admins; platform admins for the starting list |
| Values and phrases | Company values (guiding principles), approved facts, the don't-say list | Company managers and admins; platform admins for the defaults |
| Question library | The questions the Question Engine can ask | Company managers and admins |
| Bundles and bonuses | The projects a company bundles and their prices, the free bonuses by tier, rebates, the estimate's terms and the heat load conditions | Company managers and admins; platform admins for the starting list |

Settings keeps people, devices and connections. It points to Admin for the items above.

## Company details

Template text can use a company detail as a placeholder, written with double braces, like `{{company_name}}` or
`{{price_range_typical}}`. On the phone a filled-in detail shows its value. One that is empty shows as an amber
**Fill this in** marker, never as the raw placeholder; tapping it tells the rep where the detail comes from, and
**Remind my manager** adds an "Asked for by your team" tag next to that detail here (once a day per person, cleared
when the details are saved). A signed-in company starts with every detail empty; demo mode shows the sample
company's details, with three left empty so the markers can be seen.

The placeholders: `company_name`, `company_story_facts`, `company_story_effect`, `company_promise`, `proof_points`,
`lead_sources`, `typical_appointment_length`, `price_range_low`, `price_range_typical`, `price_range_high`,
`office_call_label`, `trades_offered`, `health_check_time`. Saved with `set_company_profile` (managers and admins, checked and logged); a direct edit of the
`tenants` row is refused.

## Turnover rules (0.47.0)

A system's rating is the worse of two things: its score (85 and up Healthy, 70 to 84 Keep an eye on it, 50 to 69 Plan for
it, under 50 Take care of it now) and its age rule. The number score itself never changes because of these rules.

| System | Standard age | Rated at least |
|---|---|---|
| Water heater, tank (also a heat pump water heater, or a type not picked yet) | 7 | Plan for it |
| Water softener | 8 | Plan for it |
| Heating and cooling | 10 | Plan for it |
| Water heater, tankless | 12 | Keep an eye on it |
| Electrical panel | 13 | Keep an eye on it |

- **Plan for it or worse** suggests that replacement in the Home Health bundle. The bundle has no electrical panel.
- **The coaching lines** for heating and cooling and for water heaters start at the same ages.
- **What it says:** age means wear and a risk of failure. The app never says a fault was found when none was, and "end of its typical life" is only said of heating and cooling from 13 years.
- **Softener age** is asked under Water quality when the home has a softener (working or bypassed).
- Hiding a system's age check, under Home Health checks, switches its age rule off.
- **The repair limit** ($3,000, counting one repair): from this price, turning the repair over is the main button on The Whole-Home Visit (see `VISIT_TEMPLATE.md`, Turnovers).
- Saved with `set_turnover_rules` (managers and admins, checked and logged); a direct edit of the `tenants` row is refused.
  Phones load the rules when the app opens and keep the last ones for when there is no signal. Built-in values and code:
  `js/turnover-rules.js`. Tests: `backend/tests/turnover_rules_test.sql`, `tests/browser/turnover-rules-e2e.mjs`.

## Bundles and bonuses (0.48.0)

The setup is one document (`tenants.bundle_setup`), read with `bundle_setup()` and saved with `set_bundle_setup`
(managers and admins, checked and logged; a direct edit is refused). `js/bundles.js` holds the shape, the standard setup
and the rules; `js/bundles-admin.js` is the screen.

- **Projects:** name, trade, price (flat, by system size, or per square foot of attic), the finding that supports it,
  whether it can be the base job, whether it counts toward a tier, and whether it can be given away as the base job.
- **Free bonuses:** name, type, real value, the tier that unlocks it, the finding that supports it, once or per system.
  A bonus on its own is included. Two or more in the same choice: the homeowner picks one, and the app suggests the one
  the findings support best. "Same as this project" keeps a bonus from being offered to someone already getting it.
- **Tiers:** each added project that counts moves them up one. Several systems count as one project. The base job never
  counts. Lower tiers are kept.
- **The free base job** takes the place of everything in the tier they reached. The rep sees both values first.
- **Rebates:** "Comes off before payment" (the utility pays the company) lowers what is left to pay and the monthly
  payment. "Comes back to them as a check" does neither; the estimate shows it separately, with the cost after it.
- **Already paid:** when the free base job was already paid for, the rep types the amount and the estimate credits it.
- **An estimate that was shown** keeps its own copy of the setup until it runs out, so a price change does not move it.

**Where the setup comes from:** the company's own; else prices saved on that device before 0.48.0; else, signed in, the
platform's projects and bonuses **without any prices**, so reps quote on site and never see a sample price. In demo mode
the sample prices show. After a save, iPads on the leader's pod code load the new setup at once (relay topic
`hh/bundles`, a signal only when signed in), the others the next time the app opens. With no signal, the last setup applies.

## Trades for each person (0.49.0)

Set on the **Team** page, not in the Admin tab. The rules are in `js/trades.js`.

- **Technicians** have one trade (`members.trade`). **Salespeople** have a list (`members.sell_trades`). Nobody else has trades, and nobody else is limited.
- **An empty list** means nobody has picked yet: nothing is held back, and the Team page asks a manager or admin to fill it in.
- **Who can change them:** managers and admins, through `set_member_trades` (checked and logged as `team.trades_set`), never their own. Direct edits are refused. Pod leaders can look, add people and switch them off. They cannot change the role of, or remove, someone whose trades are set.
- **A changed role** starts the trades over.
- **On the iPad** they come with the person's own record when the app opens, and are kept for offline. A visit keeps the trades it started with (`field_data.person`).
- **Bundle projects** use the trade set in Bundles and bonuses. "Air and ducts" belongs to heating and cooling.
- **When the usual base job is turned over,** the first project they can sell becomes the base job, so one project alone still earns no free bonus.
- **On The Whole-Home Visit** they also decide which checks each person does (see `VISIT_TEMPLATE.md`).
- **One true thing to say about them** (0.53.0): one sentence, 160 characters at most. It shows when someone turns a job over to that person. Only managers and admins write it (`set_member_vouch`, checked and logged).
- **Not yet:** technicians never seeing a replacement price on the older templates.

## The Turnovers page (0.53.0)

Under **Today** in the console (`js/turnovers-page.js`), for pod leaders, managers and admins. A pod leader sees the ones sent
from or to their pod.

- **Each turnover waits** until someone puts it on the company's calendar and taps "It's on the calendar". Whole-Home Coach doesn't write to the calendar itself. The person who set it, and the next person, see it on their iPads.
- **Pick someone or change the time:** only people approved for that trade are listed. After a change it waits again.
- **No address or phone number** is kept here. Look them up by job number.
- **Repairs over the limit, fixed the same day** are listed below, so a leader can see how often it happens.
- There is no alert when the console is closed. Someone has to look at the page every day.

## How visits are run (0.53.0)

The Scoreboard opens on it (`js/measures.js`); the sales numbers are behind **Results**. The counts come from
`visit_measures`, by role, for finished visits on The Whole-Home Visit only.

| Measure | Counts |
|---|---|
| Completed health check | Finished visits where every area was rated |
| Accepted the check | Yes, out of the visits where the homeowner was asked |
| Turnovers with a time set | Turnovers with a day and a time, out of the visits that needed one |
| Plans with a next visit | Home plans with a date |
| Reviews and complaints that mention pressure | Added by hand by a leader, with a date and the person it's about |

- **Practice visits:** a leader turns off "Count this visit in the numbers" on the visit's page.
- **Demo mode** shows sample numbers, labeled. A signed-in company sees only its own.

## Two levels

- **Platform defaults** apply to every company that has not made its own changes. Only platform admins see the "Platform defaults (every company)" switch.
- **This company** is the company's own copy. Its first save copies the platform version, and from then on the company's copy wins. "Reset to platform" drops the company copy.
- If the platform version changes after a company has customized, the company's Admin tab says so, so the admin can compare and reset if they want the new defaults.
- **The don't-say list adds up:** the AI avoids the platform's phrases **and** the company's. Company values replace the platform's values when the company has written its own. Approved facts are company-only.

## What can be changed on a Home Health screen

- **Show, hide and reorder** any check. Hidden checks don't appear on the iPad and don't count in the score.
- **Reword** the label, the unit, each answer's wording, and the finding text the customer sees.
- **Who sees it:** everyone, technicians only, or comfort consultants only. On the iPad, technician checks show on the technician track and comfort-consultant checks on the sales track.
- **Scoring:** the section's weight in the Home Score, the points each answer takes off, and number rules (for example "above 60 → 10 points off, 'Supply air {v}°F: not cooling enough'").
- **Add a check:** pass/fail, number, buttons, list, or tap-to-flag findings. Added checks score like built-in ones.

**Calculated checks.** Some built-in checks feed calculations: compressor amps against the nameplate RLA, total static pressure, capacitor readings, and system size and age for the bundle and heat load. The Admin tab marks them and explains the calculation. Hiding one switches that calculation off; it never breaks the screen.

Every save is checked on the server (allowed sections, lengths, number ranges, at most 40 added checks per section) and logged.

## Setup: make yourself a platform admin

A company role can't make anyone a platform admin, so a company admin can never change other companies' defaults. Platform admins are added by hand, once, in the Supabase SQL editor:

```sql
-- find your user id under Authentication → Users
insert into private.platform_admins (user_id, note) values ('<your auth user id>', 'owner');
```

To remove one: `delete from private.platform_admins where user_id = '<id>';`

## Privacy and security

- The checks, values and phrases are settings. They hold no customer words and never go into the learning store.
- Row-level security: anyone signed in can read the platform defaults; only platform admins can change them, through a checked, logged function. A company's checks are readable only inside that company and changeable only by its managers and admins. Nothing crosses companies. Tested in `backend/tests/admin_console_test.sql`.

## Demo mode

With no backend, the Admin tab works and saves in this browser only. Demo treats you as a platform admin so both levels can be shown. A demo iPad on the same computer picks up saved checks.
