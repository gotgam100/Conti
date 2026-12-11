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

## 윈도우

윈도우용은 GitHub이 빌려 주는 윈도우 컴퓨터(GitHub Actions)에서 만듭니다 (`.github/workflows/windows.yml`).

### 처음 한 번: 업데이트 서명 열쇠를 GitHub에 등록

윈도우 업데이트 파일에도 맥과 같은 열쇠로 서명해야 합니다. 터미널에서 아래 두 줄을 실행하면 열쇠와 암호가 **이 저장소의 비밀 값(Secrets)** 으로 들어갑니다. 화면에는 나오지 않고, Actions 기록에도 가려져서 보입니다.

```bash
gh secret set TAURI_SIGNING_PRIVATE_KEY --repo gotgam100/Conti < ~/.tauri/dropkick-updater.key
```

```bash
security find-generic-password -s dropkick-updater-key -w | gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo gotgam100/Conti
```

### 배포할 때

- 맥 배포(`./scripts/release.sh`)가 끝나면 **윈도우 빌드가 자동으로 시작**됩니다. 10~20분 뒤 같은 Release에 `Conti_<버전>_x64-setup.exe`가 붙고, `latest.json`에 윈도우 항목이 더해져 윈도우 앱도 자동 업데이트됩니다.
- 그래서 배포 전에 코드를 **커밋하고 `git push`** 해 두어야 합니다. (스크립트가 확인합니다)
- 직접 다시 돌리려면: GitHub › Actions › **Windows 빌드** › Run workflow. `publish`를 끄면 Release에 올리지 않고 Actions 화면의 Artifacts에만 설치 파일을 남깁니다 (시험용).

### 받는 사람 (윈도우)

- `Conti_<버전>_x64-setup.exe`를 받아 실행합니다. 코드 서명 인증서가 없어서 처음에 "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누릅니다.
- 기본 저장 폴더는 **문서 › Conti**이고 설정에서 바꿀 수 있습니다.
