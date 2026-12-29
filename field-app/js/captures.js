/* =========================================================
   Whole-Home Coach: field captures (field app only; The Expert in the Room, 0.44.0)
   ---------------------------------------------------------
   What the homeowner tells us, kept in their own words with one tap, so later steps can use them:
     step 2  up to three reasons they called us
     step 5  up to three pains (one is #1) with their ladder, rooms, people, and what they want
     step 8  their priorities
   How it works
   - The app only suggests. Each homeowner answer the Question Engine hears is read here (heard()); a suggestion waits in
     a "Heard" box with Keep and Not this. Nothing goes into the visit until the rep taps Keep, taps a chip, or types.
   - Kept words go in the template's own fields (F.data.e_reason1 …), so finish lines, key lines and old visits work
     as before. F.cap holds the rest: what waits, what was turned down, each pain's topic, rooms, people.
   - The ladder is the engine's own (rung per topic). The rep's #1 is the pain the engine climbs first.
   - Discovery's checklist ticks itself as each part is finished; an item the rep unticks stays unticked.
   - record() is saved with the visit (field_data.captures) for the leader's visit page. Company data only: these words
     never go to the learning store (backend migration 029).
   A template shows these cards on any step that has the fields, so copies of the template work too.
   ========================================================= */
const CAPS = (() => {
  const REASONS = ['e_reason1', 'e_reason2', 'e_reason3'];
  const PAINS = ['e_top_pain', 'e_pain2', 'e_pain3'];
  const OUTCOME = 'e_outcome',
    ROOM = 'e_room',
    PERSON = 'e_person',
    PRIO = 'e_priorities',
    QUOTE = 'e_quote';
  const TICKS = {
    situation: 'e_situation',
    must: 'e_mustasks',
    ladder: 'e_ladder',
    outcome: 'e_outcome_q',
    qualify: 'e_qualify',
    summary: 'e_summary',
  };
  /* The Whole-Home Visit has other parts (js/questions-visit.js), and some tick two items. */
  const VISIT_TICKS = {
    reason: ['e_ladder', 'e_outcome_q'],
    story: ['v_home_story', 'e_situation'],
    trades: ['e_mustasks'],
    back: ['e_summary'],
    after: ['e_qualify'],
  };
  const ticksOf = key => (P.visit ? VISIT_TICKS[key] || [] : [TICKS[key]]);
  const RUNGS = ['facts', 'effect', 'future', 'fix'];
  const NEXT = {
    facts: 'ask how long or how often it happens',
    effect: 'ask how that affects them',
    future: 'ask what happens if nothing changes',
    fix: 'ask what would be different if it were fixed',
  };
  const DRAWN = new Set([...REASONS, ...PAINS, OUTCOME, ROOM, PERSON, PRIO]); // fields these cards draw
  const THEIRS = new Set([...DRAWN, QUOTE, 'e_liked']); // their words: automatic filling never writes here

  /** This visit's record. */
  function C() {
    if (!F.cap)
      F.cap = { wait: { reason: [], pain: [], outcome: [] }, no: [], meta: {}, rooms: [], people: [], ticked: {} };
    return F.cap;
  }
  const val = id => String((F.data || {})[id] || '').trim();
  const put = (id, v) => {
    if (v) F.data[id] = v;
    else delete F.data[id];
  };
  const has = (s, id) => !!s && (s.fields || []).some(f => f.id === id);
  const inStep = (s, ids) => ids.filter(id => has(s, id));
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  const norm = t =>
    String(t || '')
      .toLowerCase()
      .replace(/[^a-z0-9$ ]+/g, '')
      .trim();
  const words = t => String(t).split(/\s+/).filter(Boolean).length;

  /* ---------- reading an answer ---------- */
  const LEAD_IN =
    /^(well|um+|uh+|oh|so|and|but|because|cause|honestly|yeah|yes|yep|no|i guess|i mean|you know|also|mostly|basically)[\s,]+/i;
  const ASKED_WHY =
    /\b(invite|invited|chose|choose|picked|pick|called?) (us|me)\b|\breach(ed)? out\b|\bwhy us\b|\b(what|anything) else\b|\bstood out\b/i;
  const ABOUT_US =
    /\b(recommend\w*|referr\w*|reviews?|word of mouth|you (guys|came|answered|showed|called)|your (techs?|company|team|people|guys|ad|website|truck))\b/i;
  const ASKED_OUTCOME = /what would be different|perfect outcome|has to be true|tell a friend/i;
  const ALL_GOOD =
    /\b(no problems?|not (much|really|bad|too bad|a problem)|no complaints|pretty good|works (well|great|fine)|never (had )?(a |any )?(problem|issue)s?|happy with)\b/i;
  const ROOMS =
    /\b(?:((?:my|our) \w+['’]s) )?((?:upstairs|downstairs|master|guest|main|back|front|spare|kids['’]?) )?(bedrooms?|bathrooms?|kitchen|living room|family room|dining room|home office|office|nursery|garage|den|basement|loft|laundry room|playroom|bonus room|hallway|sunroom|game room|room)\b/gi;

  /** Their words in pieces short enough to read back. Each piece is exactly what they said. */
  function clauses(text, splitAnd) {
    const out = [];
    for (const sentence of String(text || '').match(/[^.!?;]+/g) || []) {
      const long = words(sentence) > 16;
      const parts =
        splitAnd || long
          ? sentence.split(/,?\s+(?:and|but|plus)\s+(?=(?:you|your|we|i|they|the|my|our|it|he|she)\b)/i)
          : [sentence];
      for (let p of parts) {
        p = p.trim();
        while (LEAD_IN.test(p)) p = p.replace(LEAD_IN, '');
        p = p.replace(/[\s,]+$/, '');
        if (p) out.push(p.split(/\s+/).slice(0, 20).join(' '));
      }
    }
    return out;
  }
  /** Rooms named in a text, as "The upstairs bedroom". */
  function roomsIn(text) {
    const out = [];
    for (const m of String(text || '').matchAll(ROOMS)) {
      if (/^room$/i.test(m[3]) && !m[1] && !m[2]) continue; // "the room" says nothing
      const place = ((m[2] || '') + m[3]).toLowerCase();
      const r = m[1] ? m[1].replace(/^(my|our)/i, 'Their') + ' ' + place : 'The ' + place;
      if (!out.includes(r)) out.push(r);
    }
    return out;
  }
  const their = p => cap1(String(p || '').replace(/^(my|our|your)\b/i, 'their'));
  const roomLabel = r => cap1(String(r).replace(/^the /i, ''));

  const kept = ids => ids.map(id => norm(val(id))).filter(Boolean);
  function suggest(kind, x, ids) {
    const c = C(),
      n = norm(x.text);
    if (!n || c.no.includes(n) || c.wait[kind].some(w => norm(w.text) === n)) return;
    if (kept(ids).some(k => k.includes(n) || n.includes(k))) return;
    c.wait[kind] = c.wait[kind]
      .concat(Object.assign({ step: (curStep() || {}).id, n: F.qe.st.log.length }, x))
      .slice(-6);
  }
  /** The suggestion on show: the first piece of their latest answer. */
  const showing = kind => {
    const w = C().wait[kind];
    return w.length ? w.find(x => x.n === w[w.length - 1].n) : null;
  };
  const take = kind => {
    const x = showing(kind);
    C().wait[kind] = C().wait[kind].filter(w => w !== x);
    return x;
  };
  const listening = () => !(window.AutoFill && AutoFill.mode && AutoFill.mode() === 'off');

  /** Every homeowner answer, right after the Question Engine has read it (QEUI.sync). */
  function heard(step, st, text) {
    if (!listening() || !P.steps.some(on)) return;
    const a = st.lastAnswer,
      rep = st.lastRep || {},
      row = rep.lib ? Questions.expertRow(rep.lib) : null,
      c = C();
    if (!a) return;
    const rooms = roomsIn(text);
    for (const r of rooms) if (!c.rooms.some(x => x.name === r)) c.rooms.push({ name: r, kept: false });
    for (const p of a.people.map(their))
      if (!c.people.some(x => norm(x.name) === norm(p))) c.people.push({ name: p, kept: false });
    if (has(step, REASONS[0])) heardReason(a, rep, row, text);
    heardPain(step, st, a, rep, row, text, rooms);
    const outcome = (row && (row.part === 'outcome' || row.rung === 'fix')) || ASKED_OUTCOME.test(rep.text || '');
    if (outcome && has(step, OUTCOME) && !val(OUTCOME) && !a.objection && !a.signals.includes('surface')) {
      const said = clauses(text)[0];
      if (said && words(said) >= 3) suggest('outcome', { text: cap1(said) }, [OUTCOME]);
    }
  }
  function heardReason(a, rep, row, text) {
    if (a.objection || a.signals.includes('surface') || a.signals.includes('skeptic')) return;
    const asked = row
      ? row.part === 'why_us' || ['x2.02', 'x2.03', 'x2.04'].includes(row.id)
      : ASKED_WHY.test(rep.text || '');
    for (const said of clauses(text, true)) {
      const about = ABOUT_US.test(said);
      if (words(said) < (about ? 2 : 3) || !(asked || about)) continue;
      suggest('reason', { text: cap1(said) }, REASONS);
    }
  }
  function heardPain(step, st, a, rep, row, text, rooms) {
    const here = has(step, PAINS[0]),
      strong = a.signals.some(x => ['vivid_word', 'future_worry', 'past_event'].includes(x)),
      topic = a.topic;
    if (a.objection || a.signals.includes('surface') || topic === 'general') return;
    if (!strong && (!here || Questions.justFacts(st, a) || ALL_GOOD.test(text))) return;
    if (topic === 'household' && !strong) return;
    // the answer to a ladder question is about the pain they already have
    const climbing = row ? ['ladder', 'outcome', 'summary'].includes(row.stage) : !!rep.rung;
    const c = C(),
      waiting = c.wait.pain.find(w => w.topic === topic);
    if (climbing && (waiting || pains().some(p => p.topic === topic) || (row && row.stage !== 'ladder'))) return;
    const pieces = clauses(text),
      vivid = a.signals.includes('vivid_word') && a.quotes[0];
    const said = vivid || pieces.find(p => Questions.topicsOf(p, st).includes(topic)) || a.quotes[0] || pieces[0];
    if (!said || words(said) < 3) return;
    const x = {
      text: cap1(said),
      topic,
      strong: !!vivid,
      room: rooms[0] || null,
      person: their(a.people[0] || '') || null,
    };
    if (waiting) {
      if (!x.strong || waiting.strong) return; // one suggestion per topic: their strongest words
      c.wait.pain = c.wait.pain.filter(w => w !== waiting);
    }
    suggest('pain', x, PAINS);
  }

  /* ---------- what is kept ---------- */
  /** The kept pains, #1 first: [{id, text, topic, rung, room, person, top, shares}]. */
  function pains() {
    const c = C(),
      st = F.qe && F.qe.st,
      seen = [];
    return PAINS.filter(val).map((id, i) => {
      const text = val(id),
        m = c.meta[id] || {},
        found = window.Questions ? Questions.topicsOf(text, st) : [];
      const topic = m.topic || found.find(t => !['household', 'system'].includes(t)) || found[0] || null;
      const T = topic && st && st.topics[topic],
        who = topic && st && st.people.filter(p => p.topic === topic).slice(-1)[0];
      const shares = !!topic && seen.includes(topic); // two pains on one topic climb together: one ladder
      if (topic) seen.push(topic);
      return {
        id,
        text,
        topic,
        rung: (T && !shares && T.rung) || null,
        room: m.room || roomsIn(text)[0] || null,
        person: m.person || (who ? their(who.your) : null),
        top: i === 0,
        shares,
      };
    });
  }
  /** The engine's view of the rep's pains: their topics, #1 first (null when a pain has no topic we know). */
  const topics = () => pains().map(p => p.topic);
  const priorities = () =>
    val(PRIO)
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
  function setPriorities(list) {
    put(PRIO, list.join(', '));
  }
  function addPriorities(list) {
    const now = priorities();
    setPriorities(now.concat(list.filter(x => !now.some(y => norm(y) === norm(x)))));
  }
  /** Drop a slot left empty and move the ones after it up. */
  function compact(ids) {
    const c = C(),
      rows = ids.filter(val).map(id => [val(id), c.meta[id]]);
    ids.forEach((id, i) => {
      const [v, m] = rows[i] || [];
      put(id, v);
      if (m) c.meta[id] = m;
      else delete c.meta[id];
    });
  }
  /** The #1 pain also fills "their most vivid words" and where to start, until the rep says otherwise. */
  function fillFromTop() {
    const c = C(),
      top = pains()[0];
    if (!val(QUOTE) || val(QUOTE) === c.quote) {
      put(QUOTE, top ? top.text : '');
      c.quote = val(QUOTE);
    }
    if (top && top.room && (!val(ROOM) || val(ROOM) === c.room)) {
      startIn(top.room);
      c.room = top.room;
    }
  }
  function changedPains() {
    const c = C();
    fillFromTop();
    if (c.ticked.e_ladder) {
      // the tick was for another #1: let the ladder say again whether this one is climbed
      delete c.ticked.e_ladder;
      delete F.data.e_ladder;
    }
    nextQuestion();
  }
  const nextQuestion = () => {
    if (F.qe && F.qe.sug && F.qe.sug.source !== 'leader') F.qe.sug = null;
  };
  function keep(kind) {
    const c = C(),
      ids = { reason: REASONS, pain: PAINS, outcome: [OUTCOME] }[kind],
      slot = ids.find(id => !val(id) && P.steps.some(s => has(s, id))),
      x = slot && take(kind);
    if (!x) return;
    F.data[slot] = x.text;
    c.meta[slot] = { heard: true, topic: x.topic || null, room: x.room || null, person: x.person || null };
    if (c.edit === slot) c.edit = null;
    if (kind === 'pain') changedPains();
  }
  function drop(kind) {
    const x = take(kind);
    if (x) C().no.push(norm(x.text));
  }
  function makeTop(id) {
    const c = C(),
      top = PAINS[0],
      v = val(id),
      m = c.meta[id];
    if (!v || id === top) return;
    F.data[id] = val(top);
    F.data[top] = v;
    c.meta[id] = c.meta[top];
    c.meta[top] = m;
    compact(PAINS);
    changedPains();
  }
  /** The rep is done typing in a slot. */
  function done() {
    const c = C(),
      id = c.edit;
    c.edit = null;
    if (!id) return;
    put(id, val(id));
    if (!val(id)) delete c.meta[id];
    if (REASONS.includes(id)) compact(REASONS);
    if (PAINS.includes(id)) {
      compact(PAINS);
      changedPains();
    }
  }
  function startIn(room) {
    const c = C();
    let r = c.rooms.find(x => norm(x.name) === norm(room));
    if (!r) c.rooms.push((r = { name: room, kept: true }));
    r.kept = true;
    F.data[ROOM] = r.name;
  }
  function people() {
    const list = C()
      .people.filter(p => p.kept)
      .map((p, i) => (i ? p.name.replace(/^Their\b/, 'their') : p.name));
    put(PERSON, list.join(' and '));
  }
  function add(kind, text) {
    const t = cap1(String(text || '').trim());
    if (!t) return;
    if (kind === 'prio') return addPriorities([t]);
    const c = C();
    if (kind === 'room') {
      const name = /^(the|their|my|our|your)\b/i.test(t) ? t : 'The ' + t.toLowerCase();
      const first = !val(ROOM);
      if (!c.rooms.some(x => norm(x.name) === norm(name))) c.rooms.push({ name, kept: true });
      if (first) startIn(name);
    } else {
      const name = their(t);
      const p = c.people.find(x => norm(x.name) === norm(name));
      if (p) p.kept = true;
      else c.people.push({ name, kept: true });
      people();
    }
  }

  /* ---------- Discovery's parts ---------- */
  /** Before a step is drawn: let the engine read what is new, and tick the parts of Discovery that are finished. */
  function prepare(s) {
    if (!on(s)) return;
    const c = C();
    if (c.edit && !has(s, c.edit)) done();
    if (c.adding && c.addStep !== s.id) c.adding = null;
    if (!window.QEUI || !QEUI.conf(s).on) return;
    const q = QEUI.sync(s);
    if (!q || !has(s, PAINS[0])) return;
    const parts = Questions.subProgress(q.st, q.sub);
    if (!parts.length) return;
    // Qualify is over when the coach moves on to the walk
    const done = parts.concat(P.visit && q.sub === 'after' ? { key: 'after', done: true } : []).filter(x => x.done);
    for (const id of done.flatMap(x => ticksOf(x.key)))
      if (has(s, id) && F.data[id] !== 'done' && c.ticked[id] === undefined) {
        F.data[id] = 'done';
        c.ticked[id] = true;
      }
    c.parts = Questions.subProgress(QEUI.sync(s).st, q.sub).map(x => ({
      key: x.key,
      label: x.label,
      done: F.data[ticksOf(x.key)[0]] === 'done' || x.done,
      n: x.n,
      of: x.of,
    }));
    c.missed = Questions.mustKeys(q.st).filter(k => !Questions.mustAsked(q.st, k));
  }
  /** The rep tapped a checklist item: from then on it is theirs. */
  function onTask(id) {
    if (
      Object.values(P.visit ? VISIT_TICKS : TICKS)
        .flat()
        .includes(id)
    )
      C().ticked[id] = false;
  }

  /* ---------- the cards ---------- */
  const on = s => !!s && (s.fields || []).some(f => DRAWN.has(f.id));
  const btn = (act, label, attrs, cls) =>
    `<button type="button" class="btn small ${cls || ''}" data-act="${act}" ${attrs || ''}>${esc(label)}</button>`;
  const quote = t => `“${esc(t)}”`;
  const tag = id => ((C().meta[id] || {}).heard ? ' <span class="cap-tag">Heard</span>' : '');
  const input = (id, label) =>
    `<div class="cap-type"><label for="fv-${id}">${esc(label)}</label><div class="cap-line"><input class="input" id="fv-${id}" data-fv="${id}" data-cap="1" autocomplete="off" value="${esc((F.data || {})[id] || '')}">${btn('capdone', 'Save')}</div></div>`;
  function waiting(kind, s, label) {
    const x = showing(kind);
    if (!x) return '';
    return `<div class="cap-heard" data-kind="${kind}"><div class="cap-eyebrow">${x.step === s.id ? 'Heard just now' : 'Heard earlier'}</div>
      <div class="cap-words">${quote(x.text)}</div>
      <div class="cap-acts">${btn('capkeep', label, `data-k="${kind}"`, 'primary')}${btn('capdrop', 'Not this', `data-k="${kind}"`, 'cap-plain')}</div></div>`;
  }
  const card = (id, title, side, body) =>
    `<section class="cap" id="${id}" aria-label="${esc(title)}"><div class="cap-head"><h3>${esc(title)}</h3>${side ? `<span>${esc(side)}</span>` : ''}</div>${body}</section>`;

  function reasonsHTML(s) {
    const ids = inStep(s, REASONS),
      n = ids.filter(val).length,
      c = C(),
      open = ids.find(id => !val(id));
    const rows = ids.map((id, i) => {
      if (c.edit === id) return input(id, `Reason ${i + 1}, in their words`);
      if (!val(id)) return '';
      return `<div class="cap-row"><i class="cap-n">${i + 1}</i><div class="cap-words">${quote(val(id))}${tag(id)}</div>${btn('capedit', 'Edit', `data-id="${id}" aria-label="Edit reason ${i + 1}"`)}</div>`;
    });
    const heard = open ? waiting('reason', s, `Keep as reason ${ids.indexOf(open) + 1}`) : '';
    const type =
      open && !heard && c.edit !== open ? input(open, `Reason ${ids.indexOf(open) + 1}, in their words`) : '';
    return card('capReasons', 'Why they called us', `${n} of ${ids.length}`, rows.join('') + heard + type);
  }
  function ladderHTML(p) {
    if (p.shares) return '<div class="cap-tip">Climbs together with the pain above on the same topic</div>';
    if (!p.topic) return '';
    const at = RUNGS.indexOf(p.rung === 'tie' ? 'fix' : p.rung);
    return `<ol class="cap-ladder" aria-label="Ladder">${RUNGS.map((r, i) => `<li class="${i <= at ? 'done' : i === at + 1 ? 'next' : ''}">${esc(QE_RUNG_LABEL[r])}${i <= at ? ' ✓<span class="sr">(done)</span>' : ''}</li>`).join('')}</ol>
      <div class="cap-tip">${at < 3 ? `Next: ${NEXT[RUNGS[at + 1]]}` : 'The whole ladder is climbed'}</div>`;
  }
  function painsHTML(s) {
    const ids = inStep(s, PAINS),
      c = C(),
      open = ids.find(id => !val(id));
    const LABEL = { e_top_pain: 'Top pain, in their words', e_pain2: 'Second pain, in their words' };
    const label = id => LABEL[id] || 'Third pain, in their words';
    const rows = pains()
      .filter(p => ids.includes(p.id) && c.edit !== p.id)
      .map(
        p => `<div class="cap-pain${p.top ? ' top' : ''}">${p.top ? '<span class="cap-one">#1 pain</span>' : ''}
        <div class="cap-words">${quote(p.text)}${tag(p.id)}</div>${ladderHTML(p)}
        ${
          p.room || p.person
            ? `<div class="cap-tags">${[p.room && roomLabel(p.room), p.person]
                .filter(Boolean)
                .map(x => `<span>${esc(x)}</span>`)
                .join('')}</div>`
            : ''
        }
        <div class="cap-acts">${p.top ? '' : btn('captop', 'Make it #1', `data-id="${p.id}"`)}${btn('capedit', 'Edit', `data-id="${p.id}" aria-label="Edit this pain"`)}</div></div>`
      );
    const heard = open ? waiting('pain', s, 'Keep as a pain') : '';
    const editing = ids.includes(c.edit) ? input(c.edit, label(c.edit)) : '';
    const type = open && !heard && !editing ? input(open, label(open)) : '';
    return card('capPains', 'What bothers them', 'In their words', rows.join('') + editing + heard + type);
  }
  function adder(kind, label) {
    const c = C();
    return c.adding === kind
      ? `<div class="cap-type"><label for="capAdd">${esc(label)}</label><div class="cap-line"><input class="input" id="capAdd" data-capadd="1" autocomplete="off" value="${esc(c.draft || '')}">${btn('capaddok', 'Add')}</div></div>`
      : '';
  }
  const chip = (act, name, sel, label) =>
    `<button type="button" class="${sel ? 'on' : ''}" aria-pressed="${sel}" data-act="${act}" data-n="${esc(name)}">${esc(label)}</button>`;
  function whereHTML(s) {
    const c = C(),
      room = val(ROOM),
      person = val(PERSON);
    // typed in before this version, or by "Fill demo values"
    if (room && !c.rooms.some(r => norm(r.name) === norm(room))) c.rooms.unshift({ name: room, kept: true });
    if (person && !c.people.some(p => p.kept)) c.people.unshift({ name: person, kept: true });
    const rooms = c.rooms.map(r => r.name),
      ppl = c.people;
    const plus = kind => `<button type="button" data-act="capadd" data-k="${kind}">+ Add</button>`;
    const part = (title, chips, kind, label, tip) =>
      `<div class="cap-sub">${title}</div><div class="chips">${chips}${plus(kind)}</div>${adder(kind, label)}${tip ? `<div class="cap-tip">${tip}</div>` : ''}`;
    const r = has(s, ROOM)
      ? part(
          'Rooms they named',
          rooms
            .map(x => {
              const start = norm(x) === norm(room);
              return chip('caproom', x, start, roomLabel(x) + (start ? ' · start here' : ''));
            })
            .join(''),
          'room',
          'Another room',
          rooms.length ? 'Tap a room to start the home assessment there.' : ''
        )
      : '';
    const w = has(s, PERSON)
      ? part(
          'People they named',
          ppl.map(x => chip('capperson', x.name, !!x.kept, x.name)).join(''),
          'person',
          'Someone else, for example “their son”',
          ppl.some(x => !x.kept) ? 'Tap a person to keep them.' : ''
        )
      : '';
    return card('capWhere', 'Where and who', '', r + w);
  }
  function outcomeHTML(s) {
    const c = C(),
      v = val(OUTCOME);
    const label = 'What they want, in their words';
    let body;
    if (v && c.edit !== OUTCOME)
      body = `<div class="cap-words">${quote(v)}${tag(OUTCOME)}</div><div class="cap-acts">${btn('capedit', 'Edit', `data-id="${OUTCOME}" aria-label="Edit what they want"`)}</div>`;
    else body = (c.edit !== OUTCOME && waiting('outcome', s, 'Keep')) || input(OUTCOME, label);
    return card('capOutcome', 'What they want', 'In their words', body);
  }
  function prioritiesHTML() {
    const list = priorities();
    return card(
      'capPrio',
      'Their priorities',
      '',
      `${list.map((x, i) => `<div class="cap-row"><i class="cap-n">${i + 1}</i><div class="cap-words">${esc(x)}</div>${btn('capprdel', 'Remove', `data-i="${i}" aria-label="Remove ${esc(x)}"`)}</div>`).join('') || '<div class="cap-tip">Each one they pick is added here. The first is used in the lines below.</div>'}
      ${adder('prio', 'Another priority') || `<div class="cap-acts">${btn('capadd', '+ Add', 'data-k="prio"')}</div>`}`
    );
  }
  /** The capture cards of a step, shown right under the next question. */
  function cardsHTML(s) {
    if (!on(s)) return '';
    return [
      inStep(s, REASONS).length ? reasonsHTML(s) : '',
      inStep(s, PAINS).length ? painsHTML(s) : '',
      has(s, ROOM) || has(s, PERSON) ? whereHTML(s) : '',
      has(s, OUTCOME) ? outcomeHTML(s) : '',
      has(s, PRIO) ? prioritiesHTML() : '',
    ].join('');
  }

  /* ---------- saved with the visit ---------- */
  /** The rep's pains for "Present with their words" and field_data.qe: what they kept beats what the engine guessed. */
  function brief() {
    const list = active() ? pains() : [];
    return list.length ? list : null;
  }
  const active = () => typeof P !== 'undefined' && !!P && P.steps.some(on);
  function record() {
    if (!active()) return undefined;
    const c = C(),
      list = pains();
    const reasons = REASONS.filter(val).map(id => ({ text: val(id), heard: !!(c.meta[id] || {}).heard }));
    const out = {
      v: 1,
      lead: val('e_lead_source') || null,
      reasons,
      pains: list.map(p => ({
        text: p.text,
        topic: p.topic,
        rung: p.rung,
        shares: p.shares,
        room: p.room ? roomLabel(p.room) : null,
        person: p.person,
      })),
      outcome: val(OUTCOME) || null,
      room: val(ROOM) || null,
      people: val(PERSON) || null,
      priorities: priorities(),
      parts: c.parts || [],
      missed: c.missed || [],
    };
    const any =
      out.lead || reasons.length || list.length || out.outcome || out.room || out.people || out.priorities.length;
    return any || out.parts.some(x => x.done || x.n) ? out : undefined;
  }

  /* ---------- taps and typing ---------- */
  const focus = id =>
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.focus();
    }, 0);
  document.addEventListener('input', e => {
    const D = e.target.dataset || {};
    if (D.cap && D.fv) {
      const c = C();
      c.edit = D.fv; // stays a text box while they type, also when the screen is drawn again
      if (c.meta[D.fv]) c.meta[D.fv].heard = false;
    }
    if (D.capadd) C().draft = e.target.value;
  });
  document.addEventListener('keydown', e => {
    const D = (e.target && e.target.dataset) || {};
    if (e.key !== 'Enter' || e.isComposing) return;
    if (D.cap) ACT.capdone();
    if (D.capadd) ACT.capaddok();
  });
  const redraw = () => {
    renderField._keep = true;
    renderField();
  };
  function acts() {
    Object.assign(ACT, {
      capkeep: a => {
        keep(a.dataset.k);
        redraw();
      },
      capdrop: a => {
        drop(a.dataset.k);
        redraw();
      },
      capedit: a => {
        done();
        C().edit = a.dataset.id;
        redraw();
        focus('fv-' + a.dataset.id);
      },
      capdone: () => {
        done();
        redraw();
      },
      captop: a => {
        done();
        makeTop(a.dataset.id);
        redraw();
      },
      caproom: a => {
        if (norm(val(ROOM)) === norm(a.dataset.n)) put(ROOM, '');
        else startIn(a.dataset.n);
        C().room = null; // the rep chose: the #1 pain no longer moves it
        redraw();
      },
      capperson: a => {
        const c = C();
        let p = c.people.find(x => x.name === a.dataset.n);
        if (!p) c.people.push((p = { name: a.dataset.n, kept: true }));
        p.kept = !p.kept;
        people();
        redraw();
      },
      capadd: a => {
        Object.assign(C(), { adding: a.dataset.k, addStep: curStep().id, draft: '' });
        redraw();
        focus('capAdd');
      },
      capaddok: () => {
        const c = C();
        add(c.adding, c.draft);
        c.adding = null;
        c.draft = '';
        redraw();
      },
      capprdel: a => {
        setPriorities(priorities().filter((x, i) => i !== +a.dataset.i));
        redraw();
      },
    });
  }
  acts();
  return {
    THEIRS,
    DRAWN,
    on,
    prepare,
    heard,
    cardsHTML,
    onTask,
    topics,
    pains,
    brief,
    record,
    addPriorities,
  };
})();
window.CAPS = CAPS;
