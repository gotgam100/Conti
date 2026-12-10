/**
 * 도구 막대에서 펼쳐지는 작은 창 두 개 (DropKick src/toolbar와 같은 모양)
 * - ToolbarEditor: ⋮ → 스위치로 도구를 켜고 끄고, 왼쪽 ⠿를 끌어 순서를 바꾼다
 * - ZoomPopover: 돋보기 → 슬라이더로 종이 확대·축소
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Switch } from "./settingsUi";
import { Icon } from "./icons";
import { DEFAULT_TOOLBAR, MAX_TOOLS, TOOL_INFO, moveTool, toggleTool, visibleTools, type ToolEntry } from "./toolbarTools";
import { MAX_ZOOM, MIN_ZOOM } from "./pinchZoom";

/** 바깥을 누르거나 Esc를 누르면 닫는다. keep: 이 클래스의 버튼(여는 버튼)을 누를 때는 그대로 */
function useDismiss(ref: React.RefObject<HTMLElement | null>, onClose: () => void, keep: string) {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.(keep)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [ref, onClose, keep]);
}

const ROW_H = 36;

export function ToolbarEditor({
  entries,
  onChange,
  onClose,
  anchor,
}: {
  entries: ToolEntry[];
  onChange: (next: ToolEntry[]) => void;
  onClose: () => void;
  anchor: { right: number; top: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null);
  const full = visibleTools(entries).length >= MAX_TOOLS;
  useDismiss(ref, onClose, ".toolbar-more-button");

  const startDrag = (e: RPointerEvent, index: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startY = e.clientY;
    let cur = { from: index, to: index, dy: 0 };
    setDrag(cur);
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - startY;
      const to = Math.max(0, Math.min(entries.length - 1, index + Math.round(dy / ROW_H)));
      cur = { from: index, to, dy };
      setDrag(cur);
    };
    const finish = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      setDrag(null);
      if (cur.to !== cur.from) onChange(moveTool(entries, cur.from, cur.to));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  /** 끄는 동안 다른 줄이 비켜 서는 거리 */
  const shiftOf = (i: number): number => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -ROW_H;
    if (drag.from > drag.to && i >= drag.to && i < drag.from) return ROW_H;
    return 0;
  };

  return (
    <div ref={ref} className="toolbar-editor" role="dialog" aria-label="도구 막대 편집" style={{ top: anchor.top, right: Math.max(8, window.innerWidth - anchor.right) }}>
      <div className="toolbar-editor-title">도구 막대 편집</div>
      <div className="toolbar-editor-sub">스위치로 켜고 끄고, 줄 왼쪽의 점을 끌어 순서를 바꿔요. (최대 {MAX_TOOLS}개)</div>
      <div className={`toolbar-editor-list${drag ? " dragging" : ""}`}>
        {entries.map((entry, i) => (
          <div
            key={entry.id}
            className={`toolbar-editor-row${entry.on ? "" : " off"}${drag?.from === i ? " lifted" : ""}`}
            style={{ height: ROW_H, transform: `translateY(${drag?.from === i ? drag.dy : shiftOf(i)}px)` }}
          >
            <span className="toolbar-editor-handle" aria-label={`${TOOL_INFO[entry.id].label} 순서 바꾸기`} onPointerDown={(e) => startDrag(e, i)}>
              ⠿
            </span>
            <span className="toolbar-editor-icon">
              <Icon name={TOOL_INFO[entry.id].icon} />
            </span>
            <span className="toolbar-editor-name">{TOOL_INFO[entry.id].label}</span>
            <Switch checked={entry.on} label={TOOL_INFO[entry.id].label} disabled={!entry.on && full} onChange={() => onChange(toggleTool(entries, entry.id))} />
          </div>
        ))}
      </div>
      <div className="toolbar-editor-foot">
        <button type="button" className="toolbar-editor-reset" onClick={() => onChange(DEFAULT_TOOLBAR.map((t) => ({ ...t })))}>
          기본값으로
        </button>
      </div>
    </div>
  );
}

export function ZoomPopover({
  at,
  zoom,
  onChange,
  onReset,
  onClose,
}: {
  /** 돋보기 버튼의 가운데와 아래 끝 */
  at: { center: number; top: number };
  zoom: number;
  onChange: (z: number) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose, ".toolbar-zoom-button");
  const width = 250;
  const left = Math.min(Math.max(8, at.center - width / 2), window.innerWidth - width - 8);
  const step = (d: number) => onChange(Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + d)) * 100) / 100);
  return (
    <div ref={ref} className="zoom-pop" role="dialog" aria-label="확대 · 축소" style={{ top: at.top, left, width }}>
      <button type="button" aria-label="축소" onClick={() => step(-0.1)}>
        <Icon name="minus" size={14} />
      </button>
      <input
        type="range"
        aria-label="종이 크기"
        min={MIN_ZOOM}
        max={MAX_ZOOM}
        step={0.05}
        value={zoom}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <button type="button" aria-label="확대" onClick={() => step(0.1)}>
        <Icon name="plus" size={14} />
      </button>
      <button type="button" className="zoom-pop-value" title="기본 크기" onClick={onReset}>
        {Math.round(zoom * 100)}%
      </button>
    </div>
  );
}
