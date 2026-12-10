# Conti 맥 배포 · 자동 업데이트

DropKick과 같은 방식입니다 (`../DropKick/docs/RELEASE.md`). 인증서, 공증 프로필, 업데이트 서명 열쇠는 **DropKick 때 만든 것을 그대로** 씁니다.

## 새 버전 내기

1. `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`의 `version`을 올립니다. (예: 0.1.0 → 0.1.1)
2. `release-notes/<버전>.md`에 바뀐 점을 씁니다. 이 내용이 앱의 업데이트 안내 창에 나옵니다.
3. 터미널에서:

```bash
APPLE_SIGNING_IDENTITY="Developer ID Application: 이름 (팀ID)" ./scripts/release.sh
```

- 서명된 유니버설 앱과 `.dmg` 만들기 → 애플 공증 → 자동 업데이트 파일 서명 → **gotgam100/Conti** Release에 올리기 순서로 진행됩니다.
- 올리지 않고 파일만 만들려면 `--no-publish`.
- **GitHub 저장소 `gotgam100/Conti`가 먼저 있어야 합니다.**

## 자동 업데이트 동작 (맥)

- 앱은 켜고 5초 뒤 `https://github.com/gotgam100/Conti/releases/latest/download/latest.json`을 확인합니다. 메뉴 **Conti › 업데이트 확인…**으로 직접 확인할 수도 있습니다.
- 새 버전이면 바뀐 점과 함께 "지금 설치 / 나중에"를 묻고, 설치 전에 작업 중인 콘티를 저장합니다.
- 업데이트 파일 서명(`tauri.conf.json`의 `plugins.updater.pubkey`)을 확인한 뒤에만 설치하고, 앱을 다시 시작합니다.
- 아이패드는 App Store · TestFlight로 업데이트하므로 이 기능을 쓰지 않습니다. 윈도우는 나중에 GitHub Actions 빌드를 만들 때 `latest.json`에 윈도우 항목을 더하면 같은 방식으로 됩니다.

## 업데이트 서명 열쇠

- Conti와 DropKick이 같은 열쇠(`~/.tauri/dropkick-updater.key`)를 씁니다. 따로 쓰고 싶으면 새 열쇠를 만들고 `tauri.conf.json`의 `pubkey`를 바꾼 뒤, `UPDATER_KEY=... UPDATER_KEY_PASSWORD_ITEM=... ./scripts/release.sh`로 배포합니다. 단, **이미 설치된 앱은 예전 열쇠로 서명된 업데이트만 받으므로** 첫 배포 전에 정하는 것이 좋습니다.
