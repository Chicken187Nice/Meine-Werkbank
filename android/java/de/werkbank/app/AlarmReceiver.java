package de.werkbank.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

/** Wecker: prüft auch im Standby, ob die Verbindung noch lebt. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        // ein paar Sekunden wach bleiben, damit das Neuverbinden anlaufen kann
        context.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "werkbank:wecker").acquire(10000);
        NotifyService.alarmed(context);
    }
}
