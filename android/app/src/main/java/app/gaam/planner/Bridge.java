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
        Reminders.scheduleTest(a, title, body);
    }

    @JavascriptInterface
    public void saveFile(String name, String mime, String content) { a.runOnUiThread(() -> a.saveFile(name, mime, content)); }

    @JavascriptInterface
    public void setBars(String hex, boolean dark) { a.runOnUiThread(() -> a.setBars(hex, dark)); }

    @JavascriptInterface
    public void showKeyboard() { a.runOnUiThread(a::showKeyboard); }
}
