# Whole-Home Coach

A field app (iPad and phone, `field-app/`) and a leader console (`leader-console/`) for in-home service sales and
technician visits, on Supabase (`backend/supabase/`: Postgres with Row Level Security, Edge Functions in Deno).
Many companies (tenants) share one database; each company's data must stay with that company.

## Rules (also in README.md)

- No company names in the software. The sample company is "Demo Home Services".
- Never show the names of outside sales methods or personality systems in the product (no named methodologies,
  no personality-type names). Buyer types use the plain labels in `js/buyer.js`.
- Anything company-specific in a template (name, story, promise, prices, the office call) is a Company detail written
  as a placeholder like `{{company_name}}` (`js/company-profile.js`), never typed into the template. The homeowner's
  words are live placeholders like `{{reason_1}}` (`js/guidance.js`); a line needing one not captured yet is held back,
  never filled with a made-up value.
- The Expert in the Room template lives in `js/expert.js`; step guidance (key lines, why it works) in `js/guidance.js`.
- Shared files are byte-for-byte identical in both apps: `node scripts/check-shared.mjs` checks them.
  Change the copy in `field-app/js/` and copy it to `leader-console/js/`.
- Keep this product separate from Pod Coach: never reuse its storage keys, pod code, app id or Supabase project.
- Never imitate or synthesize a real person's voice.
- Bump `APP_VERSION` in both `js/config.js` files and `VERSION` in `field-app/sw.js` on each release.
- Demo mode (no Supabase settings) must keep working. Signed-in accounts never show made-up sample data.
- Customer data (recordings, transcripts, the homeowner's words) never goes into the shared learning store
  (`learning.*`) and never crosses companies. Respect `tenants.outside_ai` and recording consent.
- The Question Engine (`js/questions*.js`, eight files) is also run on the server: `node scripts/gen-server-rules.mjs`
  copies their marked regions into `backend/supabase/functions/rescore/rules.gen.ts`. Rerun it after changing them.
- The apps are classic scripts sharing globals, loaded in the order of each `index.html`. A new file goes in both
  `index.html` files (if shared) and in `field-app/sw.js`; a file must not use, while it loads, anything a later file defines.
- `website/` is the marketing website, separate from the product: plain HTML and one stylesheet, no JavaScript, nothing loaded
  from another site. It claims only what the software does today: no results, testimonials or ServiceTitan sync.
- US English in everything people read ("practice", not "practise").
- The look is calm: large type, quiet surfaces, one clear next step. Text sizes use the scale in each app's CSS
  (`var(--fs-xs)` … `var(--fs-3xl)`), never px, in CSS and in inline styles. Buttons a tech taps are at least 52 px tall.
  The font (Inter) ships in each app's `fonts/` folder so it works offline; do not load fonts from another site.
  In the console, overview screens stay quiet (a summary line, a few numbers, one next step); detail screens may be denser.
- Code is formatted with Prettier (`.prettierrc.json`): run `npx prettier@3.10.3 --write "**/*.{js,mjs,ts}"` before committing.
  Tests that read app source must not depend on its spacing.

## Docs (in `docs/`)

- `WHOLE_HOME_VISIT.md`: the process the product is built around, the source of truth for its wording
- `VISIT_TEMPLATE.md`: The Whole-Home Visit template, lead cards, the table close, and the homeowner's scorecard, home plan
  and PDF (`js/visit-template.js`; field app: `js/scorecard.js`, `js/homes.js`); turnovers (`js/turnover-jobs.js`; field
  app: `js/turnover-send.js`, `js/turnover-ui.js`; console: `js/turnovers-page.js`)
- `EXPERT_IN_THE_ROOM.md`, `QUESTION_ENGINE.md`, `KNOW_YOUR_BUYER.md`: the template, the questions, buyer types
- `ADMIN_CONSOLE.md`: Admin settings, turnover rules, the Turnovers page and the measures (console: `js/measures.js`), the two levels (platform and company)
- `AI_INTEGRATION.md`, `AI_GUIDING_PRINCIPLES.md`, `DATA_PRIVACY.md`, `RECORDING_AND_CONSENT.md`: AI, privacy, consent
- `CONNECTIVITY.md`, `BACKGROUND_NOISE.md`, `PHONE_SETUP.md`, `PILOT_DRY_RUN.md`: in the field

## Tests (all run on every pull request)

- `node tests/questions-unit.mjs`: the Question Engine
- `backend/tests/*.sql`: migrations, Row Level Security and leak tests (see `.github/workflows/build.yml` for the order)
- `deno test` in each `backend/supabase/functions/*` folder
- `node tests/browser/run.mjs`: every screen test in Chrome (serve `field-app` on :8765 and `leader-console` on :8766)
- `node scripts/check-shared.mjs`, `node tests/netlify-config-test.mjs`, `npx prettier@3.10.3 --check "**/*.{js,mjs,ts}"`

A change that adds behavior adds a test for it.

## Reviewing a pull request

Report only real problems, most serious first. Look for:

1. **Security and privacy:** a table without Row Level Security, a policy or `security definer` function that lets one
   company read or write another's rows, a missing `tenant_id` check, customer words reaching `learning.*` or the
   AI training path, secrets or keys in code, unescaped user text put into HTML (`esc()` is the helper).
2. **Correctness:** logic errors, missed edge cases (offline, signed out, demo mode, empty lists, another track),
   race conditions in the save queue or live link, migrations that cannot run twice or break existing data.
3. **Rules above:** shared files out of step, server rules not regenerated, version not bumped, company names.
4. **Durability:** needless complexity, duplicated logic, very long dense lines or functions that are hard to read,
   a new behavior with no test, a test that cannot fail.

Skip style preferences that a formatter would settle.
