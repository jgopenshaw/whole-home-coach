// Whole-Home Coach follow-up email draft (Part 21): what goes to Claude and what comes back. Pure except composeEmail() (the API call).
// Tested in email_test.ts.
//
// Runs after the summary (summary.ts) and the post-call review (analyze.ts) are saved, and builds on both:
// In:  the visit record and transcript (summary.ts buildPrompt), the summary (what the customer cared about,
//      findings, options, decision, next step, safety), the review (ranked customer priorities, objections and
//      whether they were resolved, agreed follow-up actions) and the company's guiding principles.
// Out: an email the employee reviews, edits and sends from their own phone, plus notes for them (never sent):
//      which customer problem each part answers, how it answers the customer's three questions (right company,
//      right solution, fair price), concerns to have ready with a guiding question for each, and anything
//      to check before sending.
// Nothing is ever sent to the customer by the server. Saved in public.insights (kind 'communication'), which is
// never exported to the AI learning store. A follow-up already sent is never rewritten; if this call fails, the
// summary's own shorter email stays as the draft.

import Anthropic from 'npm:@anthropic-ai/sdk';
import { buildPrompt, type VisitInput } from './summary.ts';
import { avoidHits, principlesBlock, type AiCompany } from '../_shared/principles.ts';
import { buyerOf, buyerWriting } from '../_shared/buyer.ts';

// Sonnet 5.5: careful customer-facing writing for a few cents a visit. EMAIL_MODEL to change it.
export const EMAIL_MODEL = Deno.env.get('EMAIL_MODEL') || Deno.env.get('SUMMARY_MODEL') || 'claude-sonnet-5-5';
export const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-haiku-5-5': [0.1, 0.5],
};
const FALLBACK_OK = (m: string) => /sonnet|opus/i.test(m); // the refusal fallback setting is sent only to Sonnet or Opus
export const SUBJECT_MAX = 59,
  WORDS_MIN = 120,
  WORDS_MAX = 250;

export type SummaryPart = {
  headline?: string;
  decision?: string;
  safety_flags?: string[];
  cares_about?: { topic: string; detail: string; quote: string }[];
  findings?: { item: string; detail: string; urgency: string }[];
  options_shown?: { name: string; price_text: string; chosen: boolean }[];
  next_step?: { what: string; who: string; when: string };
};
export type ReviewPart = {
  priorities: { topic: string; why?: string | null }[];
  objections: { objection: string; response?: string; resolved?: boolean }[];
  followup_actions: { what: string; who: string; when: string }[];
};
export type EmailInput = VisitInput & { summary: SummaryPart | null; review: ReviewPart; principles: string | null };

export type Email = {
  subject: string;
  body: string;
  built_on: { customer_need: string; our_answer: string }[];
  three_questions: { right_company: string; right_solution: string; fair_price: string };
  back_pocket: { concern: string; guiding_question: string; answer: string }[];
  check_before_sending: string[];
};

const s = { type: 'string' } as const;
export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['subject', 'body', 'built_on', 'three_questions', 'back_pocket', 'check_before_sending'],
  properties: {
    subject: s,
    body: s,
    built_on: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['customer_need', 'our_answer'],
        properties: { customer_need: s, our_answer: s },
      },
    },
    three_questions: {
      type: 'object',
      additionalProperties: false,
      required: ['right_company', 'right_solution', 'fair_price'],
      properties: { right_company: s, right_solution: s, fair_price: s },
    },
    back_pocket: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['concern', 'guiding_question', 'answer'],
        properties: { concern: s, guiding_question: s, answer: s },
      },
    },
    check_before_sending: { type: 'array', items: s },
  },
};

export const SYSTEM = `You write the follow-up email a home services employee (a technician or in-home sales consultant in heating and cooling, plumbing, water treatment, electrical, insulation or indoor air quality) sends a customer after a visit. The employee reads it, edits it and sends it from their own phone. You also write short notes for the employee that are never sent.

The email is built from what matters most to this customer:
1. Open by thanking them and playing back, in their own words, why they invited us and the one or two things they care about most (the ranked priorities and what they said).
2. The problems found: each in plain words, what it means for their home (safety, comfort, efficiency, cost), tied to what they told us when it connects. Most important first. Skip minor passing items unless the customer asked about them.
3. How the solution addresses each problem: for each option shown or chosen, which problem it solves and which of their priorities it serves. If they bought, confirm what they chose and what happens next. If they are thinking it over, lay the options side by side fairly, without pressure, and say plainly what each one does and does not cover.
4. A concern they raised that is still open: acknowledge it honestly and give the facts that help, or one gentle guiding question that helps them think it through. Do not argue.
5. The next step, who does it and when, and an open invitation to ask anything. Signed with the employee's first name.

The notes for the employee:
- built_on: up to 4 pairs: a customer need or problem, and how the email answers it.
- three_questions: one line each on how this email helps the customer answer "are they the right company", "do they have the right solution" and "is the price fair". Empty string if the visit gives nothing to say.
- back_pocket: up to 4 concerns this customer is likely to raise next (from the objections, the decision and the priorities). For each: a guiding question the employee can ask to understand it, and a short, honest answer grounded in the visit.
- check_before_sending: anything the employee must confirm or fill in (a date nobody set, a price not on record, a name you were not sure of). Empty list when none.

Rules:
- Use only facts from the visit record, the summary, the review and the transcript. Never invent a finding, reading, price, discount, warranty, date, credential or promise. A price appears only as it was presented.
- Describe findings as what was seen, measured or felt ("the capacitor read 3.9 against a rating of 5"). On an in-home sales call, never diagnose the equipment: say what was seen and how the solution addresses it.
- If they said they are comparing companies, do not argue or ask to "earn their business": help them weigh every option against the same three questions (right company, right solution, fair price).
- Company proof points, guarantees and offers only from the approved facts, and only where they speak to this customer's concerns. Never mention discounts not presented on the visit, internal rules or pay.
- Plain text email, no markdown, no bullet symbols other than simple dashes, no exclamation marks. 120 to 250 words. Subject under 60 characters, specific to their home ("Your furnace check and the upstairs heat"), not generic.
- Use the customer's first name if given, else no name. Write to them as one adult to another: warm, clear, sincere, precise.
- The email never mentions the recording, transcripts, scores, coaching, AI or these notes.
- Do not recite the company's values or slogans. Show them through what is written: care for their safety, their view of the situation, and precision.
- A safety finding is stated plainly (what it is, why it matters, what to do) without alarm.
- If the record is thin, write a shorter email from what is known and list what to check.`;

const fmtList = <T>(xs: T[] | undefined, f: (x: T) => string) => (xs || []).map(x => '- ' + f(x)).join('\n');

/** The user message: the visit (record + transcript), then the summary and the review it builds on. */
export function buildEmailPrompt(v: EmailInput): string {
  const out = [buildPrompt(v), ''];
  const sm = v.summary;
  if (sm) {
    out.push('Summary already written for this visit:');
    if (sm.headline) out.push(`Headline: ${sm.headline}`);
    if (sm.cares_about?.length)
      out.push(
        'What the customer cared about:',
        fmtList(sm.cares_about, c => `${c.topic}: ${c.detail}${c.quote ? ` ("${c.quote}")` : ''}`)
      );
    if (sm.findings?.length)
      out.push(
        'Findings (urgency):',
        fmtList(sm.findings, f => `${f.item} (${f.urgency}): ${f.detail}`)
      );
    if (sm.safety_flags?.length)
      out.push(
        'Safety:',
        fmtList(sm.safety_flags, x => x)
      );
    if (sm.options_shown?.length)
      out.push(
        'Options as presented:',
        fmtList(sm.options_shown, o => `${o.name}: ${o.price_text}${o.chosen ? ' (chosen)' : ''}`)
      );
    if (sm.decision) out.push(`Decision: ${sm.decision}`);
    if (sm.next_step) out.push(`Next step: ${sm.next_step.what} · ${sm.next_step.who} · ${sm.next_step.when}`);
  } else out.push('No summary yet: work from the record and the transcript.');
  const r = v.review;
  if (r.priorities.length)
    out.push(
      '',
      'Customer priorities, most important first (from what they repeated and stressed):',
      fmtList(r.priorities, p => `${p.topic}${p.why ? ` (${p.why})` : ''}`)
    );
  if (r.objections.length)
    out.push(
      '',
      'Concerns the customer raised:',
      fmtList(
        r.objections,
        o =>
          `${o.objection} · ${o.resolved ? 'resolved' : 'still open'}${o.response ? ` · answered with: ${o.response}` : ''}`
      )
    );
  if (r.followup_actions.length)
    out.push(
      '',
      'Agreed follow-up actions:',
      fmtList(r.followup_actions, a => `${a.what} · ${a.who} · ${a.when}`)
    );
  // their own words: lead with their #1 priority as they said it; tie the options back to the upfront agreement, without pressure
  if (v.words?.priority)
    out.push(
      '',
      `Open the playback with their #1 priority in their own words: "${v.words.priority}". Quote it; do not paraphrase it.`
    );
  if (v.words?.contract === 'agreed')
    out.push(
      'They agreed up front that the right company, the right solution and a fair price would earn the work. Show, with facts from the record, how the option they chose (or the options shown) meets each of the three. Never pressure, never invent urgency.'
    );
  const fit = buyerWriting(buyerOf(v.checklist), 'email'); // know your buyer: write it the way this customer decides
  if (fit) out.push('', fit, 'Keep the email inside the usual length either way.');
  return out.join('\n');
}

export function systemPrompt(principles: string | null | undefined, company?: AiCompany): string {
  return (
    SYSTEM +
    '\n\n' +
    principlesBlock(
      principles,
      "In this email: let them shape what you choose to say and how. Answer the customer's unspoken questions (right company, right solution, fair price) through facts and care, not claims. Use them again for the back-pocket concerns.",
      company
    )
  );
}

/** Keeps the answer inside what the apps expect: subject under 60 characters, plain text, no exclamation marks,
 *  and a note to check when the body is outside 120 to 250 words. */
export function tidyEmail(e: Email, avoid?: string[] | null): Email {
  const cut = (t: string, n: number) =>
    t.length > n
      ? t
          .slice(0, n)
          .replace(/\s+\S*$/, '')
          .replace(/[\s,;:.-]+$/, '')
      : t;
  const body = String(e.body || '')
    .replace(/\r/g, '')
    .replace(/\*\*|__|^#+\s*/gm, '')
    .replace(/!+/g, '.')
    .replace(/\.\.+/g, '.')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const words = body.split(/\s+/).filter(Boolean).length;
  const checks = (e.check_before_sending || []).filter(x => x && x.trim()).slice(0, 6);
  if (body && (words < WORDS_MIN || words > WORDS_MAX))
    checks.push(`The email is ${words} words; aim for ${WORDS_MIN} to ${WORDS_MAX}.`);
  return {
    subject:
      cut(
        String(e.subject || '')
          .replace(/[\r\n]+/g, ' ')
          .replace(/!/g, '')
          .trim(),
        SUBJECT_MAX
      ) || 'Your visit today',
    body,
    built_on: (e.built_on || []).filter(x => x && x.customer_need).slice(0, 4),
    three_questions: {
      right_company: e.three_questions?.right_company || '',
      right_solution: e.three_questions?.right_solution || '',
      fair_price: e.three_questions?.fair_price || '',
    },
    back_pocket: (e.back_pocket || []).filter(x => x && x.concern).slice(0, 4),
    // the company's "don't say" phrases are checked here too, whatever the model wrote, and go first
    check_before_sending: [
      ...avoidHits(body + ' ' + String(e.subject || ''), avoid).map(
        p => `Take out "${p}": it is on your company's don't-say list`
      ),
      ...checks,
    ].slice(0, 10),
  };
}

export async function composeEmail(
  v: EmailInput,
  apiKey: string
): Promise<{
  email: Email | null;
  refused: boolean;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const client = new Anthropic({ apiKey });
  const params = {
    model: EMAIL_MODEL,
    max_tokens: 6000,
    output_config: { effort: 'low' as const, format: { type: 'json_schema' as const, schema: SCHEMA } },
    system: systemPrompt(v.principles, v),
    messages: [{ role: 'user' as const, content: buildEmailPrompt(v) }],
  };
  // deno-lint-ignore no-explicit-any
  const req: any = FALLBACK_OK(EMAIL_MODEL)
    ? { ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
    : params;
  const response = await client.beta.messages.create(req);
  const p = PRICES[response.model] || PRICES[EMAIL_MODEL] || [4, 20];
  const inputTokens = response.usage.input_tokens,
    outputTokens = response.usage.output_tokens;
  const base = {
    model: response.model,
    inputTokens,
    outputTokens,
    costUsd: +((inputTokens * p[0] + outputTokens * p[1]) / 1e6).toFixed(5),
  };
  if (response.stop_reason === 'refusal') return { email: null, refused: true, ...base };
  // deno-lint-ignore no-explicit-any
  const text = (response.content as any[]).flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  try {
    return { email: tidyEmail(JSON.parse(text) as Email, v.avoid), refused: false, ...base };
  } catch {
    throw new Error("email: the model's answer was not valid JSON (stop: " + response.stop_reason + ')');
  }
}
