// Plain-text daily health report. Pure: tested in report_test.ts.
export type Phone = {
  who: string;
  role: string;
  last_seen: string | null;
  app: string | null;
  model: string | null;
  background_ok: boolean | null;
  waiting: number | null;
  refused: number | null;
  audio_waiting: number | null;
  audio_refused: number | null;
};
export type CompanyHealth = {
  company: string;
  visits: number;
  visits_recorded: number;
  recordings: Record<string, number>;
  problems: { who: string; started: string; status: string; since: string; pieces: string; error: string | null }[];
  phone_errors: { who: string | null; kind: string; n: number; last: string; example: string }[];
  phones: Phone[];
};

const hoursAgo = (t: string | null, now: Date) => (t ? (now.getTime() - Date.parse(t)) / 3600000 : Infinity);
const when = (t: string, now: Date) => {
  const h = hoursAgo(t, now);
  return h < 1 ? Math.round(h * 60) + ' min ago' : h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago';
};

export function reportText(
  companies: CompanyHealth[],
  hours: number,
  now: Date
): { subject: string; text: string; issues: number } {
  let issues = 0;
  const out: string[] = [];
  for (const c of companies) {
    const phonesQuiet = c.phones.filter(p => hoursAgo(p.last_seen, now) > 24);
    const phonesBad = c.phones.filter(p => (p.refused || 0) + (p.audio_refused || 0) > 0 || p.background_ok === false);
    const behind = c.phones.filter(
      p => (p.waiting || 0) + (p.audio_waiting || 0) > 0 && hoursAgo(p.last_seen, now) <= 24
    );
    const n =
      c.problems.length + c.phone_errors.reduce((t, e) => t + (e.kind === 'js_error' ? 0 : 1), 0) + phonesBad.length;
    issues += n;
    if (!c.visits && !c.phones.length) continue;
    out.push(`== ${c.company} ==`);
    const st =
      Object.entries(c.recordings)
        .map(([k, v]) => `${v} ${k}`)
        .join(', ') || 'none';
    out.push(`Last ${hours} h: ${c.visits} visits, ${c.visits_recorded} recorded. Recordings: ${st}.`);
    if (c.problems.length) {
      out.push('', 'Recordings needing a look:');
      for (const p of c.problems)
        out.push(
          `- ${p.who}, started ${when(p.started, now)}: ${p.status} for ${when(p.since, now).replace(' ago', '')}, pieces ${p.pieces}${p.error ? '. ' + p.error : ''}`
        );
    }
    if (c.phone_errors.length) {
      out.push('', 'Problems the phones reported:');
      for (const e of c.phone_errors)
        out.push(
          `- ${e.who || 'unknown'}: ${e.n} x ${e.kind}, last ${when(e.last, now)} ("${e.example.slice(0, 120)}")`
        );
    }
    if (phonesBad.length || phonesQuiet.length || behind.length) {
      out.push('', 'Phones:');
      for (const p of phonesBad)
        out.push(
          `- ${p.who}: ${p.background_ok === false ? 'background recording not allowed (Settings > Phone setup)' : ''}${(p.refused || 0) + (p.audio_refused || 0) ? ` ${p.refused || 0} updates and ${p.audio_refused || 0} audio pieces refused (Settings > Try again)` : ''}`.trim()
        );
      for (const p of behind)
        out.push(`- ${p.who}: ${p.waiting || 0} updates and ${p.audio_waiting || 0} audio pieces waiting to send`);
      for (const p of phonesQuiet)
        out.push(
          `- ${p.who}: ${p.last_seen ? 'not seen for ' + when(p.last_seen, now).replace(' ago', '') : 'has never opened the app'}`
        );
    }
    const versions = [...new Set(c.phones.map(p => p.app).filter(Boolean))];
    if (versions.length > 1) out.push('', `App versions in use: ${versions.join(', ')}. Ask everyone to update.`);
    out.push('');
  }
  const subject = issues
    ? `Whole-Home Coach health: ${issues} item${issues > 1 ? 's' : ''} need a look`
    : 'Whole-Home Coach health: all good';
  return { subject, text: (out.join('\n').trim() || 'No activity yet.') + '\n', issues };
}
