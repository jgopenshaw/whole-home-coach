// Whole-Home Coach: practice mode (upgrade 27). The AI plays the homeowner from a scenario card so a rep can practice
// discovery questions. Pure except practiceAnswer() (the API call). Tested in practice_test.ts.
//
// In:  the card (from the shared Question Engine, QE_SCENARIOS), the buyer type the rep chose to practice against,
//      the conversation so far and the rep's new line.
// Out: the homeowner's answer, whether it revealed the card's hidden fact, and the homeowner's mood.
// The homeowner answers only what was asked: a closed or leading question gets a short answer, a stacked question an
// answer to its last part, and the hidden fact comes out only when a question finds it. Practice lines are not
// customer data, but they are still never stored or sent to the learning store: only the score is saved.

import Anthropic from 'npm:@anthropic-ai/sdk';
import * as Rules from '../rescore/rules.gen.ts';
// the shared engine is plain JavaScript: give its tables a shape here
type Card = {
  key: string;
  title: string;
  buyer: string;
  mood: string;
  brief: string;
  hidden: { fact: string; find: string; re: RegExp; say: string };
};
// deno-lint-ignore no-explicit-any
const R = Rules as any;
export const QE_SCENARIOS: Record<string, Card> = R.QE_SCENARIOS;
const QE_BUYERS: Record<string, unknown> = R.QE_BUYERS;
const qeFindsHidden: (card: string, line: string) => boolean = R.qeFindsHidden;

// Haiku 5.5: fast enough for a back-and-forth, a fraction of a cent a line.
export const PRACTICE_MODEL = Deno.env.get('QUESTIONS_MODEL_PRACTICE') || 'claude-haiku-5-5';
export const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-haiku-5-5': [0.1, 0.5],
};
export const takesFallback = (model: string) => /sonnet|opus/i.test(model);

export type Turn = { from: 'rep' | 'homeowner'; text: string };
export type Mood = 'guarded' | 'neutral' | 'warming' | 'open';
export type PracticeAnswer = { answer: string; revealed_hidden: boolean; mood: Mood };
export type PracticeInput = {
  card: string;
  buyer: string;
  turns: Turn[];
  line: string;
  mood?: string;
  revealed?: boolean;
};

export const MOODS: Mood[] = ['guarded', 'neutral', 'warming', 'open'];
export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'revealed_hidden', 'mood'],
  properties: {
    answer: { type: 'string', description: 'What the homeowner says next, 1 to 3 short spoken sentences' },
    revealed_hidden: { type: 'boolean', description: 'true only if this answer reveals the hidden fact' },
    mood: { type: 'string', enum: MOODS, description: 'How open the homeowner feels after this line' },
  },
};

const BUYER_PLAY: Record<string, string> = {
  neutral: 'An ordinary homeowner: friendly, answers plainly.',
  driver:
    'A get-to-the-point buyer: brisk, short answers, cares about results, cost and time. Impatient with small talk or long questions.',
  socializer:
    'A paint-the-picture buyer: chatty and warm, tells little stories about the family and the house, drifts off topic and needs steering.',
  relater:
    'A step-by-step buyer: gentle and careful, talks about how each person in the house feels, wants to be asked before things happen, dislikes pressure.',
  analytical:
    'A show-the-work buyer: precise and factual, gives numbers, dates and patterns when asked precisely, distrusts vague claims.',
  ready: 'A Ready buyer: knows what they want and why, short and clear, wants to get to the point.',
  disengaged:
    'A Disengaged buyer: not looking to buy, guarded, short answers, warms up only if the person is curious and not pushy.',
};

/** The homeowner's system prompt for a card and buyer type. */
export function practiceSystem(cardKey: string, buyer: string): string {
  const c = QE_SCENARIOS[cardKey] || QE_SCENARIOS.A;
  const b = QE_BUYERS[buyer] ? buyer : c.buyer;
  return `You are role-playing a homeowner so a home service technician or sales consultant can practice asking good discovery questions. Stay in character. Never coach, never mention that you are an AI, never break the role.

Your situation: ${c.brief}
Your buyer type: ${BUYER_PLAY[b] || BUYER_PLAY.neutral}
Hidden fact: ${c.hidden.fact}. Reveal it ONLY when the person asks ${c.hidden.find}. Until then, do not hint at it.

How you answer:
- Answer only what was asked, in 1 to 3 short spoken sentences. Plain words, no lists.
- A yes/no question ("Is it…", "Do you…", "Have you noticed…", "Did it have any problems?") gets a short answer with no detail.
- A leading question ("Are you happy with…", "Don't you want…") gets a short, slightly flat answer.
- Two questions at once: answer only the last one.
- A statement or a pitch from them gets a short "Okay." or "Mm-hm." Lecturing or pressure makes you more guarded.
- Open, curious questions that build on your own words make you warmer and more detailed. Questions about how it affects you or your family get feelings and people. Questions about the future ("If nothing changes…") get your honest worry.
- Never invent facts beyond your situation. If asked something it does not cover, answer like a real person, briefly and consistently.
- Do not volunteer a solution, and do not ask to buy anything. If they have earned it with good questions, you may say you would want to know your options.

Set revealed_hidden to true only on the answer that reveals the hidden fact. Set mood to how open you feel after this exchange: guarded, neutral, warming or open.`;
}

const clip = (s: unknown, n: number) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/** The conversation so far, then the rep's new line. */
export function practicePrompt(v: PracticeInput): string {
  const turns = (v.turns || [])
    .slice(-16)
    .map(t => `${t.from === 'rep' ? 'Them' : 'You'}: ${clip(t.text, 400)}`)
    .join('\n');
  return `${turns ? 'Conversation so far:\n' + turns + '\n\n' : ''}Your mood right now: ${MOODS.includes(v.mood as Mood) ? v.mood : (QE_SCENARIOS[v.card] || QE_SCENARIOS.A).mood}.${v.revealed ? ' You have already shared the hidden fact; you can talk about it freely now.' : ''}\n\nThey say: ${clip(v.line, 400)}\n\nAnswer as the homeowner.`;
}

/** Keep the answer short and the flags honest. The hidden fact only counts when the rep's line can find it. */
export function tidyPractice(a: PracticeAnswer, v: PracticeInput): PracticeAnswer {
  let answer = clip(a.answer, 400).replace(/^["“]|["”]$/g, '');
  if (!answer) answer = 'Hmm.';
  const mood: Mood = MOODS.includes(a.mood) ? a.mood : 'neutral';
  // the model may say it revealed the fact; it counts only once, and only on a line that could find it
  const revealed = !!a.revealed_hidden && !v.revealed && qeFindsHidden(v.card, v.line);
  return { answer, revealed_hidden: revealed, mood };
}

export function validCard(k: unknown): string | null {
  const s = String(k || '').toUpperCase();
  return QE_SCENARIOS[s] ? s : null;
}
export function validBuyer(k: unknown, card: string): string {
  const s = String(k || '').toLowerCase();
  return QE_BUYERS[s] && s !== 'neutral' ? s : QE_SCENARIOS[card].buyer;
}
export function turnsOf(v: unknown): Turn[] {
  return (Array.isArray(v) ? v : [])
    .slice(-16)
    .map(t => ({
      from: (t as Turn)?.from === 'rep' ? ('rep' as const) : ('homeowner' as const),
      text: clip((t as Turn)?.text, 400),
    }))
    .filter(t => t.text);
}

export async function practiceAnswer(
  v: PracticeInput,
  apiKey: string
): Promise<{ result: PracticeAnswer | null; refused: boolean; model: string; costUsd: number }> {
  const client = new Anthropic({ apiKey });
  // deno-lint-ignore no-explicit-any
  const req: any = {
    model: PRACTICE_MODEL,
    max_tokens: 600,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: practiceSystem(v.card, v.buyer),
    messages: [{ role: 'user', content: practicePrompt(v) }],
  };
  if (takesFallback(PRACTICE_MODEL)) {
    req.betas = ['server-side-fallback-2026-07-01'];
    req.fallbacks = 'default';
  }
  const response = await client.beta.messages.create(req);
  const p = PRICES[response.model] || PRICES[PRACTICE_MODEL] || [0.1, 0.5];
  const costUsd = +((response.usage.input_tokens * p[0] + response.usage.output_tokens * p[1]) / 1e6).toFixed(5);
  if (response.stop_reason === 'refusal') return { result: null, refused: true, model: response.model, costUsd };
  // deno-lint-ignore no-explicit-any
  const text = (response.content as any[]).flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  try {
    return {
      result: tidyPractice(JSON.parse(text) as PracticeAnswer, v),
      refused: false,
      model: response.model,
      costUsd,
    };
  } catch {
    throw new Error("practice: the model's answer was not valid JSON (stop: " + response.stop_reason + ')');
  }
}
