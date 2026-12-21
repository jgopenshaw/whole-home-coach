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
   Third path, once the person is signed in to the real database:
   Supabase Realtime, on a PRIVATE broadcast channel named
   whlive:<company id>:<hash>. A database rule (migration 0007)
   lets only signed-in members of that company join it, so nothing
   crosses companies even at the transport. It carries the same
   encrypted messages, so the live monitor keeps working if both
   free relays are down or blocked on a network. Messages
   arriving twice (relay and Realtime) are dropped by their id.
   Topics (under a hash of the pod code, never the code itself):
     <root>/tech/<techId>/state      latest visit snapshot (kept by the relay)
     <root>/tech/<techId>/inbox      messages from the leader to that tech
     <root>/tech/<techId>/inbox/ack  "got it" from the phone

   Weak signal (homes with one bar, basements, attics):
   - Latest wins: a big message (the visit snapshot) is never
     queued behind an older copy of itself. While one is still
     going out, newer ones replace each other, and only the
     newest is sent when the line clears. Without this, a slow
     uplink piles snapshots up and the console falls minutes behind.
   - Compressed: snapshots can be gzipped (zip option) before
     encryption, about 5 to 8 times smaller. Every build reads both.
   - Dead connections are found in about 20 seconds (keepalive 10 s,
     plus a check that sent data actually leaves the phone), and the
     link reconnects at once when signal or the screen comes back.
   - Guaranteed delivery for leader messages (sendReliable): kept
     on the sender's device and resent until the phone says it got
     them; the phone applies each one only once, also after a restart.
   ========================================================= */
const Relay = (() => {
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const KEY_CODE = 'whcoach_pod_code',
    KEY_OUT = 'whcoach_relay_out',
    KEY_SEEN = 'whcoach_relay_seen';
  const RESEND_MS = 4000,
    GIVE_UP_MS = 30 * 60e3,
    STALL_MS = 20000;
  const enc = new TextEncoder(),
    dec = new TextDecoder();
  let clients = [],
    key = null,
    root = '',
    subs = [],
    handlers = {},
    seen = new Set(),
    status = {},
    onStatus = null,
    libP = null,
    ackFns = [],
    resendT = null;

  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  function normalize(c) {
    return String(c || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }
  function code() {
    return store.get(KEY_CODE, null) || normalize((window.CONFIG || {}).POD_CODE);
  }
  // Demo only: a device that has never had a pod code makes its own, so no one else's demo phone or console can
  // reach it. Pair two devices by typing one's code into the other. A code removed on purpose (saved as null)
  // stays removed, and signed-in apps never call this: their code comes from the team.
  function ensureOwnCode() {
    let stored = null;
    try {
      stored = localStorage.getItem(KEY_CODE);
    } catch (e) {}
    if (stored !== null || code()) return false;
    store.set(KEY_CODE, newCode());
    return true;
  }
  function pretty(c) {
    c = normalize(c);
    return c.replace(/(.{4})(?=.)/g, '$1-');
  }
  function newCode() {
    const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const r = crypto.getRandomValues(new Uint8Array(12));
    return pretty([...r].map(x => A[x % A.length]).join(''));
  }
  function techId(name) {
    return (normalize(name).toLowerCase() || 'tech').slice(0, 24);
  }
  function newId() {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function loadLib() {
    if (window.mqtt) return Promise.resolve();
    if (libP) return libP;
    const me = [...document.scripts].find(s => /relay\.js/.test(s.src));
    const src = me ? me.src.replace(/relay\.js.*$/, 'vendor/mqtt.min.js') : 'js/vendor/mqtt.min.js';
    libP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => {
        libP = null;
        rej(new Error('Could not load the live link library'));
      };
      document.head.appendChild(s);
    });
    return libP;
  }
  async function deriveKey(c) {
    const n = normalize(c);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('whcoach-topic:' + n)));
    root = 'whcoach/v1/' + [...hash.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
    const base = await crypto.subtle.importKey('raw', enc.encode(n), 'PBKDF2', false, ['deriveKey']);
    key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('whcoach-live-v1'), iterations: 150000, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /* ---------- gzip (CompressionStream: Chrome/Android WebView 80+, Safari 16.4+) ---------- */
  const canZip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  const gzip = b => pipe(b, new CompressionStream('gzip'));
  const gunzip = b => pipe(b, new DecompressionStream('gzip'));

  async function seal(obj, zip) {
    let plain = enc.encode(JSON.stringify(obj));
    if (zip && canZip && plain.length > 600) {
      try {
        plain = await gzip(plain);
      } catch (e) {}
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return out;
  }
  async function open(buf) {
    const u = new Uint8Array(buf);
    if (u.length < 13) return null;
    try {
      let p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12)));
      if (p[0] === 0x1f && p[1] === 0x8b) {
        if (!canZip) return null;
        p = await gunzip(p);
      } // gzip magic: JSON always starts with {
      return JSON.parse(dec.decode(p));
    } catch (e) {
      return null;
    }
  }

  function report() {
    const up = clients.filter(c => c.connected).length;
    onStatus && onStatus({ connected: up, of: clients.length, code: pretty(code()) });
  }
  /** Connect with the saved pod code. onStatusChange({connected, of, code}). Safe to call again. */
  async function start(onStatusChange) {
    if (onStatusChange) onStatus = onStatusChange;
    stop();
    const c = code();
    if (!c || !window.crypto || !crypto.subtle) {
      report();
      return false;
    }
    await deriveKey(c);
    const cid = 'wh_' + Math.random().toString(16).slice(2, 10);
    // pending reliable messages from before a reload: listen for their "got it" again
    pendingOut().forEach(p => watchAck(p.topic));
    let mq = true;
    try {
      await loadLib();
    } catch (e) {
      mq = false;
    } // relays unreachable: Realtime alone
    clients = (mq ? BROKERS : []).map(url => {
      // browserBufferSize: hold at most ~16 KB in the socket, so "latest wins" below sees a slow line right away
      // (the library default of 512 KB lets a weak uplink fall minutes behind)
      const cl = mqtt.connect(url, {
        clientId: cid + '_' + url.length,
        clean: true,
        keepalive: 10,
        reconnectPeriod: 2000,
        connectTimeout: 10000,
        browserBufferSize: 16 * 1024,
        browserBufferTimeout: 250,
      });
      return wire(cl);
    });
    ensureRealtime();
    report();
    return true;
  }
  function wire(cl) {
    cl._pc = { busy: {}, next: {}, since: {} };
    cl.on('connect', () => {
      cl._pc.busy = {};
      cl._pc.since = {};
      subs.forEach(t => cl.subscribe(root + '/' + t, { qos: 0 }));
      report();
      resendSoon(300);
    });
    cl.on('close', report);
    cl.on('offline', report);
    cl.on('error', () => report());
    cl.on('message', async (topic, payload) => {
      const msg = await open(payload);
      if (!msg) return;
      const rel = topic.slice(root.length + 1);
      if (msg._ack) {
        gotAck(msg._ack, rel);
        return;
      }
      const id = msg._id;
      if (id) {
        if (seen.has(id)) {
          if (msg._r) ack(rel, id);
          return;
        }
        seen.add(id);
        if (seen.size > 500) seen = new Set([...seen].slice(-250));
      }
      if (msg._r) {
        // reliable: say "got it", and apply it only once even after a reload
        ack(rel, id);
        const done = store.get(KEY_SEEN, []);
        if (done.includes(id)) return;
        done.push(id);
        store.set(KEY_SEEN, done.slice(-300));
      }
      for (const pat in handlers) if (match(pat, rel)) handlers[pat](msg, rel);
    });
    return cl;
  }
  /* ---------- Supabase Realtime as a third relay (same encrypted bytes, same topics) ----------
     Looks like an MQTT client to the code above: connected, publish, subscribe, end, reconnect, on(). */
  const b64 = u => {
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const unb64 = t => Uint8Array.from(atob(t), ch => ch.charCodeAt(0));
  // signed in only: the channel is private to the company (the sign-in decides who may join)
  function realtimeClient() {
    const sb = window.Backend && Backend.on && Backend.db && Backend.db();
    const me = window.Backend && Backend.me && Backend.me();
    if (!sb || typeof sb.channel !== 'function' || !me || !me.tenant_id) return null;
    const topicName = 'whlive:' + me.tenant_id + ':' + root.slice(-24);
    const ev = {};
    let ch = null;
    const cl = {
      connected: false,
      disconnecting: false,
      _rt: true,
      on(name, f) {
        (ev[name] = ev[name] || []).push(f);
        return cl;
      },
      subscribe() {}, // one channel per pod carries every topic; handlers filter
      publish(topic, body, _opts, cb) {
        if (!ch || !cl.connected) {
          cb && cb();
          return;
        }
        Promise.resolve(ch.send({ type: 'broadcast', event: 'm', payload: { t: topic, b: b64(body) } })).then(
          () => cb && cb(),
          () => cb && cb()
        );
      },
      end(_force, cb) {
        cl.disconnecting = true;
        const old = ch;
        ch = null;
        cl.connected = false;
        Promise.resolve(old && sb.removeChannel(old))
          .catch(() => {})
          .then(() => {
            cl.disconnecting = false;
            emit('close');
            cb && cb();
          });
      },
      reconnect() {
        if (ch) return;
        join();
      },
    };
    function emit(name, ...a) {
      (ev[name] || []).forEach(f => {
        try {
          f(...a);
        } catch (e) {}
      });
    }
    function join() {
      ch = sb.channel(topicName, { config: { private: true, broadcast: { self: false, ack: true } } });
      ch.on('broadcast', { event: 'm' }, ({ payload }) => {
        if (payload && payload.t && payload.b) emit('message', payload.t, unb64(payload.b));
      });
      ch.subscribe(st => {
        const up = st === 'SUBSCRIBED';
        if (up !== cl.connected) {
          cl.connected = up;
          emit(up ? 'connect' : 'close');
        }
      });
    }
    join();
    return cl;
  }
  // add the Realtime path as soon as the person is signed in (the link may start before sign-in finishes)
  function ensureRealtime() {
    if (!key || !root || clients.some(c => c._rt)) return;
    const rt = realtimeClient();
    if (rt) {
      clients.push(wire(rt));
      report();
    }
  }
  setInterval(ensureRealtime, 5000);
  function stop() {
    clients.forEach(c => {
      try {
        c.end(true);
      } catch (e) {}
    });
    clients = [];
    report();
  }
  /** Which paths are up: {relays, realtime}. */
  function paths() {
    return {
      relays: clients.filter(c => !c._rt && c.connected).length,
      realtime: clients.some(c => c._rt && c.connected),
    };
  }
  function match(pat, t) {
    const a = pat.split('/'),
      b = t.split('/');
    if (a.length !== b.length) return false;
    return a.every((x, i) => x === '+' || x === b[i]);
  }
  /** Listen on a topic pattern under the pod (use + for one level). */
  function on(pattern, fn) {
    handlers[pattern] = fn;
    if (!subs.includes(pattern)) subs.push(pattern);
    clients.forEach(c => {
      if (c.connected) c.subscribe(root + '/' + pattern, { qos: 0 });
    });
  }

  /* ---------- sending ---------- */
  // one publish per client and topic at a time; a newer message for the same topic replaces the one waiting
  function pub(cl, topic, body, retain) {
    const pc = cl._pc;
    if (pc.busy[topic]) {
      pc.next[topic] = { body, retain };
      return;
    }
    pc.busy[topic] = true;
    pc.since[topic] = Date.now();
    cl.publish(root + '/' + topic, body, { qos: 0, retain: !!retain }, () => {
      pc.busy[topic] = false;
      delete pc.since[topic];
      const n = pc.next[topic];
      if (n) {
        delete pc.next[topic];
        if (cl.connected) pub(cl, topic, n.body, n.retain);
      }
    });
  }
  /** Send an object, encrypted. retain=true keeps the latest copy on the relay for late joiners.
      opts.zip: gzip it first (only when the receiver said it reads gzip). */
  async function send(topic, obj, retain, opts) {
    if (!key || !clients.length) return false;
    const msg = Object.assign({ _id: newId() }, obj);
    seen.add(msg._id); // ignore our own message when the relay echoes it back
    const body = await seal(msg, opts && opts.zip);
    clients.forEach(c => {
      if (c.connected) pub(c, topic, body, retain);
    });
    return clients.some(c => c.connected);
  }

  /* ---------- guaranteed delivery (leader -> phone) ---------- */
  function pendingOut() {
    return store.get(KEY_OUT, []);
  }
  function watchAck(topic) {
    const p = topic + '/ack';
    if (!handlers[p]) on(p, () => {});
  }
  function ack(rel, id) {
    if (!key) return;
    seal({ _ack: id })
      .then(b =>
        clients.forEach(c => {
          if (c.connected) c.publish(root + '/' + rel + '/ack', b, { qos: 0 });
        })
      )
      .catch(() => {});
  }
  function gotAck(id, rel) {
    const q = pendingOut(),
      i = q.findIndex(p => p.msg._id === id);
    if (i < 0) return;
    const p = q.splice(i, 1)[0];
    store.set(KEY_OUT, q);
    ackFns.forEach(f => {
      try {
        f(p, rel);
      } catch (e) {}
    });
  }
  /** Send and keep resending until the receiver says it got it (or 30 minutes pass).
      Resolves true if it went out now, false if it is waiting for the link to come back. */
  async function sendReliable(topic, obj) {
    const msg = Object.assign({ _id: newId(), _r: 1, _at: Date.now() }, obj);
    const q = pendingOut();
    q.push({ topic, msg, at: Date.now(), tries: 0 });
    store.set(KEY_OUT, q);
    watchAck(topic);
    return resend(msg._id);
  }
  async function resend(onlyId) {
    if (!key || !clients.length) return false;
    const now = Date.now();
    let q = pendingOut(),
      sent = false;
    const expired = q.filter(p => now - p.at > GIVE_UP_MS);
    if (expired.length) {
      q = q.filter(p => now - p.at <= GIVE_UP_MS);
      store.set(KEY_OUT, q);
      expired.forEach(p =>
        ackFns.forEach(f => {
          try {
            f(p, p.topic, 'expired');
          } catch (e) {}
        })
      );
    }
    for (const p of q) {
      if (onlyId && p.msg._id !== onlyId) continue;
      if (!onlyId && now - (p.last || 0) < RESEND_MS) continue;
      seen.add(p.msg._id);
      const body = await seal(p.msg);
      clients.forEach(c => {
        if (c.connected) c.publish(root + '/' + p.topic, body, { qos: 0 });
      });
      if (clients.some(c => c.connected)) {
        p.tries++;
        p.last = now;
        sent = true;
      }
    }
    const q2 = pendingOut();
    q.forEach(p => {
      const x = q2.find(y => y.msg._id === p.msg._id);
      if (x) {
        x.tries = p.tries;
        x.last = p.last;
      }
    });
    store.set(KEY_OUT, q2);
    return sent;
  }
  function resendSoon(ms) {
    clearTimeout(resendT);
    resendT = setTimeout(() => resend().catch(() => {}), ms);
  }
  setInterval(() => {
    if (pendingOut().length) resend().catch(() => {});
  }, RESEND_MS);
  /** f(item, topic, why): a reliable message was delivered (why undefined) or given up on (why 'expired'). */
  function onAck(f) {
    ackFns.push(f);
  }
  /** Reliable messages still waiting, optionally only those for one topic. */
  function pending(topic) {
    return pendingOut().filter(p => !topic || p.topic === topic);
  }

  /* ---------- reconnect fast when signal or the screen comes back ---------- */
  function kick(hard) {
    clients.forEach(c => {
      try {
        if (hard && c.connected) {
          c.end(true, () => {
            try {
              c.reconnect();
            } catch (e) {}
          });
        } else if (!c.connected && !c.disconnecting) c.reconnect();
      } catch (e) {}
    });
  }
  // a message that has not left the phone in 20 s means the connection is dead even if it looks open
  setInterval(() => {
    const now = Date.now();
    clients.forEach(c => {
      if (!c.connected || !c._pc) return;
      const old = Object.values(c._pc.since).some(t => now - t > STALL_MS);
      if (old) {
        c._pc.busy = {};
        c._pc.next = {};
        c._pc.since = {};
        try {
          c.end(true, () => {
            try {
              c.reconnect();
            } catch (e) {}
          });
        } catch (e) {}
      }
    });
  }, 5000);
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => kick(true)); // network came back (or changed): fresh sockets
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') kick(false);
    });
    const nc = navigator.connection;
    if (nc && nc.addEventListener) nc.addEventListener('change', () => kick(true)); // Wi-Fi <-> cell
  }

  /** Remove a kept copy (for example when a visit is cleared). */
  function clear(topic) {
    clients.forEach(c => {
      if (c.connected && !c._rt) c.publish(root + '/' + topic, new Uint8Array(0), { qos: 0, retain: true });
    });
  }
  function setCode(c) {
    store.set(KEY_CODE, c ? pretty(c) : null);
  }
  function connected() {
    return clients.some(c => c.connected);
  }

  return {
    start,
    stop,
    on,
    send,
    sendReliable,
    onAck,
    pending,
    clear,
    code: () => pretty(code()),
    setCode,
    ensureOwnCode,
    newCode,
    techId,
    connected,
    normalize,
    kick,
    canZip,
    paths,
  };
})();
window.Relay = Relay;
