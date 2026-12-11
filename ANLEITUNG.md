# Werkbank – Anleitung

Deine persönliche Startseite mit vielen kleinen Apps. Sie läuft in Docker – auf deinem Laptop oder einem Linux-Server – mit Login, Rechten pro Nutzer und Ende-zu-Ende-verschlüsseltem Messenger.

## Von GitHub holen

```
git clone https://github.com/Chicken187Nice/Meine-Werkbank.git
cd Meine-Werkbank
```

Du brauchst **Docker** mit Compose. Für die Server-Kacheln und das Cockpit zusätzlich Linux mit `python3` und `cron` (unter Windows bleiben Docker-, Update- und Geräte-Kacheln leer).
Einstellungen stehen in `.env` neben `docker-compose.yml`; Vorlage mit allen Werten: `.env.example`. `start.sh` legt die Datei selbst an.
Optional und erst nach dem Start einzutragen: Wetterort, Pi-hole, Jellyfin-Zugang, DHL- und Pexels-Schlüssel. Die Oberfläche ist deutsch, Zeitzone `Europe/Berlin` (in `docker-compose.yml` änderbar).

## Starten (Windows)

1. **Docker Desktop** installieren und starten (docker.com → Docker Desktop for Windows).
2. Doppelklick auf **`start.bat`**. Beim ersten Mal wird das Image gebaut, das dauert 1–2 Minuten.
3. Der Browser öffnet **http://localhost:8081**.
4. **Ersteinrichtung:** Du legst das Passwort für das erste Konto fest (Benutzername aus `WB_OWNER` in `.env`, sonst `admin`; mindestens 10 Zeichen). Du bist Owner und Admin.

Stoppen mit `stop.bat`. Die Werkbank startet automatisch mit Docker Desktop (`restart: unless-stopped`).

Alternativ im Terminal in diesem Ordner:

```
docker compose up -d --build     # starten / nach Änderungen neu bauen
docker compose logs -f           # Protokoll ansehen
docker compose down              # stoppen (Daten bleiben)
```

## Auf einem Ubuntu-Server laufen lassen

1. **Optional, Daten mitnehmen:** Auf dem Laptop Doppelklick auf **`sichern.bat`** (Docker Desktop muss laufen). Daneben entsteht `werkbank-daten.tgz` mit allen Nutzern, Einstellungen und Nachrichten.
2. Den **ganzen Ordner `werkbank`** auf den Server kopieren, z. B. mit `scp -r werkbank BENUTZER@SERVER-IP:~/docker/` oder per USB-Stick oder WinSCP.
3. Auf dem Server:
   ```
   cd ~/docker/werkbank
   bash start.sh
   ```
   `start.sh` installiert bei Bedarf Docker (fragt vorher), trägt die IP des Servers ins HTTPS-Zertifikat ein, übernimmt `werkbank-daten.tgz` automatisch, baut, startet und öffnet die Firewall (ufw).
4. Im Browser: **`https://SERVER-IP:8443`**. `http://SERVER-IP:8081` leitet automatisch dorthin weiter. Die Zertifikatswarnung beim ersten Mal einmal bestätigen (selbst signiert, der Verkehr ist trotzdem verschlüsselt).

Ohne mitgenommene Daten startet die Werkbank leer, dann richtest du das erste Konto neu ein. Die Ersteinrichtung geht nur aus dem Heimnetz.
Stoppen: `bash stop.sh`. Sichern: `bash sichern.sh`. Nach einem Server-Neustart startet die Werkbank von selbst wieder.
Ports ändern: in der Datei `.env` (`WB_HTTPS_PORT`, `WB_HTTP_PORT`) und danach `bash start.sh`.
Aus dem Internet erreichbar machen: siehe *Verschlüsselung* unten (Caddy mit Let's Encrypt). Auf dem Server dazu `WB_DOMAIN`, `WB_TRUST_PROXY=1` und (bei Portfreigabe im Router) `WB_PUBLIC_BIND=0.0.0.0` in `.env` eintragen, dann `docker compose --profile internet up -d --build`.

## Über playit aus dem Internet erreichbar machen

Weg: Browser → playit (HTTPS-Tunnel mit eigener Adresse) → Caddy (80/443, nur `127.0.0.1`, Standard) → Werkbank (interner Port 8082).
Den PROXY-Kopf mit der echten Besucher-IP nimmt Caddy nur aus den Netzen in `WB_PROXY_ALLOW` an (Standard: Docker-Netze `172.16.0.0/12`).

1. Vorher für jedes Konto **Zwei-Faktor** einschalten.
2. Auf playit.gg einen **HTTPS-Tunnel** auf `127.0.0.1` Port 80 und 443 anlegen, **Proxy Protocol v2** einschalten.
3. In `.env` setzen: `WB_DOMAIN=<deine playit-Adresse>` und `WB_TRUST_PROXY=1`.
4. Starten und nach Änderungen neu bauen: `docker compose --profile internet up -d --build`
   (`start.sh` behält diese zwei Zeilen und startet Caddy dann mit.)
5. Nach Änderungen am `Caddyfile`: `docker compose --profile internet up -d --force-recreate caddy`

Klappt es nicht: `docker logs werkbank-caddy` und `docker logs werkbank` ansehen.

## Verschlüsselung: so ist der Zugriff abgesichert

- **Am Laptop selbst:** `http://localhost:8081`. Dieser Port ist nur am Laptop erreichbar, nicht im Netz.
- **Heimnetz (Handy, anderer PC):** nur verschlüsselt über `https://<Laptop-IP>:8443` (TLS 1.2/1.3). Unverschlüsselte Aufrufe aus dem Netz leitet der Server automatisch auf HTTPS um.
  1. IP des Laptops herausfinden: `ipconfig` → „IPv4-Adresse“, z. B. `192.168.178.42`.
  2. In `.env` eintragen: `WB_TLS_SAN=DNS:localhost,IP:127.0.0.1,IP:192.168.178.42`, dann `start.bat`.
  3. Am Handy die Zertifikatswarnung einmal bestätigen (selbst ausgestelltes Zertifikat, trotzdem voll verschlüsselt).
  4. Falls Windows blockiert: Windows-Firewall → eingehende Regel für TCP 8443 im **privaten** Netz.
- **Aus dem Internet:** nur über den mitgelieferten **Caddy** mit echtem Let's-Encrypt-Zertifikat. Damit gibt es keine Warnung, die Verbindung ist durchgehend verschlüsselt, HSTS ist aktiv und HTTP wird auf HTTPS umgeleitet.
  1. Domain besorgen, z. B. kostenlos bei duckdns.org, und auf deine Internet-IP zeigen lassen.
  2. Im Router (Fritz!Box: Internet → Freigaben) die Ports **80 und 443** an den Laptop weiterleiten. **8081 und 8443 nicht freigeben.**
  3. Im Werkbank-Ordner in der Eingabeaufforderung:
     ```
     set WB_DOMAIN=deinname.duckdns.org
     set WB_TRUST_PROXY=1
     set WB_PUBLIC_BIND=0.0.0.0
     docker compose --profile internet up -d --build
     ```
  4. Vorher unbedingt für jedes Konto **Zwei-Faktor** einschalten (Konto → Zwei-Faktor-Anmeldung).
  Alternative ganz ohne Portfreigabe: Cloudflare Tunnel oder Tailscale (nur deine eigenen Geräte).
- **Messenger:** zusätzlich Ende-zu-Ende-verschlüsselt. Selbst wer den Server hätte, kann die Nachrichten nicht lesen.

## Sicherheit

- Passwörter mit scrypt gehasht. Passwortregeln: mindestens 10 Zeichen, keine häufigen Wörter, nicht der eigene Name, unter 16 Zeichen drei Zeichenarten, keine Wiederholungen, Zeichenfolgen (abc, 123) oder Tastaturreihen und nicht (fast) nur häufige Wörter mit Zahlen (auch nicht ab 16 Zeichen). Die Regeln erscheinen beim Festlegen eines Passworts als Liste und werden beim Tippen abgehakt.
- **Brute-Force-Schutz auf drei Ebenen, bleibt auch nach einem Neustart erhalten:**
  - Name + IP: nach 5 Fehlversuchen 15 Minuten gesperrt.
  - Konto (über alle IPs): nach 10 Fehlversuchen 30 Minuten.
  - IP (über alle Konten): nach 20 Fehlversuchen 60 Minuten.
  - Wiederholte Sperren verdoppeln die Dauer, bis zum 8-Fachen.
  - Jeder Fehlversuch wird zusätzlich ca. 1 Sekunde verzögert.
  - Deine bekannten Geräte sind von der Kontosperre ausgenommen, damit dich ein Angreifer nicht aussperren kann.
  - Admins heben eine Sperre mit einem Knopf auf: im **Protokoll** unter „Anmeldungen“ oder in der **Verwaltung** beim betroffenen Nutzer.
  - Setzt ein Admin ein neues Passwort oder legt das Konto neu an, verschwinden die Sperren dieses Namens (nicht die Sperre einer ganzen IP).
- Beim mit ⟳ erzeugten Einmalpasswort sind Bindestriche und Leerzeichen beim Eingeben egal. Selbst gewählte Passwörter zählen genau so, wie sie sind.
- **Rückmeldungen:** Die Anmeldeseite nennt verbleibende Versuche, Sperrdauer mit Uhrzeit und Tipps. Beim Passwort haken sich die Regeln während des Tippens ab, es lässt sich anzeigen, und Feststelltaste oder Leerzeichen am Rand werden gemeldet. Neue Zugänge sehen unter „Mein Konto“ die nötigen Schritte.
- **Passwort für jemanden zurücksetzen:** Verwaltung → Nutzer → ⟳ (oder selbst eintippen) → Knopf unten zweimal anklicken (der zweite Klick bestätigt). Erst die Anzeige „Neues Passwort gespeichert“ heißt, dass es gilt. „Muss eigenes Passwort setzen“ wird dabei angehakt und lässt sich abwählen.
- **Zwei-Faktor (TOTP)** mit Schutz gegen das Wiederverwenden von Codes und 10 einmaligen **Wiederherstellungscodes**.
- **Passwort vergessen?** Auf der Login-Seite selbst zurücksetzen, mit Authenticator-Code oder Wiederherstellungscode. Danach werden alle Sitzungen beendet. Ohne 2FA setzt der Admin das Passwort zurück.
- Die Ersteinrichtung geht nur aus dem eigenen Netz, nie aus dem Internet.
- Sicherheits-Header: CSP, kein Einbetten in fremde Seiten, nosniff, COOP/CORP. Dazu CSRF-Schutz, Tempolimit für Login-Anfragen, Schutz vor Anfragen ins Heimnetz über die Feed-Funktion (SSRF), Du bleibst angemeldet, bis du dich abmeldest (nach 400 Tagen ohne Besuch läuft die Sitzung ab). Wer in der Verwaltung eine automatische Abmeldung einstellt, wird zusätzlich nach höchstens 30 Tagen abgemeldet.
- Das Protokoll in der Verwaltung zeigt Logins, neue Geräte, Sperren und Fehlversuche.
- Der Container läuft als normaler Nutzer, nicht als root.

## Nutzer & Rechte

- Nur Admins (zuerst nur der Owner) legen Nutzer an: **Verwaltung** oben rechts.
- Pro Nutzer: welche Seiten (mit **„Alles freigeben“** auf einen Klick; Seiten nur für Admins bleiben bei normalen Nutzern außen vor), Cockpit ja/nein, Admin ja/nein (vergibt nur der Owner), aktiv, Ablaufdatum, automatische Abmeldung nach Inaktivität, Pflicht zum Passwortwechsel, Pflicht zur Zwei-Faktor-Anmeldung und eine Notiz.
- **2FA-Pflicht:** Admins immer, alle anderen nach Häkchen in der Verwaltung. Wer sie noch nicht eingerichtet hat, erreicht nur „Mein Konto“. Pflicht-Konten können 2FA nicht selbst abschalten; bei neuem Handy setzt ein Admin sie zurück (der Owner bei sich selbst).
- **Eigener Name:** Nach dem ersten Anmelden und unter „Mein Konto“ wählt jeder seinen Anzeigenamen (Startseite, Messenger). Angemeldet wird weiter mit dem vom Admin angelegten Benutzernamen; die Verwaltung zeigt beide.
- **Single Sign-on:** Ein Login gilt für alle freigegebenen Seiten. **Single Logout:** Abmelden beendet die Sitzung überall. „Überall abmelden“ beendet auch die Sitzungen auf anderen Geräten.
- Jede Seite und jede API prüft die Rechte auf dem Server. Wer keine Freigabe hat, kommt auch per Direktlink nicht hinein.
- Jeder Nutzer hat seine eigenen Daten.
- **Erste Anmeldung:** Wer ein eigenes Passwort festlegen muss und 2FA-Pflicht hat, sieht danach direkt den Zwei-Faktor-Schlüssel, ohne das neue Passwort noch einmal einzugeben (30 Minuten lang, nur in dieser Anmeldung).
- Unter **Mein Konto**: Passwort ändern, **Zwei-Faktor-Anmeldung** (Authenticator-App), angemeldete Geräte, Datensicherung.

## Details zur Verschlüsselung

- Messenger: ECDH P-256 + HKDF + AES-256-GCM, ein frischer Schlüssel pro Nachricht, ECDSA-Signatur, auf 128 Byte aufgefüllt (verschleiert die Länge). Der private Schlüssel liegt mit PBKDF2 (600.000 Runden) verschlüsselt auf dem Server. Der Server speichert nur Geheimtext.
  Sicherheitsnummern zum Gegenprüfen, Warnung bei geändertem Schlüssel, Selbstzerstörung (1 h / 24 h / 7 Tage).
  Grenzen: kein Forward Secrecy wie bei Signal. Wer Passwort **und** Serverdaten hat, kann alte Nachrichten lesen.
- Der Container läuft als normaler Nutzer, nicht als root.

## Messenger

- Antworten, Reaktionen, Bearbeiten, Kopieren, Löschen für beide, Suche im Chat, Emoji-Auswahl.
- Bilder, Dateien und Ordner bis 1 GB (`WB_MSG_FILE_MB`; Büroklammer, Ablegen oder Einfügen). Beim Hochladen zeigt ein Platzhalter mit Ladekreis und Balken den Fortschritt. Sprachnachrichten haben einen abschaltbaren Geräuschfilter (Messenger-Einstellungen). Ordner werden im Browser als ZIP gepackt (höchstens 2000 Dateien, leere Ordner fehlen; Auswählen geht meist nur am PC) und Sprachnachrichten bis 3 Minuten. Alles wird vor dem Hochladen im Browser verschlüsselt.
- Online-Anzeige, „tippt …“, Lesebestätigung (✓ gesendet, ✓✓ gelesen), Ungelesen-Zähler. Unter **Einstellungen** abschaltbar; dort auch automatisches Sperren.
- Das Mikrofon darf nur die Messenger-Seite benutzen, und der Browser fragt vorher.
- Speichergrenze für Anhänge: 10 GB je Nutzer (`WB_MSG_QUOTA_MB`). Im Chat steht der Verbrauch; „Meine Dateien hier löschen“ entfernt die selbst gesendeten Dateien dieses Chats (für beide, Texte bleiben) und gibt den Platz frei. Ablageort: eigenes Volume oder `WB_MSG_HOST_DIR` (anderes Laufwerk, siehe `.env.example`). **Anhänge sind nicht in den Sicherungen.** Fehlt das Laufwerk, sind nur Dateien, Ordner und Sprachnachrichten abgeschaltet (kein Ersatzort); nach dem Wiedereinhängen `docker restart werkbank`. Was währenddessen gelöscht wird, wird danach auch vom Laufwerk entfernt. Gelöschtes bleibt in älteren Sicherungen, bis diese gelöscht werden. Der Server sieht, wer wem wann wie viel schickt, aber keine Inhalte, Dateinamen oder Reaktionen.

## Jellyfin

Die Kachel **Jellyfin** (Bereich Freizeit) zeigt Filme und Serien in der Werkbank: Weiterschauen, Als Nächstes, Favoriten, Neu hinzugefügt, Bibliotheken, Suche, Staffeln und Folgen, Player mit Untertiteln, Tonspur, Qualität und Vollbild (auch Taste **F** oder Doppelklick).

- Jeder verbindet sich einmal mit seinem **eigenen Jellyfin-Zugang**. Das Passwort wird nicht gespeichert, nur der Zugangsschlüssel von Jellyfin (`/data/jellyfin.json`, nur für den Dienst lesbar). Er erreicht nie den Browser. Er steckt in der Datensicherung, also Sicherungen geschützt aufbewahren.
- Der Browser spricht nur mit der Werkbank; Jellyfin selbst muss nicht aus dem Internet erreichbar sein. Es ist eine eigene Oberfläche, nicht die Jellyfin-Webseite: Verwaltung, Plugins und Live-TV gibt es dort weiterhin nur in Jellyfin.
- Jellyfin sieht Zugriffe über die Werkbank als lokale Zugriffe. Wer in der Werkbank freigeschaltet ist, braucht trotzdem ein Jellyfin-Konto.
- Von unterwegs (playit) ist die Qualität auf „mittel“ voreingestellt. Umwandeln rechnet ohne Grafikkarte auf dem Prozessor.
- Adresse ändern: `WB_JELLYFIN_URL` in `.env` (Standard `http://host.docker.internal:8096`).

## AMP

Die Kachel **AMP** (Bereich Server) steuert die Spielserver von CubeCoders AMP auf demselben Rechner: Übersicht mit Zustand, CPU, Speicher, Spielerzahl und Adresse, dazu Starten, Stoppen, Neustarten und eine Live-Konsole je Server.

- Bereich Freizeit, neben Jellyfin. Der Besitzer sieht sie automatisch, alle anderen (auch normale Konten) bekommen sie unter **Admin** freigegeben.
- Jeder Nutzer mit Freigabe verbindet sich einmal mit seinem **eigenen AMP-Konto** (bei Zwei-Faktor in AMP auch mit dem Code). Das Passwort wird nicht gespeichert, nur das „Angemeldet bleiben“-Token von AMP (`/data/amp.json`, nur für den Dienst lesbar). Es verlässt den Server nie. Wer die Freigabe verliert oder gelöscht wird, dessen Token wird verworfen.
- Die Werkbank bietet nur Ansehen, Starten, Stoppen, Neustarten (Server in der Instanz und die Instanz selbst) und Konsolenbefehle an. Anlegen, Löschen, Dateien, Konten und Einstellungen bleiben in AMP. Was dein AMP-Konto dort nicht darf, geht auch hier nicht. Jede Aktion steht im Protokoll.
- **Server überwachen:** Bei jedem Server gibt es ein Kästchen „Auf der Startseite melden, wenn offline“. Ist ein angehakter Server nicht online (Instanz aus, gestoppt, Fehler), steht er in der Liste „Heute“ auf der Startseite, rot als „offline“. Startet er gerade, steht dort nur „…“. Ist AMP selbst nicht erreichbar, meldet das ebenfalls. Die Häkchen gelten pro Nutzer und werden auf dem Server gespeichert. Mit der Glocke an der Kachel stellst du die Meldung ab.
- Fünf Fehlversuche beim Verbinden sperren kurz, wie bei Jellyfin (Aufheben im Protokoll).
- Adresse ändern: `WB_AMP_URL` in `.env` (Standard `http://host.docker.internal:8080`).

## Flatpack Codes

Die Kachel **Flatpack Codes** (Bereich Werkzeuge) verwaltet die Zugangs-Codes für das Spiel *Flatpack Empire*. Das Spiel prüft die Signatur eines Codes selbst und lädt die Sperrliste aus **Unity Remote Config** (Schlüssel `revoked_access_codes`). Codes und Sperren funktionieren deshalb auch, wenn der Server aus ist. Die Kachel sieht nur der Besitzer; andere Admins können sie unter **Admin** bekommen, normale Konten nicht.

**Einrichten** (in der Datei `.env` im Werkbank-Ordner):

1. **Code-Schlüssel:** im Unity-Projekt `Assets/_Game/Scripts/Net/ServerAccess.cs` öffnen, den Block `Secret = { 0x59, … }` kopieren und **zwischen die Anführungszeichen** von `FPE_CODE_KEY=""` einfügen. Mehrere Zeilen, `0x`, Kommas und Leerzeichen sind erlaubt; es müssen 32 Bytes ergeben.
2. **Service-Konto:** im [Unity Dashboard](https://cloud.unity.com) unter *Manage organization → Service accounts* ein Konto anlegen, ihm für das Projekt des Spiels die Projektrollen **Remote Config API Reader** und **Remote Config API Editor** geben, einen Key erstellen und bei `UNITY_SERVICE_KEY_ID=` und `UNITY_SERVICE_SECRET=` eintragen. Den Secret Key zeigt Unity nur einmal an.
3. `bash start.sh` ausführen, Kachel öffnen, **Jetzt abgleichen**.

Fehlen Werte oder passt der Schlüssel nicht, zeigt die Seite das an. Ohne richtigen Schlüssel lassen sich keine neuen Codes erstellen. Schlüssel und Service-Konto bleiben auf dem Server.

**So arbeitet die Seite:**

- Sperren und Freigeben wird erst gespeichert, dann hochgeladen und zurückgelesen. Klappt das nicht, steht „nicht hochgeladen“ da, mit „Erneut versuchen“.
- Andere Einträge in Remote Config bleiben unverändert.
- Online gesperrte Nummern, die hier fehlen, werden übernommen. Bei anderen Abweichungen entscheidest du: „Online-Stand übernehmen“ oder „Meinen Stand hochladen“.
- Codes werden nie gelöscht. Gespeichert wird nur die Nummer, der Code ergibt sich aus Nummer und Schlüssel.
- **Alte Dateien:** unter „Import“ den Inhalt von `ServerCodes.txt` und `RevokedCodes.txt` einfügen, „Prüfen“, dann importieren.
- **Backup:** täglich eine Datei in `~/backups/flatpack-codes/`, 30 Tage lang (zusätzlich zur nächtlichen Sicherung der Werkbank).

## Server-Kacheln und Cockpit nur für Admins

System, Docker, Updates & Backups, Dienste-Monitor, Pi-hole, Heimnetz-Geräte und Protokoll sehen nur Admins (der Besitzer automatisch, andere Admins nach Freigabe). Das Cockpit (Server-Anzeigen links und rechts) gibt es ebenfalls nur für Admins; bei normalen Konten ist es aus, auch wenn es früher angehakt war. Wer vorher eine dieser Kacheln als normales Konto hatte, sieht sie nicht mehr.

## Häufige Probleme (Hilfe)

Die Kachel **Häufige Probleme** (Bereich Hilfe, für jedes Konto) listet typische Fragen mit Lösung: Einstellungen und Startseite, Anmeldung und Konto, Apps. Mit Suchfeld; hilft nichts davon, führt ein Knopf direkt zum Bug-Formular. Die Texte stehen in `public/apps/probleme.html` und die Übersetzungen in `i18n/32-hilfe.txt`.

## Als App installieren

Die Website bleibt, wie sie ist; die App ist ein Zusatz (gleiche Anmeldung, gleiche Daten). Über die https-Adresse öffnen, dann:

- **PC (Chrome/Edge):** *Mein Konto* → **App installieren** oder das Installieren-Symbol in der Adresszeile.
- **Android (Chrome):** Menü → **App installieren**.
- **iPhone:** Safari → Teilen → **Zum Home-Bildschirm**.

Beim ersten Start fragt die App nach **Benachrichtigungen**. Danach kommen Hinweise auf neue Nachrichten auch, wenn die App im Hintergrund oder (am Android-Handy) geschlossen ist. Am PC muss der Browser im Hintergrund laufen dürfen. Die Meldung läuft verschlüsselt über den Push-Dienst des Browser-Herstellers und nennt nur den Absender. Abmelden beendet sie. Test und Ausschalten: *Mein Konto* → App.

## Einstellungen (Zahnrad)

Links (am Handy als erste Seite) steht das Menü: **Grundlagen** (Allgemein, Bedienung & Sicherheit), **Aussehen**, **Startseite** und **Daten & Konto**. Oben sucht ein Feld über alle Seiten. Die Zurück-Taste (Handy oder Browser) geht eine Ebene hoch und schließt ganz oben das Fenster.

- **Allgemein:** Sprache, Hell/Dunkel, Größe von allem, Neu/Klassisch, Animationen, Startseite nach dem Anmelden, Dauer und Position der Meldungen, größere Knöpfe, deutlicher Auswahlrahmen, Knopf „Nach oben“, Vibration beim Antippen (in der Handy-App ab der nächsten Version).
- **Kacheln (Untermenü):** Darstellung, Größe & Abstände (mit Vorgaben Klein/Normal/Groß), Anordnung & Reihenfolge, Bereiche, Einzelne Kacheln, Eigene Links.

## Windows-Programm

Oben in der Leiste **App** (oder *Mein Konto → App*) → ZIP herunterladen. Da das Programm nicht signiert ist, kann Windows es ablehnen. Deshalb so vorgehen:

1. **Vor dem Entpacken freischalten:** Rechtsklick auf die ZIP → *Eigenschaften* → unten bei „Sicherheit“ den Haken **Zulassen** setzen → *OK*.
2. **Dann entpacken:** Rechtsklick → *Alle extrahieren*, an einen festen Platz (z. B. Dokumente).
3. `Werkbank.exe` starten. Erscheint „Der Computer wurde durch Windows geschützt“: *Weitere Informationen → Trotzdem ausführen*.

Schon ohne Freischalten entpackt und abgelehnt? Den entpackten Ordner löschen, die ZIP freischalten und neu entpacken. Fehlt der Haken *Zulassen*, ist die Datei nicht gesperrt.

Beim Schließen läuft es neben der Uhr weiter und meldet neue Nachrichten; Rechtsklick auf das Symbol: Autostart, **Werkbank komplett beenden** (Windows 11 versteckt das Symbol oft hinter dem Pfeil **^** neben der Uhr; von dort lässt es sich auf die Leiste ziehen). Neu bauen (z. B. neuer Browserkern oder neue Adresse): `python3 desktop/bauen.py <electron-win32-x64.zip>`.

## Android-App

Am Handy die Werkbank im Browser öffnen, anmelden, oben auf **App** tippen → `Werkbank-Android.apk` herunterladen und öffnen. Android fragt, ob der Browser Apps installieren darf: erlauben (nur dafür; danach wieder abschaltbar). Meldet Play Protect eine unbekannte App: *Trotzdem installieren*.

In der App anmelden, Benachrichtigungen erlauben und beim Stromsparen **Erlauben** wählen. Unter *Mein Konto* **Angemeldet bleiben** wählen, sonst läuft die Anmeldung nach einiger Zeit ab und es kommen keine Meldungen mehr (die App sagt dann Bescheid). Dauerhaft sichtbar ist ein kleiner Eintrag „Wartet auf neue Nachrichten“; das verlangt Android. Manche Hersteller (Xiaomi, Huawei, Samsung) beenden Apps trotzdem: dann in den Akku-Einstellungen die Werkbank ausnehmen.

Neu bauen: `bash android/bauen.sh`. Der Signierschlüssel liegt in `~/.config/werkbank/` (`android.keystore` und `android.pass`). **Beides sichern**: Ohne ihn lässt sich die App nicht mehr aktualisieren. Ein iPhone-Programm gibt es nicht; dort bleibt die Web-App.

## Zusatzfunktionen der Programme

- **Mini-Fenster (Windows):** Auf *Fokus-Timer* oder *Arbeitszeit* oben **Mini-Fenster** anklicken, oder per Rechtsklick auf das Symbol neben der Uhr. Das Fenster wird klein und bleibt im Vordergrund; **Groß** stellt es zurück. Ein laufender Timer läuft weiter. Wechselst du die Seite, wird das Fenster wieder groß.
- **Fingerabdruck-Sperre (Android):** *Mein Konto → App → Sperre einschalten*. Entsperren mit Fingerabdruck oder ersatzweise der Handy-PIN. Gesperrt wird nach dem Schließen der App und wenn sie länger als 30 Sekunden im Hintergrund war. Voraussetzung ist eine Bildschirmsperre am Handy. Benachrichtigungen kommen weiter (nur Absender).
- **Widget (Android):** *Mein Konto → App → Widget zum Startbildschirm hinzufügen*. Es zeigt Wetter und die ersten Einträge aus „Heute“. Das Wetter holt es selbst etwa halbstündlich; „Heute“ ist der Stand vom letzten Öffnen der Startseite (mit Uhrzeit). Ist die App-Sperre an, zeigt es nur die Anzahl. Beim Abmelden wird es geleert.
- **Schnellzugriffe (Android):** App-Symbol lange drücken: Messenger, Aufgaben, Notizen, Arbeitszeit.

- **Benachrichtigungen (Android):** Gemeldet werden neue Nachrichten und, höchstens einmal je Version, ein neues App-Update (Prüfung etwa alle 6 Stunden). Den von Android verlangten Dauerhinweis „Wartet auf neue Nachrichten“ schaltest du aus über *Mein Konto → App → Dauerhinweis ausblenden*; die App bietet das auch einmal von selbst an. Nachrichten kommen trotzdem. Liest du eine Nachricht auf einem anderen Gerät (z. B. am PC), verschwindet die Benachrichtigung am Handy.
- **Verbindung im Hintergrund (Android):** Bricht sie ab, baut die App sie selbst wieder auf; ein Wecker prüft das auch im Standby (dort kann es etwa 10 Minuten dauern). Beim Öffnen der App passiert es sofort. Bremst Android die App (Stromsparen, eingeschränkte Hintergrundnutzung, Datensparmodus), weist sie höchstens einmal am Tag darauf hin und öffnet die passende Einstellung. Dafür am besten *Android-Einstellungen → Apps → Werkbank → Akku → Nicht eingeschränkt*.
- **Keine Verbindung (Android):** Die App versucht es nach 1, 3 und 8 Sekunden, dann alle 20 Sekunden; oder sofort mit **Jetzt versuchen**. Unten steht der Fehlercode.

- **Messenger per Fingerabdruck (Android):** Im Messenger beim Entsperren den Haken **Künftig mit Fingerabdruck entsperren** setzen, Passwort eingeben, Finger auflegen. Danach fragt der Messenger nur noch nach dem Finger; das Passwort geht weiterhin. Gespeichert wird nicht das Passwort, sondern nur der Tresorschlüssel, gesichert im Sicherheitsbereich des Handys. **Fingerabdruck ausschalten** steht unter dem Knopf. Nach einem neu angelernten Finger oder neuem Passwort einmal neu einrichten. Braucht einen am Handy angelernten Fingerabdruck.

## Programme aktualisieren

Änderungen an der Website kommen **von selbst** an: Programm bzw. App einmal ganz beenden und neu öffnen. Eine neue Version braucht es nur, wenn sich das Programm selbst geändert hat (neu gebaut, siehe oben). Das Programm bzw. die App merkt das selbst und zeigt oben den Knopf **Update** (Prüfung beim Öffnen und alle 30 Minuten).

- **Windows:** *Update* anklicken und bestätigen. Die neue ZIP wird geladen und geprüft, das Programm beendet sich, überschreibt seinen Ordner und startet neu. Geht etwas schief, bleibt bzw. kommt der alte Stand zurück.
- **Android:** *Update* antippen. Beim ersten Mal der Werkbank das Installieren erlauben, zurückgehen und noch einmal antippen. Android fragt vor dem Installieren nach.
- **Beenden:** Rechtsklick auf das Symbol → *Werkbank komplett beenden*. Läuft gerade ein Upload, fragt das Programm vorher.
- **Versionen von vor dem Update-Knopf** zeigen den Knopf auch, laden aber nur die Datei herunter: Windows beenden und die ZIP über den alten Ordner entpacken; Android die APK öffnen und *Aktualisieren* wählen (nicht vorher deinstallieren).

Neue Version bereitstellen: bauen (`python3 desktop/bauen.py …` bzw. `bash android/bauen.sh`). Die Skripte legen neben die Datei in `downloads/` eine `.json` mit Baunummer und Prüfsumme; ohne sie wird kein Update angeboten.

Die Programme verlängern die Anmeldung nur, wenn du sie benutzt (Eingabe in den letzten 5 Minuten), nicht durch das Mithören im Hintergrund.

## Fehler melden (Tickets)

Jedes Konto hat die Kachel **Bug melden** (Bereich Hilfe, auch als Link unten auf der Startseite). Ein Ticket beginnt mit der **Kategorie**: Bug / Fehler, Verbesserungsvorschlag, Neue Funktion wünschen, Frage / Hilfe oder Sonstiges. Bei einem Bug sind diese Felder Pflicht: Titel, Bereich, Schweregrad, Gerät, Was ist passiert, Schritte zum Nachstellen. „Was hättest du erwartet?“ ist optional. Bei den anderen Kategorien genügen Titel, Bereich und Beschreibung. Ältere Tickets gelten als Bug. Dein Browser wird automatisch mitgeschickt. Danach kannst du im Ticket jederzeit etwas nachtragen; schreibst du in ein erledigtes Ticket, wird es wieder offen. Du siehst nur deine eigenen Tickets.

Admins haben zusätzlich **Ticket-Verwaltung** (ohne Freigabe): alle Tickets, Filter Offen/Erledigt/Alle, antworten, Stand setzen (Offen, In Arbeit, Erledigt) und löschen. Neue Tickets und Antworten erscheinen als Hinweis auf der Startseite (abschaltbar). Wird ein Konto gelöscht, verschwinden auch seine Tickets. Grenzen: 10 neue Tickets pro Stunde und 30 offene je Konto. Bei Tickets in Arbeit oder erledigt können Admins **interne Notizen** schreiben; beim Markieren als erledigt wird zusätzlich nach einer Notiz gefragt (freiwillig). Notizen sehen nur Admins, nie die meldende Person.

## Sprache

Die Websiten gibt es auf **Deutsch, Englisch, Französisch, Spanisch, Japanisch und Chinesisch (vereinfacht)**.

- **Beim Einrichten** wählst du oben auf der Anmeldeseite die Sprache der Website. Sie gilt für alle, die selbst nichts gewählt haben.
- **Jeder Nutzer** stellt seine Sprache für sich um: Das Feld steht ganz oben in den Einstellungen und zeigt die gewählte Sprache.
- **Sprache der Website später ändern** (nur Owner): in den Einstellungen die Sprache wählen und darunter **„… auch als Sprache der Website festlegen“** anklicken.
- Auf der Anmeldeseite lässt sich die Sprache ebenfalls wählen; der Browser merkt sie sich.

**In deiner Sprache** sind außerdem:

- **Eintragen lassen** mit der KI (siehe KI-Assistent).
- **Bewerbungsunterlagen:** Überschriften, Beschriftungen, die festen Sätze des Anschreibens, Datumsangaben und angeklickte Vorschläge. Was du selbst schreibst, bleibt, wie du es getippt hast – schreib deine eigenen Sätze also in der Sprache, in der die Bewerbung sein soll.
- **Rezepte und Nachrichten aus dem Internet:** Die Werkbank übersetzt sie mit dem Sprachmodell auf deinem Server (siehe unten).

Was **nicht** übersetzt wird: deine eigenen Einträge, Nachrichten im Messenger und die Namen aus deiner Jellyfin-Mediathek. Zahlen und Beträge behalten die deutsche Schreibweise. Heißt ein eigener Eintrag genau wie ein Wort der Oberfläche (etwa „Heute“), kann dieses Wort auf der betreffenden Seite deutsch bleiben. Japanisch und Chinesisch hat noch niemand geprüft, der die Sprache als Muttersprache spricht.

**Übersetzungen ändern:** Die Texte stehen in `i18n/*.txt`, eine Zeile je Text: `Deutsch¦English¦Français¦Español¦日本語¦中文`. `{0}` steht für einen eingesetzten Wert, `<0>…</0>` für fett oder einen Link, `\n` für einen Zeilenumbruch. Eine leere Spalte bleibt deutsch. Danach neu bauen: `docker compose up -d --build` (mit denselben `--profile`-Angaben wie sonst).

### Übersetzte Rezepte und Nachrichten

- Dafür muss der KI-Assistent eingerichtet sein (Modell `qwen3.5:4b`, änderbar mit `WB_KI_TRANSLATE_MODEL` in `.env`). Nichts geht an einen Übersetzungsdienst. Wer die Kachel Rezepte oder Wochenbericht nutzen darf, bekommt die Übersetzung, auch ohne die KI-Kachel.
- Es dauert: Namen und Überschriften nach etwa einer Minute, ein ganzes Rezept nach einigen Minuten, ein Wochenbericht nach etwa 10 bis 20 Minuten. Solange steht das Original da, die Seite lädt die Übersetzung von selbst nach. Jeder Text wird nur einmal übersetzt und dann gespeichert.
- Rezepte werden beim Öffnen oder Übernehmen übersetzt, Wochenberichte im Hintergrund, sobald sie erstellt sind.
- Fragen im KI-Chat gehen vor: Die Übersetzung pausiert dann.
- Ein kleines Modell macht Fehler. Prüfe bei Rezepten Mengen und Zeiten am Original (Link im Rezept).

## Aufbau der Startseite

Die Kacheln stehen nach Wichtigkeit in neun Bereichen: Täglich, Ausbildung, Lernen & Wissen, Server, Zuhause & Geld, Freizeit, Planen, Werkzeuge, Hilfe. Die Reihenfolge der Bereiche stellst du unter Einstellungen, Kacheln, **Reihenfolge der Kategorien** ein; bei jeder Kachel kannst du dort auch Bereich und Unterkategorie wählen. Im neuen Aussehen ist jeder Bereich ein Band, darin steht jede **Unterkategorie** (z. B. Server → Spielserver, Überwachung, Pflege, Netzwerk) als Spalte mit Überschrift, jede Kachel ist eine kompakte Zeile mit dem aktuellen Stand oder der Beschreibung. Mit **Kacheln anordnen** (Knopf über den Bereichen) ziehst du Kacheln innerhalb einer Unterkategorie, in andere Unterkategorien oder andere Bereiche (oder verschiebst sie mit ‹ ›); das gilt nur für dein Konto. Oben stehen „Heute“, Uhr und Wetter, darunter **Meine Favoriten** (mit der Stecknadel wählbar), dann alle Bereiche; „Zuletzt benutzt“ und das Cockpit folgen unten. Die Suche findet Kacheln auch über Stichwörter („minecraft“, „noten“, „bug“) und Enter öffnet den besten Namenstreffer. Wer die Reihenfolge nie selbst geändert hat, bekommt die neue automatisch; eigene Einstellungen (Spaltenzahl, Liste, Klassisch, Reihenfolge) haben immer Vorrang.

## Aussehen: Neu oder Klassisch

Es gibt zwei Erscheinungsbilder. Umschalten: **Zahnrad** oben rechts, ganz oben **Aussehen: Neu | Klassisch**. Das gilt nur für das eigene Konto, wirkt sofort und lässt sich genauso wieder zurückstellen. Deine Einträge und Einstellungen bleiben dabei erhalten.

| | Neu (Standard) | Klassisch |
|---|---|---|
| Startseite | niedrigerer Kopfbereich; ohne Wetter-Ort nur eine schmale Zeile | wie vor dem Umbau |
| Angeheftet und Zuletzt benutzt | kompakte Leiste | große Kacheln |
| Bereiche | Sprungleiste, die beim Scrollen oben bleibt; jeder Bereich in einem Rahmen mit Farbkante, Name links | Überschriften untereinander |
| App-Seiten | flachere Kopfzeile, ruhigere Flächen | wie vor dem Umbau |

Eigene Einstellungen (Darstellung und Maße der Kacheln, Kartenstil, Abstände, Spalten, Vorlagen) gelten in beiden. **Alles auf Standard** und Vorlagen ändern das Aussehen nicht.

## Persönliche Einstellungen

Das **Zahnrad** oben rechts (oder **Mein Konto**) öffnet die Einstellungen. Sie gelten nur für das eigene Konto, wirken sofort und lassen sich mit **Rückgängig** zurücknehmen. Das Suchfeld findet jede Einstellung.

| Bereich | Was du einstellst |
|---|---|
| Vorlagen | 51 fertige Vorlagen, die mit einem Klick alles umstellen (siehe unten) |
| Design | „Überrasch mich“, 18 Designs oder ein eigenes, je Tageszeit oder wie das Gerät, Akzentfarbe, eigene Ansichten zum Umschalten |
| Farben | Farbschema, Farben je Bereich, jede Oberflächen- und Schriftfarbe einzeln, Helligkeit, Sättigung, warmes Licht, Kontrast |
| Hintergrund | Muster, Farbverlauf, eigenes Bild (abdunkeln, weichzeichnen), Schimmer, Transparenz und Milchglas |
| Schrift | Schrift für Text, Überschriften und Zahlen, Größe, Strichstärke, Zeilen- und Buchstabenabstand |
| Form | Kartenstil, Ecken, Rahmen, Symbole, Abstände, Breite, Verhalten beim Überfahren, Animationen, Scrollleisten |
| Startseite | Abschnitte und Karten anordnen, Begrüßung, Uhr (digital oder analog), „Heute“, Wetter, Kopfzeile |
| Kacheln | frei anordnen (ziehen oder Pfeile), Gliederung, Sortierung, Darstellung, Maße; je Kachel Name, Symbol, Farbe, Größe, Bereich, Sichtbarkeit; eigene Bereiche und eigene Link-Kacheln |
| Cockpit | Größe, Deckkraft, Farbe, Takt, Anzeigen und Plätze |
| Bedienung | Start-App, neuer Tab, Tastenkürzel, Zifferntasten, Nachfrage beim Abmelden, Abmelden bei Untätigkeit, eigenes CSS |
| Daten | als Datei sichern und laden, zurücksetzen |

Macht eine Einstellung (etwa eigenes CSS) die Seite unbedienbar, öffne die Adresse mit **`?sicher`** am Ende: Dann erscheint alles im Standard, und du kannst es ändern.

### Vorlagen

Eine Vorlage stellt Farben, Hintergrund, Schrift, Form, Kachelansicht und Cockpit-Aussehen auf einmal um. Deine Kacheln, Links, Anordnung, sichtbaren Abschnitte, Bedienung und eigenes CSS bleiben. **Rückgängig** holt den vorigen Stand zurück.

| Gruppe | Vorlagen |
|---|---|
| Standard und Aufbau | Standard, Symbolwand, Liste, Alles auf einen Blick, Großbild, Minimal |
| Spiele | Minecraft, Nether, Das Ende, Super Mario, Zelda, Pokémon, Tetris, Pac-Man, Game Boy, Fallout, Cyberpunk, Vice City, Portal, Valorant, League of Legends, Elden Ring, Stardew Valley, Among Us, Fortnite, Counter-Strike, ARK |
| Welten | Weltraum, Matrix, Synthwave, Tiefsee, Kirschblüte |
| Jahreszeiten und Feste | Herbst, Winter, Halloween, Weihnachten |
| Retro und Kreatives | Windows 95, Blaupause, Kreidetafel, Comic |
| Schlicht und schön | Ruhig, Neon, Papier, Konsole, Gut lesbar, Aurora, Sonnenuntergang, Minze frisch, Werkstatt, Magazin, Nachtschicht |

- Unter **Hintergrund** lassen sich Bild und Verzierungen einer Vorlage getrennt abschalten; ein eigenes Bild hat Vorrang.
- Wählst du unter **Design** ein anderes Design, verschwinden Hintergrund und Verzierungen. Vorlagen-Designs kannst du auch je Tageszeit einsetzen.
- Alle Hintergründe und die Pixelschrift sind selbst gezeichnet und an die Spiele nur angelehnt. Es besteht keine Verbindung zu deren Herstellern.
- Handschrift-Vorlagen (Kreidetafel, Comic) nutzen eine Schrift deines Geräts; fehlt sie, erscheint eine normale Schrift.

## Wochenbericht

Der Wochenbericht fasst die **wichtigsten Ereignisse der letzten 7 Tage** zusammen, statt Meldungen aufzulisten. Meldungen zum selben Ereignis werden gebündelt; vorne steht, worüber mehrere Quellen, oft und an mehreren Tagen berichten. Stichwörter bevorzugen passende Ereignisse oder zeigen auf Wunsch nur diese.

- Die Texte bestehen aus Sätzen der Quellen. Es ist kein fremder KI-Dienst beteiligt, und außer den Feeds wird nichts abgerufen. Berichte in einer anderen Sprache als deiner übersetzt das Modell auf deinem Server (siehe **Sprache**).
- Viele Feeds zeigen nur die letzten ein bis zwei Tage. Mit **Automatisch** sammelt der Server deshalb stündlich und erstellt montags ab 7 Uhr den Bericht.
- Je mehr Quellen sich überschneiden, desto besser erkennt er, was wichtig war.

## Cockpit

Auf der Startseite stehen links und rechts Anzeigen wie im Auto: Prozessor, Arbeitsspeicher, Temperatur, Verlauf, Speicherplatz als Tank, Kontrollleuchten, Netzwerk und Betriebszeit als Kilometerzähler.
Einstellen über das Tacho-Symbol oben oder unter **Mein Konto**: ein/aus, Seite und Reihenfolge je Anzeige. Auf schmalen Bildschirmen stehen sie unter der Übersicht.
Admins schalten das Cockpit in der Verwaltung pro Nutzer ab. Kontrollleuchten zu Technik-Seiten sieht nur, wer diese Seiten darf.

## Technik-Kacheln

- **Pi-hole:** Unter „Verbindung einstellen“ Adresse und App-Passwort (v6) bzw. API-Token (v5) eintragen. Die Seite zeigt Warnungen, Blockrate, Geräte und das Alter der Blocklisten. Bei v6 lässt sich der Blocker pausieren.
- **Dienste-Monitor:** prüft jede Minute Webseiten, Ports und Zertifikate. Ausfälle erscheinen auf der Startseite.
- **System:** CPU, RAM und Speicher der Docker-Umgebung.

## Protokoll (nur Admins)

Die Kachel **Protokoll** (Bereich Technik) zeigt zwei getrennte Listen:

- **Zugriffe:** jede Anfrage an die Werkbank mit Zeit, IP, Herkunft (Tunnel, Heimnetz, Tailscale), Pfad, Status, Datenmenge und angemeldetem Nutzer. Aufbewahrung 14 Tage. Der übrige Netzwerkverkehr des Servers wird nicht erfasst.
- **Anmeldungen:** wer sich angemeldet hat und wer es versucht hat, mit Grund, IP und Browser.

Unter **Aktuell gesperrt** hebst du eine Sperre mit **Aufheben** sofort auf (bei mehreren auch **Alle aufheben**). Die Fehlerzähler zu diesem Namen und dieser Adresse beginnen dann von vorn, und das Aufheben wird in der Verwaltung festgehalten.

Passwörter, Codes und URL-Parameter werden nicht gespeichert. Andere Admins sehen die Kachel erst, wenn der Owner sie ihnen freigibt.

## Server-Kacheln: Docker, Updates & Backups, Heimnetz-Geräte (nur Admins)

Die Daten sammelt `host/sammeln.py` direkt auf dem Server und legt sie in `status/` ab. Die Werkbank hängt den Ordner nur lesend ein und braucht keinen Docker-Socket.
`start.sh` richtet das automatisch ein. Von Hand (`crontab -e`):

```
* * * * * /usr/bin/flock -n $HOME/docker/werkbank/status/.lock /usr/bin/python3 $HOME/docker/werkbank/host/sammeln.py >/dev/null 2>&1
```

- **Docker:** Status, CPU, RAM, Neustarts. Jede Minute.
- **Updates & Backups:** anstehende apt-Updates (alle 30 Minuten und innerhalb einer Minute nach `apt update`/`apt upgrade`), Neustart nötig, Speicherplatz, Alter der letzten Sicherung (`werkbank-daten*.tgz` aus `sichern.sh` und der automatischen Sicherung).
- **Heimnetz-Geräte:** alle 5 Minuten Ping und ARP-Tabelle im Heimnetz. Beim ersten Lauf gelten alle gefundenen Geräte als bekannt.

Fehlersuche: `python3 host/sammeln.py --alles` von Hand ausführen. Entfernen: die Zeile aus der crontab löschen.

## Pakete

Sendungsnummer, Dienst und Inhalt eintragen. Automatischen Status gibt es nur für **DHL** mit einem kostenlosen Schlüssel von developer.dhl.com
(API „Shipment Tracking - Unified“), einzutragen auf der Pakete-Seite durch einen Admin. Dabei wird die Sendungsnummer an DHL übermittelt.
Bei anderen Diensten den Stand selbst setzen; der Link öffnet die Verfolgung beim Anbieter.

## Suche

Das Suchfeld oben auf der Startseite findet Kacheln **und deine eigenen Einträge**: Notizen, Aufgaben, Termine, Countdowns, Merkliste, Ablage,
Lesezeichen, Küche, Abos, Finanzen, Pakete, Schule, Reisen, Gewohnheiten, Berichtsheft, Haushalt und Fahrzeug. Ab zwei Zeichen erscheinen die Treffer,
mit **Pfeil runter** und **Enter** öffnest du die Kachel dazu. Durchsucht wird nur, was dir selbst gehört und in Kacheln liegt, die du nutzen darfst.
Messenger-Nachrichten sind verschlüsselt und werden nicht durchsucht.

## Haushalt, Fahrzeug, Wetter

- **Haushalt:** wiederkehrende Aufgaben anlegen (oder einen Vorschlag antippen) und mit **Erledigt** abhaken. Fälliges steht oben, auf der Startseite unter „Heute“ und im Kalender.
- **Fahrzeug:** Fahrzeug anlegen, die Termine für Hauptuntersuchung, Versicherung und Service eintragen und beim Tanken Kilometerstand, Liter und Preis notieren.
  Der Verbrauch wird von vollem Tank zu vollem Tank gerechnet, deshalb erscheint er ab der zweiten vollen Füllung. Erinnerungen kommen 30 Tage vorher.
- **Wetter:** aktuelles Wetter mit gezeichnetem Symbol und Hinweisen (Glätte, Wind, UV, Schirm), Kacheln für gefühlte Temperatur, Wind, Böen, Luftfeuchte, Regen und UV, Sonnenbogen, die nächsten 24 oder 48 Stunden als Kurve mit Regenwahrscheinlichkeit, sieben Tage mit Temperatur-Spannbalken sowie Tageslänge und Mondphase. Gilt für den Ort, der auch auf der Startseite steht; die Wetter-Kachel dort sieht ähnlich aus und führt per Klick hierher. Die Daten holt dein Browser direkt bei Open-Meteo; dabei werden die Koordinaten des Orts übermittelt.

Neue Nutzer bekommen die drei Kacheln erst, wenn du sie in der **Verwaltung** freigibst.

## Kalender

- Ansichten **Monat**, **Woche** und **Liste**; die Wahl merkt sich jedes Gerät. Heute ist farbig markiert, ein angeklickter Tag bekommt einen Rahmen, rechts stehen seine Einträge.
- **+ Termin**, Doppelklick auf einen Tag oder das **+**, das beim Darüberfahren erscheint. Termine können mehrtägig sein (als durchgehender Balken) und sich wöchentlich, monatlich oder jährlich wiederholen.
- Unter dem Kalender das **Bundesland** wählen, dann stimmen die Feiertage. Daneben lassen sich eigene Termine, Feiertage und jede andere Kachel ein- und ausblenden.
- Tastatur: Pfeiltasten wechseln den Tag, Bild auf/ab blättert, Enter legt an, **T** springt zu heute, **N** öffnet einen neuen Termin. Am Handy blättert Wischen.
- Zusätzlich erscheinen fällige Aufgaben, Countdowns, Reisen, Kündigungsfristen, Haushalt und Fahrzeugtermine, aber nur aus Kacheln, die du selbst nutzen darfst. Ändern kannst du sie in der jeweiligen Kachel.
- **Als .ics speichern** erzeugt eine Datei mit deinen eigenen Terminen für Handy oder Outlook. Die Werkbank gleicht sich nicht selbst mit anderen Kalendern ab.

## Arbeitszeit

- **Kommen**, **Pause**, **Gehen**. Vergessene oder falsche Zeiten korrigierst du unten über den Stift am Tag.
- Unter **Einstellungen**: Wochenstunden, Arbeitstage, Bundesland, Startstand des Stundenkontos und „unter 18“ (strengere Pausenregeln).
- Das Stundenkonto zählt nur eingetragene, abgeschlossene Tage. Die Hinweise zu Pausen und Höchstzeiten sind eine Hilfe und ersetzen weder die Zeiterfassung im Betrieb noch eine Rechtsauskunft.

## Merkliste, Ablage, Dev-Werkzeuge

- **Merkliste:** Filme, Serien, Bücher und Spiele mit Stand (geplant, läuft, fertig), Fortschritt, Notiz und Sternen. **Was als Nächstes?** schlägt etwas Geplantes vor.
- **Ablage:** Text am einen Gerät ablegen, am anderen kopieren. Die Seite lädt alle paar Sekunden nach. Die Texte liegen **unverschlüsselt** auf dem Server, also keine Passwörter. Höchstens 200 Einträge mit je 20.000 Zeichen.
- **Dev-Werkzeuge:** JSON, Kodieren, Zeitstempel, Regex, Prüfsummen und UUID, JWT, Farben, Zahlensysteme, Textvergleich. Alles rechnet im Browser, nichts wird gespeichert. Prüfsummen brauchen eine sichere Verbindung (https oder localhost).

Neue Kacheln sieht zuerst nur der Owner. Für andere Nutzer gibst du sie in der **Verwaltung** frei.

## KI-Assistent (lokal)

Ein Sprachmodell, das auf deinem eigenen Server läuft (Ollama). Nichts geht an einen fremden KI-Dienst.

**Einrichten** (einmal, lädt mehrere Gigabyte, darin etwa 1 GB für die Spracheingabe):

```
bash ki-einrichten.sh qwen3.5:4b qwen3.5:2b
docker compose --profile internet --profile ki up -d --build
```

Ohne Internet-Zugriff von außen lässt du `--profile internet` weg. Unter Windows (`start.bat`) wird die KI nicht automatisch mitgestartet.

**Benutzen:** Kachel **KI-Assistent** oder der Funken-Knopf oben rechts auf jeder Seite. Auf einer Unterseite weiß die KI, wo du bist, und liest deren Einträge mit. Unter jeder Antwort steht, welche Bereiche sie gelesen hat.

**Was sie sieht:**

- Nur, was dein Konto selbst sehen darf. Der Server sucht die Daten vor der Frage aus; das Modell selbst hat keinen Zugriff auf irgendetwas.
- Von Einträgen nur deine eigenen, nie die anderer Nutzer. Das gilt auch für Admins und den Owner.
- Fragst du nach den Terminen oder Einträgen eines anderen Kontos („Welche Termine hat …?“), antwortet die KI nur, dass sie darüber keine Auskunft gibt. Bei Personen ohne Konto gibt sie dieselbe Auskunft, dort hält sich aber nur das Modell daran. In keinem Fall hat sie fremde Einträge vorliegen.
- Aus dem **Protokoll** liest sie nur deine eigenen Anmeldungen, von allen anderen bloß Anzahlen. Wer sich wann angemeldet hat, siehst du in der Kachel selbst.
- Serverdaten (Docker, Pi-hole, Heimnetz …) nur mit der Freigabe der jeweiligen Kachel.
- Nie Passwörter, Schlüssel oder den Messenger.
- Mit abgewähltem **Meine Daten nutzen** gar nichts davon (antwortet dann schneller).

### Sprechen statt tippen

Der **Mikrofon-Knopf** neben dem Eingabefeld nimmt auf (höchstens 60 Sekunden). Ein zweiter Klick beendet die Aufnahme, danach steht der Text im Feld. Prüf ihn und drück **Fragen**: Abgeschickt wird nie von selbst. **Verwerfen** bricht ab.

- Erkannt wird in der Sprache, die du für die Website eingestellt hast.
- Die Erkennung läuft mit Whisper auf deinem Server. Die Aufnahme geht nirgendwo anders hin und wird nicht gespeichert.
- Beim ersten Mal fragt der Browser nach dem Mikrofon. Es funktioniert nur über eine verschlüsselte Adresse (`https`) oder direkt am Server (`localhost`).
- Ein paar Sekunden Sprache brauchen etwa 7 Sekunden zum Umwandeln. Namen und Fachwörter versteht das Modell nicht immer richtig.
- Ein genaueres, aber langsameres Modell: `WB_STT_MODEL=medium` in `.env` eintragen und `bash ki-einrichten.sh` erneut ausführen (lädt etwa 1,5 GB).

### Eintragen lassen

Schreib einfach, was wohin soll:

- „Trag morgen um 15 Uhr Zahnarzt ein“
- „Setz Milch und Eier auf die Einkaufsliste“
- „Neue Aufgabe: Berichtsheft abgeben bis Freitag, hohe Priorität“
- „Trag ein, dass ich gestern 12,50 € für Döner ausgegeben habe“

Das geht in **der Sprache, die du für die Website eingestellt hast** (Deutsch geht immer), zum Beispiel:

- „Add dentist tomorrow at 3 pm to the calendar“
- « Ajoute dentiste demain à 15 h au calendrier »
- «Añade leche y huevos a la lista de la compra»
- 「明日15時に歯医者をカレンダーに追加して」
- “把明天15点看牙医添加到日历”

Einen Wecker gibt es nicht: „Stell einen Wecker morgen um 6“ wird ein Kalendereintrag, es klingelt nichts.

Die KI **speichert nie von selbst**. Sie zeigt eine Karte mit den Angaben; du kannst sie ändern, mit **Eintragen** speichern oder **Verwerfen**. Datum, Uhrzeit und Beträge liest der Server selbst aus deinem Text.

Möglich in: Kalender, Aufgaben, Notizen, Küche (Einkaufsliste, Vorrat), Finanzen (Buchung, Sparziel), Abo-Killer, Countdowns, Gewohnheiten, Merkliste, Ablage, Pakete, Schule (Note), Arbeitszeit, Berichtsheft, C#-Trainer (Lernkarte) und Reiseplaner (Packliste). Immer nur in Kacheln, die dein Konto benutzen darf, und nur bei deinen eigenen Einträgen. Ändern und Löschen geht nur in der Kachel selbst. Vorhandenes wird nie überschrieben.

Hast du dieselbe Kachel noch in einem anderen Fenster offen, lädt es beim nächsten Speichern neu, damit der neue Eintrag nicht verloren geht.

### Prozessor

Die KI darf höchstens **75 %** des Prozessors nutzen (auf 4 Kernen also 3). Sprachmodell und Spracherkennung teilen sich dabei dieselben Kerne. `ki-einrichten.sh` rechnet das für deinen Rechner aus und trägt `WB_KI_CPUS`, `WB_KI_CPUSET` und `WB_STT_THREADS` in `.env` ein.

**Modelle:** `qwen3.5:4b` ist voreingestellt (gründlicher), `qwen3.5:2b` ist schneller, schreibt aber öfter Ungenaues. Umschalten kannst du unter dem Eingabefeld.

**Gut zu wissen:** Ohne Grafikkarte braucht eine Antwort Geduld. Gemessen auf einem i5 mit 4 Kernen: erstes Wort nach etwa 20–30 s (klein) bzw. 35–50 s (groß), fertig nach 30–80 s. Auf schnellerer Hardware entsprechend weniger. Es wird immer nur eine Antwort gleichzeitig berechnet, weitere warten. Kleine Modelle irren sich öfter als große Online-Dienste, besonders beim Rechnen und bei Fakten. Dein Chatverlauf wird bei deinen Daten gespeichert (**Neuer Chat** löscht ihn).

Neue Nutzer bekommen die KI erst, wenn du die Kachel in der **Verwaltung** freigibst.

## Hinweise auf der Startseite

Jede Kachel kann im Bereich „Heute“ melden, was fehlt oder ansteht, zum Beispiel ein unfertiges Berichtsheft, fällige Aufgaben oder Pi-hole-Warnungen.
Mit der **Glocke** an jeder Kachel oder über **„Hinweise einstellen“** schaltest du das pro Kachel an oder aus.

## Outfits der Woche

Jeden Montag (neue Kalenderwoche) stellt der Server automatisch 6 Outfits zusammen, gemischt in Schwarz-Weiß und Schwarz-Rot, oben slim, unten baggy.
Zu jedem Look lädt er ein echtes Foto herunter. Ohne Schlüssel kommt es von Openverse (frei lizenziert, mit Bildnachweis).
Mit einem kostenlosen Schlüssel von pexels.com/api werden die Fotos hochwertiger: auf der Outfits-Seite unter „Einstellungen (Admin)“ eintragen.
Die Fotos der Vorwoche werden danach gelöscht, es bleiben keine alten Dateien liegen. Zu jedem Teil gibt es Links zu Zalando, ABOUT YOU und ASOS.
Ohne Internet werden die Outfits erst einmal ohne Fotos erstellt, und der Server versucht es alle 30 Minuten erneut.

## Daten & Sicherung

Alles liegt im Docker-Volume `werkbank_werkbank-daten`. Jeder Nutzer kann unter *Mein Konto* seine Daten als JSON sichern und wieder einspielen.
Alles komplett sichern: `sichern.bat` (Windows) bzw. `bash sichern.sh` (Linux).

**Automatisch:** Jede Nacht um 3:30 sichert `host/auto-sichern.sh` alles als `werkbank-daten-auto-JJJJ-MM-TT.tgz` und behält die letzten 14 (`start.sh` richtet das ein). Ziel ist `WB_AUTO_DIR` in `.env`, am besten ein zweites Laufwerk; ohne Eintrag der Werkbank-Ordner. Ist das zweite Laufwerk nicht eingehängt, wird absichtlich nichts geschrieben, damit die Systemplatte nicht vollläuft. Die Sicherungen erscheinen in der Kachel „Updates & Backups“.
Sicherungen enthalten Passwort-Hashes, 2FA-Schlüssel und Jellyfin-Zugänge. Laufwerke mit exFAT oder NTFS deshalb mit `umask=077` einhängen, dann kann sie nur dein Konto lesen.
Wiederherstellen: die gewünschte Datei als `werkbank-daten.tgz` neben `start.sh` legen und `bash start.sh` ausführen.

## Auf GitHub sichern (nur für eigene Kopien)

```
bash hochladen.sh "Was ich geändert habe"
```

Ins Git kommen nur Quelldateien: `.gitignore` sperrt alles und erlaubt einzeln. `.env`, `status/`, Sicherungen, Notizen und alle Nutzerdaten bleiben auf dem Server.
Das Skript verlangt eine lokale Schutzprüfung (`.git/hooks/pre-commit` und `pre-push`), die nach privaten Daten und Konfliktresten sucht. Sie liegt nicht im Repository; ohne sie bricht das Skript ab.
Vor dem Hochladen holt es Änderungen von GitHub ab. Bei einem Konflikt bricht es ab, statt eine kaputte Datei hochzuladen.
Dateien nicht gleichzeitig auf der GitHub-Webseite und auf dem Server ändern.

## Port ändern

Eine Datei `.env` neben `docker-compose.yml` anlegen bzw. ändern, z. B. `WB_HTTP_PORT=3000` und `WB_HTTPS_PORT=3443`. Danach neu starten.

## Weltkarte (nur Admins)

Die Kachel **Weltkarte** (Bereich Server) zeigt auf einer blauen Hologramm-Weltkarte, wo Server und Dienste stehen (Quadrate) und von wo sich Konten anmelden (Kreise). Orange Linien verbinden sie: Anmeldungen von außen laufen über den Tunnel (z. B. playit) zum Heimserver. Rechts siehst du die Dienste und die Anmeldungen der letzten 30 Tage. Hinfahren zeigt Name, Ort, Anzahl und letzte Anmeldung. Oben wechselst du zwischen „Alle Punkte“, „Europa“ und „Welt“.

- **Standorte:** in der `.env` als `Name|Breite|Länge` eintragen, z. B. `WB_MAP_HOME=Mein Server|52.5200|13.4050` und `WB_MAP_HUB=Tunnel|53.5511|9.9937`.
- **Anmeldeorte:** Dafür braucht es die kostenlose Datenbank **DB-IP Lite City** (`.mmdb`, entpackt nach `geo/dbip-city-lite.mmdb`). Sie wird nur lokal gelesen, keine IP-Adresse wird an Dritte gesendet; an den Browser gehen nur Ortsnamen. Ohne Datei erscheinen nur Server, Heimnetz und Tailscale.

## Stundenplan: Zeiten und Anzahl der Stunden

Unter **Schule → Stundenplan** öffnet „Zeiten und Stunden anpassen“ eine Liste mit Beginn und Ende jeder Stunde. Pausen ergeben sich aus den Lücken. Du kannst Stunden hinzufügen (bis 16), entfernen oder mit „Standard“ zurücksetzen. Die Startseite nutzt die Zeiten automatisch.

## Konto zeitweise sperren

In der **Verwaltung** hat jedes Konto den Knopf **Konto sperren**: 1 Stunde, 8 Stunden, 1 Tag, 1 Woche, 30 Tage oder „Bis ich wieder entsperre“. Die Person wird sofort abgemeldet, kann sich nicht mehr anmelden und kommt auf keine Seite. **Entsperren** gibt den Zugang sofort wieder frei, eine zeitliche Sperre endet von selbst. Den Owner und dich selbst kannst du nicht sperren, Admins sperrt nur der Owner. Im Protokoll steht „Zugang vom Admin gesperrt“.

## Zugriff entzogen: Rauswurf von der Seite

Nimmst du jemandem eine Kachel weg, während die Person auf dieser Seite ist, wird sie nach wenigen Sekunden mit einem Hinweis zur Startseite geschickt.

## Messenger: Hörfortschritt bei Sprachnachrichten

Unter einer Sprachnachricht zeigt ein dünner Balken, wie weit der Empfänger zugehört hat: Er färbt sich in der Farbe der Kachel (Kategoriefarbe bzw. deine Akzentfarbe) bis zu dieser Stelle, genau wie die „gelesen“-Haken. Es wird nur der Prozentwert übertragen, und nur wenn die Lesebestätigungen eingeschaltet sind.

## Tabellen-Kacheln (nur Admins)

**Server-Tabellen** zeigt Container, Geräte im Heimnetz, überwachte Dienste sowie Festplatten und Sicherungen. **Aktivitäts-Tabellen** zeigt Anmeldungen, Zugriffe, Konten, Änderungen und Tickets. Beide haben Suche, Sortierung per Spaltenkopf, Filter, Antippen einer Zeile für alle Angaben und „CSV“ zum Speichern. Die Daten kommen von den jeweiligen Kacheln (Dienste, Geräte, Protokoll, Tickets); fehlt dir deren Freigabe, bleibt der Reiter leer mit Hinweis.

## Finanzen: wiederkehrende Buchungen, festes Sparen, Abos übernehmen

- **Zwei Tabs mit denselben Daten:** **Eingetroffen** zeigt Buchungen, sobald sie eintreffen (wie bisher). **Voraussichtlich** zeigt den ganzen Monat inklusive der wiederkehrenden Buchungen, die noch ausstehen (mit „geplant“ markiert): so siehst du, wie viel du in diesem Monat voraussichtlich einnimmst, ausgibst und übrig hast, auch für kommende Monate. Beide Tabs nutzen dieselben Buchungen und Vorlagen; geplante Zeilen änderst du über ihre Vorlage (✎). Bei „Ausgaben nach Kategorie“ steht immer eine eigene Zeile **Bereits gespart** (Sparen des Monats, zählt nicht als Ausgabe). **Bereits gespart** lässt sich auch als Kategorie bei einer Ausgabe wählen; die Buchung zählt dann als Sparen. Das Diagramm zeigt unter „Eingetroffen“ die letzten 6 Monate, unter „Voraussichtlich“ den gewählten Monat und die 5 folgenden (Ausblick). Abos, deren Abbuchung in diesem Monat schon vor dem Übernehmen kam, stehen unter „Voraussichtlich“ als „schon gekommen“ in der Liste.
- **Jeden Monat gleich:** Beim Buchen den Haken **Jeden Monat wiederholen** setzen oder im Feld **Jeden Monat wiederkehrend** mit **+ Neu** eine Vorlage anlegen (Ausgabe, Einnahme oder Sparen; monatlich, vierteljährlich, halbjährlich oder jährlich; auf Wunsch mit Enddatum). Fällige Buchungen trägt die Kachel beim Öffnen selbst ein, auch verpasste Monate. Eine gelöschte Buchung kommt nicht wieder. Änderungen an einer Vorlage gelten nur für künftige Buchungen.
- **Schon monatlich gespart:** Die Art **Sparen (Dauerauftrag)** bucht jeden Monat einen festen Betrag, auf Wunsch auf ein Sparziel (das Ziel wächst von selbst und zeigt, in wie vielen Monaten es voll ist). Sparen zählt nicht als Ausgabe. Die Übersicht zeigt es getrennt („Fest gespart“) und den Rest nach dem Sparen; die Sparquote bleibt der Anteil, der nicht ausgegeben wird.
- **Sparziel mit Monatsbetrag:** Im Sparziel gibt es das Feld **Jeden Monat einzahlen (€)**. Es legt die wiederkehrende Spar-Buchung für dieses Ziel an (ab dem nächsten Monatsersten); ein leeres Feld entfernt sie. Die Rate steht auch unter „Jeden Monat wiederkehrend“.
- **Abos per Knopf übernehmen:** **Abos übernehmen** holt alle aktiven Abos aus dem Abo-Killer als wiederkehrende Ausgaben (Kategorie „Abos“; gebucht wird am Verlängerungsdatum, vierteljährliche und jährliche im eigenen Rhythmus; im Tab „Voraussichtlich“ siehst du sie schon vorher). Schon übernommene werden nicht doppelt angelegt. Kündigst oder löschst du das Abo im Abo-Killer, endet die Vorlage beim nächsten Öffnen der Finanzen; wird es reaktiviert, läuft sie weiter.
