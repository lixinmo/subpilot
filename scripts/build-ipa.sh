#!/usr/bin/env bash
set -euo pipefail

REAL_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLEAN_LINK="/tmp/subpilot-clean-src"
rm -f "$CLEAN_LINK"
ln -s "$REAL_ROOT" "$CLEAN_LINK"
PROJECT_ROOT="$CLEAN_LINK"

if [ -d "/tmp/pod-env" ]; then
  export GEM_HOME="$(/tmp/pod-env/bin/gem environment gemdir)"
  export GEM_PATH="$(/tmp/pod-env/bin/gem environment gempath)"
  export PATH="/tmp/pod-env/bin:$GEM_HOME/bin:/tmp/pod-env/share/rubygems/bin:$PATH"
fi

NODE_BIN="$(which node)"
NODE_DIR="$(dirname "$NODE_BIN")"
export PATH="$NODE_DIR:$PATH"
export NODE_BINARY="$NODE_BIN"
export LANG=en_US.UTF-8
export LC_ALL=en_US.UTF-8

SYMROOT_DIR="/tmp/subpilot-build/Products"
OBJROOT_DIR="/tmp/subpilot-build/Intermediates"

if [ "${1:-}" = "--clean" ]; then
  rm -rf /tmp/subpilot-build
fi

if [ ! -f "$SYMROOT_DIR/Release-iphoneos/libPods-SubPilot.a" ]; then
  echo "==> [1/4] Building Pods (arm64 iphoneos Release)..."
  xcodebuild \
    -project "$PROJECT_ROOT/ios/Pods/Pods.xcodeproj" \
    -alltargets \
    -configuration Release \
    -sdk iphoneos \
    ARCHS=arm64 \
    ONLY_ACTIVE_ARCH=NO \
    SYMROOT="$SYMROOT_DIR" \
    OBJROOT="$OBJROOT_DIR" \
    VERSION_INFO_BUILDER="builder" \
    CODE_SIGN_IDENTITY="" \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGNING_ALLOWED=NO \
    build
else
  echo "==> [1/4] Reusing prebuilt Pods in $SYMROOT_DIR/Release-iphoneos..."
fi

echo "==> [2/4] Building SubPilot.app (arm64 iphoneos Release + embedded JS bundle)..."
xcodebuild \
  -project "$PROJECT_ROOT/ios/SubPilot.xcodeproj" \
  -target SubPilot \
  -configuration Release \
  -sdk iphoneos \
  ARCHS=arm64 \
  ONLY_ACTIVE_ARCH=NO \
  SYMROOT="$SYMROOT_DIR" \
  OBJROOT="$OBJROOT_DIR" \
  VERSION_INFO_BUILDER="builder" \
  CODE_SIGN_IDENTITY="" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=NO \
  VALIDATE_PRODUCT=NO \
  build

APP_PATH="$SYMROOT_DIR/Release-iphoneos/SubPilot.app"
if [ ! -d "$APP_PATH" ]; then
  echo "Error: SubPilot.app not found at $APP_PATH"
  exit 1
fi

echo "==> [3/4] Stripping local symbols, fixing permissions & Ad-hoc signing..."
rm -rf /tmp/subpilot-ipa-stage "$REAL_ROOT/release"
mkdir -p /tmp/subpilot-ipa-stage/Payload "$REAL_ROOT/release"
cp -R "$APP_PATH" /tmp/subpilot-ipa-stage/Payload/SubPilot.app

chmod 755 /tmp/subpilot-ipa-stage/Payload/SubPilot.app/SubPilot
xcrun strip -x /tmp/subpilot-ipa-stage/Payload/SubPilot.app/SubPilot 2>/dev/null || true
python3 - "$REAL_ROOT/" "/tmp/subpilot-ipa-stage/Payload/SubPilot.app/SubPilot" <<'PY'
import sys
prefix = sys.argv[1].encode("utf-8")
path = sys.argv[2]
with open(path, "rb") as f:
    data = f.read()
if prefix in data:
    pad = (b"./" * ((len(prefix) // 2) + 1))[:len(prefix) - 1] + b"/"
    assert len(pad) == len(prefix)
    data = data.replace(prefix, pad)
    with open(path, "wb") as f:
        f.write(data)
PY

if [ -d "/tmp/subpilot-ipa-stage/Payload/SubPilot.app/Frameworks" ]; then
  for fw in /tmp/subpilot-ipa-stage/Payload/SubPilot.app/Frameworks/*.framework; do
    if [ -d "$fw" ]; then
      fw_name="$(basename "$fw" .framework)"
      if [ -f "$fw/$fw_name" ]; then
        chmod 755 "$fw/$fw_name"
      fi
      codesign --force --sign - --timestamp=none "$fw"
    fi
  done
fi

if [ -f "$REAL_ROOT/assets/icon.png" ]; then
  sips -z 120 120 "$REAL_ROOT/assets/icon.png" --out /tmp/subpilot-ipa-stage/Payload/SubPilot.app/AppIcon60x60@2x.png >/dev/null
  sips -z 180 180 "$REAL_ROOT/assets/icon.png" --out /tmp/subpilot-ipa-stage/Payload/SubPilot.app/AppIcon60x60@3x.png >/dev/null
fi

codesign --force --sign - --timestamp=none /tmp/subpilot-ipa-stage/Payload/SubPilot.app

echo "==> [4/4] Packaging SubPilot.ipa & SubPilot.tipa..."
cd /tmp/subpilot-ipa-stage
zip -qry "$REAL_ROOT/release/SubPilot.ipa" Payload
cp "$REAL_ROOT/release/SubPilot.ipa" "$REAL_ROOT/release/SubPilot.tipa"
rm -rf /tmp/subpilot-ipa-stage "$CLEAN_LINK"

echo "✅ SANITIZED_IPA_COMPLETE:"
ls -lh "$REAL_ROOT/release/SubPilot.ipa" "$REAL_ROOT/release/SubPilot.tipa"
