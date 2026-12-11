# Conti

영화 콘티(스토리보드)를 그리는 앱. 아이패드(애플 펜슬) 먼저, 맥 · 윈도우도 함께.
시나리오 앱 [DropKick](https://github.com/gotgam100/DropKick)과 짝을 이루는 앱이다.

> **아직 베타 버전입니다.** 기능과 파일 형식이 바뀔 수 있고 버그가 있을 수 있어요. 중요한 작업은 따로 백업해 두세요.

## 내려받기

**[최신 버전 받기 →](https://github.com/gotgam100/Conti/releases/latest)**

| 컴퓨터 | 받을 파일 |
| --- | --- |
| **맥** (Apple Silicon · 인텔, macOS 13 이상) | `Conti_<버전>_universal.dmg` |
| **윈도우** (64비트, Windows 10 · 11) | `Conti_<버전>_x64-setup.exe` |

- 맥: `.dmg`를 열고 Conti를 응용 프로그램 폴더로 끌어 놓습니다.
- 윈도우: `.exe`를 실행합니다. "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누릅니다.
- 설치한 뒤에는 새 버전이 나오면 앱이 알려 주고 바로 업데이트할 수 있습니다.
- 아이패드 버전은 준비 중입니다.
- `latest.json`, `.sig`, `updater-`로 시작하는 파일은 자동 업데이트용이라 받지 않아도 됩니다.

## 할 수 있는 것

- 종이(A4) 위에 프레임을 자유롭게 놓고, **컷 확정**으로 컷 번호 · 샷 · 무빙을 붙인다
- 프레임 안과 종이 위에 펜 · 마커로 그리기 (펜슬 필압), 화살표 · 줌 · 3D 화살표 같은 기호
- 컷 옆 설명창, 글상자, 정렬 버튼으로 한 번에 줄 맞추기
- 씬마다 **플로어 플랜**: 인물 · 카메라 · 조명 · 가구 배치, 카메라와 컷 연결, 무빙 동선
- PDF 내보내기 (화면과 같은 배치)
- 저장: iCloud Drive › Conti (아이패드 · 맥), 윈도우는 고른 폴더

## 개발

```bash
npm install
npm run tauri dev        # 맥 앱
npx tsc --noEmit         # 타입 검사
```

아이패드 빌드와 설치는 [docs/IPAD.md](docs/IPAD.md).

기술: Tauri 2 + React + TypeScript + Vite. 글꼴 Pretendard (OFL).

## 라이선스

MIT
