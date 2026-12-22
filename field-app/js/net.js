/* =========================================================
   Whole-Home Coach signal banner (field app)
   ---------------------------------------------------------
   Homes have dead spots. This tells the tech, in one line at the
   top of the visit, what a weak or lost signal means for them:
   nothing is lost (recording, answers and photos stay on the phone
   and send by themselves), and whether the pod leader can see them
   live right now. It also pushes everything out the moment signal
   or the screen comes back, instead of waiting for the next timer.
   Shown only when something is off; a good connection shows nothing.
   ========================================================= */
const NET = (() => {
  let offlineSince = navigator.onLine === false ? Date.now() : 0,
    linkDownSince = 0,
    leadWaitSince = 0,
    lastSig = '';

  function nudge() {
    try {
      if (window.Backend) Backend.flush();
    } catch (e) {}
    try {
      if (window.Rec) Rec.flush();
    } catch (e) {}
    try {
      if (window.Relay) Relay.kick(false);
    } catch (e) {}
    try {
      if (window.LIVE) LIVE.tick(true);
    } catch (e) {}
  }
  window.addEventListener('online', () => {
    offlineSince = 0;
    nudge();
    repaint();
  });
  window.addEventListener('offline', () => {
    offlineSince = offlineSince || Date.now();
    repaint();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') nudge();
  });

  // F (the visit) and V (the view) are top-level let/const in core.js: not on window, so test with typeof
  function visit() {
    return typeof F !== 'undefined' ? F : null;
  }
  function linkWanted() {
    const f = visit();
    return !!(window.Relay && Relay.code() && f && f.job && f.screen !== 'brief');
  }
  function mins(t) {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'under a minute' : m === 1 ? '1 minute' : m + ' minutes';
  }
  function lead() {
    return typeof LEAD !== 'undefined' ? LEAD : 'your pod leader';
  }

  /** {level: 'off'|'weak'|'', text} for the visit screen. */
  function state() {
    if (!visit() || !F.job || F.screen === 'brief') return { level: '', text: '' };
    const now = Date.now();
    const up = window.Relay ? Relay.connected() : true;
    if (linkWanted() && !up) linkDownSince = linkDownSince || now;
    else linkDownSince = 0;
    if (F.typing === 'lead') leadWaitSince = leadWaitSince || now;
    else leadWaitSince = 0;
    const rec = F.recOn ? 'Recording continues and ' : '';
    if (navigator.onLine === false)
      return {
        level: 'off',
        text: `<b>No signal.</b> ${rec}everything you do is saved on this phone and sends by itself when signal comes back. Coach answers from the phone.`,
      };
    if (linkDownSince && now - linkDownSince > 8000)
      return {
        level: 'weak',
        text: `<b>Weak signal.</b> ${lead()} has not seen your visit for ${mins(linkDownSince)}. Keep going: nothing is lost, and the live view catches up when the signal does.`,
      };
    if (leadWaitSince && (now - leadWaitSince > 90000 || (window.LIVE && !LIVE.leaderOnline())))
      return {
        level: 'weak',
        text: `<b>No answer from ${lead()} yet.</b> Keep going with the step. The answer pops up in Coach the moment it arrives.`,
      };
    return { level: '', text: '' };
  }
  function barHTML() {
    const s = state();
    lastSig = s.level + s.text;
    return s.level ? `<div class="netbar ${s.level}" role="status">${s.text}</div>` : '';
  }
  // redraw only when the message changes (not every second)
  function repaint() {
    try {
      const s = state();
      if (
        s.level + s.text !== lastSig &&
        typeof V !== 'undefined' &&
        V.view === 'visit' &&
        typeof renderField === 'function'
      )
        renderField();
    } catch (e) {}
  }
  setInterval(repaint, 3000);

  return { barHTML, state, nudge };
})();
window.NET = NET;
