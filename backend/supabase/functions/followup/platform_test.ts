// 0.34.0: platform defaults for the AI. Company first, then platform, then built-in; phrases from both levels.
const assertEquals = (a: unknown, b: unknown, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ' ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};
import { clearPlatformCache, companyFacts, mergeAI, platformAI } from '../_shared/platform.ts';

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

Deno.test('Company details that state facts join the approved facts; prices and the rest never do', () => {
  const ten = {
    ai_company_facts: 'Licensed and insured.',
    company_profile: {
      company_name: 'Demo Home Services',
      company_story_facts: 'Family owned since 1998',
      company_story_effect: '',
      company_promise: 'We do it right the first time',
      proof_points: ['Techs are our own employees', ' ', 'A+ rating'],
      price_range_low: '$7,000',
      price_range_typical: '$11,000',
      office_call_label: 'the office',
      lead_sources: [{ name: 'Neighbor referral', partner: false }],
      typical_appointment_length: '90 minutes',
    },
  };
  const f = mergeAI(ten, { principles: null, avoid: [] }).facts as string;
  assertEquals(
    f,
    'Company name: Demo Home Services\nOur story: Family owned since 1998\nOur promise: We do it right the first time\n' +
      'Proof points:\n- Techs are our own employees\n- A+ rating\nLicensed and insured.'
  );
  for (const no of ['$7,000', '$11,000', 'the office', 'Neighbor referral', '90 minutes'])
    if (f.includes(no)) throw new Error('should not reach the AI: ' + no);
  assertEquals(mergeAI({ company_profile: { company_name: '  ' } }, { principles: null, avoid: [] }).facts, null);
  assertEquals(companyFacts({ company_profile: { company_name: 'Pilot Co' } }), 'Company name: Pilot Co');
});
