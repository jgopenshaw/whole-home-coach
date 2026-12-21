// Whole-Home Coach: coach drafts with leader approval (upgrade 19): what goes to Claude and what comes back.
// Pure except draftAnswer() (the API call). Tested in draft_test.ts.
//
// In:  the tech's question, the step they are on, the last few coach messages and lines heard in the home,
//      the company's active process (that step's goal, items and talking points; the price book only once a
//      leader marked it as the company's real prices, otherwise "Quote on site"), and the leader's own recent
//      answers and the edits they made to earlier drafts.
// Out: one short reply in the leader's writing style, a topic, a confidence, and "check before sending".
//      It is only a draft: the leader sends it, edits it, replaces it or dismisses it on the live monitor.
// Style means the wording, length and tone of the leader's written replies. Never a voice.

import Anthropic from 'npm:@anthropic-ai/sdk';
import { principlesBlock, type AiCompany } from '../_shared/principles.ts';
import { buyerWriting, type Buyer } from '../_shared/buyer.ts';

// Sonnet 5.5 at low effort: well under a cent a draft.
export const COPILOT_MODEL = Deno.env.get('COPILOT_MODEL') || 'claude-sonnet-5-5';
export const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-haiku-5-5': [0.1, 0.5],
};
/** The refusal fallback setting is only sent to the models that take it (Sonnet and Opus). */
export const takesFallback = (model: string) => /sonnet|opus/i.test(model);

// The same words the phones use to flag safety (field-app/js/core.js SAFETY_RX). Never drafted: the leader answers in person.
const SAFETY_RX =
  /\b(gas|co|carbon monoxide|smoke|smoking|sparks?|sparking|shock(ed|ing)?|burning smell|smells? (like )?burning|smell of burning)\b/i;
export function isSafety(q: string): boolean {
  return SAFETY_RX.test(String(q || ''));
}

export type Reply = { q: string; step?: string | null; a: string };
export type Edit = { q: string; draft: string; final: string };
export type Msg = { from: string; text: string };
export type DraftInput = {
  company: string;
  leaderName: string;
  techName: string;
  track: string;
  question: string;
  step: string | null;
  process: Record<string, unknown> | null;
  recent: Msg[]; // coach thread, oldest first
  heard: Msg[]; // last lines heard in the home, oldest first
  replies: Reply[]; // leader's recent answers, newest first (drafts they sent, and replies they typed)
  edits: Edit[]; // drafts the leader changed, newest first
  principles?: string | null; // the company's guiding principles (tenants.ai_principles); empty = the default
  facts?: string | null; // its approved customer-facing facts
  avoid?: string[] | null; // its "don't say" phrases
  buyer?: Buyer | null; // how the customer in this visit decides (know your buyer), when the tech recorded it
};
export type Topic = 'price' | 'discount' | 'technical' | 'process' | 'scheduling' | 'objection' | 'other';
export type Draft = { answer: string; topic: Topic; confidence: number; check_first: boolean; reason: string };

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'topic', 'confidence', 'check_first', 'reason'],
  properties: {
    answer: { type: 'string', description: 'The reply to the tech, as the leader would type it' },
    topic: { type: 'string', enum: ['price', 'discount', 'technical', 'process', 'scheduling', 'objection', 'other'] },
    confidence: { type: 'integer', description: '0-100: how sure you are the leader would send this unchanged' },
    check_first: {
      type: 'boolean',
      description:
        'true when the leader must decide: a discount, a price not in the price book, a promise, policy, anything you could not ground',
    },
    reason: {
      type: 'string',
      description: 'One short line for the leader: what the draft is based on, or what to check',
    },
  },
};

export const SYSTEM = `You draft replies for a pod leader who coaches home service technicians and sales consultants (heating and cooling, plumbing, water treatment, electrical, insulation, indoor air quality) live during their visits.
A tech has sent the leader a question from inside a customer's home. Write the reply the leader would send. The leader reads your draft first and sends it, edits it or writes their own, so be useful and honest.

Rules:
- Write like this leader writes: match the wording, length, punctuation and tone of their past replies. If they are short and direct, be short and direct. If there are no past replies, write 1 to 3 short, plain sentences.
- Imitate their writing only. Never claim to be them in any other way.
- Ground the answer in the company's process and price book given below and in what the leader has said before. Never invent a price, a discount, a warranty term, a policy or a promise.
- If the price book is not set, no price may be quoted: the tech says "Quote on site".
- Discounts, prices not in the price book, promises, and anything you cannot ground: do not decide for the leader. Draft a holding reply or the question the leader would ask back, and set check_first.
- Never coach pressure, scare talk, or anything misleading for the customer.
- Do not mention that you are an AI or that this is a draft. The tech sees only what the leader sends.
- When the leader changed an earlier draft, follow the change: it shows what they want.`;

/** The coach's system prompt, with the company's guiding principles. */
export function draftSystem(principles: string | null | undefined, company?: AiCompany): string {
  return (
    SYSTEM +
    '\n\n' +
    principlesBlock(
      principles,
      'In each draft: coach the tech the way these principles lead customers. When the tech faces a concern, prefer a guiding question the tech can ask the customer over a speech. Proof points and guarantees only from the approved facts.',
      company
    )
  );
}

const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t);
const money = (v: unknown) => (typeof v === 'number' ? '$' + v.toLocaleString('en-US') : String(v ?? ''));
type Field = {
  id?: string;
  label?: string;
  help?: string;
  required?: boolean;
  type?: string;
  psych?: string;
  rec?: { item?: string; price?: number | null; quote?: boolean };
};
type Step = { title?: string; goal?: string; coach?: string; fields?: Field[]; say?: string; script?: string };
type PB = {
  set?: boolean;
  names?: Record<string, string>;
  plan?: Record<string, unknown>;
  addon?: Record<string, unknown>;
  replace?: Record<string, unknown>;
};

const pbOf = (process: Record<string, unknown> | null): PB | null =>
  process && process.pricebook && typeof process.pricebook === 'object' ? (process.pricebook as PB) : null;
const priced = (process: Record<string, unknown> | null) => !!pbOf(process)?.set;

/** The price book as the options screen uses it. Until it is marked as the company's real prices, no price at all. */
export function priceBookText(process: Record<string, unknown> | null): string {
  const pb = pbOf(process);
  if (!pb || !pb.set) return 'not set yet: no prices may be quoted; the tech says "Quote on site"';
  const parts: string[] = [];
  const names = pb.names || {};
  if (Object.keys(names).length) parts.push('Option names: ' + Object.values(names).join(', '));
  const plan = pb.plan || {};
  if (plan.name)
    parts.push(
      `Plan: ${plan.name} ${money(plan.price)}${plan.repairPct ? `, members save ${plan.repairPct}% on repairs` : ''}`
    );
  const ad = pb.addon || {};
  if (ad.item) parts.push(`Add-on: ${ad.item} ${money(ad.price)}`);
  const r = pb.replace || {};
  if (r.total != null)
    parts.push(
      `Replacement (systems ${r.fromAge ?? 10}+ years): ${money(r.total)}${r.monthly ? ` or ${money(r.monthly)}/mo for ${r.months} months${r.apr != null ? ` at ${r.apr}% APR` : ''} with approved credit` : ''}${r.includes ? ` (includes ${r.includes})` : ''}`
    );
  const steps = (Array.isArray(process!.steps) ? process!.steps : []) as Step[];
  const repairs = steps
    .flatMap(s => s.fields || [])
    .filter(f => f.rec && f.rec.item)
    .map(f => `${f.rec!.item} ${f.rec!.quote || f.rec!.price == null ? 'Quote on site' : money(f.rec!.price)}`);
  if (repairs.length) parts.push('Repairs: ' + repairs.join('; '));
  return parts.join('\n');
}

/** Every dollar amount the price book allows (only when it is set). */
export function bookAmounts(process: Record<string, unknown> | null): Set<number> {
  const out = new Set<number>();
  const pb = pbOf(process);
  if (!pb || !pb.set) return out;
  const add = (v: unknown) => {
    if (typeof v === 'number' && isFinite(v)) out.add(Math.round(v));
  };
  add(pb.plan?.price);
  add(pb.addon?.price);
  add(pb.replace?.total);
  add(pb.replace?.monthly);
  for (const s of (Array.isArray(process!.steps) ? process!.steps : []) as Step[])
    for (const f of s.fields || []) if (f.rec && !f.rec.quote) add(f.rec.price);
  return out;
}

/** The process context for one step: its goal, items and talking points, plus the other step names and the price book. */
export function stepContext(process: Record<string, unknown> | null, stepTitle: string | null): string {
  if (!process)
    return 'No published process for this track yet.\nPrice book: not set yet: no prices may be quoted; the tech says "Quote on site"';
  const steps = (Array.isArray(process.steps) ? process.steps : []) as Step[];
  const out: string[] = [
    `Process: ${String(process.name || 'company process')}. Steps: ${
      steps
        .map(s => s.title)
        .filter(Boolean)
        .join(' → ') || 'none'
    }`,
  ];
  const norm = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const st = stepTitle ? steps.find(s => s.title && norm(s.title) === norm(stepTitle)) : null;
  const pr = priced(process);
  if (st) {
    out.push(`Current step: ${st.title}`);
    if (st.goal) out.push(`Goal: ${st.goal}`);
    const say = st.say || st.script || st.coach;
    if (say) out.push(`Talking points: ${cut(String(say), 600)}`);
    const items = (st.fields || []).filter(f => f.label).slice(0, 25);
    if (items.length)
      out.push(
        'Items: ' +
          items
            .map(
              f =>
                `${f.label}${f.required ? ' (required)' : ''}${f.help ? ` - ${cut(f.help, 120)}` : ''}${f.rec?.item ? ` [if it fails: ${f.rec.item}${pr && !f.rec.quote && f.rec.price != null ? ' ' + money(f.rec.price) : ''}]` : ''}`
            )
            .join('; ')
      );
  } else if (stepTitle) out.push(`Current step: ${stepTitle}`);
  out.push('Price book: ' + cut(priceBookText(process), 1800));
  return out.join('\n');
}

export function buildPrompt(v: DraftInput): string {
  const first = (n: string) => (n || '').trim().split(/\s+/)[0] || n;
  const out: string[] = [
    `Company: ${v.company}`,
    `Leader: ${first(v.leaderName)}`,
    `Tech: ${first(v.techName)} (${v.track} track)`,
    '',
    stepContext(v.process, v.step),
  ];
  if (v.replies.length) {
    out.push('', `How ${first(v.leaderName)} has answered before (newest first):`);
    for (const r of v.replies.slice(0, 12)) out.push(`Q: ${cut(r.q, 240)}\nA: ${cut(r.a, 400)}`);
  }
  if (v.edits.length) {
    out.push('', 'Drafts the leader changed before sending:');
    for (const e of v.edits.slice(0, 5))
      out.push(`Q: ${cut(e.q, 200)}\nDraft: ${cut(e.draft, 300)}\nSent instead: ${cut(e.final, 300)}`);
  }
  if (v.heard.length) {
    out.push('', 'Last things said in the home (speech to text, may have errors):');
    for (const l of v.heard.slice(-12)) out.push(`${l.from}: ${cut(l.text, 220)}`);
  }
  if (v.recent.length) {
    out.push('', 'Coach thread so far:');
    for (const m of v.recent.slice(-8)) out.push(`${m.from}: ${cut(m.text, 240)}`);
  }
  const fit = buyerWriting(v.buyer || null, 'advice to the tech (how the tech should say it to this customer)');
  if (fit) out.push('', fit);
  out.push('', `${first(v.techName)} asks: ${v.question}`);
  return out.join('\n');
}

const DISCOUNT_RX =
  /\b(discount|discounted|\d+\s*%\s*off|percent off|knock (it )?off|take \$?\d+ off|waive|waived|free of charge|for free|no charge|price match|special price|best price|deal)\b/i;
const PROMISE_RX =
  /\b(guarantee[ds]?|promise[ds]?|warrant(y|ied)|will never|won'?t ever|definitely will|for sure will|lifetime)\b/i;
/** "Check before sending", decided by rules on top of the model's own flag: a discount, a price outside the book, a promise. */
export function checkFirst(answer: string, process: Record<string, unknown> | null): { check: boolean; why: string[] } {
  const why: string[] = [];
  const t = String(answer || '');
  if (DISCOUNT_RX.test(t)) why.push('a discount or a special price');
  const book = bookAmounts(process);
  const amounts = [...t.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?/g)].map(m =>
    Math.round(+m[1].replace(/,/g, ''))
  );
  const outside = amounts.filter(a => !book.has(a));
  if (outside.length)
    why.push(
      priced(process)
        ? `a price not in the price book (${outside.map(a => '$' + a.toLocaleString('en-US')).join(', ')})`
        : 'a price, and the price book is not set'
    );
  if (PROMISE_RX.test(t)) why.push('a promise or warranty');
  return { check: why.length > 0, why };
}

export function tidy(d: Draft, process: Record<string, unknown> | null = null): Draft {
  const answer = cut((d.answer || '').trim(), 700);
  const c = checkFirst(answer, process);
  const reason = c.check
    ? 'Check before sending: ' + c.why.join('; ') + '.' + (d.reason ? ' ' + d.reason.trim() : '')
    : (d.reason || '').trim();
  return {
    answer,
    topic: (['price', 'discount', 'technical', 'process', 'scheduling', 'objection', 'other'].includes(d.topic)
      ? d.topic
      : 'other') as Topic,
    confidence: Math.max(0, Math.min(100, Math.round(Number(d.confidence) || 0))),
    check_first: !!d.check_first || c.check,
    reason: cut(reason, 240),
  };
}

export async function draftAnswer(
  v: DraftInput,
  apiKey: string
): Promise<{
  draft: Draft | null;
  refused: boolean;
  model: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}> {
  const client = new Anthropic({ apiKey });
  // deno-lint-ignore no-explicit-any
  const req: any = {
    model: COPILOT_MODEL,
    max_tokens: 2000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: draftSystem(v.principles, v),
    messages: [{ role: 'user', content: buildPrompt(v) }],
  };
  if (takesFallback(COPILOT_MODEL)) {
    req.betas = ['server-side-fallback-2026-07-01'];
    req.fallbacks = 'default';
  }
  const response = await client.beta.messages.create(req);
  const p = PRICES[response.model] || PRICES[COPILOT_MODEL] || [4, 20];
  const inputTokens = response.usage.input_tokens,
    outputTokens = response.usage.output_tokens;
  const base = {
    model: response.model,
    inputTokens,
    outputTokens,
    costUsd: +((inputTokens * p[0] + outputTokens * p[1]) / 1e6).toFixed(5),
  };
  if (response.stop_reason === 'refusal') return { draft: null, refused: true, ...base };
  // deno-lint-ignore no-explicit-any
  const text = (response.content as any[]).flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  try {
    return { draft: tidy(JSON.parse(text) as Draft, v.process), refused: false, ...base };
  } catch {
    throw new Error("copilot: the model's answer was not valid JSON (stop: " + response.stop_reason + ')');
  }
}

/** 0 = identical, 1 = completely rewritten (word-level edit distance). Same formula as the console. */
export function editRatio(a: string, b: string): number {
  const x = (a || '').toLowerCase().split(/\s+/).filter(Boolean),
    y = (b || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!x.length && !y.length) return 0;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return +(prev[y.length] / Math.max(x.length, y.length)).toFixed(2);
}
