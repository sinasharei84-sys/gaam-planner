package app.gaam.planner;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Uri d = i.getData();
        String id = d != null && d.getLastPathSegment() != null ? d.getLastPathSegment() : "r";
        String title = i.getStringExtra("title");
        String body = i.getStringExtra("body");
        if (title == null) return;
        Reminders.show(c, id, title, body == null ? "" : body);
        Widget.updateAll(c);
    }
}
