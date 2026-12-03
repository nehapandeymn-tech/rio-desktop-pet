#!/bin/bash
# Builds build/Rio.app (universal: Apple silicon + Intel).
#   ./build.sh            build
#   ./build.sh --install  build and copy to /Applications, then open
#   ./build.sh --dmg      build and make build/Rio-<version>-mac-universal.dmg
set -euo pipefail
cd "$(dirname "$0")"
NODE="$(command -v node || true)"; [[ -z "$NODE" && -x "$HOME/.local/node/bin/node" ]] && NODE="$HOME/.local/node/bin/node"
if [[ -n "$NODE" ]]; then "$NODE" --test tests/brain.test.js >/dev/null && echo "tests passed"; else echo "node not found: skipping tests"; fi
VERSION="$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' Resources/Info.plist)"
APP="build/Rio.app"; rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
for ARCH in arm64 x86_64; do swiftc -O -swift-version 5 -target "$ARCH-apple-macos13.0" Sources/App/main.swift -o "build/Rio-$ARCH"; done
lipo -create build/Rio-arm64 build/Rio-x86_64 -output "$APP/Contents/MacOS/Rio"; rm build/Rio-arm64 build/Rio-x86_64
cp Resources/Info.plist "$APP/Contents/"; cp -R web "$APP/Contents/Resources/web"
[[ -f Resources/Rio.icns ]] && cp Resources/Rio.icns "$APP/Contents/Resources/"
IDENTITY="${RIO_SIGN_IDENTITY:--}"          # "-" is an ad-hoc signature: fine for testing, shows a warning on other Macs
codesign --force --deep --options runtime --sign "$IDENTITY" "$APP"
echo "built $APP ($VERSION, signed with: $IDENTITY)"
if [[ "${1:-}" == "--install" ]]; then pkill -x Rio || true; rm -rf /Applications/Rio.app; cp -R "$APP" /Applications/; open /Applications/Rio.app; echo "installed and opened /Applications/Rio.app"; fi
if [[ "${1:-}" == "--dmg" ]]; then
  LABEL="mac-universal"; [[ "$IDENTITY" == "-" ]] && LABEL="mac-universal-UNSIGNED-TEST"
  DMG="build/Rio-$VERSION-$LABEL.dmg"; STAGE="$(mktemp -d)"; cp -R "$APP" "$STAGE/"; ln -s /Applications "$STAGE/Applications"
  rm -f "$DMG"; hdiutil create -volname "Rio" -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null; rm -rf "$STAGE"
  shasum -a 256 "$DMG" | tee "$DMG.sha256"; echo "made $DMG"
fi
