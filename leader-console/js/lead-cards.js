/* =========================================================
   Lead cards (0.50.0, The Whole-Home Visit, upgrade 4)
   Shared: identical in both apps. Loaded after js/bundles.js, before js/homehealth.js.
   ---------------------------------------------------------
   Why the homeowner called. The person picks one card in step 1 of The Whole-Home Visit, and it sets the first question,
   the bridge to the whole home, the areas to check first, the order of the other areas and the base job of the bundle.
   Managers and admins change them in Admin > Lead cards. The words come from docs/WHOLE_HOME_VISIT.md, "Lead cards".
   Where the cards come from: the company's own (the database, kept on the device for offline), else the platform's, else
   the ones below. Signed out (demo), edits stay on this computer and reach the demo phones on the pod code.
   ========================================================= */
/* The seven areas of the health check, by their section in js/homehealth-checks.js. */
const LEAD_AREAS = {
  hvac: 'Heating and cooling',
  air: 'Air and ducts',
  ins: 'Insulation and attic',
  elec: 'Electrical',
  wh: 'Water heater',
  plumb: 'Plumbing',
  water: 'Water quality',
};
const LEAD_DEFAULTS = {
  cards: [
    {
      id: 'tuneup',
      name: 'Tune-up',
      say: 'the tune-up',
      ask: 'What made you want to get it looked at now?',
      behind: 'An older system, a high bill, or a past breakdown',
      bridge: 'You’re taking care of this before it breaks. Can I check the rest of the home the same way?',
      base: '',
      first: ['hvac', 'air', 'ins'],
      then: ['elec', 'wh', 'plumb', 'water'],
      on: true,
    },
    {
      id: 'duct',
      name: 'Duct cleaning',
      say: 'the duct cleaning',
      ask: 'What are you noticing that made you think about the ducts?',
      behind: 'Dust, a smell, allergies, or a recent remodel',
      bridge: 'Dust usually has a source. Can I look at everything that moves or lets in air?',
      base: 'duct',
      first: ['air', 'hvac', 'ins'],
      then: ['elec', 'wh', 'water', 'plumb'],
      on: true,
    },
    {
      id: 'ins',
      name: 'Attic insulation',
      say: 'the attic insulation',
      ask: 'What’s been happening in the house that got you thinking about insulation?',
      behind: 'Hot rooms, high bills, or a system that never stops running',
      bridge: 'Insulation is one part of why a home holds its temperature. Can I check the others?',
      base: 'ins',
      first: ['ins', 'air', 'hvac'],
      then: ['elec', 'wh', 'plumb', 'water'],
      on: true,
    },
    {
      id: 'repair',
      name: 'Repair or no cooling',
      say: 'the repair',
      ask: 'When did it stop, and how is everyone holding up?',
      behind: 'Stress and discomfort right now. Get them comfortable first',
      bridge: 'While I’m here, can I make sure nothing else is about to surprise you?',
      base: '',
      first: ['hvac', 'elec'],
      then: ['air', 'ins', 'wh', 'plumb', 'water'],
      on: true,
    },
    {
      id: 'replace',
      name: 'Replacement estimate',
      say: 'the replacement estimate',
      ask: 'What’s got you thinking about replacing it?',
      behind: 'Age, repair costs, comfort or a sale',
      bridge: 'Before we pick equipment, can I check what else affects how it will perform?',
      base: 'sys',
      first: ['hvac', 'air', 'elec'],
      then: ['ins', 'wh', 'plumb', 'water'],
      on: true,
    },
    {
      id: 'plumbing',
      name: 'Plumbing or water heater',
      say: 'the plumbing',
      ask: 'What happened, and what have you had to do about it?',
      behind: 'A leak, no hot water, or worry about damage',
      bridge: 'Water gets into everything. Can I check the rest of the home for the same kind of trouble?',
      base: 'wh',
      first: ['wh', 'plumb', 'water'],
      then: ['elec', 'hvac', 'air', 'ins'],
      on: true,
    },
    {
      id: 'water',
      name: 'Water treatment',
      say: 'your water',
      ask: 'What do you notice about your water?',
      behind: 'Taste, scale, dry skin, or bottled water costs',
      bridge: 'Hard water affects more than the taste. Can I look at what it’s been running through?',
      base: 'wt',
      first: ['water', 'wh', 'plumb'],
      then: ['elec', 'hvac', 'air', 'ins'],
      on: true,
    },
    {
      id: 'electrical',
      name: 'Electrical',
      say: 'the electrical problem',
      ask: 'What were you doing when it happened?',
      behind: 'A safety worry, or a new appliance or car charger',
      bridge: 'The panel feeds everything in the house. Can I check what’s on it?',
      base: 'panel',
      first: ['elec', 'hvac', 'wh'],
      then: ['air', 'ins', 'plumb', 'water'],
      on: true,
    },
  ],
};
/* The order to talk about the other areas in Discovery (docs/WHOLE_HOME_VISIT.md, "The order of the trades"), where it
   isn't the order to check them in. A card whose order was changed in Admin is followed as it is. */
const LEAD_TALK = {
  ins: ['hvac', 'air', 'elec', 'wh', 'plumb', 'water'],
  repair: ['air', 'ins', 'elec', 'wh', 'plumb', 'water'],
  replace: ['air', 'ins', 'elec', 'wh', 'plumb', 'water'],
};
/* What the booking says, for the standard cards. The first match wins, so the most specific reasons come first. */
const LEAD_BOOKED = [
  ['duct', /\bducts?\b.*\bclean|\bclean\w*\b.*\bducts?\b|\bair ?ducts?\b/i],
  ['ins', /\binsulat|\battic\b/i],
  ['tuneup', /\btune.?up|\bmaintenance\b|\bcheck.?up\b|\binspection\b/i],
  ['water', /\bsoften|\bwater (treatment|test|quality|filt)|\bhard water\b|\bdrinking water\b|\breverse osmosis\b/i],
  ['plumbing', /\bplumb|\bwater heater\b|\bleak|\bdrain\b|\btoilet|\bfaucet|\bpipe|\bhot water\b/i],
  ['electrical', /\belectric|\bbreaker|\bpanel\b|\boutlet|\bflicker|\bcharger\b|\bsurge\b/i],
  [
    'replace',
    /\breplac|\bnew (system|unit|ac|a\/c|air|hvac|furnace|heat pump)\b|\bquote\b|\bestimate\b|second opinion/i,
  ],
  ['repair', /\bno.?(cool|heat)|\brepair|\bnot (cool|heat|work)|\bbroke|\bstopped\b|\bac out\b/i],
];
const LeadCards = (() => {
  const KEY = 'whcoach_lead_cards',
    MAX = 30,
    LEN = { name: 60, say: 60, ask: 200, behind: 200, bridge: 300 };
  const areas = Object.keys(LEAD_AREAS);
  const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const text = (v, max, d = '') => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);
  const areaList = v => (Array.isArray(v) ? v : []).filter((x, i, l) => areas.includes(x) && l.indexOf(x) === i);
  const clone = x => JSON.parse(JSON.stringify(x));

  /** One complete card. Every area is in it once: the ones to check first, then the rest in order. */
  function card(x) {
    const first = areaList(x.first),
      then = areaList(x.then).filter(a => !first.includes(a)),
      name = text(x.name, LEN.name, 'Lead card');
    if (!first.length) first.push(then.shift() || 'hvac'); // there is always one area to start with
    return {
      id: x.id,
      name,
      say: text(x.say, LEN.say, 'the ' + name.charAt(0).toLowerCase() + name.slice(1)),
      ask: text(x.ask, LEN.ask),
      behind: text(x.behind, LEN.behind),
      bridge: text(x.bridge, LEN.bridge),
      base: typeof x.base === 'string' && /^[a-z0-9_]{1,30}$/.test(x.base) ? x.base : '',
      first,
      then: then.concat(areas.filter(a => !first.includes(a) && !then.includes(a))),
      on: x.on !== false,
    };
  }
  /** A complete, safe set of cards. */
  function norm(doc) {
    const seen = new Set(),
      l = obj(doc).cards;
    const cards = (Array.isArray(l) ? l : LEAD_DEFAULTS.cards)
      .filter(x => x && /^[a-z0-9_]{1,30}$/.test(x.id || '') && !seen.has(x.id) && seen.add(x.id))
      .slice(0, MAX)
      .map(card);
    return { cards: cards.length ? cards : LEAD_DEFAULTS.cards.map(card) };
  }

  /* ---------------- where the cards come from (as in js/bundles.js) ---------------- */
  const kept = (() => {
    try {
      return obj(JSON.parse(localStorage.getItem(KEY) || 'null'));
    } catch (e) {
      return {};
    }
  })();
  let doc = kept.doc ? norm(kept.doc) : null,
    source = doc ? kept.source || 'local' : '';
  const standard = norm(null);
  const live = () =>
    !!((window.VS && VS.live && VS.live()) || (window.Backend && Backend.status && Backend.status().signedIn));
  function use(d, src) {
    doc = d ? norm(d) : null;
    source = doc ? src : '';
    try {
      localStorage.setItem(KEY, JSON.stringify({ doc, source }));
    } catch (e) {}
    if (window.HH && HH.rerender) HH.rerender();
  }
  const useLocal = d => use(d, 'local');
  /** What the database returns (lead_cards()): the company's own, else the platform's. */
  const useRemote = r => use((r && (r.company || r.platform)) || null, 'remote');
  /** Asks the database again. With no signal the last cards kept on the device apply. */
  function load() {
    const db = window.Backend && Backend.db && Backend.db();
    if (!db) return Promise.resolve();
    return db.rpc('lead_cards').then(
      r => {
        if (r && !r.error && r.data) useRemote(r.data);
      },
      () => {}
    );
  }
  // a demo save never counts once someone is signed in, and a company's cards never show in the demo
  const get = () => (doc && (source === 'remote') === live() ? doc : standard);
  if (window.Relay && Relay.on)
    try {
      Relay.on('hh/leads', m => {
        if (live()) load();
        else if (m && typeof m === 'object' && 'doc' in m) useLocal(m.doc);
      });
    } catch (e) {}
  /** After a save: phones on the pod code load it now; the others when they next open the app. */
  function send() {
    if (window.Relay && Relay.send)
      try {
        Relay.send('hh/leads', live() ? { changed: Date.now() } : { doc: source === 'local' ? doc : null }, true);
      } catch (e) {}
  }

  /* ---------------- on the visit ---------------- */
  const list = () => get().cards.filter(c => c.on);
  const byId = id => get().cards.find(c => c.id === id) || null;
  /** The card picked on a visit, as it was that day. data: the visit's answers. */
  const of = data => {
    const d = data || {};
    return d.__lead && d.__lead.id === d.v_lead ? d.__lead : byId(d.v_lead);
  };
  /** The card the booking points to, or null. A company's own card matches when the booking has its whole name. */
  function suggest(booked) {
    const s = String(booked || '').toLowerCase(),
      l = list();
    if (!s.trim()) return null;
    const own = l.find(c => !LEAD_DEFAULTS.cards.some(d => d.id === c.id) && s.includes(c.name.toLowerCase()));
    if (own) return own;
    const hit = LEAD_BOOKED.find(([id, rx]) => rx.test(s) && l.some(c => c.id === id));
    return hit ? byId(hit[0]) : null;
  }
  /** The areas that are their reason for calling: the first one, and plumbing with the water heater. */
  function reasonAreas(c) {
    if (!c) return [];
    const a = [c.first[0]],
      pair = { wh: 'plumb', plumb: 'wh' }[a[0]];
    return pair && c.first.includes(pair) ? a.concat(pair) : a;
  }
  /** Every area in this card's order. Without a card, the standard order. */
  const order = c => (c ? c.first.concat(c.then) : areas.slice());

  /** The order to ask about the areas in Discovery. */
  function talk(c) {
    const own = c && LEAD_TALK[c.id],
      std = own && LEAD_DEFAULTS.cards.find(d => d.id === c.id);
    const same = std && order(card(std)).join() === order(c).join();
    return same ? reasonAreas(c).concat(own.filter(a => !reasonAreas(c).includes(a))) : order(c);
  }

  return {
    KEY,
    MAX,
    LEN,
    AREAS: LEAD_AREAS,
    norm,
    get,
    list,
    byId,
    of,
    suggest,
    reasonAreas,
    order,
    talk,
    clone,
    source: () => source,
    useLocal,
    useRemote,
    load,
    send,
  };
})();
if (typeof window !== 'undefined') window.LeadCards = LeadCards;
