# Meine Werkbank

> This project was built with Claude (Anthropic).

**A self-hosted personal dashboard in Docker:** one start page with 40+ small apps for everyday life, apprenticeship, homelab and more. Every app sits behind one login with single sign-on and per-user permissions. 2FA, brute-force protection and an end-to-end encrypted messenger are built in.

Zero-dependency Node.js · one container · runs on a laptop or a home server.

The interface is available in **six languages**. The source texts are German, and so is the detailed manual: [ANLEITUNG.md](ANLEITUNG.md).

**Contents:** [Features](#features) · [Security](#security) · [Quick start](#quick-start) · [Configuration](#configuration) · [Data & backups](#data--backups) · [Project structure](#project-structure) · [Making changes](#making-changes) · [License](#license--disclaimer)

---

## Features

### The start page
- **Six languages:** German, English, French, Spanish, Japanese and Chinese (simplified). The owner picks the site language during setup, and every user can switch their own at the top of the settings. Source texts are German; Japanese and Chinese have not been reviewed by native speakers.
- **Tiles ordered by importance:** nine colour-coded groups (Daily, Apprenticeship, Learning & knowledge, Server, Home & money, Leisure, Planning, Tools, Help). With the new layout each group is a band, and inside it every subcategory (e.g. Server → Game servers, Monitoring, Maintenance, Network) is a labelled column of compact rows. The order of the categories can be changed in the settings (Tiles tab). **Arrange tiles** lets users drag tiles within and between subcategories and groups (or move them with ‹ ›), saved per user; favourites come right after the overview, "recently used" and the cockpit sit at the bottom. Search also finds tiles by related words (e.g. "minecraft", "grades", "bug") and Enter opens the best name match. Users who never changed the section order get the new order automatically; own settings always win.
- **"Today" feed:** shows what needs your attention, e.g. an unfinished training log, a due subscription or a Pi-hole warning.
- **Notifications:** configurable per tile. Hover an icon to mute it, with undo.
- **Pins, clock and weather.**
- **Two appearances:** a new, clearer layout (jump bar, framed groups, compact pins) and the classic one, switchable per user at the top of the settings.
- **Search:** finds tiles and your own entries across your apps.
- **Personal settings:** themes, colours, background image, fonts, spacing, free tile arrangement, own groups and link tiles, saved views and much more, per user.
- **51 one-click templates:** layouts, game-inspired looks (blocky, retro, neon and more), worlds, seasons and classics, with self-drawn backgrounds and an own pixel font. Not affiliated with any game publisher.
- **Server cockpit:** car-style gauges and warning lamps at both sides (CPU, RAM, temperature, storage, network, uptime). Configurable per user.
- **Edit everywhere:** every entry in every app can be edited, not just added or deleted.

### Installable app (PWA)

The website stays as it is; on top of it Werkbank can be installed as an app (Chrome or Edge: *Install app* in the browser menu or under *My account*; iPhone: *Add to Home Screen*). This needs a valid HTTPS address. Only the installed app offers **push notifications for new messages**, also while it is in the background or closed (on a PC the browser may need to be allowed to run in the background). Notifications are delivered by the browser vendor's push service; they are encrypted and contain only the sender name, never message content. Logging out stops them. Optional: `WB_PUSH_SUBJECT` (contact address sent to the push service).

### Settings

The gear opens a two-pane settings panel (a menu with drill-down on phones) with search across all pages. *General* collects language, light/dark, overall size, start app, message duration and position, larger controls, focus outline, back-to-top button and tap vibration. *Tiles* has its own submenu: look, size (small/normal/large presets), arrangement, categories, individual tiles and own links.

### Windows program

A standalone desktop program with its own built-in browser (Electron) that shows your Werkbank, keeps running in the tray, shows notifications for new messages and can start with Windows. Build it with an official Electron `win32-x64` zip (verify it against `SHASUMS256.txt`): `python3 desktop/bauen.py electron-vX-win32-x64.zip [https://your-address]`. The result in `downloads/` is offered to signed-in users via the **App** button in the top bar. The program is unsigned; rebuild it to update the built-in browser.

**If Windows rejects the program:** before extracting, right-click the ZIP → *Properties* → tick **Unblock** → *OK*, then *Extract all* and start `Werkbank.exe`. If SmartScreen still appears, choose *More info → Run anyway*. Already extracted without unblocking: delete the folder, unblock the ZIP and extract again.

### Android app

A small native app (Java, no Google services) with a built-in browser showing your Werkbank. A foreground service keeps a connection to your server and shows notifications for new messages, also after a reboot; messages that arrived while the phone was offline are reported on reconnect. A dead connection is replaced when the app is opened and by a periodic alarm in standby (about every 9 minutes at most), notifications disappear once the message has been read on another device, and the app points to the right Android setting if battery or data saving would delay notifications. Notifications work while you are signed in (choose “Stay signed in”). Decrypted attachments are saved to *Downloads*. Requires Android 10 or newer.

Build: Android SDK (`platforms;android-35`, `build-tools;35.0.0`) in `ANDROID_SDK`, then `bash android/bauen.sh [https://your-address]`. No Gradle. The signing key is created in `~/.config/werkbank/` on the first build: **keep a copy**, updates can only be installed over the app if signed with the same key.

### Extras

Windows program: a small always-on-top **mini window** for the focus timer and time clock (button on those pages or tray menu). Android app: optional **fingerprint / device-PIN lock**, a **home screen widget** with weather and today's items (items as of the last time the start page was opened; hidden while the lock is on), and **app shortcuts** for messenger, tasks, notes and time clock.

The app notifies for new messages and once per new app version. The permanent notice Android requires for the background service can be switched off by the user (offered in the app); delivery is unaffected.

On Android the messenger vault can be unlocked by **fingerprint**: tick the box on the unlock screen once. Not the password but only the derived vault key is stored, encrypted with an Android Keystore key that requires a strong biometric and is invalidated when a new finger is enrolled.

### Updating the programs

Website changes reach both programs automatically. When a newer build of a program is offered for download, the installed one shows an **Update** button in the top bar. The Windows program downloads the new package, verifies its SHA-256, replaces its own files (restoring them if copying fails) and restarts. The Android app downloads the new APK, verifies it and hands it to the system installer, which checks the signature and asks for confirmation (the first time Android also asks to allow installs from Werkbank). The build scripts write a `.json` file with build number and checksum next to each download; without it no update is offered. Builds from before this feature need one manual update.

### Apps

| Group | Apps |
|---|---|
| **Daily** | Calendar · Kanban tasks · Notes · Encrypted messenger · Local AI assistant · Weather |
| **Apprenticeship** | Training log (Berichtsheft) · Time clock · School timetable & grades · Job application kit |
| **Learning & knowledge** | C# trainer · Typing trainer · Interactive explainers · Weekly news report · Bookmarks |
| **Server** (admins only) | System · Docker · Updates & backups · Uptime monitor · Pi-hole · Home network devices · Log |
| **Home & money** | Finances · Subscriptions · Kitchen · Household chores · Vehicle · Parcels |
| **Leisure** | Jellyfin · AMP · Mini games · Watch & reading list · Travel planner · Weekly outfits · Decision helper |
| **Planning** | Habits · Focus timer · Countdowns |
| **Tools** | Clipboard · Password generator · Calculators · Developer tools · [Flatpack Codes](#flatpack-codes) (admins only) |
| **Help** | Common problems (FAQ) · Report a bug · Ticket management (admins) |

New apps are visible only to the owner at first. Admins allow them per user under **Admin**; All server tiles (*System*, *Docker*, *Updates & backups*, *Uptime monitor*, *Pi-hole*, *Home network devices*, *Log*) are for admins only, as are *Flatpack Codes* and the server cockpit. *Common problems* and *Report a bug* are available to every account and *Ticket management* to every admin without any grant.

#### Highlights
- **Kitchen:**
  - Track your pantry, plan your week and get the shopping list built for you.
  - Every recipe has a step-by-step **cooking mode** with timers.
  - Diet filter: all, vegetarian or vegan.
  - Recipe search online via TheMealDB, translated into your language by the local AI model.
- **Weekly report:** the most important events of the week, grouped and summarised on your own server from your RSS feeds (no AI service). Reports in another language are translated by your local AI model in the background.
- **Outfits:** 6 new urban looks every Monday (slim top, baggy pants) in black & white or black & red. They come from real shop products with images and direct product links. Old weeks are deleted automatically.
- **Messenger:** messages, files and folders (up to 1 GB each, folders are zipped in the browser; large files are encrypted in blocks; a placeholder with spinner and progress bar shows the upload). Voice notes have an optional noise filter (browser noise/echo suppression and gain control, rumble filter, level compressor) and voice notes (up to 3 minutes) are encrypted in the browser (ECDH P-256 + HKDF + AES-GCM, signed with ECDSA). The server only ever stores ciphertext. Replies, reactions, editing, deleting for both, search, typing and online status, ticks for sent, delivered and read (read receipts can be switched off) and automatic locking.
- **Jellyfin:** continue watching, favourites, libraries and search, with a player for subtitles, audio tracks, quality and full screen. Everyone signs in with their own Jellyfin account; the token stays on the server.
- **AMP:** start, stop and restart the game servers of a CubeCoders AMP installation on the same machine, with CPU/RAM/player meters, address and a live console. Tick "Report on the home page when offline" on a server and the home page's "Today" list warns you as soon as it is not online (switchable with the bell). Each user with access signs in once with their own AMP account (including its two-factor code); the password is never stored, only AMP's "remember me" token on the server, which never reaches the browser. Only viewing, start/stop/restart and console commands are offered; creating, deleting, files and settings stay in AMP. Every action is logged.
- **Tickets:** every account can send a report through a form that starts with a **category** (bug, improvement suggestion, feature request, question / help, other). A bug needs title, area, severity, device, what happened and steps to reproduce (what was expected is optional); the other categories only need title, area and a description and afterwards add more in the ticket chat. Admins get a second tile with all tickets, replies, status (open, in progress, done) and deletion. Users only ever see their own tickets; unread replies show up in the notifications. Admins can add **internal notes** to tickets that are in progress or done, and are offered an optional note when marking one as done; the reporter never receives them.
- **Local AI assistant (optional):** a language model running on your own machine via Ollama. Ask it from its own page or from the button in the header of any page. It answers general questions and questions about your entries and your server. The server selects the data **before** the question is asked, using the same permissions as the apps, and only from the asking user's own folder. The model has no tools and cannot read anything else. It can also prepare entries (calendar, tasks, notes, shopping list, expenses and more) from commands in any of the six languages; nothing is saved until you confirm. Voice input: record a question with the microphone button, Whisper (whisper.cpp) transcribes it on your own machine, you check the text and send it. Limited to 75 % of the CPU. Set up with `bash ki-einrichten.sh` (downloads several GB).
- **Calendar:** month, week and list view; own, multi-day and recurring events, public holidays for all 16 German states, plus due tasks, countdowns, trips, cancellation deadlines, chores and vehicle dates from the other apps. Each source can be shown or hidden. Keyboard shortcuts (arrow keys, `T` for today, `N` for a new event) and swiping on phones. Export as `.ics`.
- **Weather:** current conditions with drawn icons, hints (ice, wind, UV), the next 24 or 48 hours as a curve with rain probability, 7 days with temperature ranges, sunrise, sunset and moon phase. Data from Open-Meteo, fetched by your browser. The same look in small on the start page.
- **Household:** recurring chores with due dates.
- **Vehicle:** fuel log, consumption, and reminders for inspection, insurance and service.
- **Time clock:** clock in and out, breaks, overtime balance, legal break warnings, CSV export.
- **Clipboard:** pass texts and links between phone and PC. Entries are stored unencrypted, so do not put passwords there.
- **Job application kit:** CV, cover letter and interview preparation, with document texts in your language.
- **Parcels:** keep track of shipments. Automatic status for DHL with a free API key, other carriers by hand with a tracking link.
- **Developer tools:** JSON, Base64/URL/hex, Unix time, regex tester, hashes and UUIDs, JWT, colours and contrast, number bases, text diff. Everything runs in the browser.
- **Flatpack Codes** (admins only): create, lock and unlock the access codes of the game *Flatpack Empire* and keep the list of locked codes in Unity Remote Config. See [Flatpack Codes](#flatpack-codes).
- **C# trainer:** learn C# coming from Java, with side-by-side comparisons, quizzes and your own flashcards.

#### Server and network
- **System:** CPU, memory and storage (including additional drives) with the history of the last hour, plus optionally the [power consumption](#power-consumption).
- **Docker:** state, CPU and memory use and restarts of your containers, updated every minute.
- **Updates & backups:** pending `apt` updates, required reboot, disk usage and the age of the last backup.
- **Home network devices:** shows who is in your network and flags unknown devices.
- **Uptime monitor:** checks websites, ports and TLS certificates every minute.
- **Pi-hole:** block rate, warnings, clients and blocklist age (v6 and v5); pausing the blocker with v6.
- **Log:** every request (kept for 14 days) and every sign-in attempt.

Docker, updates and devices come from a small script on the host (`host/sammeln.py`). The container reads its results only and has **no access to the Docker socket**.

---

## Security

- **Single sign-on / single log-out** across all apps. Users only see the apps they are allowed to use.
- **User management:** admins create users and set app access, mandatory 2FA and other options. Only the owner can grant admin rights.
- **Passwords:** scrypt hashes and a password policy (min. 10 characters, three kinds of characters below 16 characters, no common words, no repeats, sequences like abc/123 or keyboard rows, no passwords made almost only of common words and numbers, also not above 16 characters). The rules are checked live as a ticked list while typing. Users can be forced to change a password that an admin has set.
- **Sessions:** you stay signed in until you sign out (sessions expire after 400 days without a visit). Admins can set automatic sign-out and an expiry date per user.
- **2FA:**
  - TOTP (RFC 6238) with replay protection and 10 one-time recovery codes.
  - Users can reset their own password, but only with 2FA.
  - On first sign-in, after the forced password change the 2FA key is shown directly without asking for the new password again (same session, 30 minutes).
- **Brute-force protection:**
  - Lockouts per IP + account, per account and per IP.
  - Lock times grow exponentially and survive restarts.
  - Known devices can still sign in while an account is locked.
  - Admins can lift a lockout with one click in the log.
- **Transport:** HTTPS by default (self-signed certificate) and HTTP → HTTPS redirect. Optional Caddy reverse proxy with Let's Encrypt and HSTS for public access.
- **Hardening:** CSRF protection, a strict Content Security Policy, COOP/CORP headers, SSRF protection for outgoing requests and rate limits on open routes. First-time setup is only possible from the local network.

- **Container:** runs as a normal user with a read-only file system, no Linux capabilities, `no-new-privileges` and limits for memory and processes.
- **Messenger attachments:** a warning before downloading risky file types, and storage limits per user and in total. Each chat shows your usage and has a button that deletes the files you sent there (for both sides, texts stay) and frees the space.
- **AI assistant:** the model gets no tools, its answers are shown as plain text, nothing is saved without a click, and your data is marked as content, not as instructions.

**Known limits:**
- The messenger has no forward secrecy. Someone who has your password **and** the server data can read old messages.
- Attachments are end-to-end encrypted and therefore **not scanned for viruses**.
- The protection against prompt injection is not complete; small models in particular can still be misled by text in your data.
- Apart from the messenger content, data is stored unencrypted on the server. Backups contain it too, including Jellyfin and AMP tokens.

> The security measures follow common best practices but have **not been professionally audited**. See [Disclaimer](#license--disclaimer).

---

## Quick start

1. [Check the requirements](#1-requirements)
2. [Install and start](#2-install-and-start)
3. [Set up the first account](#3-first-sign-in)
4. [Add optional features](#4-optional-features)
5. [Run it day to day](#5-day-to-day)

[Something does not work?](#troubleshooting)

### 1. Requirements

| What | Needed for |
|---|---|
| Docker with the Compose plugin (on Windows: Docker Desktop) | everything |
| `git` | downloading and updating |
| Linux with `python3` and `cron` | cockpit data and the Docker, update and device tiles (updates need `apt`, e.g. Ubuntu or Debian) |
| Free ports `8443` and `8081` | access in your network |

The time zone is `Europe/Berlin`. Change `TZ` in `docker-compose.yml` if you live elsewhere.

### 2. Install and start

#### Linux server (e.g. Ubuntu)

```bash
git clone https://github.com/Chicken187Nice/Meine-Werkbank.git
cd Meine-Werkbank
echo "WB_OWNER=yourname" >> .env  # optional: name of the first account (default: admin), only before the first start
bash start.sh
```

`start.sh` does the following:
- installs Docker if it is missing (asks first)
- writes `.env` and puts your server's IP into the HTTPS certificate (your own extra lines in `.env` are kept)
- builds and starts the container
- installs a cron job that collects server data every minute
- installs a cron job that backs up all data every night at 3:30 (see [Data & backups](#data--backups))
- opens the ports in the firewall (ufw) if `sudo` works without a password, otherwise it prints the command for you

For the Docker tile your user must be allowed to use Docker without `sudo`: run `sudo usermod -aG docker $USER`, then sign out and in again. Members of the `docker` group effectively have root rights.

Then open **`https://<server-ip>:8443`**. `http://<server-ip>:8081` redirects there. Your browser warns about the self-signed certificate once. The connection is still encrypted.

#### Windows

1. Install and start **Docker Desktop**.
2. Download the project: `git clone https://github.com/Chicken187Nice/Meine-Werkbank.git`
3. Optional: copy `.env.example` to `.env` and set `WB_OWNER`.
4. Double-click **`start.bat`**. The first build takes 1–2 minutes.
5. Open **http://localhost:8081**.

To reach it from your phone or another PC, add the computer's IP to `.env` (`WB_TLS_SAN=DNS:localhost,IP:127.0.0.1,IP:192.168.x.x`), run `start.bat` again, allow TCP port 8443 for private networks in the Windows firewall and open `https://192.168.x.x:8443`.

On Windows the cockpit works, but the Docker, update and device tiles stay empty because the collector runs only on Linux.

### 3. First sign-in

1. Open the site **from your own network**. First-time setup is blocked from the internet.
2. Choose the site language and a password for the first account (at least 10 characters; below 16 characters use three kinds of characters). This account is the **owner**.
3. Set up **two-factor authentication** with an authenticator app. It is mandatory for admins; until then only *My account* is available. **Keep the recovery codes** in a safe place.
4. Add more people under **Admin** (top right) and choose which apps each of them may use.

### 4. Optional features

Everything here can be added later. After changing `.env` or `docker-compose.yml`, run `bash start.sh` (Windows: `start.bat`).

| Feature | Setup |
|---|---|
| [Internet access](#internet-access) | domain and two lines in `.env` |
| [Local AI assistant](#local-ai-assistant) | `bash ki-einrichten.sh` |
| [Power consumption](#power-consumption) | separate service on port 5005 |
| **AMP** | On the same machine it is found at port 8080. Elsewhere, set `WB_AMP_URL` in `.env`. Each user with access signs in once on the AMP page with their AMP account. |
| **Jellyfin** | On the same machine it is found at port 8096. Elsewhere, set `WB_JELLYFIN_URL` in `.env`. Each user signs in once on the Jellyfin page with their Jellyfin account. |
| **Pi-hole** | An admin enters the address and password on the Pi-hole page. |
| **Parcels** (DHL status) | An admin enters a free DHL API key on the Parcels page. |
| **Weather** | Search for your town on the Weather page. |
| **Additional drives** | Linux: drives mounted under `/mnt` or `/media` appear automatically. |
| **Flatpack Codes** | Code key and Unity service account in `.env`, see [Flatpack Codes](#flatpack-codes). |

#### Internet access

**Before you start:** finish the first sign-in and enable 2FA for every account.

Add to `.env`:

```bash
WB_DOMAIN=your-domain.com
WB_TRUST_PROXY=1
```

Then run `bash start.sh`. This also starts **Caddy** in front of the app, with automatic Let's Encrypt certificates and HSTS. Choose how visitors reach your machine:

- **Router port forwarding:** point the domain to your public IP, add `WB_PUBLIC_BIND=0.0.0.0` to `.env` and forward ports **80 and 443**. Do not forward 8081 or 8443.
- **Tunnel on the same machine** (e.g. **playit.gg**): create an HTTPS tunnel to `127.0.0.1`, ports 80 and 443, and use the tunnel address as `WB_DOMAIN`. Enable **Proxy Protocol v2** in the tunnel so lockouts see the real visitor IP.

On Windows, start with `docker compose --profile internet up -d --build` instead, and stop with `docker compose --profile internet down`. If it fails, check `docker logs werkbank-caddy`.

#### Local AI assistant

On Linux:

```bash
bash ki-einrichten.sh              # default model qwen3.5:4b
bash ki-einrichten.sh qwen3.5:2b   # smaller model
```

The script asks before it downloads several GB (Ollama, a language model and Whisper for voice input). The AI may use up to 75 % of the CPU cores and 10 GB of RAM (`WB_KI_RAM`). Afterwards, allow the *AI assistant* tile for your users under **Admin**.

#### Power consumption

The **System** page can show the current power draw. The measuring service is **not part of this repository**. Werkbank expects an HTTP service that answers `GET /api/power` like this:

```json
{"power_watt": 12.7}
```

- **Address:** `http://host.docker.internal:5005` (port 5005 on the same machine). Change it with `WB_STROM_URL` in `.env`. Check it with `curl http://<server-ip>:5005/api/power`.
- **Button "open power dashboard":** appears only when you open Werkbank through a home network or Tailscale address. It leads to the same host name on the service's port, so the service should run on the same machine.
- **No such service:** the field says that the dashboard is not responding. To hide it, change the line in `docker-compose.yml` to `- WB_STROM_URL=` (an empty value in `.env` is not enough).

#### Flatpack Codes

Manages the access codes (`FPE-XXXXX-XXXXX-XXXXX`) for the reserved online servers of the game *Flatpack Empire*. The game checks the signature of a code itself and reads the list of locked codes from **Unity Remote Config** (key `revoked_access_codes`), so codes and locks keep working while your server is off. Only the owner sees the tile at first; other admins can be allowed under **Admin**, normal accounts cannot.

**Set up** (on Linux, in the `.env` file next to `docker-compose.yml`):

1. **Code key:** in the Unity project open `Assets/_Game/Scripts/Net/ServerAccess.cs`, copy the block `Secret = { 0x59, … }` and paste it **between the quotes** of `FPE_CODE_KEY=""`. Several lines, `0x`, commas and spaces are fine; it must give 32 bytes.
2. **Service account:** in the [Unity Dashboard](https://cloud.unity.com) open *Manage organization → Service accounts*, create an account, give it the project roles **Remote Config API Reader** and **Remote Config API Editor** for the game's project and create a key:
   ```bash
   UNITY_SERVICE_KEY_ID=your-key-id
   UNITY_SERVICE_SECRET=your-secret-key
   ```
3. Run `bash start.sh`, open the tile and press **Jetzt abgleichen** (sync now).

Missing or wrong values are shown on the page. The key is checked against a known code of the game; if it does not match, no new codes can be created. Key and service account stay on the server: they are never sent to the browser, logged or committed.

**How it behaves:**

- Locking and unlocking is saved first, then uploaded and read back. If that fails, the change stays marked as *not uploaded* with a retry button. Creating codes needs no call to Unity.
- All other Remote Config entries are sent back unchanged.
- Numbers that are locked online but unknown here are taken over. Other differences show a warning with two buttons (use the online state, or upload yours); nothing is unlocked without asking.
- Codes are never deleted. Only their numbers are stored, the code follows from number and key.
- Import from the old files `ServerCodes.txt` and `RevokedCodes.txt`, export as CSV or JSON, and a history.
- A daily backup (`flatpack-codes-YYYY-MM-DD.json`, kept for 30 days) goes to `~/backups/flatpack-codes` (`start.sh` sets `WB_FPE_BACKUP_HOST_DIR`; without it, for example on Windows, an own Docker volume is used).
- On the first start a test code (number 2017677737) is added as locked.

### 5. Day to day

| Task | Linux | Windows |
|---|---|---|
| Start, or apply changes | `bash start.sh` | `start.bat` |
| Stop (data is kept) | `bash stop.sh` | `stop.bat` |
| Back up all data | `bash sichern.sh` (also runs automatically every night) | `sichern.bat` |
| Update | back up, `git pull`, `bash start.sh` | back up, `git pull`, `start.bat` |
| Read the log | `docker compose logs -f` | `docker compose logs -f` |

The container starts again by itself after a reboot (on Windows together with Docker Desktop).

**Restore or move to another Linux machine:**

1. Copy the backup next to `start.sh` and name it exactly **`werkbank-daten.tgz`** (`sichern.sh` and the automatic backup add the date to the name, so rename it).
2. Run `bash start.sh`. The backup is imported if there is no data yet.
3. To **replace** existing data, first run `bash stop.sh` and `docker volume rm werkbank_werkbank-daten`. This permanently deletes the current data.

Backups contain all accounts and entries, but **not the messenger attachments** (they live in their own volume or in `WB_MSG_HOST_DIR`; copy that separately if you need them). Keep backups private.

### Troubleshooting

| Problem | What to do |
|---|---|
| Other devices cannot open the site | Linux: `sudo ufw allow 8443/tcp && sudo ufw allow 8081/tcp`. Windows: see the firewall note above. |
| *"Die Ersteinrichtung geht nur aus dem eigenen Netz"* (first-time setup is only possible from your own network) | Open the site with the local IP, not through your domain. |
| Docker, update or device tiles are empty | Check the cron job with `crontab -l`, then run `python3 host/sammeln.py --alles` and read the error. |
| Site does not start | `docker inspect -f '{{.State.Health.Status}}' werkbank` should say `healthy`; otherwise read `docker compose logs werkbank`. |
| No button to the power dashboard | You are using the internet address. Open Werkbank with the local IP. |
| No new automatic backup | Run `bash host/auto-sichern.sh` and read the error. If `WB_AUTO_DIR` is on a second drive, it must be mounted; otherwise the backup stops on purpose instead of filling your system disk. |

---

## Configuration

Settings live in a `.env` file next to `docker-compose.yml`. `start.sh` creates it for you.

| Variable | Default | Description |
|---|---|---|
| `WB_OWNER` | `admin` | User name of the first account (only used during first-time setup) |
| `WB_HTTP_PORT` | `8081` | HTTP port (redirects to HTTPS outside localhost) |
| `WB_HTTPS_PORT` | `8443` | HTTPS port |
| `WB_HTTPS_BIND` | `0.0.0.0` | Address of the HTTPS port. `127.0.0.1` for this machine only |
| `WB_HTTP_BIND` | `127.0.0.1` | `0.0.0.0` to reach HTTP from your network |
| `WB_TLS_SAN` | `DNS:localhost,IP:127.0.0.1` | Hostnames/IPs for the self-signed certificate |
| `WB_DOMAIN` | – | Your public domain (Caddy profile) |
| `WB_TRUST_PROXY` | `0` | Set to `1` when running behind Caddy |
| `WB_PUBLIC_BIND` | `127.0.0.1` | Address for ports 80/443 of Caddy. `0.0.0.0` if your router forwards to this machine |
| `WB_PROXY_ALLOW` | `172.16.0.0/12` | Networks that may send a PROXY protocol header (real visitor IP from a tunnel) |
| `WB_KI` | *(unset)* | `1` starts the Ollama container with `start.sh` (set by `ki-einrichten.sh`) |
| `WB_KI_MODEL` | `qwen3.5:4b` | Preselected model of the AI assistant |
| `WB_KI_TRANSLATE_MODEL` | `qwen3.5:4b` | Model that translates recipes and news into the user's language |
| `WB_KI_CPUS` / `WB_KI_RAM` | `3` / `10g` | Resource limits of the Ollama container. `ki-einrichten.sh` sets the CPU value to 75 % of the host's cores |
| `WB_KI_CPUSET` | *(all)* | CPU cores shared by Ollama and Whisper, e.g. `0-2` (set by `ki-einrichten.sh`) |
| `WB_STT_MODEL` / `WB_STT_THREADS` | `small` / `3` | Whisper model and threads for voice input |
| `WB_OLLAMA_URL` | `http://ollama:11434` | Address of Ollama |
| `WB_STT_URL` | `http://whisper:8080` | Address of the speech recognition |
| `WB_JELLYFIN_URL` | `http://host.docker.internal:8096` | Your Jellyfin server |
| `WB_AMP_URL` | `http://host.docker.internal:8080` | Your AMP server |
| `WB_MSG_FILE_MB` | `1024` | Largest single attachment or zipped folder |
| `WB_MSG_QUOTA_MB` | `10240` | Attachment storage per user in the messenger |
| `WB_MSG_HOST_DIR` | own Docker volume | Folder on another drive for messenger attachments (must be writable for user 1000) |
| `WB_MSG_MARKER` | `0` | `1`: only use that folder if it contains a file named `.werkbank-anhaenge` (if the drive is missing, only files, folders and voice notes are disabled; nothing is stored elsewhere. Restart the container after mounting it again) |
| `WB_MSG_TOTAL_MB` | `200000` | Attachment storage for all users together |
| `WB_RAM` | `1g` | Memory limit of the Werkbank container |
| `WB_STROM_URL` | `http://host.docker.internal:5005` | Power consumption service, see [Power consumption](#power-consumption) |
| `WB_AUTO_DIR` | *(Werkbank folder)* | Where the nightly backup goes, ideally a second drive, e.g. `/mnt/disk2/werkbank-backups` |
| `WB_AUTO_KEEP` | `14` | How many nightly backups are kept |
| `FPE_CODE_KEY` | – | Code key of the game (32 bytes), see [Flatpack Codes](#flatpack-codes) |
| `UNITY_SERVICE_KEY_ID` / `UNITY_SERVICE_SECRET` | – | Unity service account for Remote Config |
| `WB_FPE_BACKUP_HOST_DIR` | own Docker volume (`start.sh` sets `~/backups/flatpack-codes`) | Folder for the daily backup of the codes, writable for user 1000 |

---

## Data & backups

All data lives in the Docker volume `werkbank_werkbank-daten`: accounts, settings, entries, encrypted messages, logs and the certificate.

- **Automatic backup:** every night at 3:30 `host/auto-sichern.sh` saves all data as `werkbank-daten-auto-YYYY-MM-DD.tgz` in `WB_AUTO_DIR` (default: the Werkbank folder) and keeps the newest 14. A damaged or empty archive is discarded. If `WB_AUTO_DIR` is meant to be on a second drive and that drive is not mounted, nothing is written. The *Updates & backups* page lists these backups too and warns when the last one is older than 7 days.
- **Keep backups private:** they contain password hashes, 2FA secrets and Jellyfin tokens. Files on drives such as exFAT or NTFS get their permissions from the mount options. Mount them with `umask=077` so that only your user can read them.
- **Full backup by hand and restore:** see [Day to day](#5-day-to-day).
- **Per user:** everyone can export and import their own data as JSON under *My account*.
- **Flatpack Codes:** `flatpack.json` is part of the data volume and therefore of the nightly backup. In addition a daily copy goes to `WB_FPE_BACKUP_HOST_DIR` and is kept for 30 days.
- **AI models** are stored in separate volumes and are not part of the backup.

---

## Project structure

```
├── server.js            # backend (auth, API, HTTPS) – no npm dependencies
├── jellyfin.js          # Jellyfin proxy
├── amp.js               # AMP (game servers) proxy
├── tickets.js           # bug tickets
├── flatpack.js          # access codes for Flatpack Empire, lock list in Unity Remote Config
├── ki.js                # AI assistant: permissions, data selection, Ollama
├── ki-eintragen.js      # AI assistant: proposes entries, validates and saves them after a click
├── ki-sprachen.js       # AI assistant: question keywords for the other languages
├── ki-eintragen-sprachen.js # AI assistant: entry commands, dates and times in the other languages
├── uebersetzen.js       # translates recipes and news with the local model, cached
├── sprachen.js          # loads the translations and adds them to the pages
├── bericht.js           # weekly report: groups and summarises news
├── i18n/                # translations, one line per text: German¦English¦Français¦Español¦日本語¦中文
├── host/sammeln.py      # collects server data for the cockpit and admin tiles (cron)
├── host/auto-sichern.sh # nightly backup (cron)
├── status/              # results of the collector (created on the server, not in Git)
├── werkzeug/skins.py    # draws the template backgrounds (public/assets/skins.css)
├── public/
│   ├── index.html       # start page
│   ├── login.html       # login, 2FA, password reset
│   ├── assets/          # shared JS (core.js), design system (base.css, neu.css), settings, cockpit, search, calendar and weather helpers
│   └── apps/            # one HTML file per app, plus account and admin
├── Dockerfile
├── docker-compose.yml   # app + optional Caddy (profile "internet"), Ollama and Whisper (profile "ki")
├── Caddyfile
├── .env.example         # template for your settings
├── start.sh / start.bat, stop.*, sichern.*
├── ki-einrichten.sh     # sets up the local AI
├── hochladen.sh         # commit and push (needs local Git hooks that are not part of the repository)
├── ANLEITUNG.md         # German manual
└── LICENSE
```

**Tech:** Node.js 22 (standard library only), vanilla JavaScript, HTML and CSS, the Web Crypto API, Docker and Caddy.

---

## Making changes

After editing the code, rebuild with `bash start.sh` (Windows: `start.bat`).

| Change | Also adjust |
|---|---|
| New app | add the page in `public/apps/`, register it in `public/assets/core.js` (`APPS`) and `server.js` (`APPS`) |
| New file in the main folder | add it to `Dockerfile` (`COPY`) and allow it in `.gitignore`, which blocks everything else |
| New or changed German text | add a line in `i18n/*.txt`, otherwise it stays German in all languages |
| Data format of an app | update `TARGETS` in `ki-eintragen.js` if the AI can create entries there |
| Template backgrounds | edit `werkzeug/skins.py` and run `python3 werkzeug/skins.py`; do not edit `skins.css` by hand |

---

## License & Disclaimer

This project is licensed under the [MIT License](LICENSE).

**You are free to** use this code, run it on your own machine or server, and modify it however you like.

**No warranty, no liability:** this software is provided "as is", without any warranty. I am not responsible for any problems, data loss, security incidents or other damage that may result from using, modifying or running this code. You use it entirely at your own risk.

- **Third-party content:** outfit suggestions show product images, names and links from public online shops. All images, brand names and trademarks belong to their respective owners. I am not affiliated with these shops and receive no commission.
- **External services:** some features use third-party services (e.g. TheMealDB, RSS feeds, online shops). They may change or stop working at any time.
- **Not professional advice:** the finance and other tools are simple helpers for personal organisation.

### World map (admins only)

The **Weltkarte** tile shows a dot-matrix world map in a blue hologram style: squares are servers (home server and an optional tunnel such as playit.gg), circles are accounts, orange lines connect them. Sign-in places come from the sign-in log (last 30 days). Locations are looked up **locally**: no IP address ever leaves the server, and the browser only receives place names and counts.

- Set the server and tunnel positions in `.env` as `Name|latitude|longitude`: `WB_MAP_HOME=My server|52.5200|13.4050`, `WB_MAP_HUB=Tunnel|53.5511|9.9937`.
- Optional IP database: download the free **DB-IP Lite City** file (`dbip-city-lite-YYYY-MM.mmdb.gz`, CC BY 4.0, attribution is shown on the map), unpack it to `geo/dbip-city-lite.mmdb` next to `docker-compose.yml`. Without it the map still works, but outside sign-ins cannot be placed. The land data is derived from Natural Earth (public domain).

### Account blocking, kick on revoked access, voice progress, table tiles

- **Block an account (admins):** *Administration → Block account* (1 hour … 30 days, or until you unblock). The person is signed out immediately, cannot sign in and reaches no page; *Unblock* restores access at once. Owner and yourself cannot be blocked; only the owner blocks admins. Sign-in log shows "blocked by admin".
- **Access revoked while on a page:** open pages check every few seconds; if the tile was removed from the account, the person is sent back to the start page with a note.
- **Messenger:** under voice messages a thin bar turns red up to the point the recipient has listened (like the red read ticks; only the percentage is sent, and only if read receipts are on).
- **Table tiles (admins):** *Server tables* (containers, devices, monitored services, disks and backups) and *Activity tables* (sign-ins, requests, accounts, changes, tickets): search, sort, filter, row details, CSV export. They reuse the data of the existing tiles.
- **School timetable:** times and number of lessons (up to 16) are editable.

### Finances: recurring entries, fixed saving, subscription import

- **Two tabs, same data:** *Received* shows entries as they happen (as before). *Expected* shows the whole month including recurring entries that are still due, marked "planned", so you see the expected income, expenses and balance of the month (also for future months). Both tabs share the same entries and recurring templates; planned rows can only be changed through their template. In the category list, a separate row *Already saved* (always shown) lists the saving of the month and does not count as an expense. *Already saved* can also be picked as an expense category: such an entry is booked as saving. The chart shows the last 6 months in *Received* and the chosen month plus the next 5 in *Expected*. Subscriptions whose charge already came this month (before the import) are listed in *Expected* as "already came".
- **Recurring entries:** tick "Repeat every month" on a new entry, or add one under *Recurring every month* (expense, income or saving; monthly, quarterly, half-yearly or yearly; optional end date). Due entries are booked automatically when the tile is opened, missed months are added. A deleted booking does not come back.
- **Fixed saving:** the type *Saving* books a monthly transfer, optionally into a savings goal (the goal grows by itself and shows the remaining months). Saving does not count as an expense; the overview shows it separately ("Saved by plan") and the balance after saving.
- **Savings goals** have a field *Pay in every month*: it creates the recurring saving entry for that goal (from the first of next month); an empty field removes it.
- **Import subscriptions:** one button takes all active subscriptions from the subscription killer as recurring expenses (booked on their renewal date, quarterly and yearly ones at their own rhythm; they already show up as planned in the *Expected* tab). Cancelling or deleting the subscription there ends the recurring entry; reactivating it continues it.
