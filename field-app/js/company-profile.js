/* =========================================================
   Company details for templates (Expert in the Room, upgrade PR 2)
   ---------------------------------------------------------
   Admins fill these once per company in the console (Admin ›
   Company details). Template text uses them as placeholders,
   written {{company_name}}. On the phone a filled one shows its
   value; an empty one shows an amber "Fill this in" marker,
   never the raw {{...}}.
   - Signed in: the company's own details (tenants.company_profile,
     saved by set_company_profile). Nothing made up: empty stays empty.
   - Demo mode: the sample company's details below, with three left
     empty on purpose so the markers can be seen.
   Company wording, not customer data.
   ========================================================= */
const COMPANY_FIELDS = [
  {
    key: 'company_name',
    label: 'Company name',
    marker: 'company name',
    group: 'story',
    kind: 'text',
    max: 120,
    used: 'Step 3, Introduction, and the scorecard PDF',
  },
  {
    key: 'company_phone',
    label: 'Phone number for homeowners',
    marker: 'our phone number',
    group: 'story',
    kind: 'text',
    max: 30,
    placeholder: '(555) 010-0100',
    used: 'The scorecard PDF',
  },
  {
    key: 'typical_appointment_length',
    label: 'Typical appointment length',
    marker: 'appointment length',
    group: 'story',
    kind: 'text',
    max: 60,
    placeholder: 'about 90 minutes',
    used: 'Step 4, Upfront contract',
  },
  {
    key: 'company_story_facts',
    label: 'Story facts',
    marker: 'company story',
    group: 'story',
    kind: 'long',
    max: 800,
    help: '2 to 4 short facts: founding, how you hire and train, what you stand behind',
    used: 'Step 3, Introduction',
  },
  {
    key: 'company_story_effect',
    label: 'What that means for the homeowner',
    marker: 'what our story means for you',
    group: 'story',
    kind: 'long',
    max: 600,
    placeholder: 'For example: the person who shows up is someone we trained and trust in our own homes.',
    used: 'Step 3, Introduction',
  },
  {
    key: 'company_promise',
    label: 'Your promise',
    marker: 'our promise',
    group: 'story',
    kind: 'long',
    max: 600,
    help: 'Your guarantee, or what you do if anything is not right',
    used: 'Step 3, Introduction',
  },
  {
    key: 'proof_points',
    label: 'Proof points',
    marker: 'proof points',
    group: 'proof',
    kind: 'list',
    max: 120,
    help: 'Reviews, ratings, certifications, years in business',
    used: 'Step 3, Introduction',
  },
  {
    key: 'lead_sources',
    label: 'Lead sources',
    marker: 'lead source',
    group: 'proof',
    kind: 'sources',
    max: 60,
    help: 'Mark a partner (for example a retail partner): the price check-in then asks about them',
    used: 'Step 1, Prepare, and step 9, Check in before price',
  },
  {
    key: 'price_range_low',
    label: 'Low',
    marker: 'low price',
    group: 'price',
    kind: 'price',
    max: 20,
    used: 'Step 3, Introduction',
  },
  {
    key: 'price_range_typical',
    label: 'Typical',
    marker: 'typical price',
    group: 'price',
    kind: 'price',
    max: 20,
    used: 'Step 3, Introduction',
  },
  {
    key: 'price_range_high',
    label: 'High',
    marker: 'high price',
    group: 'price',
    kind: 'price',
    max: 20,
    used: 'Step 3, Introduction',
  },
  {
    key: 'office_call_label',
    label: 'What reps call the office call',
    marker: 'office call',
    group: 'price',
    kind: 'text',
    max: 60,
    placeholder: 'call the office',
    used: 'Step 11, Objections and the office call',
  },
  {
    key: 'trades_offered',
    label: 'Trades you offer',
    marker: 'trades you offer',
    group: 'trades',
    kind: 'trades',
    used: 'The Whole-Home Visit, step 3',
  },
  {
    key: 'health_check_time',
    label: 'How long the home health check takes',
    marker: 'health check time',
    group: 'trades',
    kind: 'text',
    max: 60,
    placeholder: 'about 30 minutes',
    used: 'The Whole-Home Visit, step 4',
  },
  // settings, not wording: they always have a value, so nothing asks for them to be filled in
  {
    key: 'table_close_pct',
    label: 'The most a price can move (percent)',
    marker: 'table close limit',
    group: 'table',
    kind: 'percent',
    setting: true,
    start: 3,
    most: 25,
  },
  {
    key: 'table_close_approver',
    label: 'Who can approve',
    marker: 'who approves a table close',
    group: 'table',
    kind: 'choice',
    setting: true,
    start: 'manager',
    options: { manager: 'Managers and admins', lead: 'Managers, admins and pod leaders' },
  },
];
/* The trades a company can offer, as people say them in the introduction. The keys are the ones in js/trades.js. */
const OFFERED_TRADES = {
  hvac: 'heating and air',
  plumbing: 'plumbing',
  water: 'water quality',
  electrical: 'electrical',
  insulation: 'insulation',
};
const COMPANY_GROUPS = [
  ['story', 'Your story'],
  ['proof', 'Proof and lead sources'],
  ['price', 'Price ranges and the office call'],
  ['trades', 'Trades you offer'],
  ['table', 'Table close'],
];
// The sample company only (demo mode). Three are left empty so the "Fill this in" markers show.
const COMPANY_DEMO = {
  company_name: 'Demo Home Services',
  company_phone: '(555) 010-0100',
  typical_appointment_length: 'about 90 minutes',
  company_story_facts:
    'Family owned since 1998. Everyone we send is a full-time employee, background-checked. Weekly training for every tech.',
  company_story_effect: '',
  company_promise: 'If anything isn’t right, we come back and make it right, at no cost to you.',
  proof_points: ['4.9 stars from 2,100 reviews', 'Licensed, bonded and insured', '25 years in business'],
  lead_sources: [
    { name: 'Website', partner: false },
    { name: 'Referral', partner: false },
    { name: 'Tech-generated', partner: false },
    { name: 'Retail partner', partner: true },
  ],
  price_range_low: '$9,000',
  price_range_typical: '',
  price_range_high: '',
  office_call_label: 'call the office',
  trades_offered: ['hvac', 'plumbing', 'water', 'electrical', 'insulation'],
  health_check_time: 'about 30 minutes',
};
const COMPANY_DEMO_KEY = 'whcoach_company_profile_demo';

const CompanyProfile = (() => {
  const field = k => COMPANY_FIELDS.find(f => f.key === k) || null;
  const signedInNow = () =>
    !!(window.Backend && Backend.status && Backend.status().on && Backend.me && Backend.me() && Backend.me().tenant);
  function demoSaved() {
    try {
      const v = JSON.parse(localStorage.getItem(COMPANY_DEMO_KEY) || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (e) {
      return null;
    }
  }
  /** The company's details: its own when signed in (empty stays empty), the sample company's in demo mode. */
  function get() {
    if (signedInNow()) return Backend.me().tenant.company_profile || {};
    return demoSaved() || COMPANY_DEMO;
  }
  /** A value as text people read, or '' when it is not filled in. */
  function valueText(k, p) {
    const f = field(k);
    const v = (p || get())[k];
    if (!f || v == null) return '';
    if (f.kind === 'trades') return offeredText(v);
    if (f.kind === 'list') return (Array.isArray(v) ? v : []).filter(Boolean).join(', ');
    if (f.kind === 'sources')
      return (Array.isArray(v) ? v : [])
        .map(x => (x && x.name) || '')
        .filter(Boolean)
        .join(', ');
    return String(v).trim();
  }
  /** "heating and air, plumbing, and insulation" */
  function offeredText(v) {
    const l = offeredKeys(v).map(k => OFFERED_TRADES[k]);
    if (l.length < 3) return l.join(' and ');
    return l.slice(0, -1).join(', ') + ', and ' + l[l.length - 1];
  }
  const offeredKeys = v => Object.keys(OFFERED_TRADES).filter(k => (Array.isArray(v) ? v : []).includes(k));
  /** The table close rules: { pct, approver }. Each has a starting value until an admin changes it. */
  function tableClose(p) {
    const c = clean(p || get());
    return { pct: c.table_close_pct, approver: c.table_close_approver };
  }
  const isFilled = (k, p) => valueText(k, p) !== '';
  function count(p) {
    const l = COMPANY_FIELDS.filter(f => !f.setting),
      n = l.filter(f => isFilled(f.key, p)).length;
    return { filled: n, total: l.length, missing: l.length - n };
  }
  /** Tidy what an admin typed into the saved shape (the database checks it again). */
  function clean(input) {
    const out = {};
    for (const f of COMPANY_FIELDS) {
      const v = (input || {})[f.key];
      if (f.kind === 'list')
        out[f.key] = (Array.isArray(v) ? v : [])
          .map(x => String(x || '').trim())
          .filter(Boolean)
          .slice(0, 12)
          .map(x => x.slice(0, f.max));
      else if (f.kind === 'sources')
        out[f.key] = (Array.isArray(v) ? v : [])
          .map(x => ({
            name: String((x && x.name) || '')
              .trim()
              .slice(0, f.max),
            partner: !!(x && x.partner),
          }))
          .filter(x => x.name)
          .slice(0, 12);
      else if (f.kind === 'trades') out[f.key] = offeredKeys(v);
      else if (f.kind === 'percent') {
        const x = v === '' || v == null ? NaN : +v;
        out[f.key] = x >= 0 && x <= f.most ? Math.round(x * 100) / 100 : f.start;
      } else if (f.kind === 'choice') out[f.key] = Object.keys(f.options).includes(v) ? v : f.start;
      else
        out[f.key] = String(v == null ? '' : v)
          .trim()
          .slice(0, f.max);
    }
    return out;
  }
  /** Is a lead source one of the company's partners? (the step 9 check-in asks about the partner only then) */
  function isPartner(name, p) {
    const s = String(name || '').toLowerCase();
    return ((p || get()).lead_sources || []).some(x => x && x.partner && String(x.name).toLowerCase() === s);
  }
  const PH = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
  const prettify = k => k.replace(/_/g, ' ');
  const markerLabel = k => (field(k) ? field(k).marker : prettify(k));
  /** Plain text: filled values in place, anything missing as "[fill in: typical price]". For copying and AI text. */
  function plain(text, live, p) {
    return String(text == null ? '' : text).replace(PH, (m, k) => {
      if (live && live[k] != null && String(live[k]).trim()) return String(live[k]);
      if (isLiveKey(k)) return `[${liveLabel(k)}]`;
      const v = valueText(k, p);
      return v || `[fill in: ${markerLabel(k)}]`;
    });
  }
  /* A live placeholder (the homeowner's words) not captured yet: named, never invented. */
  const liveLabel = k => (isLiveKey(k) ? GUIDE_LIVE[k] : prettify(k));
  const isLiveKey = k =>
    !field(k) && typeof GUIDE_LIVE !== 'undefined' && Object.prototype.hasOwnProperty.call(GUIDE_LIVE, k);
  /** Safe HTML for the phone: the text escaped, the customer's words (live) in blue, company details in place,
      and an amber "Fill this in" marker for a company detail not filled in; a live placeholder not captured yet shows
      its name in grey ("their top pain"). Never the raw {{...}}. */
  function html(text, live, p) {
    const s = String(text == null ? '' : text);
    let out = '',
      last = 0,
      m;
    PH.lastIndex = 0;
    while ((m = PH.exec(s))) {
      out += escH(s.slice(last, m.index));
      const k = m[1];
      if (live && live[k] != null && String(live[k]).trim())
        out += `<b class="theirwords">${escH(typeof GUIDE !== 'undefined' ? GUIDE.spoken(k, live[k], s.slice(0, m.index)) : live[k])}</b>`;
      else if (isFilled(k, p)) out += escH(valueText(k, p));
      else if (isLiveKey(k)) out += `<span class="ph-wait">${escH(liveLabel(k))}</span>`;
      else
        out += `<button type="button" class="fillin" data-act="fillin" data-k="${escH(k)}">Fill this in: ${escH(markerLabel(k))}</button>`;
      last = m.index + m[0].length;
    }
    return out + escH(s.slice(last));
  }
  const has = text => /\{\{\s*[a-z0-9_]+\s*\}\}/.test(String(text == null ? '' : text));
  function escH(v) {
    return String(v == null ? '' : v).replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }
  /** Save (console). Signed in: through set_company_profile (managers and admins). Demo: this browser only. */
  async function save(input) {
    const v = clean(input);
    if (!signedInNow()) {
      localStorage.setItem(COMPANY_DEMO_KEY, JSON.stringify(v));
      return { data: v, error: null };
    }
    const { data, error } = await Backend.db().rpc('set_company_profile', { p_profile: v });
    if (!error && data) Backend.me().tenant.company_profile = data;
    return { data, error };
  }
  /** "Remind my manager" from the phone. Signed in: logged for the company's managers (once a day per detail per
      person). Demo: kept in this browser so the console shows it. */
  async function remind(k) {
    if (!field(k)) return { error: 'unknown detail' };
    if (!signedInNow()) {
      let r = {};
      try {
        r = JSON.parse(localStorage.getItem(COMPANY_DEMO_KEY + '_asks') || '{}') || {};
      } catch (e) {}
      r[k] = (r[k] || 0) + 1;
      localStorage.setItem(COMPANY_DEMO_KEY + '_asks', JSON.stringify(r));
      return { error: null };
    }
    const { error } = await Backend.db().rpc('ask_company_detail', { p_key: k });
    return { error };
  }
  /** What the team has asked for since the details were last saved: { key: count }. */
  async function asks() {
    if (!signedInNow()) {
      try {
        return JSON.parse(localStorage.getItem(COMPANY_DEMO_KEY + '_asks') || '{}') || {};
      } catch (e) {
        return {};
      }
    }
    const { data, error } = await Backend.db().rpc('company_detail_asks');
    if (error || !Array.isArray(data)) return {};
    return Object.fromEntries(data.map(r => [r.key, r.n]));
  }
  return {
    FIELDS: COMPANY_FIELDS,
    GROUPS: COMPANY_GROUPS,
    field,
    get,
    valueText,
    isFilled,
    count,
    offeredText,
    tableClose,
    clean,
    isPartner,
    plain,
    html,
    has,
    save,
    remind,
    asks,
  };
})();
if (typeof window !== 'undefined') window.CompanyProfile = CompanyProfile;
