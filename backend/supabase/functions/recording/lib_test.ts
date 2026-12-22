import { buildSegments, concatChunks, pickEmployeeSpeaker, sha256Hex, sweepPlan, type SweepRow } from './lib.ts';
const eq = (a: unknown, b: unknown, m: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
};

Deno.test('chunks join in order', () => {
  eq([...concatChunks([new Uint8Array([1, 2]), new Uint8Array([3])])], [1, 2, 3], 'concat');
});
Deno.test('sha256', async () => {
  eq(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha');
});
Deno.test('employee is the one who reads the disclosure', () => {
  const us = [
    { start: 1, end: 2, speaker: 1, transcript: 'Hi, come on in please' },
    {
      start: 3,
      end: 6,
      speaker: 0,
      transcript: 'Thanks. Is it okay if the app records our conversation so my coach can help me?',
    },
    { start: 7, end: 8, speaker: 1, transcript: 'Sure.' },
  ];
  eq(pickEmployeeSpeaker(us), 0, 'disclosure');
  const segs = buildSegments(us, { offsetMs: 30000, employee: 0, engine: 'x' });
  eq(
    segs.map(s => s.speaker),
    ['customer', 'employee', 'customer'],
    'labels'
  );
  eq(segs[0].start_ms, 31000, 'offset');
});
Deno.test('falls back to first real speaker', () => {
  eq(
    pickEmployeeSpeaker([
      { start: 0, end: 1, speaker: 2, transcript: 'Hello' },
      { start: 2, end: 4, speaker: 3, transcript: 'Good morning, I am Dylan' },
    ]),
    3,
    'first'
  );
  eq(pickEmployeeSpeaker([]), null, 'none');
});

// --- background voices ---
import { classifySpeakers, levelAt, levelTimeline, NO_LEVEL } from './lib.ts';

function seg(start: number, end: number, label: string, text: string, confidence = 0.95) {
  return {
    start_ms: start,
    end_ms: end,
    speaker: label === '0' ? 'employee' : 'customer',
    speaker_label: label,
    text,
    confidence,
  };
}
// levels: tech and customer ~ -28 dBFS, TV ~ -50 dBFS
function levelsFor(segs: ReturnType<typeof seg>[], db: Record<string, number>, totalMs: number) {
  const t = new Uint8Array(Math.ceil(totalMs / 100)).fill(70);
  for (const s of segs)
    for (let i = Math.floor(s.start_ms / 100); i <= Math.floor(s.end_ms / 100) && i < t.length; i++)
      t[i] = -db[s.speaker_label];
  return t;
}

Deno.test('TV across the room is marked background, customer kept', () => {
  const segs = [
    seg(0, 4000, '0', "Hi, I'm with the company. Is it okay if I record so my coach can help?"),
    seg(4500, 6000, '1', 'Sure, come on in.'),
    seg(6200, 9000, '2', 'And now the weather for the valley tonight', 0.7),
    seg(9500, 13000, '0', 'Where is the thermostat?'),
    seg(13300, 15000, '1', 'Right down the hall.'),
    seg(20000, 26000, '2', 'Buy one get one free at your local store this weekend only', 0.55),
    seg(30000, 34000, '2', 'Back to you in the studio', 0.6),
  ];
  const lv = levelsFor(segs, { '0': -26, '1': -30, '2': -49 }, 40000);
  const r = classifySpeakers(segs, lv, '0');
  const roles = Object.fromEntries(r.speakers.map(s => [s.label, s.role]));
  if (roles['0'] !== 'employee' || roles['1'] !== 'conversation' || roles['2'] !== 'background')
    throw new Error(JSON.stringify(r.speakers));
  if (r.segments.filter(s => s.relevance === 'background').length !== 3) throw new Error('3 TV lines expected');
  if (r.segments.find(s => s.speaker_label === '2')!.speaker !== 'other') throw new Error('TV speaker not relabeled');
});

Deno.test('a quiet customer who answers the tech is kept', () => {
  const segs = [
    seg(0, 3000, '0', 'Okay if I record this visit?'),
    seg(3200, 4000, '1', 'Yes.', 0.5),
    seg(4500, 8000, '0', 'How long have you had the unit?'),
    seg(8200, 9500, '1', 'About twelve years.', 0.55),
  ];
  const lv = levelsFor(segs, { '0': -24, '1': -45 }, 10000); // far and unclear, but answering
  const r = classifySpeakers(segs, lv, '0');
  if (r.speakers.find(s => s.label === '1')!.role !== 'conversation') throw new Error(JSON.stringify(r.speakers));
});

Deno.test('no loudness data: only a detached and unclear speaker is dropped', () => {
  const segs = [
    seg(0, 3000, '0', 'Okay if I record this visit?'),
    seg(3200, 4000, '1', 'Sure.'),
    seg(10000, 14000, '2', 'la la la la', 0.4),
    seg(20000, 24000, '2', 'oh baby baby', 0.45),
    seg(30000, 34000, '2', 'la la la', 0.4),
  ];
  const r = classifySpeakers(segs, null, '0');
  const roles = Object.fromEntries(r.speakers.map(s => [s.label, s.role]));
  if (roles['1'] !== 'conversation' || roles['2'] !== 'background') throw new Error(JSON.stringify(r.speakers));
});

Deno.test('no employee found: nothing is filtered', () => {
  const segs = [seg(0, 3000, '1', 'hello', 0.3), seg(10000, 12000, '2', 'hi', 0.3)];
  const r = classifySpeakers(segs, null, null);
  if (r.segments.some(s => s.relevance !== 'conversation')) throw new Error('filtered without a tech');
});

Deno.test('level timeline joins chunks', () => {
  const t = levelTimeline([
    { start_ms: 0, levels: new Uint8Array([30, 31, 32]) },
    { start_ms: 300, levels: new Uint8Array([60, 61]) },
  ])!;
  if (t.length !== 5 || t[3] !== 60) throw new Error(String([...t]));
  if (levelAt(t, 0, 200) !== -30) throw new Error('levelAt ' + levelAt(t, 0, 200));
  if (levelTimeline([{ start_ms: 0, levels: null }]) !== null) throw new Error('null expected');
  if (NO_LEVEL !== 255) throw new Error('NO_LEVEL');
});

Deno.test('sweep: stuck, failed, complete, abandoned and missing recordings', () => {
  const now = Date.parse('2026-12-20T18:00:00Z');
  const ago = (min: number) => new Date(now - min * 60000).toISOString();
  const row = (id: string, o: Partial<SweepRow>): SweepRow => ({
    id,
    status: 'uploading',
    status_at: ago(1),
    started_at: ago(60),
    last_chunk_at: ago(1),
    chunks_expected: null,
    chunks_received: 0,
    attempts: 0,
    error: null,
    ...o,
  });
  const plan = sweepPlan(
    [
      row('stuck', { status: 'processing', status_at: ago(25), attempts: 1 }),
      row('busy', { status: 'processing', status_at: ago(5), attempts: 1 }),
      row('gave-up', { status: 'processing', status_at: ago(60), attempts: 3 }),
      row('failed', { status: 'failed', status_at: ago(15), attempts: 1, error: 'transcription 503' }),
      row('no-audio', { status: 'failed', status_at: ago(15), attempts: 0, error: 'No audio was recorded' }),
      row('complete', { chunks_expected: 4, chunks_received: 4 }),
      row('missing', { chunks_expected: 10, chunks_received: 7, last_chunk_at: ago(180), started_at: ago(240) }),
      row('missing-recent', { chunks_expected: 10, chunks_received: 7, last_chunk_at: ago(10) }),
      row('abandoned', {
        status: 'recording',
        chunks_received: 50,
        last_chunk_at: ago(7 * 60),
        started_at: ago(9 * 60),
      }),
      row('empty', { status: 'recording', chunks_received: 0, last_chunk_at: null, started_at: ago(8 * 60) }),
      row('live', { status: 'recording', chunks_received: 40, last_chunk_at: ago(1), started_at: ago(80) }),
    ],
    now
  );
  const by = Object.fromEntries(plan.map(a => [a.id, a.do]));
  eq(
    by,
    {
      stuck: 'finalize',
      failed: 'finalize',
      complete: 'finalize',
      missing: 'waiting',
      abandoned: 'close',
      empty: 'no_audio',
    },
    'plan'
  );
});
