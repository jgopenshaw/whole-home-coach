// Know your buyer, for the AI: how the customer decides, as the employee recorded it on the "Know your buyer" step,
// and how each writing AI should adapt to it. Only the delivery adapts: the recommendation, scope, price and
// disclosures never change with a buyer type. The type comes from what the customer said and did in the visit,
// never from job, age, gender or the house.

export const STYLES: Record<string, { name: string; open: string; detail: string; tone: string; ask: string }> = {
  driver: {
    name: 'Get to the point',
    open: 'the recommendation, the price and the soonest date, up front',
    detail: 'short: the result and the date',
    tone: 'brisk and direct; no small talk',
    ask: 'Does this solve it? Shall we pick a date?',
  },
  socializer: {
    name: 'Paint the picture',
    open: 'what life at home will feel like once it is solved',
    detail: 'light: no spec sheet; tie the price to what excited them',
    tone: 'warm and lively',
    ask: 'Is this the one? Let me write down what we agreed.',
  },
  relater: {
    name: 'Step by step',
    open: 'what each person told us, in their words',
    detail: 'gentle: one step at a time, reviews, warranty and who to call',
    tone: 'calm and unhurried; never press for a quick yes',
    ask: 'What would each of you need to feel good about this?',
  },
  analytical: {
    name: 'Show the work',
    open: 'how we reached the recommendation (what we measured and what it means)',
    detail: 'full: numbers itemized, nothing rounded, specs and warranty terms',
    tone: 'steady and exact; no "trust me"',
    ask: 'Which numbers would you like to check before deciding?',
  },
};
export const READY: Record<string, { name: string; how: string }> = {
  'ready buyer': {
    name: 'Ready buyer',
    how: 'They named the system, features and budget: confirm what they asked for, say plainly whether it fits the home, and give the quote.',
  },
  'disengaged buyer': {
    name: 'Disengaged buyer',
    how: 'They were not looking today: a short, respectful written summary and an open door. No push.',
  },
};

export type Buyer = { style: string | null; backup: string | null; first: string | null; detail: string | null };
type Item = { item_id?: string; value?: unknown };

/** The key for a recorded type: today's label ("Step by step"), a key, or a name saved before the plain labels
    (one word, the same as the key). Null when it is none of these. */
export function styleKey(v: string | null | undefined): string | null {
  const s = String(v || '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  const all: Record<string, { name: string }> = { ...STYLES, ...READY };
  const hit = Object.keys(all).find(k => k === s || all[k].name.toLowerCase() === s);
  return hit || null;
}
/** Today's label for a recorded type; anything unrecognized (like "None") is returned as it is. */
export function styleLabel(v: string | null): string | null {
  const k = styleKey(v);
  return k ? ({ ...STYLES, ...READY } as Record<string, { name: string }>)[k].name : v;
}

/** The buyer type the employee recorded (the "Know your buyer" picks), or null when the visit has none. */
export function buyerOf(checklist: Item[] | null | undefined): Buyer | null {
  const v = (id: string) => {
    const x = (checklist || []).find(c => c.item_id === id)?.value;
    return typeof x === 'string' && x.trim() ? x.trim() : null;
  };
  const b = {
    style: styleLabel(v('f_bstyle')),
    backup: styleLabel(v('f_bbackup')),
    first: v('f_border'),
    detail: v('f_bdetail'),
  };
  return b.style || b.first || b.detail ? b : null;
}
/** Also accepts the picks straight from the phone's data (the coach draft gets them with the question). */
export function buyerOfData(data: Record<string, unknown> | null | undefined): Buyer | null {
  const d = data || {};
  return buyerOf(['f_bstyle', 'f_bbackup', 'f_border', 'f_bdetail'].map(k => ({ item_id: k, value: d[k] })));
}

/** One line for the visit record. */
export function buyerLine(b: Buyer | null): string {
  if (!b) return '';
  const parts = [
    `Buyer type recorded by the employee: ${b.style || 'not set'}${b.backup && b.backup !== 'None' ? ` (backup ${b.backup})` : ''}.`,
  ];
  if (b.first)
    parts.push(
      `The customer asked for ${b.first === 'Recommendation first' ? 'the recommendation first' : 'how we got there first'}.`
    );
  if (b.detail) parts.push(`Detail they wanted: ${b.detail === 'Short version' ? 'the short version' : 'all of it'}.`);
  return parts.join(' ');
}

/** How a writing AI should adapt to this buyer. The customer's own answers (order, detail) beat the type. */
export function buyerWriting(b: Buyer | null, what: string): string {
  if (!b) return '';
  const key = styleKey(b.style) || '';
  const rd = READY[key];
  if (rd)
    return `How this customer decides: ${rd.name}. ${rd.how} Adapt only the delivery of the ${what}; never the recommendation, scope, price or disclosures.`;
  const s = STYLES[key];
  if (!s) return '';
  const first =
    b.first === 'Recommendation first'
      ? 'the recommendation'
      : b.first === 'How I got there first'
        ? 'how we reached the recommendation'
        : s.open;
  const detail =
    b.detail === 'Short version' ? 'short' : b.detail === 'All of it' ? 'full, with the numbers itemized' : s.detail;
  return [
    `How this customer decides: ${s.name}${b.backup && b.backup !== 'None' ? ` (backup ${b.backup})` : ''}. Shape the ${what} for them:`,
    `- Open with ${first}.`,
    `- Detail: ${detail}.`,
    `- Tone: ${s.tone}.`,
    `- If you ask for anything, ask the way they decide, like: "${s.ask}"`,
    `- Their own answers beat the type: ${b.first || b.detail ? 'they told the employee how they want it (above), so follow that.' : 'none recorded.'}`,
    '- Only the delivery adapts. The recommendation, scope, price, options and disclosures stay exactly as on record. Never mention the buyer type to the customer.',
  ].join('\n');
}

/** For the post-call review: what to judge. */
export const BUYER_REVIEW = `- buyer: how this customer decides, judged only from what they said and did in the visit (never from job, age, gender, the house or the neighborhood).
  pace: "fast" (short answers or quick talk, interrupts, skips ahead), "measured" (pauses, finishes the thought, wants things in order) or "unclear".
  focus: "results" (cost, timing, specs, performance), "people" (family, neighbors, feelings, stories), "mixed" or "unclear".
  style: Get to the point (fast + results), Paint the picture (fast + people), Step by step (measured + people), Show the work (measured + results), or "unclear" when there are not at least two signals on each.
  readiness: "ready" (they named the system, features and budget), "disengaged" (not looking today) or "none".
  backup: the second style if the person is a blend, else "none".
  evidence: up to 3 of the customer's own words with times that show it.
  recorded: the type the employee recorded (from the record), or "none".
  delivery_matched: true if the employee presented the way this buyer decides (Get to the point: recommendation and date first, brisk; Paint the picture: life at home, light on specs; Step by step: what each person said, one step at a time, no pressure; Show the work: how they got there, itemized numbers), false if not, null if there was no presentation.
  note: one line for the pod leader: does the recorded type fit what you heard, and the one delivery change that would help most.`;
