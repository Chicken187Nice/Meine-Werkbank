package de.werkbank.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import android.util.Base64;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;

/** Eingebauter Browser, der nur die eigene Werkbank anzeigt. */
public class MainActivity extends Activity {
    static volatile boolean messengerVisible;
    private static final long[] crashes = new long[3]; // Zeitpunkte der letzten Abstürze des Browserkerns
    private static final int PICK_FILE = 1, ASK_NOTIFY = 2, ASK_MIC = 3;
    private static final String OFFLINE = "file:///android_asset/offline.html";

    private static boolean unlocked; // bleibt auch, wenn die Oberfläche neu aufgebaut wird
    private static long leftAt;
    private static final long GRACE = 30000; // kurz weg (Datei wählen, Erlaubnis geben): nicht neu sperren
    private View cover;
    private boolean asking, autoAsk;

    private WebView web;
    private String base;
    private ValueCallback<Uri[]> fileResult;
    private PermissionRequest micRequest;
    private boolean resumed;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable retry = () -> web.loadUrl(base);
    private static final long[] WAITS = {1000, 3000, 8000, 20000}; // erst schnell, dann alle 20 Sekunden
    private int attempts;
    private boolean failed;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        base = App.base(this);
        web = new WebView(this);
        web.setBackgroundColor(0xff14110f);
        FrameLayout root = new FrameLayout(this);
        root.addView(web);
        cover = cover();
        root.addView(cover);
        setContentView(root);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " WerkbankAndroid/1.0 WerkbankBuild/" + Updater.build(this));
        CookieManager.getInstance().setAcceptCookie(true);
        web.addJavascriptInterface(new Bridge(), "WerkbankAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agent, disposition, mime, length) -> download(url, disposition, mime));
        web.loadUrl(target(getIntent()));
        App.startService(this);
    }

    private View cover() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(0xff14110f);
        box.setClickable(true);
        TextView text = new TextView(this);
        text.setText("Werkbank ist gesperrt");
        text.setTextColor(0xffffffff);
        text.setTextSize(20);
        text.setPadding(0, 0, 0, 40);
        Button button = new Button(this);
        button.setText("Entsperren");
        button.setOnClickListener(v -> unlock());
        box.addView(text);
        box.addView(button, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        box.setVisibility(View.GONE);
        return box;
    }

    private boolean locked() {
        return cover.getVisibility() == View.VISIBLE;
    }

    private void showLock(boolean show) {
        cover.setVisibility(show ? View.VISIBLE : View.GONE);
        web.setVisibility(show ? View.INVISIBLE : View.VISIBLE); // die Seite gilt als verdeckt, nichts wird „gelesen“
        if (show) messengerVisible = false;
        else track(web.getUrl());
    }

    private void secureWindow() { // bei aktiver Sperre kein Bild in der Übersicht der offenen Apps
        if (Lock.enabled(this)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private void unlock() {
        if (asking) return;
        if (!Lock.secure(this)) { // Bildschirmsperre des Handys entfernt: dafür musste man sie kennen
            App.prefs(this).edit().putBoolean("lock", false).apply();
            secureWindow();
            showLock(false);
            Widget.redraw(this);
            toast("Das Handy hat keine Bildschirmsperre mehr, die App-Sperre ist aus.");
            return;
        }
        asking = true;
        Lock.ask(this, "Werkbank entsperren", (ok, error) -> {
            asking = false;
            if (!ok) return;
            unlocked = true;
            leftAt = 0;
            showLock(false);
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        secureWindow();
        if (Lock.enabled(this) && (!unlocked || leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > GRACE)) {
            unlocked = false;
            autoAsk = true;
            showLock(true);
        } else {
            leftAt = 0;
        }
    }

    @Override
    protected void onStop() {
        if (!asking && !isChangingConfigurations() && leftAt == 0) leftAt = SystemClock.elapsedRealtime();
        super.onStop();
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus && autoAsk && locked()) { // einmal von selbst fragen, danach per Knopf
            autoAsk = false;
            unlock();
        }
    }

    private String target(Intent intent) {
        String path = intent.getStringExtra("path");
        return path != null && path.matches("apps/[a-z]+") ? base + path : base;
    }

    private boolean ours(Uri uri) {
        Uri own = Uri.parse(base);
        return uri != null && own.getScheme().equals(uri.getScheme()) && own.getAuthority().equals(uri.getAuthority());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getStringExtra("path") != null && !(web.getUrl() + "").startsWith(target(intent))) web.loadUrl(target(intent));
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        web.onResume();
        track(web.getUrl());
        App.startService(this); // ersetzt eine inzwischen tote Verbindung sofort
        if ((web.getUrl() + "").startsWith(OFFLINE)) {
            handler.removeCallbacks(retry);
            handler.post(retry);
        }
        warnRestricted();
    }

    @Override
    protected void onPause() {
        resumed = false;
        messengerVisible = false;
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(retry);
        web.destroy();
        super.onDestroy();
    }

    private void track(String url) {
        messengerVisible = resumed && !locked() && url != null && url.startsWith(base + "apps/messenger");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (!locked() && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    private void external(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"mailto".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            toast("Dafür ist keine App installiert");
        }
    }

    private void toast(String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show());
    }

    private void download(String url, String disposition, String mime) {
        Uri uri = Uri.parse(url);
        if (!ours(uri)) {
            external(uri);
            return;
        }
        String name = URLUtil.guessFileName(url, disposition, mime);
        DownloadManager.Request request = new DownloadManager.Request(uri).setTitle(name)
                .addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url))
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        getSystemService(DownloadManager.class).enqueue(request);
        toast("Wird heruntergeladen: " + name);
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (ours(request.getUrl())) return false;
            external(request.getUrl());
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            if (!url.startsWith(OFFLINE)) {
                handler.removeCallbacks(retry);
                failed = false;
            }
            // Anmeldeseite ist sichtbar: selbst abgemeldet oder schon bemerkt – keine zusätzliche Meldung
            if (url.startsWith(base + "login") && resumed) App.prefs(MainActivity.this).edit().putBoolean("signedIn", false).apply();
            if (url.startsWith(base + "login")) Widget.clear(MainActivity.this);
            track(url);
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            track(url);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
            if (url.startsWith(base) && !failed) attempts = 0;
            if (url.startsWith(base) && !url.startsWith(base + "login")) App.startService(MainActivity.this);
        }

        private void offline(WebView view, String code) {
            handler.removeCallbacks(retry);
            failed = true;
            view.loadUrl(OFFLINE + "#" + code.replaceAll("[^A-Za-z0-9_:. -]", ""));
            handler.postDelayed(retry, WAITS[Math.min(attempts++, WAITS.length - 1)]);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) offline(view, String.valueOf(error.getDescription()));
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame() && response.getStatusCode() >= 500) offline(view, "HTTP " + response.getStatusCode());
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            long now = SystemClock.elapsedRealtime();
            System.arraycopy(crashes, 1, crashes, 0, 2);
            crashes[2] = now;
            if (crashes[0] > 0 && now - crashes[0] < 180000) { // nicht endlos neu starten
                new AlertDialog.Builder(MainActivity.this).setTitle("Der eingebaute Browser stürzt ab")
                        .setMessage("Aktualisiere „Android System WebView“ (und Chrome) im App-Store und starte die Werkbank neu.")
                        .setCancelable(false).setPositiveButton("Schließen", (d, w) -> finish()).show();
                java.util.Arrays.fill(crashes, 0);
            } else {
                recreate();
            }
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileResult != null) fileResult.onReceiveValue(null);
            fileResult = callback;
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(intent, PICK_FILE);
            } catch (ActivityNotFoundException e) {
                fileResult = null;
                return false;
            }
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> {
                boolean audioOnly = request.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(request.getResources()[0]);
                if (!audioOnly || !ours(request.getOrigin())) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(request.getResources());
                } else {
                    micRequest = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, ASK_MIC);
                }
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            callback.invoke(origin, false, false); // Standort fragt die App nicht an; Wetter über die Ortssuche
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_MIC && micRequest != null) {
            if (granted) micRequest.grant(micRequest.getResources());
            else micRequest.deny();
            micRequest = null;
        }
        if (code == ASK_NOTIFY) {
            if (granted) askBattery();
            else toast("Benachrichtigungen sind blockiert. Erlaube sie in den Android-Einstellungen der App.");
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK_FILE || fileResult == null) return;
        ArrayList<Uri> uris = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) uris.add(data.getClipData().getItemAt(i).getUri());
            else if (data.getData() != null) uris.add(data.getData());
        }
        fileResult.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
        fileResult = null;
    }

    // Ohne Ausnahme vom Stromsparen hält Android die Verbindung im Schlaf an
    @SuppressLint("BatteryLife")
    private void askBattery() {
        if (getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()) || App.prefs(this).getBoolean("askedBattery", false)) {
            askNote();
            return;
        }
        App.prefs(this).edit().putBoolean("askedBattery", true).putLong("warned", System.currentTimeMillis()).apply();
        new AlertDialog.Builder(this).setTitle("Nachrichten auch im Standby")
                .setMessage("Damit Benachrichtigungen pünktlich kommen, darf die Werkbank im Hintergrund nicht vom Stromsparen angehalten werden. Das kostet etwas Akku.")
                .setPositiveButton("Erlauben", (d, w) -> {
                    try {
                        startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                    } catch (ActivityNotFoundException e) {
                        Log.w("Werkbank", "keine Einstellung", e);
                    }
                }).setNegativeButton("Nicht jetzt", null).show();
    }

    // Android verlangt für den Dienst einen Dauerhinweis. Ausschalten kann ihn nur der Nutzer selbst: einmal anbieten.
    private void askNote() {
        if (NotifyService.noteHidden(this) || App.prefs(this).getBoolean("askedNote", false) || isFinishing()) return;
        App.prefs(this).edit().putBoolean("askedNote", true).apply();
        new AlertDialog.Builder(this).setTitle("Dauerhinweis ausblenden?")
                .setMessage("Android zeigt „Wartet auf neue Nachrichten“ dauerhaft an. Du kannst das im nächsten Fenster ausschalten. Nachrichten und Updates werden weiter gemeldet.")
                .setPositiveButton("Ausblenden", (d, w) -> noteSettings()).setNegativeButton("So lassen", null).show();
    }

    private void noteSettings() {
        NotifyService.channels(this);
        try {
            startActivity(new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID, "dienst"));
            toast("Schalte hier „Verbindung im Hintergrund“ aus.");
        } catch (ActivityNotFoundException e) {
            toast("Android-Einstellungen → Apps → Werkbank → Benachrichtigungen → „Verbindung im Hintergrund“ ausschalten.");
        }
    }

    // Bremst Android die Verbindung? Dann höchstens einmal am Tag darauf hinweisen, mit dem Weg zur Einstellung.
    private AlertDialog warning;

    private void warnRestricted() {
        if (!App.prefs(this).getBoolean("notify", false) || !App.prefs(this).getBoolean("askedBattery", false) || locked() || isFinishing()) return;
        if (App.prefs(this).getBoolean("noWarn", false) || System.currentTimeMillis() - App.prefs(this).getLong("warned", 0) < 86400000L) return;
        if (warning != null && warning.isShowing()) return;
        Uri own = Uri.parse("package:" + getPackageName());
        String why;
        Intent fix;
        if (getSystemService(ActivityManager.class).isBackgroundRestricted()) {
            why = "Android hat die Hintergrundnutzung der Werkbank eingeschränkt. Stelle unter „Akku“ auf „Nicht eingeschränkt“.";
            fix = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, own);
        } else if (!getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) {
            why = "Das Stromsparen darf die Werkbank anhalten. Erlaube die Ausnahme, sonst kommen Nachrichten verspätet.";
            fix = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, own);
        } else if (getSystemService(ConnectivityManager.class).getRestrictBackgroundStatus() == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED) {
            why = "Der Datensparmodus sperrt mobile Daten im Hintergrund. Erlaube der Werkbank uneingeschränkte Daten.";
            fix = new Intent(Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS, own);
        } else {
            return;
        }
        App.prefs(this).edit().putLong("warned", System.currentTimeMillis()).apply();
        warning = new AlertDialog.Builder(this).setTitle("Benachrichtigungen können ausbleiben").setMessage(why)
                .setPositiveButton("Einstellung öffnen", (d, w) -> {
                    try {
                        startActivity(fix);
                    } catch (ActivityNotFoundException e) {
                        toast("Android-Einstellungen → Apps → Werkbank → Akku");
                    }
                }).setNegativeButton("Später", null)
                .setNeutralButton("Nicht mehr fragen", (d, w) -> App.prefs(this).edit().putBoolean("noWarn", true).apply()).show();
    }

    private boolean onMessenger() {
        String url = web.getUrl();
        return !locked() && url != null && url.startsWith(base + "apps/messenger");
    }

    // Nur für die sichtbare Messenger-Seite der eigenen Werkbank
    private void vault(String op, Runnable action) {
        runOnUiThread(() -> {
            if (asking || !resumed || !onMessenger()) {
                answer(op, "abbruch", "");
                return;
            }
            asking = true;
            action.run();
        });
    }

    private void vaultDone(String op, String error, String key) {
        asking = false;
        if (onMessenger() || key.isEmpty()) answer(op, error, key);
    }

    private void answer(String op, String error, String key) {
        // Alle Werte stammen aus fester Auswahl bzw. sind Base64
        web.evaluateJavascript("window.wbVault && window.wbVault({op:'" + op + "',error:'" + error + "',key:'" + key + "'})", null);
    }

    /** Das Einzige, was die Website von der App sieht. Es werden nur Seiten der eigenen Werkbank geladen. */
    private class Bridge {
        private Uri target;
        private OutputStream out;

        @JavascriptInterface
        public boolean isNotify() {
            return App.prefs(MainActivity.this).getBoolean("notify", false);
        }

        @JavascriptInterface
        public void setNotify(boolean on, String title, String hint) {
            if (!on) App.prefs(MainActivity.this).edit().remove("since").remove("signedIn").apply();
            App.prefs(MainActivity.this).edit().putBoolean("notify", on).putString("title", title).putString("hint", hint).apply();
            CookieManager.getInstance().flush();
            runOnUiThread(() -> {
                if (!on) {
                    stopService(new Intent(MainActivity.this, NotifyService.class));
                    return;
                }
                App.startService(MainActivity.this);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    if (!App.prefs(MainActivity.this).getBoolean("askedNotify", false)) {
                        App.prefs(MainActivity.this).edit().putBoolean("askedNotify", true).apply();
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
                    }
                } else {
                    askBattery();
                }
            });
        }

        @JavascriptInterface
        public boolean test() {
            if (!getSystemService(NotificationManager.class).areNotificationsEnabled()) return false;
            NotifyService.show(MainActivity.this, "test", "Werkbank", 0);
            return true;
        }

        @JavascriptInterface
        public void seen(String fromId) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            for (StatusBarNotification n : manager.getActiveNotifications()) if (("msg-" + fromId).equals(n.getTag())) manager.cancel(n.getTag(), n.getId());
        }

        /** Knopf „Jetzt versuchen“ auf der Seite ohne Verbindung. */
        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> {
                if (!(web.getUrl() + "").startsWith(OFFLINE)) return;
                handler.removeCallbacks(retry);
                handler.post(retry);
            });
        }

        @JavascriptInterface
        public String vaultState(String id) {
            return Vault.state(MainActivity.this, id);
        }

        @JavascriptInterface
        public void vaultSave(String id, String salt, String key) {
            if (!id.matches("[\\w-]{1,64}") || !salt.matches("[A-Za-z0-9+/=]{8,64}") || !key.matches("[A-Za-z0-9+/]{43}=")) return;
            vault("save", () -> Vault.save(MainActivity.this, id, salt, key, (error, k) -> vaultDone("save", error, "")));
        }

        @JavascriptInterface
        public void vaultOpen(String id) {
            vault("open", () -> Vault.open(MainActivity.this, id, (error, key) -> vaultDone("open", error, key)));
        }

        @JavascriptInterface
        public void vaultClear() {
            Vault.clear(MainActivity.this);
        }

        @JavascriptInterface
        public boolean noteHidden() {
            return NotifyService.noteHidden(MainActivity.this);
        }

        @JavascriptInterface
        public void hideNote() {
            runOnUiThread(MainActivity.this::noteSettings);
        }

        @JavascriptInterface
        public boolean isLock() {
            return Lock.enabled(MainActivity.this);
        }

        // Ein- und Ausschalten gelingt nur mit Fingerabdruck oder Geräte-PIN
        @JavascriptInterface
        public void setLock(boolean on) {
            runOnUiThread(() -> {
                if (on == Lock.enabled(MainActivity.this) || asking) return;
                if (!Lock.secure(MainActivity.this)) {
                    toast("Richte zuerst eine Bildschirmsperre (PIN und Fingerabdruck) in den Android-Einstellungen ein.");
                    return;
                }
                asking = true;
                Lock.ask(MainActivity.this, on ? "Sperre einschalten" : "Sperre ausschalten", (ok, error) -> {
                    asking = false;
                    if (!ok) return;
                    App.prefs(MainActivity.this).edit().putBoolean("lock", on).apply();
                    unlocked = true;
                    leftAt = 0;
                    secureWindow();
                    Widget.redraw(MainActivity.this);
                });
            });
        }

        @JavascriptInterface
        public void widget(String json) {
            Widget.save(MainActivity.this, json);
        }

        @JavascriptInterface
        public boolean pinWidget() {
            AppWidgetManager manager = getSystemService(AppWidgetManager.class);
            return manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(new ComponentName(MainActivity.this, Widget.class), null, null);
        }

        // Knopf „Update“: lädt immer nur die APK der eigenen Werkbank; Android fragt vor dem Installieren selbst nach
        @JavascriptInterface
        public void update() {
            runOnUiThread(() -> Updater.start(MainActivity.this));
        }

        @JavascriptInterface
        public String updateState() {
            return Updater.state;
        }

        // Entschlüsselte Anhänge kommen stückweise von der Seite und landen im Ordner „Downloads“
        @JavascriptInterface
        public synchronized boolean saveBegin(String name, String mime) {
            saveAbort();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_"));
            values.put(MediaStore.Downloads.MIME_TYPE, mime.isEmpty() ? "application/octet-stream" : mime);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            try {
                target = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                out = target == null ? null : getContentResolver().openOutputStream(target);
            } catch (IOException | RuntimeException e) {
                Log.w("Werkbank", "Speichern nicht möglich", e);
            }
            if (out == null) saveAbort();
            return out != null;
        }

        @JavascriptInterface
        public synchronized boolean saveChunk(String base64) {
            if (out == null) return false;
            try {
                out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (IOException | IllegalArgumentException e) {
                Log.w("Werkbank", "Speichern abgebrochen", e);
                saveAbort();
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean saveEnd() {
            if (out == null) return false;
            try {
                out.close();
                out = null;
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(target, values, null, null);
                target = null;
                toast("Gespeichert in „Downloads“");
                return true;
            } catch (IOException | RuntimeException e) {
                saveAbort();
                return false;
            }
        }

        private void saveAbort() {
            try {
                if (out != null) out.close();
            } catch (IOException ignored) {
                // wird ohnehin gelöscht
            }
            if (target != null) getContentResolver().delete(target, null, null);
            out = null;
            target = null;
        }
    }
}
