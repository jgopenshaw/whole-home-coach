/* Whole-Home Coach field app: sound check and phone placement (built-in microphone first)
   ---------------------------------------------------------------------------------
   The phone's own microphone hears the whole room, TV included. What helps most:
     1. where the phone is (close to the conversation, mic end uncovered),
     2. the phone's voice processing (noise filter, on by default: Settings),
     3. the server marking distant voices as background after the visit.
   This file does 1: tips, and a sound check over the first 20 seconds of every recording
   that says if voices are too faint or the background is too loud, while it can still be fixed.
   Numbers are dBFS from the recorder (0 = loudest possible). The thresholds are starting
   points to tune with the first real visits. */
const SoundCheck = (() => {
  const T = { windowMs: 20000, minFrames: 16, faintDb: -42, noisyFloorDb: -40, minGapDb: 12 };
  let frames = [],
    t0 = 0,
    done = false,
    onResult = null;

  const TIPS = [
    [
      'Shirt pocket, upside down',
      'Put the phone in your shirt pocket with the charging port facing up, out of the pocket. That is where the main microphone is.',
    ],
    [
      'Or face up on the table',
      'At the kitchen table, lay it face up between you and the customer, not under papers or a clipboard.',
    ],
    [
      'Not in a back pocket or a case pouch',
      'Fabric and your body block the microphone. The customer will be too quiet to use.',
    ],
    [
      'Away from the TV',
      'If a TV or radio is on, sit or stand with it behind the phone, or ask politely if it can be turned down while you go over options.',
    ],
  ];

  function pct(xs, p) {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
  }

  function judge(fs) {
    const dbs = fs.map(f => f.db);
    const floor = pct(dbs, 0.1),
      speech = pct(dbs, 0.9),
      gap = speech - floor;
    let status = 'good',
      text = 'Sound check: good. Voices are clear over the background.';
    if (speech < T.faintDb) {
      status = 'faint';
      text =
        'Voices are faint on this phone. Move it closer: shirt pocket with the charging port up, or face up on the table between you and the customer.';
    } else if (floor > T.noisyFloorDb || gap < T.minGapDb) {
      status = 'noisy';
      text =
        'Lots of background sound (TV, radio, fan or music). If you can, ask to turn it down or move away from it, and keep the phone close to you and the customer.';
    }
    return { status, text, floor: Math.round(floor), speech: Math.round(speech), gap: Math.round(gap) };
  }

  /** Start listening to recorder levels for one check. cb({status, text, floor, speech, gap}). */
  function begin(cb) {
    frames = [];
    t0 = Date.now();
    done = false;
    onResult = cb;
  }
  function level(e) {
    if (done || !onResult || typeof e.db !== 'number') return;
    frames.push(e);
    if (Date.now() - t0 >= T.windowMs && frames.length >= T.minFrames) {
      done = true;
      const r = judge(frames);
      r.input = e.input;
      r.external = e.external;
      r.filter = e.filter;
      onResult(r);
    }
  }
  function reset() {
    done = true;
    onResult = null;
    frames = [];
  }
  if (window.Rec && Rec.onLevel) Rec.onLevel(level);

  function tipsHTML() {
    return `<ul class="tips">${TIPS.map(([h, b]) => `<li><b>${h}.</b> ${b}</li>`).join('')}</ul>`;
  }

  /** Settings card: noise filter switch, which mic, placement tips */
  function cardHTML(micName) {
    const on = !window.Rec || Rec.filterOn();
    return `<div class="card set" id="soundCard">
      <h3>Microphone and background noise</h3>
      <div class="tip">Whole-Home Coach records with ${micName ? '<b>' + esc(micName) + '</b>' : "the phone's built-in microphone"}. A clip-on mic that plugs into the phone (USB-C or Lightning) is used automatically when connected, but it is not needed.</div>
      <label class="toggle"><input type="checkbox" id="noiseFilter" ${on ? 'checked' : ''}> <span><b>Noise filter</b><small>Uses the phone's voice processing to lower fans, AC units and hum and to even out near and far voices. Leave it on unless your leader asks you to turn it off. Takes effect at the next recording.</small></span></label>
      <h4 style="margin:14px 0 6px">Where to keep the phone</h4>
      ${tipsHTML()}
      <div class="tip">At the start of every recording the app checks the sound for 20 seconds and tells you if voices are too faint or the background is too loud. After the visit, voices far from the phone (a TV, people in another room) are marked as background and left out of coaching.</div>
    </div>`;
  }

  return { begin, level, reset, judge, tipsHTML, cardHTML, T, TIPS };
})();
window.SoundCheck = SoundCheck;
