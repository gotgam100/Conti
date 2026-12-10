import { useEffect, useRef, useState } from "react";
import { DRAW_COLORS, chooseColor as chooseToolColor, setDrawTool } from "../drawing";
import { draftSym, getState, update } from "../store";

/** 펜 색을 고르면, 고른 기호가 있으면 그 기호 색도 바꾼다 */
function chooseColor(c: string) {
  chooseToolColor(c);
  const id = getState().selectedSymId;
  if (id)
    update((d) => {
      const y = draftSym(d, id);
      if (y) y.color = c;
    });
}

/** 색 버튼 · 굵기 버튼 (왼쪽 도구창에서 쓴다) */
export function ColorButton({ color, dim, open, setOpen, recent }: { color: string; dim: boolean; open: boolean; setOpen: (v: boolean) => void; recent: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && !DRAW_COLORS.includes(color)) chooseColor(color);
    wasOpen.current = open;
  }, [open, color]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open, setOpen]);

  const pick = (c: string) => {
    chooseColor(c);
    setOpen(false);
  };

  return (
    <div className="db-color-wrap" ref={ref}>
      <button className={`db-btn${open ? " on" : ""}`} title="색" onClick={() => setOpen(!open)}>
        <span className={`db-current${dim ? " dim" : ""}`} style={{ background: color }} />
      </button>
      {open && (
        <div className="db-palette">
          <div className="db-palette-grid">
            {DRAW_COLORS.map((c) => (
              <button key={c} className={`db-swatch${c === color ? " on" : ""}`} style={{ ["--sw" as string]: c }} onClick={() => pick(c)} />
            ))}
          </div>
          {recent.length > 0 && (
            <>
              <div className="db-palette-label">최근 고른 색</div>
              <div className="db-palette-grid">
                {recent.map((c) => (
                  <button key={c} className={`db-swatch${c === color ? " on" : ""}`} style={{ ["--sw" as string]: c }} onClick={() => pick(c)} />
                ))}
              </div>
            </>
          )}
          <button className="db-palette-more" onClick={() => input.current?.click()}>
            <span className="db-rainbow" /> 다른 색 고르기…
          </button>
          {/* 맥과 아이패드의 기본 색 고르기 창이 열린다 */}
          <input
            ref={input}
            type="color"
            className="db-color-input"
            value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#000000"}
            // 색 고르기 창에서 움직이는 동안은 색만 바꾸고, 팔레트를 닫을 때 최근 색에 넣는다
            onChange={(e) => setDrawTool({ color: e.target.value.toLowerCase() })}
          />
        </div>
      )}
    </div>
  );
}

/** 굵기 버튼: 누르면 세로 슬라이더가 펼쳐진다 (위로 올릴수록 굵게) */
export function SizeButton({ size, min, max, label, color, onChange }: { size: number; min: number; max: number; label: string; color: string | null; onChange: (v: number) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open]);
  // 굵기 미리보기 점: 종이 배율과 상관없이 대략적인 굵기만 보여 준다
  const dot = (v: number, cap: number) => Math.max(3, Math.min(cap, v * 0.55));
  const dotStyle = (v: number, cap: number) => ({
    width: dot(v, cap),
    height: dot(v, cap),
    background: color ?? "transparent",
    borderColor: color ? "transparent" : "var(--muted)",
  });
  return (
    <div className="db-size-wrap" ref={ref}>
      <button className={`db-btn db-size-btn${open ? " on" : ""}`} title={label} onClick={() => setOpen(!open)}>
        <span className="db-size-dot">
          <span style={dotStyle(size, 22)} />
        </span>
      </button>
      {open && (
        <div className="db-size-pop">
          <span className="db-size-val">{Math.round(size * 10) / 10}</span>
          <input
            type="range"
            aria-label={label}
            min={min}
            max={max}
            step={0.5}
            value={size}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <span className="db-size-preview">
            <span style={dotStyle(size, 40)} />
          </span>
        </div>
      )}
    </div>
  );
}
