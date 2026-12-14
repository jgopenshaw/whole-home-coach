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
| Approved facts about the company | Managers and admins (empty = the AI makes no claims about the company) | Console > Settings (`tenants.ai_company_facts`, at most 8,000 characters) |
| Phrases we never use | Managers and admins | Console > Settings (`tenants.ai_avoid_phrases`, up to 50 phrases of 120 characters, repeats ignoring case dropped) |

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

## Approved facts and the don't-say list (Part 22)

- **Approved facts:** the only claims the AI may make about the company in anything a customer could see: years in business, reviews, partners, licenses, certifications, guarantees, offers. With none entered, it makes no company claims at all. Internal rules (discount limits, pay, commissions, internal numbers) never go here, and the ethics rules forbid revealing them.
- **Phrases we never use:** every AI is told to avoid them. After the follow-up email is written, the server also scans it: whole words, ignoring case, punctuation and curly apostrophes. Each phrase found goes first in "Check before sending" as `Take out "...": it is on your company's don't-say list`.
- **The call review** flags as risks any company claim that is not in the approved facts, any don't-say phrase, and any internal information said to the customer.
- **Who can change them:** managers and admins of the company, through `set_ai_company` (checked and logged as `settings.ai_company_set`). A direct edit of the company row cannot change them.
- **Data:** company configuration, not customer data. Never in the AI learning store.
