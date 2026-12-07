#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="$ROOT/build"
DIST_DIR="$ROOT/dist"
OUTPUT_APK="$DIST_DIR/museos-lite.apk"
SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"

if [[ -z "$SDK_ROOT" ]]; then
  echo "ANDROID_SDK_ROOT or ANDROID_HOME must point to the Android SDK." >&2
  exit 1
fi

BUILD_TOOLS="$(find "$SDK_ROOT/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
PLATFORM_DIR=""
for candidate in "$SDK_ROOT/platforms/android-35" "$SDK_ROOT/platforms/android-34"; do
  if [[ -f "$candidate/android.jar" ]]; then
    PLATFORM_DIR="$candidate"
    break
  fi
done
if [[ -z "$PLATFORM_DIR" ]]; then
  PLATFORM_DIR="$(find "$SDK_ROOT/platforms" -mindepth 1 -maxdepth 1 -type d -name 'android-*' | sort -V | tail -n 1)"
fi

if [[ -z "$BUILD_TOOLS" || -z "$PLATFORM_DIR" || ! -f "$PLATFORM_DIR/android.jar" ]]; then
  echo "Android platform/build-tools not found under $SDK_ROOT." >&2
  exit 1
fi

AAPT2="$BUILD_TOOLS/aapt2"
D8="$BUILD_TOOLS/d8"
ZIPALIGN="$BUILD_TOOLS/zipalign"
APKSIGNER="$BUILD_TOOLS/apksigner"

rm -rf "$BUILD_DIR" "$DIST_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$DIST_DIR"

"$AAPT2" compile --dir "$ROOT/res" -o "$BUILD_DIR/resources.zip"
"$AAPT2" link \
  -o "$BUILD_DIR/unsigned.apk" \
  -I "$PLATFORM_DIR/android.jar" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --java "$BUILD_DIR/gen" \
  "$BUILD_DIR/resources.zip"

mapfile -t JAVA_SOURCES < <(find "$ROOT/src" "$BUILD_DIR/gen" -name '*.java' | sort)
javac \
  -encoding UTF-8 \
  -source 17 \
  -target 17 \
  -bootclasspath "$PLATFORM_DIR/android.jar" \
  -d "$BUILD_DIR/classes" \
  "${JAVA_SOURCES[@]}"

mapfile -t CLASS_FILES < <(find "$BUILD_DIR/classes" -name '*.class' | sort)
"$D8" \
  --release \
  --min-api 24 \
  --lib "$PLATFORM_DIR/android.jar" \
  --output "$BUILD_DIR/dex" \
  "${CLASS_FILES[@]}"

(
  cd "$BUILD_DIR/dex"
  zip -q -j "$BUILD_DIR/unsigned.apk" classes.dex
)

"$ZIPALIGN" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

KEYSTORE_PATH="${ANDROID_KEYSTORE_PATH:-}"
KEYSTORE_PASSWORD="${ANDROID_KEYSTORE_PASSWORD:-}"
KEY_ALIAS="${ANDROID_KEY_ALIAS:-museos-lite}"
KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-$KEYSTORE_PASSWORD}"

if [[ -z "$KEYSTORE_PATH" ]]; then
  KEYSTORE_PATH="$BUILD_DIR/ephemeral.keystore"
  KEYSTORE_PASSWORD="$(openssl rand -base64 32)"
  KEY_PASSWORD="$KEYSTORE_PASSWORD"
  keytool -genkeypair \
    -keystore "$KEYSTORE_PATH" \
    -storepass "$KEYSTORE_PASSWORD" \
    -keypass "$KEY_PASSWORD" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 3650 \
    -dname "CN=MuseOS Lite, O=Personal Build, C=ID" >/dev/null
  echo "Signing with an ephemeral CI key (fresh install only)."
fi

"$APKSIGNER" sign \
  --ks "$KEYSTORE_PATH" \
  --ks-pass "pass:$KEYSTORE_PASSWORD" \
  --ks-key-alias "$KEY_ALIAS" \
  --key-pass "pass:$KEY_PASSWORD" \
  --out "$OUTPUT_APK" \
  "$BUILD_DIR/aligned.apk"

"$APKSIGNER" verify --verbose --print-certs "$OUTPUT_APK"
"$AAPT2" dump badging "$OUTPUT_APK"

APK_SIZE="$(stat -c%s "$OUTPUT_APK")"
APK_SHA256="$(sha256sum "$OUTPUT_APK" | awk '{print $1}')"
echo "APK_PATH=$OUTPUT_APK"
echo "APK_SIZE_BYTES=$APK_SIZE"
echo "APK_SHA256=$APK_SHA256"
