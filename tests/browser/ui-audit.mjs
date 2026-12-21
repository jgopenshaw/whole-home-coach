// Shared screen check for the browser sweeps: run with page.evaluate(AUDIT, small).
// Runs in the page: returns layout problems on the current screen, scrolling through it.
export const AUDIT = small => {
  const out = [],
    seen = new Set();
  const label = el => {
    const t = (el.getAttribute('aria-label') || el.textContent || el.value || el.placeholder || el.name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    const a =
      el.dataset && el.dataset.act
        ? `[${el.dataset.act}${el.dataset.v ? '=' + el.dataset.v : ''}${el.dataset.k ? ' k=' + el.dataset.k : ''}]`
        : '';
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${a} "${t}"`;
  };
  const shown = el => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const scroller = el => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return p;
      if (
        /(auto|scroll|hidden)/.test(s.overflowY) &&
        p !== document.body &&
        p !== document.documentElement &&
        p.scrollHeight > p.clientHeight + 1
      )
        return p;
    }
    return null;
  };
  const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [data-act], [data-hh]';
  const W = innerWidth,
    H = innerHeight;
  if (document.documentElement.scrollWidth > W + 2)
    out.push(['offscreen', `page scrolls sideways: ${document.documentElement.scrollWidth}px wide on a ${W}px screen`]);
  const total = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const steps = [];
  for (let y = 0; y < total; y += Math.max(200, H - 160)) steps.push(y);
  steps.push(Math.max(0, total - H)); // the very bottom: nothing may stay hidden under a bottom bar there
  const startY = scrollY;
  const inner = [...document.querySelectorAll('*')].filter(e => {
    const s = getComputedStyle(e);
    return (
      /(auto|scroll)/.test(s.overflowY) &&
      e.scrollHeight > e.clientHeight + 2 &&
      e !== document.documentElement &&
      e !== document.body
    );
  });
  // outside the visible part of a panel that clips or scrolls: not on screen, so nothing to judge
  const clippedAway = el => {
    const r = el.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowY !== 'visible' || s.overflowX !== 'visible') {
        const q = p.getBoundingClientRect();
        if (cy < q.top || cy > q.bottom || cx < q.left || cx > q.right) return true;
      }
    }
    return false;
  };
  const passes = [];
  for (const y of steps.slice(0, 25)) {
    passes.push([y, 'top']);
    if (inner.length) passes.push([y, 'bottom']);
  }
  for (const [y, innerAt] of passes) {
    scrollTo(0, y);
    inner.forEach(e => {
      e.scrollTop = innerAt === 'top' ? 0 : e.scrollHeight;
    });
    const innerAtBottom = innerAt === 'bottom' || !inner.length;
    for (const el of document.querySelectorAll(sel)) {
      if (!shown(el)) continue;
      if (clippedAway(el)) continue;
      if (el.closest('[hidden],[aria-hidden=true],.toast,#toast')) continue;
      const r = el.getBoundingClientRect(),
        key = label(el);
      if (r.bottom < 0 || r.top > H) continue;
      // past the right edge (unless it sits in a sideways-scrolling strip)
      if (!seen.has('o' + key) && r.right > W + 1 && r.left < W && !scroller(el)) {
        seen.add('o' + key);
        out.push(['offscreen', `${key} ends at ${Math.round(r.right)}px on a ${W}px screen`]);
      }
      // words cut off inside a button
      if (
        !seen.has('c' + key) &&
        (el.tagName === 'BUTTON' ||
          (el.dataset &&
            el.dataset.act &&
            el.tagName !== 'INPUT' &&
            el.tagName !== 'SELECT' &&
            el.tagName !== 'TEXTAREA')) &&
        el.children.length < 3
      ) {
        const s = getComputedStyle(el);
        if (
          el.scrollWidth > el.clientWidth + 2 &&
          (s.overflow === 'hidden' ||
            s.overflowX === 'hidden' ||
            s.textOverflow === 'ellipsis' ||
            s.whiteSpace === 'nowrap')
        ) {
          seen.add('c' + key);
          out.push(['clipped', `${key} needs ${el.scrollWidth}px, has ${el.clientWidth}px`]);
        }
      }
      if (
        small &&
        !seen.has('s' + key) &&
        (el.tagName === 'BUTTON' || el.tagName === 'SELECT') &&
        r.height < 24 &&
        r.width < 200
      ) {
        seen.add('s' + key);
        out.push(['small', `${key} is ${Math.round(r.height)}px tall`]);
      }
      // covered: what is on top at the middle (and at two inner points) of the element?
      const pts = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + Math.min(8, r.width / 4), r.top + r.height / 2],
        [r.right - Math.min(8, r.width / 4), r.top + r.height / 2],
      ];
      let covered = null;
      for (const [x, yy] of pts) {
        if (x < 0 || yy < 0 || x >= W || yy >= H) continue;
        const top = document.elementFromPoint(x, yy);
        if (!top || el === top || el.contains(top) || top.contains(el)) continue;
        if (getComputedStyle(top).pointerEvents === 'none') continue;
        // a label wrapping its own input is fine
        if (top.tagName === 'LABEL' && (top.control === el || top.contains(el))) continue;
        covered = top;
        break;
      }
      if (covered && !seen.has('v' + key)) {
        // a fixed or sticky bar: content scrolling under it is normal. It is a problem only if the element can never
        // come out from under it: under a top bar with the page at the top, or under a bottom bar with the page at the bottom.
        let bar = null;
        for (let p = covered; p && p !== document.body && !p.contains(el); p = p.parentElement) {
          const ps = getComputedStyle(p).position;
          if (ps === 'fixed' || ps === 'sticky' || ps === 'absolute') {
            bar = p;
            break;
          }
        }
        if (bar && !bar.contains(el)) {
          const br = bar.getBoundingClientRect(),
            atTop = scrollY <= 1 && innerAt === 'top',
            atBottom =
              innerAtBottom &&
              scrollY + H >= Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - 2;
          const topBar = br.top <= 1 && br.bottom < H / 2,
            bottomBar = br.top > H / 2; // a bottom bar or a floating button low on the screen
          if (!((topBar && atTop) || (bottomBar && atBottom) || (!topBar && !bottomBar))) continue;
        }
        seen.add('v' + key);
        out.push([
          'covered',
          `${key} is under ${label(covered)} (scrolled ${innerAt === 'top' ? 'to the top' : 'to the bottom'}${inner.length ? '' : ', no inner panel'})`,
        ]);
      }
    }
  }
  scrollTo(0, startY);
  inner.forEach(e => {
    e.scrollTop = 0;
  });
  // dead buttons: a data-act with no handler
  for (const el of document.querySelectorAll('[data-act]')) {
    const a = el.dataset.act;
    if (typeof ACT !== 'undefined' && typeof ACT[a] !== 'function' && !seen.has('d' + a)) {
      seen.add('d' + a);
      out.push(['dead', `${label(el)} has no handler`]);
    }
  }
  return out;
};
