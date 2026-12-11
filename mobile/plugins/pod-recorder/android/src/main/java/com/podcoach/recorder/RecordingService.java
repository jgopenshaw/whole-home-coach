package com.podcoach.recorder;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaRecorder;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import java.io.File;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Foreground service that records the built-in microphone with the screen off, as one continuous
 * AAC-LC stream (16 kHz mono, ADTS framing) cut into numbered chunk files. Shows an ongoing
 * "Recording" notification, as Android requires. Phone calls silence the microphone; the silence
 * is logged as a gap.
 *
 * Background noise: with "filter" on (the default) it records from the voice-call source with the
 * phone's noise suppressor and automatic gain switched on, which lowers steady noise (fans, AC, hum)
 * and evens out near and far voices. A plugged-in mic (clip-on mic receiver on USB-C, wired headset)
 * is used when present. Loudness per 100 ms is saved next to each chunk ("chunk-N.lvl", one byte per
 * 100 ms = dB below full scale) so the server can tell close voices from a TV across the room.
 */
public class RecordingService extends Service {
    interface Events { void onEvent(String name, JSONObject data); }

    static final String CHANNEL = "whcoach_recording";
    static final int NOTIF_ID = 4107;
    static final int RATE = 16000;

    private static volatile RecordingService current;
    private static volatile Events events;
    private static volatile boolean sendPcm = true;
    private static volatile boolean appVisible = true;

    static void setEvents(Events e) { events = e; }
    static void setPcm(boolean on) { sendPcm = on; }
    static void setVisible(boolean v) { appVisible = v; }
    static String activeRecordingId() { RecordingService s = current; return s == null ? null : s.rid; }
    static RecordingService current() { return current; }

    private String rid;
    private File dir;
    private int chunkSamples = RATE * 30;
    private int bitrate = 32000;
    private boolean filter = true;
    private volatile String inputName = "";
    private volatile boolean inputExternal = false;
    private NoiseSuppressor ns;
    private AutomaticGainControl agc;
    private final ByteArrayOutputStream levels = new ByteArrayOutputStream();
    private double levelAcc = 0, meterAcc = 0; private int levelN = 0, meterN = 0, meterPeak = 0;
    private volatile boolean running = false;
    private volatile boolean userStopped = false;
    private volatile long lastReadAt = 0;
    private Thread worker;
    private PowerManager.WakeLock wake;
    private AudioRecord rec;
    private MediaCodec codec;
    private FileOutputStream out;
    private int seq = 0, samplesInChunk = 0, chunkStartMs = 0;
    private long totalSamples = 0;
    private final JSONArray gaps = new JSONArray();
    private long silencedAt = 0;
    private AudioManager.AudioRecordingCallback recCb;
    private volatile int resultChunks = 0, resultMs = 0;
    private final Object done = new Object();

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || running) return START_NOT_STICKY;
        rid = intent.getStringExtra("recordingId");
        dir = new File(intent.getStringExtra("dir"));
        chunkSamples = Math.max(5, intent.getIntExtra("chunkSeconds", 30)) * RATE;
        bitrate = intent.getIntExtra("bitrate", 32000);
        filter = intent.getBooleanExtra("filter", true);
        startForegroundNow();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "whcoach:recording");
        wake.acquire(4 * 60 * 60 * 1000L);   // safety cap: 4 hours
        current = this;
        running = true;
        lastReadAt = System.currentTimeMillis();
        RecorderWatch.began(this, rid);
        worker = new Thread(this::loop, "whcoach-recorder");
        worker.start();
        return START_NOT_STICKY;
    }

    private void startForegroundNow() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Recording", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while Whole-Home Coach records a customer conversation");
            nm.createNotificationChannel(ch);
        }
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = launch == null ? null : PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("Whole-Home Coach is recording")
            .setContentText("Recording this visit. Tap to open.")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setContentIntent(pi)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();
        int type = Build.VERSION.SDK_INT >= 30 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0;
        ServiceCompat.startForeground(this, NOTIF_ID, n, type);
    }

    @SuppressLint("MissingPermission")
    private void loop() {
        try {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            int minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            int source = filter ? MediaRecorder.AudioSource.VOICE_COMMUNICATION : MediaRecorder.AudioSource.MIC;
            rec = new AudioRecord(source, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(minBuf, RATE * 2));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED && filter) {
                // a few phones refuse the voice-call source: fall back to the plain mic
                rec.release(); filter = false;
                rec = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(minBuf, RATE * 2));
            }
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("Microphone not available");
            preferExternalMic();
            if (filter) addEffects();
            MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, RATE, 1);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 8192);
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            codec.start();
            watchSilencing();
            openChunk();
            rec.startRecording();
            readRoute();
            state("recording", null);

            byte[] pcm = new byte[2048];                // 1024 samples = 64 ms
            ByteBuffer live = ByteBuffer.allocate(8000 + 2048).order(ByteOrder.LITTLE_ENDIAN);
            long ptsSamples = 0;
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int readErrors = 0;
            while (running) {
                int n = rec.read(pcm, 0, pcm.length);
                if (n <= 0) {
                    if (n < 0) {
                        state("error", "Microphone read failed (" + n + ")"); Thread.sleep(200);
                        if (++readErrors >= 50) throw new IllegalStateException("Microphone stopped answering (" + n + ")");   // ~10 s
                    }
                    continue;
                }
                readErrors = 0; lastReadAt = System.currentTimeMillis();
                measure(pcm, n);
                int in = codec.dequeueInputBuffer(10000);
                if (in >= 0) {
                    ByteBuffer b = codec.getInputBuffer(in);
                    b.clear(); b.put(pcm, 0, n);
                    codec.queueInputBuffer(in, 0, n, ptsSamples * 1000000L / RATE, 0);
                    ptsSamples += n / 2;
                }
                drain(info, false);
                if (sendPcm && appVisible && events != null) {
                    live.put(pcm, 0, n);
                    if (live.position() >= 8000) {              // every 250 ms
                        byte[] chunk = new byte[live.position()]; live.flip(); live.get(chunk); live.clear();
                        JSONObject d = new JSONObject();
                        d.put("d", Base64.encodeToString(chunk, Base64.NO_WRAP)); d.put("sr", RATE); d.put("atMs", elapsedMs());
                        events.onEvent("pcm", d);
                    }
                } else live.clear();
            }
            // end of stream: flush the encoder
            int in = codec.dequeueInputBuffer(10000);
            if (in >= 0) codec.queueInputBuffer(in, 0, 0, ptsSamples * 1000000L / RATE, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            drain(info, true);
        } catch (Exception e) {
            failure = e.getMessage() == null ? e.toString() : e.getMessage();
            state("error", failure);
        } finally {
            try { if (ns != null) ns.release(); if (agc != null) agc.release(); } catch (Exception ignored) {}
            try { if (rec != null) { rec.stop(); rec.release(); } } catch (Exception ignored) {}
            try { if (codec != null) { codec.stop(); codec.release(); } } catch (Exception ignored) {}
            unwatchSilencing();
            if (silencedAt > 0) addGap(silencedAt, "microphone silenced until stop");
            closeChunk();
            resultChunks = seq; resultMs = elapsedMs();
            synchronized (done) { running = false; done.notifyAll(); }
            if (!userStopped) giveUp(failure == null ? "The recorder stopped" : "The microphone stopped working (" + failure + ")");
        }
    }

    private String failure = null;

    /** True while audio is still arriving from the microphone (silence during a phone call counts). */
    boolean isHealthy() { return running && worker != null && worker.isAlive() && System.currentTimeMillis() - lastReadAt < 60000; }

    /** The recording ended without the tech pressing Stop: close it so its audio uploads, alert the tech, stop the service. */
    private void giveUp(String reason) {
        state("stopped", reason);
        try { ChunkUploader.get(this).finish(rid, seq, elapsedMs(), gaps); } catch (Exception ignored) {}
        RecorderWatch.stopped(this, rid, reason);
        if (wake != null && wake.isHeld()) wake.release();
        current = null;
        try { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); } catch (Exception ignored) {}
        stopSelf();
    }

    /** Plugged-in mic first: USB (clip-on mic receivers), then a wired headset mic. Never Bluetooth. */
    private void preferExternalMic() {
        if (Build.VERSION.SDK_INT < 23) return;
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        AudioDeviceInfo pick = null;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_HEADSET) { pick = d; break; }
            if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET && pick == null) pick = d;
        }
        if (pick != null) rec.setPreferredDevice(pick);
    }

    private void addEffects() {
        int sid = rec.getAudioSessionId();
        try { if (NoiseSuppressor.isAvailable()) { ns = NoiseSuppressor.create(sid); if (ns != null) ns.setEnabled(true); } } catch (Exception ignored) {}
        try { if (AutomaticGainControl.isAvailable()) { agc = AutomaticGainControl.create(sid); if (agc != null) agc.setEnabled(true); } } catch (Exception ignored) {}
    }

    private void readRoute() {
        if (Build.VERSION.SDK_INT < 24) return;
        AudioDeviceInfo d = rec.getRoutedDevice();
        if (d == null) return;
        int t = d.getType();
        inputExternal = t != AudioDeviceInfo.TYPE_BUILTIN_MIC;
        CharSequence name = d.getProductName();
        inputName = inputExternal ? (name == null ? "External mic" : name.toString()) : "Built-in microphone";
    }

    /** One byte per 100 ms for the server (dB below full scale, 0..100) and a "level" event twice a second. */
    private void measure(byte[] pcm, int n) {
        for (int i = 0; i + 1 < n; i += 2) {
            int v = (short) ((pcm[i] & 0xff) | (pcm[i + 1] << 8));
            double sq = (v / 32768.0) * (v / 32768.0);
            levelAcc += sq; levelN++; meterAcc += sq; meterN++;
            if (Math.abs(v) > meterPeak) meterPeak = Math.abs(v);
            if (levelN == 1600) { levels.write(dbByte(levelAcc / 1600)); levelAcc = 0; levelN = 0; }
        }
        if (meterN >= 8000) {
            if (appVisible) {
                try {
                    double db = 10 * Math.log10(Math.max(meterAcc / meterN, 1e-10));
                    double pk = 20 * Math.log10(Math.max(meterPeak / 32768.0, 1e-5));
                    emit("level", new JSONObject().put("db", Math.round(db * 10) / 10.0).put("peak", Math.round(pk * 10) / 10.0)
                        .put("atMs", elapsedMs()).put("input", inputName).put("external", inputExternal).put("filter", filter));
                } catch (Exception ignored) {}
            }
            meterAcc = 0; meterN = 0; meterPeak = 0;
        }
    }

    static int dbByte(double meanSquare) {
        double db = 10 * Math.log10(Math.max(meanSquare, 1e-10));
        return (int) Math.max(0, Math.min(100, Math.round(-db)));
    }

    private void drain(MediaCodec.BufferInfo info, boolean eos) throws Exception {
        long until = System.currentTimeMillis() + (eos ? 2000 : 0);
        while (true) {
            int o = codec.dequeueOutputBuffer(info, eos ? 10000 : 0);
            if (o == MediaCodec.INFO_TRY_AGAIN_LATER) { if (!eos || System.currentTimeMillis() > until) return; continue; }
            if (o < 0) continue;                                  // format changed etc.
            ByteBuffer b = codec.getOutputBuffer(o);
            boolean config = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
            if (!config && info.size > 0 && b != null) {
                byte[] data = new byte[info.size];
                b.position(info.offset); b.get(data, 0, info.size);
                out.write(Adts.header(info.size)); out.write(data);
                samplesInChunk += 1024; totalSamples += 1024;
                if (samplesInChunk >= chunkSamples) { closeChunk(); openChunk(); }
            }
            codec.releaseOutputBuffer(o, false);
            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
        }
    }

    private void openChunk() throws Exception {
        File f = new File(dir, String.format(java.util.Locale.US, "chunk-%06d.aac", seq));
        out = new FileOutputStream(f);
        samplesInChunk = 0; chunkStartMs = elapsedMs();
    }

    private void closeChunk() {
        if (out == null) return;
        try { out.getFD().sync(); out.close(); } catch (Exception ignored) {}
        out = null;
        File f = new File(dir, String.format(java.util.Locale.US, "chunk-%06d.aac", seq));
        int dur = elapsedMs() - chunkStartMs;
        if (dur <= 0) { //noinspection ResultOfMethodCallIgnored
            f.delete(); return; }
        byte[] lv = levels.toByteArray();
        int a = Math.min(lv.length, chunkStartMs / 100), z = Math.min(lv.length, Math.max(a, elapsedMs() / 100));
        if (z > a) {
            try (FileOutputStream lo = new FileOutputStream(new File(dir, String.format(java.util.Locale.US, "chunk-%06d.lvl", seq)))) { lo.write(lv, a, z - a); }
            catch (Exception ignored) {}
        }
        ChunkUploader.get(this).add(rid, seq, f, chunkStartMs, dur);
        try { emit("chunk", new JSONObject().put("recordingId", rid).put("seq", seq).put("durationMs", dur)); } catch (Exception ignored) {}
        seq++;
    }

    String inputName() { return inputName; }
    boolean inputExternal() { return inputExternal; }
    boolean filterOn() { return filter; }

    int elapsedMs() { return (int) (totalSamples * 1000 / RATE); }

    // A phone call or another app can take the microphone: Android then feeds us silence.
    private void watchSilencing() {
        if (Build.VERSION.SDK_INT < 29) return;
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        recCb = new AudioManager.AudioRecordingCallback() {
            @Override public void onRecordingConfigChanged(List<AudioRecordingConfiguration> configs) {
                if (rec == null) return;
                for (AudioRecordingConfiguration c : configs) {
                    if (c.getClientAudioSessionId() != rec.getAudioSessionId()) continue;
                    if (c.isClientSilenced() && silencedAt == 0) { silencedAt = System.currentTimeMillis(); state("interrupted", null); }
                    else if (!c.isClientSilenced() && silencedAt > 0) { addGap(silencedAt, "interrupted (phone call or another app)"); silencedAt = 0; state("recording", null); }
                }
            }
        };
        am.registerAudioRecordingCallback(recCb, null);
    }
    private void unwatchSilencing() {
        if (recCb == null || Build.VERSION.SDK_INT < 29) return;
        ((AudioManager) getSystemService(Context.AUDIO_SERVICE)).unregisterAudioRecordingCallback(recCb);
        recCb = null;
    }

    private void addGap(long from, String reason) {
        int ms = (int) (System.currentTimeMillis() - from);
        try {
            gaps.put(new JSONObject().put("atMs", elapsedMs()).put("ms", ms).put("reason", reason).put("at", new java.util.Date(from).toInstant().toString()));
            emit("gap", new JSONObject().put("atMs", elapsedMs()).put("ms", ms).put("reason", reason));
        } catch (Exception ignored) {}
    }

    private void state(String s, String message) {
        try {
            JSONObject d = new JSONObject().put("state", s).put("elapsedMs", elapsedMs()).put("recordingId", rid)
                .put("input", inputName).put("external", inputExternal).put("filter", filter);
            if (message != null) d.put("message", message);
            emit("state", d);
        } catch (Exception ignored) {}
    }
    private void emit(String name, JSONObject d) { Events e = events; if (e != null) e.onEvent(name, d); }

    /** Stop and wait (max 5 s) for the last chunk to be written. Returns {chunks, durationMs, gaps}. */
    JSONObject stopAndWait() {
        userStopped = true;
        RecorderWatch.ended(this);
        synchronized (done) {
            running = false;
            try { if (worker != null && worker.isAlive()) done.wait(5000); } catch (InterruptedException ignored) {}
        }
        JSONObject r = new JSONObject();
        try { r.put("recordingId", rid).put("chunks", resultChunks).put("durationMs", resultMs).put("gaps", gaps); } catch (Exception ignored) {}
        if (wake != null && wake.isHeld()) wake.release();
        current = null;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
        return r;
    }

    @Override public void onDestroy() {
        if (!userStopped && running && rid != null) { userStopped = true; running = false; RecorderWatch.stopped(this, rid, "Android stopped the recorder"); }
        running = false; if (wake != null && wake.isHeld()) wake.release(); current = null; super.onDestroy(); }
}
