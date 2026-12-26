package app.gaam.planner;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Turns the web app's upcoming reminders into system alarms, and shows them as notifications. */
final class Reminders {
    static final String ACTION = "app.gaam.planner.REMIND";

    // Reminder sounds: our own tunes (res/raw/<name>.ogg, from the repository's sounds/rem_<name>.ogg), the phone's
    // default notification sound, or none (vibration only).
    static final String[] SOUNDS = {"gaam", "chime", "drop", "system", "silent"};
    static final String DEFAULT_SOUND = "gaam";
    /** Channel used before sounds could be chosen (it played the phone's default sound); removed on update. */
    static final String OLD_CHANNEL = "reminders";
    /** Reminder sounds play like calendar reminders: notification volume, Do Not Disturb's "reminders" rule. */
    static final AudioAttributes SOUND_ATTR = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

    private Reminders() { }

    static void scheduleAll(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        SharedPreferences p = Store.prefs(c);
        for (String id : p.getStringSet("alarmIds", new HashSet<>())) am.cancel(pending(c, id, null, null));
        Set<String> ids = new HashSet<>();
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(p.getString("reminders", "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                long at = o.getLong("at");
                if (at <= now) continue;
                String id = o.getString("id");
                set(am, at, pending(c, id, o.optString("title"), o.optString("body")));
                ids.add(id);
            }
        } catch (Exception ignored) { }
        p.edit().putStringSet("alarmIds", ids).apply();
    }

    static void scheduleTest(Context c, String title, String body) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) set(am, System.currentTimeMillis() + 10000, pending(c, "test", title, body));
    }

    private static void set(AlarmManager am, long at, PendingIntent pi) {
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }

    static PendingIntent pending(Context c, String id, String title, String body) {
        Intent i = new Intent(c, ReminderReceiver.class).setAction(ACTION).setData(Uri.parse("gaam://reminder/" + Uri.encode(id)));
        if (title != null) i.putExtra("title", title).putExtra("body", body);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static String sound(Context c) { return validSound(Store.prefs(c).getString("sound", DEFAULT_SOUND)); }

    static String validSound(String s) {
        for (String x : SOUNDS) if (x.equals(s)) return x;
        return DEFAULT_SOUND;
    }

    /** Android never lets an app change a channel's sound once it exists, so each sound has its own channel. */
    static String channelId(String sound) { return "reminders_" + sound; }

    static String channel(Context c) { return channelId(sound(c)); }

    /** null = silent */
    static Uri soundUri(Context c, String sound) {
        switch (sound) {
            case "system": return Settings.System.DEFAULT_NOTIFICATION_URI;
            case "silent": return null;
            default: return Uri.parse("android.resource://" + c.getPackageName() + "/raw/" + sound);
        }
    }

    /** Vibration in the rhythm of each tune (null = the phone's own pattern). */
    static long[] vibration(String sound) {
        switch (sound) {
            case "chime": return new long[]{0, 120, 120, 260};
            case "drop": return new long[]{0, 70, 60, 110};
            case "silent": return new long[]{0, 120, 80, 120, 80, 260};
            case "system": return null;
            default: return new long[]{0, 90, 50, 90, 50, 220}; // gaam: three steps, like the tune
        }
    }

    /** Is the channel's sound still the one we gave it? (The user can change it in the phone's settings.) */
    static boolean sameSound(Context c, String sound, Uri have) {
        Uri want = soundUri(c, sound);
        if (want == null || have == null) return want == have;
        if (want.equals(have)) return true;
        if (!"android.resource".equals(have.getScheme()) || "system".equals(sound)) return false;
        int id = c.getResources().getIdentifier(sound, "raw", c.getPackageName());
        return id != 0 && String.valueOf(id).equals(have.getLastPathSegment());
    }

    /**
     * Heads-up channel for the chosen sound, with vibration in the tune's rhythm. Creating it again is a no-op
     * (the user's own changes are kept). The other sounds' channels, and the one from before sounds could be chosen, are removed.
     */
    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        String s = sound(c);
        NotificationChannel ch = new NotificationChannel(channelId(s), c.getString(R.string.channel_reminders), NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(soundUri(c, s), SOUND_ATTR);
        ch.enableVibration(true);
        long[] v = vibration(s);
        if (v != null) ch.setVibrationPattern(v);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
        for (String x : SOUNDS) if (!x.equals(s) && nm.getNotificationChannel(channelId(x)) != null) nm.deleteNotificationChannel(channelId(x));
        if (nm.getNotificationChannel(OLD_CHANNEL) != null) nm.deleteNotificationChannel(OLD_CHANNEL);
    }

    /** The sound chosen in the app's settings: future reminders ring with it (also when the app is closed). */
    static void setSound(Context c, String sound) {
        Store.prefs(c).edit().putString("sound", validSound(sound)).commit();
        ensureChannel(c);
    }

    private static Ringtone playing;

    /** Plays a reminder sound now (a preview in settings, or an alert inside the open app). */
    static void play(Context c, String sound, boolean vibrate) {
        Context app = c.getApplicationContext();
        String s = validSound(sound);
        synchronized (Reminders.class) {
            if (playing != null) { try { playing.stop(); } catch (Exception ignored) { } playing = null; }
            Uri u = soundUri(app, s);
            if (u != null) {
                try {
                    Ringtone r = RingtoneManager.getRingtone(app, u);
                    if (r != null) { r.setAudioAttributes(SOUND_ATTR); r.play(); playing = r; }
                } catch (Exception ignored) { }
            }
        }
        if (vibrate || "silent".equals(s)) vibrate(app, vibration(s));
    }

    @SuppressWarnings("deprecation")
    static void vibrate(Context c, long[] pattern) {
        Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        long[] p = pattern != null ? pattern : new long[]{0, 250, 250, 250};
        try {
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(p, -1));
            else v.vibrate(p, -1);
        } catch (Exception ignored) { }
    }

    static void show(Context c, String id, String title, String body) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b;
        String s = sound(c);
        if (Build.VERSION.SDK_INT >= 26) {
            ensureChannel(c);
            b = new Notification.Builder(c, channelId(s));
        } else {
            b = new Notification.Builder(c);
            b.setPriority(Notification.PRIORITY_HIGH);
            Uri u = soundUri(c, s);
            if (u != null) b.setSound(u, SOUND_ATTR);
            long[] v = vibration(s);
            if (v != null) b.setVibrate(v);
            b.setDefaults(v == null ? Notification.DEFAULT_LIGHTS | Notification.DEFAULT_VIBRATE : Notification.DEFAULT_LIGHTS);
        }
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 3, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        b.setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(pi);
        try {
            int color = Store.prefs(c).getInt("accColor", 0xFF0E9488);
            b.setColor(color);
        } catch (Exception ignored) { }
        try { nm.notify(id.hashCode(), b.build()); } catch (SecurityException ignored) { }
    }
}
