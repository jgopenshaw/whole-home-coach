/* Whole-Home Coach on-device speech recognition worker.
   Runs the open Moonshine speech model (MIT license) inside the phone's browser with
   Transformers.js on WebAssembly. Audio never leaves the device. The model downloads once
   (about 60 MB for "base", 30 MB for "tiny") and is kept in the browser's cache.
   Messages in : {type:'load', model} · {type:'run', id, audio:Float32Array(16 kHz)}
   Messages out: {type:'progress', pct, file} · {type:'ready', model, ms} · {type:'text', id, text, ms} · {type:'error', error} */
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
let asr = null,
  T = null;

self.onmessage = async e => {
  const m = e.data || {};
  try {
    if (m.type === 'load') {
      const t0 = performance.now();
      if (!T) T = await import(LIB);
      T.env.allowLocalModels = false;
      // Plain WebAssembly on one thread: WebGPU and multi-threaded builds crash or run out of memory on iPhone.
      if (T.env.backends && T.env.backends.onnx && T.env.backends.onnx.wasm) T.env.backends.onnx.wasm.numThreads = 1;
      const seen = {};
      asr = await T.pipeline('automatic-speech-recognition', m.model, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: p => {
          if (p.status !== 'progress' || !p.total) return;
          seen[p.file] = { loaded: p.loaded, total: p.total };
          let a = 0,
            b = 0;
          for (const k in seen) {
            a += seen[k].loaded;
            b += seen[k].total;
          }
          self.postMessage({ type: 'progress', pct: Math.round((a / b) * 100), file: p.file, mb: Math.round(b / 1e6) });
        },
      });
      await asr(new Float32Array(16000), { max_new_tokens: 4 }); // warm up
      self.postMessage({ type: 'ready', model: m.model, ms: Math.round(performance.now() - t0) });
    } else if (m.type === 'run') {
      if (!asr) throw new Error('Model not loaded');
      const t0 = performance.now();
      const sec = m.audio.length / 16000;
      const out = await asr(m.audio, { max_new_tokens: Math.ceil(sec * 6) + 4 });
      self.postMessage({
        type: 'text',
        id: m.id,
        text: ((out && out.text) || '').trim(),
        ms: Math.round(performance.now() - t0),
      });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, error: String((err && err.message) || err) });
  }
};
