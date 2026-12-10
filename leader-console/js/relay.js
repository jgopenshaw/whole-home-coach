/* =========================================================
   Whole-Home Coach live link (shared: identical in both apps)
   ---------------------------------------------------------
   Sends each tech's live visit (step, transcript, missed steps)
   from the field app to the leader console, and the leader's
   messages back, in about a second. Free, no account, no server
   of our own: it uses two free public MQTT message relays at the
   same time (EMQX and HiveMQ), so either one can be down.
   Everything is encrypted on the device with the pod code
   (AES-256-GCM) before it leaves, so the public relays only ever
   see scrambled data. Anyone without the pod code sees nothing.
   Fine for demos and a pilot; a paid or self-hosted relay is a
   one-line change in BROKERS below.
   Topics (under a hash of the pod code, never the code itself):
     <root>/tech/<techId>/state  latest visit snapshot (kept by the relay)
     <root>/tech/<techId>/inbox  messages from the leader to that tech
   ========================================================= */
const Relay = (() => {
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const KEY_CODE = 'whcoach_pod_code';
  const enc = new TextEncoder(), dec = new TextDecoder();
  let clients = [], key = null, root = '', subs = [], handlers = {}, seen = new Set(), status = {}, onStatus = null, libP = null;

  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch (e) { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } } };
  function normalize(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '') }
  function code() { return store.get(KEY_CODE, null) || normalize((window.CONFIG || {}).POD_CODE) || '' }
  function pretty(c) { c = normalize(c); return c.replace(/(.{4})(?=.)/g, '$1-') }
  function newCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(12)); return pretty([...r].map(x => A[x % A.length]).join('')) }
  function techId(name) { return (normalize(name).toLowerCase() || 'tech').slice(0, 24) }

  function loadLib() {
    if (window.mqtt) return Promise.resolve();
    if (libP) return libP;
    const me = [...document.scripts].find(s => /relay\.js/.test(s.src));
    const src = me ? me.src.replace(/relay\.js.*$/, 'vendor/mqtt.min.js') : 'js/vendor/mqtt.min.js';
    libP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { libP = null; rej(new Error('Could not load the live link library')) }; document.head.appendChild(s) });
    return libP;
  }
  async function deriveKey(c) {
    const n = normalize(c);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('whcoach-topic:' + n)));
    root = 'whcoach/v1/' + [...hash.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
    const base = await crypto.subtle.importKey('raw', enc.encode(n), 'PBKDF2', false, ['deriveKey']);
    key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('whcoach-live-v1'), iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  }
  async function open(buf) {
    const u = new Uint8Array(buf); if (u.length < 13) return null;
    try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12)))) } catch (e) { return null }
  }

  function report() { const up = clients.filter(c => c.connected).length; onStatus && onStatus({ connected: up, of: clients.length, code: pretty(code()) }) }
  /** Connect with the saved pod code. onStatusChange({connected, of, code}). Safe to call again. */
  async function start(onStatusChange) {
    if (onStatusChange) onStatus = onStatusChange;
    stop();
    const c = code(); if (!c || !window.crypto || !crypto.subtle) { report(); return false }
    await Promise.all([loadLib(), deriveKey(c)]);
    const cid = 'pc_' + Math.random().toString(16).slice(2, 10);
    clients = BROKERS.map(url => {
      const cl = mqtt.connect(url, { clientId: cid + '_' + url.length, clean: true, keepalive: 30, reconnectPeriod: 3000, connectTimeout: 8000 });
      cl.on('connect', () => { subs.forEach(t => cl.subscribe(root + '/' + t, { qos: 0 })); report() });
      cl.on('close', report); cl.on('offline', report); cl.on('error', () => report());
      cl.on('message', async (topic, payload) => {
        const msg = await open(payload); if (!msg) return;
        const id = msg._id; if (id) { if (seen.has(id)) return; seen.add(id); if (seen.size > 500) seen = new Set([...seen].slice(-250)) }
        const rel = topic.slice(root.length + 1);
        for (const pat in handlers) if (match(pat, rel)) handlers[pat](msg, rel);
      });
      return cl;
    });
    report();
    return true;
  }
  function stop() { clients.forEach(c => { try { c.end(true) } catch (e) { } }); clients = []; report() }
  function match(pat, t) { const a = pat.split('/'), b = t.split('/'); if (a.length !== b.length) return false; return a.every((x, i) => x === '+' || x === b[i]) }
  /** Listen on a topic pattern under the pod (use + for one level). */
  function on(pattern, fn) { handlers[pattern] = fn; if (!subs.includes(pattern)) subs.push(pattern); clients.forEach(c => { if (c.connected) c.subscribe(root + '/' + pattern, { qos: 0 }) }) }
  /** Send an object, encrypted. retain=true keeps the latest copy on the relay for late joiners. */
  async function send(topic, obj, retain) {
    if (!key || !clients.length) return false;
    const msg = Object.assign({ _id: Math.random().toString(36).slice(2) + Date.now().toString(36) }, obj);
    seen.add(msg._id);                                   // ignore our own message when the relay echoes it back
    const body = await seal(msg);
    clients.forEach(c => { if (c.connected) c.publish(root + '/' + topic, body, { qos: 0, retain: !!retain }) });
    return clients.some(c => c.connected);
  }
  /** Remove a kept copy (for example when a visit is cleared). */
  function clear(topic) { clients.forEach(c => { if (c.connected) c.publish(root + '/' + topic, new Uint8Array(0), { qos: 0, retain: true }) }) }
  function setCode(c) { store.set(KEY_CODE, c ? pretty(c) : null) }
  function connected() { return clients.some(c => c.connected) }

  return { start, stop, on, send, clear, code: () => pretty(code()), setCode, newCode, techId, connected, normalize };
})();
window.Relay = Relay;
