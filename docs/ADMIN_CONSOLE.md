# Admin console (0.34.0)

The **Admin** tab in the leader console holds everything a company sets up once and changes rarely:

| Tab | What it changes | Who |
|---|---|---|
| Company details | The details templates use in what reps say: company name, story facts and what they mean for the homeowner, the promise, proof points, lead sources (and which are partners), typical appointment length, price ranges, and what reps call the office call | Company managers and admins edit; everyone in the company reads |
| Home Health checks | The checks on each whole-home screen (Cooling & heating, Air quality, Water heater, Water, Insulation, Electrical load, Electrical panel) | Company managers and admins; platform admins for every company's defaults |
| Turnover rules | The age from which each system is never rated better than you choose, and the repair limit from which a repair goes to a salesperson | Company managers and admins; platform admins for every company's defaults |
| Values and phrases | Company values (guiding principles), approved facts, the don't-say list | Company managers and admins; platform admins for the defaults |
| Question library | The questions the Question Engine can ask | Company managers and admins |
| Home Health pricing | Bundle prices | Company managers and admins |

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
`office_call_label`. Saved with `set_company_profile` (managers and admins, checked and logged); a direct edit of the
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
- **The repair limit** ($3,000, counting one repair) is saved now and used once turnover prompts are added.
- Saved with `set_turnover_rules` (managers and admins, checked and logged); a direct edit of the `tenants` row is refused.
  Phones load the rules when the app opens and keep the last ones for when there is no signal. Built-in values and code:
  `js/turnover-rules.js`. Tests: `backend/tests/turnover_rules_test.sql`, `tests/browser/turnover-rules-e2e.mjs`.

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
