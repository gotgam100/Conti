//! 콘티 저장 위치: iCloud Drive의 Conti 폴더 (DropKick src-tauri/src/cloud.rs와 같은 방식).
//!
//! - iOS: 앱의 iCloud 보관함(iCloud.com.baekmac.conti)의 Documents. 파일 앱에서 "iCloud Drive › Conti"로 보인다.
//! - 맥: 같은 보관함이 ~/Library/Mobile Documents/iCloud~com~baekmac~conti/Documents에 있다.
//!   맥 앱은 샌드박스가 아니라서 이 폴더에 바로 쓰면 iCloud가 옮겨 준다.
//! - iCloud를 못 쓰면 빈 글을 돌려주고, 화면은 이 기기 폴더를 쓴다.
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, UNIX_EPOCH};

#[cfg(target_os = "macos")]
const MAC_CONTAINER: &str = "iCloud~com~baekmac~conti";

/// iCloud Drive의 Conti 폴더 (없으면 만든다). iCloud를 못 쓰면 빈 글.
/// iOS에서 보관함을 처음 찾을 때는 시간이 걸릴 수 있어서 async(화면 스레드 밖)로 부른다.
#[tauri::command]
pub async fn cloud_folder() -> String {
    cloud_documents().map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
}

#[cfg(target_os = "ios")]
fn cloud_documents() -> Option<PathBuf> {
    use objc2_foundation::NSFileManager;
    let manager = NSFileManager::defaultManager();
    let url = manager.URLForUbiquityContainerIdentifier(None)?;
    let root = PathBuf::from(url.path()?.to_string());
    let docs = root.join("Documents");
    fs::create_dir_all(&docs).ok()?;
    Some(docs)
}

#[cfg(target_os = "macos")]
fn cloud_documents() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    let mobile = Path::new(&home).join("Library/Mobile Documents");
    // iCloud Drive를 켜지 않은 맥에는 이 폴더가 없다
    if !mobile.join("com~apple~CloudDocs").is_dir() {
        return None;
    }
    let docs = mobile.join(MAC_CONTAINER).join("Documents");
    fs::create_dir_all(&docs).ok()?;
    Some(docs)
}

#[cfg(not(any(target_os = "ios", target_os = "macos")))]
fn cloud_documents() -> Option<PathBuf> {
    None
}

/// 맥 · 윈도우에서 iCloud를 못 쓸 때 기본 저장 폴더: 문서 › Conti (없으면 만든다). 모바일에서는 빈 글.
#[tauri::command]
pub fn documents_folder() -> String {
    #[cfg(desktop)]
    {
        // 윈도우는 USERPROFILE, 맥 · 리눅스는 HOME
        let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"));
        if let Some(home) = home {
            let docs = Path::new(&home).join("Documents").join("Conti");
            if fs::create_dir_all(&docs).is_ok() {
                return docs.to_string_lossy().to_string();
            }
        }
    }
    String::new()
}

/// 이 기기에만 저장하는 폴더 (iOS: 파일 앱 "나의 iPad › Conti"). 맥에서는 빈 글.
#[tauri::command]
pub fn device_folder() -> String {
    #[cfg(mobile)]
    {
        if let Some(home) = std::env::var_os("HOME") {
            let docs = Path::new(&home).join("Documents");
            let _ = fs::create_dir_all(&docs);
            return docs.to_string_lossy().to_string();
        }
    }
    String::new()
}

#[derive(serde::Serialize)]
pub struct ProjectEntry {
    name: String,
    path: String,
    /// 마지막으로 고친 시각 (ms)
    modified: u64,
    /// iCloud에만 있고 이 기기에는 아직 내려받지 않았다
    remote: bool,
}

fn modified_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// iCloud에 아직 내려받지 않은 파일은 ".이름.icloud"로 보인다. 원래 이름을 돌려준다.
fn placeholder_target(name: &str) -> Option<&str> {
    name.strip_prefix('.')?.strip_suffix(".icloud").filter(|n| !n.is_empty())
}

/// 폴더 바로 안의 콘티 파일(제목.conti) 목록. 최근에 고친 것이 먼저.
#[tauri::command]
pub fn list_projects(folder: String) -> Vec<ProjectEntry> {
    let Ok(entries) = fs::read_dir(&folder) else {
        return Vec::new();
    };
    let mut out: Vec<ProjectEntry> = Vec::new();
    for entry in entries.flatten() {
        let raw = entry.file_name().to_string_lossy().to_string();
        let (name, remote) = match placeholder_target(&raw) {
            Some(target) => (target.to_string(), true),
            None if raw.starts_with('.') => continue,
            None => (raw.clone(), false),
        };
        if !name.to_lowercase().ends_with(".conti") {
            continue;
        }
        let path = Path::new(&folder).join(&name);
        // 받아 온 파일과 자리표시 파일이 함께 보이면 하나만
        if out.iter().any(|e| e.path == path.to_string_lossy()) {
            continue;
        }
        out.push(ProjectEntry {
            name: name[..name.len() - ".conti".len()].to_string(),
            path: path.to_string_lossy().to_string(),
            modified: modified_ms(&entry.path()),
            remote,
        });
    }
    out.sort_by_key(|e| std::cmp::Reverse(e.modified));
    out
}

/// 열기 전에, iCloud에만 있는 파일을 이 기기로 받아 온다 (최대 90초).
#[tauri::command]
pub async fn download_cloud_file(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if target.exists() {
        return Ok(());
    }
    start_download(&target);
    let started = Instant::now();
    while !target.exists() {
        if started.elapsed() > Duration::from_secs(90) {
            return Err("iCloud에서 파일을 아직 받아 오지 못했습니다. 인터넷 연결을 확인하고 잠시 뒤 다시 열어 주세요.".into());
        }
        std::thread::sleep(Duration::from_millis(300));
    }
    Ok(())
}

#[cfg(target_os = "ios")]
fn start_download(path: &Path) {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let _ = NSFileManager::defaultManager().startDownloadingUbiquitousItemAtURL_error(&url);
}

#[cfg(not(target_os = "ios"))]
fn start_download(_path: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn placeholder_names() {
        assert_eq!(placeholder_target(".1화.conti.icloud"), Some("1화.conti"));
        assert_eq!(placeholder_target("1화.conti"), None);
        assert_eq!(placeholder_target(".icloud"), None);
    }
}
