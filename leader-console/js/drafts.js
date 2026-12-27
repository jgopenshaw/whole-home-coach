/* =========================================================
   Leader console: builder drafts shared through the database (Expert in the Room, PR 6)
   ---------------------------------------------------------
   The template library (LIB, js/views.js) is still kept in this browser, so the builder works offline and in demo
   mode. Signed in as a leader, manager or admin, every change to a template is also saved for the company a moment
   later (save_template_draft), and the console loads the company's drafts when it starts and when the builder opens
   (list_template_drafts). Each save names the revision it started from; if someone saved in between, the console asks:
   load their version, keep both (mine as a copy), or keep mine and replace theirs.
   What this computer last saved is kept as a short fingerprint per template (KEY), so edits made offline or before a
   reload are still known as unsaved. Deleting a template hides it for the whole company (archive_template).
   Publishing is unchanged: the phones only get a template when someone publishes it.
   ========================================================= */
const DRAFTS = (() => {
  const KEY = 'whcoach_template_sync_v1'; // { rev: {id: n}, fp: {id: fingerprint}, gone: [id] }
  const WAIT = 1200,
    PULL_EVERY = 60000;
  let meta = load(),
    paused = false,
    timer = null,
    running = null,
    pulling = null,
    lastPull = 0;
  const S = { status: 'idle', at: null, by: {}, conflict: null, error: '' };

  function load() {
    try {
      const m = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (m && typeof m === 'object') return { rev: m.rev || {}, fp: m.fp || {}, gone: m.gone || [] };
    } catch (e) {}
    return { rev: {}, fp: {}, gone: [] };
  }
  function keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify(meta));
    } catch (e) {}
  }
  /** Signed in with a role that edits templates. Demo and reps: this browser only, as before. */
  function on() {
    if (!window.Backend || !Backend.on || !Backend.status().signedIn) return false;
    const me = Backend.status().me || {};
    return ['lead', 'manager', 'admin'].includes(me.role);
  }
  /* A short fingerprint of a template (FNV-1a over its JSON): changed or not since this computer last saved it. */
  function fp(t) {
    const s = JSON.stringify(t);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  const dirty = t => meta.fp[t.id] !== fp(t);
  const known = id => Object.prototype.hasOwnProperty.call(meta.rev, id);
  function mark(t, rev) {
    meta.rev[t.id] = rev;
    meta.fp[t.id] = fp(t);
    keep();
  }
  function setStatus(st, error) {
    S.status = st;
    S.error = error || '';
    if (st === 'saved') S.at = new Date();
    paintLine();
  }

  /* ---------- load the company's drafts ---------- */
  async function pull(force) {
    if (!on() || !LIB) return;
    if (!force && Date.now() - lastPull < PULL_EVERY) return;
    if (running) return running; // one load (and the save after it) at a time; callers wait for the same one
    running = loadAndSave().finally(() => (running = null));
    return running;
  }
  async function loadAndSave() {
    pulling = (async () => {
      const { data, error } = await Backend.db().rpc('list_template_drafts');
      lastPull = Date.now();
      if (error || !Array.isArray(data)) {
        setStatus(navigator.onLine === false ? 'offline' : 'error', error && error.message);
        return;
      }
      let changed = false;
      for (const row of data) {
        S.by[row.client_ref] = { name: row.by_name || '', at: row.updated_at };
        const mine = LIB.list.find(t => t.id === row.client_ref);
        if (row.archived) {
          if (mine && !dirty(mine) && row.rev !== meta.rev[mine.id]) {
            LIB.list = LIB.list.filter(t => t !== mine); // someone deleted it
            changed = true;
          }
          meta.rev[row.client_ref] = row.rev;
          continue;
        }
        const theirs = asTemplate(row);
        if (!theirs) continue;
        if (!mine) {
          if (meta.gone.includes(row.client_ref)) continue; // deleted here, not saved yet
          LIB.list.push(theirs);
          mark(theirs, row.rev);
          changed = true;
        } else if (known(mine.id) && row.rev === meta.rev[mine.id]) {
          continue; // nothing new on the server
        } else if (!dirty(mine) && known(mine.id)) {
          replace(mine, theirs, row.rev); // no edits here: take theirs
          changed = true;
        } else if (!known(mine.id) && !newerHere(mine, row)) {
          replace(mine, theirs, row.rev); // never saved from here, nothing newer here: take theirs
          changed = true;
        } else if (!S.conflict) {
          S.conflict = { id: mine.id, rev: row.rev, theirs, by: row.by_name || '', at: row.updated_at };
        }
      }
      keep();
      if (changed) afterLoad();
    })().finally(() => (pulling = null));
    await pulling;
    if (S.conflict) showConflict();
    else await flush(); // then save what is new here
  }
  /* Edits on this computer after the server's last save (a template never saved from here). */
  function newerHere(t, row) {
    return !!(t.editedAt && t.editedAt > Date.parse(row.updated_at || 0));
  }
  function asTemplate(row) {
    const d = row.draft;
    if (!d || typeof d !== 'object' || !Array.isArray(d.steps)) return null;
    return Object.assign({}, d, { id: row.client_ref, track: row.track || d.track, name: row.name || d.name });
  }
  function replace(mine, theirs, rev) {
    const i = LIB.list.indexOf(mine);
    if (i < 0) return;
    LIB.list[i] = theirs;
    if (B === mine) B = theirs;
    mark(theirs, rev);
  }
  function afterLoad() {
    Services.templates.save(LIB);
    if (!LIB.list.some(t => t.id === LIB.editing)) LIB.editing = (LIB.list[0] || {}).id;
    if (!LIB.list.includes(B)) B = tplById(LIB.editing) || LIB.list[0];
    if (typeof V !== 'undefined' && V.view === 'builder' && typeof renderBuilder === 'function') {
      const a = document.activeElement;
      if (!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) renderBuilder();
    }
  }

  /* ---------- save changes ---------- */
  /** Called on every library save (js/views.js libSave): note deletions, then save what changed shortly. */
  function changed() {
    if (!on() || !LIB) return;
    const ids = new Set(LIB.list.map(t => t.id));
    for (const id of Object.keys(meta.fp)) if (!ids.has(id) && !meta.gone.includes(id)) meta.gone.push(id);
    keep();
    clearTimeout(timer);
    timer = setTimeout(flush, WAIT);
    if (LIB.list.some(dirty) || meta.gone.length) setStatus('saving');
  }
  async function flush() {
    clearTimeout(timer);
    if (!on() || !LIB || S.conflict || pulling || paused) return;
    try {
      for (const id of meta.gone.slice()) {
        const { error } = await Backend.db().rpc('archive_template', { p_client_ref: id });
        if (error) throw error;
        meta.gone = meta.gone.filter(x => x !== id);
        delete meta.fp[id];
        keep();
      }
      for (const t of LIB.list.filter(dirty)) {
        const r = await save(t, false);
        if (r === 'conflict') return;
      }
      setStatus('saved');
    } catch (e) {
      setStatus(
        navigator.onLine === false || /fetch|network/i.test(String(e && e.message)) ? 'offline' : 'error',
        e && e.message
      );
    }
  }
  async function save(t, force) {
    const sent = fp(t);
    const { data, error } = await Backend.db().rpc('save_template_draft', {
      p_client_ref: String(t.id),
      p_track: trackOf(t),
      p_name: String(t.name || 'Untitled template').slice(0, 200),
      p_draft: t,
      p_base_rev: known(t.id) ? meta.rev[t.id] : null,
      p_force: !!force,
    });
    if (error) throw error;
    if (data && data.status === 'conflict') {
      S.conflict = {
        id: t.id,
        rev: data.rev,
        theirs: asTemplate({ client_ref: t.id, track: trackOf(t), name: data.name, draft: data.draft }),
        archived: !!data.archived,
        by: data.by || '',
        at: data.updated_at,
      };
      showConflict();
      return 'conflict';
    }
    meta.rev[t.id] = data.rev;
    if (fp(t) === sent) meta.fp[t.id] = sent; // edited again while saving: still unsaved
    keep();
    const me = Backend.status().me || {};
    S.by[t.id] = { name: me.full_name || me.name || '', at: data.updated_at, me: true };
    return 'saved';
  }

  /* ---------- someone else changed it ---------- */
  function showConflict() {
    const c = S.conflict,
      t = c && LIB.list.find(x => x.id === c.id);
    if (!c) return;
    if (!t) {
      S.conflict = null;
      return;
    }
    setStatus('conflict');
    let el = document.getElementById('draftConflict');
    if (!el) {
      el = document.createElement('div');
      el.id = 'draftConflict';
      document.body.appendChild(el);
    }
    const when = c.at ? new Date(c.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
    const me = Backend.status().me || {};
    const self = c.by && c.by === (me.full_name || me.name);
    const who = self ? 'You' : c.by ? esc(c.by) : 'Someone';
    el.innerHTML = `<div class="dc-bg"></div><section class="dc-card" role="dialog" aria-modal="true" aria-labelledby="dcH">
      <h2 id="dcH">${c.archived ? 'This template was deleted' : self ? 'This template changed on another computer' : 'Someone else changed this template'}</h2>
      <p>${who} ${c.archived ? 'deleted' : 'saved'} “${esc(t.name)}”${when ? ` at ${esc(when)}` : ''}${self ? ' on another computer' : ''}, after you opened it here. Your edits since then haven’t been saved for the company yet.</p>
      <div class="dc-acts">
        <button class="btn primary" data-act="dctheirs">${c.archived ? 'Remove it here too' : 'Load their version'}</button>
        <button class="btn" data-act="dccopy">Keep both: save mine as a copy</button>
        <button class="btn ghost danger" data-act="dcmine">${c.archived ? 'Keep mine and bring it back' : 'Keep mine and replace theirs'}</button>
      </div>
      <div class="tip">${c.archived ? 'Removing it drops your unsaved edits on this computer.' : 'Loading theirs drops your unsaved edits on this computer.'} Published versions on the phones don’t change either way.</div></section>`;
    const first = el.querySelector('[data-act=dctheirs]');
    if (first) first.focus();
  }
  function closeConflict() {
    S.conflict = null;
    const el = document.getElementById('draftConflict');
    if (el) el.remove();
  }
  async function resolve(how) {
    const c = S.conflict,
      mine = c && LIB.list.find(t => t.id === c.id);
    if (!c || !mine) return closeConflict();
    try {
      if (how === 'mine') {
        closeConflict();
        meta.rev[mine.id] = c.rev;
        await save(mine, true);
      } else {
        if (how === 'copy') {
          const copy = tplCopy(mine, mine.name + ' (my copy)');
          LIB.list.splice(LIB.list.indexOf(mine) + 1, 0, copy);
        }
        if (c.archived) {
          LIB.list = LIB.list.filter(t => t !== mine);
          meta.rev[mine.id] = c.rev;
          delete meta.fp[mine.id];
        } else replace(mine, c.theirs, c.rev);
        closeConflict();
        keep();
        afterLoad();
      }
      await flush();
    } catch (e) {
      setStatus('error', e && e.message);
    }
    if (typeof renderBuilder === 'function' && typeof V !== 'undefined' && V.view === 'builder') renderBuilder();
  }

  /* ---------- what the builder shows ---------- */
  function lineHTML() {
    if (!window.Backend || !Backend.on || !Backend.status().signedIn)
      return '<div class="draftline" id="draftLine">Demo: saved on this computer only.</div>';
    if (!on())
      return '<div class="draftline" id="draftLine">Saved on this computer. Leaders, managers and admins save templates for the company.</div>';
    return `<div class="draftline ${S.status}" id="draftLine" role="status">${lineText()}</div>`;
  }
  function lineText() {
    const t = S.at ? S.at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
    if (S.status === 'saving') return 'Saving…';
    if (S.status === 'conflict')
      return 'Not saved for your company yet: someone else changed this template. Pick which version to keep.';
    if (S.status === 'offline')
      return 'Offline. Saved on this computer; it saves for your company when you’re back online.';
    if (S.status === 'error')
      return 'Not saved for your company yet. It tries again in a minute; your edits are safe on this computer.';
    if (S.status === 'saved')
      return `✓ Saved for your company${t ? ' · ' + esc(t) : ''}. Other admins see these edits.`;
    return 'Saves for your company as you edit.';
  }
  function paintLine() {
    const el = document.getElementById('draftLine');
    if (el && on()) {
      el.className = 'draftline ' + S.status;
      el.innerHTML = lineText();
    }
  }
  /** "changed by Dana R. · 4 min ago" on a template card (signed in only). */
  function byText(t) {
    const b = on() && S.by[t.id];
    if (!b || !b.at) return '';
    const mins = Math.max(0, Math.round((Date.now() - Date.parse(b.at)) / 60000));
    const ago =
      mins < 1
        ? 'just now'
        : mins < 60
          ? `${mins} min ago`
          : mins < 1440
            ? `${Math.round(mins / 60)} h ago`
            : new Date(b.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const me = Backend.status().me || {};
    const who = b.me || (b.name && b.name === (me.full_name || me.name)) ? 'you' : b.name || 'someone';
    return `changed by ${who} · ${ago}`;
  }

  /** After a publish: publishing moves the company's revision on, so take it before the next save. */
  const pause = () => (paused = true);
  function resume() {
    paused = false;
    changed();
  }
  async function afterPublish(id) {
    if (!on()) return resume();
    try {
      const { data } = await Backend.db()
        .from('process_templates')
        .select('rev')
        .eq('client_ref', String(id))
        .maybeSingle();
      if (data && data.rev != null) {
        meta.rev[id] = data.rev;
        keep();
      }
    } catch (e) {}
    resume();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => flush());
    setInterval(() => {
      if (on() && (S.status === 'error' || S.status === 'offline')) flush();
    }, PULL_EVERY);
  }
  return {
    on,
    pull,
    changed,
    flush,
    resolve,
    pause,
    resume,
    afterPublish,
    lineHTML,
    byText,
    state: S,
    _meta: () => meta,
    _fp: fp,
  };
})();
if (typeof window !== 'undefined') window.DRAFTS = DRAFTS;
