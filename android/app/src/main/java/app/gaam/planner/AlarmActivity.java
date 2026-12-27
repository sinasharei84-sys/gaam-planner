package app.gaam.planner;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * The ringing screen of an alarm reminder: shown over the lock screen (it doesn't unlock the phone), in the app's
 * colours and language. Two big buttons: turn off, or ring again in 10 minutes. Back does nothing, so a stray
 * press can't silence it by accident; the notification's buttons do the same as these.
 */
public class AlarmActivity extends Activity {
    private static WeakReference<AlarmActivity> current = new WeakReference<>(null);
    private final Handler h = new Handler(Looper.getMainLooper());
    private TextView time, title, body;
    private ValueAnimator pulse;
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (time != null) time.setText(AlarmService.clock(AlarmActivity.this, System.currentTimeMillis()));
            h.postDelayed(this, 1000);
        }
    };

    static void close() {
        AlarmActivity a = current.get();
        if (a != null) a.runOnUiThread(a::finish);
    }

    static void refresh() {
        AlarmActivity a = current.get();
        if (a != null) a.runOnUiThread(a::fill);
    }

    private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }

    private static int color(JSONObject c, String k, int fb) {
        try { return Color.parseColor(c.getString(k)); } catch (Exception e) { return fb; }
    }

    private static int mix(int a, int b, float t) {
        return Color.rgb(Math.round(Color.red(a) * t + Color.red(b) * (1 - t)), Math.round(Color.green(a) * t + Color.green(b) * (1 - t)), Math.round(Color.blue(a) * t + Color.blue(b) * (1 - t)));
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = new WeakReference<>(this);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_ALARM);

        // the app's colours (as last sent to the widget) and words
        SharedPreferences p = Store.prefs(this);
        JSONObject w, c;
        try { w = new JSONObject(p.getString("widget", "{}")); } catch (Exception e) { w = new JSONObject(); }
        c = w.optJSONObject("colors");
        if (c == null) c = new JSONObject();
        boolean dark = w.optBoolean("dark", false);
        int bg = p.getInt("barColor", dark ? 0xFF101413 : 0xFFF4F6F5);
        int acc = color(c, "acc", 0xFF0E9488), ink = color(c, "ink", dark ? 0xFFE8EEEC : 0xFF18201E), ink2 = color(c, "ink2", 0xFF6B7A76);
        int surface = color(c, "surface", dark ? 0xFF1B2220 : 0xFFFFFFFF), line = color(c, "line", dark ? 0xFF2C3532 : 0xFFE3E9E7);
        JSONObject words = AlarmService.words(this);
        boolean rtl = "fa".equals(words.optString("lang", "en"));
        int top = mix(acc, bg, dark ? 0.30f : 0.20f);

        Window win = getWindow();
        win.setStatusBarColor(top);
        win.setNavigationBarColor(bg);
        int flags = 0;
        if (!dark) { flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR; if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR; }
        win.getDecorView().setSystemUiVisibility(flags);

        FrameLayout root = new FrameLayout(this);
        root.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{top, bg, bg}));
        root.setLayoutDirection(rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding(dp(28), dp(24), dp(28), dp(28));
        col.setFitsSystemWindows(true);
        root.addView(col, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1f));

        // a softly pulsing ring around an alarm clock
        FrameLayout ring = new FrameLayout(this);
        View halo = new View(this);
        GradientDrawable hd = new GradientDrawable();
        hd.setShape(GradientDrawable.OVAL);
        hd.setColor(acc);
        halo.setBackground(hd);
        halo.setAlpha(0.18f);
        ring.addView(halo, new FrameLayout.LayoutParams(dp(132), dp(132), Gravity.CENTER));
        ImageView core = new ImageView(this);
        GradientDrawable cd = new GradientDrawable();
        cd.setShape(GradientDrawable.OVAL);
        cd.setColor(acc);
        core.setBackground(cd);
        core.setImageResource(R.drawable.ic_alarm);
        core.setColorFilter(Color.WHITE);
        core.setPadding(dp(26), dp(26), dp(26), dp(26));
        core.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        ring.addView(core, new FrameLayout.LayoutParams(dp(104), dp(104), Gravity.CENTER));
        col.addView(ring, new LinearLayout.LayoutParams(dp(176), dp(176)));
        if (Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled()) {
            pulse = ValueAnimator.ofFloat(0f, 1f);
            pulse.setDuration(1600);
            pulse.setRepeatCount(ValueAnimator.INFINITE);
            pulse.setInterpolator(new DecelerateInterpolator());
            pulse.addUpdateListener(a -> {
                float f = (float) a.getAnimatedValue();
                halo.setScaleX(1f + f * 0.32f);
                halo.setScaleY(1f + f * 0.32f);
                halo.setAlpha(0.30f * (1f - f));
                float wob = f < 0.25f ? (float) Math.sin(f * 4 * Math.PI * 3) * 9f * (1 - f * 4) : 0f;
                core.setRotation(wob);
            });
            pulse.start();
        }

        TextView label = new TextView(this);
        label.setText(words.optString("reminder", "Reminder"));
        label.setTextColor(acc);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        label.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        label.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(18);
        col.addView(label, lp);

        time = new TextView(this);
        time.setTextColor(ink);
        time.setTextSize(TypedValue.COMPLEX_UNIT_SP, 60);
        time.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        time.setGravity(Gravity.CENTER);
        time.setTextDirection(View.TEXT_DIRECTION_LTR);
        col.addView(time, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        title = new TextView(this);
        title.setTextColor(ink);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        title.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        title.setMaxLines(4);
        title.setEllipsize(TextUtils.TruncateAt.END);
        title.setLineSpacing(0, 1.15f);
        lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        col.addView(title, lp);

        body = new TextView(this);
        body.setTextColor(ink2);
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        body.setGravity(Gravity.CENTER);
        body.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        body.setMaxLines(3);
        body.setEllipsize(TextUtils.TruncateAt.END);
        lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(6);
        col.addView(body, lp);

        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1.25f));

        // snooze above, turn off at the bottom where the thumb is
        Button snooze = button(words.optString("snooze", "Snooze " + AlarmService.SNOOZE_MIN + " min"), surface, ink, line);
        snooze.setOnClickListener(v -> { AlarmService.act(this, AlarmService.SNOOZE); finish(); });
        col.addView(snooze, buttonLp(0));
        Button stop = button(words.optString("stop", "Turn off"), acc, Color.WHITE, 0);
        stop.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        stop.setOnClickListener(v -> { AlarmService.act(this, AlarmService.STOP); finish(); });
        col.addView(stop, buttonLp(12));

        setContentView(root);
        fill();
    }

    private Button button(String text, int bgc, int fg, int stroke) {
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextColor(fg);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        b.setStateListAnimator(null);
        GradientDrawable d = new GradientDrawable();
        d.setColor(bgc);
        d.setCornerRadius(dp(32));
        if (stroke != 0) d.setStroke(dp(1), stroke);
        b.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x33000000 | (fg & 0xFFFFFF)), d, null));
        return b;
    }

    private LinearLayout.LayoutParams buttonLp(int top) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(64));
        lp.topMargin = dp(top);
        return lp;
    }

    private void fill() {
        if (AlarmService.id == null) { finish(); return; }
        String t = AlarmService.title == null ? "" : AlarmService.title;
        String b = AlarmService.body == null ? "" : AlarmService.body;
        title.setText(t);
        body.setText(b);
        body.setVisibility(b.isEmpty() || b.equals(t) || b.contains(t) ? View.GONE : View.VISIBLE);
        h.removeCallbacks(tick);
        tick.run();
        getWindow().getDecorView().announceForAccessibility(t);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (AlarmService.id == null) finish();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { /* choose: turn off or snooze */ }

    @Override
    protected void onDestroy() {
        h.removeCallbacks(tick);
        if (pulse != null) pulse.cancel();
        if (current.get() == this) current = new WeakReference<>(null);
        super.onDestroy();
    }
}
