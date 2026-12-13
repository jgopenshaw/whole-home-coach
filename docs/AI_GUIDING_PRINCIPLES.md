# AI guiding principles

Every AI in Whole-Home Coach that writes or judges builds on the same three blocks:

- the post-call summary and follow-up text
- the follow-up email
- the post-call review
- the coach drafts on the live monitor

The transcript clean-up does not use them: it only marks background lines.

| Block | Who sets it | Where |
|---|---|---|
| The company's principles | Each company's managers and admins (blank = the built-in default) | Console > Settings > AI guiding principles (`tenants.ai_principles`, at most 12,000 characters) |
| The communication method | Fixed for every company | `backend/supabase/functions/_shared/principles.ts` (`METHOD`) |
| The ethics rules | Fixed for every company; cannot be switched off | same file (`ETHICS`) |

**The built-in default** names no company, partner or proof point. A company's own values, its proof points (years in business, licenses, certifications, reviews) and how it leads customers go in its own text. Saving the built-in text unchanged keeps the company on the built-in, so it gets later improvements.

**The ethics rules:**
- no false urgency
- no scare talk
- no fake social proof, reviews, statistics or credentials
- never invent a finding, price, discount, warranty, date or promise
- respect "no" and "not now"
- never imitate a real person's voice

**How they are used:** the AI uses them to shape what it writes and never recites them to customers.

**Data:** they are company configuration, not customer data, and are never part of the AI learning store. Every change is logged as an event (`settings.ai_principles_set`).
