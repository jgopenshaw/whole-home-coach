// Whole-Home Coach: the 6 AM review email (Supabase Edge Function "digest", upgrade 16)
// ---------------------------------------------------------------------------------
// POST (Authorization: Bearer <service role key>), each morning from .github/workflows/daily-digest.yml.
// For every pod with an active leader: the finished visits of one day (default yesterday) in the company's
// time zone (tenants.settings.timezone, default America/Phoenix), the 3 calls to review (safety flag, lowest
// score, most required items missed), the call to praise, and the pod's checklist completion
// (SQL: public.digest_data). One email per leader, sent with Resend when RESEND_API_KEY and
// DIGEST_EMAIL_FROM (or HEALTH_EMAIL_FROM) are set; without them it only reports what it would send.
// CONSOLE_URL makes each call a link into the console (#visit/<id>).
// Parameters (query string or JSON body): day=YYYY-MM-DD runs another day; dry=1 returns the emails without sending.
// No customer names in the email: visits are named by employee, time and job number. No email on an empty day.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { digestEmail, greet, type Pod } from './digest.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND = Deno.env.get('RESEND_API_KEY') || '';
const FROM = Deno.env.get('DIGEST_EMAIL_FROM') || Deno.env.get('HEALTH_EMAIL_FROM') || '';
const CONSOLE = Deno.env.get('CONSOLE_URL') || '';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if ((req.headers.get('Authorization') || '') !== 'Bearer ' + SERVICE) return json({ error: 'not allowed' }, 403);
  const u = new URL(req.url);
  const b = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const dayIn = String(u.searchParams.get('day') || b.day || '');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(dayIn) ? dayIn : null;
  const emailReady = !!(RESEND && FROM);
  const dry = u.searchParams.get('dry') === '1' || b.dry === true || b.dry === 1 || b.dry === '1' || !emailReady;
  if (!emailReady)
    console.log('digest: email is not set up (RESEND_API_KEY and DIGEST_EMAIL_FROM); reporting only, nothing sent');
  const { data, error } = await admin.rpc('digest_data', { p_day: day });
  if (error) return json({ error: error.message }, 500);
  const out: { team: string; to: string[]; subject?: string; sent: boolean; error?: string; skipped?: string }[] = [];
  for (const p of (data || []) as Pod[]) {
    const to = (p.leaders || []).map(l => l.email).filter(Boolean);
    const tz = p.tz || 'America/Phoenix';
    const e = digestEmail(p, CONSOLE, tz);
    if (!e) {
      out.push({ team: p.team, to, sent: false, skipped: 'no finished visits' });
      continue;
    }
    if (dry) {
      out.push({
        team: p.team,
        to,
        subject: e.subject,
        sent: false,
        skipped: emailReady ? 'dry run' : 'email not set up (RESEND_API_KEY, DIGEST_EMAIL_FROM)',
      });
      continue;
    }
    for (const l of p.leaders || []) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM,
          to: [l.email],
          subject: e.subject,
          text: greet(l.name) + '\n\n' + e.text,
          html:
            `<p style="font-family:Arial,Helvetica,sans-serif;font-size:15px">${greet(l.name).replace(/[<>&"']/g, '')}</p>` +
            e.html,
        }),
      });
      out.push({
        team: p.team,
        to: [l.email],
        subject: e.subject,
        sent: r.ok,
        error: r.ok ? undefined : (await r.text()).slice(0, 300),
      });
    }
  }
  return json({ ok: true, day: day || 'yesterday', dry, email: emailReady ? 'on' : 'not set up', emails: out });
});
