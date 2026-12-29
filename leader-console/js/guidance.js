/* =========================================================
   Whole-Home Coach: step guidance (Expert in the Room, PR 4)
   ---------------------------------------------------------
   A step may carry guidance beside its goal and coach tip: which of the three customer questions it builds (earns),
   why it exists (purpose), why it works (psychology), suggested wording (keyLines), what a yes to each question looks
   like on this step (checkIn), common mistakes (watchOuts) and what the app records (captures). All optional, for any
   template. The phone shows the key lines under the next question and folds the rest into "Why this step works";
   the builder edits them in the "Step guidance" card.

   Key lines may use two kinds of placeholder:
     company details  {{company_name}} … (Admin › Company details): the value, or an amber "Fill this in" marker
     live             {{reason_1}}, {{top_pain}} … : the homeowner's words, captured in this visit
   A line that needs a live placeholder not captured yet is never shown with a gap or a made-up value: it is held back,
   and the phone says how many lines will appear and what to capture. A line written as
   'If they say “…”: …' shows the homeowner's words as a small label above the reply.
   Shared byte for byte by the field app and the console.
   ========================================================= */
/* Live placeholders: what the rep captures in the visit. The label finishes "appear once you capture …". */
const GUIDE_LIVE = {
  reason_1: 'their first reason',
  reason_2: 'their second reason',
  reason_3: 'their third reason',
  top_pain: 'their top pain',
  pain_2: 'their second pain',
  pain_3: 'their third pain',
  quote: 'their most vivid words',
  person: 'who it affects',
  room: 'the room',
  desired_outcome: 'what they want',
  priority: 'their priorities',
  lead_source: 'the lead source',
  // from the lead card picked in step 1 of The Whole-Home Visit (js/lead-cards.js)
  their_reason: 'why they called',
  lead_question: 'why they called',
  lead_bridge: 'why they called',
};
/* The field that holds the lead card, and what each placeholder takes from it. */
const GUIDE_LEAD_PH = { their_reason: 'say', lead_question: 'ask', lead_bridge: 'bridge' };
/* Which capture field fills each live placeholder in the built-in template. A field may also say so itself (f.ph). */
const GUIDE_FIELD_PH = {
  e_reason1: 'reason_1',
  e_reason2: 'reason_2',
  e_reason3: 'reason_3',
  e_top_pain: 'top_pain',
  e_pain2: 'pain_2',
  e_pain3: 'pain_3',
  e_quote: 'quote',
  e_person: 'person',
  e_room: 'room',
  e_outcome: 'desired_outcome',
  e_priorities: 'priority',
  e_lead_source: 'lead_source',
};
const GUIDE = (() => {
  const PH = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
  const WHEN = /^If they say “([^”]+)”:\s*(.+)$/;
  const IF_YES = /^If they said yes to the health check:\s*(.+)$/; // The Whole-Home Visit (js/visit-template.js)
  const keysOf = text => [...String(text == null ? '' : text).matchAll(PH)].map(m => m[1]);
  const isCompany = k => !!(window.CompanyProfile && CompanyProfile.field(k));
  const isLive = k => !isCompany(k) && Object.prototype.hasOwnProperty.call(GUIDE_LIVE, k);
  const blank = v => v == null || (Array.isArray(v) ? !v.length : !String(v).trim());
  const list = v => (Array.isArray(v) ? v.map(x => String(x == null ? '' : x).trim()).filter(Boolean) : []);

  /** The live values captured so far: { reason_1: 'You were recommended…', … } from the visit's answers. */
  function live(steps, data) {
    const out = {};
    const card = window.LeadCards && LeadCards.of(data);
    if (card) for (const [k, from] of Object.entries(GUIDE_LEAD_PH)) if (card[from]) out[k] = card[from];
    for (const s of steps || [])
      for (const f of (s && s.fields) || []) {
        const k = f.ph || GUIDE_FIELD_PH[f.id];
        if (!k || out[k] != null) continue;
        const v = (data || {})[f.id];
        if (blank(v)) continue;
        out[k] = Array.isArray(v) ? v.join(', ') : String(v);
        if (k === 'priority') out[k] = out[k].split(',')[0].trim(); // the first one they picked
      }
    return out;
  }
  /** Their words inside a sentence the rep says: no full stop, no capital in the middle, "their daughter" as "your
      daughter". before: the text in front of them. */
  const PLAIN =
    /^(the|a|an|my|our|your|their|his|her|its|we|you|they|he|she|it|it['’]s|there|everyone|everything|nobody|someone|this|that|these|those|when|every|all|no|not|upstairs|downstairs|quiet|fresher|smaller|better|higher|lower|lowest|more|longer|quick|trouble-free|simpler|getting)\b/i;
  function spoken(key, value, before) {
    let v = String(value == null ? '' : value)
      .trim()
      .replace(/[.!]+$/, '');
    if (key === 'person' || key === 'room')
      v = v.replace(/\b(my|our|their)\b/gi, m => (/^[A-Z]/.test(m) ? 'Your' : 'your'));
    const middle = /[^\s.?!:“"]\s*$/.test(before || '');
    return middle && isLive(key) && key !== 'lead_source' && PLAIN.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v;
  }
  /** Key lines to show now, and those held back until something is captured. health: their answer about the health check. */
  function lines(step, liveVals, health) {
    const show = [],
      held = [];
    const partner = !!(window.CompanyProfile && CompanyProfile.isPartner((liveVals || {}).lead_source));
    for (const line of list(step && step.keyLines)) {
      const yes = line.match(IF_YES);
      if (yes && health !== 'yes') continue;
      const raw = yes ? yes[1] : line;
      if (keysOf(raw).includes('lead_source') && !partner) continue; // only a lead that came through a partner
      const need = keysOf(raw).filter(k => isLive(k) && blank((liveVals || {})[k]));
      if (need.length) {
        held.push({ text: raw, need });
        continue;
      }
      const m = raw.match(WHEN);
      show.push(m ? { when: m[1], text: m[2] } : { when: '', text: raw });
    }
    return { show, held };
  }
  /** "1 more line appears once you capture their third reason." */
  function heldNote(held) {
    if (!held || !held.length) return '';
    const need = [];
    for (const h of held) for (const k of h.need) if (!need.includes(k)) need.push(k);
    const names = [...new Set(need.map(k => GUIDE_LIVE[k] || k.replace(/_/g, ' ')))];
    const join = names.length < 3 ? names.join(' and ') : names.slice(0, -1).join(', ') + ' and ' + names.slice(-1);
    const n = held.length;
    return `${n} more line${n === 1 ? ' appears' : 's appear'} once you capture ${join}.`;
  }
  /** The three customer questions of a process (the Expert template's when the process has none). */
  function questions(proc) {
    const q = proc && Array.isArray(proc.questions3) && proc.questions3.length ? proc.questions3 : null;
    return q || (typeof EXPERT_QUESTIONS !== 'undefined' ? EXPERT_QUESTIONS : []);
  }
  /** Does the step carry anything for "Why this step works"? */
  function hasWhy(step) {
    const c = (step && step.checkIn) || {};
    return !!(
      step &&
      (String(step.purpose || '').trim() ||
        String(step.psychology || '').trim() ||
        list(step.watchOuts).length ||
        Object.keys(c).some(k => String(c[k] || '').trim()))
    );
  }
  /** Builder: a list kept one item per line in a text box. */
  const fromText = t =>
    String(t == null ? '' : t)
      .split('\n')
      .map(x => x.trim())
      .filter(Boolean);
  const toText = v => list(v).join('\n');
  /** Builder: the placeholders a manager can insert, by kind. */
  function tokens() {
    const company = window.CompanyProfile
      ? CompanyProfile.FIELDS.filter(f => !f.setting).map(f => ({ key: f.key, label: f.marker }))
      : [];
    const words = Object.keys(GUIDE_LIVE).map(k => ({ key: k, label: k.replace(/_/g, ' ') }));
    return { words, company };
  }
  return {
    LIVE: GUIDE_LIVE,
    keysOf,
    isLive,
    live,
    spoken,
    lines,
    heldNote,
    questions,
    hasWhy,
    list,
    fromText,
    toText,
    tokens,
  };
})();
if (typeof window !== 'undefined') window.GUIDE = GUIDE;
