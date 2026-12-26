// Whole-Home Coach post-call review (Part 20): what goes to Claude Haiku and what comes back. Pure except analyze().
// Tested in analyze_test.ts.
//
// In:  the same visit record and transcript as the summary (summary.ts buildPrompt), plus the process the
//      phone ran (step titles, goals, required items) and, on sales calls, the 100-point scorecard.
// Out: customer priorities ranked from what they repeated and stressed, objections and how they were handled,
//      buying signals, follow-up actions, a marketing profile, risks, process steps that were not covered,
//      and on sales calls a scorecard with points, a reason and a quote for every line.
// Saved by index.ts to priorities, insights, step_events and scores (all source/actor/scored_by 'ai').
// Customer data: the transcript goes to the model like the summary's. Nothing here is copied to the learning
// store except priorities and scores, which hold no names (the learning export redacts free text).
//
// Model: Haiku-class (ANALYSIS_MODEL, default claude-haiku-5-5). Extraction and scoring against a fixed rubric
// do not need a larger model; the summary and the coach drafts stay on Sonnet.

import Anthropic from 'npm:@anthropic-ai/sdk';
import { buildPrompt, type VisitInput } from './summary.ts';
import { principlesBlock, type AiCompany } from '../_shared/principles.ts';
import { BUYER_REVIEW } from '../_shared/buyer.ts';

export const ANALYSIS_MODEL = Deno.env.get('ANALYSIS_MODEL') || 'claude-haiku-5-5';
// $ per million tokens [input, output]. Haiku 5.5: $0.10 / $0.50 up to 100K prompt tokens, $0.50 / $2.50 above.
export const PRICES: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
};
export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  let p = PRICES[model] || PRICES[ANALYSIS_MODEL] || [4, 20];
  if (model === 'claude-haiku-5-5' && inputTokens > 100000) p = [0.5, 2.5];
  return +((inputTokens * p[0] + outputTokens * p[1]) / 1e6).toFixed(5);
}

// The sales call scorecard and its tiers come from the phone's own code (field-app/js/sales.js), through the
// generated server rules (scripts/gen-server-rules.mjs, checked in CI), so the review can never drift from it.
import { SCORECARD, scTier } from '../rescore/rules.gen.ts';
type ScItem = { id: string; label: string; max: number };
type ScCat = { key: string; name: string; items: ScItem[] };
export const SALES_SCORECARD = SCORECARD as ScCat[];
const ITEM_MAX: Record<string, number> = Object.fromEntries(
  SALES_SCORECARD.flatMap(c => c.items.map(i => [i.id, i.max]))
);
/** Tiers at 85 and 70, as on the phone. */
export function tierOf(total: number): string {
  return (scTier(total) as { name: string }).name;
}

export type ProcessStep = { id: string; title: string; goal?: string; required: string[] };
export type AnalysisInput = VisitInput & { steps: ProcessStep[] };

export type Analysis = {
  priorities: { topic: string; why: string; weight: number; quotes: { text: string; at: string }[] }[];
  objections: { objection: string; type: string; response: string; resolved: boolean; quote: string; at: string }[];
  buying_signals: { signal: string; quote: string; at: string }[];
  followup_actions: { what: string; who: string; when: string }[];
  marketing: {
    segment: string;
    interests: string[];
    equipment_age_years: number | null;
    timeline: string;
    financing_interest: boolean;
  };
  risks: { risk: string; quote: string }[];
  missed_steps: { step_id: string; what: string }[];
  scorecard: { id: string; points: number; reason: string; quote: string; at: string }[];
  strengths: string[];
  improvements: string[];
  buyer?: BuyerReview; // know your buyer (always filled in by tidyAnalysis)
};
export type BuyerReview = {
  pace: string;
  focus: string;
  style: string;
  readiness: string;
  backup: string;
  evidence: { text: string; at: string }[];
  recorded: string;
  delivery_matched: boolean | null;
  note: string;
};
const STYLE_ENUM = ['Get to the point', 'Paint the picture', 'Step by step', 'Show the work', 'unclear'];

const s = { type: 'string' } as const;
const quoteAt = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'at'],
  properties: { text: s, at: s },
};
export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'priorities',
    'objections',
    'buying_signals',
    'followup_actions',
    'marketing',
    'risks',
    'missed_steps',
    'scorecard',
    'strengths',
    'improvements',
    'buyer',
  ],
  properties: {
    priorities: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'why', 'weight', 'quotes'],
        properties: { topic: s, why: s, weight: { type: 'number' }, quotes: { type: 'array', items: quoteAt } },
      },
    },
    objections: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['objection', 'type', 'response', 'resolved', 'quote', 'at'],
        properties: {
          objection: s,
          type: {
            type: 'string',
            enum: ['price', 'timing', 'trust', 'other_quotes', 'spouse_or_partner', 'need', 'financing', 'other'],
          },
          response: s,
          resolved: { type: 'boolean' },
          quote: s,
          at: s,
        },
      },
    },
    buying_signals: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['signal', 'quote', 'at'],
        properties: { signal: s, quote: s, at: s },
      },
    },
    followup_actions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['what', 'who', 'when'],
        properties: { what: s, who: s, when: s },
      },
    },
    marketing: {
      type: 'object',
      additionalProperties: false,
      required: ['segment', 'interests', 'equipment_age_years', 'timeline', 'financing_interest'],
      properties: {
        segment: s,
        interests: { type: 'array', items: s },
        equipment_age_years: { type: ['number', 'null'] },
        timeline: s,
        financing_interest: { type: 'boolean' },
      },
    },
    risks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['risk', 'quote'],
        properties: { risk: s, quote: s },
      },
    },
    missed_steps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['step_id', 'what'],
        properties: { step_id: s, what: s },
      },
    },
    scorecard: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'points', 'reason', 'quote', 'at'],
        properties: { id: s, points: { type: 'number' }, reason: s, quote: s, at: s },
      },
    },
    strengths: { type: 'array', items: s },
    improvements: { type: 'array', items: s },
    buyer: {
      type: 'object',
      additionalProperties: false,
      required: ['pace', 'focus', 'style', 'readiness', 'backup', 'evidence', 'recorded', 'delivery_matched', 'note'],
      properties: {
        pace: { type: 'string', enum: ['fast', 'measured', 'unclear'] },
        focus: { type: 'string', enum: ['results', 'people', 'mixed', 'unclear'] },
        style: { type: 'string', enum: STYLE_ENUM },
        readiness: { type: 'string', enum: ['ready', 'disengaged', 'none'] },
        backup: {
          type: 'string',
          enum: ['Get to the point', 'Paint the picture', 'Step by step', 'Show the work', 'none'],
        },
        evidence: { type: 'array', items: quoteAt },
        recorded: s,
        delivery_matched: { type: ['boolean', 'null'] },
        note: s,
      },
    },
  },
};

export const SYSTEM = `You review a finished in-home visit for a home services company (heating and cooling, plumbing, water treatment, electrical, insulation and indoor air quality: tune-ups, repairs, whole-home checks and in-home sales calls) so the pod leader can coach the employee and the company can follow up.
You get the visit record from the employee's phone, the process steps the employee was meant to follow, and the transcript with times ([m:ss]).

Return:
- priorities: what matters most to the customer, most important first, at most 5. Judge by how often they raised it, whether they came back to it, and how they said it (lines marked "stressed" were said louder or with raised pitch). topic: 2 to 4 plain words ("upstairs too hot", "monthly budget"). why: one line. weight: 0 to 1. quotes: up to 2 of the customer's own words with their time.
- objections: each concern the customer raised against going ahead, how the employee answered, and whether it was resolved by the end.
- buying_signals: moments the customer showed they were ready or leaning in (asking about install dates, financing, warranty, which option is better).
- followup_actions: what should happen next and who does it (employee, pod leader, office, install team, customer) and when ("not set" if nobody said).
- marketing: a short segment label (for example "aging system, comfort-driven", "price-sensitive, repair first"), interests (products or programs they asked about), equipment age in years if stated, their timeline in plain words, and whether they showed interest in financing. No names, addresses or contact details.
- risks: anything that could lose the job or cause a complaint (upset customer, cancellation talk, a promise made, a safety issue left open).
- missed_steps: process steps whose goal was not covered in the conversation or the record. Use the step id given. Only list a step when it clearly was not done; when unsure, leave it out.
- scorecard: only when a scorecard is given (sales calls). One entry per line id, with points from 0 up to that line's maximum, a one-line reason, and the best supporting quote with its time (empty strings if there is none). Score what was said, not what was tapped. Give full points only for clear evidence. Pressure, scare talk or false urgency loses points on "calm". Otherwise return an empty list.
- strengths and improvements: up to 3 each, specific to this visit, each one line. The first improvement is the one habit to fix on the next call.
${BUYER_REVIEW}

Rules:
- Use only what is in the record and the transcript. Never invent quotes, prices, dates or promises. Quotes are copied word for word from the transcript.
- Ignore lines that are not part of the visit (TV, radio, other people talking among themselves).
- Plain words, short lines. No names of customers in marketing, risks or priorities.`;

/** The review's system prompt, with the company's guiding principles. */
export function analysisSystem(principles: string | null | undefined, company?: AiCompany): string {
  return (
    SYSTEM +
    '\n\n' +
    principlesBlock(
      principles,
      "In the review: judge how the employee handled objections, and write strengths and improvements, against these principles and the method (guiding questions over telling, the customer's three questions, safety, comfort and efficiency). Scorecard points still follow the scorecard lines exactly. Flag in risks any claim about the company that is not in the approved facts, any phrase from the company's don't-say list, and any internal information said to the customer (discount limits, pay, commissions, internal numbers).",
      company
    )
  );
}

/** The user message: the summary's visit record and transcript, then the process steps and the scorecard. */
export function buildAnalysisPrompt(v: AnalysisInput): string {
  const out = [buildPrompt(v)];
  if (v.steps.length) {
    out.push('', 'Process steps the employee was meant to follow (id: title, goal, required items):');
    for (const st of v.steps)
      out.push(
        `- ${st.id}: ${st.title}${st.goal ? ` · goal: ${st.goal}` : ''}${st.required.length ? ` · required: ${st.required.join('; ')}` : ''}`
      );
  }
  if (v.track === 'sales') {
    out.push('', 'Scorecard (score every line; id, maximum points, what earns them):');
    for (const c of SALES_SCORECARD)
      for (const i of c.items) out.push(`- ${i.id} (max ${i.max}, ${c.name}): ${i.label}`);
  } else out.push('', 'No scorecard for this visit type: return an empty scorecard list.');
  return out.join('\n');
}

/** The steps the phone ran, from the process definition (only steps that applied to this system type). */
export function stepsOf(def: unknown, data: Record<string, unknown> = {}): ProcessStep[] {
  const steps =
    def && typeof def === 'object' && Array.isArray((def as { steps?: unknown[] }).steps)
      ? (def as { steps: unknown[] }).steps
      : [];
  return steps.flatMap(x => {
    const st = x as {
      id?: string;
      title?: string;
      goal?: string;
      cond?: string[];
      fields?: { label?: string; required?: boolean }[];
    };
    if (!st?.id || !st.title) return [];
    if (Array.isArray(st.cond) && st.cond.length && !st.cond.includes(String(data.f_systype ?? ''))) return [];
    return [
      {
        id: st.id,
        title: st.title,
        goal: st.goal ? String(st.goal).slice(0, 240) : undefined,
        required: (st.fields || [])
          .filter(f => f.required && f.label)
          .map(f => String(f.label))
          .slice(0, 12),
      },
    ];
  });
}

/** Keeps the answer inside what the apps and the database expect. */
export function tidyAnalysis(
  a: Analysis,
  v: AnalysisInput
): Analysis & { total: number | null; max: number | null; buyer: BuyerReview } {
  const stepIds = new Set(v.steps.map(x => x.id));
  const seen = new Set<string>();
  const scorecard =
    v.track === 'sales'
      ? (a.scorecard || [])
          .filter(r => ITEM_MAX[r.id] != null && !seen.has(r.id) && seen.add(r.id))
          .map(r => ({ ...r, points: Math.max(0, Math.min(ITEM_MAX[r.id], Math.round(Number(r.points) || 0))) }))
      : [];
  const complete = scorecard.length === Object.keys(ITEM_MAX).length;
  const total = complete ? scorecard.reduce((t, r) => t + r.points, 0) : null;
  const topics = new Set<string>();
  return {
    ...a,
    priorities: (a.priorities || [])
      .filter(p => p.topic && !topics.has(p.topic.toLowerCase()) && topics.add(p.topic.toLowerCase()))
      .slice(0, 5)
      .map(p => ({
        ...p,
        weight: Math.max(0, Math.min(1, Number(p.weight) || 0)),
        quotes: (p.quotes || []).slice(0, 2),
      })),
    objections: (a.objections || []).slice(0, 10),
    buying_signals: (a.buying_signals || []).slice(0, 10),
    followup_actions: (a.followup_actions || []).slice(0, 8),
    risks: (a.risks || []).slice(0, 6),
    missed_steps: (a.missed_steps || []).filter(m => stepIds.has(m.step_id)).slice(0, 10),
    scorecard,
    strengths: (a.strengths || []).filter(Boolean).slice(0, 3),
    improvements: (a.improvements || []).filter(Boolean).slice(0, 3),
    buyer: tidyBuyer(a.buyer),
    total,
    max: complete ? 100 : null,
  };
}

/** The buyer read inside the allowed values; "unclear" when the model gave something else. */
export function tidyBuyer(b: BuyerReview | null | undefined): BuyerReview {
  const pick = (x: unknown, ok: string[], d: string) => (ok.includes(String(x)) ? String(x) : d);
  const x = (b || {}) as Partial<BuyerReview>;
  return {
    pace: pick(x.pace, ['fast', 'measured', 'unclear'], 'unclear'),
    focus: pick(x.focus, ['results', 'people', 'mixed', 'unclear'], 'unclear'),
    style: pick(x.style, STYLE_ENUM, 'unclear'),
    readiness: pick(x.readiness, ['ready', 'disengaged', 'none'], 'none'),
    backup: pick(x.backup, ['Get to the point', 'Paint the picture', 'Step by step', 'Show the work', 'none'], 'none'),
    evidence: (x.evidence || []).filter(e => e && e.text).slice(0, 3),
    recorded: String(x.recorded || 'none').slice(0, 40),
    delivery_matched: typeof x.delivery_matched === 'boolean' ? x.delivery_matched : null,
    note: String(x.note || '').slice(0, 300),
  };
}

export async function analyze(
  v: AnalysisInput,
  apiKey: string
): Promise<{
  analysis: ReturnType<typeof tidyAnalysis> | null;
  refused: boolean;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const client = new Anthropic({ apiKey });
  // deno-lint-ignore no-explicit-any
  const req: any = {
    model: ANALYSIS_MODEL,
    max_tokens: 8000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: analysisSystem(v.principles, v),
    messages: [{ role: 'user', content: buildAnalysisPrompt(v) }],
  };
  // the refusal fallback setting only goes to Sonnet or Opus; on Haiku a refusal just means no review for this visit
  if (/sonnet|opus/i.test(ANALYSIS_MODEL)) {
    req.betas = ['server-side-fallback-2026-07-01'];
    req.fallbacks = 'default';
  }
  const response = await client.beta.messages.create(req);
  const inputTokens = response.usage.input_tokens,
    outputTokens = response.usage.output_tokens;
  const base = {
    model: response.model,
    inputTokens,
    outputTokens,
    costUsd: costUsd(response.model, inputTokens, outputTokens),
  };
  if (response.stop_reason === 'refusal') return { analysis: null, refused: true, ...base };
  // deno-lint-ignore no-explicit-any
  const text = (response.content as any[]).flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  try {
    return { analysis: tidyAnalysis(JSON.parse(text) as Analysis, v), refused: false, ...base };
  } catch {
    throw new Error("analysis: the model's answer was not valid JSON (stop: " + response.stop_reason + ')');
  }
}
