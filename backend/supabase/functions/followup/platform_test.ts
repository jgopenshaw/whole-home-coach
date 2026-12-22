// 0.34.0: platform defaults for the AI. Company first, then platform, then built-in; phrases from both levels.
const assertEquals = (a: unknown, b: unknown, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ' ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
import { clearPlatformCache, mergeAI, platformAI } from '../_shared/platform.ts';

Deno.test('company principles win; without them the platform default; without that null (built-in)', () => {
  const plat = { principles: 'Platform way.', avoid: [] };
  assertEquals(mergeAI({ ai_principles: 'Our way.' }, plat).principles, 'Our way.');
  assertEquals(mergeAI({ ai_principles: '   ' }, plat).principles, 'Platform way.');
  assertEquals(mergeAI(null, plat).principles, 'Platform way.');
  assertEquals(mergeAI({}, { principles: null, avoid: [] }).principles, null);
});

Deno.test("phrases never used: the platform list plus the company's, no repeats; facts are the company's only", () => {
  const r = mergeAI(
    { ai_avoid_phrases: ['Price good today only', 'act now'], ai_company_facts: 'Since 1985' },
    { principles: null, avoid: ['Act now', 'Best in town'] }
  );
  assertEquals(r.avoid, ['Act now', 'Best in town', 'Price good today only']);
  assertEquals(r.facts, 'Since 1985');
  assertEquals(mergeAI(null, { principles: null, avoid: ['x'] }).facts, null);
});

Deno.test('platformAI reads the defaults table, ignores bad rows, and survives a failed read', async () => {
  clearPlatformCache();
  const fake = {
    from: () => ({
      select: () => ({
        in: () =>
          Promise.resolve({
            data: [
              { key: 'ai_principles', value: 'Lead with care.' },
              { key: 'ai_avoid_phrases', value: ['No pressure', 7, ' '] },
            ],
          }),
      }),
    }),
  };
  assertEquals(await platformAI(fake), { principles: 'Lead with care.', avoid: ['No pressure'] });
  clearPlatformCache();
  const broken = {
    from: () => {
      throw new Error('down');
    },
  };
  assertEquals(await platformAI(broken), { principles: null, avoid: [] });
  clearPlatformCache();
});
