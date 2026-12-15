#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
OUT_DIR="$ROOT_DIR/releases"

SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK/build-tools/34.0.0"
PLATFORM_JAR="$SDK/platforms/android-34/android.jar"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$BUILD_DIR/assets" "$OUT_DIR"

# 1. Build web bundle + standalone HTML
cd "$ROOT_DIR"
npm run build
node "$ROOT_DIR/scripts/build-standalone.mjs"
cp "$ROOT_DIR/dist/rerun-standalone.html" "$BUILD_DIR/assets/index.html"

# 2. Compile Android resources (launcher icons -> real resources.arsc)
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/res.zip"

# 3. Link resources, manifest & assets into base APK
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  --min-sdk-version 21 \
  --target-sdk-version 34 \
  --version-code 3 \
  --version-name 0.3.0 \
  -A "$BUILD_DIR/assets" \
  "$BUILD_DIR/res.zip" \
  -o "$BUILD_DIR/unsigned.apk"

# 4. Compile Java activity & convert to DEX
javac --release 11 \
  -classpath "$PLATFORM_JAR" \
  -d "$BUILD_DIR/classes" \
  "$ANDROID_DIR/src/com/aeorsyn/rerun/MainActivity.java"

"$BUILD_TOOLS/d8" \
  --min-api 21 \
  --lib "$PLATFORM_JAR" \
  --output "$BUILD_DIR/dex" \
  "$BUILD_DIR/classes/com/aeorsyn/rerun/MainActivity.class"

# 5. Store classes.dex uncompressed (-0) for Android 10+ mmap compatibility
(cd "$BUILD_DIR/dex" && zip -q -0 "$BUILD_DIR/unsigned.apk" classes.dex)

# 6. Align APK on 4-byte boundaries
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

# 7. Use persistent debug keystore backdated to 2020-01-01 so certificate is valid on any real device clock
KEYSTORE="$ANDROID_DIR/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass android \
    -alias androiddebugkey \
    -keypass android \
    -keyalg RSA \
    -keysize 2048 \
    -startdate "2020/01/01 00:00:00" \
    -validity 20000 \
    -dname "CN=RERUN Debug,O=Aeorsyn,C=US" >/dev/null 2>&1
fi

# 8. Sign with v1 + v2 + v3 schemes for maximum Android 5–16 compatibility
APK_OUT="$OUT_DIR/rerun-android.apk"
"$BUILD_TOOLS/apksigner" sign \
  --min-sdk-version 21 \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --ks-key-alias androiddebugkey \
  --key-pass pass:android \
  --out "$APK_OUT" \
  "$BUILD_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose --min-sdk-version 21 "$APK_OUT"
"$BUILD_TOOLS/zipalign" -c -v 4 "$APK_OUT"
keytool -list -v -keystore "$KEYSTORE" -storepass android | grep -E "Valid from:"
ls -lh "$APK_OUT"
