#!/usr/bin/env python3
"""Baut das Windows-Programm: offizielles Electron (win32-x64) + die Dateien aus diesem Ordner -> downloads/Werkbank-Windows.zip

Aufruf:  python3 desktop/bauen.py /pfad/zu/electron-vX-win32-x64.zip [https://adresse-deiner-werkbank]
Das Electron-Paket vorher von https://github.com/electron/electron/releases laden und mit SHASUMS256.txt prüfen.
Ohne Adresse wird WB_DOMAIN aus .env verwendet. Es braucht keine Zusatzpakete."""
import hashlib, json, os, struct, sys, time, zipfile

ORDNER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(ORDNER)
if len(sys.argv) < 2: sys.exit(__doc__)
adresse = sys.argv[2] if len(sys.argv) > 2 else None
if not adresse:
    for zeile in open(os.path.join(WURZEL, '.env'), encoding='utf-8'):
        if zeile.startswith('WB_DOMAIN='): adresse = 'https://' + zeile.split('=', 1)[1].strip()
if not adresse or not adresse.startswith('https://') or len(adresse) < 12: sys.exit('Keine https-Adresse: als zweites Argument angeben oder WB_DOMAIN in .env setzen')

bau = int(time.time() // 60)  # Baunummer: daran erkennt das Programm eine neuere Version
png = open(os.path.join(WURZEL, 'public', 'assets', 'app', 'icon-192.png'), 'rb').read()
ico = struct.pack('<HHHBBBBHHII', 0, 1, 1, 192, 192, 0, 0, 1, 32, len(png), 22) + png
ziel = os.path.join(WURZEL, 'downloads', 'Werkbank-Windows.zip'); os.makedirs(os.path.dirname(ziel), exist_ok=True)
with zipfile.ZipFile(sys.argv[1]) as alt, zipfile.ZipFile(ziel + '.neu', 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as neu:
    for info in alt.infolist():
        if info.filename == 'resources/default_app.asar' or info.is_dir(): continue
        name = 'Werkbank.exe' if info.filename == 'electron.exe' else info.filename
        neu.writestr('Werkbank/' + name, alt.read(info), compress_type=zipfile.ZIP_DEFLATED)
    for datei in ('package.json', 'main.js', 'preload.js', 'update.js', 'offline.html'):
        neu.write(os.path.join(ORDNER, datei), 'Werkbank/resources/app/' + datei)
    neu.writestr('Werkbank/resources/app/config.json', json.dumps({'url': adresse.rstrip('/') + '/', 'build': bau}))
    neu.writestr('Werkbank/resources/app/icon.png', png); neu.writestr('Werkbank/resources/app/icon.ico', ico)
    neu.writestr('Werkbank/LIESMICH.txt', 'Werkbank für Windows\r\n\r\n1. Vor dem Entpacken: Rechtsklick auf die ZIP -> Eigenschaften -> "Zulassen" anhaken -> OK.\r\n   Dann den ganzen Ordner "Werkbank" an einen festen Platz entpacken (z. B. Dokumente).\r\n2. Werkbank.exe starten. Windows warnt, weil das Programm nicht signiert ist:\r\n   "Weitere Informationen" -> "Trotzdem ausführen".\r\n3. Anmelden. Beim Schließen läuft das Programm neben der Uhr weiter (Rechtsklick: komplett beenden, Autostart).\r\n')
os.replace(ziel + '.neu', ziel)
with open(ziel, 'rb') as f: summe = hashlib.file_digest(f, 'sha256').hexdigest()
with open(ziel[:-4] + '.json', 'w') as f: json.dump({'build': bau, 'size': os.path.getsize(ziel), 'sha256': summe}, f)
print('Gebaut:', ziel, round(os.path.getsize(ziel) / 1048576), 'MB')
