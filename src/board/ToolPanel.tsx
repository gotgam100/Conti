import { useEffect, useRef, useState, type ReactNode } from "react";
import { LINE_STYLES, type LineStyle } from "../model";
import { PEN_KINDS, TOOLS, setDrawTool, useDrawTool, type Mode } from "../drawing";
import { SYMBOLS } from "../symbols";
import { Icon, type IconName } from "../icons";
import { addDesc, draftCut, findCut, redo, undo, update, useApp } from "../store";
import { ColorButton, SizeButton } from "./drawControls";

const SYM_ICON: Record<string, IconName> = {
  arrow: "symArrow",
  thick: "symThick",
  arrowZ: "symZ",
  curve: "symCurve",
  follow: "symFollow",
  zoomIn: "symZoomIn",
  zoomOut: "symZoomOut",
  rotate: "symRotate",
};

const LONG_PRESS = 380;

/**
 * 도구 버튼. 누르면 도구를 고르고, 꾹 누르거나(또는 이미 고른 도구를 한 번 더 누르면) 종류가 펼쳐진다.
 */
function ToolButton({ on, icon, title, onPick, flyout, more }: { on: boolean; icon: IconName; title: string; onPick: () => void; flyout?: (close: () => void) => ReactNode; more?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const long = useRef(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open]);
  return (
    <div className="tp-wrap" ref={ref}>
      <button
        className={`tp-btn${on ? " on" : ""}${open ? " open" : ""}`}
        title={title}
        onPointerDown={() => {
          long.current = false;
          if (!flyout) return;
          timer.current = window.setTimeout(() => {
            long.current = true;
            setOpen(true);
          }, LONG_PRESS);
        }}
        onPointerUp={() => window.clearTimeout(timer.current)}
        onPointerLeave={() => window.clearTimeout(timer.current)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (flyout) setOpen(true);
        }}
        onClick={() => {
          if (long.current) return;
          if (flyout && on) setOpen((v) => !v);
          else onPick();
        }}
      >
        <Icon name={icon} size={18} />
        {more && <span className="tp-more" />}
      </button>
      {open && flyout && <div className="tp-fly">{flyout(() => setOpen(false))}</div>}
    </div>
  );
}

function LinePreview({ style }: { style: LineStyle }) {
  const w = style === "thick" ? 3 : 1.4;
  const dash = style === "dashed" ? "5 3" : style === "dotted" ? "1 3" : undefined;
  return (
    <svg width="34" height="10" viewBox="0 0 34 10">
      <line x1="2" y1="5" x2="32" y2="5" stroke="currentColor" strokeWidth={w} strokeDasharray={dash} strokeLinecap={style === "dotted" ? "round" : "butt"} />
    </svg>
  );
}

/** 왼쪽(아이패드 세로 화면에서는 위쪽) 도구창: 고르기 · 펜 · 지우개 / 프레임 · 설명창 · 기호 / 색 · 스포이드 · 굵기 / 실행 취소 */
export function ToolPanel() {
  const t = useDrawTool();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const selectedCutId = useApp((s) => s.selectedCutId);
  const project = useApp((s) => s.project);
  const sel = selectedCutId ? findCut(selectedCutId)?.cut : undefined;
  void project;
  const [palette, setPalette] = useState(false);
  const stroke = t.mode === "eraser" ? "eraser" : t.pen;
  const spec = TOOLS[stroke];

  // 펜슬 두 번 두드리기 설정이 '색상 팔레트 보기'일 때
  useEffect(() => {
    const open = () => setPalette((v) => !v);
    window.addEventListener("conti-open-palette", open);
    return () => window.removeEventListener("conti-open-palette", open);
  }, []);

  const pick = (mode: Mode) => setDrawTool({ mode, picking: false });
  const descOk = !!sel && sel.confirmed && !sel.desc;

  return (
    <div className="tool-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="tp-group">
        <ToolButton
          on={t.mode === "frame"}
          icon="frame"
          title="프레임: 끌어서 만들기 (꾹 누르면 선 종류)"
          more
          onPick={() => pick("frame")}
          flyout={(close) => (
            <div className="tp-list">
              <div className="tp-list-title">{sel ? "고른 프레임 · 새 프레임 선" : "새 프레임 선"}</div>
              {LINE_STYLES.map((ls) => {
                const cur = sel ? sel.line : t.frameLine;
                return (
                  <button
                    key={ls.value}
                    className={`tp-item${cur === ls.value ? " on" : ""}`}
                    onClick={() => {
                      setDrawTool({ frameLine: ls.value });
                      if (sel)
                        update((d) => {
                          const c = draftCut(d, sel.id);
                          if (c) c.line = ls.value;
                        });
                      close();
                    }}
                  >
                    <LinePreview style={ls.value} /> {ls.label}
                  </button>
                );
              })}
            </div>
          )}
        />
        <button
          className="tp-btn"
          disabled={!descOk}
          title={descOk ? "설명창 추가" : "확정된 컷을 고르면 설명창을 붙일 수 있습니다"}
          onClick={() => sel && addDesc(sel.id)}
        >
          <Icon name="desc" size={18} />
        </button>
        <button className={`tp-btn${t.mode === "text" ? " on" : ""}`} title="글상자: 누른 곳에 글 쓰기 · 끌면 그 폭으로" onClick={() => pick("text")}>
          <Icon name="text" size={18} />
        </button>
        <ToolButton
          on={t.mode === "symbol"}
          icon={SYM_ICON[t.symbol]}
          title="기호 (꾹 누르면 종류)"
          more
          onPick={() => pick("symbol")}
          flyout={(close) => (
            <div className="tp-list">
              {SYMBOLS.map((s) => (
                <button
                  key={s.kind}
                  className={`tp-item${t.symbol === s.kind ? " on" : ""}`}
                  onClick={() => {
                    setDrawTool({ symbol: s.kind, mode: "symbol", picking: false });
                    close();
                  }}
                >
                  <Icon name={SYM_ICON[s.kind]} size={17} /> {s.label}
                </button>
              ))}
            </div>
          )}
        />
      </div>
      <span className="tp-sep" />
      <div className="tp-group">
        <ToolButton on={t.mode === "select"} icon="pointer" title="고르기 · 옮기기" onPick={() => pick("select")} />
        <ToolButton
          on={t.mode === "pen"}
          icon={t.pen}
          title={`${TOOLS[t.pen].label} (꾹 누르면 펜 종류)`}
          more
          onPick={() => pick("pen")}
          flyout={(close) => (
            <div className="tp-list">
              {PEN_KINDS.map((k) => (
                <button
                  key={k}
                  className={`tp-item${t.pen === k ? " on" : ""}`}
                  onClick={() => {
                    setDrawTool({ pen: k, mode: "pen", picking: false });
                    close();
                  }}
                >
                  <Icon name={k} size={17} /> {TOOLS[k].label}
                </button>
              ))}
            </div>
          )}
        />
        <ToolButton on={t.mode === "eraser"} icon="eraser" title="지우개" onPick={() => pick("eraser")} />
      </div>
      <span className="tp-sep" />
      <div className="tp-group">
        <ColorButton color={t.color} dim={t.mode === "eraser"} open={palette} setOpen={setPalette} recent={t.recent} />
        <button className={`tp-btn${t.picking ? " on" : ""}`} title="스포이드: 눌러서 색 집기" onClick={() => setDrawTool({ picking: !t.picking })}>
          <Icon name="eyedropper" size={18} />
        </button>
        <SizeButton
          size={t.sizes[stroke]}
          min={spec.min}
          max={spec.max}
          label={`${spec.label} 굵기`}
          color={t.mode === "eraser" ? null : t.color}
          onChange={(v) => setDrawTool({ sizes: { ...t.sizes, [stroke]: v } })}
        />
      </div>
      <span className="tp-sep" />
      <div className="tp-group">
        <button className="tp-btn" disabled={!canUndo} onClick={undo} title="실행 취소">
          <Icon name="undo" size={17} />
        </button>
        <button className="tp-btn" disabled={!canRedo} onClick={redo} title="다시 실행">
          <Icon name="redo" size={17} />
        </button>
      </div>
    </div>
  );
}
