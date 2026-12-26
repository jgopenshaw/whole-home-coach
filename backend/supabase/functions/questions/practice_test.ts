// Upgrade 27: practice mode, the AI homeowner. Run: deno test --allow-env practice_test.ts
import {
  MOODS,
  PRACTICE_MODEL,
  practicePrompt,
  practiceSystem,
  QE_SCENARIOS,
  SCHEMA,
  takesFallback,
  tidyPractice,
  turnsOf,
  validBuyer,
  validCard,
} from './practice.ts';

const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

Deno.test('Haiku plays the homeowner by default; no fallback setting for Haiku', () => {
  ok(PRACTICE_MODEL === 'claude-haiku-5-5', PRACTICE_MODEL);
  ok(!takesFallback(PRACTICE_MODEL) && takesFallback('claude-sonnet-5-5'), 'fallback');
});

Deno.test('every card has a brief, a buyer type and a hidden fact the prompt keeps behind a question', () => {
  for (const k of Object.keys(QE_SCENARIOS)) {
    const p = practiceSystem(k, '');
    const c = QE_SCENARIOS[k];
    ok(p.includes(c.brief) && p.includes(c.hidden.fact) && p.includes('ONLY when the person asks'), 'card ' + k);
    ok(p.includes('Never coach') && p.includes('never mention that you are an AI'), 'stays in character ' + k);
  }
});

Deno.test('the buyer type the rep picks changes how the homeowner plays', () => {
  ok(practiceSystem('A', 'driver').includes('A get-to-the-point buyer: brisk'), 'driver');
  ok(practiceSystem('A', 'relater').includes('A step-by-step buyer'), 'relater');
  ok(practiceSystem('F', '').includes('A get-to-the-point buyer'), 'card F default is a get-to-the-point buyer');
  ok(
    validBuyer('Show the work', 'A') === 'analytical' &&
      validBuyer('wizard', 'C') === 'disengaged' &&
      validBuyer('neutral', 'D') === 'relater',
    'valid buyer'
  );
});

Deno.test('cards and turns are checked', () => {
  ok(validCard('f') === 'F' && validCard('Z') === null && validCard(null) === null, 'cards');
  const t = turnsOf([
    { from: 'rep', text: 'How has it been?' },
    { from: 'x', text: 'Fine' },
    { from: 'rep', text: '' },
    'junk',
  ]);
  ok(t.length === 2 && t[0].from === 'rep' && t[1].from === 'homeowner', JSON.stringify(t));
  ok(
    turnsOf(Array.from({ length: 40 }, (_, i) => ({ from: 'rep', text: 'q' + i }))).length === 16,
    'last 16 turns only'
  );
});

Deno.test('the prompt carries the conversation, the mood and the new line', () => {
  const p = practicePrompt({
    card: 'F',
    buyer: 'driver',
    turns: [
      { from: 'rep', text: 'How did it do?' },
      { from: 'homeowner', text: 'It works.' },
    ],
    line: 'Who lives here with you?',
    mood: 'neutral',
  });
  ok(
    p.includes('Them: How did it do?') &&
      p.includes('You: It works.') &&
      p.includes('They say: Who lives here with you?') &&
      p.includes('mood right now: neutral'),
    p
  );
  ok(
    practicePrompt({ card: 'C', buyer: '', turns: [], line: 'Hi?' }).includes('mood right now: guarded'),
    'card mood by default'
  );
});

Deno.test("the hidden fact counts only when the rep's line can find it, and only once", () => {
  const yes = tidyPractice(
    { answer: 'My mom lives with us.', revealed_hidden: true, mood: 'open' },
    { card: 'F', buyer: 'driver', turns: [], line: 'Who lives here with you?' }
  );
  ok(yes.revealed_hidden, 'found');
  const no = tidyPractice(
    { answer: 'My mom lives with us.', revealed_hidden: true, mood: 'open' },
    { card: 'F', buyer: 'driver', turns: [], line: 'How are your bills?' }
  );
  ok(!no.revealed_hidden, "a line that can't find it");
  const again = tidyPractice(
    { answer: 'Yes, mom.', revealed_hidden: true, mood: 'open' },
    { card: 'F', buyer: 'driver', turns: [], line: 'Who lives here?', revealed: true }
  );
  ok(!again.revealed_hidden, 'only once');
  const t = tidyPractice(
    { answer: '"' + 'x'.repeat(900) + '"', revealed_hidden: false, mood: 'angry' as never },
    { card: 'A', buyer: '', turns: [], line: 'Hi?' }
  );
  ok(t.answer.length <= 400 && !t.answer.startsWith('"') && t.mood === 'neutral', 'clipped, unquoted, known mood');
  ok(MOODS.length === 4 && (SCHEMA.required as string[]).includes('revealed_hidden'), 'schema');
});
