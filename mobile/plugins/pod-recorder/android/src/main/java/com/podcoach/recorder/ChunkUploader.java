package com.podcoach.recorder;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Uploads finished chunks one at a time, oldest first, and keeps trying through no signal,
 * app restarts and phone restarts. Each recording has a manifest on disk; a chunk file is
 * deleted only after the server confirmed it. After the last chunk a "finish" call sends the
 * total so the server joins the chunks and makes the full transcript.
 */
final class ChunkUploader {
    interface Listener { void onEvent(String name, JSONObject data); }

    private static ChunkUploader instance;
    static synchronized ChunkUploader get(Context ctx) {
        if (instance == null) instance = new ChunkUploader(ctx.getApplicationContext());
        return instance;
    }

    private final Context ctx;
    private final ScheduledExecutorService ex = Executors.newSingleThreadScheduledExecutor();
    private final List<JSONObject> manifests = new ArrayList<>();
    private volatile Listener listener;
    private boolean busy = false;
    private int failures = 0;
    private long retryAt = 0;

    private ChunkUploader(Context ctx) {
        this.ctx = ctx;
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            cm.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) { ex.execute(() -> { retryAt = 0; kick(); }); }
            });
        } catch (Exception ignored) {}
    }

    void setListener(Listener l) { listener = l; }

    static File root(Context ctx) { return new File(ctx.getFilesDir(), "PodRecorder"); }
    File dir(String rid) { return new File(root(ctx), rid); }

    private void emit(String name, JSONObject d) { Listener l = listener; if (l != null) l.onEvent(name, d); }

    void resumeAll() {
        ex.execute(() -> {
            File[] dirs = root(ctx).listFiles();
            if (dirs == null) return;
            for (File d : dirs) {
                File mf = new File(d, "manifest.json");
                if (!mf.exists()) continue;
                try {
                    JSONObject m = new JSONObject(new String(Files.readAllBytes(mf.toPath()), StandardCharsets.UTF_8));
                    if (find(m.getString("recordingId")) != null) continue;
                    if (!m.optBoolean("finished")) {          // cut off by a crash: pick up chunk files on disk
                        JSONArray ch = m.getJSONArray("chunks");
                        File[] files = d.listFiles((dd, n) -> n.startsWith("chunk-") && n.endsWith(".aac"));
                        if (files != null) for (File f : files) {
                            int seq = Integer.parseInt(f.getName().substring(6, f.getName().length() - 4));
                            boolean known = false;
                            for (int i = 0; i < ch.length(); i++) if (ch.getJSONObject(i).getInt("seq") == seq) known = true;
                            if (!known) ch.put(chunk(seq, f.getName(), -1, -1));
                        }
                        if (RecordingService.activeRecordingId() == null || !RecordingService.activeRecordingId().equals(m.getString("recordingId"))) {
                            // the recorder is not running for it anymore: close it with what we have
                            m.put("finished", true);
                            m.put("total", maxSeq(ch) + 1);
                        }
                    }
                    manifests.add(m);
                    save(m);
                } catch (Exception ignored) {}
            }
            sortManifests();
            kick();
        });
    }

    void begin(String rid, String uploadUrl, String token) {
        try {
            ex.submit(() -> {
                JSONObject m = new JSONObject();
                m.put("recordingId", rid); m.put("uploadUrl", uploadUrl); m.put("token", token);
                m.put("chunks", new JSONArray()); m.put("finished", false); m.put("createdAt", System.currentTimeMillis());
                manifests.add(m); save(m);
                return null;
            }).get();
        } catch (Exception ignored) {}
    }

    void add(String rid, int seq, File file, int startMs, int durationMs) {
        ex.execute(() -> {
            JSONObject m = find(rid); if (m == null) return;
            try { m.getJSONArray("chunks").put(chunk(seq, file.getName(), startMs, durationMs)); } catch (Exception ignored) {}
            save(m); kick();
        });
    }

    void finish(String rid, int total, int durationMs, JSONArray gaps) {
        ex.execute(() -> {
            JSONObject m = find(rid); if (m == null) return;
            try { m.put("finished", true); m.put("total", total); m.put("durationMs", durationMs); m.put("gaps", gaps == null ? new JSONArray() : gaps); } catch (Exception ignored) {}
            save(m); kick();
        });
    }

    JSONArray pending() {
        try {
            return ex.submit(() -> {
                JSONArray out = new JSONArray();
                for (JSONObject m : manifests) {
                    JSONArray ch = m.getJSONArray("chunks"); int waiting = 0, done = 0;
                    for (int i = 0; i < ch.length(); i++) if (ch.getJSONObject(i).optBoolean("done")) done++; else waiting++;
                    out.put(new JSONObject().put("recordingId", m.getString("recordingId")).put("waiting", waiting).put("uploaded", done).put("finished", m.optBoolean("finished")));
                }
                // recordings the server refused: still on the phone, shown in Settings, can be sent again
                File[] dirs = root(ctx).listFiles();
                if (dirs != null) for (File d : dirs) {
                    File pf = new File(d, "manifest.parked.json");
                    if (!pf.exists()) continue;
                    try {
                        JSONObject m = new JSONObject(new String(Files.readAllBytes(pf.toPath()), StandardCharsets.UTF_8));
                        JSONArray ch = m.getJSONArray("chunks"); int waiting = 0;
                        for (int i = 0; i < ch.length(); i++) if (!ch.getJSONObject(i).optBoolean("done")) waiting++;
                        out.put(new JSONObject().put("recordingId", m.optString("recordingId")).put("waiting", waiting).put("parked", true)
                            .put("status", m.optInt("parkedStatus")).put("finished", m.optBoolean("finished")));
                    } catch (Exception ignored) {}
                }
                return out;
            }).get(3, TimeUnit.SECONDS);
        } catch (Exception e) { return new JSONArray(); }
    }

    void flush() { ex.execute(() -> { retryAt = 0; failures = 0; kick(); }); }

    /** Put recordings the server refused (e.g. the function was not deployed yet) back in the upload line. */
    void retryParked() {
        ex.execute(() -> {
            File[] dirs = root(ctx).listFiles();
            if (dirs != null) for (File d : dirs) {
                File pf = new File(d, "manifest.parked.json");
                if (!pf.exists()) continue;
                //noinspection ResultOfMethodCallIgnored
                pf.renameTo(new File(d, "manifest.json"));
            }
            retryAt = 0; failures = 0;
        });
        resumeAll();
    }

    // ---------- worker (always on ex) ----------
    private void kick() {
        if (busy) return;
        if (retryAt > System.currentTimeMillis()) return;
        for (JSONObject m : new ArrayList<>(manifests)) {
            try {
                JSONArray ch = m.getJSONArray("chunks");
                JSONObject next = null;
                for (int i = 0; i < ch.length(); i++) if (!ch.getJSONObject(i).optBoolean("done")) { next = ch.getJSONObject(i); break; }
                if (next != null) { busy = true; final JSONObject c = next; ex.execute(() -> sendChunk(m, c)); return; }
                if (m.optBoolean("finished")) { busy = true; ex.execute(() -> sendFinish(m)); return; }
            } catch (Exception ignored) {}
        }
    }

    private void sendChunk(JSONObject m, JSONObject c) {
        int code = 0;
        String rid = m.optString("recordingId");
        File f = new File(dir(rid), c.optString("file"));
        try {
            if (!f.exists()) { markDone(m, c); busy = false; kick(); return; }
            Uri u = Uri.parse(m.getString("uploadUrl")).buildUpon()
                .appendQueryParameter("action", "chunk").appendQueryParameter("rid", rid)
                .appendQueryParameter("seq", String.valueOf(c.getInt("seq")))
                .appendQueryParameter("start_ms", String.valueOf(c.optInt("startMs", -1)))
                .appendQueryParameter("duration_ms", String.valueOf(c.optInt("durationMs", -1))).build();
            HttpURLConnection h = (HttpURLConnection) new URL(u.toString()).openConnection();
            h.setRequestMethod("PUT"); h.setDoOutput(true); h.setConnectTimeout(20000); h.setReadTimeout(60000);
            h.setRequestProperty("Content-Type", "audio/aac");
            h.setRequestProperty("x-upload-token", m.getString("token"));
            File lvl = new File(dir(rid), c.optString("file").replace(".aac", ".lvl"));
            if (lvl.exists() && lvl.length() > 0) {
                byte[] lb = new byte[(int) lvl.length()];
                try (InputStream li = new FileInputStream(lvl)) { int off = 0, r; while (off < lb.length && (r = li.read(lb, off, lb.length - off)) > 0) off += r; }
                h.setRequestProperty("x-levels", android.util.Base64.encodeToString(lb, android.util.Base64.NO_WRAP));
            }
            h.setFixedLengthStreamingMode(f.length());
            try (InputStream in = new FileInputStream(f); OutputStream out = new BufferedOutputStream(h.getOutputStream())) {
                byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n);
            }
            code = h.getResponseCode(); h.disconnect();
        } catch (Exception e) { code = 0; }
        busy = false;
        try {
            if (code >= 200 && code < 300) {
                failures = 0; //noinspection ResultOfMethodCallIgnored
                f.delete(); //noinspection ResultOfMethodCallIgnored
                new File(dir(rid), c.optString("file").replace(".aac", ".lvl")).delete(); markDone(m, c);
                emit("upload", new JSONObject().put("recordingId", rid).put("seq", c.getInt("seq")).put("ok", true));
            } else if (code == 401 || code == 403 || code == 404 || code == 410) {
                emit("upload", new JSONObject().put("recordingId", rid).put("seq", c.getInt("seq")).put("ok", false).put("status", code).put("fatal", true));
                park(m, code);
            } else backoff(rid, code);
        } catch (Exception ignored) {}
        kick();
    }

    private void sendFinish(JSONObject m) {
        int code = 0; String rid = m.optString("recordingId");
        try {
            Uri u = Uri.parse(m.getString("uploadUrl")).buildUpon().appendQueryParameter("action", "finish").appendQueryParameter("rid", rid).build();
            HttpURLConnection h = (HttpURLConnection) new URL(u.toString()).openConnection();
            h.setRequestMethod("POST"); h.setDoOutput(true); h.setConnectTimeout(20000); h.setReadTimeout(60000);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("x-upload-token", m.getString("token"));
            byte[] body = new JSONObject().put("total", m.optInt("total", 0)).put("duration_ms", m.optInt("durationMs", 0))
                .put("gaps", m.optJSONArray("gaps") == null ? new JSONArray() : m.optJSONArray("gaps")).toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = h.getOutputStream()) { out.write(body); }
            code = h.getResponseCode(); h.disconnect();
        } catch (Exception e) { code = 0; }
        busy = false;
        if (code >= 200 && code < 300) cleanup(m);
        else if (code == 401 || code == 403 || code == 404 || code == 410) park(m, code);
        else backoff(rid, code);
        kick();
    }

    private void backoff(String rid, int code) {
        failures++;
        long wait = (long) Math.min(120, Math.pow(2, Math.min(failures, 7)));
        retryAt = System.currentTimeMillis() + wait * 1000;
        try { emit("upload", new JSONObject().put("recordingId", rid).put("ok", false).put("status", code).put("retryIn", wait)); } catch (Exception ignored) {}
        ex.schedule(this::kick, wait, TimeUnit.SECONDS);
    }

    private void markDone(JSONObject m, JSONObject c) { try { c.put("done", true); } catch (Exception ignored) {} save(m); }

    private void park(JSONObject m, int code) {
        manifests.remove(m);
        try { m.put("parkedStatus", code).put("parkedAt", System.currentTimeMillis()); } catch (Exception ignored) {}
        save(m);
        File d = dir(m.optString("recordingId"));
        //noinspection ResultOfMethodCallIgnored
        new File(d, "manifest.json").renameTo(new File(d, "manifest.parked.json"));
    }

    private void cleanup(JSONObject m) {
        manifests.remove(m);
        String rid = m.optString("recordingId");
        File d = dir(rid); File[] fs = d.listFiles();
        if (fs != null) for (File f : fs) //noinspection ResultOfMethodCallIgnored
            f.delete();
        //noinspection ResultOfMethodCallIgnored
        d.delete();
        try { emit("uploaded", new JSONObject().put("recordingId", rid)); } catch (Exception ignored) {}
    }

    private JSONObject find(String rid) { for (JSONObject m : manifests) if (rid.equals(m.optString("recordingId"))) return m; return null; }
    private void sortManifests() { Collections.sort(manifests, (a, b) -> Long.compare(a.optLong("createdAt"), b.optLong("createdAt"))); }
    private static int maxSeq(JSONArray ch) { int mx = -1; for (int i = 0; i < ch.length(); i++) mx = Math.max(mx, ch.optJSONObject(i).optInt("seq")); return mx; }
    private static JSONObject chunk(int seq, String file, int startMs, int durationMs) {
        JSONObject c = new JSONObject();
        try { c.put("seq", seq).put("file", file).put("startMs", startMs).put("durationMs", durationMs).put("done", false); } catch (Exception ignored) {}
        return c;
    }

    private void save(JSONObject m) {
        try {
            File d = dir(m.getString("recordingId")); //noinspection ResultOfMethodCallIgnored
            d.mkdirs();
            File tmp = new File(d, "manifest.json.tmp");
            Files.write(tmp.toPath(), m.toString().getBytes(StandardCharsets.UTF_8));
            //noinspection ResultOfMethodCallIgnored
            tmp.renameTo(new File(d, "manifest.json"));
        } catch (Exception ignored) {}
    }
}
