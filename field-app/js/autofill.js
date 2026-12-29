/* Whole-Home Coach: answers from the conversation (field app)
   Every transcribed line (on-device speech, browser speech or the demo) is read
   against the questions on the current step. What it can match goes into the
   answer boxes: numbers with their units (14 years, 17 grains, 38.2 microfarads,
   2,400 square feet), choices said out loud (heat pump, R-410A, two story),
   checklist findings (weak airflow, popping, lights dim), pass or fail on a
   check, dates and times, and the homeowner's own words for notes fields.

   Typing always works. Three modes, set in Settings > Answers from the conversation:
   - auto:    fill the box, marked "Heard" with the words it came from
   - suggest: show "Heard: ... Use" under the box; nothing changes until the tech taps Use
   - off:     type only
   An answer the tech typed or tapped is never overwritten by the conversation.
   State per visit: F.afHeard {key:{q}} (filled from speech), F.afSugg {key:{v,label,q}}.
   Keys: Pod Coach fields use the field id; Home Health fields "hh|<section@system>|<item>". */
(function () {
  'use strict';
  const MKEY = 'whcoach_autofill_mode';
  const getMode = () => {
    try {
      return JSON.parse(localStorage.getItem(MKEY)) || 'auto';
    } catch (e) {
      return 'auto';
    }
  };
  const setMode = m => {
    try {
      localStorage.setItem(MKEY, JSON.stringify(m));
    } catch (e) {}
  };
  const E = s =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const filled = v =>
    v != null &&
    v !== '' &&
    !(Array.isArray(v) && !v.length) &&
    !(typeof v === 'object' && !Array.isArray(v) && !v.r && (v.v == null || v.v === ''));
  const st = () => {
    if (typeof F === 'undefined' || !F) return null;
    F.afHeard = F.afHeard || {};
    F.afSugg = F.afSugg || {};
    F.afTyped = F.afTyped || {};
    return F;
  };

  /* ---------- spoken numbers to digits ---------- */
  const ONES = {
    zero: 0,
    oh: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
  };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  function words2num(text) {
    let s =
      ' ' +
      text
        .toLowerCase()
        .replace(/(\d),(\d{3})/g, '$1$2')
        .replace(/-/g, ' - ')
        .replace(/\s+/g, ' ') +
      ' ';
    s = s
      .replace(/ a half\b/g, ' half')
      .replace(/\b(\d+) and half\b/g, (m, a) => String(+a + 0.5))
      .replace(/\bhalf\b/g, 'half');
    const toks = s.trim().split(' '),
      out = [];
    for (let i = 0; i < toks.length; i++) {
      let t = toks[i];
      if (!(t in ONES) && !(t in TENS)) {
        out.push(t);
        continue;
      }
      let total = 0,
        cur = 0,
        j = i,
        used = false;
      for (; j < toks.length; j++) {
        const w = toks[j];
        if (w in ONES) {
          cur += ONES[w];
          used = true;
        } else if (w in TENS) {
          cur += TENS[w];
          used = true;
        } else if (w === 'hundred' && used) cur *= 100;
        else if (w === 'thousand' && used) {
          total += cur * 1000;
          cur = 0;
        } else if (w === 'and' && used && (toks[j + 1] in ONES || toks[j + 1] in TENS)) continue;
        else if (w === '-' && used) continue;
        else break;
      }
      let val = total + cur;
      if (toks[j] === 'point' && toks[j + 1] in ONES) {
        let d = '';
        j++;
        while (toks[j] in ONES && ONES[toks[j]] < 10) {
          d += ONES[toks[j]];
          j++;
        }
        val = parseFloat(val + '.' + d);
      }
      if (toks[j] === 'and' && toks[j + 1] === 'half') {
        val += 0.5;
        j += 2;
      }
      out.push(String(val));
      i = j - 1;
    }
    return ' ' + out.join(' ').replace(/ - /g, '-') + ' ';
  }

  /* ---------- word helpers ---------- */
  const STOP = new Set(
    'the a an of and or to in on for with is it this that your you be at by from as if any check verify make sure proper within range manufacturer installed condition record number reading new item step'.split(
      ' '
    )
  );
  const stem = w =>
    w
      .replace(/[^a-z0-9µ+-]/g, '')
      .replace(/(ing|ers|er|es|s)$/, '')
      .slice(0, 6);
  const words = s =>
    String(s || '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .split(/[^a-z0-9µ+-]+/)
      .filter(w => w && w.length > 1 && !STOP.has(w));
  const UNIT = [
    [/^(yrs?|years?)$/i, 'years?|yrs?|year old|years old'],
    [/^gpg$/i, 'grains?|gpg'],
    [/^ppm$/i, 'ppm|parts per million'],
    [/µF|uF|mfd/i, 'micro ?farads?|mfd|uf|µf|mf'],
    [/^A$/, 'amps?|amperes?'],
    [/in\. w\.c\./i, 'inches|in(ch)? of water|static|w ?c'],
    [/sq ?ft/i, 'square (feet|foot)|sq(uare)? ?f(ee)?t'],
    [/^in\.$/i, 'inch(es)?|deep'],
    [/°F SC/i, 'subcool(ing)?|degrees?'],
    [/°F/i, 'degrees?'],
    [/µA/i, 'micro ?amps?|µa|ua'],
    [/tons?/i, 'tons?'],
    [/amps/i, 'amps?|amp service'],
    [/ft/i, 'f(oo|ee)t|ceilings?'],
  ];
  const unitRx = u => {
    if (!u) return null;
    for (const [re, alt] of UNIT) if (re.test(u)) return new RegExp('^\\s*(' + alt + ')\\b', 'i');
    return null;
  };
  const SYN = {
    rumble: 'popping|rumbl|crackl|sediment',
    noise: 'nois|rattl|grind|loud|squeal|bang',
    weakAir: 'weak air|barely blow|not much air|weak flow|low airflow',
    noCool: "not keeping up|can't keep up|cant keep up|runs all|never shuts off|long run|won't cool|wont cool",
    dustyHome:
      'dusty (house|home)|so dusty|dust everywhere|always dust|dusting|dust (comes|is) (right )?back|it.s back by',
    coilDirty: 'coil.*(dirty|packed|clogged|plugged)|(dirty|packed|clogged).*coil',
    evapDirty: 'evap.*(dirty|restrict)|indoor coil.*dirty',
    oil: '\\boil\\b',
    ice: '\\bice\\b|\\biced\\b|frozen|freez',
    shortCycle: 'short cycl|cycles? on and off',
    capBulge: 'bulg|swollen',
    burnt: 'burnt|burned|scorch|melted',
    rust: '\\brust',
    ductLeak: 'duct.*(leak|torn|disconnect)|leak.*duct',
    flicker: 'lights? dim|dimm|flicker',
    ev: 'electric car|\\bev\\b|charger|tesla',
    pets: '\\bdogs?\\b|\\bcats?\\b|pets?',
    leak: 'leak',
    rustTank: '\\brust',
    noHot: 'run out of hot|runs out of hot|no hot water',
    tpv: 't ?(&|and) ?p|relief valve',
    noExp: 'expansion tank',
    gaps: '\\bgaps?\\b|bare spot|missing insul',
    compressed: 'compress|walked on|matted down',
    damp: 'damp|wet|rodent|mouse|mice|rat',
    musty: 'musty|mildew|smell',
    mold: 'mold|mould|growth',
    pests: 'rodent|droppings|pest',
    leakyReturn: 'return.*(leak|attic)',
    bypass: 'gap.*filter|filter.*gap|around the filter',
    scorch: 'scorch|burn mark|burnt',
    hot: 'breakers? (are )?hot|hot breaker',
    doubleTap: 'double ?tap',
    trips: '\\btrip',
  };
  const YESNO = o =>
    o.length === 2 &&
    o
      .map(x => (x.l || x).toLowerCase())
      .sort()
      .join('|') === 'no|yes';
  const NEG = /\b(no|not|none|never|without|don'?t|doesn'?t|isn'?t|aren'?t|there'?s no)\b/i;
  const PASS = /\b(good|fine|clean|ok|okay|normal|tight|solid|passes|passed|within|looks great|perfect)\b/i;
  const FAIL =
    /\b(dirty|bad|fail|failed|failing|clogged|plugged|leak|leaking|weak|low|high|bulging|burnt|burned|corroded|loose|broken|not working|slow|cracked|damaged|worn)\b/i;

  /* ---------- the questions on the current step ---------- */
  /** The step on screen; in The Whole-Home Visit's step 6, the area or the part of the tune-up that is open. */
  const onScreen = () =>
    (typeof P !== 'undefined' && P && P.visit && window.VISITUI && VISITUI.part()) ||
    (typeof curStep === 'function' ? curStep() : null);
  function questions(s) {
    const out = [];
    if (s.special === 'hh' && window.HH && HH.fieldsOf) {
      const m = s.hh;
      const bag = HH.bag(m),
        uk = HH.ukey(m);
      HH.fieldsOf(m, s).forEach(f =>
        out.push({
          key: 'hh|' + uk + '|' + f.k,
          label: f.l,
          type: f.t === 'num' ? 'num' : f.t === 'flags' ? 'multi' : 'choice',
          unit: f.u || (/\(tons\)/.test(f.l) ? 'tons' : /\(amps\)/.test(f.l) ? 'amps' : /\(ft\)/.test(f.l) ? 'ft' : ''),
          opts: (f.o || []).map(o => ({ v: o.v, l: o.l })),
          get: () => bag[f.k],
          set: v => {
            if (v == null) delete bag[f.k];
            else bag[f.k] = v;
          },
          heard: f.heard || '',
          depth: /^d[123]$/.test(f.k) ? +f.k[1] : 0,
        })
      );
      if (['hvac', 'air', 'load'].includes(m) && HH.home) {
        const h = HH.home();
        out.push({
          key: 'hh|home|sqft',
          label: 'home square footage',
          type: 'num',
          unit: 'sq ft',
          get: () => h.sqft,
          set: v => {
            if (v == null) delete h.sqft;
            else h.sqft = v;
          },
        });
        out.push({
          key: 'hh|home|stories',
          label: 'stories story',
          type: 'choice',
          opts: [
            { v: '1', l: '1 story' },
            { v: '2', l: '2 story' },
          ],
          storyField: 1,
          get: () => h.stories,
          set: v => {
            h.stories = v;
          },
        });
      }
      return out;
    }
    (s.fields || []).forEach(f => {
      if (f.type === 'photo' || f.type === 'task' || f.own || f.auto || f.big) return; // big and own: only ever tapped
      if (f.from || (window.CAPS && CAPS.THEIRS.has(f.id)) || (window.PREP && PREP.DRAWN.has(f.id))) return; // the rep keeps these with a tap (js/captures.js, js/prepare.js)
      const q = {
        key: f.id,
        label: f.label + ' ' + (f.help || ''),
        unit: f.unit || '',
        get: () => F.data[f.id],
        set: v => {
          if (v == null) delete F.data[f.id];
          else F.data[f.id] = v;
        },
      };
      if (f.type === 'check') Object.assign(q, { type: 'check', f });
      else if (f.type === 'reading') q.type = 'num';
      else if (f.type === 'pick')
        Object.assign(q, { type: 'choice', opts: (f.options || []).map(o => ({ v: o, l: o })) });
      else if (f.type === 'multi')
        Object.assign(q, { type: 'multi', opts: (f.options || []).map(o => ({ v: o, l: o })) });
      else q.type = f.type; // text, longtext
      out.push(q);
    });
    return out;
  }

  /* Expert template picks whose choices are too short to find word by word ("Not sure", "Now", "One"): what each one
     sounds like. A choice not listed is only ever tapped. A question is never an answer. */
  const SOUNDS_LIKE = {
    e_bids: {
      'Getting other bids':
        /\b(other|more|another|couple( of)?|few|three|several) (other )?(bids?|quotes?|estimates?)\b|\bshopping around\b/i,
      'Only seeing us': /\byou('re| are) the only (one|company)|\bonly (seeing|talking to|calling) you\b/i,
    },
    e_priceguard: { 'Yes: “It depends on your price”': /\bdepends (up)?on (your|the) price\b/i },
    e_timing: {
      Now: /\b(as soon as (possible|we can|you can)|right away|asap|this week|need it now)\b/i,
      'This season':
        /\bthis (season|summer|winter|spring|fall)\b.*\b(done|fixed|installed|in)\b|\bbefore (it gets|the) (hot|cold|heat|summer|winter)\b/i,
      'Next season': /\b(wait|hold off|put it off)\b.*\bnext (season|summer|winter|spring|fall|year)\b/i,
    },
    e_others: {
      None: /\b(you('re| are) the (first|only)|haven'?t (talked|spoken) to (any|anyone)|no other (quotes|bids|companies))\b/i,
      One: /\b(one|1) other (company|quote|bid|estimate)\b/i,
      Several: /\b(couple( of)?|two|three|few|several|2|3) (other )?(companies|quotes|bids|estimates)\b/i,
    },
    e_budget: {
      Monthly: /\b(monthly|per month|a month|payments?|financ\w*)\b/i,
      'All at once': /\b(all at once|pay (it )?(in )?(cash|full)|write a check|up front)\b/i,
    },
  };

  /* ---------- matching one line ---------- */
  function phraseRx(label) {
    const clean = String(label)
      .toLowerCase()
      .replace(/\([^)]*\)/g, '')
      .replace(/[+/]/g, ' ')
      .trim();
    if (/^r-?\d+[a-z]?$/.test(clean)) return new RegExp('\\b' + clean.replace('-', '[ -]?') + '\\b', 'i');
    const ws = words(clean);
    if (!ws.length) return null;
    return {
      test: t => ws.every(w => new RegExp('\\b' + stem(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(t)),
    };
  }
  function match(text, s) {
    const t = words2num(text),
      low = t.toLowerCase(),
      qs = questions(s),
      hits = [];
    // distinctive words in this step's questions weigh more
    const freq = {};
    qs.forEach(q => new Set(words(q.label).map(stem)).forEach(w => (freq[w] = (freq[w] || 0) + 1)));
    const kwScore = (q, win) =>
      words(q.label).reduce((a, w) => {
        const sw = stem(w);
        if (sw.length < 3 || !new RegExp('\\b' + sw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(win)) return a;
        return a + (freq[sw] === 1 ? 2 : 0.6);
      }, 0);
    // numbers
    const nums = [];
    low.replace(/(\d+(?:\.\d+)?)/g, (m, d, i) => {
      if (!/r-$/.test(low.slice(Math.max(0, i - 2), i))) nums.push({ v: +d, i, end: i + m.length });
      return m;
    });
    const numQs = qs.filter(
      q =>
        q.type === 'num' ||
        (q.type === 'check' && q.unit) ||
        (q.type === 'choice' && q.opts && q.opts.length && q.opts.every(o => /^\d+(\.\d+)?$/.test(o.v)))
    );
    const cand = [];
    const named = numQs.filter(q => !q.heard || low.includes(q.heard));
    named.forEach(q =>
      nums.forEach(nm => {
        const before = low.slice(Math.max(0, nm.i - 48), nm.i),
          after = low.slice(nm.end, nm.end + 28),
          ur = unitRx(q.unit);
        let sc = kwScore(q, before + ' ' + after) + (ur && ur.test(after) ? 3 : 0);
        if (q.storyField && /^\s*(story|stories)/.test(after)) sc += 4;
        if (/\b(rated|label|says|nameplate)\b/.test(before.slice(-20)) && !/rated|nameplate|rla/i.test(q.label))
          sc -= 2;
        if (
          /\b(reading|reads|testing|tests|measur|pulling|drawing|at)\b/.test(before.slice(-20)) &&
          /rated|nameplate|rla/i.test(q.label)
        )
          sc -= 2;
        if (q.depth) sc += /\binch|deep/.test(after) ? 1 : 0;
        if (sc >= 2.5) cand.push({ q, nm, sc });
      })
    );
    cand.sort((a, b) => b.sc - a.sc);
    const usedN = new Set(),
      usedQ = new Set();
    const depthQs = numQs.filter(q => q.depth).sort((a, b) => a.depth - b.depth);
    for (const c of cand) {
      if (usedN.has(c.nm) || usedQ.has(c.q.key)) continue;
      let q = c.q;
      if (q.depth) {
        q = depthQs.find(x => !filled(x.get()) && !usedQ.has(x.key)) || null;
        if (!q) continue;
      }
      usedN.add(c.nm);
      usedQ.add(q.key);
      if (q.type === 'choice') {
        const o = q.opts.find(o => +o.v === c.nm.v);
        if (o) hits.push({ q, v: o.v, label: o.l });
      } else if (q.type === 'check') {
        const f = q.f,
          v = c.nm.v,
          oor = (f.min != null && v < f.min) || (f.max != null && v > f.max);
        hits.push({
          q,
          v: { v: String(v), r: oor ? 'fail' : 'pass', note: oor ? 'Out of range' : '' },
          label: `${v} ${f.unit || ''} (${oor ? 'fail' : 'pass'})`,
          merge: 1,
        });
      } else hits.push({ q, v: c.nm.v, label: `${c.nm.v}${q.unit ? ' ' + q.unit : ''}` });
    }
    // choices said out loud
    qs.filter(
      q =>
        q.type === 'choice' &&
        !usedQ.has(q.key) &&
        q.opts &&
        q.opts.length &&
        !q.opts.every(o => /^\d+(\.\d+)?$/.test(o.v))
    ).forEach(q => {
      if (YESNO(q.opts)) {
        if (kwScore(q, low) >= 2) {
          const v = NEG.test(low) ? q.opts.find(o => /^no$/i.test(o.l)) : q.opts.find(o => /^yes$/i.test(o.l));
          if (v) hits.push({ q, v: v.v, label: v.l });
        }
        return;
      }
      const sounds = s.questionSet && SOUNDS_LIKE[q.key];
      if (sounds) {
        const o = !/\?\s*$/.test(text) && q.opts.find(x => sounds[x.l] && sounds[x.l].test(text));
        if (o) hits.push({ q, v: o.v, label: o.l });
        return;
      }
      if (q.storyField) {
        const m = low.match(/\b(1|2|one|two|single|double)[ -]?(story|stories|level)/);
        if (m) {
          const v = /2|two|double/.test(m[1]) ? '2' : '1';
          hits.push({ q, v, label: v + ' story' });
        }
        return;
      }
      const none = q.opts.find(o => /^none$/i.test(o.l));
      if (none && kwScore(q, low) >= 2 && NEG.test(low)) {
        hits.push({ q, v: none.v, label: none.l });
        return;
      }
      const found = q.opts.filter(o => {
        const r = phraseRx(o.l);
        return r && r.test(low);
      });
      if (found.length === 1) hits.push({ q, v: found[0].v, label: found[0].l });
      else if (found.length > 1) {
        const best = found.sort((a, b) => words(b.l).length - words(a.l).length)[0];
        hits.push({ q, v: best.v, label: best.l });
      }
    });
    // checklist findings
    qs.filter(q => q.type === 'multi').forEach(q => {
      const add = q.opts.filter(o => {
        const syn = SYN[o.v];
        if (syn && new RegExp(syn, 'i').test(low)) return true;
        const r = phraseRx(o.l);
        return r && words(o.l).length >= 2 && r.test(low) && !/^none$/i.test(o.l);
      });
      if (add.length) hits.push({ q, v: add.map(o => o.v), label: add.map(o => o.l).join(', '), union: 1 });
    });
    // pass or fail said out loud on a check with no number
    qs.filter(q => q.type === 'check' && !usedQ.has(q.key)).forEach(q => {
      const k = words(q.f.label).filter(w => freq[stem(w)] === 1 && stem(w).length >= 3);
      if (!k.length || !k.some(w => new RegExp('\\b' + stem(w)).test(low))) return;
      if (FAIL.test(low))
        hits.push({ q, v: { r: 'fail', note: text.trim() }, label: 'Fail: ' + text.trim(), merge: 1 });
      else if (PASS.test(low)) hits.push({ q, v: { r: 'pass' }, label: 'Pass', merge: 1 });
    });
    // dates and times, filter sizes
    const when = text.match(
      /\b(today|tomorrow|mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)[a-z]*\b[^.,;]{0,24}?\b(\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.|o'?clock)?)/i
    );
    qs.filter(q => q.type === 'text').forEach(q => {
      if (when && /date|time|when|follow|appoint|next touch/i.test(q.label))
        hits.push({ q, v: when[0].trim(), label: when[0].trim() });
      const fs = low.match(/\b(\d{1,2})\s*(x|by)\s*(\d{1,2})\s*(x|by)\s*(\d)\b/);
      if (fs && /filter/i.test(q.label))
        hits.push({ q, v: `${fs[1]}x${fs[3]}x${fs[5]}`, label: `${fs[1]}x${fs[3]}x${fs[5]}` });
    });
    // the homeowner's own words for notes fields (first one on the step)
    const note = qs.find(q => q.type === 'longtext');
    if (
      note &&
      words(text).length >= 5 &&
      /\b(we|we're|our|my|i|i'm|i've|us|honestly|kids|wife|husband)\b/i.test(text) &&
      !hits.length
    )
      hits.push({ q: note, v: text.trim(), label: '"' + text.trim() + '"', append: 1 });
    return hits;
  }

  /* ---------- apply ---------- */
  function apply(h) {
    const cur = h.q.get();
    if (h.union) {
      const a = Array.isArray(cur) ? cur : [];
      const add = h.v.filter(x => !a.includes(x));
      if (!add.length) return false;
      h.q.set(a.concat(add));
      return true;
    }
    if (h.append) {
      const s = cur ? String(cur) : '';
      if (s.includes(h.v)) return false;
      h.q.set((s ? s + ' ' : '') + h.v);
      return true;
    }
    if (h.merge) {
      h.q.set(Object.assign({}, cur || {}, h.v));
      return true;
    }
    if (cur === h.v) return false;
    h.q.set(h.v);
    return true;
  }
  function line(text, s) {
    const X = st();
    s = s || onScreen();
    if (!X || !s || !text || getMode() === 'off') return [];
    let hits = [];
    try {
      hits = match(text, s);
    } catch (e) {
      return [];
    }
    const done = [];
    hits.forEach(h => {
      const k = h.q.key;
      if (X.afTyped[k]) return; // the tech typed it: leave it
      const cur = h.q.get();
      if (filled(cur) && !X.afHeard[k] && !h.union && !h.append && !(h.merge && !cur.r)) return;
      if (getMode() === 'suggest') {
        X.afSugg[k] = { v: h.v, label: h.label, q: text.trim(), union: h.union, append: h.append, merge: h.merge };
        done.push(h.label);
        return;
      }
      if (apply(h)) {
        X.afHeard[k] = { q: text.trim() };
        done.push(h.q.label.split(' ').slice(0, 5).join(' ').replace(/\s+$/, '') + ': ' + h.label);
      }
    });
    if (done.length && F.tx) {
      F.tx.push({
        cue:
          (getMode() === 'suggest' ? 'Heard, tap Use to fill: ' : 'Filled from the conversation: ') + done.join(' · '),
        at: typeof clock === 'function' ? clock() : '',
      });
      if (typeof persistVisit === 'function')
        try {
          persistVisit();
        } catch (e) {}
    }
    return done;
  }

  /* ---------- what the field app shows ---------- */
  function badge(k) {
    const X = st();
    if (!X || !X.afHeard[k]) return '';
    return `<span class="pill ai" title="${E('Heard: "' + X.afHeard[k].q + '"')}">Heard</span>`;
  }
  function sugg(k) {
    const X = st();
    if (!X || !X.afSugg[k]) return '';
    const g = X.afSugg[k];
    return `<div class="af-sugg"><span><b>Heard:</b> ${E(g.label)}</span><button type="button" class="btn small primary" data-af="use" data-k="${E(k)}">Use</button><button type="button" class="btn small ghost" data-af="skip" data-k="${E(k)}">Skip</button></div>`;
  }
  function modeHTML() {
    const m = getMode();
    return `<div class="card set" id="afCard"><h3>Answers from the conversation</h3><div class="tip">While the conversation is transcribed, the app reads it against the questions on the step you are on and fills what it hears: readings, choices, findings and the homeowner's words. You can always type or tap an answer yourself, and anything you enter is never overwritten.</div>
    <div class="chips" role="radiogroup" aria-label="How answers fill">${[
      ['auto', 'Fill automatically'],
      ['suggest', 'Suggest, I confirm'],
      ['off', "Off, I'll type"],
    ]
      .map(
        ([k, l]) =>
          `<button type="button" role="radio" aria-checked="${m === k}" class="${m === k ? 'on' : ''}" data-af="mode" data-m="${k}">${l}</button>`
      )
      .join('')}</div>
    <div class="tip">${m === 'auto' ? 'Filled answers show a purple "Heard" tag. Tap it to see the words it came from; change the answer if it is wrong.' : m === 'suggest' ? 'Each heard answer waits under its question with Use and Skip. Good for the first weeks while you learn to trust it.' : 'Nothing fills from the conversation. The transcript and coach still work.'}</div></div>`;
  }
  function strip() {
    const m = getMode();
    if (m === 'off') return '';
    return `<div class="af-strip"><span class="rec" style="display:inline-block"></span><span>${m === 'auto' ? 'Answers fill in as you talk. Type or tap to change any of them.' : 'Heard answers wait for you to tap Use. You can also type.'}</span></div>`;
  }
  const CSS =
    '.af-sugg{display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:var(--ai-soft);border-radius:9px;padding:6px 8px;font-size:var(--fs-s)}.af-sugg span{flex:1;min-width:140px}.af-strip{display:flex;gap:8px;align-items:center;font-size:var(--fs-xs);color:var(--muted)}';
  if (!document.getElementById('afcss')) {
    const s = document.createElement('style');
    s.id = 'afcss';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* ---------- events ---------- */
  function rer() {
    if (typeof renderField === 'function' && typeof V !== 'undefined' && V.view === 'visit') {
      renderField._keep = true;
      renderField();
    } else if (typeof renderSettings === 'function' && typeof V !== 'undefined' && V.view === 'settings')
      renderSettings();
  }
  // anything the tech types or taps is theirs from then on
  function typed(k) {
    const X = st();
    if (!X || !k) return;
    X.afTyped[k] = 1;
    delete X.afHeard[k];
    delete X.afSugg[k];
  }
  function keyOf(el) {
    const D = el.dataset || {};
    if (D.fv || D.cv || D.cn) return D.fv || D.cv || D.cn;
    if (D.fid && ['chk', 'pick', 'multi', 'task'].includes(D.act)) return D.fid;
    if (D.hhf && window.HH) return 'hh|' + HH.ukey(D.hhf) + '|' + D.k;
    if ((D.hh === 'pick' || D.hh === 'flag') && window.HH) return 'hh|' + HH.ukey(D.m) + '|' + D.k;
    if (D.hhh) return 'hh|home|' + D.hhh;
    if (D.hh === 'stories') return 'hh|home|stories';
    return null;
  }
  document.addEventListener(
    'input',
    e => {
      const k = keyOf(e.target);
      if (k) typed(k);
    },
    true
  );
  document.addEventListener(
    'click',
    e => {
      const a = e.target.closest('[data-af]');
      if (a) {
        e.preventDefault();
        e.stopPropagation();
        const X = st(),
          k = a.dataset.k;
        if (a.dataset.af === 'mode') {
          setMode(a.dataset.m);
          return rer();
        }
        if (!X) return;
        const g = X.afSugg[k];
        if (a.dataset.af === 'use' && g) {
          const s = onScreen();
          const q = s && questions(s).find(x => x.key === k);
          if (q) {
            apply({ q, v: g.v, union: g.union, append: g.append, merge: g.merge });
            X.afHeard[k] = { q: g.q };
          }
          delete X.afSugg[k];
        }
        if (a.dataset.af === 'skip') delete X.afSugg[k];
        if (typeof persistVisit === 'function')
          try {
            persistVisit();
          } catch (e) {}
        return rer();
      }
      const b = e.target.closest('[data-act],[data-hh]');
      if (b) {
        const k = keyOf(b);
        if (k) typed(k);
      }
    },
    true
  );

  window.AutoFill = {
    line,
    badge,
    sugg,
    modeHTML,
    strip,
    mode: getMode,
    setMode,
    _match: match,
    _words2num: words2num,
  };
})();
