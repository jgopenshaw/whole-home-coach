// Pure helpers for the recording function (unit tested in lib_test.ts).

export async function sha256Hex(v: string | Uint8Array): Promise<string> {
  const data = typeof v === 'string' ? new TextEncoder().encode(v) : v;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** ADTS (and continuous WebM) chunks join byte for byte. */
export function concatChunks(parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export interface Utterance {
  start: number;
  end: number;
  speaker?: number;
  transcript: string;
  confidence?: number;
  words?: { word: string; punctuated_word?: string; start: number; end: number; confidence?: number }[];
}

/**
 * Which engine speaker is the employee? The employee opens the conversation and reads the
 * recording disclosure, so: the speaker who says the disclosure words ("record", "coach",
 * "consent", "okay if") in the first 3 minutes; otherwise whoever speaks first with 3+ words.
 * The AI team can correct speaker labels later (update transcript_segments.speaker).
 */
export function pickEmployeeSpeaker(us: Utterance[]): number | null {
  const early = us.filter(u => u.start < 180 && typeof u.speaker === 'number');
  const disc = early.find(u =>
    /\b(record(ing|ed)?|consent|coach(ing)?|okay if|ok if|all right if)\b/i.test(u.transcript)
  );
  if (disc) return disc.speaker!;
  const first = early.find(u => u.transcript.trim().split(/\s+/).length >= 3);
  return first ? first.speaker! : null;
}

export function buildSegments(us: Utterance[], o: { offsetMs: number; employee: number | null; engine: string }) {
  return us
    .filter(u => u.transcript && u.transcript.trim())
    .map(u => ({
      start_ms: Math.round(u.start * 1000) + o.offsetMs,
      end_ms: Math.round(u.end * 1000) + o.offsetMs,
      speaker:
        o.employee == null || typeof u.speaker !== 'number'
          ? 'unknown'
          : u.speaker === o.employee
            ? 'employee'
            : 'customer',
      speaker_label: typeof u.speaker === 'number' ? String(u.speaker) : null,
      text: u.transcript.trim(),
      confidence: u.confidence ?? null,
      words: (u.words || []).map(w => ({
        w: w.punctuated_word || w.word,
        s: Math.round(w.start * 1000) + o.offsetMs,
        e: Math.round(w.end * 1000) + o.offsetMs,
        c: w.confidence,
      })),
      engine: o.engine,
    }));
}

// ---------------------------------------------------------------------
// Background voices (TV, radio, music, people in another room)
// ---------------------------------------------------------------------
// The phone saves loudness per 100 ms (one byte = dB below full scale, 0..100; 255 = no data).
// A TV across the room is much quieter on the phone than the tech and the customer, it rarely
// answers the tech, and the engine is less sure of its words. A speaker with two of those three
// signs is marked background: the lines stay in the database (and the raw audio is untouched),
// but they are hidden in the console and left out of AI training and coaching inputs.

export const NO_LEVEL = 255;

/** Joins per-chunk level bytes into one timeline (index = 100 ms tick from the recording start). */
export function levelTimeline(chunks: { start_ms: number | null; levels: Uint8Array | null }[]): Uint8Array | null {
  const have = chunks.filter(c => c.levels && c.levels.length && c.start_ms != null);
  if (!have.length) return null;
  const end = Math.max(...have.map(c => Math.floor(c.start_ms! / 100) + c.levels!.length));
  const t = new Uint8Array(end).fill(NO_LEVEL);
  for (const c of have) t.set(c.levels!, Math.floor(c.start_ms! / 100));
  return t;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Loudness of a stretch of audio in dBFS (negative; louder = closer to 0), or null without data. */
export function levelAt(t: Uint8Array | null, startMs: number, endMs: number): number | null {
  if (!t) return null;
  const vals: number[] = [];
  for (let i = Math.floor(startMs / 100); i <= Math.floor(endMs / 100) && i < t.length; i++)
    if (t[i] !== NO_LEVEL) vals.push(-t[i]);
  // speech is the loud part of the stretch: take the upper half so pauses between words don't drag it down
  if (!vals.length) return null;
  vals.sort((a, b) => b - a);
  return median(vals.slice(0, Math.max(1, Math.ceil(vals.length / 2))));
}

export interface Seg {
  start_ms: number;
  end_ms: number;
  speaker: string;
  speaker_label: string | null;
  text: string;
  confidence: number | null;
  relevance?: string;
  relevance_by?: string | null;
  level_db?: number | null;
}
export interface SpeakerStat {
  label: string;
  role: 'employee' | 'conversation' | 'background';
  lines: number;
  words: number;
  seconds: number;
  level_db: number | null;
  level_gap_db: number | null;
  answers_tech: number;
  confidence: number | null;
  signs: string[];
}

// farDb: this much quieter than the tech; answersMin: share of lines right before/after the tech;
// keepAnswers: a voice that answers the tech this often is always kept, however quiet or unclear.
export const FILTER = { farDb: 14, answersMin: 0.4, keepAnswers: 0.5, confMin: 0.6, gapMs: 4000 };

export type Labelled<T> = T & { relevance: string; relevance_by: string | null; level_db: number | null };

export function classifySpeakers<T extends Seg>(
  segs: T[],
  levels: Uint8Array | null,
  employeeLabel: string | null
): { segments: Labelled<T>[]; speakers: SpeakerStat[] } {
  const out: Labelled<T>[] = segs.map(s => ({
    ...s,
    level_db: levelAt(levels, s.start_ms, s.end_ms),
    relevance: 'conversation',
    relevance_by: null,
  }));
  const order = [...out].sort((a, b) => a.start_ms - b.start_ms);
  const by = new Map<string, typeof out>();
  for (const s of out)
    if (s.speaker_label != null) {
      const l = by.get(s.speaker_label) || [];
      l.push(s);
      by.set(s.speaker_label, l);
    }

  const empSegs = employeeLabel != null ? by.get(employeeLabel) || [] : [];
  const empLevel = median(empSegs.map(s => s.level_db).filter((x): x is number => x != null));
  const stats: SpeakerStat[] = [];

  for (const [label, list] of by) {
    const words = list.reduce((a, s) => a + s.text.split(/\s+/).filter(Boolean).length, 0);
    const level = median(list.map(s => s.level_db).filter((x): x is number => x != null));
    const confs = list.map(s => s.confidence).filter((x): x is number => x != null);
    const conf = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
    // how often this speaker talks right after or right before the tech
    let answers = 0;
    for (const s of list) {
      const i = order.indexOf(s);
      const prev = order[i - 1],
        next = order[i + 1];
      const near = (o?: Seg) =>
        o &&
        o.speaker_label === employeeLabel &&
        Math.abs(o === prev ? s.start_ms - o.end_ms : o.start_ms - s.end_ms) <= FILTER.gapMs;
      if (near(prev) || near(next)) answers++;
    }
    const answersTech = list.length ? answers / list.length : 0;
    const stat: SpeakerStat = {
      label,
      role: label === employeeLabel ? 'employee' : 'conversation',
      lines: list.length,
      words,
      seconds: Math.round(list.reduce((a, s) => a + (s.end_ms - s.start_ms), 0) / 1000),
      level_db: level,
      level_gap_db: level != null && empLevel != null ? Math.round((empLevel - level) * 10) / 10 : null,
      answers_tech: Math.round(answersTech * 100) / 100,
      confidence: conf == null ? null : Math.round(conf * 100) / 100,
      signs: [],
    };
    if (employeeLabel != null && label !== employeeLabel) {
      if (stat.level_gap_db != null && stat.level_gap_db >= FILTER.farDb) stat.signs.push('far from the phone');
      if (list.length >= 2 && answersTech < FILTER.answersMin) stat.signs.push('not talking with the tech');
      if (conf != null && conf < FILTER.confMin) stat.signs.push('unclear speech');
      const noLevels = stat.level_gap_db == null;
      const answering = answersTech >= FILTER.keepAnswers;
      if (
        !answering &&
        (stat.signs.length >= 2 || (noLevels && answers === 0 && list.length >= 3 && stat.signs.length >= 1))
      ) {
        stat.role = 'background';
        for (const s of list) {
          s.relevance = 'background';
          s.relevance_by = 'speaker_filter';
          s.speaker = 'other';
        }
      }
    }
    stats.push(stat);
  }
  return { segments: out, speakers: stats.sort((a, b) => b.words - a.words) };
}

/** bytea from PostgREST comes back as "\x0a1b..." */
export function byteaToBytes(v: unknown): Uint8Array | null {
  if (typeof v !== 'string' || !v.startsWith('\\x') || v.length < 4) return null;
  const h = v.slice(2),
    out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}
export function bytesToBytea(b: Uint8Array): string {
  return '\\x' + [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}
export function base64ToBytes(s: string): Uint8Array | null {
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

// ---------- sweep: what to do with recordings that are not finished ----------
export type SweepRow = {
  id: string;
  status: string;
  status_at: string;
  started_at: string;
  last_chunk_at: string | null;
  chunks_expected: number | null;
  chunks_received: number;
  attempts: number;
  error: string | null;
};
export type SweepAction =
  | { id: string; do: 'finalize'; force: boolean; why: string }
  | { id: string; do: 'close'; why: string } // the phone never sent "finish": transcribe what arrived
  | { id: string; do: 'no_audio'; why: string } // opened, nothing ever arrived
  | { id: string; do: 'waiting'; why: string }; // pieces still missing: report, keep waiting

export const SWEEP = {
  stuckProcessingMin: 20,
  retryFailedMin: 10,
  maxAttempts: 3,
  abandonedHours: 6,
  missingReportHours: 2,
};

/** Decide, for each unfinished recording, whether to retry, close or report it. Pure: tested in lib_test.ts. */
export function sweepPlan(rows: SweepRow[], now = Date.now()): SweepAction[] {
  const min = (t: string | null) => (t ? (now - Date.parse(t)) / 60000 : Infinity);
  const out: SweepAction[] = [];
  for (const r of rows) {
    const age = min(r.status_at);
    const quiet = Math.min(min(r.last_chunk_at), min(r.started_at)); // minutes since the phone last sent anything
    const tries = r.attempts || 0;
    if (r.status === 'processing' && age >= SWEEP.stuckProcessingMin) {
      if (tries < SWEEP.maxAttempts)
        out.push({ id: r.id, do: 'finalize', force: true, why: `stuck transcribing for ${Math.round(age)} min` });
      continue;
    }
    if (
      r.status === 'failed' &&
      tries > 0 &&
      tries < SWEEP.maxAttempts &&
      age >= SWEEP.retryFailedMin &&
      !/^No audio/.test(r.error || '')
    ) {
      out.push({ id: r.id, do: 'finalize', force: true, why: 'retry after failure: ' + (r.error || '').slice(0, 80) });
      continue;
    }
    if (r.status === 'uploading' && r.chunks_expected != null) {
      if (r.chunks_received >= r.chunks_expected && r.chunks_expected > 0)
        out.push({ id: r.id, do: 'finalize', force: false, why: 'all pieces in, never transcribed' });
      else if (quiet >= SWEEP.missingReportHours * 60)
        out.push({
          id: r.id,
          do: 'waiting',
          why: `${r.chunks_expected - r.chunks_received} of ${r.chunks_expected} pieces still on the phone`,
        });
      continue;
    }
    if (r.status === 'recording' && quiet >= SWEEP.abandonedHours * 60) {
      out.push(
        r.chunks_received > 0
          ? {
              id: r.id,
              do: 'close',
              why: `no word from the phone for ${Math.round(quiet / 60)} h: transcribing the ${r.chunks_received} pieces that arrived`,
            }
          : { id: r.id, do: 'no_audio', why: 'recording opened but no audio ever arrived' }
      );
    }
  }
  return out;
}
