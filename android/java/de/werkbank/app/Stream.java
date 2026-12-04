package de.werkbank.app;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** Hört beim Server auf neue Nachrichten (Server-Sent Events). Ohne Android-Klassen, damit es sich am PC prüfen lässt. */
public class Stream {
    public interface Listener {
        void connected();
        void message(String fromId, String fromName, long ts);
        /** Auf einem eigenen Gerät gelesen: alles von diesem Absender bis zum Zeitstempel. */
        void read(String fromId, long ts);
        /** Irgendetwas kam an: die Verbindung lebt (der Server meldet sich alle 25 Sekunden). */
        void alive();
        /** Serverzeit, bis zu der alles gemeldet ist (zum Nachholen nach einer Unterbrechung). */
        void seen(long at);
    }

    private volatile HttpURLConnection current;

    /** Blockiert, solange die Verbindung steht. Ergebnis: HTTP-Status (200 = Verbindung endete normal). */
    public int listen(String base, String cookie, long since, Listener listener) throws IOException {
        String query = "api/msg/stream?hintergrund=1" + (since > 0 ? "&seit=" + since : "");
        HttpURLConnection c = (HttpURLConnection) new URL(base + query).openConnection();
        current = c;
        try {
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Cookie", cookie);
            c.setRequestProperty("Accept", "text/event-stream");
            c.setRequestProperty("Accept-Encoding", "identity");
            c.setConnectTimeout(20000);
            c.setReadTimeout(70000); // der Server meldet sich alle 25 Sekunden
            int status = c.getResponseCode();
            if (status != 200) return status;
            listener.connected();
            BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
            for (String line = in.readLine(); line != null; line = in.readLine()) {
                listener.alive();
                if (line.startsWith("data: ")) handle(line.substring(6), listener);
            }
            return 200;
        } finally {
            c.disconnect();
            current = null;
        }
    }

    static void handle(String json, Listener listener) {
        try {
            JSONObject event = new JSONObject(json);
            if ("stand".equals(event.optString("type"))) listener.seen(event.getLong("at"));
            if ("seen".equals(event.optString("type"))) listener.read(event.getString("with"), event.getLong("ts"));
            if (!"msg".equals(event.optString("type")) || !event.has("von")) return; // „von“ steht nur beim Empfänger
            JSONObject message = event.getJSONObject("msg");
            if (!message.optBoolean("quiet")) listener.message(message.getString("from"), event.getString("von"), message.optLong("ts")); // quiet: Reaktionen, Bearbeitungen
            if (message.has("at")) listener.seen(message.getLong("at"));
        } catch (Exception ignored) {
            // unbekannte oder kaputte Zeile
        }
    }

    public void close() {
        HttpURLConnection c = current;
        if (c != null) c.disconnect();
    }
}
