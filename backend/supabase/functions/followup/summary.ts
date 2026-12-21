// Post-call summary and follow-up draft: what goes to Claude and what comes back.
// Pure except summarize() (the API call). Tested in summary_test.ts.
//
// In:  the visit as saved (checklist results, options, customer priorities, outcome) and its transcript.
// Out: a summary for the tech and the pod leader (what the customer cared about, findings, options shown,
//      decision, next step, safety flags) and a follow-up text and email the tech sends from their own phone.
//      The server never sends anything to the customer.
// Customer data: the transcript and the customer's first name go to the model to write the summary. The
// result is stored in public.insights, which is never exported to the AI learning store.

import Anthropic from 'npm:@anthropic-ai/sdk';
import { principlesBlock, type AiCompany } from '../_shared/principles.ts';
import { buyerLine, buyerOf } from '../_shared/buyer.ts';

// Sonnet 5.5 at low effort: a few cents a visit.
export const SUMMARY_MODEL = Deno.env.get('SUMMARY_MODEL') || 'claude-sonnet-5-5';
// $ per million tokens [input, output], for model_runs.cost_usd
export const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-haiku-5-5': [0.1, 0.5],
};
/** The refusal fallback setting is only sent to the models that take it (Sonnet and Opus). */
export const takesFallback = (model: string) => /sonnet|opus/i.test(model);

export const TEXT_MAX = 320;

export type Line = { start_ms: number; speaker: string; text: string; tone?: string | null };
export type Check = {
  label: string | null;
  item_id: string;
  kind?: string | null;
  value: unknown;
  passed: boolean | null;
  unit?: string | null;
};
export type Opt = { title: string; price: number | null; chosen: boolean };
export type VisitInput = {
  company: string;
  employee: string;
  track: string;
  visitType: string | null;
  outcome: string | null;
  soldAmount: number | null;
  customerFirst: string | null;
  startedAt: string | null;
  checklist: Check[];
  options: Opt[];
  priorities: { topic: string; rank: number | null }[];
  transcript: Line[];
  transcriptSource: string | null;
  principles?: string | null; // the company's guiding principles (tenants.ai_principles); empty = the default
  facts?: string | null; // its approved customer-facing facts (tenants.ai_company_facts); none = no company claims
  avoid?: string[] | null; // its "don't say" phrases (tenants.ai_avoid_phrases)
  words?: TheirWords | null; // their #1 priority, pains and the upfront agreement, in their own words (Question Engine, field_data.qe)
};

/** What the Question Engine captured on the phone, in the homeowner's own words. */
export type TheirWords = {
  priority: string | null;
  contract: 'agreed' | 'open' | 'asked' | null;
  pains: { topic: string; quote: string; person: string | null }[];
};
const cutW = (v: unknown, n: number) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/** Read field_data.qe safely: short strings only, at most 5 pains; null when nothing was captured. */
export function wordsOf(fieldData: unknown): TheirWords | null {
  const q = (fieldData && typeof fieldData === 'object' ? (fieldData as { qe?: unknown }).qe : null) as Record<
    string,
    unknown
  > | null;
  if (!q || typeof q !== 'object') return null;
  const pains = (Array.isArray(q.pains) ? q.pains : [])
    .slice(0, 5)
    .map(p => {
      const x = (p || {}) as Record<string, unknown>;
      return {
        topic: cutW(x.topic, 20) || 'general',
        quote: cutW(x.quote, 200),
        person: x.person ? cutW(x.person, 40).replace(/^your /i, 'their ') : null,
      };
    })
    .filter(p => p.quote);
  const priority = q.priority ? cutW(q.priority, 200) : null;
  const contract = ['agreed', 'open', 'asked'].includes(String(q.contract))
    ? (q.contract as TheirWords['contract'])
    : null;
  return priority || pains.length || contract ? { priority, contract, pains } : null;
}
/** The lines every writing AI gets about their words. */
export function wordsLines(w: TheirWords | null | undefined): string[] {
  if (!w) return [];
  const out = [
    '',
    "In the customer's own words (captured on the phone during the visit; use their words, do not reword them into ours):",
  ];
  if (w.priority) out.push(`- Their #1 priority: "${w.priority}"`);
  for (const p of w.pains.filter(p => p.quote !== w.priority))
    out.push(`- ${p.topic}: "${p.quote}"${p.person ? ` (about ${p.person})` : ''}`);
  if (w.contract)
    out.push(
      `- Upfront agreement (if it is the right company, the right solution and a fair price, they move forward): ${w.contract === 'agreed' ? 'they agreed' : w.contract === 'open' ? 'they raised a concern' : 'asked, no clear answer'}`
    );
  return out;
}

export type Urgency = 'safety' | 'now' | 'soon' | 'watch';
export type Summary = {
  headline: string;
  cares_about: { topic: string; detail: string; quote: string }[];
  findings: { item: string; detail: string; urgency: Urgency }[];
  options_shown: { name: string; price_text: string; chosen: boolean }[];
  decision: string;
  next_step: { what: string; who: string; when: string };
  safety_flags: string[];
  followup_text: string;
  followup_email_subject: string;
  followup_email_body: string;
};

const str = { type: 'string' } as const;
export const SCHEMA = {
  type: 'object',
  properties: {
    headline: str,
    cares_about: {
      type: 'array',
      items: {
        type: 'object',
        properties: { topic: str, detail: str, quote: str },
        required: ['topic', 'detail', 'quote'],
        additionalProperties: false,
      },
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: { item: str, detail: str, urgency: { type: 'string', enum: ['safety', 'now', 'soon', 'watch'] } },
        required: ['item', 'detail', 'urgency'],
        additionalProperties: false,
      },
    },
    options_shown: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: str, price_text: str, chosen: { type: 'boolean' } },
        required: ['name', 'price_text', 'chosen'],
        additionalProperties: false,
      },
    },
    decision: str,
    next_step: {
      type: 'object',
      properties: { what: str, who: str, when: str },
      required: ['what', 'who', 'when'],
      additionalProperties: false,
    },
    safety_flags: { type: 'array', items: str },
    followup_text: str,
    followup_email_subject: str,
    followup_email_body: str,
  },
  required: [
    'headline',
    'cares_about',
    'findings',
    'options_shown',
    'decision',
    'next_step',
    'safety_flags',
    'followup_text',
    'followup_email_subject',
    'followup_email_body',
  ],
  additionalProperties: false,
};

export const SYSTEM = `You write the after-visit summary and the customer follow-up for an in-home home services company (heating and cooling, plumbing, water treatment, electrical, insulation and indoor air quality).
A technician, sales consultant or call agent just finished a visit or call. You get what was saved on their device (checklist results and readings, the options shown, the outcome) and the transcript of the conversation.

Write:
1. A summary for the employee and their pod leader:
   - headline: one line on what happened and where it stands.
   - cares_about: up to 4 things the customer cared about most, most important first. Use what they said, repeated or stressed (lines marked "stressed"). Give a short quote in their own words from the transcript when there is one, else an empty string.
   - findings: what was found in the home, safety first, then "now" (failed or failing), then "soon" (wearing, likely to fail within a season or two), then "watch" (fine today, keep an eye on it). urgency "safety" only for a real danger to people: carbon monoxide, a gas smell or leak, a cracked heat exchanger, flame rollout, exposed or overheating wiring, water near electrical, a scald or fire risk.
   - options_shown: each option presented with its price exactly as presented ("$1,250", "$149/mo", "Quote on site" or "not quoted"), and whether the customer chose it.
   - decision: what the customer decided, or what is holding them back, in one or two sentences.
   - next_step: what happens next, who does it (the employee, the pod leader, the install team, or the customer) and when ("not set" if nobody said).
   - safety_flags: one short line per safety finding; an empty list when there is none.
2. A follow-up the employee sends from their own phone, signed with their first name:
   - followup_text: a text message under ${TEXT_MAX} characters.
   - followup_email_subject and followup_email_body: a short email (under 150 words), plain text, no markdown.
   Both: thank them, recap what was found in plain words, restate the next step and when, and invite questions. Greet the customer by first name if you have it, else no name. Match the visit: if they bought, confirm what happens next; if they are thinking it over, make it easy to come back without pressure.

Rules:
- Use only facts from the visit record and the transcript. Never invent a finding, a reading, a price, a discount, a date or a promise. Mention a price only as it appears in the options or the transcript.
- First names only, never a last name, address or phone number.
- Plain words a homeowner understands. No jargon without a short explanation. No exclamation marks in the follow-up.
- The follow-up never mentions the recording, scores, coaching, a coach, or this summary.
- A safety finding is stated plainly in the summary and the follow-up (what it is and that it should not be ignored), without alarm or scare words.
- If the transcript is missing or thin, say so in the headline and work from the checklist.`;

/** The summary's system prompt, with the company's guiding principles. */
export function summarySystem(principles: string | null | undefined, company?: AiCompany): string {
  return (
    SYSTEM +
    '\n\n' +
    principlesBlock(
      principles,
      "In the summary: note what matters to the customer from this perspective. In the follow-up text and email: build on them, aimed at this customer's needs.",
      company
    )
  );
}

const fmtMs = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const who = (s: string) => (s === 'employee' ? 'EMPLOYEE' : s === 'customer' ? 'CUSTOMER' : 'OTHER');
const money = (n: number | null) => (n == null ? 'Quote on site' : '$' + Math.round(n).toLocaleString('en-US'));

function valueText(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v))
    return v
      .map(x => (x && typeof x === 'object' && 'name' in x ? 'photo' : valueText(x)))
      .filter(Boolean)
      .join(', ');
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return [o.r, o.v != null ? o.v : null, o.note]
      .filter(x => x != null && x !== '')
      .map(String)
      .join(' · ');
  }
  return '';
}

/** The first name to greet the customer by, from the customer record ("Karen and Tom Alvarez" -> "Karen"). */
export function firstName(name: string | null | undefined): string | null {
  const n = String(name || '').trim();
  if (!n || /residence|customer|home|household|family|unknown|^job\b/i.test(n)) return null;
  const parts = n.split(/[\s,&]+/);
  if (parts.length < 2) return null; // a lone word is usually a last name ("Alvarez"): greet with no name
  const f = parts[0];
  return /^[A-Za-z][A-Za-z'-]{1,30}$/.test(f) ? f : null;
}

const TRACK_TEXT: Record<string, string> = {
  sales: 'in-home sales consultation',
  tech: 'technician visit (tune-up, repair or whole-home check)',
  csr: 'inbound phone call (booking)',
  outbound: 'outbound phone call (lead)',
};

/** The user message: the visit record, then the transcript. Background lines are already left out by the caller. */
export function buildPrompt(v: VisitInput): string {
  const out: string[] = [];
  out.push(
    `Company: ${v.company}`,
    `Employee: first name ${v.employee.split(' ')[0]}`,
    `Visit type: ${TRACK_TEXT[v.track] || v.track}${v.visitType ? ` · booked as ${v.visitType}` : ''}`
  );
  out.push(`Customer first name: ${v.customerFirst || 'unknown'}`);
  if (v.startedAt) out.push(`Date: ${v.startedAt.slice(0, 10)}`);
  out.push(`Outcome recorded: ${v.outcome || 'not recorded'}${v.soldAmount ? ` (sold ${money(v.soldAmount)})` : ''}`);
  const buyer = buyerLine(buyerOf(v.checklist)); // know your buyer: how the customer decides, as the employee recorded it
  if (buyer) out.push(buyer);
  const filled = v.checklist.filter(
    c =>
      valueText(c.value) !== '' &&
      !(c.kind === 'task' && c.value === 'done' && /^k_psy|^k_label$/.test(c.item_id)) &&
      !/^f_b(style|backup|order|detail|pace|focus)$/.test(c.item_id)
  );
  if (filled.length) {
    out.push('', 'Checklist and readings (✕ = failed, ✓ = passed):');
    for (const c of filled)
      out.push(
        `- ${c.passed === false ? '✕ ' : c.passed === true ? '✓ ' : ''}${c.label || c.item_id}: ${valueText(c.value)}${c.unit ? ' ' + c.unit : ''}`
      );
  }
  if (v.options.length) {
    out.push('', 'Options shown (price as presented):');
    for (const o of v.options) out.push(`- ${o.title}: ${money(o.price)}${o.chosen ? ' (chosen)' : ''}`);
  }
  if (v.priorities.length)
    out.push('', "Customer priorities found by the device's rules: " + v.priorities.map(p => p.topic).join(', '));
  out.push(...wordsLines(v.words));
  out.push('', `Transcript (${v.transcript.length ? v.transcriptSource || 'best available' : 'none'}):`);
  for (const l of v.transcript)
    out.push(`[${fmtMs(l.start_ms)}] ${who(l.speaker)}${l.tone ? ' (stressed)' : ''}: ${l.text}`);
  if (!v.transcript.length) out.push('(no transcript for this visit)');
  return out.join('\n');
}

const URG: Record<Urgency, number> = { safety: 0, now: 1, soon: 2, watch: 3 };
const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t);

/** Keeps the model's answer inside the limits the apps rely on: safety first, text under the limit, no exclamation marks. */
export function tidy(s: Summary): Summary {
  const calm = (t: string) => t.replace(/!+/g, '.').replace(/\.\.+/g, '.');
  const findings = (s.findings || [])
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (URG[a.f.urgency] ?? 3) - (URG[b.f.urgency] ?? 3) || a.i - b.i)
    .map(x => x.f)
    .slice(0, 12);
  return {
    ...s,
    cares_about: (s.cares_about || []).slice(0, 4),
    findings,
    safety_flags: (s.safety_flags || []).filter(x => x && x.trim()).slice(0, 6),
    followup_text: cut(calm((s.followup_text || '').trim()), TEXT_MAX - 1),
    followup_email_subject: calm((s.followup_email_subject || '').trim()),
    followup_email_body: calm((s.followup_email_body || '').trim()),
  };
}

export async function summarize(
  v: VisitInput,
  apiKey: string
): Promise<{
  summary: Summary | null;
  refused: boolean;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const client = new Anthropic({ apiKey });
  // deno-lint-ignore no-explicit-any
  const req: any = {
    model: SUMMARY_MODEL,
    max_tokens: 8000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: summarySystem(v.principles, v),
    messages: [{ role: 'user', content: buildPrompt(v) }],
  };
  if (takesFallback(SUMMARY_MODEL)) {
    req.betas = ['server-side-fallback-2026-07-01'];
    req.fallbacks = 'default';
  }
  const response = await client.beta.messages.create(req);
  const p = PRICES[response.model] || PRICES[SUMMARY_MODEL] || [4, 20];
  const inputTokens = response.usage.input_tokens,
    outputTokens = response.usage.output_tokens;
  const base = {
    model: response.model,
    inputTokens,
    outputTokens,
    costUsd: +((inputTokens * p[0] + outputTokens * p[1]) / 1e6).toFixed(5),
  };
  if (response.stop_reason === 'refusal') return { summary: null, refused: true, ...base };
  // deno-lint-ignore no-explicit-any
  const text = (response.content as any[]).flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  try {
    return { summary: tidy(JSON.parse(text) as Summary), refused: false, ...base };
  } catch {
    throw new Error("summary: the model's answer was not valid JSON (stop: " + response.stop_reason + ')');
  }
}
