package de.werkbank.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;
import android.webkit.CookieManager;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Scanner;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Selbst-Aktualisierung: APK der eigenen Werkbank laden, Prüfsumme vergleichen und Android zum Installieren geben.
 * Android prüft zusätzlich die Signatur und fragt vor dem Installieren nach.
 */
final class Updater {
    private Updater() {}

    /** Für die Seite: "", "lädt 45", "bereit", "erlaubnis" oder "fehler: …" */
    static volatile String state = "";

    static long build(Context context) {
        try {
            return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).getLongVersionCode();
        } catch (PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    static void start(Activity activity) {
        if (state.startsWith("lädt")) return;
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            state = "erlaubnis";
            Toast.makeText(activity, "Erlaube der Werkbank das Installieren, geh zurück und tippe noch einmal auf „Update“.", Toast.LENGTH_LONG).show();
            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName())));
            return;
        }
        state = "lädt 0";
        Context context = activity.getApplicationContext();
        String base = App.base(context), cookie = CookieManager.getInstance().getCookie(base);
        new Thread(() -> {
            try {
                install(context, base, cookie);
                state = "bereit";
            } catch (IOException | GeneralSecurityException | RuntimeException e) {
                Log.w("Werkbank", "Aktualisieren fehlgeschlagen", e);
                state = "fehler: " + e.getMessage();
            }
        }, "update").start();
    }

    private static HttpURLConnection open(String url, String cookie) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        if (c.getResponseCode() != 200) throw new IOException("Der Server antwortet mit " + c.getResponseCode());
        return c;
    }

    private static void install(Context context, String base, String cookie) throws IOException, GeneralSecurityException {
        String list;
        try (InputStream in = open(base + "api/apps/downloads", cookie).getInputStream(); Scanner s = new Scanner(in, "UTF-8")) {
            list = s.useDelimiter("\\A").next();
        }
        Matcher entry = Pattern.compile("\\{[^{}]*\"os\":\"android\"[^{}]*\\}").matcher(list);
        if (!entry.find()) throw new IOException("Keine App zum Herunterladen");
        Matcher number = Pattern.compile("\"build\":(\\d+)").matcher(entry.group()), sum = Pattern.compile("\"sha256\":\"([0-9a-f]{64})\"").matcher(entry.group());
        if (!number.find() || !sum.find() || Long.parseLong(number.group(1)) <= build(context)) throw new IOException("Es gibt keine neuere Version");

        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        int id = installer.createSession(params);
        boolean committed = false;
        try (PackageInstaller.Session session = installer.openSession(id)) {
            HttpURLConnection c = open(base + "download/Werkbank-Android.apk", cookie);
            long total = c.getContentLengthLong(), got = 0;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("werkbank.apk", 0, -1)) {
                byte[] part = new byte[65536];
                for (int n; (n = in.read(part)) > 0; ) {
                    out.write(part, 0, n);
                    digest.update(part, 0, n);
                    got += n;
                    if (total > 0) state = "lädt " + got * 100 / total;
                }
                session.fsync(out);
            }
            StringBuilder hex = new StringBuilder();
            for (byte b : digest.digest()) hex.append(String.format("%02x", b & 0xff));
            if (!hex.toString().equals(sum.group(1))) throw new IOException("Prüfsumme stimmt nicht, nichts wurde geändert");
            Intent result = new Intent(context, UpdateReceiver.class);
            // veränderlich, weil Android das Ergebnis einträgt; das Ziel ist fest vorgegeben
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(context, id, result, flags).getIntentSender());
            committed = true;
        } finally {
            if (!committed) installer.abandonSession(id);
        }
    }
}
