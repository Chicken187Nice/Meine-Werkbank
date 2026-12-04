package de.werkbank.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.CookieManager;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Läuft im Hintergrund, hält die Verbindung zur Werkbank und zeigt neue Nachrichten an. Ohne Dienste von Google. */
public class NotifyService extends Service {
    private static final String TAG = "Werkbank";
    // Neu verbinden ersetzt den Arbeits-Thread: So hängt nichts an einer toten Verbindung fest.
    private static volatile NotifyService instance;
    private static final long STALE_OPEN = 35000, STALE_ALARM = 60000, ALARM_EVERY = 9 * 60000L;
    private final Object pause = new Object();
    private volatile boolean running;
    private volatile int waitingGen = -1; // dieser Arbeits-Thread wartet auf den nächsten Versuch
    private volatile int generation;
    private volatile long heardAt; // elapsedRealtime: zählt auch den Schlaf mit
    private Stream stream;
    private Thread worker;
    private ConnectivityManager.NetworkCallback network;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    static void channels(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("dienst", "Verbindung im Hintergrund", NotificationManager.IMPORTANCE_MIN));
        manager.createNotificationChannel(new NotificationChannel("nachrichten", "Neue Nachrichten", NotificationManager.IMPORTANCE_HIGH));
        manager.createNotificationChannel(new NotificationChannel("updates", "Neue Version der App", NotificationManager.IMPORTANCE_DEFAULT));
    }

    /** Hat der Nutzer den Dauerhinweis ausgeschaltet? Der Dienst läuft dann trotzdem weiter. */
    static boolean noteHidden(Context context) {
        channels(context);
        return context.getSystemService(NotificationManager.class).getNotificationChannel("dienst").getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    private static final long UPDATE_EVERY = 6 * 3600000L;

    /** Gibt es eine neuere App? Dann einmal je Version melden. Läuft nicht auf dem Haupt-Thread. */
    static void checkUpdate(Context context) {
        App.prefs(context).edit().putLong("checked", System.currentTimeMillis()).apply();
        String base = App.base(context);
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(base + "api/apps/downloads").openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(20000);
            c.setReadTimeout(20000);
            c.setRequestProperty("User-Agent", "Werkbank WerkbankAndroid/1.0");
            c.setRequestProperty("X-WB-Ruhe", "1"); // keine Benutzung: verlängert die Anmeldung nicht
            String cookie = CookieManager.getInstance().getCookie(base);
            if (cookie != null) c.setRequestProperty("Cookie", cookie);
            if (c.getResponseCode() != 200) return;
            try (InputStream in = c.getInputStream(); Scanner s = new Scanner(in, "UTF-8")) {
                JSONArray list = new JSONArray(s.useDelimiter("\\A").next());
                for (int i = 0; i < list.length(); i++) {
                    JSONObject f = list.getJSONObject(i);
                    if ("android".equals(f.optString("os"))) offer(context, f.optLong("build"));
                }
            }
        } catch (IOException | JSONException | RuntimeException e) {
            Log.i(TAG, "Update-Prüfung nicht möglich: " + e.getMessage());
        }
    }

    private static void offer(Context context, long build) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (build <= Updater.build(context)) {
            manager.cancel("update", 4);
            return;
        }
        if (build == App.prefs(context).getLong("told", 0)) return;
        App.prefs(context).edit().putLong("told", build).apply();
        channels(context);
        PendingIntent tap = PendingIntent.getActivity(context, 4, new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        manager.notify("update", 4, new Notification.Builder(context, "updates").setSmallIcon(R.drawable.ic_stat).setContentTitle("Neue Version der Werkbank")
                .setContentText("Antippen und oben auf „Update“ tippen.").setContentIntent(tap).setAutoCancel(true).build());
    }

    private final Handler timer = new Handler(Looper.getMainLooper());
    private final Runnable updates = new Runnable() {
        @Override
        public void run() {
            if (System.currentTimeMillis() - App.prefs(NotifyService.this).getLong("checked", 0) >= UPDATE_EVERY - 60000) new Thread(() -> checkUpdate(getApplicationContext()), "update-pruefen").start();
            timer.removeCallbacks(this);
            timer.postDelayed(this, UPDATE_EVERY);
        }
    };

    private static PendingIntent open(Context context, int code) {
        Intent intent = new Intent(context, MainActivity.class).putExtra("path", "apps/messenger").setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static SharedPreferences shown(Context context) { // Absender -> Zeitstempel der gemeldeten Nachricht
        return context.getSharedPreferences("gemeldet", Context.MODE_PRIVATE);
    }

    /** Anderswo gelesen: die Meldung verschwindet, sofern nichts Neueres darin steht. */
    static void read(Context context, String fromId, long ts) {
        long at = shown(context).getLong(fromId, -1);
        if (at < 0 || ts < at) return;
        shown(context).edit().remove(fromId).apply();
        context.getSystemService(NotificationManager.class).cancel("msg-" + fromId, 2);
    }

    static void show(Context context, String fromId, String fromName, long ts) {
        channels(context);
        shown(context).edit().putLong(fromId, Math.max(ts, shown(context).getLong(fromId, 0))).apply();
        String title = App.prefs(context).getString("title", "Neue Nachricht");
        String hint = App.prefs(context).getString("hint", "Inhalt verschlüsselt");
        Notification n = new Notification.Builder(context, "nachrichten").setSmallIcon(R.drawable.ic_stat).setContentTitle(title)
                .setContentText(fromName + " · " + hint).setContentIntent(open(context, fromId.hashCode())).setAutoCancel(true)
                .setCategory(Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE).build();
        context.getSystemService(NotificationManager.class).notify("msg-" + fromId, 2, n);
    }

    private void expired() {
        Widget.clear(this);
        Notification n = new Notification.Builder(this, "nachrichten").setSmallIcon(R.drawable.ic_stat).setContentTitle("Werkbank")
                .setContentText("Nicht mehr angemeldet. Zum Anmelden antippen.").setStyle(new Notification.BigTextStyle().bigText("Nicht mehr angemeldet: Es kommen keine Meldungen mehr. Zum Anmelden antippen."))
                .setContentIntent(open(this, 1)).setAutoCancel(true).build();
        getSystemService(NotificationManager.class).notify("anmeldung", 3, n);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        channels(this);
        Notification n = new Notification.Builder(this, "dienst").setSmallIcon(R.drawable.ic_stat).setContentTitle("Werkbank")
                .setContentText("Wartet auf neue Nachrichten").setContentIntent(open(this, 0)).setOngoing(true).build();
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);
            else startForeground(1, n);
        } catch (RuntimeException e) {
            Log.w(TAG, "Vordergrunddienst abgelehnt", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!App.prefs(this).getBoolean("notify", false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (worker == null) {
            running = true;
            instance = this;
            restart();
            network = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network net) {
                    check(STALE_OPEN);
                }
            };
            getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        } else {
            check(STALE_OPEN); // App geöffnet oder angemeldet: tote Verbindung ersetzen, Wartezeit abbrechen
        }
        schedule(this);
        return START_STICKY;
    }

    private static PendingIntent alarm(Context context) {
        return PendingIntent.getBroadcast(context, 5, new Intent(context, AlarmReceiver.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Wecker, der auch im Tiefschlaf kommt (Android lässt dann höchstens etwa alle 9 Minuten einen zu). */
    static void schedule(Context context) {
        context.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + ALARM_EVERY, alarm(context));
    }

    static void alarmed(Context context) {
        if (!App.prefs(context).getBoolean("notify", false)) return;
        schedule(context);
        NotifyService service = instance;
        if (service != null) service.check(STALE_ALARM);
        else App.startService(context); // von Android beendet: neu starten
    }

    /** Verbindung zu lange still: ersetzen. Wartet der Dienst gerade auf den nächsten Versuch: sofort versuchen. */
    private synchronized void check(long stale) {
        if (!running) return;
        timer.post(updates);
        boolean waiting = waitingGen == generation;
        if (waiting || SystemClock.elapsedRealtime() - heardAt > stale) {
            Log.i(TAG, waiting ? "sofort neu versuchen" : "Verbindung still, neu verbinden");
            restart();
        }
    }

    private synchronized void restart() {
        final Stream old = stream;
        if (worker != null) worker.interrupt();
        if (old != null) new Thread(old::close).start();
        final int mine = ++generation;
        final Stream next = new Stream();
        stream = next;
        heardAt = SystemClock.elapsedRealtime();
        worker = new Thread(() -> run(next, mine), "werkbank-stream");
        worker.start();
    }

    private boolean current(int mine) {
        return running && mine == generation;
    }

    private void run(Stream stream, int mine) {
        // kurz wach bleiben, bis die Verbindung steht
        PowerManager.WakeLock awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "werkbank:verbinden");
        awake.setReferenceCounted(false);
        long delay = 5000;
        while (current(mine)) {
            final boolean[] connected = {false};
            int status = 0;
            try {
                awake.acquire(20000);
                heardAt = SystemClock.elapsedRealtime();
                String base = App.base(this);
                String cookie = CookieManager.getInstance().getCookie(base);
                if (cookie == null || !cookie.contains("wb_s=")) status = 401;
                else status = stream.listen(base, cookie, App.prefs(this).getLong("since", 0), new Stream.Listener() {
                    @Override
                    public void connected() {
                        if (!current(mine)) return;
                        connected[0] = true;
                        Log.i(TAG, "verbunden");
                        App.prefs(NotifyService.this).edit().putBoolean("signedIn", true).apply();
                        getSystemService(NotificationManager.class).cancel("anmeldung", 3);
                        timer.post(updates);
                    }

                    @Override
                    public void alive() {
                        if (current(mine)) heardAt = SystemClock.elapsedRealtime();
                    }

                    @Override
                    public void seen(long at) {
                        if (current(mine) && at > App.prefs(NotifyService.this).getLong("since", 0)) App.prefs(NotifyService.this).edit().putLong("since", at).apply();
                    }

                    @Override
                    public void message(String fromId, String fromName, long ts) {
                        if (current(mine) && !MainActivity.messengerVisible) show(NotifyService.this, fromId, fromName, ts);
                    }

                    @Override
                    public void read(String fromId, long ts) {
                        if (current(mine)) NotifyService.read(NotifyService.this, fromId, ts);
                    }
                });
            } catch (Exception e) {
                Log.i(TAG, "Verbindung unterbrochen: " + e.getMessage());
            } finally {
                if (awake.isHeld()) awake.release();
            }
            if (!current(mine)) break;
            if (status == 401 && App.prefs(this).getBoolean("signedIn", false)) { // einmal Bescheid geben
                App.prefs(this).edit().putBoolean("signedIn", false).apply();
                expired();
            }
            // Nicht angemeldet oder kein Zugriff: selten nachsehen. Sonst bald wieder, bei Fehlern in wachsenden Abständen.
            if (connected[0]) delay = 5000;
            long wait = status == 401 || status == 403 ? 300000 : delay;
            delay = Math.min(delay * 2, 120000);
            synchronized (pause) {
                try {
                    waitingGen = mine;
                    pause.wait(wait);
                } catch (InterruptedException e) {
                    break;
                } finally {
                    if (waitingGen == mine) waitingGen = -1;
                }
            }
        }
    }

    @Override
    public void onDestroy() {
        synchronized (this) {
            running = false;
            instance = null;
            generation++;
            if (worker != null) worker.interrupt();
        }
        timer.removeCallbacks(updates);
        if (stream != null) new Thread(stream::close).start();
        if (!App.prefs(this).getBoolean("notify", false)) getSystemService(AlarmManager.class).cancel(alarm(this));
        if (network != null) getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        super.onDestroy();
    }
}
