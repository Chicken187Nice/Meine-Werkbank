package de.werkbank.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.io.IOException;
import java.io.InputStream;
import java.util.Scanner;

/** Gemeinsames: Adresse der Werkbank und Einstellungen. */
final class App {
    private App() {}

    static String base(Context context) {
        try (InputStream in = context.getAssets().open("url.txt")) {
            return new Scanner(in, "UTF-8").next();
        } catch (IOException e) {
            throw new IllegalStateException("url.txt fehlt", e);
        }
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("werkbank", Context.MODE_PRIVATE);
    }

    static void startService(Context context) {
        if (!prefs(context).getBoolean("notify", false)) return;
        try {
            context.startForegroundService(new Intent(context, NotifyService.class));
        } catch (RuntimeException e) {
            android.util.Log.w("Werkbank", "Dienst nicht gestartet", e);
        }
    }
}
