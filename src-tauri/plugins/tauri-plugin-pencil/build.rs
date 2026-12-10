// 명령은 없다. Swift 쪽이 화면에 직접 이벤트를 보낸다.
const COMMANDS: &[&str] = &[];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).ios_path("ios").build();
}
