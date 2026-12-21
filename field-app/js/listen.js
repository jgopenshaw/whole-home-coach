/* =========================================================
   Whole-Home Coach on-device listening (field app only)
   ---------------------------------------------------------
   Free speech to text that runs on the phone itself:
   microphone -> 16 kHz audio -> voice detection cuts the
   conversation into phrases -> the Moonshine model turns each
   phrase into text in a background worker (js/asr-worker.js).
   Also measures how loud and how high each phrase was, so the
   priority ranking can weigh emphasis, not only repetition.
   No server, no fees, works offline once the model is cached.
   Limits: no speaker labels (the AI coach can infer who spoke
   from context later), English only, and the phone must keep
   the screen on (a screen lock stops every web app's mic).
   ========================================================= */
const Listen = (() => {
  const RATE = 16000,
    FRAME = 480; // 30 ms frames
  const MODELS = { base: 'onnx-community/moonshine-base-ONNX', tiny: 'onnx-community/moonshine-tiny-ONNX' };
  const MB = { base: 63, tiny: 30 };
  const KEY_MODEL = 'whcoach_asr_model',
    KEY_READY = 'whcoach_asr_ready',
    KEY_CRUMB = 'whcoach_asr_loading';
  const st = Services.store;

  let worker = null,
    workerModel = null,
    readyP = null;
  let ctx = null,
    stream = null,
    src = null,
    node = null,
    sink = null;
  let on = false,
    cbLine = null,
    cbState = null,
    hiddenAt = 0;
  let external = false; // native app: audio comes from the native recorder (pushPcm), not from getUserMedia
  // voice detection state
  let carry = new Float32Array(0),
    pos = 0,
    floor = -60,
    inSpeech = false,
    speechRun = 0,
    silence = 0;
  let seg = [],
    segFrames = [],
    pre = [];
  // recognition queue
  let busy = false,
    queue = [],
    nextId = 1,
    pending = {},
    rtf = [];
  const hist = { loud: [], pitch: [] };

  function modelKey() {
    return st.get(KEY_MODEL, 'base');
  }
  function setModel(k) {
    st.set(KEY_MODEL, MODELS[k] ? k : 'base');
  }
  function supported() {
    return !!(
      window.Worker &&
      window.WebAssembly &&
      (window.AudioContext || window.webkitAudioContext) &&
      navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia
    );
  }
  /** True if the model was loading when the app last closed unexpectedly (likely out of memory). */
  function crashedBefore() {
    return !!st.get(KEY_CRUMB, false);
  }
  function clearCrash() {
    try {
      localStorage.removeItem(KEY_CRUMB);
    } catch (e) {}
  }
  function info() {
    return {
      model: modelKey(),
      mb: MB[modelKey()],
      ready: st.get(KEY_READY, null),
      crashed: crashedBefore(),
      supported: supported(),
    };
  }

  /* ---------- model ---------- */
  function load(onProgress) {
    const k = modelKey();
    if (readyP && workerModel === k) return readyP;
    if (worker) {
      worker.terminate();
      worker = null;
    }
    workerModel = k;
    st.set(KEY_CRUMB, true);
    readyP = new Promise((resolve, reject) => {
      try {
        worker = new Worker('js/asr-worker.js', { type: 'module' });
      } catch (e) {
        reject(e);
        return;
      }
      worker.onerror = e => {
        reject(new Error(e.message || 'Worker failed'));
        readyP = null;
      };
      worker.onmessage = e => {
        const m = e.data;
        if (m.type === 'progress') onProgress && onProgress(m.pct, m.mb);
        else if (m.type === 'ready') {
          clearCrash();
          st.set(KEY_READY, { model: k, at: new Date().toISOString(), loadMs: m.ms });
          resolve(m);
        } else if (m.type === 'text') done(m);
        else if (m.type === 'error') {
          if (m.id && pending[m.id]) {
            delete pending[m.id];
            busy = false;
            pump();
          } else {
            clearCrash();
            readyP = null;
            reject(new Error(m.error));
          }
        }
      };
      worker.postMessage({ type: 'load', model: MODELS[k] });
    });
    return readyP;
  }

  /* ---------- audio capture ---------- */
  const WORKLET = `class Tap extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('podcoach-tap',Tap)`;
  async function openMic() {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx || ctx.state === 'closed') ctx = new AC();
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch (e) {}
    }
    src = ctx.createMediaStreamSource(stream);
    sink = ctx.createGain();
    sink.gain.value = 0;
    sink.connect(ctx.destination);
    try {
      if (!ctx.audioWorklet) throw 0;
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      node = new AudioWorkletNode(ctx, 'podcoach-tap');
      node.port.onmessage = e => feed(e.data, ctx.sampleRate);
    } catch (e) {
      node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = ev => feed(ev.inputBuffer.getChannelData(0), ctx.sampleRate);
    }
    src.connect(node);
    node.connect(sink);
    stream.getAudioTracks().forEach(t => {
      t.onended = () => {
        if (on) state('paused: microphone interrupted');
      };
    });
  }
  function closeMic() {
    try {
      src && src.disconnect();
    } catch (e) {}
    try {
      node && node.disconnect();
    } catch (e) {}
    if (node && node.port) node.port.onmessage = null;
    if (stream) stream.getTracks().forEach(t => t.stop());
    src = node = stream = null;
  }

  /* ---------- resample to 16 kHz and cut into 30 ms frames ---------- */
  let tail = 0; // last input sample of the previous buffer
  function feed(buf, rate) {
    const ratio = rate / RATE,
      n = buf.length;
    const at = k => (k === 0 ? tail : buf[k - 1]); // index 0 = tail, 1..n = this buffer
    const outArr = [];
    while (pos < n) {
      const j = Math.floor(pos),
        f = pos - j;
      const a = at(j),
        b = at(j + 1);
      outArr.push(a + (b - a) * f);
      pos += ratio;
    }
    pos -= n;
    tail = buf[n - 1] || 0;
    const out = Float32Array.from(outArr);
    const all = new Float32Array(carry.length + out.length);
    all.set(carry);
    all.set(out, carry.length);
    let k = 0;
    for (; k + FRAME <= all.length; k += FRAME) frame(all.subarray(k, k + FRAME).slice());
    carry = all.slice(k);
  }

  /* ---------- voice detection: phrase start and end ---------- */
  function frame(f) {
    let s = 0;
    for (let i = 0; i < f.length; i++) s += f[i] * f[i];
    const db = 10 * Math.log10(s / f.length + 1e-10);
    // background noise level: falls fast, rises slowly
    floor = db < floor ? floor * 0.7 + db * 0.3 : floor + 0.02;
    const speech = db > floor + 9 && db > -58;
    if (!inSpeech) {
      pre.push({ f, db });
      if (pre.length > 10) pre.shift(); // 300 ms lead-in
      speechRun = speech ? speechRun + 1 : 0;
      if (speechRun >= 3) {
        inSpeech = true;
        silence = 0;
        seg = pre.map(p => p.f);
        segFrames = pre.map(p => p.db);
        pre = [];
      }
      return;
    }
    seg.push(f);
    segFrames.push(db);
    silence = speech ? 0 : silence + 1;
    const secs = (seg.length * FRAME) / RATE;
    if (silence >= 24 || secs >= 20) cut(); // 0.7 s pause, or 20 s cap
  }
  function cut() {
    const frames = seg,
      dbs = segFrames;
    seg = [];
    segFrames = [];
    inSpeech = false;
    speechRun = 0;
    silence = 0;
    const voiced = dbs.filter(d => d > floor + 9);
    if (voiced.length < 12) return; // under ~0.35 s of speech: skip
    const audio = new Float32Array(frames.length * FRAME);
    frames.forEach((f, i) => audio.set(f, i * FRAME));
    queue.push({
      audio,
      sec: audio.length / RATE,
      loud: voiced.reduce((a, b) => a + b, 0) / voiced.length,
      pitch: pitchOf(frames, dbs),
    });
    pump();
  }

  /* ---------- pitch (autocorrelation on the louder frames, 70-400 Hz) ---------- */
  function pitchOf(frames, dbs) {
    const ps = [],
      minL = Math.floor(RATE / 400),
      maxL = Math.floor(RATE / 70);
    const top = [...dbs].sort((a, b) => b - a)[Math.floor(dbs.length * 0.3)] || -99;
    for (let n = 0; n + 1 < frames.length && ps.length < 40; n += 2) {
      if (dbs[n] < top) continue;
      const x = new Float32Array(FRAME * 2);
      x.set(frames[n]);
      x.set(frames[n + 1], FRAME);
      let e0 = 0;
      for (let i = 0; i < x.length; i++) e0 += x[i] * x[i];
      let best = 0,
        bestL = 0;
      for (let L = minL; L <= maxL; L++) {
        let c = 0;
        for (let i = 0; i + L < x.length; i++) c += x[i] * x[i + L];
        if (c > best) {
          best = c;
          bestL = L;
        }
      }
      if (bestL && best / e0 > 0.45) ps.push(RATE / bestL);
    }
    if (ps.length < 3) return 0;
    ps.sort((a, b) => a - b);
    return ps[Math.floor(ps.length / 2)];
  }
  const median = a => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)];
  };
  function emphasis(seg) {
    let tone = '';
    if (hist.loud.length >= 6 && seg.loud >= median(hist.loud) + 5) tone = 'emphatic';
    else if (seg.pitch && hist.pitch.length >= 6 && seg.pitch >= median(hist.pitch) * 1.25) tone = 'raised pitch';
    hist.loud.push(seg.loud);
    if (hist.loud.length > 60) hist.loud.shift();
    if (seg.pitch) {
      hist.pitch.push(seg.pitch);
      if (hist.pitch.length > 60) hist.pitch.shift();
    }
    return tone;
  }

  /* ---------- recognition queue (one phrase at a time) ---------- */
  function pump() {
    if (busy || !queue.length || !worker) return;
    const q = queue.shift();
    const id = nextId++;
    pending[id] = q;
    busy = true;
    worker.postMessage({ type: 'run', id, audio: q.audio }, [q.audio.buffer]);
  }
  function done(m) {
    const q = pending[m.id];
    delete pending[m.id];
    busy = false;
    if (q) {
      rtf.push(m.ms / 1000 / q.sec);
      if (rtf.length > 12) rtf.shift();
      const text = cleanText(m.text);
      if (text && cbLine)
        cbLine({
          text,
          final: true,
          tone: emphasis(q),
          sec: q.sec,
          loud: Math.round(q.loud),
          pitch: Math.round(q.pitch),
          lag: queue.length,
        });
    }
    pump();
  }
  // Drop the filler the model produces on noise ("Thank you.", repeated words).
  function cleanText(t) {
    t = (t || '').replace(/\s+/g, ' ').trim();
    if (!t || /^[\W_]+$/.test(t)) return '';
    if (/^(thank you|thanks|you|bye)\.?$/i.test(t)) return '';
    return t.replace(/\b(\w+)( \1\b){3,}/gi, '$1');
  }
  /** Seconds of compute per second of speech, recent average. Under 1 means it keeps up. */
  function speed() {
    return rtf.length ? rtf.reduce((a, b) => a + b, 0) / rtf.length : null;
  }

  /* ---------- screen lock and interruptions ---------- */
  async function onVisible() {
    if (!on) return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const gap = hiddenAt ? Math.round((Date.now() - hiddenAt) / 1000) : 0;
    hiddenAt = 0;
    if (external) {
      carry = new Float32Array(0);
      inSpeech = false;
      seg = [];
      segFrames = [];
      pre = [];
      if (gap > 3 && cbState) cbState('gap-bg', gap);
      return;
    }
    const dead =
      !stream || stream.getAudioTracks().every(t => t.readyState === 'ended') || !ctx || ctx.state !== 'running';
    if (dead) {
      try {
        closeMic();
        if (ctx && ctx.state === 'suspended') await ctx.resume();
        await openMic();
        state('listening');
      } catch (e) {
        state('paused: tap to resume');
      }
    }
    if (gap > 3 && cbState) cbState('gap', gap);
  }
  document.addEventListener('visibilitychange', onVisible);

  /* ---------- public ---------- */
  function state(s, x) {
    cbState && cbState(s, x);
  }
  async function start(onLine, onState, opts) {
    stop(true);
    cbLine = onLine;
    cbState = onState;
    on = true;
    external = !!(opts && opts.external);
    hist.loud = [];
    hist.pitch = [];
    try {
      // Ask for the mic first: iOS only allows it right after a tap. (Native app: the recorder already has it.)
      if (!external) await openMic();
      state('setting up');
      await load(pct => state('downloading model ' + pct + '%'));
      if (!on) return false;
      state('listening');
      pump();
      return true;
    } catch (e) {
      on = false;
      closeMic();
      state('error: ' + (e && e.name === 'NotAllowedError' ? 'microphone blocked' : (e && e.message) || 'failed'));
      return false;
    }
  }
  /** Native app: 16 kHz mono Int16 audio from the recorder, base64. */
  function pushPcm(b64) {
    if (!on || !external) return;
    const bin = atob(b64),
      n = bin.length >> 1,
      f = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      if (v >= 32768) v -= 65536;
      f[i] = v / 32768;
    }
    feed(f, RATE);
  }
  function stop(quiet) {
    const was = on;
    on = false;
    external = false;
    closeMic();
    inSpeech = false;
    seg = [];
    segFrames = [];
    pre = [];
    carry = new Float32Array(0);
    pos = 0;
    tail = 0;
    if (was && !quiet) state('stopped');
  }
  /** Re-open the mic after an interruption (button in the live bar). */
  async function resume() {
    if (!on) return;
    try {
      closeMic();
      await openMic();
      state('listening');
    } catch (e) {
      state('error: microphone blocked');
    }
  }

  return {
    supported,
    info,
    crashedBefore,
    clearCrash,
    modelKey,
    setModel,
    load,
    start,
    stop,
    resume,
    speed,
    pushPcm,
    MB,
  };
})();

/* Keep the screen awake while listening (iOS 18.4+ home screen apps, Android, desktop). */
const ScreenAwake = (() => {
  let lock = null,
    want = false;
  async function get() {
    try {
      if (want && 'wakeLock' in navigator && !lock) {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => {
          lock = null;
        });
      }
    } catch (e) {
      lock = null;
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') get();
  });
  return {
    on() {
      want = true;
      get();
    },
    off() {
      want = false;
      if (lock) {
        lock.release().catch(() => {});
        lock = null;
      }
    },
    active() {
      return !!lock;
    },
  };
})();
window.Listen = Listen;
window.ScreenAwake = ScreenAwake;
