#!/usr/bin/env bash
# Baut die Android-App -> downloads/Werkbank-Android.apk. Ohne Gradle, nur mit den Werkzeugen des Android-SDK.
#   bash android/bauen.sh [https://adresse-deiner-werkbank]     (ohne Angabe: WB_DOMAIN aus .env)
# Voraussetzung: Android-SDK (platforms;android-35, build-tools;35.0.0) in ANDROID_SDK (Standard ~/.cache/werkbank-android/sdk)
# und ein Docker-Image mit Java 17 (WB_ANDROID_IMAGE, Standard wb-android-build, siehe android/Dockerfile).
# Der Signierschlüssel liegt in ~/.config/werkbank/ und wird beim ersten Mal erzeugt. UNBEDINGT AUFHEBEN:
# Ohne ihn lässt sich die installierte App nicht mehr aktualisieren (nur deinstallieren und neu installieren).
set -euo pipefail
cd "$(dirname "$0")/.."
URL=${1:-}; [ -n "$URL" ] || URL="https://$(sed -n 's/^WB_DOMAIN=//p' .env | tail -n 1)"
[[ $URL =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?/?$ ]] || { echo "Keine gültige https-Adresse: $URL" >&2; exit 1; }
SDK=${ANDROID_SDK:-$HOME/.cache/werkbank-android/sdk}; KEYS=${WB_ANDROID_KEYS:-$HOME/.config/werkbank}; IMG=${WB_ANDROID_IMAGE:-wb-android-build}
docker image inspect "$IMG" >/dev/null 2>&1 || docker build -q -t "$IMG" -f android/Dockerfile android >/dev/null
mkdir -p "$KEYS" downloads; chmod 700 "$KEYS"
[ -f "$KEYS/android.pass" ] || (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$KEYS/android.pass")
docker run --rm --network none --user "$(id -u):$(id -g)" -e HOME=/tmp -e URL="${URL%/}/" -e VC="$(( $(date +%s) / 60 ))" \
  -v "$SDK":/sdk:ro -v "$PWD/android":/src:ro -v "$KEYS":/keys -v "$PWD/downloads":/out "$IMG" bash -euo pipefail -c '
  BT=/sdk/build-tools/35.0.0; P=/sdk/platforms/android-35/android.jar; W=$(mktemp -d); mkdir -p $W/gen $W/classes $W/dex $W/assets
  cp /src/assets/* $W/assets/; printf "%s" "$URL" > $W/assets/url.txt
  $BT/aapt2 compile --dir /src/res -o $W/res.zip
  $BT/aapt2 link -o $W/base.apk -I $P --manifest /src/AndroidManifest.xml --java $W/gen -A $W/assets --min-sdk-version 29 --target-sdk-version 34 --version-code $VC --version-name 1.0 $W/res.zip
  javac -nowarn -encoding UTF-8 --release 11 -classpath $P:$BT/core-lambda-stubs.jar -d $W/classes $(find /src/java $W/gen -name "*.java")
  $BT/d8 --release --min-api 29 --lib $P --output $W/dex $(find $W/classes -name "*.class")
  cp $W/base.apk $W/u.apk; (cd $W/dex && zip -q -u $W/u.apk classes.dex)
  $BT/zipalign -f -p 4 $W/u.apk $W/a.apk
  [ -f /keys/android.keystore ] || keytool -genkeypair -keystore /keys/android.keystore -storepass:file /keys/android.pass -keypass:file /keys/android.pass -alias werkbank -keyalg RSA -keysize 3072 -validity 10000 -dname CN=Werkbank
  chmod 600 /keys/android.keystore
  $BT/apksigner sign --ks /keys/android.keystore --ks-pass file:/keys/android.pass --out /out/Werkbank-Android.apk.neu $W/a.apk
  $BT/apksigner verify /out/Werkbank-Android.apk.neu
  mv /out/Werkbank-Android.apk.neu /out/Werkbank-Android.apk; rm -f /out/*.idsig
  # Baunummer (= versionCode), Größe und Prüfsumme: daran erkennt die App eine neuere Version
  printf "{\"build\": %s, \"size\": %s, \"sha256\": \"%s\"}" "$VC" "$(stat -c %s /out/Werkbank-Android.apk)" "$(sha256sum /out/Werkbank-Android.apk | cut -d" " -f1)" > /out/Werkbank-Android.json'
ls -l downloads/Werkbank-Android.apk
