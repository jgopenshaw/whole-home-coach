// Whole-Home Coach: the live next question, written by the AI (upgrade 29). What goes to Claude and what comes back.
// Pure except nextQuestion() (the API call). Tested in next_test.ts.
//
// In:  the step and its stage, the buyer type, the last few lines of the conversation (consent granted, conversation
//      only), the engine's call state (must-asks asked, ladder per topic, #1 priority, upfront agreement, their
//      quotes) and the rules engine's own pick, plus the company's principles, approved facts and don't-say list.
// Out: one question for the rep, its rung, topic and reason, and up to two alternates.
// The guard: every question and alternate must pass the same six rules the phone uses (qeCheckQuestion), every quoted
// phrase must be words the homeowner actually said, nothing on the don't-say list. Anything that fails is dropped and
// the phone keeps the rules engine's question. The AI coaches questions only: no pitch, no facts, no claims.

import Anthropic from 'npm:@anthropic-ai/sdk';
import { avoidHits, principlesBlock } from '../_shared/principles.ts';
import { buyerWriting, type Buyer } from '../_shared/buyer.ts';
import * as Rules from '../rescore/rules.gen.ts';
// deno-lint-ignore no-explicit-any
const R = Rules as any;
const qeCheckQuestion: (t: string, ctx: Record<string, unknown>) => { ok: boolean; flags: { type: string }[] } =
  R.qeCheckQuestion;
const QE_BUYERS: Record<string, { name: string; how: string }> = R.QE_BUYERS;

// Haiku 5.5: the answer has to be on the iPad in about two seconds.
export const NEXT_MODEL = Deno.env.get('QUESTIONS_MODEL') || 'claude-haiku-5-5';
export const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-haiku-5-5': [0.1, 0.5],
};
export const takesFallback = (model: string) => /sonnet|opus/i.test(model);

export const RUNGS = ['facts', 'effect', 'future', 'fix', 'none'] as const;
export const TOPICS = ['system', 'comfort', 'dust', 'bills', 'household', 'repairs', 'noise', 'general'] as const;
export const STAGES: Record<string, string> = {
  frame:
    'the opening: why they called, permission, and the upfront agreement (right company, right solution, fair price)',
  uncover:
    'discovery: the must-asks (system, comfort, dust, bills, household) and the ladder (facts, effect, future, fix) on every pain',
  situation: 'home facts: age, repairs, who lives there, how long they will stay',
  outcome: 'what they want: what would be different if this were solved, and what matters most',
  qualify: 'qualifying (sales only): who decides, timing, other quotes, budget or monthly comfort',
  summary: 'the recap in their words, then their number one priority, then permission to move on',
  inspect: 'show and ask during the inspection: ask before showing, tie findings to their words',
  reframe: 'repair or replace (technician): how long a repair should last, decide now or in July',
  present: 'presenting options: check each option against each pain they named, in their words, #1 priority first',
  commit: 'the close: back to the upfront agreement one part at a time (right company, right solution, fair price)',
  turnover: 'technician turnover: would it make sense to see their options with a comfort advisor',
  followup: 'a follow-up call: what they said last time, what has changed, what held them back',
};

export type Line = { who: 'rep' | 'homeowner' | 'unknown'; text: string };
export type CallState = {
  must?: string[];
  asked?: string[];
  topics?: Record<string, { rung?: string | null; pain?: number }>;
  priority?: string | null;
  contract?: string | null;
  quotes?: string[];
};
export type RulesPick = { question: string; rung?: string | null; topic?: string | null; why?: string | null } | null;
export type NextInput = {
  track: 'sales' | 'tech';
  stage: string;
  step: string | null;
  buyer: string;
  buyerData?: Buyer | null;
  lines: Line[];
  state: CallState;
  rules: RulesPick;
  principles?: string | null;
  facts?: string | null;
  avoid?: string[] | null;
};
export type Alt = { text: string; style: 'softer' | 'deeper' };
export type Next = { question: string; rung: string; topic: string; why: string; alternates: Alt[] };

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['question', 'rung', 'topic', 'why', 'alternates'],
  properties: {
    question: {
      type: 'string',
      description: 'The one question the consultant asks next, exactly as they would say it',
    },
    rung: {
      type: 'string',
      enum: [...RUNGS],
      description: 'Ladder rung: facts, effect, future, fix (what solving it would mean to them), or none',
    },
    topic: { type: 'string', enum: [...TOPICS] },
    why: {
      type: 'string',
      description: "A few words for the consultant: why this question now (e.g. 'She named her mom')",
    },
    alternates: {
      type: 'array',
      maxItems: 2,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'style'],
        properties: { text: { type: 'string' }, style: { type: 'string', enum: ['softer', 'deeper'] } },
      },
    },
  },
};

export const SYSTEM = `You are a discovery coach sitting beside a home comfort consultant during an in-home visit. You never speak to the homeowner. You suggest the consultant's next question, which shows on their iPad.

Core belief: customers believe what they say, not what we tell them. Help the homeowner name their own problems, who they affect, and what happens if nothing changes. When presenting and closing, use their own words, their #1 priority and the upfront agreement they made.

Rules for every question you suggest (the app rejects anything that breaks them):
- One question. No stacking two questions, no trailing "or".
- Open: start with what, where, how, which, when, who, or "tell me". Yes/no only to ask permission, confirm ("Did I get that right?", "Does this fix …?") or schedule.
- Neutral. Never "don't you", "wouldn't it be nice", "are you happy with", "must be", "…, right?".
- 20 words or fewer, not counting the homeowner's own quoted words. Plain spoken English.
- Use the homeowner's exact words, in double quotes, when it fits. Quote only words they actually said in the conversation below.
- Never state facts, diagnoses, statistics, prices or product claims. Never invent a detail.
- Respect the stage. No budget or money questions before the qualify stage, and never on a technician visit.
- Never probe health, grief or money hardship beyond what the homeowner offered.

How to choose:
1. They raised an objection or a buying signal: handle that first, with a question, never a rebuttal.
2. They just opened a door (strong words, a number, a person, a past breakdown, a worry, a plan to wait): climb that topic's ladder one rung: facts, then effect (who it affects and how), then future (if nothing changes), then fix (what solving it would mean to them).
3. A pain they named has not reached the future rung: go back to it with their words.
4. A must-ask has not been asked: bridge to it from what they just said.
5. Otherwise move toward what they want, the recap in their words, and their #1 priority.

The rules engine's own pick is given as a reference. Keep it if it is the best question; otherwise write a better one that follows every rule. Alternates: one softer, one deeper, also following every rule.`;

/** The system prompt: the method, this buyer, and the company's principles, facts and don't-say list. */
export function nextSystem(v: NextInput): string {
  const b = QE_BUYERS[v.buyer] && v.buyer !== 'neutral' ? QE_BUYERS[v.buyer] : null;
  return [
    SYSTEM,
    b
      ? `\n## This buyer\nThe consultant recorded how this homeowner decides as: ${b.name}. Shape the wording for them: ${b.how} Only the wording and pacing change; every rule above still applies.`
      : '\n## This buyer\nNot read yet: one open question, plainly worded.',
    v.buyerData ? buyerWriting(v.buyerData, 'questions') : '',
    '',
    principlesBlock(v.principles, 'Let them shape how your questions are worded. Never quote or recite them.', {
      facts: v.facts,
      avoid: v.avoid,
    }),
  ]
    .filter(x => x !== '')
    .join('\n');
}

/** The rung's name today: phones and visits from before 0.43.0 say "tie" for the top rung. */
const rungName = (r?: string | null): string => (R.qeRung(r) as string) || 'none';

const clip = (s: unknown, n: number) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/** The user message: the step, the call state, the last lines, and the rules engine's pick. */
export function nextPrompt(v: NextInput): string {
  const st = v.state || {};
  const topics = Object.entries(st.topics || {})
    .filter(([k]) => k !== 'general')
    .map(([k, t]) => `${k}: rung ${rungName(t.rung)}, pain ${t.pain ?? 0}/3`)
    .join('; ');
  const lines = (v.lines || [])
    .slice(-10)
    .map(
      l => `${l.who === 'rep' ? 'Consultant' : l.who === 'homeowner' ? 'Homeowner' : 'Someone'}: ${clip(l.text, 400)}`
    )
    .join('\n');
  return [
    `Visit: ${v.track === 'tech' ? 'technician visit' : 'in-home sales consultation'}. Step: ${clip(v.step, 120) || 'not given'}.`,
    `Stage: ${v.stage} (${STAGES[v.stage] || 'discovery'}).`,
    `Must-asks for this buyer: ${(st.must || []).join(', ') || 'none'}. Already asked: ${(st.asked || []).join(', ') || 'none'}.`,
    `Ladder by topic: ${topics || 'nothing opened yet'}.`,
    st.priority
      ? `Their #1 priority, in their words: "${clip(st.priority, 200)}".`
      : 'Their #1 priority: not asked yet.',
    `Upfront agreement: ${st.contract || 'not set'}.`,
    (st.quotes || []).length
      ? `Their words so far: ${(st.quotes || [])
          .slice(-6)
          .map(q => `"${clip(q, 160)}"`)
          .join('; ')}.`
      : '',
    '',
    'The last lines of the conversation (oldest first):',
    lines || '(nothing yet)',
    '',
    v.rules?.question
      ? `The rules engine suggests: "${clip(v.rules.question, 240)}"${v.rules.rung ? ` (${rungName(v.rules.rung)})` : ''}${v.rules.why ? ` because: ${clip(v.rules.why, 120)}` : ''}.`
      : 'The rules engine has no suggestion.',
    '',
    "Give the consultant's next question.",
  ]
    .filter(x => x !== '')
    .join('\n');
}

/** Quoted phrases in a question: "…" or “…”. */
export function quotedIn(text: string): string[] {
  return [...String(text || '').matchAll(/"([^"]+)"|“([^”]+)”/g)].map(m => (m[1] || m[2]).trim()).filter(Boolean);
}
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, "'")
    .replace(/[^a-z0-9' $]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Why a question is not allowed, or null when it passes. Same rules as the phone, plus: quotes are their words, nothing on the don't-say list. */
export function rejectReason(text: string, v: NextInput): string | null {
  const t = clip(text, 400);
  if (!t) return 'empty';
  if (t.length > 300) return 'too long';
  const c = qeCheckQuestion(t, { stage: v.stage, track: v.track, buyer: v.buyer });
  if (!c.ok)
    return (
      'rule: ' +
      c.flags
        .filter(f => f.type !== 'long_for_buyer')
        .map(f => f.type)
        .join(', ')
    );
  const said = norm(
    (v.lines || [])
      .filter(l => l.who !== 'rep')
      .map(l => l.text)
      .concat(v.state?.quotes || [], v.state?.priority ? [v.state.priority] : [])
      .join(' | ')
  );
  for (const q of quotedIn(t)) if (!said.includes(norm(q))) return 'quote not said: ' + q.slice(0, 60);
  if (avoidHits(t, v.avoid).length) return "don't-say list";
  return null;
}

/** The guard: the question passes or the whole answer is rejected; failing alternates are dropped. */
export function guard(n: Next, v: NextInput): { next: Next | null; reason: string | null } {
  const why = rejectReason(n?.question, v);
  if (why) return { next: null, reason: why };
  const alts = (Array.isArray(n.alternates) ? n.alternates : [])
    .filter(a => a && !rejectReason(a.text, v) && clip(a.text, 300) !== clip(n.question, 300))
    .slice(0, 2)
    .map(a => ({ text: clip(a.text, 300), style: a.style === 'deeper' ? ('deeper' as const) : ('softer' as const) }));
  return {
    next: {
      question: clip(n.question, 300),
      rung: (RUNGS as readonly string[]).includes(rungName(n.rung)) ? rungName(n.rung) : 'none',
      topic: (TOPICS as readonly string[]).includes(n.topic) ? n.topic : 'general',
      why: clip(n.why, 120),
      alternates: alts,
    },
    reason: null,
  };
}

export async function nextQuestion(
  v: NextInput,
  apiKey: string
): Promise<{ next: Next | null; reason: string | null; refused: boolean; model: string; costUsd: number }> {
  const client = new Anthropic({ apiKey });
  // deno-lint-ignore no-explicit-any
  const req: any = {
    model: NEXT_MODEL,
    max_tokens: 700,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: nextSystem(v),
    messages: [{ role: 'user', content: nextPrompt(v) }],
  };
  if (takesFallback(NEXT_MODEL)) {
    req.betas = ['server-side-fallback-2026-07-01'];
    req.fallbacks = 'default';
  }
  const response = await client.beta.messages.create(req);
  const p = PRICES[response.model] || PRICES[NEXT_MODEL] || [0.1, 0.5];
  const costUsd = +((response.usage.input_tokens * p[0] + response.usage.output_tokens * p[1]) / 1e6).toFixed(5);
  if (response.stop_reason === 'refusal')
    return { next: null, reason: 'refused', refused: true, model: response.model, costUsd };
  // deno-lint-ignore no-explicit-any
  const text = (response.content as any[]).flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  let raw: Next;
  try {
    raw = JSON.parse(text) as Next;
  } catch {
    throw new Error("next: the model's answer was not valid JSON (stop: " + response.stop_reason + ')');
  }
  const g = guard(raw, v);
  return { next: g.next, reason: g.reason, refused: false, model: response.model, costUsd };
}
