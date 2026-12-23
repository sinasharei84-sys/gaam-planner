package app.gaam.planner;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarms are lost on reboot / time change: put them back and refresh the widget. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Reminders.scheduleAll(c);
        Widget.updateAll(c);
        Widget.scheduleTick(c);
    }
}
