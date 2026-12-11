package com.podcoach.recorder;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONObject;

/**
 * JavaScript: Capacitor.Plugins.PodRecorder (same API as iOS)
 *   checkMic() / requestMic() -> {mic}
 *   start({recordingId, uploadUrl, uploadToken, chunkSeconds?, bitrate?, pcm?, filter?})
 *     filter (default true): voice-call mic source + noise suppressor + automatic gain
 *   stop() -> {recordingId, chunks, durationMs, gaps}
 *   status(), setPcm({on}), flush(), micInfo() -> {input, external, inputs}
 * Events: state, chunk, upload, uploaded, gap, pcm, level
 */
@CapacitorPlugin(
    name = "PodRecorder",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class PodRecorderPlugin extends Plugin {

    @Override
    public void load() {
        RecordingService.Events ev = (name, data) -> {
            try { notifyListeners(name, JSObject.fromJSONObject(data)); } catch (Exception ignored) {}
        };
        RecordingService.setEvents(ev);
        ChunkUploader up = ChunkUploader.get(getContext());
        up.setListener(ev::onEvent);
        up.resumeAll();
    }

    @Override protected void handleOnResume() { RecordingService.setVisible(true); }
    @Override protected void handleOnPause() { RecordingService.setVisible(false); }

    private String mic() {
        PermissionState s = getPermissionState("microphone");
        return s == PermissionState.GRANTED ? "granted" : s == PermissionState.DENIED ? "denied" : "prompt";
    }

    @PluginMethod
    public void checkMic(PluginCall call) { JSObject r = new JSObject(); r.put("mic", mic()); call.resolve(r); }

    @PluginMethod
    public void requestMic(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) requestPermissionForAliases(new String[] { "microphone", "notifications" }, call, "micDone");
        else requestPermissionForAlias("microphone", call, "micDone");
    }

    @PermissionCallback
    private void micDone(PluginCall call) { checkMic(call); }

    @PluginMethod
    public void start(PluginCall call) {
        String rid = call.getString("recordingId"), url = call.getString("uploadUrl"), token = call.getString("uploadToken");
        if (rid == null || url == null || token == null) { call.reject("recordingId, uploadUrl and uploadToken are required"); return; }
        if (!"granted".equals(mic())) { call.reject("Microphone not allowed", "MIC_DENIED"); return; }
        if (RecordingService.activeRecordingId() != null) { call.reject("Already recording", "BUSY"); return; }
        RecordingService.setPcm(Boolean.TRUE.equals(call.getBoolean("pcm", true)));
        ChunkUploader up = ChunkUploader.get(getContext());
        up.begin(rid, url, token);
        Intent i = new Intent(getContext(), RecordingService.class);
        i.putExtra("recordingId", rid);
        i.putExtra("dir", up.dir(rid).getAbsolutePath());
        i.putExtra("chunkSeconds", call.getInt("chunkSeconds", 30));
        i.putExtra("bitrate", call.getInt("bitrate", 32000));
        i.putExtra("filter", !Boolean.FALSE.equals(call.getBoolean("filter", true)));
        try {
            ContextCompat.startForegroundService(getContext(), i);
        } catch (Exception e) {
            up.finish(rid, 0, 0, null);
            call.reject("Could not start recording: " + e.getMessage(), "START_FAILED");
            return;
        }
        JSObject r = new JSObject();
        r.put("recordingId", rid);
        r.put("startedAt", java.time.Instant.now().toString());
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        RecordingService s = RecordingService.current();
        if (s == null) { JSObject r = new JSObject(); r.put("stopped", false); call.resolve(r); return; }
        // waiting for the last chunk takes up to a few hundred ms: keep it off the main thread
        new Thread(() -> {
            JSONObject res = s.stopAndWait();
            ChunkUploader.get(getContext()).finish(res.optString("recordingId"), res.optInt("chunks"), res.optInt("durationMs"), res.optJSONArray("gaps"));
            try { JSObject r = JSObject.fromJSONObject(res); r.put("stopped", true); call.resolve(r); }
            catch (Exception e) { call.resolve(); }
        }).start();
    }

    @PluginMethod
    public void status(PluginCall call) {
        RecordingService s = RecordingService.current();
        JSObject r = new JSObject();
        r.put("state", s == null ? "idle" : "recording");
        r.put("mic", mic());
        if (s != null) {
            r.put("recordingId", RecordingService.activeRecordingId()); r.put("elapsedMs", s.elapsedMs());
            r.put("input", s.inputName()); r.put("external", s.inputExternal()); r.put("filter", s.filterOn());
        }
        r.put("pending", ChunkUploader.get(getContext()).pending());
        call.resolve(r);
    }

    @PluginMethod
    public void setPcm(PluginCall call) { RecordingService.setPcm(Boolean.TRUE.equals(call.getBoolean("on", true))); call.resolve(); }

    @PluginMethod
    public void micInfo(PluginCall call) {
        JSObject r = new JSObject();
        com.getcapacitor.JSArray list = new com.getcapacitor.JSArray();
        String use = "Built-in microphone"; boolean ext = false;
        if (Build.VERSION.SDK_INT >= 23) {
            android.media.AudioManager am = (android.media.AudioManager) getContext().getSystemService(android.content.Context.AUDIO_SERVICE);
            for (android.media.AudioDeviceInfo d : am.getDevices(android.media.AudioManager.GET_DEVICES_INPUTS)) {
                int t = d.getType();
                JSObject o = new JSObject(); o.put("name", String.valueOf(d.getProductName())); o.put("type", t); list.put(o);
                boolean plug = t == android.media.AudioDeviceInfo.TYPE_USB_DEVICE || t == android.media.AudioDeviceInfo.TYPE_USB_HEADSET || t == android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET;
                if (plug && !ext) { ext = true; use = String.valueOf(d.getProductName()); }
            }
        }
        r.put("input", use); r.put("external", ext); r.put("inputs", list);
        call.resolve(r);
    }

    @PluginMethod
    public void flush(PluginCall call) { ChunkUploader.get(getContext()).flush(); call.resolve(); }

    /**
     * Battery: Android (and Samsung, Xiaomi, Motorola... more so) may close apps that run in the background.
     * Whole-Home Coach asks to be left alone while it records. {ignoring, manufacturer, sdk}
     */
    @PluginMethod
    public void batteryStatus(PluginCall call) {
        JSObject r = new JSObject();
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= 23) {
            android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        boolean bgRestricted = false;
        if (Build.VERSION.SDK_INT >= 28) {
            android.app.ActivityManager am = (android.app.ActivityManager) getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
            bgRestricted = am != null && am.isBackgroundRestricted();
        }
        r.put("ignoring", ignoring); r.put("restricted", bgRestricted);
        r.put("manufacturer", Build.MANUFACTURER); r.put("model", Build.MODEL); r.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(r);
    }

    /** Shows Android's "Let Whole-Home Coach run in the background?" prompt (falls back to the battery settings list). */
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        if (Build.VERSION.SDK_INT < 23) { call.resolve(); return; }
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            i.setData(android.net.Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            try { Intent i = new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); }
            catch (Exception ignored) {}
        }
        call.resolve();
    }

    /** Opens this app's page in Android Settings (battery "Unrestricted", notifications). */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(android.net.Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) {}
        call.resolve();
    }

    /** Recordings the server refused go back in the upload line (Settings > Try again). */
    @PluginMethod
    public void retryParked(PluginCall call) { ChunkUploader.get(getContext()).retryParked(); call.resolve(); }

    /** The last recording that stopped without the tech pressing Stop, if any (read once). */
    @PluginMethod
    public void lastInterruption(PluginCall call) {
        JSONObject n = RecorderWatch.takeInterrupted(getContext());
        try { call.resolve(n == null ? new JSObject() : JSObject.fromJSONObject(n)); } catch (Exception e) { call.resolve(new JSObject()); }
    }
}
