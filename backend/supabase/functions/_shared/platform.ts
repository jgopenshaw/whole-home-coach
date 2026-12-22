// Whole-Home Coach: platform defaults for the AI (admin console, 0.34.0).
// A platform admin sets defaults for every company: the AI guiding principles and phrases the AI never uses.
// - Principles: the company's own if it has them, else the platform default, else the built-in one
//   (callers pass null and the prompt builders fall back to DEFAULT_PRINCIPLES).
// - Phrases never used: the platform list plus the company's own (both apply).
// - Approved facts are the company's only.
// Read with the service role; cached for a minute so a busy function does not re-read on every call.

export type PlatformAI = { principles: string | null; avoid: string[] };
export type CompanyAI =
  | { ai_principles?: string | null; ai_company_facts?: string | null; ai_avoid_phrases?: string[] | null }
  | null
  | undefined;

let cache: { at: number; v: PlatformAI } | null = null;
export function clearPlatformCache() {
  cache = null;
}

// deno-lint-ignore no-explicit-any
export async function platformAI(admin: any): Promise<PlatformAI> {
  if (cache && Date.now() - cache.at < 60_000) return cache.v;
  const v: PlatformAI = { principles: null, avoid: [] };
  try {
    const { data } = await admin
      .from('platform_defaults')
      .select('key, value')
      .in('key', ['ai_principles', 'ai_avoid_phrases']);
    for (const r of (data || []) as { key: string; value: unknown }[]) {
      if (r.key === 'ai_principles' && typeof r.value === 'string' && r.value.trim()) v.principles = r.value;
      if (r.key === 'ai_avoid_phrases' && Array.isArray(r.value))
        v.avoid = r.value.filter((x): x is string => typeof x === 'string' && !!x.trim());
    }
  } catch (_e) {
    /* no platform defaults: the built-in ones apply */
  }
  cache = { at: Date.now(), v };
  return v;
}

/** The settings an AI call uses for one company: its own, falling back to the platform defaults. */
export function mergeAI(
  ten: CompanyAI,
  plat: PlatformAI
): { principles: string | null; facts: string | null; avoid: string[] } {
  const own = (ten?.ai_principles || '').trim();
  const seen = new Set<string>(),
    avoid: string[] = [];
  for (const p of [...(plat.avoid || []), ...((ten?.ai_avoid_phrases || []) as string[])]) {
    const k = String(p || '').trim();
    if (!k || seen.has(k.toLowerCase())) continue;
    seen.add(k.toLowerCase());
    avoid.push(k);
  }
  return {
    principles: own ? (ten?.ai_principles as string) : plat.principles || null,
    facts: ten?.ai_company_facts || null,
    avoid,
  };
}
