# Conti 아이패드 계획

맥 앱과 같은 코드(Tauri 2 + React)로 아이패드 앱을 만든다. 화면, 배치 계산, PDF는 그대로 함께 쓴다.

## 이미 준비된 것

| 항목 | 내용 | 위치 |
| --- | --- | --- |
| 프레임 안 그리기 | 연필 · 펜 · 마커 · 지우개, 팔레트 12색 + 직접 고르기(최근 색 8개), 스포이드, 굵기 슬라이더(도구마다 따로 기억), 필압. 맥에서도 그리기 모드에서 마우스로 그린다 | `src/drawing.ts`, `src/board/DrawLayer.tsx`, `src/board/DrawBar.tsx` |
| 애플 펜슬 | 펜슬이 프레임에 닿으면 곧바로 그리기 시작 (터치 이벤트로 받아 첫 획이 스크롤로 넘어가지 않음). 손가락은 스크롤 그대로 | `src/board/CutRow.tsx` |
| 펜슬 두 번 두드리기 | 지우개 ↔ 직전 도구. 아이패드 설정의 두 번 두드리기 동작(직전 도구 / 팔레트 / 끔)을 따른다 | `src-tauri/plugins/tauri-plugin-pencil` (Swift `UIPencilInteraction`), `src/drawing.ts` `pencilDoubleTap` |
| 두 손가락 확대 | 앱 화면이 아니라 종이만 확대 (0.5–3배). 손가락 사이 지점이 제자리에 머문다. 맥 트랙패드 오므리기도 같음 | `src/pinchZoom.ts`, `index.html` viewport |
| 세로 화면 | 종이 영역이 좁으면 그리기 도구가 왼쪽 세로 막대로 바뀐다. 위 도구 막대는 아이콘만 | `src/App.css` `@container board` |
| 그림 저장 | 획을 벡터로 저장 (프레임 폭 = 1000 기준, 가운데가 원점). 프레임 크기·화면비를 바꿔도 그림이 따라간다 | `src/model.ts` `Stroke` |
| PDF | 사진 위에 그린 그림을 겹쳐 300dpi로 출력. 지우개는 그림만 지운다 | `src/pdf.ts` |
| 꾹 누르기 | 손가락으로 꾹 누르면 우클릭 메뉴가 열린다 (화면 메뉴) | `src/platform.ts` |
| 손가락 크기 | 메뉴·도구 막대·사이드바·설정 글자를 맥보다 크게(약 1.18배), 우클릭 메뉴·샷 팝오버·프레임 손잡이·그리기 도구도 커진다 | `src/App.css` `@media (pointer: coarse)` |
| 맥 전용 기능 분리 | 메뉴 막대는 맥에서만. 아이패드에서 .conti 파일 열기 이벤트도 받는다 | `src-tauri/src/lib.rs` |
| iOS 프로젝트 | 아이패드 전용, 파일 앱에서 Conti 폴더 보이기 | `src-tauri/gen/apple/project.yml` |

## 실행

```bash
# 시뮬레이터 (펜슬 대신 마우스 = 손가락)
npm run tauri ios dev
# 실제 아이패드: 케이블로 연결하고 Xcode에서 서명 팀을 고른 뒤
npm run tauri ios dev -- --open
```

## 출시 전에 남은 일

1. **파일 열기 · 저장**: 맥처럼 "다른 이름으로 저장" 창이 없다. 앱의 문서 폴더(파일 앱의 'Conti' 폴더)에 저장하고, 열기는 파일 앱 선택 창으로 바꾼다. PDF는 공유 시트(AirDrop, 메일, 파일에 저장)로 내보낸다.
2. **실제 기기 시험**: 필압과 획 느낌, 손바닥 무시, 메모리(큰 프로젝트), 가로·세로 회전.
3. **펜슬 더블 탭으로 지우개 전환** 등 펜슬 전용 동작은 Swift 플러그인이 필요하다 (선택).
4. **손가락으로 그리기** 설정 (펜슬이 없는 사람용, 선택).
5. **앱 아이콘**: 지금은 DropKick 아이콘을 임시로 쓴다.
6. **배포**: Apple Developer Program 가입(연 $99)이 있어야 TestFlight와 App Store에 올릴 수 있다. 본인 기기에서만 쓰려면 무료 계정으로도 설치는 된다(7일마다 다시 설치).

## 저장 (iCloud Drive › Conti)

- 아이패드: 파일 버튼 → 저장 / 열기가 앱 안 창(`src/ProjectFilesDialog.tsx`)을 연다. 저장할 곳은 **iCloud Drive › Conti** 또는 **나의 iPad › Conti**. PDF는 콘티가 있는 폴더에 바로 저장한다.
- 맥: 저장 창이 처음에 iCloud Drive › Conti 폴더(`~/Library/Mobile Documents/iCloud~com~baekmac~conti/Documents`)에서 열린다. 맥과 아이패드가 같은 파일을 연다.
- Rust `src-tauri/src/cloud.rs`: `cloud_folder`, `device_folder`, `list_projects`, `download_cloud_file`(iCloud에만 있는 파일을 받아 온 뒤 연다). DropKick `cloud.rs`와 같은 방식.

### iCloud (켜짐, 2026-12-10)

Xcode에 애플 개발자 계정(팀 SB2Z6HL579)을 넣고, `src-tauri/gen/apple/project.yml`의 entitlements `properties`에 iCloud 권한(보관함 `iCloud.com.baekmac.conti`, iCloud Documents)을 넣어 `xcodegen generate`로 반영했다. 빌드할 때 서명에 iCloud 권한이 들어간다(`codesign -d --entitlements -`로 확인).
아이패드 저장 창의 "iCloud Drive › Conti"가 이 보관함이다. 파일 앱에서도 iCloud Drive › Conti로 보인다.
