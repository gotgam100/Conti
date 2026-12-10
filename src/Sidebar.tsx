import { useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { addScene, getState, moveScene, setUi, useApp } from "./store";
import { confirmedCuts } from "./layout";
import { scrollToScene } from "./board/Board";
import { contextMenu } from "./menu";
import { sceneMenu } from "./sceneMenu";
import { Icon } from "./icons";

export function Sidebar() {
  const scenes = useApp((s) => s.project.scenes);
  const activeId = useApp((s) => s.activeSceneId);
  const view = useApp((s) => s.view);
  const [reorder, setReorder] = useState<{ id: string; to: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const go = (id: string, nextView = view) => {
    setUi({ activeSceneId: id, view: nextView, selectedPlanId: null });
    if (nextView === "board") requestAnimationFrame(() => scrollToScene(id));
  };

  const onRowDown = (e: RPointerEvent, id: string) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sy = e.clientY;
    let dragging = false;
    const indexAt = (y: number) => {
      const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>(".scene-row") ?? []);
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return i;
      }
      return rows.length;
    };
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientY - sy) < 5) return;
      dragging = true;
      setReorder({ id, to: indexAt(ev.clientY) });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      setReorder(null);
      if (dragging) moveScene(id, indexAt(ev.clientY));
      else go(id);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  return (
    <aside className="sidebar">
      <div className="side-head">
        <span>씬 {scenes.length}</span>
        <button
          className="tb-btn icon"
          title="새 씬 (⌘⇧N)"
          onClick={() => {
            const st = getState();
            const i = st.project.scenes.findIndex((s) => s.id === st.activeSceneId);
            const id = addScene(i + 1);
            if (st.view === "board") requestAnimationFrame(() => scrollToScene(id));
          }}
        >
          <Icon name="plus" />
        </button>
      </div>
      <div className="scene-list" ref={listRef}>
        {scenes.map((s, i) => {
          const active = s.id === activeId;
          const num = s.numberOverride.trim() || String(i + 1);
          return (
            <div key={s.id} className="scene-item">
              {reorder && reorder.to === i && reorder.id !== s.id && <div className="side-drop-line" />}
              <div
                className={`scene-row${active ? " active" : ""}${reorder?.id === s.id ? " dragging" : ""}`}
                data-scene-drop={s.id}
                onPointerDown={(e) => onRowDown(e, s.id)}
                onContextMenu={(e) => contextMenu(e, sceneMenu(s.id, i))}
                onDoubleClick={() => {
                  go(s.id, "board");
                  setTimeout(() => document.querySelector<HTMLInputElement>(`.page-wrap[data-scene-id='${s.id}'] .hd-loc`)?.focus(), 350);
                }}
              >
                <span className="scene-num">S#{num}</span>
                <span className="scene-text">
                  <span className={`scene-loc${s.location ? "" : " muted"}`}>{s.location || "장소 없음"}</span>
                  <span className="scene-meta">
                    {[s.time, s.place, `${confirmedCuts(s).length}컷`].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </div>
              {active && (
                <div className="scene-sub">
                  <button className={view === "board" ? "on" : ""} onClick={() => go(s.id, "board")}>
                    <Icon name="board" size={14} /> 콘티
                  </button>
                  <button className={view === "plan" ? "on" : ""} onClick={() => go(s.id, "plan")}>
                    <Icon name="plan" size={14} /> 플로어 플랜
                    {s.plan.length > 0 && <span className="sub-count">{s.plan.length}</span>}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {reorder && reorder.to === scenes.length && <div className="side-drop-line" />}
      </div>
      <div className="side-foot">끌어서 순서 바꾸기 · 우클릭으로 더 보기</div>
    </aside>
  );
}
