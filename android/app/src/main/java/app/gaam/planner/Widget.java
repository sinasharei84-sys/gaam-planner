package app.gaam.planner;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;

/**
 * 4x2 home-screen widget: today's score ring, tasks and points, the next task, habit dots and
 * one short encouraging line. Data comes from the web app (js/native.js) for the next 7 days,
 * so the widget rolls over to the new day on its own at the user's day-start hour.
 */
public class Widget extends AppWidgetProvider {
    static final String TICK = "app.gaam.planner.WIDGET_TICK";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id);
        scheduleTick(c);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) {
        render(c, m, id);
    }

    @Override
    public void onEnabled(Context c) { scheduleTick(c); }

    @Override
    public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        if (TICK.equals(i.getAction())) { updateAll(c); scheduleTick(c); }
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        for (int id : ids) render(c, m, id);
    }

    private static JSONObject data(Context c) {
        try { return new JSONObject(Store.prefs(c).getString("widget", "")); } catch (Exception e) { return null; }
    }

    /** Wake up just after the next day start so the widget shows the new day. */
    static void scheduleTick(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        JSONObject w = data(c);
        int ds = w != null ? w.optInt("dayStart", 4) : 4;
        Calendar now = Calendar.getInstance(), t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, ds); t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 20); t.set(Calendar.MILLISECOND, 0);
        if (!t.after(now)) t.add(Calendar.DATE, 1);
        Intent i = new Intent(c, Widget.class).setAction(TICK);
        PendingIntent pi = PendingIntent.getBroadcast(c, 7, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.setAndAllowWhileIdle(AlarmManager.RTC, t.getTimeInMillis(), pi);
    }

    private static String dayKey(int dayStart) {
        Calendar k = Calendar.getInstance();
        k.add(Calendar.HOUR_OF_DAY, -dayStart);
        return String.format(Locale.US, "%04d-%02d-%02d", k.get(Calendar.YEAR), k.get(Calendar.MONTH) + 1, k.get(Calendar.DAY_OF_MONTH));
    }

    private static int col(JSONObject o, String k, int fb) {
        try { return Color.parseColor(o.getString(k)); } catch (Exception e) { return fb; }
    }

    static void render(Context c, AppWidgetManager m, int id) {
        Bundle o = m.getAppWidgetOptions(id);
        int minW = o != null ? o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) : 250;
        try { m.updateAppWidget(id, build(c, minW)); } catch (Exception ignored) { }
    }

    /** The widget's views for the current data; minW is the widget width in dp. */
    static RemoteViews build(Context c, int minW) {
        RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget);
        JSONObject w = data(c);
        boolean sysDark = (c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        boolean dark = w != null ? w.optBoolean("dark", sysDark) : sysDark;
        JSONObject cs = w != null ? w.optJSONObject("colors") : null;
        if (cs == null) cs = new JSONObject();
        int acc = col(cs, "acc", 0xFF0E9488);
        int ink = col(cs, "ink", dark ? 0xFFE8EEEC : 0xFF18201E);
        int ink2 = col(cs, "ink2", dark ? 0xFF9AA8A4 : 0xFF6B7A76);
        int line = col(cs, "line", dark ? 0xFF2C3532 : 0xFFE3E9E7);
        int p1 = col(cs, "p1", 0xFFE03131), p2 = col(cs, "p2", 0xFFF08C00);
        Store.prefs(c).edit().putInt("accColor", acc).apply();

        rv.setInt(R.id.root, "setBackgroundResource", dark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light);
        rv.setInt(R.id.add, "setBackgroundResource", dark ? R.drawable.widget_btn_dark : R.drawable.widget_btn_light);
        rv.setInt(R.id.add, "setColorFilter", acc);
        boolean rtl = w != null && w.optBoolean("rtl", false);
        rv.setInt(R.id.root, "setLayoutDirection", rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        rv.setTextColor(R.id.title, ink);
        rv.setTextColor(R.id.line1, ink2);
        rv.setTextColor(R.id.next, ink);
        rv.setTextColor(R.id.foot, ink2);

        JSONObject labels = w != null ? w.optJSONObject("labels") : null;
        if (labels == null) labels = new JSONObject();
        JSONObject day = null;
        if (w != null) {
            JSONObject days = w.optJSONObject("days");
            if (days != null) day = days.optJSONObject(dayKey(w.optInt("dayStart", 4)));
        }

        float pct = 0; boolean met = false; String pctTxt = "—";
        if (day == null) {
            rv.setTextViewText(R.id.title, c.getString(R.string.app_name));
            rv.setTextViewText(R.id.line1, labels.optString("open", c.getString(R.string.widget_open)));
            rv.setViewVisibility(R.id.line1, View.VISIBLE);
            rv.setViewVisibility(R.id.next, View.GONE);
            rv.setTextViewText(R.id.foot, "");
        } else {
            pct = (float) day.optDouble("pct", 0);
            met = day.optBoolean("met", false);
            pctTxt = day.optString("pctTxt", "—");
            rv.setTextViewText(R.id.title, day.optString("title"));
            String l1 = day.optString("line1");
            rv.setTextViewText(R.id.line1, l1);
            rv.setViewVisibility(R.id.line1, l1.isEmpty() ? View.GONE : View.VISIBLE);

            String next = day.optString("next");
            if (next.isEmpty()) rv.setViewVisibility(R.id.next, View.GONE);
            else {
                int tier = day.optInt("nextTier", 1);
                SpannableStringBuilder sb = new SpannableStringBuilder();
                sb.append("● ");
                sb.setSpan(new ForegroundColorSpan(tier == 3 ? p1 : tier == 2 ? p2 : line), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                int s = sb.length();
                sb.append(labels.optString("next", "Next")).append(": ");
                sb.setSpan(new ForegroundColorSpan(ink2), s, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.append(next);
                rv.setTextViewText(R.id.next, sb);
                rv.setViewVisibility(R.id.next, View.VISIBLE);
            }

            SpannableStringBuilder f = new SpannableStringBuilder();
            JSONArray hs = day.optJSONArray("habits");
            if (hs != null && hs.length() > 0) {
                for (int i = 0; i < Math.min(hs.length(), 8); i++) {
                    JSONObject h = hs.optJSONObject(i);
                    boolean done = h != null && h.optBoolean("d");
                    int s = f.length();
                    f.append(done ? "●" : "○");
                    f.setSpan(new ForegroundColorSpan(done ? col(h, "c", acc) : ink2), s, f.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                    f.append(" ");
                }
                f.append("  ");
            }
            int s = f.length();
            f.append(day.optString("msg"));
            if (met) f.setSpan(new ForegroundColorSpan(acc), s, f.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            rv.setTextViewText(R.id.foot, f);
        }

        rv.setImageViewBitmap(R.id.ring, ring(c, pct, pctTxt, labels.optString("done", ""), rtl, acc, line, ink, ink2, met));
        rv.setContentDescription(R.id.ring, pctTxt);

        // Narrow widget (resized to 2 cells): ring only.
        rv.setViewVisibility(R.id.info, minW < 170 ? View.GONE : View.VISIBLE);

        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        rv.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        Intent add = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("action", "add");
        rv.setOnClickPendingIntent(R.id.add, PendingIntent.getActivity(c, 2, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        return rv;
    }

    /** Progress ring drawn as a bitmap: track, arc, a small dot at the 80% "successful day" mark, % in the middle. */
    static Bitmap ring(Context c, float pct, String txt, String sub, boolean rtl, int acc, int track, int ink, int ink2, boolean met) {
        float d = Math.min(c.getResources().getDisplayMetrics().density, 3f);
        int size = Math.round(78 * d);
        Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(b);
        float sw = size * 0.095f;
        RectF r = new RectF(sw / 2 + 1, sw / 2 + 1, size - sw / 2 - 1, size - sw / 2 - 1);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(sw);
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setColor(track);
        cv.drawArc(r, 0, 360, false, p);
        float f = Math.max(0f, Math.min(1f, pct));
        if (f > 0) {
            p.setColor(acc);
            float sweep = Math.max(2f, 360f * f);
            cv.drawArc(r, -90, rtl ? -sweep : sweep, false, p);
        }
        double ang = Math.toRadians(-90 + (rtl ? -288 : 288));
        float rad = r.width() / 2f;
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(met || f >= 0.8f ? Color.WHITE : ink2);
        dot.setAlpha(met || f >= 0.8f ? 235 : 150);
        cv.drawCircle(size / 2f + rad * (float) Math.cos(ang), size / 2f + rad * (float) Math.sin(ang), sw * 0.26f, dot);

        Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG);
        tp.setColor(ink);
        tp.setTextAlign(Paint.Align.CENTER);
        tp.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        tp.setTextSize(size * 0.25f);
        while (tp.measureText(txt) > size * 0.6f && tp.getTextSize() > 8) tp.setTextSize(tp.getTextSize() * 0.92f);
        boolean hasSub = sub != null && !sub.isEmpty();
        float cy = size / 2f + tp.getTextSize() * (hasSub ? 0.18f : 0.35f);
        cv.drawText(txt, size / 2f, cy, tp);
        if (hasSub) {
            Paint sp = new Paint(Paint.ANTI_ALIAS_FLAG);
            sp.setColor(ink2);
            sp.setTextAlign(Paint.Align.CENTER);
            sp.setTextSize(size * 0.115f);
            while (sp.measureText(sub) > size * 0.62f && sp.getTextSize() > 6) sp.setTextSize(sp.getTextSize() * 0.92f);
            cv.drawText(sub, size / 2f, cy + size * 0.17f, sp);
        }
        return b;
    }
}
