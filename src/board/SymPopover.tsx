import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { DRAW_COLORS } from "../drawing";
import { deleteSymbol, draftSym, duplicateSymbol, findSym, update, useApp } from "../store";
import { SYMBOLS } from "../symbols";

/** 기호 팝업 (맥 우클릭 · 고른 기호를 손가락으로 누르기): 색 · 복제 · 삭제 */
let state: { id: string; x: number; y: number } | null = null;
const listeners = new Set<() => void>();
export function openSymPopover(id: string, x: number, y: number) {
  state = { id, x, y };
  listeners.forEach((l) => l());
}
function close() {
  state = null;
  listeners.forEach((l) => l());
}

export function SymPopover() {
  const at = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  // 기호가 바뀌면 다시 그린다
  useApp((s) => s.project);
  const hit = at ? findSym(at.id) : null;
  if (!at || !hit) return null;
  return <Pop key={at.id + at.x + at.y} at={at} />;
}

function Pop({ at }: { at: { id: string; x: number; y: number } }) {
  const sym = findSym(at.id)!.sym;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let left = at.x + 12;
    let top = at.y + 12;
    if (left + el.offsetWidth > window.innerWidth - 8) left = at.x - el.offsetWidth - 12;
    if (top + el.offsetHeight > window.innerHeight - 8) top = window.innerHeight - el.offsetHeight - 8;
    setPos({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [at.x, at.y]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const t = window.setTimeout(() => window.addEventListener("pointerdown", down, true), 0);
    window.addEventListener("keydown", key, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  const setColor = (c: string) =>
    update((d) => {
      const y = draftSym(d, sym.id);
      if (y) y.color = c;
    });
  const label = SYMBOLS.find((s) => s.kind === sym.kind)?.label ?? "기호";
  return createPortal(
    <div ref={ref} className="popover plan-pop" style={pos} onContextMenu={(e) => e.preventDefault()}>
      <div className="plan-pop-title">{label}</div>
      <section className="pop-group">
        <h4 className="pop-label">색</h4>
        <div className="color-dots">
          {DRAW_COLORS.map((c) => (
            <button key={c} className={sym.color.toLowerCase() === c ? "on" : ""} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
          ))}
        </div>
      </section>
      <div className="plan-pop-actions">
        <button
          className="tp-item"
          onClick={() => {
            duplicateSymbol(sym.id);
            close();
          }}
        >
          복제
        </button>
        <button
          className="tp-item danger"
          onClick={() => {
            deleteSymbol(sym.id);
            close();
          }}
        >
          삭제
        </button>
      </div>
    </div>,
    document.body,
  );
}
