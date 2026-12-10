mod cloud;

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
#[cfg(desktop)]
use tauri::Runtime;
use tauri::{AppHandle, Emitter, Manager};

/// Finder에서 더블클릭해 연 콘티 파일. 화면이 준비되기 전에 들어오면 여기 모아 둔다.
#[derive(Default)]
struct PendingOpens(Mutex<Vec<String>>);

#[tauri::command]
fn take_pending_opens(state: tauri::State<PendingOpens>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

/// 파일을 그대로 읽어 화면에 넘긴다.
#[tauri::command]
fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    let data = fs::read(&path).map_err(|e| format!("파일을 열 수 없습니다: {e}"))?;
    Ok(tauri::ipc::Response::new(data))
}

/// 파일을 저장한다. 내용은 요청 본문(raw), 경로는 "path" 헤더로 받는다.
/// 임시 파일에 먼저 쓰고 바꿔치기해서, 저장 중 문제가 생겨도 원래 파일이 깨지지 않게 한다.
#[tauri::command]
fn write_file(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("잘못된 요청입니다.".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("저장할 위치가 없습니다.")?;
    let target = PathBuf::from(&path);
    let dir = target.parent().unwrap_or(Path::new("."));
    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "conti".into());
    let temp = dir.join(format!(".{name}.conti-tmp"));
    let result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&temp)?;
        file.write_all(data)?;
        file.sync_all()?;
        fs::rename(&temp, &target)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result.map_err(|e| format!("파일을 저장할 수 없습니다: {e}"))
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = (bytes[i + 1] as char).to_digit(16);
            let lo = (bytes[i + 2] as char).to_digit(16);
            if let (Some(hi), Some(lo)) = (hi, lo) {
                out.push((hi * 16 + lo) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// 맥 메뉴 막대. 아이패드에는 메뉴 막대가 없으므로 데스크톱에서만 만든다.
#[cfg(desktop)]
fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |id: &str, text: &str, accel: Option<&str>| MenuItem::with_id(app, id, text, true, accel);

    let app_menu = Submenu::with_items(
        app,
        "Conti",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("Conti 정보"), None)?,
            &PredefinedMenuItem::separator(app)?,
            &item("settings", "설정…", Some("CmdOrCtrl+,"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("Conti 가리기"))?,
            &PredefinedMenuItem::hide_others(app, Some("기타 가리기"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", "Conti 종료", Some("CmdOrCtrl+Q"))?,
        ],
    )?;

    let file_menu = Submenu::with_items(
        app,
        "파일",
        true,
        &[
            &item("new", "새 콘티", Some("CmdOrCtrl+N"))?,
            &item("open", "열기…", Some("CmdOrCtrl+O"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("save", "저장", Some("CmdOrCtrl+S"))?,
            &item("save_as", "다른 이름으로 저장…", Some("CmdOrCtrl+Shift+S"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("export_pdf", "PDF로 내보내기…", Some("CmdOrCtrl+E"))?,
        ],
    )?;

    let edit_menu = Submenu::with_items(
        app,
        "편집",
        true,
        &[
            &item("undo", "실행 취소", Some("CmdOrCtrl+Z"))?,
            &item("redo", "다시 실행", Some("CmdOrCtrl+Shift+Z"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some("잘라내기"))?,
            &PredefinedMenuItem::copy(app, Some("복사하기"))?,
            &PredefinedMenuItem::paste(app, Some("붙이기"))?,
            &PredefinedMenuItem::select_all(app, Some("전체 선택"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("add_cut", "컷 추가", Some("CmdOrCtrl+Enter"))?,
            &item("duplicate", "복제", Some("CmdOrCtrl+D"))?,
            &item("add_scene", "씬 추가", Some("CmdOrCtrl+Shift+N"))?,
        ],
    )?;

    let view_menu = Submenu::with_items(
        app,
        "보기",
        true,
        &[
            &item("view_board", "콘티", Some("CmdOrCtrl+1"))?,
            &item("view_plan", "플로어 플랜", Some("CmdOrCtrl+2"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("toggle_sidebar", "사이드바", Some("CmdOrCtrl+Shift+L"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("zoom_in", "확대", Some("CmdOrCtrl+="))?,
            &item("zoom_out", "축소", Some("CmdOrCtrl+-"))?,
            &item("zoom_reset", "실제 크기", Some("CmdOrCtrl+0"))?,
        ],
    )?;

    let window_menu = Submenu::with_items(
        app,
        "윈도우",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("최소화"))?,
            &PredefinedMenuItem::maximize(app, Some("확대/축소"))?,
            &PredefinedMenuItem::fullscreen(app, Some("전체 화면"))?,
        ],
    )?;

    Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_pencil::init())
        .manage(PendingOpens::default());
    #[cfg(desktop)]
    let builder = builder.menu(|app| build_menu(app)).on_menu_event(|app, event| {
        let _ = app.emit("menu", event.id().0.as_str());
    });
    let app = builder
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            take_pending_opens,
            quit_app,
            cloud::cloud_folder,
            cloud::device_folder,
            cloud::documents_folder,
            cloud::list_projects,
            cloud::download_cloud_file
        ])
        .build(tauri::generate_context!())
        .expect("error while running Conti");

    app.run(|handle, event| {
        // Finder(맥)나 파일 앱(아이패드)에서 .conti 파일을 열었을 때
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = &event {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    let path = path.to_string_lossy().to_string();
                    handle.state::<PendingOpens>().0.lock().unwrap().push(path.clone());
                    let _ = handle.emit("open-file", path);
                }
            }
        }
        let _ = (handle, event);
    });
}
