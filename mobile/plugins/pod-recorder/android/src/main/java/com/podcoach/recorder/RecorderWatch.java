package com.podcoach.recorder;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

/**
 * Tells the tech when a recording stops without them pressing Stop, so no visit goes unrecorded by surprise.
 *
 * - While a recording runs, its id is kept in shared preferences ("active").
 * - An inexact alarm checks every ~3 minutes (it also fires in Doze, a few minutes late at worst). If Android
 *   has closed the app, the recorder is gone but "active" is still set: the alarm posts a loud notification,
 *   "Whole-Home Coach stopped recording. Tap to continue", and remembers the interruption for the app to show.
 * - The recorder calls {@link #stopped} itself when the microphone fails mid-visit.
 * Android 14+ does not let an app restart the microphone from the background, so the tech's tap is needed.
 */
public class RecorderWatch extends BroadcastReceiver {
    static final String PREFS = "whcoach_recorder";
    static final String ALERT_CHANNEL = "whcoach_recording_alerts";
    static final int ALERT_ID = 4108;
    private static final long EVERY_MS = 3 * 60 * 1000L;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static void began(Context c, String rid) {
        prefs(c).edit().putString("active", rid).putLong("activeSince", System.currentTimeMillis()).remove("interrupted").apply();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(ALERT_ID);
        schedule(c);
    }

    static void ended(Context c) {
        prefs(c).edit().remove("active").apply();
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pending(c));
    }

    /** The recording stopped without the tech asking: alert them and keep a note for the app. */
    static void stopped(Context c, String rid, String reason) {
        try {
            JSONObject note = new JSONObject().put("recordingId", rid).put("reason", reason).put("at", System.currentTimeMillis());
            prefs(c).edit().putString("interrupted", note.toString()).remove("active").apply();
        } catch (Exception ignored) {}
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pending(c));
        alert(c, reason);
    }

    /** The last unexpected stop, if any; cleared once read. */
    static JSONObject takeInterrupted(Context c) {
        String s = prefs(c).getString("interrupted", null);
        if (s == null) return null;
        prefs(c).edit().remove("interrupted").apply();
        try { return new JSONObject(s); } catch (Exception e) { return null; }
    }

    private static PendingIntent pending(Context c) {
        Intent i = new Intent(c, RecorderWatch.class).setAction(c.getPackageName() + ".RECORDER_CHECK");
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long at = SystemClock.elapsedRealtime() + EVERY_MS;
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending(c));
        else am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pending(c));
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String rid = prefs(c).getString("active", null);
        if (rid == null) return;                                   // nothing recording: stop checking
        RecordingService s = RecordingService.current();
        if (s != null && rid.equals(RecordingService.activeRecordingId()) && s.isHealthy()) { schedule(c); return; }
        stopped(c, rid, s == null ? "The phone closed Whole-Home Coach while it was recording" : "The microphone stopped working");
    }

    static void alert(Context c, String reason) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(ALERT_CHANNEL, "Recording stopped", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Shown when a visit recording stops without you pressing Stop");
            nm.createNotificationChannel(ch);
        }
        Intent launch = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent pi = launch == null ? null : PendingIntent.getActivity(c, 1, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new NotificationCompat.Builder(c, ALERT_CHANNEL)
            .setContentTitle("Whole-Home Coach stopped recording")
            .setContentText(reason + ". Tap to continue recording this visit.")
            .setStyle(new NotificationCompat.BigTextStyle().bigText(reason + ". Tap to open Whole-Home Coach and turn recording back on."))
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setDefaults(Notification.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build();
        try { nm.notify(ALERT_ID, n); } catch (SecurityException ignored) {}   // notifications not allowed
    }
}
