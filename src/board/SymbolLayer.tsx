import type { PointerEvent as RPointerEvent } from "react";
import { PAGE_H, PAGE_W } from "../layout";
import type { Sym } from "../model";
import { isLineSymbol, rotPt, symbolBounds, symbolShape } from "../symbols";
import { Icon } from "../icons";
import { beginGesture, draftSym, endGesture, updateLive } from "../store";

export function SymbolSvg({ s, ghost }: { s: Sym; ghost?: boolean }) {
  const sh = symbolShape(s);
  return (
    <g className={ghost ? "sym ghost" : "sym"} stroke={s.color} fill="none" strokeLinecap="round" strokeLinejoin="round">
      {sh.paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          strokeWidth={p.width}
          stroke={p.width ? undefined : "none"}
          strokeDasharray={p.dash?.join(" ")}
          fill={p.fill ? (p.fillColor ?? s.color) : "none"}
          fillOpacity={p.fill}
        />
      ))}
      {sh.label && (
        <text
          x={sh.label.x}
          y={sh.label.y}
          fill={s.color}
          stroke="none"
          fontSize={7.5}
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="middle"
          transform={`rotate(${sh.label.angle} ${sh.label.x} ${sh.label.y})`}
          style={{ letterSpacing: "0.08em" }}
        >
          {sh.label.text}
        </text>
      )}
    </g>
  );
}

type Props = { symbols: Sym[]; live: Sym | null; selectedId: string | null; zoom: number; editable: boolean };

type Grip = "p1" | "p2" | "c1" | "c2" | "c3" | "c4" | "rot" | "move";

/** 페이지의 기호들. 고른 기호는 손잡이로 옮기고, 돌리고, 크기를 바꾼다 */
export function SymbolLayer({ symbols, live, selectedId, zoom, editable }: Props) {
  const sel = symbols.find((s) => s.id === selectedId) ?? null;

  const drag = (e: RPointerEvent, grip: Grip) => {
    if (!sel) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX;
    const sy = e.clientY;
    const s0 = { ...sel };
    const cx = (s0.x1 + s0.x2) / 2;
    const cy = (s0.y1 + s0.y2) / 2;
    const page = el.closest(".page") as HTMLElement | null;
    beginGesture();
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / zoom;
      const dy = (ev.clientY - sy) / zoom;
      updateLive((d) => {
        const y = draftSym(d, s0.id);
        if (!y) return;
        if (grip === "move") {
          y.x1 = s0.x1 + dx;
          y.y1 = s0.y1 + dy;
          y.x2 = s0.x2 + dx;
          y.y2 = s0.y2 + dy;
        } else if (grip === "p1") {
          y.x1 = s0.x1 + dx;
          y.y1 = s0.y1 + dy;
        } else if (grip === "p2") {
          y.x2 = s0.x2 + dx;
          y.y2 = s0.y2 + dy;
        } else if (grip === "rot") {
          if (!page) return;
          const r = page.getBoundingClientRect();
          const px = (ev.clientX - r.left) / zoom;
          const py = (ev.clientY - r.top) / zoom;
          let a = Math.round((Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90);
          const n = Math.round(a / 45) * 45;
          if (Math.abs(n - a) <= 4) a = n;
          y.rot = ((a % 360) + 360) % 360;
        } else {
          // 기울어진 상자의 모서리: 끈 거리를 상자 방향으로 바꿔서, 맞은편 모서리를 그대로 두고 크기를 바꾼다
          const [ldx, ldy] = rotPt(dx, dy, 0, 0, -(s0.rot ?? 0));
          const L = Math.min(s0.x1, s0.x2);
          const T = Math.min(s0.y1, s0.y2);
          const R = Math.max(s0.x1, s0.x2);
          const B = Math.max(s0.y1, s0.y2);
          let [l, t, r2, b] = [L, T, R, B];
          if (grip === "c1" || grip === "c4") l = Math.min(R - 8, L + ldx);
          else r2 = Math.max(L + 8, R + ldx);
          if (grip === "c1" || grip === "c2") t = Math.min(B - 8, T + ldy);
          else b = Math.max(T + 8, B + ldy);
          // 고정된 모서리가 화면에서 제자리에 있도록 가운데를 옮긴다
          const fixX = grip === "c1" || grip === "c4" ? R : L;
          const fixY = grip === "c1" || grip === "c2" ? B : T;
          const before = rotPt(fixX, fixY, cx, cy, s0.rot ?? 0);
          const ncx = (l + r2) / 2;
          const ncy = (t + b) / 2;
          const after = rotPt(fixX, fixY, ncx, ncy, s0.rot ?? 0);
          const ox = before[0] - after[0];
          const oy = before[1] - after[1];
          y.x1 = l + ox;
          y.y1 = t + oy;
          y.x2 = r2 + ox;
          y.y2 = b + oy;
        }
      });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      endGesture();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const b = sel ? symbolBounds(sel) : null;
  const line = sel ? isLineSymbol(sel.kind) : true;
  let grips: { g: Grip; x: number; y: number }[] = [];
  if (sel && b) {
    const cx = (sel.x1 + sel.x2) / 2;
    const cy = (sel.y1 + sel.y2) / 2;
    if (line)
      grips = [
        { g: "p1", x: sel.x1, y: sel.y1 },
        { g: "p2", x: sel.x2, y: sel.y2 },
      ];
    else {
      const L = Math.min(sel.x1, sel.x2);
      const T = Math.min(sel.y1, sel.y2);
      const R = Math.max(sel.x1, sel.x2);
      const B = Math.max(sel.y1, sel.y2);
      const rp = (x: number, y: number) => rotPt(x, y, cx, cy, sel.rot ?? 0);
      const corner = (g: Grip, x: number, y: number) => {
        const [px, py] = rp(x, y);
        return { g, x: px, y: py };
      };
      grips = [corner("c1", L, T), corner("c2", R, T), corner("c3", R, B), corner("c4", L, B), corner("rot", cx, T - 18)];
    }
    // 옮기기 손잡이: 상자 아래 가운데 (기호를 가리지 않게)
    grips.push({ g: "move", x: b.x + b.w / 2, y: b.y + b.h + 12 });
  }
  const rotLine = sel && !line ? grips.find((g) => g.g === "rot") : null;
  const rotBase = sel && !line ? rotPt((sel.x1 + sel.x2) / 2, Math.min(sel.y1, sel.y2), (sel.x1 + sel.x2) / 2, (sel.y1 + sel.y2) / 2, sel.rot ?? 0) : null;

  return (
    <>
      <svg className="sym-layer" width={PAGE_W} height={PAGE_H} viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}>
        {symbols.map((s) => (
          <SymbolSvg key={s.id} s={s} />
        ))}
        {live && <SymbolSvg s={live} ghost />}
        {b && <rect className="sym-sel" x={b.x} y={b.y} width={b.w} height={b.h} />}
        {rotLine && rotBase && <line className="sym-sel" x1={rotBase[0]} y1={rotBase[1]} x2={rotLine.x} y2={rotLine.y} />}
      </svg>
      {sel &&
        editable &&
        grips.map((g) =>
          g.g === "move" ? (
            <div key={g.g} data-ui className="sym-move" style={{ left: g.x, top: g.y }} title="끌어서 옮기기" onPointerDown={(e) => drag(e, "move")}>
              <Icon name="moveAll" size={11} />
            </div>
          ) : (
            <div key={g.g} data-ui className={`sym-h${g.g === "rot" ? " rot" : ""}`} style={{ left: g.x, top: g.y }} title={g.g === "rot" ? "끌어서 돌리기" : "끌어서 크기 · 방향"} onPointerDown={(e) => drag(e, g.g)} />
          ),
        )}
    </>
  );
}
