/* =========================================================
   Whole-Home Coach: a small PDF writer (0.52.0; field app only)
   ---------------------------------------------------------
   The homeowner keeps the scorecard and home plan as a PDF (js/scorecard.js draws it). It is made on the device, so it
   works without internet and nothing is sent anywhere to make it.
   Letter pages. Text uses Helvetica, which every PDF reader has, so no font is inside the file. Photos are JPEGs,
   placed as they are. x and y are in points (72 to an inch) from the top left corner.
     const d = PDFDOC.create({ title }); d.page(); d.text('Hello', 54, 80, { size: 12, bold: true });
     d.blob()  the finished file
   ========================================================= */
const PDFDOC = (() => {
  const W = 612,
    H = 792;
  // how wide each character is, from the standard metrics of the two fonts, for characters 32 to 255
  const widths = list => list.split(' ').map(Number);
  const REGULAR = widths(
    '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 ' +
      '584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 ' +
      '667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 ' +
      '278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 ' +
      '350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 ' +
      '584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 ' +
      '667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 ' +
      '556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500'
  );
  const BOLD = widths(
    '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 ' +
      '584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 ' +
      '667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 ' +
      '333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 ' +
      '350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 ' +
      '584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 ' +
      '667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 ' +
      '556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556'
  );
  // characters 128 to 159 of the PDF's encoding; the rest match Unicode
  const HIGH = '€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•–—˜™š›œ\u0000žŸ';
  function code(ch) {
    const c = ch.charCodeAt(0),
      i = HIGH.indexOf(ch);
    if ((c >= 32 && c < 127) || (c >= 160 && c < 256)) return c;
    return c && i >= 0 ? 128 + i : 0;
  }
  /** The text as character codes. A letter the font doesn't have loses its accent; anything else is left out. */
  function codes(text) {
    const out = [];
    for (const ch of String(text ?? '')
      .replace(/\s+/g, ' ')
      .normalize('NFC')) {
      const c = code(ch);
      if (c) out.push(c);
      else for (const x of ch.normalize('NFD')) if (code(x)) out.push(code(x));
    }
    return out.filter((c, i) => c !== 32 || out[i - 1] !== 32); // one space where a letter was left out
  }
  function width(text, size, bold) {
    const t = bold ? BOLD : REGULAR;
    return (codes(text).reduce((n, c) => n + t[c - 32], 0) * size) / 1000;
  }
  /** The text in lines no wider than max. A word too long for a line is cut. */
  function wrap(text, max, size, bold) {
    const out = [];
    let line = '';
    for (let word of String(text ?? '')
      .split(/\s+/)
      .filter(Boolean)) {
      const both = line ? line + ' ' + word : word;
      if (width(both, size, bold) <= max) {
        line = both;
        continue;
      }
      if (line) out.push(line);
      while (word.length > 1 && width(word, size, bold) > max) {
        let n = word.length - 1;
        while (n > 1 && width(word.slice(0, n), size, bold) > max) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) out.push(line);
    return out;
  }
  const num = n => String(Math.round(n * 100) / 100);
  const color = hex =>
    [1, 3, 5].map(i => String(Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000)).join(' ');
  const quoted = list =>
    '(' +
    list
      .map(c =>
        c === 40 || c === 41 || c === 92
          ? '\\' + String.fromCharCode(c)
          : c < 127
            ? String.fromCharCode(c)
            : '\\' + c.toString(8)
      )
      .join('') +
    ')';
  /** A JPEG data URL as { bytes, w, h, gray }, or null when it isn't one. */
  function jpeg(src) {
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(src || '');
    if (!m) return null;
    try {
      const bytes = atob(m[1]),
        at = i => bytes.charCodeAt(i),
        two = i => at(i) * 256 + at(i + 1);
      for (let i = 2; i < bytes.length - 9 && at(i) === 255; i += 2 + two(i + 2)) {
        const kind = at(i + 1);
        if (kind < 0xc0 || kind > 0xc2) continue; // the header with the size is one of these three
        const parts = at(i + 9);
        return parts === 1 || parts === 3 ? { bytes, h: two(i + 5), w: two(i + 7), gray: parts === 1 } : null;
      }
    } catch (e) {}
    return null;
  }

  function create({ title }) {
    const pages = [],
      images = new Map(); // data URL -> { name, bytes, w, h }
    let cur = null;
    const put = s => cur.push(s);
    const doc = {
      W,
      H,
      page() {
        pages.push((cur = []));
        return pages.length;
      },
      pages: () => pages.length,
      /** Draws again on an earlier page, for "Page 1 of 2". */
      onPage(n, fn) {
        const was = cur;
        cur = pages[n - 1];
        fn();
        cur = was;
      },
      text(t, x, y, { size = 11, bold = false, ink = '#111418', right = false } = {}) {
        const from = right ? x - width(t, size, bold) : x;
        put(
          `BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${color(ink)} rg ${num(from)} ${num(H - y)} Td ${quoted(codes(t))} Tj ET`
        );
      },
      /** A filled box with round corners. */
      box(x, y, w, h, fill, r = 0) {
        const b = H - y - h,
          k = r * 0.4477,
          p = (a, c) => `${num(a)} ${num(c)}`;
        put(
          `${color(fill)} rg ${p(x + r, b)} m ${p(x + w - r, b)} l ${p(x + w - k, b)} ${p(x + w, b + k)} ${p(x + w, b + r)} c ` +
            `${p(x + w, b + h - r)} l ${p(x + w, b + h - k)} ${p(x + w - k, b + h)} ${p(x + w - r, b + h)} c ` +
            `${p(x + r, b + h)} l ${p(x + k, b + h)} ${p(x, b + h - k)} ${p(x, b + h - r)} c ` +
            `${p(x, b + r)} l ${p(x, b + k)} ${p(x + k, b)} ${p(x + r, b)} c f`
        );
      },
      line(x1, x2, y, ink = '#D5DAE0') {
        put(`${color(ink)} RG 0.75 w ${num(x1)} ${num(H - y)} m ${num(x2)} ${num(H - y)} l S`);
      },
      /** A photo that fills the box, cut to fit. Returns false when it can't be drawn. */
      photo(src, x, y, w, h) {
        if (!images.has(src)) {
          const j = jpeg(src);
          if (!j) return false;
          images.set(src, Object.assign(j, { name: 'Im' + (images.size + 1) }));
        }
        const i = images.get(src),
          s = Math.max(w / i.w, h / i.h),
          iw = i.w * s,
          ih = i.h * s;
        put(
          `q ${num(x)} ${num(H - y - h)} ${num(w)} ${num(h)} re W n ${num(iw)} 0 0 ${num(ih)} ${num(x - (iw - w) / 2)} ${num(H - y - h - (ih - h) / 2)} cm /${i.name} Do Q`
        );
        return true;
      },
      /** The file, as a string with one character for each byte. */
      raw() {
        const objs = [], // 1 catalog, 2 pages, 3 and 4 fonts, 5 info; then the photos, then two for each page
          pics = [...images.values()],
          first = 6 + pics.length;
        const stream = (dict, body) => `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
        const font = name => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
        objs.push('<< /Type /Catalog /Pages 2 0 R /Lang (en-US) /ViewerPreferences << /DisplayDocTitle true >> >>');
        objs.push(
          `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(' ')}] >>`
        );
        objs.push(font('Helvetica'), font('Helvetica-Bold'), `<< /Title ${quoted(codes(title))} >>`);
        pics.forEach(i =>
          objs.push(
            stream(
              `/Type /XObject /Subtype /Image /Width ${i.w} /Height ${i.h} /ColorSpace /${i.gray ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`,
              i.bytes
            )
          )
        );
        const used = pics.map((i, n) => `/${i.name} ${6 + n} 0 R`).join(' ');
        pages.forEach((p, i) => {
          objs.push(
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${used} >> >> /Contents ${first + i * 2 + 1} 0 R >>`
          );
          objs.push(stream('', p.join('\n')));
        });
        let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
        const at = objs.map((o, i) => {
          const pos = out.length;
          out += `${i + 1} 0 obj\n${o}\nendobj\n`;
          return pos;
        });
        const table = at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('');
        return `${out}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${out.length}\n%%EOF\n`;
      },
      blob() {
        const s = doc.raw(),
          b = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
        return new Blob([b], { type: 'application/pdf' });
      },
    };
    return doc;
  }
  return { create, width, wrap };
})();
if (typeof window !== 'undefined') window.PDFDOC = PDFDOC;
