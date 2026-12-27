package app.gaam.planner;

import android.webkit.JavascriptInterface;

import org.json.JSONArray;

/** Methods the web app can call as window.GaamAndroid.*. They run on a background thread. */
public class Bridge {
    private final MainActivity a;

    Bridge(MainActivity a) { this.a = a; }

    @JavascriptInterface
    public boolean isApp() { return true; }

    @JavascriptInterface
    public String version() {
        try { return a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
    }

    /** Daily summaries for the home-screen widget (JSON, see js/native.js). */
    @JavascriptInterface
    public void updateWidget(String json) {
        Store.prefs(a).edit().putString("widget", json).apply();
        Widget.updateAll(a);
        Widget.scheduleTick(a);
    }

    /** Upcoming reminders [{id, at, title, body}] -> system alarms that fire even when the app is closed. */
    @JavascriptInterface
    public void setReminders(String json) {
        Store.prefs(a).edit().putString("reminders", json).apply();
        Reminders.scheduleAll(a);
        try {
            if (new JSONArray(json).length() > 0) a.runOnUiThread(() -> a.requestNotif(false));
        } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void requestNotif() { a.runOnUiThread(() -> a.requestNotif(true)); }

    /** {notif, canAsk, battery, exact} as JSON: can reminders reach the phone while the app is closed? */
    @JavascriptInterface
    public String notifStatus() { return a.notifStatus(); }

    @JavascriptInterface
    public void fixNotif() { a.runOnUiThread(a::fixNotif); }

    @JavascriptInterface
    public void fixBattery() { a.runOnUiThread(a::fixBattery); }

    /** Reminder sound chosen in the app: gaam | chime | drop | system | silent. */
    @JavascriptInterface
    public void setSound(String id) { Reminders.setSound(a, id); }

    /** Plays a reminder sound now: a preview in settings, or the alert in the open app (with its vibration). */
    @JavascriptInterface
    public void playSound(String id, boolean vibrate) { Reminders.play(a, id, vibrate); }

    @JavascriptInterface
    public void openSoundSettings() { a.runOnUiThread(a::openSoundSettings); }

    @JavascriptInterface
    public void testNotif(String title, String body) {
        a.runOnUiThread(() -> a.requestNotif(false));
        Reminders.scheduleTest(a, title, body, false);
    }

    /** An alarm reminder in 10 seconds (lock the phone to see it ring on the lock screen). */
    @JavascriptInterface
    public void testAlarm(String title, String body) {
        a.runOnUiThread(() -> a.requestNotif(false));
        Reminders.scheduleTest(a, title, body, true);
    }

    /** Test builds only: how long a test alarm rings before it goes quiet by itself. */
    @JavascriptInterface
    public void setTestRingMs(long ms) {
        if ((a.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) Store.prefs(a).edit().putLong("testRingMs", ms).commit();
    }

    /** Words for the ringing screen and alarm notifications: {lang, h12, reminder, stop, snooze, snoozed, missed}. */
    @JavascriptInterface
    public void setAlarmText(String json) { Store.prefs(a).edit().putString("alarmText", json).apply(); }

    /** Android 14+: the switch that lets alarms open on the lock screen. */
    @JavascriptInterface
    public void openFsiSettings() { a.runOnUiThread(a::openFsiSettings); }

    /** Alarm volume is at zero: turn it up (and show the system volume panel). */
    @JavascriptInterface
    public void raiseAlarmVolume() { a.runOnUiThread(a::raiseAlarmVolume); }

    @JavascriptInterface
    public void saveFile(String name, String mime, String content) { a.runOnUiThread(() -> a.saveFile(name, mime, content)); }

    @JavascriptInterface
    public void setBars(String hex, boolean dark) { a.runOnUiThread(() -> a.setBars(hex, dark)); }

    @JavascriptInterface
    public void showKeyboard() { a.runOnUiThread(a::showKeyboard); }
}
