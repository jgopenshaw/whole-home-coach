/* =========================================================
   Whole-Home Coach: finish lines (exit tests) (Expert in the Room, PR 5)
   ---------------------------------------------------------
   A step may say what "finished" means (step.exit): {on, text, done: [task ids], filled: [field ids],
   equals: {field id: value}, sendBack: {field id: {answer: step id}}}.
   - When it is on, Next checks it. Not met: the rep finishes the step, or moves on anyway with a reason that is saved
     with the visit (field_data.exits) and shown to managers in the visit review.
   - sendBack: an answer that sends the rep back to an earlier step (step 9: a no on the company goes back to the
     Introduction). Picking it shows a card with one tap to go back.
   On by default for every step of The Expert in the Room (exit.on, or a built-in x_ step with no setting); off on
   other templates until a leader turns it on in the builder.
   Shared byte for byte by the field app and the console.
   ========================================================= */
const EXIT_REASONS = [
  { id: 'ahead', label: 'The homeowner moved us ahead' },
  { id: 'earlier', label: 'We covered it earlier' },
  { id: 'na', label: 'It doesn’t apply in this home' },
  { id: 'other', label: 'Something else', needsNote: true },
];
const EXIT = (() => {
  const blank = v => v == null || v === '' || (Array.isArray(v) && !v.length);
  /** Is the finish line on for this step? */
  function isOn(step) {
    const e = step && step.exit;
    if (!e || !String(e.text || '').trim()) return false;
    if (typeof e.on === 'boolean') return e.on;
    return /^x_/.test(String(step.id || '')); // the Expert template's steps, saved before the setting existed
  }
  /** Which parts of the finish line are still open: [{id, label, kind: 'done'|'filled'|'equals', want}]. */
  function open(step, data) {
    const e = (step && step.exit) || {},
      d = data || {},
      fields = (step && step.fields) || [];
    const label = id => (fields.find(f => f.id === id) || {}).label || id;
    const out = [],
      asked = id => !fields.some(f => f.id === id && !itemOn(f, d)); // an item that isn't asked can't hold them up
    for (const id of (e.done || []).filter(asked))
      if (d[id] !== 'done') out.push({ id, label: label(id), kind: 'done' });
    for (const id of (e.filled || []).filter(asked))
      if (blank(d[id]) || (typeof d[id] === 'string' && !d[id].trim()))
        out.push({ id, label: label(id), kind: 'filled' });
    for (const [id, want] of Object.entries(e.equals || {}))
      if (asked(id) && d[id] !== want) out.push({ id, label: label(id), kind: 'equals', want });
    return out;
  }
  const met = (step, data) => !open(step, data).length;
  /** An answer on this step that sends the rep back: {field, answer, to} or null. */
  function sendBack(step, data) {
    const sb = (step && step.exit && step.exit.sendBack) || {};
    for (const [field, map] of Object.entries(sb)) {
      const v = (data || {})[field];
      if (v != null && map && map[v]) return { field, answer: v, to: map[v] };
    }
    return null;
  }
  const reason = id => EXIT_REASONS.find(r => r.id === id) || null;
  /** Can the rep move on with this reason and note? */
  const reasonOk = (id, note) => !!reason(id) && (!reason(id).needsNote || !!String(note || '').trim());
  /** What is saved for one step (self-describing, so the review needs no template). */
  function record(step, n, data, extra) {
    const o = open(step, data);
    return Object.assign(
      {
        n,
        title: step.title,
        text: step.exit.text,
        met: !o.length,
        open: o.map(x => x.label),
        at: new Date().toISOString(),
      },
      extra || {}
    );
  }
  /** The visit review: rows in step order, and a summary line. */
  function review(exits) {
    const rows = Object.values(exits || {})
      .filter(r => r && r.title)
      .sort((a, b) => (a.n || 0) - (b.n || 0));
    const reached = rows.filter(r => r.met).length,
      movedOn = rows.filter(r => !r.met && r.reason).length;
    const summary = rows.length
      ? `${reached} of ${rows.length} reached${movedOn ? ` · moved on at ${movedOn}` : ''}`
      : '';
    return { rows, reached, movedOn, summary };
  }
  return { REASONS: EXIT_REASONS, isOn, open, met, sendBack, reason, reasonOk, record, review };
})();
if (typeof window !== 'undefined') window.EXIT = EXIT;
