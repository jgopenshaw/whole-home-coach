// Part 20: which model does what. Run: deno test --allow-env --allow-read models_test.ts
import { SUMMARY_MODEL, takesFallback } from './summary.ts';
import { ANALYSIS_MODEL, costUsd } from './analyze.ts';
import { COPILOT_MODEL } from '../copilot/draft.ts';
import { CLEANUP_MODEL, cleanupCost, takesFallback as cleanupFallback } from '../recording/ai_cleanup.ts';
const eq = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};

Deno.test('Sonnet writes (summary, follow-up, coach drafts); Haiku cleans up and reviews', () => {
  eq(SUMMARY_MODEL, 'claude-sonnet-5-5', 'summary and follow-up');
  eq(COPILOT_MODEL, 'claude-sonnet-5-5', 'coach drafts');
  eq(CLEANUP_MODEL, 'claude-haiku-5-5', 'transcript clean-up (was Opus)');
  eq(ANALYSIS_MODEL, 'claude-haiku-5-5', 'post-call review');
});
Deno.test('the refusal fallback setting only goes to Sonnet or Opus', () => {
  eq(
    [takesFallback('claude-sonnet-5-5'), takesFallback('claude-opus-5-5'), takesFallback('claude-haiku-5-5')],
    [true, true, false],
    'summary'
  );
  eq([cleanupFallback('claude-sonnet-5-5'), cleanupFallback('claude-haiku-5-5')], [true, false], 'cleanup');
});
Deno.test("costs logged at each model's price", () => {
  eq(cleanupCost('claude-haiku-5-5', 30000, 3000), 0.0045, 'cleanup on Haiku');
  eq(costUsd('claude-haiku-5-5', 30000, 3000), 0.0045, 'review on Haiku');
});
