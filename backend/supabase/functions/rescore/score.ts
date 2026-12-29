// Whole-Home Coach: score a visit again from its full recording (upgrade 12).
// Pure: rescore_input() rows in, the rows to save out. The rules come from rules.gen.ts, generated from the
// apps' shared files, so the server scores exactly as the phone and the console do. Tested in score_test.ts.
import {
  compliance,
  evalTriggers,
  fmtAt,
  isDoneVal,
  prioritiesFrom,
  qeApplyLibrary,
  qeDiscoveryScore,
  qeVisitOf,
  qeWrittenOk,
  qeWrittenTopic,
  salesScore,
  scoreTier,
  stepAt,
  talkTime,
  techVisitScore,
} from './rules.gen.ts';

// deno-lint-ignore no-explicit-any
type Any = any;
export type Line = {
  ms: number;
  end: number | null;
  rid: string | null;
  at: string;
  role: string;
  label: string | null;
  text: string;
  tone: string | null;
  level_db: number | null;
  relevance: string;
  sid: string | null;
  sp: string;
  seg_id: number | null;
};
const SOURCE_RANK: Record<string, number> = { server_final: 0, manual: 1, server_live: 2, device_live: 3 };
const ms = (a: string | null | undefined, from: number) => (a ? Math.max(0, Date.parse(a) - from) : 0);

/** The visit's transcript as one timeline, from the start of the visit.
 *  Per recording, the best source wins (full transcript, then a leader's, then live text): a visit with two
 *  recordings uses each one's best. Recording times are shifted by when that recording started. */
export function buildLines(inp: Any): Line[] {
  const t0 = Date.parse(inp.interaction?.started_at || '') || Date.parse(inp.recordings?.[0]?.started_at || '') || 0;
  const recStart = new Map<string, number>();
  for (const r of inp.recordings || []) recStart.set(r.id, t0 ? ms(r.started_at, t0) : 0);
  const groups = new Map<string, Any[]>();
  for (const s of inp.segments || []) {
    const k = s.recording_id || 'visit';
    (groups.get(k) || groups.set(k, []).get(k)!).push(s);
  }
  const sales = inp.interaction?.track === 'sales';
  const timeline = (inp.steps || []).map((e: Any) => ({ sid: e.step_id, ms: t0 ? ms(e.at, t0) : 0 }));
  const out: Line[] = [];
  for (const [k, segs] of groups) {
    const best = Math.min(...segs.map(s => SOURCE_RANK[s.source] ?? 9));
    const use = segs.filter(s => (SOURCE_RANK[s.source] ?? 9) === best);
    // device live text is already timed from the visit start; recording sources from the recording start
    const off = k === 'visit' || use[0]?.source === 'device_live' ? 0 : (recStart.get(k) ?? 0);
    for (const s of use) {
      const at = s.start_ms + off;
      const role = ['employee', 'customer', 'other'].includes(s.speaker) ? s.speaker : 'unknown';
      out.push({
        ms: at,
        end: s.end_ms != null ? s.end_ms + off : null,
        rid: k === 'visit' ? null : k,
        at: fmtAt(at),
        role,
        label: s.speaker_label ?? null,
        text: String(s.text || ''),
        tone: s.tone || null,
        level_db: s.level_db ?? null,
        relevance: s.relevance || 'conversation',
        sid: stepAt(at, timeline),
        sp: role === 'employee' ? (sales ? 'R' : 'T') : role === 'customer' ? 'H' : role === 'unknown' ? 'M' : 'X',
        seg_id: s.id ?? null,
      });
    }
  }
  // a line from a recording that has no full transcript yet stays in, in time order with the rest
  return out.sort((a, b) => a.ms - b.ms);
}

/** The phone's answers: its full visit record, with checklist rows filling anything missing. */
export function buildData(inp: Any): Record<string, Any> {
  const d: Record<string, Any> = { ...((inp.field_data && inp.field_data.data) || {}) };
  for (const c of inp.checklist || []) if (d[c.item_id] === undefined && c.value != null) d[c.item_id] = c.value;
  return d;
}

function options(inp: Any) {
  return (inp.options || []).map((o: Any) => ({
    title: o.title,
    price: o.price,
    chosen: !!o.chosen,
    monthly:
      (o.items && (o.items.monthly || (Array.isArray(o.items) && o.items.some((x: Any) => x && x.monthly)))) || null,
  }));
}
/** Moments point at a time in the call; they never carry words (scores must not hold customer words). */
function moment(m: Any, lines: Line[]) {
  if (!m) return null;
  if (m.ms != null) return { ms: m.ms, rid: m.rid ?? null, at: m.at || fmtAt(m.ms) };
  const l = m.at ? lines.find(x => x.at === m.at) : null; // the sales scorecard gives 'mm:ss'
  return l ? { ms: l.ms, rid: l.rid, at: l.at } : m.at ? { ms: null, rid: null, at: m.at } : null;
}

export type Scored = { scores: Any[]; priorities: Any[]; uses: Any[]; written: Any[]; summary: Any };

/** Scores one visit from rescore_input() rows. */
export function scoreVisit(inp: Any): Scored {
  const it = inp.interaction || {};
  const track = it.track || 'tech';
  const proc = inp.process || null;
  const data = buildData(inp);
  const lines = buildLines(inp);
  const conv = lines.filter(l => l.relevance === 'conversation' && l.role !== 'other');
  const steps = (proc?.steps || []).filter((s: Any) => !s.cond || !s.cond.length || s.cond.includes(data.f_systype));
  const tx = conv.map(l => ({ at: l.at, sp: l.sp, text: l.text, si: l.sid, ms: l.ms }));
  const fired: Any[] = proc ? evalTriggers(proc, { tx, data, screen: 'sync', order: steps.map((s: Any) => s.id) }) : [];
  const fireList = fired.map((f: Any) => ({
    key: f.key,
    tid: f.t.id,
    sid: f.s.id,
    label: f.t.label,
    at: f.at || '',
    quote: '',
    ratio: f.ratio,
  }));
  const scores: Any[] = [];
  const prio: Any[] = prioritiesFrom(conv);
  const talk: Any = talkTime(conv);

  if (track === 'tech' && proc) {
    const sc: Any = techVisitScore({ proc, data, lines: conv, options: options(inp), outcome: it.outcome });
    scores.push({
      scorecard: 'tech_visit',
      total: sc.total,
      max: 100,
      tier: sc.tier,
      strengths: sc.strengths,
      improvements: sc.improvements,
      items: { lines: sc.lines, missed: sc.missed, talk, labeled: sc.labeled },
    });
  }
  if (track === 'sales') {
    const sc: Any = salesScore({ tx, data, leadDiscount: inp.discount || 0 }, fireList, null);
    const cats = sc.cats.map((c: Any) => ({
      key: c.key,
      name: c.name,
      max: c.max,
      pts: c.pts,
      items: c.items.map((i: Any) => ({
        id: i.id,
        label: i.label,
        max: i.max,
        pts: i.pts,
        why: i.why,
        moment: moment(i.moment, conv),
      })),
    }));
    const all = cats.flatMap((c: Any) => c.items);
    scores.push({
      scorecard: 'sales_100',
      total: sc.total,
      max: 100,
      tier: sc.tier.name,
      strengths: all
        .filter((i: Any) => i.pts === i.max)
        .sort((a: Any, b: Any) => b.max - a.max)
        .slice(0, 3)
        .map((i: Any) => i.label + '.'),
      improvements: all
        .filter((i: Any) => i.pts < i.max)
        .sort((a: Any, b: Any) => a.pts / a.max - b.pts / b.max || b.max - a.max)
        .slice(0, 3)
        .map((i: Any) => i.label + ': ' + i.why),
      items: { cats, talk },
    });
  }
  if (proc) {
    const c: Any = compliance(proc, data, fireList);
    scores.push({
      scorecard: 'compliance',
      total: c.pct,
      max: 100,
      tier: c.pct >= 100 ? 'Compliant' : c.pct >= 85 ? 'Nearly' : 'Not compliant',
      items: {
        req: c.req,
        done: c.done,
        critical: c.critItems,
        alerts: c.critTrig.map((f: Any) => f.label),
        missed: c.per
          .filter((x: Any) => x.req > x.done)
          .map((x: Any) => ({
            sid: x.s.id,
            step: x.s.title,
            items: x.s.fields.filter((f: Any) => f.required && !isDoneVal(data[f.id])).map((f: Any) => f.label),
          })),
      },
    });
  }
  // discovery (upgrade 32): the questions asked, replayed through the Question Engine. No customer words are kept.
  // The company's own questions count under their ids; the rules are shared between requests, so set them every time.
  let uses: Any[] = [];
  qeApplyLibrary(inp.library || {});
  if (track === 'tech' || track === 'sales') {
    const d: Any = discovery(inp, conv, track, data);
    if (d) {
      scores.push(d.row);
      uses = d.uses;
    }
  }
  if (talk.labeled)
    scores.push({ scorecard: 'talk_time', total: talk.employee_pct, max: 100, tier: null, items: talk });

  const priorities = prio.slice(0, 8).map((p: Any, i: number) => ({
    topic: p.key,
    weight: +p.score.toFixed(2),
    rank: i + 1,
    evidence: p.quotes.map((q: Any) => ({ ms: q.ms, rid: q.rid, at: q.at, text: q.text, loud: q.loud })),
  }));
  const main =
    scores.find(s => s.scorecard === 'tech_visit' || s.scorecard === 'sales_100') ||
    scores.find(s => s.scorecard === 'compliance');
  return {
    scores,
    priorities,
    uses,
    written: writtenQuestions(inp, lines),
    summary: {
      track,
      lines: conv.length,
      all_lines: lines.length,
      total: main ? main.total : null,
      tier: main ? main.tier : null,
      has_process: !!proc,
      fired: fireList.length,
    },
  };
}
/** The clean copies of the AI questions the rep asked (field_data.written), checked again here: a phone could be out of
 *  date, or send anything. Each must use everyday words only and repeat nothing the homeowner said. */
export function writtenQuestions(inp: Any, lines: Line[]): Any[] {
  const sent = Array.isArray(inp.field_data?.written) ? inp.field_data.written.slice(0, 12) : [];
  const words = (t: string) =>
    t
      .toLowerCase()
      .replace(/’/g, "'")
      .match(/[a-z']+/g) || [];
  // live speech from the phone doesn't say who spoke: a line with most of the question's words is the rep asking it
  const asking = (l: Line, own: string[]) => {
    const said = new Set(words(l.text));
    return l.role === 'unknown' && own.filter(w => said.has(w)).length >= own.length * 0.75;
  };
  const heard = (text: string) => {
    const own = words(text.replace(/\{\{\w+\}\}/g, ' '));
    return lines.filter(l => l.role !== 'employee' && !asking(l, own)).map(l => l.text);
  };
  return sent
    .map((w: Any) => ({
      text: String(w?.text || '').trim(),
      stage: w?.stage,
      rung: w?.rung ?? null,
      opened: w?.opened === true,
    }))
    .filter((w: Any) => (w.stage === 'ladder' || w.rung === null) && qeWrittenOk(w, heard(w.text)).ok)
    .map((w: Any) => ({ ...w, topic: qeWrittenTopic(w) }));
}
/** The discovery score row for a visit and its question uses (the learning loop), or null when the employee asked no questions. */
export function discovery(inp: Any, conv: Line[], track: string, data: Record<string, Any>): Any {
  const lines = conv
    .filter(l => l.sp === 'R' || l.sp === 'T' || l.sp === 'H')
    .map(l => ({ sp: l.sp, text: l.text, at: l.at, ms: l.ms }));
  if (!lines.some(l => l.sp !== 'H' && /\?/.test(l.text))) return null;
  const started = Date.parse(inp.interaction?.started_at || '');
  const buyer = data.f_bstyle || inp.field_data?.qe?.buyer || null;
  const d: Any = qeDiscoveryScore(lines, {
    track,
    buyer,
    month: started ? new Date(started).getUTCMonth() + 1 : null,
    visit: qeVisitOf(data), // The Whole-Home Visit: their reason, and the areas they agreed to talk about
  });
  const pt = (x: Any) => (x ? { ms: x.ms, at: x.at, rid: conv.find(l => l.ms === x.ms)?.rid ?? null } : null);
  const row = {
    scorecard: 'discovery',
    total: d.total,
    max: 100,
    tier: d.tier,
    strengths: d.parts.filter((p: Any) => p.pts === p.max).map((p: Any) => p.label + '.'),
    improvements: d.parts
      .filter((p: Any) => p.pts < p.max)
      .sort((a: Any, b: Any) => a.pts / a.max - b.pts / b.max)
      .slice(0, 3)
      .map((p: Any) => p.label + ': ' + p.why),
    items: {
      parts: d.parts,
      questions: d.questions,
      open: d.open,
      buyer: d.buyer,
      habits: d.habits,
      must: d.must,
      doors: d.doors,
      followed: d.followed,
      priority: d.priority,
      summarized: d.summarized,
      // the employee's own question (their words, not the customer's) and when they asked it
      best: d.best ? { text: d.best.text, rung: d.best.rung, topic: d.best.topic, moment: pt(d.best) } : null,
      // up to two of the employee's own weak questions, for their next Prepare step (never in the learning store)
      weak: d.weak.map((w: Any) => ({ kind: w.kind, text: w.text, topic: w.topic, better: w.better, moment: pt(w) })),
      // a moment and a topic only: the question the engine would have asked has any quote replaced
      missed: d.missed.map((m: Any) => ({ topic: m.topic, signals: m.signals, ask: m.ask, moment: pt(m) })),
    },
  };
  // the learning loop (upgrade 33): library question ids and what each answer opened; no words
  const uses = (d.uses || [])
    .filter((u: Any) => /^[a-z0-9_.-]{1,60}$/.test(u.id))
    .map((u: Any) => ({
      question_id: u.id,
      track,
      buyer: d.buyer || 'neutral',
      answered: !!u.answered,
      opened: u.doors > 0,
      doors: Math.min(20, u.doors || 0),
      real_answer: !!u.real,
      open_question: !!u.ok,
    }));
  return { row, uses };
}
export { scoreTier };
