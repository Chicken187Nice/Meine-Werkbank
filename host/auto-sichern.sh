#!/usr/bin/env bash
# Tägliche Sicherung aller Werkbank-Daten (läuft per crontab, eingerichtet von start.sh).
# Ziel: WB_AUTO_DIR aus .env (z. B. ein zweites Laufwerk), sonst der Werkbank-Ordner.
# Legt werkbank-daten-auto-JJJJ-MM-TT.tgz ab und behält die neuesten WB_AUTO_KEEP (Standard 14).
# Handgemachte Sicherungen bleiben unberührt.
# Wiederherstellen: Datei als werkbank-daten.tgz in den Werkbank-Ordner kopieren und start.sh ausführen.
set -euo pipefail
cd "$(dirname "$0")/.."
env_val() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1 | tr -d '"'"'"; }
DIR=$(env_val WB_AUTO_DIR); KEEP=$(env_val WB_AUTO_KEEP); KEEP=${KEEP:-14}
if [ -n "$DIR" ]; then
  mkdir -p "$DIR"
  # Ist das Laufwerk nicht eingehängt, läge der Ordner auf der Systemplatte: dann lieber gar nicht sichern
  if [ "$(findmnt -n -o TARGET -T "$DIR")" = "$(findmnt -n -o TARGET -T "$PWD")" ]; then
    echo "WB_AUTO_DIR ($DIR) liegt nicht auf einem eigenen Laufwerk – ist es eingehängt?" >&2; exit 1
  fi
else
  DIR=$PWD
fi
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo -n docker"
umask 077
ZIEL="$DIR/werkbank-daten-auto-$(date +%F).tgz"; TMP="$DIR/.werkbank-daten-auto.neu"
# Aus dem laufenden Container lesen: braucht kein weiteres Image
$DOCKER exec werkbank tar czf - -C /data . > "$TMP"
# Nur eine heile, nicht leere Datei übernehmen
if gzip -t "$TMP" && [ "$(tar tzf "$TMP" | wc -l)" -gt 1 ]; then
  mv -f "$TMP" "$ZIEL"
else
  rm -f "$TMP"; echo "Sicherung fehlgeschlagen" >&2; exit 1
fi
# Alte automatische Sicherungen löschen
ls -1 "$DIR"/werkbank-daten-auto-*.tgz 2>/dev/null | sort -r | tail -n +$((KEEP + 1)) | xargs -r -d '\n' rm -f --
echo "Gesichert: $ZIEL"
