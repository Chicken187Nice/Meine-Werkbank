package de.werkbank.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Scanner;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Widget „Heute“ und Wetter. „Heute“ ist der Stand, den die Startseite zuletzt gemeldet hat (nur sie kann ihn berechnen);
 * das Wetter holt das Widget etwa halbstündlich selbst bei Open-Meteo, wie die Website.
 */
public class Widget extends AppWidgetProvider {
    private static final int[] LINES = {R.id.z1, R.id.z2, R.id.z3, R.id.z4};

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static boolean present(Context context) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, Widget.class)).length > 0;
    }

    /** Stand der Startseite übernehmen */
    static void save(Context context, String json) {
        if (json == null || json.length() > 8000) return;
        try {
            JSONObject data = new JSONObject(json);
            String city = String.valueOf(data.optJSONObject("city")) + data.optString("unit");
            SharedPreferences.Editor edit = store(context).edit();
            boolean moved = !city.equals(store(context).getString("ort", ""));
            if (moved) edit.remove("wetter");
            edit.putString("daten", data.toString()).putString("ort", city).putLong("stand", System.currentTimeMillis()).apply();
        } catch (JSONException e) {
            Log.w("Werkbank", "Widget: unlesbar", e);
            return;
        }
        redraw(context);
        if (present(context) && stale(context)) new Thread(() -> weather(context.getApplicationContext()), "wetter").start();
    }

    /** Abgemeldet: nichts mehr anzeigen */
    static void clear(Context context) {
        if (!store(context).contains("daten")) return;
        store(context).edit().clear().apply();
        redraw(context);
    }

    private static boolean stale(Context context) {
        try {
            return System.currentTimeMillis() - new JSONObject(store(context).getString("wetter", "{}")).optLong("at") > 20 * 60000L;
        } catch (JSONException e) {
            return true;
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        redraw(context);
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                weather(context.getApplicationContext());
            } finally {
                pending.finish();
            }
        }, "wetter").start();
    }

    private static void weather(Context context) {
        try {
            JSONObject data = new JSONObject(store(context).getString("daten", "{}")), city = data.optJSONObject("city");
            if (city == null) return;
            String url = String.format(Locale.ROOT, "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1&temperature_unit=%s",
                    city.getDouble("lat"), city.getDouble("lon"), "fahrenheit".equals(data.optString("unit")) ? "fahrenheit" : "celsius");
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(6000);
            c.setReadTimeout(6000);
            try (InputStream in = c.getInputStream(); Scanner s = new Scanner(in, "UTF-8")) {
                JSONObject r = new JSONObject(s.useDelimiter("\\A").next()), now = r.getJSONObject("current"), day = r.getJSONObject("daily");
                JSONObject w = new JSONObject().put("t", Math.round(now.getDouble("temperature_2m"))).put("code", now.getInt("weather_code"))
                        .put("max", Math.round(day.getJSONArray("temperature_2m_max").getDouble(0))).put("min", Math.round(day.getJSONArray("temperature_2m_min").getDouble(0))).put("at", System.currentTimeMillis());
                store(context).edit().putString("wetter", w.toString()).apply();
            } finally {
                c.disconnect();
            }
            redraw(context);
        } catch (IOException | JSONException | RuntimeException e) {
            Log.w("Werkbank", "Widget: kein Wetter", e);
        }
    }

    private static String sky(int code) {
        if (code == 0) return "Klar";
        if (code <= 2) return "Teils bewölkt";
        if (code == 3) return "Bedeckt";
        if (code <= 48) return "Nebel";
        if (code <= 57) return "Nieselregen";
        if (code <= 67) return "Regen";
        if (code <= 77) return "Schnee";
        if (code <= 82) return "Schauer";
        if (code <= 86) return "Schneeschauer";
        return "Gewitter";
    }

    static void redraw(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName name = new ComponentName(context, Widget.class);
        if (manager.getAppWidgetIds(name).length == 0) return;
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget);
        v.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(context, 7, new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        String weather = "Werkbank", range = "", head = "Heute";
        String[] lines = {"", "", "", ""};
        String foot = "";
        try {
            JSONObject data = new JSONObject(store(context).getString("daten", "{}"));
            if (data.length() == 0) {
                lines[0] = "Öffne die Werkbank und melde dich an.";
            } else {
                JSONObject city = data.optJSONObject("city"), w = new JSONObject(store(context).getString("wetter", "{}"));
                if (city == null) {
                    range = "Wetter: wähle in der Werkbank einen Ort";
                } else if (System.currentTimeMillis() - w.optLong("at") < 3 * 3600000L) {
                    weather = w.getLong("t") + "° " + sky(w.getInt("code"));
                    range = city.optString("name") + " · " + w.getLong("min") + "° bis " + w.getLong("max") + "°";
                } else {
                    weather = city.optString("name");
                    range = "Wetter gerade nicht verfügbar";
                }
                long at = store(context).getLong("stand", 0);
                String today = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
                JSONArray items = data.optJSONArray("items");
                int count = data.optInt("count");
                if (!today.equals(data.optString("day"))) {
                    lines[0] = "Zum Aktualisieren die Werkbank öffnen.";
                } else if (count == 0) {
                    lines[0] = "Alles erledigt.";
                } else if (Lock.enabled(context)) { // gesperrte App: keine Inhalte auf dem Startbildschirm
                    head = "Heute · " + count;
                    lines[0] = "Zum Ansehen die Werkbank entsperren.";
                } else {
                    head = "Heute · " + count;
                    for (int i = 0; items != null && i < Math.min(items.length(), lines.length); i++) {
                        JSONObject item = items.getJSONObject(i);
                        String value = item.optString("val");
                        lines[i] = (item.optBoolean("bad") ? "! " : "• ") + item.optString("text") + (value.isEmpty() ? "" : "  (" + value + ")");
                    }
                }
                foot = "Stand " + new SimpleDateFormat(today.equals(data.optString("day")) ? "HH:mm" : "dd.MM. HH:mm", Locale.GERMANY).format(new Date(at));
            }
        } catch (JSONException e) {
            Log.w("Werkbank", "Widget: unlesbar", e);
        }
        v.setTextViewText(R.id.wetter, weather);
        v.setTextViewText(R.id.wetter2, range);
        v.setTextViewText(R.id.heute, head);
        for (int i = 0; i < LINES.length; i++) {
            v.setTextViewText(LINES[i], lines[i]);
            v.setViewVisibility(LINES[i], lines[i].isEmpty() ? View.GONE : View.VISIBLE);
        }
        v.setTextViewText(R.id.stand, foot);
        manager.updateAppWidget(name, v);
    }
}
