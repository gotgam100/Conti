#!/bin/bash
# 배포용 Conti(맥) 만들고 올리기 — DropKick scripts/release.sh와 같은 순서
#   타입 검사 → 서명된 유니버설 앱/디스크 이미지 → 애플 공증 → 자동 업데이트 파일 서명
#   → GitHub Release(gotgam100/Conti)에 올리기
#
# 처음 한 번 준비 (docs/RELEASE.md 참고). DropKick을 배포할 때 이미 해 둔 것을 그대로 쓴다:
#   1) 키체인에 "Developer ID Application" 인증서
#   2) 공증용 프로필: dropkick-notary
#   3) 업데이트 서명 열쇠: ~/.tauri/dropkick-updater.key (+ 암호를 키체인 "dropkick-updater-key"에)
#
# 새 버전 낼 때:
#   - package.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml 의 version 올리기
#   - release-notes/<버전>.md 에 바뀐 점 쓰기
#   APPLE_SIGNING_IDENTITY="Developer ID Application: 이름 (팀ID)" ./scripts/release.sh
#   (올리지 않고 만들기만: --no-publish)
set -euo pipefail
cd "$(dirname "$0")/.."

PUBLISH=1
[[ "${1:-}" == "--no-publish" ]] && PUBLISH=0

: "${APPLE_SIGNING_IDENTITY:?APPLE_SIGNING_IDENTITY에 Developer ID Application 인증서 이름을 넣어 주세요}"
PROFILE="${NOTARY_PROFILE:-dropkick-notary}"
RELEASE_REPO="gotgam100/Conti"
UPDATER_KEY="${UPDATER_KEY:-$HOME/.tauri/dropkick-updater.key}"
KEY_PASSWORD_ITEM="${UPDATER_KEY_PASSWORD_ITEM:-dropkick-updater-key}"
# shellcheck disable=SC1091
source "$HOME/.cargo/env" 2>/dev/null || true

VERSION=$(node -p "require('./src-tauri/tauri.conf.json').version")
PKG_VERSION=$(node -p "require('./package.json').version")
NOTES="release-notes/${VERSION}.md"
[[ "$VERSION" == "$PKG_VERSION" ]] || { echo "✗ 버전이 다릅니다: tauri.conf.json $VERSION / package.json $PKG_VERSION"; exit 1; }
[[ -f "$NOTES" ]] || { echo "✗ $NOTES 에 이번 버전의 바뀐 점을 써 주세요"; exit 1; }
[[ -f "$UPDATER_KEY" ]] || { echo "✗ 업데이트 서명 열쇠가 없습니다: $UPDATER_KEY (docs/RELEASE.md 참고)"; exit 1; }
if [[ $PUBLISH == 1 ]]; then
  # 윈도우 빌드는 GitHub에 올라간 코드로 하므로, 이 맥의 코드가 먼저 올라가 있어야 한다
  git fetch -q origin main
  [[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/main)" ]] || { echo "✗ 먼저 커밋하고 git push 해 주세요 (윈도우 빌드는 GitHub의 main으로 합니다)"; exit 1; }
fi
if [[ $PUBLISH == 1 ]] && gh release view "v$VERSION" --repo "$RELEASE_REPO" >/dev/null 2>&1; then
  echo "✗ v$VERSION 은 이미 올라가 있습니다. 버전을 올려 주세요."; exit 1
fi

echo "▶ Conti $VERSION"
echo "▶ 타입 검사"
npx tsc --noEmit -p .

echo "▶ 서명된 유니버설 앱(Apple Silicon + 인텔)과 디스크 이미지 만들기"
export APPLE_SIGNING_IDENTITY
export TAURI_SIGNING_PRIVATE_KEY="$(cat "$UPDATER_KEY")"
TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(security find-generic-password -s "$KEY_PASSWORD_ITEM" -w 2>/dev/null || true)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
npx tauri build --target universal-apple-darwin --bundles app,dmg

BUNDLE=src-tauri/target/universal-apple-darwin/release/bundle
DMG=$(ls -t "$BUNDLE"/dmg/*.dmg | head -1)
APP="$BUNDLE/macos/Conti.app"
echo "  실행 파일 종류: $(lipo -archs "$APP/Contents/MacOS/conti")"

echo "▶ 서명 확인"
codesign --verify --deep --strict --verbose=2 "$APP"

echo "▶ 애플 공증 (몇 분 걸립니다)"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait

echo "▶ 공증 결과 붙이기 (디스크 이미지와 앱)"
xcrun stapler staple "$DMG"
xcrun stapler staple "$APP"
spctl --assess --type open --context context:primary-signature --verbose "$DMG"

echo "▶ 자동 업데이트 파일 (공증된 앱으로 다시 묶고 서명)"
OUT=dist-release/$VERSION
rm -rf "$OUT" && mkdir -p "$OUT"
# 이름이 소문자로 시작하면 GitHub 릴리즈 파일 목록(이름순)에서 설치용 dmg가 맨 위에 보인다.
UPDATE_NAME="updater-Conti_${VERSION}_universal.app.tar.gz"
COPYFILE_DISABLE=1 tar -czf "$OUT/$UPDATE_NAME" -C "$BUNDLE/macos" Conti.app
npx tauri signer sign --app-version "$VERSION" "$OUT/$UPDATE_NAME" >/dev/null
cp "$DMG" "$OUT/Conti_${VERSION}_universal.dmg"
node scripts/make-latest-json.mjs "$VERSION" "$OUT/$UPDATE_NAME.sig" "$UPDATE_NAME" "$NOTES" "$OUT/latest.json"

BODY="$OUT/release-body.md"
{
  echo "## 내려받기 (베타)"
  echo
  echo "| 컴퓨터 | 받을 파일 |"
  echo "| --- | --- |"
  echo "| **맥** (Apple Silicon · 인텔, macOS 13 이상) | \`Conti_${VERSION}_universal.dmg\` |"
  echo "| **윈도우** (64비트, Windows 10 · 11) | \`Conti_${VERSION}_x64-setup.exe\` |"
  echo
  echo "- 맥: \`.dmg\`를 열고 Conti를 응용 프로그램 폴더로 끌어 놓습니다."
  echo "- 윈도우: \`.exe\`를 실행합니다. \"Windows의 PC 보호\" 창이 뜨면 **추가 정보 → 실행**을 누릅니다."
  echo "- 윈도우 파일은 맥 파일보다 10~20분 늦게 붙습니다."
  echo
  echo "> \`latest.json\`, \`.sig\`, \`updater-\` 로 시작하는 파일은 앱의 자동 업데이트가 쓰는 파일이라 받지 않아도 됩니다."
  echo
  echo "---"
  echo
  cat "$NOTES"
} > "$BODY"

if [[ $PUBLISH == 1 ]]; then
  echo "▶ GitHub Release 올리기: $RELEASE_REPO v$VERSION"
  gh release create "v$VERSION" --repo "$RELEASE_REPO" --title "Conti $VERSION" --notes-file "$BODY" \
    "$OUT/Conti_${VERSION}_universal.dmg" "$OUT/$UPDATE_NAME" "$OUT/$UPDATE_NAME.sig" "$OUT/latest.json"
  echo "▶ 윈도우 빌드 시작 (GitHub Actions, 10~20분 뒤 같은 Release에 윈도우 설치 파일이 붙습니다)"
  gh workflow run windows.yml --repo "$RELEASE_REPO" --ref main -f publish=true \
    || echo "  ⚠︎ 윈도우 빌드를 시작하지 못했습니다. GitHub › Actions › Windows 빌드에서 직접 시작하세요."
  echo "✅ 완료: https://github.com/$RELEASE_REPO/releases/tag/v$VERSION"
else
  echo "✅ 완료 (올리지 않음): $OUT"
fi
