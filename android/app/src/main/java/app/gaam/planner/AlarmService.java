package app.gaam.planner;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.Calendar;

/**
 * Rings a reminder that was set to ring as an alarm. The chosen tune loops on the alarm volume, starting soft
 * and getting louder over half a minute, with vibration, until it is turned off or snoozed: on the ringing screen
 * (shown over the lock screen), with the notification's buttons, or by swiping the notification away.
 * After RING_MS it goes quiet by itself and the notification stays as "missed".
 */
public class AlarmService extends Service {
    static final String START = "app.gaam.planner.ALARM_START";
    static final String STOP = "app.gaam.planner.ALARM_STOP";
    static final String SNOOZE = "app.gaam.planner.ALARM_SNOOZE";
    static final String CHANNEL = "alarms";
    static final int NOTIF_ID = 7301;
    static final long RING_MS = 5 * 60_000L;
    static final int SNOOZE_MIN = 10;
    /** Alarm volume, and Do Not Disturb's "alarms" rule (on by default), like the phone's own alarm clock. */
    static final AudioAttributes ALARM_ATTR = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

    /** The alarm ringing now (id null = none), for the ringing screen. */
    static volatile String id, title, body;
    static volatile long since;
    private static AlarmService running;

    private MediaPlayer mp;
    private Vibrator vib;
    private AudioManager au;
    private AudioFocusRequest focus;
    private PowerManager.WakeLock wake;
    private final Handler h = new Handler(Looper.getMainLooper());
    private float vol;

    // soft start: 35% -> 100% over 30 s (stays low during a phone call)
    private final Runnable ramp = new Runnable() {
        @Override public void run() {
            if (mp == null) return;
            if (!inCall() && vol < 1f) {
                vol = Math.min(1f, vol + 0.65f / 30f);
                try { mp.setVolume(vol, vol); } catch (Exception ignored) { }
            }
            if (vol < 1f) h.postDelayed(this, 1000);
        }
    };
    private final Runnable timeout = () -> quiet(true);

    /** From the alarm's broadcast: ring now. false if Android didn't allow it (the caller then shows a notification). */
    static boolean start(Context c, String id, String title, String body) {
        Intent i = new Intent(c, AlarmService.class).setAction(START).putExtra("id", id).putExtra("title", title).putExtra("body", body);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
            return true;
        } catch (Exception e) { return false; }
    }

    /** STOP or SNOOZE, from the ringing screen or the notification's buttons. */
    static void act(Context c, String action) {
        AlarmService s = running;
        if (s != null) {
            Runnable r = () -> { if (SNOOZE.equals(action)) s.snooze(); else s.quiet(false); };
            // right away on the main thread (a button on the ringing screen), so the app never sees it still ringing
            if (Looper.myLooper() == Looper.getMainLooper()) r.run(); else s.h.post(r);
            return;
        }
        // the service is already gone (e.g. the process was killed): just clear what is left on screen
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIF_ID);
        id = null;
        AlarmActivity.close();
    }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        au = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int startId) {
        if (i == null || !START.equals(i.getAction())) {
            if (i != null && SNOOZE.equals(i.getAction())) snooze(); else quiet(false);
            return START_NOT_STICKY;
        }
        String nid = i.getStringExtra("id");
        // another alarm still ringing: it becomes a "missed" notification, the new one rings
        if (id != null && !id.equals(nid)) missed(id, title, body, (id + "").hashCode());
        id = nid == null ? "alarm" : nid;
        title = i.getStringExtra("title");
        body = i.getStringExtra("body");
        since = System.currentTimeMillis();
        ensureChannel(this);
        Notification n = ringing();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIF_ID, n);
        } catch (Exception e) {
            // not allowed to ring in the background: fall back to an insistent notification
            id = null;
            Reminders.show(this, nid == null ? "alarm" : nid, title, body, true);
            stopSelf();
            return START_NOT_STICKY;
        }
        ring();
        h.removeCallbacks(timeout);
        h.postDelayed(timeout, ringMs());
        // the app is on screen: show the ringing screen right away (otherwise the notification opens it on the lock screen)
        if (MainActivity.visible) {
            try { startActivity(new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { }
        }
        AlarmActivity.refresh();
        return START_NOT_STICKY;
    }

    /** How long it rings before going quiet. Test builds can shorten it for test alarms (for the emulator test). */
    private long ringMs() {
        if (id != null && id.startsWith("testalarm") && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0)
            return Math.max(3000, Store.prefs(this).getLong("testRingMs", RING_MS));
        return RING_MS;
    }

    @Override
    public void onDestroy() {
        silence();
        if (running == this) running = null;
        super.onDestroy();
    }

    // ---------- sound & vibration ----------
    private boolean inCall() {
        if (au == null) return false;
        int m = au.getMode();
        return m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION;
    }

    /** The looping alarm version of each tune (res/raw/alarm_<name>.ogg), or the phone's alarm sound. null = vibrate only. */
    static Uri alarmUri(Context c, String sound) {
        switch (sound) {
            case "silent": return null;
            case "system": {
                Uri u = RingtoneManager.getActualDefaultRingtoneUri(c, RingtoneManager.TYPE_ALARM);
                return u != null ? u : Settings.System.DEFAULT_ALARM_ALERT_URI;
            }
            default: return Uri.parse("android.resource://" + c.getPackageName() + "/raw/alarm_" + sound);
        }
    }

    private boolean play(Uri u) {
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(ALARM_ATTR);
            mp.setDataSource(this, u);
            mp.setLooping(true);
            mp.prepare();
            vol = inCall() ? 0.12f : 0.35f;
            mp.setVolume(vol, vol);
            mp.start();
            h.removeCallbacks(ramp);
            h.postDelayed(ramp, 1000);
            return true;
        } catch (Exception e) {
            if (mp != null) { try { mp.release(); } catch (Exception ignored) { } mp = null; }
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private void ring() {
        silence();
        String s = Reminders.sound(this);
        if (au != null) {
            if (Build.VERSION.SDK_INT >= 26) {
                focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(ALARM_ATTR).build();
                au.requestAudioFocus(focus);
            } else au.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
        }
        Uri u = alarmUri(this, s);
        if (u != null && !play(u) && !"gaam".equals(s)) play(alarmUri(this, "gaam"));
        // vibration in the tune's rhythm, then a pause, over and over
        long[] v = Reminders.vibration(s);
        if (v == null) v = new long[]{0, 500, 700};
        long[] p = new long[v.length + 1];
        System.arraycopy(v, 0, p, 0, v.length);
        p[v.length] = 1100;
        if (vib != null && vib.hasVibrator()) {
            try {
                if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createWaveform(p, 0), ALARM_ATTR);
                else vib.vibrate(p, 0, ALARM_ATTR);
            } catch (Exception ignored) { }
        }
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gaam:alarm");
            wake.acquire(RING_MS + 10_000);
        }
    }

    @SuppressWarnings("deprecation")
    private void silence() {
        h.removeCallbacks(ramp);
        if (mp != null) { try { mp.stop(); } catch (Exception ignored) { } try { mp.release(); } catch (Exception ignored) { } mp = null; }
        if (vib != null) { try { vib.cancel(); } catch (Exception ignored) { } }
        if (au != null) {
            if (Build.VERSION.SDK_INT >= 26) { if (focus != null) au.abandonAudioFocusRequest(focus); }
            else au.abandonAudioFocus(null);
        }
        focus = null;
        if (wake != null && wake.isHeld()) { try { wake.release(); } catch (Exception ignored) { } }
        wake = null;
    }

    /** Turned off (missed = false) or went quiet by itself after RING_MS (missed = true). */
    @SuppressWarnings("deprecation")
    void quiet(boolean missed) {
        h.removeCallbacks(timeout);
        silence();
        String mid = id, mt = title, mb = body;
        id = null;
        if (Build.VERSION.SDK_INT >= 24) stopForeground(missed ? STOP_FOREGROUND_DETACH : STOP_FOREGROUND_REMOVE);
        else stopForeground(!missed);
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (missed && mid != null) missed(mid, mt, mb, NOTIF_ID);
        else if (nm != null) nm.cancel(NOTIF_ID);
        AlarmActivity.close();
        Widget.updateAll(this);
        stopSelf();
    }

    void snooze() {
        String sid = id, st = title, sb = body;
        if (sid == null) { quiet(false); return; }
        quiet(false);
        long at = System.currentTimeMillis() + SNOOZE_MIN * 60_000L;
        Reminders.snooze(this, sid, st, sb, at);
        try { Toast.makeText(this, text(this, "snoozed", "Rings again at {t}").replace("{t}", clock(this, at)), Toast.LENGTH_LONG).show(); } catch (Exception ignored) { }
    }

    // ---------- notification ----------
    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        // the sound comes from this service (so it keeps ringing when the notification shade is opened): the channel is silent
        NotificationChannel ch = new NotificationChannel(CHANNEL, c.getString(R.string.channel_alarms), NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    private PendingIntent action(String a, int code) {
        Intent i = new Intent(this, ReminderReceiver.class).setAction(a);
        return PendingIntent.getBroadcast(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("deprecation")
    private Notification.Builder builder() {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, CHANNEL);
        else { b = new Notification.Builder(this); b.setPriority(Notification.PRIORITY_MAX); }
        b.setSmallIcon(R.drawable.ic_alarm).setVisibility(Notification.VISIBILITY_PUBLIC).setShowWhen(true);
        try { b.setColor(Store.prefs(this).getInt("accColor", 0xFF0E9488)); } catch (Exception ignored) { }
        return b;
    }

    private Notification ringing() {
        Intent screen = new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent full = PendingIntent.getActivity(this, 5, screen, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String b = body == null || body.isEmpty() || body.equals(title) ? clock(this, since) : clock(this, since) + " · " + body;
        return builder()
                .setContentTitle(title == null ? "" : title)
                .setContentText(b)
                .setCategory(Notification.CATEGORY_ALARM)
                .setOngoing(true)
                .setAutoCancel(false)
                .setWhen(since)
                .setFullScreenIntent(full, true)
                .setContentIntent(full)
                .setDeleteIntent(action(STOP, 21))
                .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_alarm), text(this, "snooze", "Snooze " + SNOOZE_MIN + " min"), action(SNOOZE, 22)).build())
                .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_alarm), text(this, "stop", "Turn off"), action(STOP, 23)).build())
                .build();
    }

    /** What is left after an alarm went unanswered: a quiet notification that opens the app. */
    private void missed(String mid, String mt, String mb, int nid) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 3, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = builder()
                .setContentTitle(mt == null ? "" : mt)
                .setContentText(text(this, "missed", "Missed alarm") + " · " + clock(this, since))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .setWhen(since)
                .setContentIntent(pi)
                .build();
        try { nm.notify(nid, n); } catch (SecurityException ignored) { }
    }

    // ---------- words & clock, as the app shows them (sent by the page, see js/native.js) ----------
    static JSONObject words(Context c) {
        try { return new JSONObject(Store.prefs(c).getString("alarmText", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static String text(Context c, String key, String fallback) {
        String s = words(c).optString(key, "");
        return s.isEmpty() ? fallback : s;
    }

    /** 08:30 with Persian digits in Persian, 8:30 AM in English (the app's own style). */
    static String clock(Context c, long ms) {
        JSONObject w = words(c);
        boolean fa = "fa".equals(w.optString("lang", "en"));
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(ms);
        int hh = k.get(Calendar.HOUR_OF_DAY), mm = k.get(Calendar.MINUTE);
        String s;
        if (w.optBoolean("h12", !fa)) s = (hh % 12 == 0 ? 12 : hh % 12) + ":" + (mm < 10 ? "0" : "") + mm + (hh < 12 ? " AM" : " PM");
        else s = (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
        if (!fa) return s;
        StringBuilder b = new StringBuilder();
        for (char ch : s.toCharArray()) b.append(ch >= '0' && ch <= '9' ? (char) ('۰' + (ch - '0')) : ch);
        return b.toString();
    }
}
