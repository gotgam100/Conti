/**
 * Conti 정보 창 (DropKick 정보 창과 같은 모양): 아이콘 · 이름 · 버전 · 프로그램 정보(GitHub) · 개발자의 다른 앱 · 저작권 · 닫기
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { isTauri } from "@tauri-apps/api/core";

const GITHUB_URL = "https://github.com/gotgam100/Conti";
const OTHER_APPS_URL = "https://apps.apple.com/kr/developer/seunghwa-baek/id1892791489";

let open = false;
const listeners = new Set<() => void>();
export function showAbout() {
  open = true;
  listeners.forEach((l) => l());
}
function hideAbout() {
  open = false;
  listeners.forEach((l) => l());
}

export function AboutDialog() {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
  // 설치된 앱의 실제 버전을 보여 준다 (버전을 올려도 이 파일은 고치지 않아도 된다)
  const [version, setVersion] = useState("0.1.0");
  useEffect(() => {
    if (!on || !isTauri()) return;
    void import("@tauri-apps/api/app").then(({ getVersion }) => getVersion().then(setVersion).catch(() => {}));
  }, [on]);
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hideAbout();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);
  if (!on) return null;

  const openLink = async (url: string) => {
    try {
      if (isTauri()) {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(url);
        return;
      }
    } catch {
      /* 아래에서 브라우저로 */
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="about-backdrop" onPointerDown={hideAbout}>
      <div className="about-dialog" role="dialog" aria-label="Conti 정보" onPointerDown={(e) => e.stopPropagation()}>
        <img src="/app-icon.png" alt="Conti 아이콘" className="about-app-icon" width={76} height={76} />
        <h2 className="about-app-title">Conti</h2>
        <p className="about-app-version">버전 {version}</p>
        <div className="about-spacer" />
        <button type="button" className="about-github-btn" onClick={() => void openLink(GITHUB_URL)}>
          프로그램 정보
        </button>
        <button type="button" className="about-other-apps" onClick={() => void openLink(OTHER_APPS_URL)}>
          개발자의 다른 앱
        </button>
        <div className="about-spacer" />
        <p className="about-copyright">© 2026 Conti. All rights reserved.</p>
        <div className="about-close-row">
          <button type="button" onClick={hideAbout}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
