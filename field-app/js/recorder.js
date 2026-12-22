/* =========================================================
   Whole-Home Coach recorder (field app)
   ---------------------------------------------------------
   Records the whole conversation and gets it to the database.

   In the iOS / Android app (native build): the PodRecorder
   plugin records with the screen locked, as AAC audio in
   30-second chunks, and uploads them itself with retries
   (no signal, app closed, phone restarted: it carries on
   when it can). It also passes the live audio to the
   on-device speech model while the screen is on, so the
   text still shows live.

   In a browser (PWA, testing): MediaRecorder chunks, kept in
   the browser's storage until uploaded. Stops if the screen
   locks: browsers allow nothing else.

   Either way the recording is opened on the server through
   the outbox (Backend.call), so it can start with no signal.
   ========================================================= */
const Rec = (() => {
  const cap = window.Capacitor;
  const plugin = cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.PodRecorder;
  const native = !!plugin;
  let cur = null,
    cbState = null,
    pcmSub = null,
    handlers = [];
  const listeners = [],
    levelFns = [];
  // background-noise filter (phone's voice processing): on unless turned off in Settings
  function filterOn() {
    try {
      return localStorage.getItem('whcoach_noise_filter') !== 'off';
    } catch (e) {
      return true;
    }
  }
  function setFilter(on) {
    try {
      localStorage.setItem('whcoach_noise_filter', on ? 'on' : 'off');
    } catch (e) {}
  }
  function emitLevel(e) {
    levelFns.forEach(f => {
      try {
        f(e);
      } catch (x) {}
    });
  }
  /** Which microphone will record: {input, external}. */
  async function micInfo() {
    if (native) {
      try {
        return await plugin.micInfo();
      } catch (e) {
        return { input: '', external: false };
      }
    }
    return { input: "This device's microphone", external: false };
  }

  function available() {
    return native || !!(window.MediaRecorder && navigator.mediaDevices);
  }
  function active() {
    return !!cur;
  }
  function info() {
    return cur ? { id: cur.id, startedAt: cur.startedAt, state: cur.state, native } : null;
  }
  function elapsedMs() {
    return cur ? Date.now() - cur.t0 : 0;
  }

  if (native) {
    plugin.addListener('state', e => {
      if (cur && e.recordingId === cur.id) {
        cur.state = e.state;
        cbState && cbState(e.state, e);
        if (e.state === 'stopped') cur = null;
      }
    });
    plugin.addListener('gap', e => {
      cbState && cbState('gap', e);
    });
    plugin.addListener('upload', e => listeners.forEach(f => f('upload', e)));
    plugin.addListener('uploaded', e => listeners.forEach(f => f('uploaded', e)));
    plugin.addListener('level', e => {
      if (cur) emitLevel(e);
    });
  }

  async function mic() {
    if (native) {
      let r = await plugin.checkMic();
      if (r.mic !== 'granted') r = await plugin.requestMic();
      return r.mic;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      return 'granted';
    } catch (e) {
      return 'denied';
    }
  }

  /**
   * Start recording an interaction. onState(state, extra): recording | interrupted | error | gap.
   * onPcm(base64Int16) gets live 16 kHz audio (native only, while the screen is on).
   */
  async function start({ interactionId, onState, onPcm }) {
    // the phone may have closed the recorder (app killed, microphone failure): start a fresh recording then
    if (cur && native) {
      try {
        const st = await plugin.status();
        if (st.state === 'idle') cur = null;
      } catch (e) {}
    }
    if (cur) return cur;
    if (!Backend.on || !Backend.me()) throw new Error('Sign in first (Settings)');
    if ((await mic()) !== 'granted') {
      const e = new Error('microphone blocked');
      e.blocked = true;
      throw e;
    }
    const id = Backend.uuid(),
      tok = Backend.token();
    cbState = onState;
    cur = { id, interactionId, startedAt: new Date().toISOString(), t0: Date.now(), state: 'starting' };
    // open the recording on the server (queued: works with no signal; chunks wait for it)
    Backend.call('recording?action=start', {
      recording_id: id,
      interaction_id: interactionId,
      client_ref: id,
      upload_token: tok,
      source: native ? (cap.getPlatform() === 'ios' ? 'native_ios' : 'native_android') : 'web',
      codec: native ? 'aac_adts' : 'webm_opus',
      sample_rate: native ? 16000 : 48000,
      bitrate: 32000,
      started_at: cur.startedAt,
    });
    const uploadUrl = Backend.functionsUrl() + '/recording';
    if (native) {
      if (pcmSub) {
        pcmSub.remove();
        pcmSub = null;
      }
      if (onPcm) pcmSub = await plugin.addListener('pcm', e => onPcm(e.d));
      try {
        const r = await plugin.start({
          recordingId: id,
          uploadUrl,
          uploadToken: tok,
          chunkSeconds: 30,
          bitrate: 32000,
          pcm: !!onPcm,
          filter: filterOn(),
        });
        cur.input = r && r.input;
        cur.external = r && r.external;
      } catch (e) {
        cur = null;
        throw e;
      }
      cur.state = 'recording';
    } else {
      await WebRec.start(
        id,
        uploadUrl,
        tok,
        s => {
          if (cur) cur.state = s;
          cbState && cbState(s);
        },
        filterOn(),
        e => {
          if (cur) emitLevel(e);
        }
      );
      cur.state = 'recording';
    }
    return cur;
  }

  async function stop() {
    if (!cur) return null;
    const c = cur;
    cur = null;
    let res = null;
    try {
      res = native ? await plugin.stop() : await WebRec.stop();
    } catch (e) {}
    if (pcmSub) {
      pcmSub.remove();
      pcmSub = null;
    }
    return Object.assign({ id: c.id, interactionId: c.interactionId }, res || {});
  }

  async function pending() {
    if (native) {
      try {
        const s = await plugin.status();
        return (s.pending || []).filter(p => !p.parked).reduce((a, p) => a + (p.waiting || 0), 0);
      } catch (e) {
        return 0;
      }
    }
    return WebRec.pending();
  }
  /** Recordings the server refused (still on the phone): count of pieces, and a way to send them again. */
  async function parked() {
    if (!native) return 0;
    try {
      const s = await plugin.status();
      return (s.pending || []).filter(p => p.parked).reduce((a, p) => a + Math.max(1, p.waiting || 0), 0);
    } catch (e) {
      return 0;
    }
  }
  /** Android battery setup: {ignoring, restricted, manufacturer, model} or null off Android. */
  async function battery() {
    if (!native || !(cap.getPlatform && cap.getPlatform() === 'android')) return null;
    try {
      return await plugin.batteryStatus();
    } catch (e) {
      return null;
    }
  }
  async function allowBackground() {
    try {
      await plugin.requestBatteryExemption();
    } catch (e) {}
  }
  async function openAppSettings() {
    try {
      await plugin.openAppSettings();
    } catch (e) {}
  }
  async function retryParked() {
    if (native) {
      try {
        await plugin.retryParked();
      } catch (e) {}
    }
  }
  /** A recording that stopped without the tech pressing Stop since the app last looked: {recordingId, reason, at} or null. */
  async function lastInterruption() {
    if (!native || !plugin.lastInterruption) return null;
    try {
      const n = await plugin.lastInterruption();
      return n && n.recordingId ? n : null;
    } catch (e) {
      return null;
    }
  }
  function onUpload(f) {
    listeners.push(f);
  }
  /** f({db, peak, input, external, filter}) about twice a second while recording and on screen */
  function onLevel(f) {
    levelFns.push(f);
  }
  function flush() {
    if (native) plugin.flush();
    else WebRec.flush();
  }

  return {
    native,
    available,
    active,
    info,
    elapsedMs,
    mic,
    start,
    stop,
    pending,
    parked,
    retryParked,
    lastInterruption,
    battery,
    allowBackground,
    openAppSettings,
    onUpload,
    onLevel,
    flush,
    filterOn,
    setFilter,
    micInfo,
  };
})();

/* ---------- Browser fallback: MediaRecorder chunks kept in IndexedDB until uploaded ---------- */
const WebRec = (() => {
  let mr = null,
    stream = null,
    seq = 0,
    t0 = 0,
    last = 0,
    cur = null,
    busy = false,
    dbp = null,
    stopRes = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('whcoach_rec', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('q', { keyPath: 'k' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('q', mode);
      const s = t.objectStore('q');
      const out = fn(s);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }
  async function put(item) {
    await tx('readwrite', s => s.put(item));
    flush();
  }
  async function all() {
    const d = await db();
    return new Promise(res => {
      const r = d.transaction('q').objectStore('q').getAll();
      r.onsuccess = () => res(r.result || []);
    });
  }
  async function del(k) {
    await tx('readwrite', s => s.delete(k));
  }
  async function pending() {
    return (await all()).length;
  }

  let meter = null;
  async function start(id, url, tok, onState, filter, onLevel) {
    const f = filter !== false;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: f, noiseSuppression: f, autoGainControl: f },
    });
    try {
      // loudness for the sound check, same numbers as the phone app
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const an = ac.createAnalyser();
      an.fftSize = 2048;
      ac.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      let acc = 0,
        n = 0,
        pk = 0;
      const iv = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        for (const v of buf) {
          acc += v * v;
          n++;
          if (Math.abs(v) > pk) pk = Math.abs(v);
        }
        if (n >= 16000 && onLevel) {
          onLevel({
            db: Math.round(100 * Math.log10(Math.max(acc / n, 1e-10))) / 10,
            peak: Math.round(200 * Math.log10(Math.max(pk, 1e-5))) / 10,
            input: "This device's microphone",
            external: false,
            filter: f,
          });
          acc = 0;
          n = 0;
          pk = 0;
        }
      }, 100);
      meter = { ac, iv };
    } catch (e) {
      meter = null;
    }
    const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    mr = new MediaRecorder(
      stream,
      type ? { mimeType: type, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 }
    );
    seq = 0;
    t0 = last = Date.now();
    cur = { id, url, tok };
    mr.ondataavailable = e => {
      if (!e.data || !e.data.size) return;
      const now = Date.now(),
        s = seq++;
      put({
        k: id + ':' + String(s).padStart(6, '0'),
        rid: id,
        url,
        tok,
        seq: s,
        start: last - t0,
        dur: now - last,
        blob: e.data,
      });
      last = now;
    };
    mr.onstop = () => {
      if (meter) {
        clearInterval(meter.iv);
        try {
          meter.ac.close();
        } catch (e) {}
        meter = null;
      }
      const total = seq;
      put({ k: id + ':~finish', rid: id, url, tok, finish: true, total, dur: Date.now() - t0 });
      stream.getTracks().forEach(t => t.stop());
      stopRes && stopRes({ chunks: total, durationMs: Date.now() - t0 });
    };
    stream.getAudioTracks().forEach(t => (t.onended = () => onState && onState('interrupted')));
    mr.start(30000);
  }
  function stop() {
    return new Promise(res => {
      if (!mr || mr.state === 'inactive') return res(null);
      stopRes = res;
      mr.stop();
    });
  }
  async function flush() {
    if (busy || navigator.onLine === false) return;
    busy = true;
    try {
      const items = (await all()).sort((a, b) => (a.k < b.k ? -1 : 1));
      for (const it of items) {
        let r;
        // a request that hangs on a weak signal must not block every later chunk: give up after 60 s and retry
        const signal = window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined;
        if (it.finish)
          r = await fetch(it.url + '?action=finish&rid=' + it.rid, {
            method: 'POST',
            signal,
            headers: { 'x-upload-token': it.tok, 'Content-Type': 'application/json' },
            body: JSON.stringify({ total: it.total, duration_ms: it.dur, gaps: [] }),
          });
        else
          r = await fetch(
            `${it.url}?action=chunk&rid=${it.rid}&seq=${it.seq}&start_ms=${it.start}&duration_ms=${it.dur}`,
            {
              method: 'PUT',
              signal,
              headers: { 'x-upload-token': it.tok, 'Content-Type': 'audio/webm' },
              body: it.blob,
            }
          );
        if (r.ok || [403, 404, 410].includes(r.status)) await del(it.k);
        else break; // 409 (not registered yet) or offline: try later, keep order
      }
    } catch (e) {
    } finally {
      busy = false;
    }
  }
  setInterval(flush, 15000);
  window.addEventListener('online', flush);
  return { start, stop, flush, pending };
})();
window.Rec = Rec;
