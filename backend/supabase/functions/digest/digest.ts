// Whole-Home Coach: the 6 AM review email for a pod leader (upgrade 16). Pure: tested in digest_test.ts.
// No customer names: visits are named by employee, time and job number; details open in the console.

export type Card = {
  id: string;
  employee: string;
  track: string;
  started_at: string;
  job: string | null;
  outcome: string | null;
  score: number | null;
  missed_required: number;
  missed_steps: number;
  safety: string[];
  headline: string | null;
  why: string;
  reviewed?: boolean;
};
export type Queue = {
  team: string;
  visits: number;
  checklist: { required: number; done: number; pct: number | null };
  by_member: {
    employee: string;
    visits: number;
    required: number;
    done: number;
    pct: number | null;
    avg_score: number | null;
  }[];
  review: Card[];
  praise: Card | null;
};
export type Pod = {
  tenant: string;
  team: string;
  day: string;
  tz?: string;
  leaders: { name: string; email: string }[] | null;
  queue: Queue;
};

const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );
const time = (t: string, tz: string) =>
  new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
const dayName = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const first = (n: string) => String(n || '').split(' ')[0];
const link = (base: string, id: string) =>
  base && /^https:\/\//.test(base) ? `${base.replace(/[#/]+$/, '')}/#visit/${id}` : '';

function cardText(c: Card, base: string, tz: string): string {
  const bits = [`${c.employee}, ${time(c.started_at, tz)}${c.job ? `, job ${c.job}` : ''}`, c.why];
  if (c.headline) bits.push(c.headline);
  if (c.score != null && !/score/i.test(c.why)) bits.push(`Score ${c.score}/100`);
  const url = link(base, c.id);
  return '- ' + bits.join('. ') + (url ? `\n  ${url}` : '');
}

export function digestEmail(
  p: Pod,
  consoleUrl: string,
  tz = 'America/Phoenix'
): { subject: string; text: string; html: string } | null {
  const q = p.queue;
  if (!q || !q.visits) return null;
  consoleUrl = /^https:\/\//.test(consoleUrl || '') ? consoleUrl : ''; // only a real https address becomes a link   // nothing finished that day: no email
  const cl =
    q.checklist.pct == null
      ? 'no required items recorded'
      : `${q.checklist.pct}% (${q.checklist.done} of ${q.checklist.required} required items)`;
  const safety = q.review.filter(c => c.safety && c.safety.length).length;
  const subject = `${p.team}: ${q.review.length} call${q.review.length === 1 ? '' : 's'} to review${safety ? ', safety flag' : ''} · ${dayName(p.day)}`;
  const lines: string[] = [];
  lines.push(`${dayName(p.day)}: ${q.visits} finished visit${q.visits === 1 ? '' : 's'} in ${p.team}.`, '');
  if (q.review.length) {
    lines.push('Calls to review:');
    for (const c of q.review) lines.push(cardText(c, consoleUrl, tz));
  } else lines.push('Nothing needs review: no safety flags, no low scores, no required items missed.');
  if (q.praise) lines.push('', 'Call to praise:', cardText(q.praise, consoleUrl, tz));
  lines.push('', `Pod checklist completion: ${cl}`);
  for (const m of q.by_member)
    lines.push(
      `- ${m.employee}: ${m.pct == null ? 'n/a' : m.pct + '%'} on ${m.visits} visit${m.visits === 1 ? '' : 's'}${m.avg_score != null ? `, average score ${m.avg_score}` : ''}`
    );
  if (consoleUrl) lines.push('', `Open the console: ${consoleUrl}`);
  const text = lines.join('\n');

  const cardHtml = (c: Card, praise = false) => `<tr><td style="padding:10px 12px;border-top:1px solid #e3e8ee">
    <div style="font-weight:600">${esc(c.employee)} <span style="color:#5a6a78;font-weight:400">· ${esc(time(c.started_at, tz))}${c.job ? ` · job ${esc(c.job)}` : ''}</span></div>
    <div style="color:${praise ? '#1d7a46' : c.safety?.length ? '#b4261a' : '#8a5a00'};font-weight:600;margin-top:2px">${esc(c.why)}</div>
    ${c.headline ? `<div style="margin-top:2px">${esc(c.headline)}</div>` : ''}
    ${link(consoleUrl, c.id) ? `<div style="margin-top:6px"><a href="${esc(link(consoleUrl, c.id))}" style="color:#1d5bb8">Open the call</a></div>` : ''}</td></tr>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#13202b;max-width:600px">
  <p style="margin:0 0 12px">${esc(dayName(p.day))}: <b>${q.visits}</b> finished visit${q.visits === 1 ? '' : 's'} in ${esc(p.team)}.</p>
  <h3 style="margin:16px 0 4px">Calls to review</h3>
  ${q.review.length ? `<table style="width:100%;border-collapse:collapse">${q.review.map(c => cardHtml(c)).join('')}</table>` : `<p>Nothing needs review: no safety flags, no low scores, no required items missed.</p>`}
  ${q.praise ? `<h3 style="margin:16px 0 4px">Call to praise</h3><table style="width:100%;border-collapse:collapse">${cardHtml(q.praise, true)}</table>` : ''}
  <h3 style="margin:16px 0 4px">Pod checklist completion: ${q.checklist.pct == null ? 'n/a' : q.checklist.pct + '%'}</h3>
  <table style="width:100%;border-collapse:collapse">${q.by_member.map(m => `<tr><td style="padding:4px 0">${esc(m.employee)}</td><td style="text-align:right">${m.pct == null ? 'n/a' : m.pct + '%'}</td><td style="text-align:right;color:#5a6a78">${m.visits} visit${m.visits === 1 ? '' : 's'}${m.avg_score != null ? ` · avg ${m.avg_score}` : ''}</td></tr>`).join('')}</table>
  ${consoleUrl ? `<p style="margin-top:16px"><a href="${esc(consoleUrl)}" style="color:#1d5bb8">Open the leader console</a></p>` : ''}
  <p style="color:#5a6a78;font-size:12px;margin-top:16px">Whole-Home Coach daily review. Picks: a safety flag first, then the lowest score, then the most required items missed, and the best call to praise.</p></div>`;
  return { subject, text, html };
}

/** Hi line for one leader. */
export function greet(name: string): string {
  return `Good morning ${first(name)},`;
}
