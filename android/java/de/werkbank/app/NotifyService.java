package de.werkbank.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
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
    private final Stream stream = new Stream();
    private final Object pause = new Object();
    private volatile boolean running;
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

    static void show(Context context, String fromId, String fromName) {
        channels(context);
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
            worker = new Thread(this::run, "werkbank-stream");
            worker.start();
            network = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network net) {
                    wake();
                }
            };
            getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        } else {
            wake(); // z. B. nach dem Anmelden sofort neu versuchen
        }
        return START_STICKY;
    }

    private void wake() {
        synchronized (pause) {
            pause.notifyAll();
        }
    }

    private void run() {
        long delay = 5000;
        while (running) {
            final boolean[] connected = {false};
            int status = 0;
            try {
                String base = App.base(this);
                String cookie = CookieManager.getInstance().getCookie(base);
                if (cookie == null || !cookie.contains("wb_s=")) status = 401;
                else status = stream.listen(base, cookie, App.prefs(this).getLong("since", 0), new Stream.Listener() {
                    @Override
                    public void connected() {
                        connected[0] = true;
                        Log.i(TAG, "verbunden");
                        App.prefs(NotifyService.this).edit().putBoolean("signedIn", true).apply();
                        getSystemService(NotificationManager.class).cancel("anmeldung", 3);
                        timer.post(updates);
                    }

                    @Override
                    public void seen(long at) {
                        if (at > App.prefs(NotifyService.this).getLong("since", 0)) App.prefs(NotifyService.this).edit().putLong("since", at).apply();
                    }

                    @Override
                    public void message(String fromId, String fromName) {
                        if (!MainActivity.messengerVisible) show(NotifyService.this, fromId, fromName);
                    }
                });
            } catch (Exception e) {
                Log.i(TAG, "Verbindung unterbrochen: " + e.getMessage());
            }
            if (!running) break;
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
                    pause.wait(wait);
                } catch (InterruptedException e) {
                    break;
                }
            }
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        timer.removeCallbacks(updates);
        if (worker != null) worker.interrupt();
        new Thread(stream::close).start();
        if (network != null) getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        super.onDestroy();
    }
}
