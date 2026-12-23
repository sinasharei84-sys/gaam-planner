package app.gaam.planner;

import android.app.Activity;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Debug builds only: inflates the real widget views (same RemoteViews as on the home screen) at 4x2 and 2x2. */
public class WidgetPreview extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(16);
        col.setPadding(pad, dp(64), pad, pad);
        col.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xFF5B6E9A, 0xFF8E6C8A, 0xFFD8A47F}));
        try {
            add(col, Widget.build(this, 300).apply(this, col), LinearLayout.LayoutParams.MATCH_PARENT, dp(150));
            add(col, Widget.build(this, 140).apply(this, col), dp(170), dp(150));
        } catch (Exception e) {
            TextView t = new TextView(this);
            t.setText("WIDGET ERROR: " + e);
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            col.addView(t);
        }
        setContentView(col);
    }

    private void add(LinearLayout col, View v, int w, int h) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(w, h);
        lp.bottomMargin = dp(20);
        col.addView(v, lp);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
