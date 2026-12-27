package app.gaam.planner;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** A reminder's time has come (a notification, or an alarm that rings), or an alarm notification's button was pressed. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (AlarmService.STOP.equals(a) || AlarmService.SNOOZE.equals(a)) { AlarmService.act(c, a); return; }
        Uri d = i.getData();
        String id = d != null && d.getLastPathSegment() != null ? d.getLastPathSegment() : "r";
        String title = i.getStringExtra("title");
        String body = i.getStringExtra("body");
        if (title == null) return;
        if (body == null) body = "";
        if (i.getBooleanExtra("alarm", false)) {
            Reminders.dropSnooze(c, id);
            if (!AlarmService.start(c, id, title, body)) Reminders.show(c, id, title, body, true);
        } else Reminders.show(c, id, title, body);
        Widget.updateAll(c);
    }
}
