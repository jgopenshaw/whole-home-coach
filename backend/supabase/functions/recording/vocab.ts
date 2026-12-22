// Words the transcription engine should know (Deepgram Nova-3 "keyterm" prompting).
// ---------------------------------------------------------------------------------
// Three sources, most specific first:
//   1. the company's own list: tenants.settings.vocabulary (leader console > Settings > Transcript vocabulary):
//      brands it installs, its membership plan and offer names, its own job words
//   2. the visit's process: option names, membership plan, add-ons and replacement lines from its price book,
//      when the process has one (upgrade 13), plus a process's own "vocabulary" list
//   3. built-in trade terms, chosen by the visit's trades (see tradesFor): HVAC, plumbing (water heaters),
//      water treatment, electrical, insulation, indoor air quality
// Deepgram allows 500 tokens of keyterms per request and recommends focused lists, so the list is
// deduplicated and cut to MAX_TERMS and an estimated token budget, company words first.
// Pure: tested in vocab_test.ts.

export const MAX_TERMS = 90;
export const TOKEN_BUDGET = 420; // under Deepgram's 500, with room for its own counting

// Brand and part names the engine tends to mishear. Very common English words are left out on purpose
// (boosting common words hurts more than it helps).
export const TRADE_TERMS: Record<string, string[]> = {
  hvac: [
    // brands
    'Trane',
    'Carrier',
    'Lennox',
    'Rheem',
    'Ruud',
    'Goodman',
    'Amana',
    'Daikin',
    'York',
    'Bryant',
    'Payne',
    'American Standard',
    'Heil',
    'Tempstar',
    'Coleman',
    'Luxaire',
    'Mitsubishi',
    'Fujitsu',
    'Bosch',
    'Frigidaire',
    'Ducane',
    'Armstrong Air',
    'AirEase',
    'Honeywell',
    'ecobee',
    'Nest',
    // parts and equipment
    'dual run capacitor',
    'capacitor',
    'contactor',
    'compressor',
    'condenser coil',
    'evaporator coil',
    'blower motor',
    'ECM motor',
    'PSC motor',
    'inducer motor',
    'flame sensor',
    'hot surface igniter',
    'heat exchanger',
    'gas valve',
    'pressure switch',
    'limit switch',
    'rollout switch',
    'control board',
    'defrost board',
    'reversing valve',
    'TXV',
    'expansion valve',
    'line set',
    'condensate pump',
    'condensate line',
    'float switch',
    'drain pan',
    'air handler',
    'heat pump',
    'mini split',
    'ductless',
    'plenum',
    'hard start kit',
    'zoning',
    // tests and readings
    'refrigerant',
    'R-410A',
    'R-22',
    'R-454B',
    'R-32',
    'superheat',
    'subcooling',
    'static pressure',
    'delta T',
    'amp draw',
    'microfarads',
    'manometer',
    'carbon monoxide',
    'combustion analysis',
    'SEER2',
    'HSPF2',
    'AFUE',
    'tonnage',
    'BTU',
    'Manual J',
  ],
  plumbing: [
    'water heater',
    'tankless water heater',
    'anode rod',
    'dip tube',
    'expansion tank',
    'thermal expansion',
    'T&P valve',
    'relief valve',
    'sediment',
    'flush',
    'flue',
    'draft hood',
    'power vent',
    'thermocouple',
    'gas control valve',
    'pressure reducing valve',
    'PRV',
    'recirculation pump',
    'shutoff valve',
    'hose bib',
    'PEX',
    'galvanized pipe',
    'polybutylene',
    'water hammer',
    'backflow',
    'slab leak',
    'hydro jetting',
    'Rinnai',
    'Navien',
    'Noritz',
    'Bradford White',
    'A.O. Smith',
    'State Water Heaters',
  ],
  water: [
    'water softener',
    'reverse osmosis',
    'RO system',
    'TDS',
    'grains per gallon',
    'hardness',
    'chloramine',
    'carbon filter',
    'whole-house filter',
    'brine tank',
    'resin',
    'regeneration',
    'salt-free conditioner',
    'scale buildup',
    'sediment filter',
    'Culligan',
    'Kinetico',
    'EcoWater',
    'Pelican',
    'Aquasana',
    'pH',
  ],
  electrical: [
    'breaker panel',
    'main breaker',
    'Federal Pacific',
    'Stab-Lok',
    'Zinsco',
    'Square D',
    'Siemens',
    'Eaton',
    'Cutler-Hammer',
    'Murray',
    'Challenger',
    'AFCI',
    'GFCI',
    'whole-home surge protector',
    'aluminum wiring',
    'knob and tube',
    'double tap',
    'tandem breaker',
    'grounding rod',
    'bonding',
    'subpanel',
    'load center',
    '200 amp service',
    'service upgrade',
    'EV charger',
    'meter base',
  ],
  insulation: [
    'blown-in insulation',
    'batt insulation',
    'R-value',
    'R-38',
    'R-49',
    'cellulose',
    'radiant barrier',
    'attic baffles',
    'soffit vents',
    'ridge vent',
    'air sealing',
    'spray foam',
    'attic fan',
    'vapor barrier',
  ],
  iaq: [
    'MERV 13',
    'MERV',
    'HEPA',
    'media cabinet',
    'UV light',
    'PCO',
    'bipolar ionization',
    'REME HALO',
    'iWave',
    'air scrubber',
    'dehumidifier',
    'humidifier',
    'ERV',
    'HRV',
    'duct cleaning',
    'blower wheel',
    'return plenum',
    'AprilAire',
  ],
};
export const TRADES = Object.keys(TRADE_TERMS);

// Home Health sections (homehealth.js MODS) and the trade each one inspects.
const SECTION_TRADE: Record<string, string> = {
  hvac: 'hvac',
  load: 'hvac',
  air: 'iaq',
  wh: 'plumbing',
  water: 'water',
  ins: 'insulation',
  elec: 'electrical',
};
// Visit types that walk the whole home (new-visit form, app.js VISIT_TYPES).
const WHOLE_HOME = /whole[- ]home/i;

/** The trades a visit covers: HVAC (the core trade) plus every Home Health section switched on in its process;
 *  every trade for a whole-home visit; a process may also name its own: definition.trades = ["plumbing", ...]. */
export function tradesFor(definition: unknown, visitType?: string | null): string[] {
  // deno-lint-ignore no-explicit-any
  const d = (definition || {}) as any;
  if (visitType && WHOLE_HOME.test(visitType)) return [...TRADES];
  const out = new Set<string>(['hvac']);
  for (const t of Array.isArray(d.trades) ? d.trades : []) if (TRADE_TERMS[t]) out.add(t);
  for (const s of Array.isArray(d.steps) ? d.steps : []) {
    if (s && s.special === 'hh' && s.off !== true && s.enabled !== false && SECTION_TRADE[s.hh])
      out.add(SECTION_TRADE[s.hh]);
  }
  return [...out];
}

/** Built-in terms for these trades, taken in turn from each list (first trade first), so every trade is
 *  represented when the cap is reached. */
export function builtInTerms(trades: string[]): string[] {
  const lists = trades.filter(t => TRADE_TERMS[t]).map(t => TRADE_TERMS[t]);
  const out: string[] = [];
  for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

export type VocabSources = { company?: unknown; process?: unknown; trades?: string[]; builtIn?: string[] };

/** Rough token estimate: about 1.4 tokens per word, plus one for numbers and symbols in brand-like terms. */
export function estTokens(term: string): number {
  const words = term.trim().split(/\s+/).filter(Boolean).length;
  const extra = (term.match(/[0-9\-./&]/g) || []).length ? 1 : 0;
  return Math.ceil(words * 1.4) + extra;
}

/** One entry may hold several terms: Deepgram treats a whole value as one literal, so split on commas,
 *  semicolons and line breaks. */
function split(t: unknown): string[] {
  return typeof t === 'string' ? t.split(/[\r\n,;]+/) : [];
}
function clean(t: unknown): string | null {
  if (typeof t !== 'string') return null;
  const s = t.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > 60) return null;
  if (!/[a-z]/i.test(s)) return null;
  return s;
}
const many = (xs: unknown[]) =>
  xs
    .flatMap(split)
    .map(clean)
    .filter((x): x is string => !!x);

/** Option names, membership plan, add-ons and replacement lines from a process's price book (if it has one). */
export function processTerms(definition: unknown): string[] {
  // deno-lint-ignore no-explicit-any
  const d = (definition || {}) as any;
  const pb = d.pricebook || {};
  const out: unknown[] = [];
  if (pb.plan) out.push(pb.plan.short, pb.plan.name && String(pb.plan.name).split(/[(]/)[0]);
  if (pb.names) out.push(...Object.values(pb.names));
  for (const a of pb.addons || []) out.push(a && (a.item || a.name));
  for (const l of (pb.replace && pb.replace.lines) || []) out.push(l && l.name && String(l.name).split(/[(]/)[0]);
  if (Array.isArray(d.vocabulary)) out.push(...d.vocabulary);
  return many(out);
}

/** The keyterms for one transcription request: company words first, deduplicated, inside Deepgram's limits. */
export function buildKeyterms(src: VocabSources): string[] {
  const company = Array.isArray(src.company) ? src.company : typeof src.company === 'string' ? [src.company] : [];
  const builtIn = src.builtIn ?? builtInTerms(src.trades ?? ['hvac']);
  const all = [...many(company), ...processTerms(src.process), ...many(builtIn)];
  const seen = new Set<string>();
  const out: string[] = [];
  let tokens = 0;
  for (const t of all) {
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    if (out.length >= MAX_TERMS) break;
    const n = estTokens(t);
    if (tokens + n > TOKEN_BUDGET) continue; // a shorter term further down may still fit
    seen.add(k);
    out.push(t);
    tokens += n;
  }
  return out;
}

/** Adds keyterm=... once per term (Deepgram: repeat the parameter; URLSearchParams encodes spaces). */
export function addKeyterms(q: URLSearchParams, terms: string[], model: string): URLSearchParams {
  if (!/^nova-3/.test(model)) return q; // older models use "keywords" instead; not used here
  for (const t of terms) q.append('keyterm', t);
  return q;
}
