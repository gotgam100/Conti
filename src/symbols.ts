/**
 * 페이지 위 기호(화살표, 줌 인 · 아웃, 팔로우, 회전)의 모양.
 * 화면(SVG)과 PDF(drawSvgPath)가 같은 경로 글을 쓴다. 좌표는 페이지 pt.
 */
import type { Sym, SymbolKind } from "./model";

export const SYMBOLS: { kind: SymbolKind; label: string; /** 두 점을 끌어 방향을 정하는 기호 */ line: boolean }[] = [
  { kind: "arrow", label: "화살표", line: true },
  { kind: "thick", label: "두꺼운 화살표", line: true },
  { kind: "arrowZ", label: "입체 화살표 (앞뒤)", line: true },
  { kind: "curve", label: "굽은 화살표", line: true },
  { kind: "follow", label: "팔로우", line: true },
  { kind: "zoomIn", label: "줌 인", line: false },
  { kind: "zoomOut", label: "줌 아웃", line: false },
  { kind: "rotate", label: "회전", line: false },
];

export const isLineSymbol = (k: SymbolKind) => SYMBOLS.find((s) => s.kind === k)?.line ?? true;

/** fill: 채우기 불투명도 (없으면 선만). width 0이면 선 없이 채우기만 */
export type SymPath = { d: string; width: number; dash?: number[]; fill?: number; fillColor?: string };
export type SymShape = { paths: SymPath[]; label?: { x: number; y: number; text: string; angle: number } };

const f = (n: number) => Math.round(n * 100) / 100;
// 상자형 기호를 기울일 때 모든 점을 가운데 둘레로 돌린다
let xf: (x: number, y: number) => [number, number] = (x, y) => [x, y];
const P = (x: number, y: number) => {
  const [a, b] = xf(x, y);
  return `${f(a)} ${f(b)}`;
};
const M = (x: number, y: number) => `M${P(x, y)}`;
const L = (x: number, y: number) => `L${P(x, y)}`;

export function rotPt(x: number, y: number, cx: number, cy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** 점 목록 → 닫힌 다각형 */
const polyD = (pts: [number, number][]) => pts.map(([x, y], i) => (i ? L(x, y) : M(x, y))).join(" ") + " Z";

/** 축(시작 → 끝) 위 거리 t, 옆으로 n만큼 떨어진 점 */
function axisPt(x1: number, y1: number, ux: number, uy: number, t: number, n: number): [number, number] {
  return [x1 + ux * t - uy * n, y1 + uy * t + ux * n];
}

/** 끝점 (x2,y2)에 방향 (dx,dy)로 그리는 화살촉 */
function head(x: number, y: number, dx: number, dy: number, size: number): string {
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const w = size * 0.6;
  return `${M(x - ux * size - uy * w, y - uy * size + ux * w)} ${L(x, y)} ${L(x - ux * size + uy * w, y - uy * size - ux * w)}`;
}

export function symbolShape(s: Sym): SymShape {
  const { x1, y1, x2, y2 } = s;
  const cx0 = (x1 + x2) / 2;
  const cy0 = (y1 + y2) / 2;
  xf = s.rot && !isLineSymbol(s.kind) ? (x, y) => rotPt(x, y, cx0, cy0, s.rot!) : (x, y) => [x, y];
  try {
    return shapeOf(s);
  } finally {
    xf = (x, y) => [x, y];
  }
}

function shapeOf(s: Sym): SymShape {
  const { x1, y1, x2, y2 } = s;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const hs = Math.max(6, Math.min(12, len * 0.18));
  switch (s.kind) {
    case "arrow":
      return { paths: [{ d: `${M(x1, y1)} ${L(x2, y2)} ${head(x2, y2, x2 - x1, y2 - y1, hs)}`, width: 1.8 }] };
    case "thick": {
      // 속이 찬 굵은 화살표
      const ux = (x2 - x1) / (len || 1);
      const uy = (y2 - y1) / (len || 1);
      const t = Math.max(2.5, Math.min(8, len * 0.075));
      const hl = Math.min(len * 0.45, t * 3.4);
      const hw = t * 2.3;
      const b = len - hl;
      const pts = [
        axisPt(x1, y1, ux, uy, 0, -t),
        axisPt(x1, y1, ux, uy, b, -t),
        axisPt(x1, y1, ux, uy, b, -hw),
        axisPt(x1, y1, ux, uy, len, 0),
        axisPt(x1, y1, ux, uy, b, hw),
        axisPt(x1, y1, ux, uy, b, t),
        axisPt(x1, y1, ux, uy, 0, t),
      ];
      return { paths: [{ d: polyD(pts), width: 0.8, fill: 1 }] };
    }
    case "arrowZ": {
      // 앞뒤(z축)로 들어가는 입체 화살표: 끝으로 갈수록 좁아지고, 아래로 두께(옆면)가 보인다
      const ux = (x2 - x1) / (len || 1);
      const uy = (y2 - y1) / (len || 1);
      const t0 = Math.max(4, Math.min(16, len * 0.16));
      const t1 = t0 * 0.42;
      const hl = Math.min(len * 0.42, t1 * 4);
      const b = len - hl;
      const hw = t1 * 2.5;
      const top: [number, number][] = [
        axisPt(x1, y1, ux, uy, 0, -t0),
        axisPt(x1, y1, ux, uy, b, -t1),
        axisPt(x1, y1, ux, uy, b, -hw),
        axisPt(x1, y1, ux, uy, len, 0),
        axisPt(x1, y1, ux, uy, b, hw),
        axisPt(x1, y1, ux, uy, b, t1),
        axisPt(x1, y1, ux, uy, 0, t0),
      ];
      // 두께: 앞(시작)은 두껍고 끝으로 갈수록 얇게 (원근)
      const d0 = t0 * 0.7;
      const depthAt = [0, b / len, b / len, 1, b / len, b / len, 0].map((k) => d0 * (1 - 0.7 * k));
      const side = top.map(([x, y], i) => [x, y + depthAt[i]] as [number, number]);
      const edges = top.map(([x, y], i) => `${M(x, y)} ${L(side[i][0], side[i][1])}`).join(" ");
      return {
        paths: [
          // 옆면은 색으로 꽉 채우고, 윗면은 흰색으로 덮어 뒤가 비치지 않게
          { d: polyD(side), width: 1, fill: 1 },
          { d: edges, width: 1 },
          { d: polyD(top), width: 1.3, fill: 1, fillColor: "#ffffff" },
        ],
      };
    }
    case "follow": {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      let angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
      if (angle > 90 || angle < -90) angle += 180;
      // 글자는 선 위쪽에
      const nx = -(y2 - y1) / (len || 1);
      const ny = (x2 - x1) / (len || 1);
      const side = ny > 0 ? -1 : 1;
      return {
        paths: [
          { d: `${M(x1, y1)} ${L(x2, y2)}`, width: 1.8, dash: [6, 4] },
          { d: head(x2, y2, x2 - x1, y2 - y1, hs), width: 1.8 },
        ],
        label: { x: mx + nx * 9 * side, y: my + ny * 9 * side, text: "FOLLOW", angle },
      };
    }
    case "curve": {
      // 왼쪽으로 휘는 곡선 (끝점을 맞바꾸면 반대로 휜다)
      const nx = -(y2 - y1);
      const ny = x2 - x1;
      const cx = (x1 + x2) / 2 + nx * 0.35;
      const cy = (y1 + y2) / 2 + ny * 0.35;
      return { paths: [{ d: `${M(x1, y1)} Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)} ${head(x2, y2, x2 - cx, y2 - cy, hs)}`, width: 1.8 }] };
    }
    case "zoomIn":
    case "zoomOut": {
      // 네 모서리에서 가운데 쪽으로 (줌 인) / 가운데에서 모서리 쪽으로 (줌 아웃)
      const l = Math.min(x1, x2);
      const t = Math.min(y1, y2);
      const w = Math.abs(x2 - x1);
      const h = Math.abs(y2 - y1);
      const cx = l + w / 2;
      const cy = t + h / 2;
      const hs2 = Math.max(3.5, Math.min(7, Math.min(w, h) * 0.08));
      const parts: string[] = [];
      for (const [ox, oy] of [
        [l, t],
        [l + w, t],
        [l, t + h],
        [l + w, t + h],
      ]) {
        const ix = ox + (cx - ox) * 0.28;
        const iy = oy + (cy - oy) * 0.28;
        const [ax, ay, bx, by] = s.kind === "zoomIn" ? [ox, oy, ix, iy] : [ix, iy, ox, oy];
        parts.push(`${M(ax, ay)} ${L(bx, by)} ${head(bx, by, bx - ax, by - ay, hs2)}`);
      }
      return { paths: [{ d: parts.join(" "), width: 1.5 }] };
    }
    case "rotate": {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const r = Math.max(4, Math.min(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 2);
      // 300도 호 (위에서 시작해 시계 방향)
      const a0 = -Math.PI / 2 + 0.5;
      const a1 = a0 + (Math.PI * 2 - 1);
      const p = (a: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      const [sx, sy] = p(a0);
      const [ex, ey] = p(a1);
      const tx = -Math.sin(a1);
      const ty = Math.cos(a1);
      return {
        paths: [{ d: `${M(sx, sy)} A${f(r)} ${f(r)} 0 1 1 ${P(ex, ey)} ${head(ex, ey, tx, ty, Math.max(5, r * 0.4))}`, width: 1.8 }],
      };
    }
  }
}

/** 기호를 고르기 쉬운 영역 (기울어진 상자는 돌린 네 모서리를 감싼다) */
export function symbolBounds(s: Sym) {
  const pad = s.kind === "arrowZ" || s.kind === "thick" ? 14 : 6;
  let pts: [number, number][] = [
    [s.x1, s.y1],
    [s.x2, s.y2],
  ];
  if (!isLineSymbol(s.kind) && s.rot) {
    const cx = (s.x1 + s.x2) / 2;
    const cy = (s.y1 + s.y2) / 2;
    pts = [
      [s.x1, s.y1],
      [s.x2, s.y1],
      [s.x2, s.y2],
      [s.x1, s.y2],
    ].map(([x, y]) => rotPt(x, y, cx, cy, s.rot!));
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x: x - pad, y: y - pad, w: Math.max(...xs) - x + pad * 2, h: Math.max(...ys) - y + pad * 2 };
}
