#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${ANDROID_HOME}/build-tools/35.0.0"
PLATFORM_JAR="${ANDROID_HOME}/platforms/android-35/android.jar"

SRC_DIR="${ROOT_DIR}/android/app/src/main"
BUILD_DIR="${ROOT_DIR}/android/build"
OUT_APK="${ROOT_DIR}/public/gridfall.apk"

rm -rf "${BUILD_DIR}"
mkdir -p "${BUILD_DIR}/res" "${BUILD_DIR}/gen" "${BUILD_DIR}/obj" "${BUILD_DIR}/dex"

echo "[1/5] Compiling resources with aapt2..."
"${BUILD_TOOLS}/aapt2" compile --dir "${SRC_DIR}/res" -o "${BUILD_DIR}/res/compiled.zip"

echo "[2/5] Linking APK resources..."
"${BUILD_TOOLS}/aapt2" link \
  -I "${PLATFORM_JAR}" \
  --manifest "${SRC_DIR}/AndroidManifest.xml" \
  --java "${BUILD_DIR}/gen" \
  -o "${BUILD_DIR}/unaligned.apk" \
  "${BUILD_DIR}/res/compiled.zip"

echo "[3/5] Compiling Java sources..."
javac -source 11 -target 11 \
  -classpath "${PLATFORM_JAR}" \
  -d "${BUILD_DIR}/obj" \
  "${SRC_DIR}/java/com/endermark/gridfall/MainActivity.java" \
  "${BUILD_DIR}/gen/com/endermark/gridfall/R.java"

echo "[4/5] Converting bytecode to DEX with d8..."
"${BUILD_TOOLS}/d8" \
  --lib "${PLATFORM_JAR}" \
  --min-api 24 \
  --output "${BUILD_DIR}/dex" \
  $(find "${BUILD_DIR}/obj" -name '*.class')

echo "[5/5] Packaging, aligning, and signing APK..."
(cd "${BUILD_DIR}/dex" && zip -u "${BUILD_DIR}/unaligned.apk" classes.dex >/dev/null)

"${BUILD_TOOLS}/zipalign" -f 4 "${BUILD_DIR}/unaligned.apk" "${BUILD_DIR}/aligned.apk"

KEYSTORE="${BUILD_DIR}/debug.keystore"
keytool -genkeypair -v \
  -keystore "${KEYSTORE}" \
  -storepass android \
  -alias androiddebugkey \
  -keypass android \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "CN=GRIDFALL, OU=Dev, O=EnderMark, L=Unknown, S=Unknown, C=IT" >/dev/null 2>&1

mkdir -p "$(dirname "${OUT_APK}")"
"${BUILD_TOOLS}/apksigner" sign \
  --ks "${KEYSTORE}" \
  --ks-pass pass:android \
  --ks-key-alias androiddebugkey \
  --key-pass pass:android \
  --out "${OUT_APK}" \
  "${BUILD_DIR}/aligned.apk"

"${BUILD_TOOLS}/apksigner" verify "${OUT_APK}"
echo "APK successfully built and verified: ${OUT_APK}"
ls -lh "${OUT_APK}"
