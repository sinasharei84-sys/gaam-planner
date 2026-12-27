package app.gaam.planner;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.inputmethod.InputMethodManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Hosts the Gaam web app (bundled in assets/www) in a WebView served from a secure https origin,
 * so IndexedDB, ES modules and fetch behave exactly as in the browser version.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/www/index.html";
    static final int REQ_FILE = 11, REQ_SAVE = 12, REQ_NOTIF = 13;

    WebView web;
    /** On screen now (an alarm then opens its ringing screen straight away). */
    static volatile boolean visible;
    private ValueCallback<Uri[]> fileCb;
    private String pendingSave;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        SharedPreferences p = Store.prefs(this);
        int bg = p.getInt("barColor", Color.rgb(244, 246, 245));
        getWindow().getDecorView().setBackgroundColor(bg);

        // Test builds only: lets the CI emulator test drive the page through the DevTools protocol.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(bg);
        web.setVerticalScrollBarEnabled(false);   // no scrollbar line at the side
        web.setHorizontalScrollBarEnabled(false);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);

        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.addJavascriptInterface(new Bridge(this), "GaamAndroid");
        Reminders.ensureChannel(this); // so the reminder channel exists (and shows in system settings) from the first run
        AlarmService.ensureChannel(this);

        if (state != null && web.restoreState(state) != null) return;
        web.loadUrl(START);
        handleAction(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAction(intent);
    }

    /** The widget's + button opens the app straight into the quick-add field. */
    private void handleAction(Intent intent) {
        if (intent == null || !"add".equals(intent.getStringExtra("action"))) return;
        intent.removeExtra("action");
        web.postDelayed(() -> web.evaluateJavascript(
                "(function f(n){if(window.gaam&&gaam.quickAdd){gaam.quickAdd()}else if(n<80){setTimeout(function(){f(n+1)},100)}})(0)", null), 150);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        web.onResume();
        tellPage(); // back from system settings: the page re-reads notifStatus()
        // an alarm is ringing but its screen isn't showing (e.g. notifications are off): show it
        if (AlarmService.id != null) {
            try { startActivity(new Intent(this, AlarmActivity.class)); } catch (Exception ignored) { }
        }
    }

    @Override
    protected void onPause() {
        // Leaving the app: hand any reminder change still waiting in the page to the system right now,
        // in case the app is closed before the page's short timer would have run.
        visible = false;
        web.evaluateJavascript("window.gaam&&gaam.flushNative&&gaam.flushNative()", null);
        web.onPause();
        super.onPause();
    }

    void tellPage() { if (web != null) web.evaluateJavascript("dispatchEvent(new Event('gaamnative'))", null); }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req == REQ_NOTIF) { Reminders.scheduleAll(this); tellPage(); }
    }

    private boolean notifPermission() {
        return Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean channelOn() {
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = nm == null ? null : nm.getNotificationChannel(Reminders.channel(this));
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /** Will the reminder channel make its sound? ok | muted (no sound in the phone's settings) | changed (another sound chosen there) */
    private String channelSound() {
        if (Build.VERSION.SDK_INT < 26) return "ok";
        NotificationManager nm = getSystemService(NotificationManager.class);
        String s = Reminders.sound(this);
        NotificationChannel ch = nm == null ? null : nm.getNotificationChannel(Reminders.channelId(s));
        if (ch == null || "silent".equals(s)) return "ok";
        if (ch.getImportance() < NotificationManager.IMPORTANCE_DEFAULT || ch.getSound() == null) return "muted";
        return Reminders.sameSound(this, s, ch.getSound()) ? "ok" : "changed";
    }

    /** Can the system dialog still be shown? (Android stops showing it after the user says no twice.) */
    private boolean canAskNotif() {
        return Build.VERSION.SDK_INT >= 33 && !notifPermission()
                && (!Store.prefs(this).getBoolean("askedNotif", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS));
    }

    /**
     * What reminders need to reach the phone while the app is closed, and to be heard:
     * {notif, canAsk, battery, exact, sound, ch (channelSound), vol (notification volume), ringer (normal|vibrate|silent), dnd}.
     */
    String notifStatus() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        PowerManager pm = getSystemService(PowerManager.class);
        AlarmManager am = getSystemService(AlarmManager.class);
        AudioManager au = getSystemService(AudioManager.class);
        boolean on = notifPermission() && (nm == null || nm.areNotificationsEnabled()) && channelOn();
        int ringer = au == null ? AudioManager.RINGER_MODE_NORMAL : au.getRingerMode();
        try {
            return new JSONObject()
                    .put("notif", on)
                    .put("canAsk", canAskNotif())
                    .put("battery", pm == null || pm.isIgnoringBatteryOptimizations(getPackageName()))
                    .put("exact", Build.VERSION.SDK_INT < 31 || am == null || am.canScheduleExactAlarms())
                    .put("sound", Reminders.sound(this))
                    .put("ch", channelSound())
                    .put("vol", au == null ? 1 : au.getStreamVolume(AudioManager.STREAM_NOTIFICATION))
                    .put("ringer", ringer == AudioManager.RINGER_MODE_SILENT ? "silent" : ringer == AudioManager.RINGER_MODE_VIBRATE ? "vibrate" : "normal")
                    .put("dnd", nm != null && nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL)
                    .put("fsi", Build.VERSION.SDK_INT < 34 || nm == null || nm.canUseFullScreenIntent())
                    .put("avol", au == null ? 1 : au.getStreamVolume(AudioManager.STREAM_ALARM))
                    .toString();
        } catch (Exception e) { return "null"; }
    }

    /** The reminder channel's page in the phone's settings (its sound, vibration, pop-up style). */
    void openSoundSettings() {
        Intent i = Build.VERSION.SDK_INT >= 26
                ? new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID, Reminders.channel(this))
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
        try { startActivity(i); }
        catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
        }
    }

    /** Android 14+: "full screen notifications" for this app, so alarms open over the lock screen. */
    void openFsiSettings() {
        Intent i = Build.VERSION.SDK_INT >= 34
                ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getPackageName()))
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
        try { startActivity(i); }
        catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
        }
    }

    void raiseAlarmVolume() {
        AudioManager au = getSystemService(AudioManager.class);
        if (au == null) return;
        try {
            int max = au.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            au.setStreamVolume(AudioManager.STREAM_ALARM, Math.max(1, Math.round(max * 0.6f)), AudioManager.FLAG_SHOW_UI);
        } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_SOUND_SETTINGS)); } catch (Exception ignored) { }
        }
        tellPage();
    }

    /** Turn notifications on: the system dialog if Android still allows it, otherwise the app's notification settings. */
    void fixNotif() {
        if (canAskNotif()) {
            Store.prefs(this).edit().putBoolean("askedNotif", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
            return;
        }
        Intent i;
        if (Build.VERSION.SDK_INT >= 26 && notifPermission() && !channelOn())
            i = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID, Reminders.channel(this));
        else if (Build.VERSION.SDK_INT >= 26)
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        else i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
        try { startActivity(i); }
        catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
        }
    }

    /** Ask to be left out of battery optimisation (Samsung and others may otherwise hold back alarms of "sleeping" apps). */
    @SuppressWarnings("BatteryLife")
    void fixBattery() {
        try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); }
        catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) { }
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /**
     * Back asks the page first (window.gaam.nativeBack): it closes an open sheet, returns to Today,
     * then shows "press back again to exit". Only a second press within 2.5 s leaves the app.
     * If the page doesn't answer quickly (not loaded yet), back leaves as usual.
     */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        final boolean[] answered = {false};
        final Runnable leave = () -> { if (!answered[0]) { answered[0] = true; moveTaskToBack(true); } };
        web.postDelayed(leave, 700);
        web.evaluateJavascript("(function(){try{return window.gaam&&gaam.nativeBack?gaam.nativeBack():'exit'}catch(e){return 'exit'}})()", v -> {
            if (answered[0]) return;
            answered[0] = true;
            web.removeCallbacks(leave);
            if (v == null || v.contains("exit")) moveTaskToBack(true);
        });
    }

    // ---------- called from Bridge (on the UI thread) ----------
    void saveFile(String name, String mime, String content) {
        pendingSave = content;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
        i.putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(i, REQ_SAVE); } catch (Exception e) { toast(e.getMessage()); }
    }

    void setBars(String hex, boolean dark) {
        int c;
        try { c = Color.parseColor(hex); } catch (Exception e) { return; }
        Store.prefs(this).edit().putInt("barColor", c).apply();
        Window w = getWindow();
        w.setStatusBarColor(c);
        w.setNavigationBarColor(c);
        w.getDecorView().setBackgroundColor(c);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController ic = w.getInsetsController();
            if (ic != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                ic.setSystemBarsAppearance(dark ? 0 : mask, mask);
            }
        } else {
            View d = w.getDecorView();
            int f = d.getSystemUiVisibility();
            int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            d.setSystemUiVisibility(dark ? (f & ~light) : (f | light));
        }
    }

    void showKeyboard() {
        web.requestFocus();
        InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (imm != null) imm.showSoftInput(web, InputMethodManager.SHOW_IMPLICIT);
    }

    /** Ask for the notification permission (Android 13+) the first time reminders are set, or when asked. */
    void requestNotif(boolean explicit) {
        if (Build.VERSION.SDK_INT < 33) { if (explicit) toast(getString(R.string.notif_on)); return; }
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            if (explicit) toast(getString(R.string.notif_on));
            return;
        }
        SharedPreferences p = Store.prefs(this);
        if (!explicit && p.getBoolean("askedNotif", false)) return;
        p.edit().putBoolean("askedNotif", true).apply();
        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
    }

    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_FILE) {
            Uri u = (res == RESULT_OK && data != null) ? data.getData() : null;
            if (fileCb != null) fileCb.onReceiveValue(u != null ? new Uri[]{u} : null);
            fileCb = null;
        } else if (req == REQ_SAVE) {
            String content = pendingSave;
            pendingSave = null;
            if (res != RESULT_OK || data == null || data.getData() == null || content == null) return;
            try (OutputStream os = getContentResolver().openOutputStream(data.getData(), "wt")) {
                os.write(content.getBytes(StandardCharsets.UTF_8));
                toast(getString(R.string.saved));
            } catch (Exception e) {
                toast(e.getMessage());
            }
        }
    }

    // ---------- serving the bundled web app ----------
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html");
        MIME.put("js", "text/javascript");
        MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("webmanifest", "application/manifest+json");
        MIME.put("png", "image/png");
        MIME.put("svg", "image/svg+xml");
        MIME.put("woff2", "font/woff2");
        MIME.put("txt", "text/plain");
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath();
            if (path == null || path.equals("/") || path.equals("/www/") || path.equals("/www")) path = "/www/index.html";
            String asset = path.substring(1);
            String ext = asset.contains(".") ? asset.substring(asset.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
            String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
            boolean text = mime.startsWith("text/") || mime.contains("json") || mime.contains("svg");
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            try {
                InputStream in = getAssets().open(asset);
                return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", headers, in);
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (HOST.equals(u.getHost())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileCb != null) fileCb.onReceiveValue(null);
            fileCb = cb;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            try {
                startActivityForResult(Intent.createChooser(i, null), REQ_FILE);
            } catch (Exception e) {
                fileCb = null;
                return false;
            }
            return true;
        }
    }
}
