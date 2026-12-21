import { reportText, type CompanyHealth } from './report.ts';

Deno.test('health report: problems, phone errors and phones that need a look', () => {
  const now = new Date('2026-12-20T14:00:00Z');
  const ago = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  const c: CompanyHealth = {
    company: 'Pilot Co',
    visits: 9,
    visits_recorded: 8,
    recordings: { transcribed: 7, failed: 1 },
    problems: [
      { who: 'Tech A', started: ago(5), status: 'failed', since: ago(4), pieces: '60/60', error: 'transcription 503' },
    ],
    phone_errors: [
      {
        who: 'Tech B',
        kind: 'recording_stopped',
        n: 2,
        last: ago(3),
        example: 'The phone closed Whole-Home Coach while it was recording',
      },
    ],
    phones: [
      {
        who: 'Tech A',
        role: 'tech',
        last_seen: ago(1),
        app: '0.6.2',
        model: 'Pixel 8',
        background_ok: true,
        waiting: 0,
        refused: 0,
        audio_waiting: 0,
        audio_refused: 0,
      },
      {
        who: 'Tech B',
        role: 'tech',
        last_seen: ago(2),
        app: '0.6.1',
        model: 'samsung SM-A156U',
        background_ok: false,
        waiting: 0,
        refused: 0,
        audio_waiting: 4,
        audio_refused: 0,
      },
      {
        who: 'Tech C',
        role: 'tech',
        last_seen: null,
        app: null,
        model: null,
        background_ok: null,
        waiting: null,
        refused: null,
        audio_waiting: null,
        audio_refused: null,
      },
    ],
  };
  const r = reportText([c], 24, now);
  for (const want of [
    '9 visits, 8 recorded',
    'Tech A, started 5 h ago: failed',
    '2 x recording_stopped',
    'Tech B: background recording not allowed',
    'Tech B: 0 updates and 4 audio pieces waiting',
    'Tech C: has never opened the app',
    'App versions in use: 0.6.2, 0.6.1',
  ]) {
    if (!r.text.includes(want)) throw new Error('missing: ' + want + '\n' + r.text);
  }
  if (r.subject !== 'Whole-Home Coach health: 3 items need a look') throw new Error(r.subject);
  const quiet = reportText([{ ...c, problems: [], phone_errors: [], phones: [c.phones[0]] }], 24, now);
  if (quiet.subject !== 'Whole-Home Coach health: all good') throw new Error(quiet.subject);
});
