/**
 * 아래 상태 막대 (DropKick과 같은 모양)
 * 왼쪽: 지금 보기(콘티·플로어 플랜)와 지금 씬 / 오른쪽: 씬·컷·페이지 수와 저장 상태
 */
import { useApp } from "./store";
import { confirmedCuts } from "./layout";
import { isTouchDevice, keyLabel } from "./platform";

const num = new Intl.NumberFormat("ko-KR");

export function StatusBar() {
  const view = useApp((s) => s.view);
  const scenes = useApp((s) => s.project.scenes);
  const activeId = useApp((s) => s.activeSceneId);
  const path = useApp((s) => s.path);
  const dirty = useApp((s) => s.dirty);
  const saving = useApp((s) => s.saving);
  const savedAt = useApp((s) => s.savedAt);

  const index = scenes.findIndex((s) => s.id === activeId);
  const scene = scenes[index];
  const sceneLabel = scene
    ? [`S#${scene.numberOverride.trim() || index + 1}`, scene.location || "장소 없음", scene.time, scene.place].filter(Boolean).join(" · ")
    : "";
  const cuts = scenes.reduce((n, s) => n + confirmedCuts(s).length, 0);
  const pages = scenes.reduce((n, s) => n + s.pages.length, 0);

  const saveLabel = (() => {
    if (saving === "saving") return "저장 중…";
    if (saving === "error") return "저장하지 못함";
    if (!path) return isTouchDevice ? "아직 저장 안 함" : keyLabel("아직 저장 안 함 (⌘S)");
    if (dirty) return "자동 저장 대기";
    if (savedAt) return `저장됨 ${new Date(savedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}`;
    return "저장됨";
  })();

  return (
    <footer className="statusbar">
      <span className="status-style">{view === "board" ? "콘티" : "플로어 플랜"}</span>
      {sceneLabel && <span className="status-divider" aria-hidden="true" />}
      {sceneLabel && <span className="status-scene">{sceneLabel}</span>}
      <span className="status-spacer" />
      <span className="status-counts">
        <span className="status-page">
          {num.format(index + 1)} / {num.format(scenes.length)}씬
        </span>
        <span>컷 {num.format(cuts)}개</span>
        <span>페이지 {num.format(pages)}장</span>
      </span>
      <span className="status-divider" aria-hidden="true" />
      <span className={`status-save status-save-${saving}`} title="저장된 콘티는 손을 멈추면 자동으로 저장됩니다.">
        {saveLabel}
      </span>
    </footer>
  );
}
