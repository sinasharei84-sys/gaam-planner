package app.gaam.planner;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Turns the web app's upcoming reminders into system alarms, and shows them as notifications. */
final class Reminders {
    static final String CHANNEL = "reminders";
    static final String ACTION = "app.gaam.planner.REMIND";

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

    /** Heads-up channel with sound and vibration (creating it again is a no-op; the user's own changes are kept). */
    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, c.getString(R.string.channel_reminders), NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    static void show(Context c, String id, String title, String body) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            ensureChannel(c);
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = new Notification.Builder(c);
            b.setPriority(Notification.PRIORITY_HIGH);
            b.setDefaults(Notification.DEFAULT_ALL);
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
