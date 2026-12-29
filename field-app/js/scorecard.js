/* =========================================================
   Whole-Home Coach: the homeowner's scorecard and home plan (0.52.0; field app only)
   ---------------------------------------------------------
   The Whole-Home Visit, once they say yes to the health check:
     step 6   what we wrote down last time, in each area (js/homes.js finds it)
     step 7   the scorecard, healthy first, and a clean page to show them
     step 8   the home plan: now, the next 12 months, one to five years, in the order the homeowner wants
     step 12  both as a PDF they keep, whether they buy or not (js/scorecard-pdf.js)
   No price is ever on any of it: that is the estimate, in step 10. Text with a price is not taken.
   What the rep changed is in F.data.v_sc: {
     did, words                        what we did about why they called, and what they said
     say: { area: {t, was} }           the sentence for an area; was is the built-in one it replaced
     ph: { area: 0 }                   which of the area's photos (-1: none)
     order: [area], col: { area: 'now' | 'year' | 'later' },
     gave                              when they got the PDF
   }. What is open on screen is F.v.sc: {show}, {edit: area} or {move: area}.
   An area is 'wh', or 'hvac:1' for the second heating and cooling system.
   ========================================================= */
const HOMECARD = (() => {
  const D = () => F.data;
  const my = () => D().v_sc || {};
  const ui = () => (F.v || (F.v = {})).sc || {};
  const open = x => ((F.v || (F.v = {})).sc = x);
  const on = () => VISIT.active() && VISIT.health() === 'yes';
  const low = t => String(t).charAt(0).toLowerCase() + String(t).slice(1);
  const dot = t => (t && !/[.!?…]$/.test(t) ? t + '.' : t);
  const dateText = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const areaOf = k => String(k).split(':')[0];
  const btn = (act, label, attrs = '', cls = '') =>
    `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${esc(label)}</button>`;

  /* ---------------- no prices ---------------- */
  const PRICE = /(\$\s*\d[\d,.]*|\b\d[\d,.]*\s*(dollars?|bucks|usd)\b)(\s*(a|per)\s*month)?/i;
  const hasPrice = t => PRICE.test(String(t || ''));
  /** Text for the homeowner with any price taken out. */
  const clean = (t, max = 200) =>
    String(t || '')
      .replace(new RegExp(PRICE, 'gi'), '')
      .replace(/\(\s*\)/g, '')
      .replace(/\s+([.,;])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, max);

  /* ---------------- plain sentences for what was found ---------------- */
  const SAY = {
    'Uses R-22, no longer produced, so refrigerant repairs are costly':
      'It uses an older refrigerant that isn’t made anymore.',
    'Condenser coil dirty': 'The outdoor coil is dirty.',
    'Evaporator coil dirty / restricted': 'The indoor coil is dirty.',
    'Oil stains (possible leak)': 'There are oil stains, which can mean a refrigerant leak.',
    'Ice on lines or coil': 'There’s ice where there shouldn’t be any.',
    'Short cycling': 'It turns on and off too often.',
    'Weak airflow at registers': 'Not much air is coming out of the vents.',
    'Capacitor bulging': 'A part that helps it start is wearing out.',
    'Burnt wiring or scorch marks': 'There are burn marks on the wiring.',
    'Cabinet rust or damage': 'There’s rust or damage on the outside.',
    'Unusual noise or vibration': 'It makes an unusual noise or shakes.',
    'Duct leaks or damage': 'Some ducts are leaking or damaged.',
    'Not keeping up / long run times': 'It’s running a long time and not keeping up.',
    'Water stains': 'There are water stains.',
    'Dirty filter': 'The filter is dirty.',
    'Fiberglass filter stops only large particles': 'This filter only stops the biggest dust.',
    'Washable filter: low capture': 'This filter lets a lot of dust through.',
    'No filter: dust goes straight to the coil and ducts': 'There’s no filter, so dust goes straight into the ducts.',
    'Filter lightly loaded': 'The filter has a little dust on it.',
    'Filter dirty': 'The filter is dirty.',
    'Filter clogged: restricting airflow': 'The filter is clogged and holding the air back.',
    'Light dust film inside the return': 'There’s a light film of dust past the filter.',
    'Moderate dust inside the return past the filter': 'Dust is getting past the filter.',
    'Heavy, matted dust inside the return': 'There’s heavy dust past the filter.',
    'Dust on the blower wheel': 'There’s dust on the fan that moves your air.',
    'Blower wheel caked: lower airflow': 'The fan that moves your air is caked with dust.',
    'Gaps around filter': 'Air is getting around the filter instead of through it.',
    'Musty odor at vents': 'There’s a musty smell at the vents.',
    'Suspected microbial growth': 'We saw what may be growth inside. It’s worth testing.',
    'Pest debris': 'There are signs of pests.',
    'Return pulling attic air': 'The system is pulling in air from the attic.',
    'Homeowner reports dust': 'You told us about the dust.',
    'Tank leaking': 'The tank is leaking.',
    'Rust on tank, flue or fittings': 'There’s rust on the tank or its fittings.',
    'Rusty hot water': 'The hot water comes out rusty.',
    'Rumbling (sediment)': 'It rumbles, which means sediment has built up inside.',
    'T&P valve issue': 'The safety valve needs attention.',
    'No expansion tank': 'It has no expansion tank to take up extra pressure.',
    'Runs out of hot water': 'It runs out of hot water.',
    'Water in or around the pan': 'There’s water around it.',
    'Very hard water with no working softener speeds up sediment': 'Your very hard water wears it out faster.',
    'Galvanized steel pipe: it rusts from the inside with age':
      'The pipes are galvanized steel, which rusts from the inside.',
    'Polybutylene pipe: known to become brittle and leak':
      'The pipes are a gray plastic that gets brittle and can leak.',
    'The main shutoff looks corroded': 'The main water shutoff looks corroded.',
    'Main shutoff not found': 'We couldn’t find the main water shutoff.',
    'Dripping or leaking': 'Something is dripping or leaking.',
    'Corrosion on pipes or valves': 'There’s corrosion on the pipes or valves.',
    'Running toilet': 'A toilet keeps running.',
    'Slow drains': 'Some drains are slow.',
    'Softener installed but not protecting the home': 'The softener isn’t protecting the home right now.',
    'Salt-free conditioner does not remove hardness': 'The conditioner doesn’t take the hardness out of the water.',
    'No softener protecting the plumbing and water heater': 'Nothing is protecting the pipes from hard water.',
    'RO filters overdue': 'The drinking water filters are overdue.',
    'No reverse osmosis for drinking water': 'There’s no filter on the drinking water.',
    'Scale on fixtures': 'There’s some scale on the faucets.',
    'Spots on glass': 'The water leaves spots on glass.',
    'Gaps or bare spots': 'There are gaps or bare spots.',
    'Compressed or walked on': 'Some of it is packed down.',
    'Damp or rodent damage': 'Some of it is damp or damaged.',
    'Ducts poorly insulated': 'The ducts up there aren’t well insulated.',
    'Federal Pacific Stab-Lok: flagged by inspectors and insurers as a fire hazard':
      'Inspectors and insurers call this panel brand a fire hazard.',
    'Zinsco panel: flagged by inspectors and insurers as a fire hazard':
      'Inspectors and insurers call this panel brand a fire hazard.',
    '100 A service: little room for a heat pump or EV': 'The panel has little room to add anything big.',
    '125 A service': 'The panel has some room, but not a lot.',
    'No whole-home surge protection for HVAC electronics': 'There’s no surge protection for the home.',
    'Scorch or burn marks': 'There are burn marks on the panel.',
    'Breakers hot': 'Some breakers are hot.',
    'Double-tapped breakers': 'Some breakers have two wires where there should be one.',
    'Breakers trip often': 'Breakers trip often.',
    'Lights dim when AC starts': 'The lights dim when the AC starts.',
    Buzzing: 'The panel is buzzing.',
    'Breakers not labeled': 'The breakers aren’t labeled.',
  };
  const SAY_LIKE = [
    [/^Compressor at .*overloaded/, 'The compressor is working harder than it should.'],
    [/^Compressor at /, 'The compressor is working a little harder than it should.'],
    [/^Total static .*serious/, 'The ducts are holding back a lot of the air.'],
    [/^Total static /, 'The ducts are holding back some of the air.'],
    [/^Compressor capacitor .*failed/, 'A part that helps it start has failed.'],
    [/^Compressor capacitor /, 'A part that helps it start is getting weak.'],
    [/^Hardness .*very hard/, 'Your water is very hard.'],
    [/^Hardness .*moderately/, 'Your water is a little hard.'],
    [/^Hardness /, 'Your water is hard.'],
    [/^TDS /, 'There’s a lot dissolved in your water.'],
    [/^About R-\d+, below/, 'The insulation is thinner than it should be.'],
  ];
  const AGE_SAYS = {
    1: 'Working today. Worth watching as it gets older.',
    2: 'Working today. At its age, it’s at risk of failure.',
    3: 'Working today. At its age, it’s at high risk of failure.',
  };
  /** The sentence the app writes for one area. A finding the company worded itself is used as it is. */
  function builtIn(r) {
    if (r.found) {
      const like = SAY_LIKE.find(([rx]) => rx.test(r.found));
      return SAY[r.found] || (like ? like[1] : dot(clean(r.found)));
    }
    return r.level && r.age != null ? AGE_SAYS[r.level] : 'This looks good. Nothing to do here.';
  }

  /* ---------------- the areas on the scorecard ---------------- */
  const last = () => (F.home && F.home.doc) || null;
  const photosOf = m =>
    (D()['v_ph_' + m] || []).map((p, i) => Object.assign({ i }, p)).filter(p => isPhoto(p.src) || (!p.src && !REAL()));
  const isPhoto = src => /^data:image\/jpeg/.test(src || '');
  function photoOf(k) {
    const [m, u] = k.split(':'),
      l = photosOf(m),
      set = (my().ph || {})[k],
      // with several systems, each one starts with its own photo: the first for the first system, and so on
      i = set != null ? set : HH.units().length > 1 && u != null ? +u : l.length ? l[0].i : -1;
    return l.find(p => p.i === i) || null;
  }
  const nameOf = (m, unit) => LeadCards.AREAS[m] + (unit ? ': ' + unit : '');
  /** One line for each area looked at today, and for each one that wasn't, what it was last time. Healthy first. */
  function rows() {
    if (!on()) return [];
    const areas = VISIT.areas(),
      was = (last() || {}).areas || [],
      say = my().say || {};
    const today = areas.flatMap(HH.areaRows).map(r => {
      const auto = builtIn(r),
        own = say[r.k],
        before = was.find(x => x.k === r.k),
        p = photoOf(r.k);
      return {
        k: r.k,
        m: r.m,
        name: nameOf(r.m, r.unit),
        level: r.level,
        words: own && own.was === auto ? own.t : auto,
        auto,
        age: r.age,
        aging: !r.found, // rated by its age alone: nothing was found
        photo: p,
        was: before ? before.l : null,
      };
    });
    const old = was
      .filter(x => !today.some(r => r.k === x.k) && LeadCards.AREAS[areaOf(x.k)])
      .map(x => ({
        k: x.k,
        m: areaOf(x.k),
        name: x.n,
        level: x.l,
        words: clean(x.w),
        age: x.a ?? null,
        aging: !!x.s,
        photo: x.photo ? { path: x.photo, src: ((F.home || {}).photos || {})[x.photo] } : null,
        from: x.from || last().at,
        was: null,
      }));
    const at = r => (areas.indexOf(r.m) + 1 || 99) * 10 + (+r.k.split(':')[1] || 0);
    return today.concat(old).sort((a, b) => a.level - b.level || at(a) - at(b));
  }
  function ageText(r) {
    if (r.age == null) return '';
    const n = r.age < 1 ? 'less than a year' : r.age === 1 ? '1 year' : r.age + ' years';
    return r.m === 'water' ? `Softener is ${n} old` : n.charAt(0).toUpperCase() + n.slice(1) + ' old';
  }
  const why = () => (VISIT.card() || {}).name || '';
  /** Their words, never about health, loss or money trouble. The rep can change them. */
  function words() {
    if (my().words != null) return clean(my().words, 160);
    const t = String(D().e_top_pain || '').trim();
    return !t || hasPrice(t) || QE_NO_MIRROR.test(t) || QE_SENSITIVE.test(t) ? '' : t.slice(0, 160);
  }
  const did = () => clean(my().did != null ? my().did : D().v_fixed, 240);
  const quote = t => (t ? `“${dot(t.charAt(0).toUpperCase() + t.slice(1))}”` : '');
  /** The day they picked, their own words about it, and who else is coming (js/turnover-send.js). */
  const next = () =>
    [TURNS.dayText(D().f_next_date), clean(D().f_fu, 160)]
      .concat(
        TURNS.sent()
          .map(TURNS.view)
          .map(t => [t.name || 'Someone from our team', TURNS.when(t)].filter(Boolean).join(', '))
      )
      .filter(Boolean)
      .map(dot)
      .join(' ');
  const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  function better(l) {
    const n = l.filter(r => r.was != null && r.level < r.was).length;
    return n ? `${COUNT[n] || n} area${n === 1 ? ' is' : 's are'} healthier than last time.` : '';
  }

  /* ---------------- the home plan ---------------- */
  const COLS = [
    ['now', 'Now', 'Why you called, and anything urgent'],
    ['year', 'Next 12 months', 'Worn, or likely to fail soon'],
    ['later', 'One to five years', 'Aging, but working'],
  ];
  /** Where an item starts, and why, for the rep. */
  function suggest(r, reason) {
    if (reason) return ['now', 'it’s why they called'];
    if (r.level === 3) return ['now', 'it’s rated “Take care of it now”'];
    if (r.level === 2 && !r.aging) return ['year', 'of what you found'];
    if (r.level === 2) return ['later', 'it’s working, and its age is the only reason'];
    return ['later', 'it only needs watching'];
  }
  /** The plan as they have it: [{k, name, words, col, by}], in their order. Healthy areas aren't on it. */
  function plan() {
    const l = rows(),
      card = VISIT.card(),
      reasons = LeadCards.reasonAreas(card),
      kept = (last() || {}).plan || [],
      order = my().order || [],
      col = my().col || {};
    const items = l
      .filter(r => r.level > 0)
      .sort((a, b) => b.level - a.level) // what matters more starts higher
      .map(r => {
        const mine = !r.from && reasons.includes(r.m),
          [c, by] = suggest(r, mine),
          before = r.from && (kept.find(x => x.k === r.k) || {}).c; // not looked at today: it stays where they put it
        return {
          k: r.k,
          name: r.name,
          words: [mine && 'Why you called.', ageText(r) && dot(ageText(r)), r.words].filter(Boolean).join(' '),
          mine,
          start: before || c,
          by: before ? 'that’s where it was last time' : by,
        };
      });
    // what they called about is always on the plan, also when that area is healthy now
    if (card && !items.some(i => i.mine))
      items.push({
        k: 'reason',
        name: card.name,
        words: ['Why you called.', dot(did())].filter(Boolean).join(' '),
        mine: true,
        start: 'now',
        by: 'it’s why they called',
      });
    items.sort((a, b) => b.mine - a.mine); // the rest keeps its order
    const c = i => (COLS.some(x => x[0] === col[i.k]) ? col[i.k] : i.start),
      place = i =>
        COLS.findIndex(x => x[0] === c(i)) * 1e3 + (order.includes(i.k) ? order.indexOf(i.k) : 500 + items.indexOf(i));
    return items.map(i => Object.assign(i, { col: c(i), at: place(i) })).sort((a, b) => a.at - b.at);
  }
  /** Puts one item somewhere else. to: a column, 'top', 'up' or 'down'. */
  function move(k, to) {
    const l = plan(),
      i = l.findIndex(x => x.k === k);
    if (i < 0) return;
    const [it] = l.splice(i, 1),
      ids = COLS.map(c => c[0]),
      c = ids.indexOf(it.col),
      lastIn = id => l.reduce((n, x, j) => (ids.indexOf(x.col) <= ids.indexOf(id) ? j + 1 : n), 0);
    let at = i;
    if (ids.includes(to)) {
      if (to === it.col) return;
      it.col = to;
      at = lastIn(to);
    } else if (to === 'top') {
      it.col = 'now';
      at = 0;
    } else if (to === 'up') {
      if (i > 0 && l[i - 1].col === it.col) at = i - 1;
      else if (c > 0) it.col = ids[c - 1]; // the end of the column before
    } else if (to === 'down') {
      if (l[i] && l[i].col === it.col) at = i + 1;
      else if (c < 2) it.col = ids[c + 1]; // the start of the next column
    }
    l.splice(at, 0, it);
    const s = D().v_sc || (D().v_sc = {});
    s.order = l.map(x => x.k);
    s.col = Object.assign({}, s.col, { [k]: it.col });
  }

  /* ---------------- pictures ---------------- */
  const ICON = {
    air: 'M10 40h50v-14h20v44H60V56H10z',
    wh: 'M34 12h22v56H34zM40 12V4M50 12V4M45 50a4 4 0 1 0 .1 0',
    ins: 'M6 60L45 16l39 44zM20 60c6-10 12-10 18 0s12 10 18 0',
    hvac: 'M18 16h54v50H18zM45 28a13 13 0 1 0 .1 0M45 41h12M45 41l-8 9',
    water: 'M45 10c14 18 18 24 18 34a18 18 0 0 1-36 0c0-10 4-16 18-34z',
    elec: 'M24 8h42v60H24zM32 20h12M32 32h12M32 44h12M50 20h8M50 32h8M50 44h8',
    plumb: 'M14 20h36v14h16v34H52V48H14z',
  };
  /** The area's photo, or a drawing of the kind of system when there is none. */
  const picHTML = (m, p, name) =>
    p && p.src
      ? `<span class="sc-pic"><img src="${esc(p.src)}" alt="Photo: ${esc(name)}"></span>`
      : `<span class="sc-pic" aria-hidden="true"><svg viewBox="0 0 90 76"><path d="${ICON[m] || ''}"/></svg></span>`;

  /** The same drawing for the PDF, which takes only JPEGs. */
  function drawing(m) {
    const c = document.createElement('canvas'),
      x = c.getContext('2d');
    c.width = 408;
    c.height = 288;
    x.fillStyle = '#E9EDF2';
    x.fillRect(0, 0, c.width, c.height);
    x.translate(125, 77);
    x.scale(1.76, 1.76);
    x.strokeStyle = '#66717E';
    x.lineWidth = 2.6;
    x.lineCap = x.lineJoin = 'round';
    x.stroke(new Path2D(ICON[m] || ''));
    return c.toDataURL('image/jpeg', 0.85);
  }

  /* ---------------- step 7 ---------------- */
  const rowHTML = (r, right, under = '') =>
    `<div class="sc-row" data-area="${esc(r.k)}">${picHTML(r.m, r.photo, r.name)}<div class="sc-what"><div><b>${esc(r.name)}</b>${r.age == null ? '' : ` <span class="muted">${esc(ageText(r))}</span>`}</div><p>${esc(r.words)}</p>${under}</div><div class="sc-right">${right}</div></div>`;
  const input = (id, label, value, max, holder = '') =>
    `<label for="${id}"><b>${label}</b></label><input class="input" id="${id}" data-sc="${id}" maxlength="${max}" value="${esc(value)}" placeholder="${esc(holder)}">`;
  const gone = r => (r.from ? `Not checked today. From ${dateText(r.from)}` : '');
  function scoreHTML() {
    const l = rows();
    if (!l.length)
      return `<section class="q"><p class="sc-none">Nothing is checked yet. Look at the areas of the home in step 6 first.</p>${btn('vgoto', 'Go to step 6', 'data-sid="x_assessment"')}</section>`;
    if (!D().v_sc) D().v_sc = {}; // from here on there is a scorecard to save
    const c = why();
    return `<section class="q sc-form" id="scWhy">${input('scDid', c ? `They called about ${esc(low(c))}. What did you do about it?` : 'What did you do today?', did(), 240, 'We set your duct cleaning for Tuesday.')}${input('scWords', 'In their words', words(), 160)}</section>
      <section class="q" id="scRows">${l
        .map(r =>
          rowHTML(
            r,
            HH.ratingPill(r.level) +
              (r.from ? '' : btn('scedit', 'Change', `data-k="${esc(r.k)}" aria-label="Change ${esc(r.name)}"`)),
            r.from ? `<small>${esc(gone(r))}</small>` : r.photo ? '' : `<small>No photo yet. You can add one.</small>`
          )
        )
        .join('')}</section>
      <div class="v-chips">${btn('scshow', 'Show them', '', 'primary')}</div>`;
  }
  /** What the homeowner sees: no notes for the rep, and nothing to change. */
  function showHTML() {
    const l = rows(),
      company = CompanyProfile.get().company_name;
    return `<div class="ph-body sc-page" id="scShow"><div class="sc-head"><div><span class="eyebrow">${esc([company, dateText(F.t0 || Date.now())].filter(Boolean).join(' · '))}</span><h2>Your whole-home health scorecard</h2>${better(l) ? `<p>${better(l)}</p>` : ''}</div>${btn('scclose', 'Close')}</div>
      ${why() ? `<section class="q" id="scReason"><span class="muted">Why you called</span><h3>${esc(dot(why()))} ${esc(quote(words()))}</h3>${did() ? `<p>${esc(dot(did()))}</p>` : ''}</section>` : ''}
      <section class="q">${l
        .map(r =>
          rowHTML(
            r,
            HH.ratingPill(r.level),
            r.from || r.was != null ? `<small>${esc(gone(r) || `Last time: ${low(RATINGS[r.was].name)}`)}</small>` : ''
          )
        )
        .join('')}</section></div>`;
  }
  const page = (s, small, big, body, done) =>
    `<div class="ph-head"><div class="ph-head-row"><button class="iconbtn" data-act="scclose" aria-label="Back">‹</button><span class="eyebrow" style="flex:1">Step ${F.idx + 1} of ${visibleSteps().length} · ${esc(s.title)} · ${esc(small)}</span></div><div class="ph-head-row"><h2>${esc(big)}</h2></div></div>
     ${recBarHTML()}<div class="ph-body">${body}</div><div class="ph-foot">${btn('scclose', done, '', 'primary')}</div>`;
  function editHTML(s, r) {
    const id = 'v_ph_' + r.m,
      l = photosOf(r.m);
    return page(
      s,
      r.name,
      'What they’ll see',
      `<section class="q sc-form"><b class="muted">Pick the photo for the scorecard</b><div class="sc-pics">${l
        .map(
          (p, n) =>
            `<button type="button" class="${r.photo && r.photo.i === p.i ? 'on' : ''}" data-act="scphoto" data-k="${esc(r.k)}" data-i="${p.i}" aria-pressed="${!!r.photo && r.photo.i === p.i}" aria-label="Photo ${n + 1}">${picHTML(r.m, p, r.name)}</button>`
        )
        .join(
          ''
        )}<label class="btn" for="file-${id}">Add a photo</label><input class="filehide" type="file" accept="image/*" id="file-${id}" data-file="${id}"></div>
      ${input('scSay', 'What it says', r.words, 160)}<p class="q-help">Filled in from what you marked. No prices here.</p>
      <div class="v-line"><span>Rating</span>${HH.ratingPill(r.level)}</div></section>`,
      'Save'
    );
  }

  /* ---------------- step 8 ---------------- */
  function planHTML() {
    const l = plan(),
      well = rows()
        .filter(r => !r.level)
        .map(r => low(r.name));
    if (!rows().length) return '';
    return `<section id="homePlan"><div class="cue"><div class="v-say"><span>Say this, in your own words</span><p>“You don’t have to do any of this at once. The point is that nothing in your home catches you off guard. Which of these matters most to you?”</p></div></div>
      <div class="hp-cols">${COLS.map(
        ([c, name, sub]) =>
          `<section data-col="${c}"><h3>${name}</h3><small>${sub}</small>${l
            .map((i, n) =>
              i.col !== c
                ? ''
                : `<div class="hp-item" data-k="${esc(i.k)}"><b><span class="hp-num">${n + 1}</span>${esc(i.name)}</b><p>${esc(i.words)}</p>${btn('scmove', 'Move', `data-k="${esc(i.k)}" aria-label="Move ${esc(i.name)}"`)}</div>`
            )
            .join('')}</section>`
      ).join('')}</div>
      ${well.length ? `<p class="muted">Healthy areas aren’t on the plan: ${esc(well.length > 1 ? well.slice(0, -1).join(', ') + ' and ' + well[well.length - 1] : well[0])}.</p>` : ''}</section>`;
  }
  function moveHTML(s, it, l) {
    const n = l.indexOf(it),
      first = l[0] === it && it.col === 'now',
      final = n === l.length - 1 && it.col === 'later',
      name = COLS.find(c => c[0] === it.start)[1];
    const to = (id, label, off) => btn('scto', label, `data-k="${esc(it.k)}" data-to="${id}" ${off ? 'disabled' : ''}`);
    return page(
      s,
      'Home plan',
      `${it.name}: where does it belong?`,
      `<section class="q sc-form"><b class="muted">When</b><div class="sc-three">${COLS.map(([c, label]) =>
        btn(
          'scto',
          label,
          `data-k="${esc(it.k)}" data-to="${c}" aria-pressed="${it.col === c}"`,
          it.col === c ? 'on' : ''
        )
      ).join(
        ''
      )}</div><p class="q-help">The app suggested ${name === 'Now' ? 'now' : name === 'Next 12 months' ? 'the next 12 months' : 'one to five years'}, because ${it.by}.</p>
      <b class="muted" id="scPlace" role="status">Order on the plan: ${n + 1} of ${l.length}</b><div class="sc-three">${to('top', 'Matters most', first)}${to('up', 'Move up', first)}${to('down', 'Move down', final)}</div></section>`,
      'Done'
    );
  }

  /* ---------------- step 12 ---------------- */
  function giveHTML() {
    if (!on() || !rows().length) return '';
    return `<section class="q sc-form" id="scGive"><div class="sc-give"><span class="sc-sheet" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div><h3>Whole-home health scorecard</h3><p class="muted">With the home plan. No prices.</p></div></div>
      ${btn('scpdf', 'Send or save the PDF', '', 'primary')}<p class="q-help">Opens your device’s share menu: text, email, print or save. It works without internet.</p>
      ${my().gave ? '<p class="v-saved" role="status">They have their scorecard.</p>' : ''}
      <label for="nextDate"><b>Next visit</b></label><input class="input" type="date" id="nextDate" data-fv="f_next_date" min="${TURNS.iso(new Date())}" value="${esc(D().f_next_date || '')}">
      <label for="fv-f_fu"><b>What it’s for, or when to check in</b></label><input class="input" id="fv-f_fu" data-fv="f_fu" value="${esc(D().f_fu || '')}" placeholder="In six months, for the spring tune-up"><p class="q-help">This prints on the scorecard.</p></section>
      <p class="muted">They get this whether or not they buy. The estimate is a separate page, in step 10.</p>`;
  }

  /* ---------------- the PDF ---------------- */
  const INK = '#111418',
    MUTED = '#4D5560';
  const PILLS = [
    ['#E5F5EC', '#127A3E'],
    ['#E8EFFC', '#1D5BD8'],
    ['#FFF1DC', '#8A4B00'],
    ['#FDECEC', '#B42318'],
  ];
  function pdf() {
    const d = PDFDOC.create({ title: 'Your whole-home health scorecard' }),
      L = 54,
      R = d.W - 54,
      FLOOR = d.H - 70,
      c = CompanyProfile.get(),
      l = rows(),
      j = J();
    const para = (t, x, y, w, o = {}) => {
      const size = o.size || 11;
      PDFDOC.wrap(t, w, size, o.bold).forEach(line => {
        d.text(line, x, y, o);
        y += size * 1.4;
      });
      return y;
    };
    const people = (j.people || '').replace(/\(.*?\)/g, '').trim(); // "(example)" on the sample jobs
    const home = people ? `The ${j.real ? people : people.split(/\s+/).pop()} home` : 'Your home';
    d.page();
    d.text([c.company_name, dateText(F.t0 || Date.now())].filter(Boolean).join(' · '), L, 62, {
      bold: true,
      ink: MUTED,
      size: 10,
    });
    d.text('Your whole-home health scorecard', L, 88, { size: 21, bold: true });
    d.text(`${home}, checked by ${techName().split(' ')[0]}`, L, 107, { ink: MUTED });
    let y = 122;
    const said = [
      why() && ['Why you called:', [dot(why()), quote(words())].filter(Boolean).join(' ')],
      did() && ['What we did:', dot(did())],
      better(l) && ['Since last time:', better(l)],
    ].filter(Boolean);
    if (said.length) {
      const lines = said.map(([a, b]) => {
        const w = PDFDOC.width(a + ' ', 10.5, true);
        return [a, w, PDFDOC.wrap(b, R - L - 32 - w, 10.5)];
      });
      const h = 18 + lines.reduce((n, x) => n + x[2].length * 15, 0);
      d.box(L, y, R - L, h, '#F1F3F6', 10);
      let ty = y + 20;
      lines.forEach(([a, w, t]) => {
        d.text(a, L + 16, ty, { size: 10.5, bold: true });
        t.forEach(line => {
          d.text(line, L + 16 + w, ty, { size: 10.5 });
          ty += 15;
        });
      });
      y += h + 10;
    }
    const tx = L + 82;
    l.forEach((r, i) => {
      const [bg, fg] = PILLS[r.level],
        label = RATINGS[r.level].name,
        pw = PDFDOC.width(label, 9.5, true) + 18,
        extra = gone(r) || (r.was != null ? `Last time: ${low(RATINGS[r.was].name)}` : ''),
        text = PDFDOC.wrap(r.words, R - tx - pw - 16, 10.5),
        h = Math.max(62, 28 + text.length * 14 + (extra ? 14 : 0));
      if (y + h > FLOOR) {
        d.page();
        y = 54;
      } else if (i) d.line(L, R, y);
      if (!d.photo((r.photo || {}).src, L, y + 7, 68, 48)) d.photo(drawing(r.m), L, y + 7, 68, 48);
      d.text(r.name, tx, y + 21, { size: 11.5, bold: true });
      if (r.age != null)
        d.text(ageText(r), tx + PDFDOC.width(r.name, 11.5, true) + 8, y + 21, { size: 10, ink: MUTED });
      let ty = y + 36;
      text.forEach(t => {
        d.text(t, tx, ty, { size: 10.5 });
        ty += 14;
      });
      if (extra) d.text(extra, tx, ty, { size: 9.5, ink: MUTED });
      d.box(R - pw, y + 10, pw, 17, bg, 8.5);
      d.text(label, R - pw + 9, y + 21.8, { size: 9.5, bold: true, ink: fg });
      y += h;
    });

    d.page();
    d.text('Your home plan', L, 76, { size: 21, bold: true });
    y = para(
      'You don’t have to do any of this at once. The point is that nothing in your home catches you off guard.',
      L,
      98,
      R - L
    );
    const gap = 12,
      cw = (R - L - gap * 2) / 3,
      items = plan().map((i, n) => ({
        col: i.col,
        name: PDFDOC.wrap(`${n + 1}. ${i.name}`, cw - 24, 10.5, true),
        text: PDFDOC.wrap(i.words, cw - 24, 10),
      }));
    items.forEach(i => (i.h = i.name.length * 14 + i.text.length * 13 + 10));
    const cols = COLS.map(([id, name]) => ({ name, left: items.filter(i => i.col === id) }));
    do {
      // what doesn't fit under a heading goes on in the same column of the next page
      const room = FLOOR - y - 44;
      cols.forEach(x => {
        let h = 0;
        x.here = [];
        while (x.left.length && (!x.here.length || h + x.left[0].h <= room)) {
          h += x.left[0].h;
          x.here.push(x.left.shift());
        }
        x.h = h;
      });
      const h = Math.max(70, 40 + Math.max(...cols.map(x => x.h)));
      cols.forEach((x, n) => {
        const cx = L + n * (cw + gap);
        d.box(cx, y, cw, h, '#F1F3F6', 10);
        d.text(x.name, cx + 12, y + 23, { size: 12.5, bold: true });
        let ty = y + 44;
        x.here.forEach(i => {
          i.name.forEach(t => {
            d.text(t, cx + 12, ty, { size: 10.5, bold: true });
            ty += 14;
          });
          i.text.forEach(t => {
            d.text(t, cx + 12, ty, { size: 10 });
            ty += 13;
          });
          ty += 10;
        });
      });
      y += h + 30;
      if (cols.some(x => x.left.length)) {
        d.page();
        y = 54;
      }
    } while (cols.some(x => x.left.length));
    const room = h => {
      if (y + h <= FLOOR) return;
      d.page();
      y = 66;
    };
    const ages = l.filter(r => r.age != null);
    if (ages.length) {
      room(60 + ages.length * 24);
      d.text('How old things are', L, y, { size: 13, bold: true });
      y += 10;
      ages.forEach(r => {
        d.line(L, R, y);
        const what = { water: 'Water softener', elec: 'Electrical panel' }[r.m] || r.name;
        d.text(what, L, y + 16);
        d.text(r.age < 1 ? 'Less than a year' : r.age === 1 ? '1 year' : `${r.age} years`, R, y + 16, { right: true });
        y += 24;
      });
      y += 28;
    }
    if (next()) {
      room(60);
      d.text('When we’ll be back', L, y, { size: 13, bold: true });
      y = para(next(), L, y + 18, R - L) + 14;
    }
    room(40);
    para(
      'Everything here comes from a visual check, plus any tests we ran. It’s information about your home, not a quote.',
      L,
      y,
      R - L,
      { size: 10, ink: MUTED }
    );
    for (let n = 1; n <= d.pages(); n++)
      d.onPage(n, () => {
        d.line(L, R, d.H - 58);
        d.text([c.company_name, c.company_phone].filter(Boolean).join(' · '), L, d.H - 42, { size: 9.5, ink: MUTED });
        d.text(`Page ${n} of ${d.pages()}`, R, d.H - 42, { size: 9.5, ink: MUTED, right: true });
      });
    return d;
  }
  const FILE = 'Whole-home-scorecard.pdf';
  /** Opens the share menu with the PDF, or saves it where there is no share menu. True once it was handed over. */
  async function deliver() {
    const d = pdf(),
      cap = window.Capacitor,
      plug = (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins) || {};
    if (plug.Filesystem && plug.Share) {
      const f = await plug.Filesystem.writeFile({ path: FILE, data: btoa(d.raw()), directory: 'CACHE' });
      await plug.Share.share({ title: 'Your whole-home health scorecard', files: [f.uri] });
      return true;
    }
    const blob = d.blob(),
      file = new File([blob], FILE, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Your whole-home health scorecard' });
        return true;
      } catch (e) {
        if (e && e.name === 'AbortError') return false; // they closed the share menu
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = FILE;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }

  /* ---------------- step 6: last time ---------------- */
  function lastHTML(m) {
    if (!on()) return '';
    if (F.home && F.home.err)
      return `<section class="q" id="scLast"><p>The last scorecard for this home didn’t load.</p>${btn('schome', 'Try again')}</section>`;
    const doc = last(),
      l = doc ? doc.areas.filter(x => areaOf(x.k) === m) : [];
    if (!l.length) return '';
    const per = m === 'hvac' || m === 'air',
      u = HH.state().cu || 0,
      now = HH.areaRows(m),
      here = l.find(x => !per || +x.k.split(':')[1] === u),
      field = ['hvac', 'wh', 'elec'].includes(m) && HH.fieldsOf(m).some(f => f.k === 'age'),
      since = here && here.a != null ? Math.floor((Date.now() - new Date(here.from || doc.at)) / 31557600000 + 0.1) : 0,
      asked = here && here.a != null && field && (HH.bag(m)['age'] ?? '') === '';
    return `<section class="q" id="scLast"><b class="muted">Last time, ${dateText((here || l[0]).from || doc.at)}</b>${l
      .map(x => {
        const r = { m, age: x.a ?? null };
        return `<div class="sc-last">${picHTML(m, x.photo ? { src: ((F.home || {}).photos || {})[x.photo] } : null, x.n)}<div>${HH.ratingPill(x.l)}${l.length > 1 ? `<b>${esc(x.n)}</b>` : ''}<p>${esc([ageText(r) && dot(ageText(r)), clean(x.w)].filter(Boolean).join(' '))}</p></div></div>`;
      })
      .join(
        ''
      )}${now.length ? '' : '<p class="q-help">Look again today. What you mark replaces this on the scorecard.</p>'}
      ${asked ? btn('scage', `Use ${here.a + since} for the age${since === 1 ? ', a year later' : since > 1 ? `, ${since} years later` : ', as last time'}`, `data-m="${m}" data-n="${here.a + since}"`, 'on') : ''}</section>`;
  }

  /* ---------------- what is saved ---------------- */
  const hash = s => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + s.length.toString(36);
  };
  /** The scorecard as it is kept for the next visit. folder: where its photos go (company/visit), or '' for none. */
  function doc(folder) {
    const l = rows();
    if (!D().v_sc || !l.some(r => !r.from)) return null; // nothing was looked at today
    const at = new Date(F.t0 || Date.now()).toISOString(),
      photos = {};
    const areas = l.map(r => {
      const x = { k: r.k, n: r.name, l: r.level, w: clean(r.words), s: r.aging, from: r.from || at };
      if (r.age != null) x.a = r.age;
      if (r.was != null) x.was = r.was;
      if (r.photo && r.photo.path) x.photo = r.photo.path;
      else if (folder && r.photo && isPhoto(r.photo.src)) {
        x.photo = `${folder}/scorecard-${r.k.replace(':', '-')}-${hash(r.photo.src)}.jpg`;
        photos[x.photo] = r.photo.src;
      }
      return x;
    });
    return {
      photos,
      doc: {
        v: 1,
        at,
        by: techName().split(' ')[0],
        why: why(),
        words: words(),
        did: did(),
        next: next(),
        units: HH.units().map(u => u.name),
        areas,
        plan: plan().map(i => ({ k: i.k, c: i.col, n: i.name })),
      },
    };
  }

  /* ---------------- the job notes ---------------- */
  function facts() {
    if (!on() || !D().v_sc || !rows().length) return [];
    const l = plan();
    return [
      [
        'Home plan',
        COLS.map(([c, name]) => {
          const x = l.filter(i => i.col === c).map(i => low(i.name));
          return x.length ? `${name}: ${x.join(', ')}` : '';
        })
          .filter(Boolean)
          .join('; '),
      ],
      ['Scorecard', my().gave ? 'Given to the homeowner as a PDF' : ''],
    ];
  }

  /* ---------------- screens that replace the step ---------------- */
  function pageHTML(s) {
    const x = ui();
    if (!on() || s !== curStep()) return '';
    if (x.show && s.special === 'v_score') return showHTML();
    if (x.edit && s.special === 'v_score') {
      const r = rows().find(y => y.k === x.edit && !y.from);
      return r ? editHTML(s, r) : '';
    }
    if (x.move && ['v_options', 'v_repair'].includes(s.special)) {
      const l = plan(),
        it = l.find(y => y.k === x.move);
      return it ? moveHTML(s, it, l) : '';
    }
    return '';
  }
  const draw = keep => {
    renderField._keep = !!keep;
    renderField();
  };
  const keep = x => (D().v_sc = Object.assign({}, D().v_sc, x));
  Object.assign(ACT, {
    scshow: () => (open({ show: true }), draw()),
    scedit: a => (open({ edit: a.dataset.k }), draw()),
    scmove: a => (open({ move: a.dataset.k }), draw()),
    scclose: () => (open({}), draw()),
    scto: a => (move(a.dataset.k, a.dataset.to), draw(true)),
    scphoto: a => {
      const k = a.dataset.k,
        p = photoOf(k);
      keep({ ph: Object.assign({}, my().ph, { [k]: p && p.i === +a.dataset.i ? -1 : +a.dataset.i }) });
      draw(true);
    },
    scage: a => {
      HH.bag(a.dataset.m).age = +a.dataset.n;
      draw(true);
    },
    schome: () => {
      F.home = null;
      HOMES.load();
      draw(true);
    },
    scpdf: async () => {
      try {
        if (!(await deliver())) return;
        keep({ gave: new Date().toISOString() });
        draw(true);
      } catch (e) {
        if (/cancel/i.test((e && e.message) || '')) return;
        toast('The PDF couldn’t be opened on this device. Try again.');
      }
    },
  });
  document.addEventListener('input', e => {
    const f = (e.target.dataset || {}).sc,
      t = e.target.value;
    if (!f || hasPrice(t)) return;
    if (f === 'scDid') keep({ did: t });
    if (f === 'scWords') keep({ words: t });
    if (f === 'scSay') {
      const r = rows().find(x => x.k === ui().edit);
      if (r) keep({ say: Object.assign({}, my().say, { [r.k]: { t: t.trim() ? t : r.auto, was: r.auto } }) });
    }
    persistVisit();
  });
  document.addEventListener('change', e => {
    if (!(e.target.dataset || {}).sc || !hasPrice(e.target.value)) return;
    toast('No prices on the scorecard. They go on the estimate.');
    draw(true);
  });

  return { rows, plan, move, doc, picHTML, facts, pageHTML, scoreHTML, planHTML, giveHTML, lastHTML, pdf, on, clean };
})();
window.HOMECARD = HOMECARD;
