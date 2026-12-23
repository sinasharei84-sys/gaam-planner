package app.gaam.planner;

import android.content.Context;
import android.content.SharedPreferences;

final class Store {
    private Store() { }

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("gaam", Context.MODE_PRIVATE);
    }
}
