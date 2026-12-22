// Whole-Home Coach: daily health report (Supabase Edge Function "health")
// ---------------------------------------------------------------
// POST (Authorization: Bearer <service role key>), daily from .github/workflows/health-report.yml.
// Puts together, per company, the last 24 hours: visits and how many were recorded, recordings by status,
// recordings stuck or failed (7 days), problems the phones reported, and each phone's last check-in
// (app version, model, background recording allowed, updates and audio still waiting or refused).
// Emails it with Resend when RESEND_API_KEY, HEALTH_EMAIL_TO and HEALTH_EMAIL_FROM are set; always returns
// the report as JSON and a plain-text version, so the workflow log shows it too.
// ?hours=48 widens the window. No customer data: names here are employees only.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { reportText, type CompanyHealth } from './report.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND = Deno.env.get('RESEND_API_KEY') || '';
const TO = (Deno.env.get('HEALTH_EMAIL_TO') || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);
const FROM = Deno.env.get('HEALTH_EMAIL_FROM') || '';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if ((req.headers.get('Authorization') || '') !== 'Bearer ' + SERVICE) return json({ error: 'not allowed' }, 403);
  const hours = Math.min(24 * 14, Math.max(1, Number(new URL(req.url).searchParams.get('hours')) || 24));
  const { data, error } = await admin.rpc('health_report', { p_hours: hours });
  if (error) return json({ error: error.message }, 500);
  const companies = (data || []) as CompanyHealth[];
  const { subject, text } = reportText(companies, hours, new Date());
  let emailed = false,
    emailError = '';
  if (RESEND && TO.length && FROM) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: TO, subject, text }),
    });
    emailed = r.ok;
    if (!r.ok) emailError = (await r.text()).slice(0, 300);
  }
  return json({ ok: true, subject, emailed, emailError, text, companies });
});
