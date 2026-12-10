/**
 * 플로어 플랜 요소를 '그릴 도형 목록'으로 바꾼다. 화면(SVG)과 PDF가 같은 목록을 그린다.
 * 좌표는 A4 페이지 pt.
 */
import { M_SIDE, M_TOP, PAGE_W, BODY_BOTTOM, measureText } from "../layout";
import { lensToFov, type PlanItem, type Scene } from "../model";

export const PLAN_LEFT = M_SIDE;
export const PLAN_RIGHT = PAGE_W - M_SIDE;
export const PLAN_TOP = M_TOP + 40;
export const PLAN_BOTTOM = BODY_BOTTOM - 18;
export const GRID = 10;

export const COLORS = {
  wall: "#1d1d1f",
  furnitureFill: "#f1efe8",
  furnitureStroke: "#a9a69c",
  furnitureText: "#7d7b74",
  camera: "#2f6fde",
  light: "#ba7517",
  lightFill: "#fac775",
  text: "#333333",
  door: "#555555",
};

export type Prim =
  | {
      t: "path";
      d: string;
      fill?: string;
      fillOpacity?: number;
      stroke?: string;
      strokeOpacity?: number;
      width?: number;
      dash?: [number, number];
    }
  | { t: "text"; x: number; y: number; text: string; size: number; color: string; anchor: "start" | "middle" | "end"; bold?: boolean };

const rad = (deg: number) => (deg * Math.PI) / 180;
const f = (n: number) => Math.round(n * 100) / 100;

export function rotate(px: number, py: number, cx: number, cy: number, deg: number): [number, number] {
  const a = rad(deg);
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

function poly(pts: [number, number][]): string {
  return pts.map((p, i) => `${i ? "L" : "M"}${f(p[0])} ${f(p[1])}`).join(" ") + " Z";
}

export function circlePath(cx: number, cy: number, r: number): string {
  return `M${f(cx - r)} ${f(cy)} A${r} ${r} 0 1 0 ${f(cx + r)} ${f(cy)} A${r} ${r} 0 1 0 ${f(cx - r)} ${f(cy)} Z`;
}

export function rectCorners(it: PlanItem): [number, number][] {
  const w = (it.w ?? 60) / 2;
  const h = (it.h ?? 40) / 2;
  const r = it.rot ?? 0;
  return ([
    [it.x - w, it.y - h],
    [it.x + w, it.y - h],
    [it.x + w, it.y + h],
    [it.x - w, it.y + h],
  ] as [number, number][]).map(([x, y]) => rotate(x, y, it.x, it.y, r));
}

/** 점들을 부드럽게 잇는 곡선 */
export function smoothPath(pts: [number, number][]): string {
  if (pts.length < 2) return "";
  if (pts.length === 2) return `M${f(pts[0][0])} ${f(pts[0][1])} L${f(pts[1][0])} ${f(pts[1][1])}`;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${f(last[0])} ${f(last[1])}`;
  return d;
}

export const CAMERA_REACH = 72;

/** 카메라 몸통 안에 들어가는 이름 (CAM, C#1 …): 몸통 가운데, 몸통 폭에 맞춰 글자 크기를 줄인다 */
function camLabel(it: PlanItem, text: string, k: number, r: number): Prim {
  const [cx, cy] = rotate(it.x - 2 * k, it.y, it.x, it.y, r);
  // 몸통은 20 × 15 (배율 k). 세워져 있으면 좁은 쪽(15)이 가로가 된다
  const a = (((r % 180) + 180) % 180) * (Math.PI / 180);
  const across = Math.abs(Math.cos(a)) * 20 * k + Math.abs(Math.sin(a)) * 15 * k;
  let size = 5 * k;
  const w = measureText(text, size);
  if (w > across - 3 * k) size = (size * (across - 3 * k)) / w;
  return { t: "text", x: cx, y: cy + size * 0.36, text, size: Math.max(3, size), color: "#ffffff", anchor: "middle", bold: true };
}

/** 종류별 기본색 */
export function itemColor(it: PlanItem): string {
  if (it.color) return it.color;
  switch (it.kind) {
    case "person":
    case "path":
      return "#d4472b";
    case "camera":
      return COLORS.camera;
    case "light":
      return COLORS.light;
    case "rect":
      return COLORS.furnitureStroke;
    case "door":
      return COLORS.door;
    default:
      return COLORS.text;
  }
}

/** 무빙을 가질 수 있는 요소 */
export const MOVABLE: PlanItem["kind"][] = ["person", "camera", "light", "rect", "door"];

/** 원래 자리 + 무빙 자리들 */
export function stepsOf(it: PlanItem): { x: number; y: number; rot?: number }[] {
  return [{ x: it.x, y: it.y, rot: it.rot }, ...(it.moves ?? [])];
}

/** i번째 무빙 자리에 놓인 모습 (i = 0이 첫 번째 옮긴 자리) */
export function stepItem(it: PlanItem, i: number): PlanItem {
  const m = it.moves![i];
  const prev = stepsOf(it)[i];
  return { ...it, moves: undefined, x: m.x, y: m.y, rot: m.rot ?? prev.rot, label: it.label };
}

type BendStep = { x: number; y: number; bend?: number; bendAt?: number };
const clampAt = (t: number | undefined) => Math.max(0.15, Math.min(0.85, t ?? 0.5));

/** 2차 곡선 조절점: 곡선이 t=bendAt에서 손잡이 자리(a→b의 bendAt 지점 + 왼쪽 법선 × bend)를 지난다 */
function bendCtrl(a: { x: number; y: number }, b: BendStep): [number, number] {
  const t = clampAt(b.bendAt);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const bend = b.bend ?? 0;
  const px = a.x + (b.x - a.x) * t + nx * bend;
  const py = a.y + (b.y - a.y) * t + ny * bend;
  const u = 1 - t;
  return [(px - u * u * a.x - t * t * b.x) / (2 * u * t), (py - u * u * a.y - t * t * b.y) / (2 * u * t)];
}
function quad(a: { x: number; y: number }, c: [number, number], b: { x: number; y: number }, t: number): [number, number] {
  const u = 1 - t;
  return [u * u * a.x + 2 * u * t * c[0] + t * t * b.x, u * u * a.y + 2 * u * t * c[1] + t * t * b.y];
}

/** i번째 무빙 구간(앞 자리 → moves[i])의 휨 손잡이 자리와, 끌 때 쓰는 기준 (a, 방향 ux·uy, 법선 nx·ny, 길이) */
export function bendHandle(it: PlanItem, i: number) {
  const steps = stepsOf(it);
  const a = steps[i];
  const b = steps[i + 1] as BendStep;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const nx = -uy;
  const ny = ux;
  const t = clampAt(b.bendAt);
  const bend = b.bend ?? 0;
  return { x: a.x + ux * len * t + nx * bend, y: a.y + uy * len * t + ny * bend, ax: a.x, ay: a.y, ux, uy, nx, ny, len };
}

/** 무빙 점선 (자리마다 화살표). 휜 구간은 부드러운 곡선 */
export function movePathPrims(it: PlanItem): Prim[] {
  const steps = stepsOf(it);
  if (steps.length < 2) return [];
  const color = itemColor(it);
  const out: Prim[] = [];
  const gap = (it.kind === "camera" ? 16 : it.kind === "rect" ? 0 : 12) * (it.size ?? 1);
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1];
    const b = steps[i];
    const bend = (b as BendStep).bend ?? 0;
    const c = bendCtrl(a, b as BendStep);
    // 곡선을 잘게 나눠 길이를 재고, 양 끝에서 gap만큼 비운다
    const N = 48;
    const pts: [number, number][] = [];
    const acc: number[] = [0];
    for (let k = 0; k <= N; k++) {
      pts.push(quad(a, c, b, k / N));
      if (k) acc.push(acc[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    }
    const total = acc[N];
    if (total < gap * 2 + 4) continue;
    const line = pts.filter((_, k) => acc[k] >= gap && acc[k] <= total - gap);
    if (line.length < 2) continue;
    const e = line[line.length - 1];
    const p = line[line.length - 2];
    const ang = (Math.atan2(e[1] - p[1], e[0] - p[0]) * 180) / Math.PI;
    const d = Math.abs(bend) < 0.5 ? `M${f(line[0][0])} ${f(line[0][1])} L${f(e[0])} ${f(e[1])}` : "M" + line.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L");
    out.push({ t: "path", d, stroke: color, width: 1.3, dash: [4, 3] });
    out.push({ t: "path", d: poly([e, rotate(e[0] - 7, e[1] - 3.5, e[0], e[1], ang), rotate(e[0] - 7, e[1] + 3.5, e[0], e[1], ang)]), fill: color });
  }
  return out;
}

/** 흐리게 (지나간 · 옮겨 갈 자리) */
export function fadePrims(prims: Prim[], a: number): Prim[] {
  return prims.map((p) => (p.t === "path" ? { ...p, fillOpacity: (p.fillOpacity ?? 1) * a, strokeOpacity: (p.strokeOpacity ?? 1) * a } : p));
}

/** 무빙까지 모두: 점선 → 옮겨 간 자리(흐리게) → 원래 자리. 마지막 자리는 진하게 */
export function itemAllPrims(it: PlanItem, cameraLabel: (it: PlanItem) => string): Prim[] {
  const n = it.moves?.length ?? 0;
  const out = movePathPrims(it);
  for (let i = 0; i < n; i++) out.push(...fadePrims(itemPrims(stepItem(it, i), cameraLabel), i === n - 1 ? 0.75 : 0.45));
  out.push(...itemPrims(it, cameraLabel));
  return out;
}

export function itemPrims(it: PlanItem, cameraLabel: (it: PlanItem) => string): Prim[] {
  switch (it.kind) {
    case "wall": {
      const x2 = it.x2 ?? it.x;
      const y2 = it.y2 ?? it.y;
      const len = Math.hypot(x2 - it.x, y2 - it.y) || 1;
      const ux = (x2 - it.x) / len;
      const uy = (y2 - it.y) / len;
      const t = 3;
      const nx = -uy * t;
      const ny = ux * t;
      const ax = it.x - ux * t;
      const ay = it.y - uy * t;
      const bx = x2 + ux * t;
      const by = y2 + uy * t;
      return [{ t: "path", d: poly([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]), fill: COLORS.wall }];
    }
    case "rect": {
      const out: Prim[] = [
        it.color
          ? { t: "path", d: poly(rectCorners(it)), fill: it.color, fillOpacity: 0.18, stroke: it.color, width: 0.9 }
          : { t: "path", d: poly(rectCorners(it)), fill: COLORS.furnitureFill, stroke: COLORS.furnitureStroke, width: 0.8 },
      ];
      if (it.label) out.push({ t: "text", x: it.x, y: it.y + 3 * (it.size ?? 1), text: it.label, size: 8 * (it.size ?? 1), color: COLORS.furnitureText, anchor: "middle" });
      return out;
    }
    case "door": {
      const s = it.w ?? 36;
      const r = it.rot ?? 0;
      const [lx, ly] = rotate(it.x + s, it.y, it.x, it.y, r);
      const [ax, ay] = rotate(it.x, it.y + s, it.x, it.y, r);
      return [
        { t: "path", d: `M${f(it.x)} ${f(it.y)} L${f(lx)} ${f(ly)}`, stroke: itemColor(it), width: 1.6 },
        { t: "path", d: `M${f(lx)} ${f(ly)} A${s} ${s} 0 0 1 ${f(ax)} ${f(ay)}`, stroke: itemColor(it), width: 0.7, dash: [2, 2] },
      ];
    }
    case "person": {
      const color = it.color ?? "#d4472b";
      const k = it.size ?? 1;
      const r = it.rot ?? -90;
      const tip = rotate(it.x + 14 * k, it.y, it.x, it.y, r);
      const b1 = rotate(it.x + 8 * k, it.y - 5 * k, it.x, it.y, r);
      const b2 = rotate(it.x + 8 * k, it.y + 5 * k, it.x, it.y, r);
      return [
        { t: "path", d: poly([tip, b1, b2]), fill: color },
        { t: "path", d: circlePath(it.x, it.y, 9.5 * k), fill: color, stroke: "#ffffff", width: 1.2 },
        { t: "text", x: it.x, y: it.y + 3 * k, text: (it.label ?? "").slice(0, 3), size: 7.5 * k, color: "#ffffff", anchor: "middle", bold: true },
      ];
    }
    case "camera": {
      const cc = itemColor(it);
      const k = it.size ?? 1;
      const r = it.rot ?? -90;
      const half = lensToFov(it.lens ?? 35) / 2;
      const a = rotate(it.x + CAMERA_REACH * k, it.y, it.x, it.y, r - half);
      const b = rotate(it.x + CAMERA_REACH * k, it.y, it.x, it.y, r + half);
      const body = ([
        [it.x - 12 * k, it.y - 7.5 * k],
        [it.x + 8 * k, it.y - 7.5 * k],
        [it.x + 8 * k, it.y + 7.5 * k],
        [it.x - 12 * k, it.y + 7.5 * k],
      ] as [number, number][]).map(([x, y]) => rotate(x, y, it.x, it.y, r));
      const lens = ([
        [it.x + 8 * k, it.y - 4 * k],
        [it.x + 14 * k, it.y - 7 * k],
        [it.x + 14 * k, it.y + 7 * k],
        [it.x + 8 * k, it.y + 4 * k],
      ] as [number, number][]).map(([x, y]) => rotate(x, y, it.x, it.y, r));
      return [
        {
          t: "path",
          d: poly([[it.x, it.y], a, b]),
          fill: cc,
          fillOpacity: 0.12,
          stroke: cc,
          strokeOpacity: 0.55,
          width: 0.6,
        },
        { t: "path", d: poly(lens), fill: cc },
        { t: "path", d: poly(body), fill: cc, stroke: "#ffffff", width: 1 },
        camLabel(it, cameraLabel(it), k, r),
      ];
    }
    case "light": {
      const lc = itemColor(it);
      const lf = it.color ?? COLORS.lightFill;
      const k = it.size ?? 1;
      const r = it.rot ?? -90;
      const a = rotate(it.x + 46 * k, it.y, it.x, it.y, r - 24);
      const b = rotate(it.x + 46 * k, it.y, it.x, it.y, r + 24);
      const out: Prim[] = [
        { t: "path", d: poly([[it.x, it.y], a, b]), fill: lf, fillOpacity: 0.35 },
        { t: "path", d: circlePath(it.x, it.y, 6.5 * k), fill: lf, stroke: lc, width: 1.2 },
      ];
      if (it.label) out.push({ t: "text", x: it.x, y: it.y + 17 * k, text: it.label, size: 7 * k, color: it.color ?? "#854f0b", anchor: "middle" });
      return out;
    }
    case "path": {
      const pts = it.points ?? [];
      if (pts.length < 2) return [];
      const color = it.color ?? "#d4472b";
      const end = pts[pts.length - 1];
      let k = pts.length - 2;
      while (k > 0 && Math.hypot(end[0] - pts[k][0], end[1] - pts[k][1]) < 8) k--;
      const prev = pts[k];
      const ang = (Math.atan2(end[1] - prev[1], end[0] - prev[0]) * 180) / Math.PI;
      const h1 = rotate(end[0] - 9, end[1] - 4.5, end[0], end[1], ang);
      const h2 = rotate(end[0] - 9, end[1] + 4.5, end[0], end[1], ang);
      return [
        { t: "path", d: smoothPath(pts), stroke: color, width: 1.6, dash: [5, 4] },
        { t: "path", d: poly([end, h1, h2]), fill: color },
      ];
    }
    case "text":
      return [{ t: "text", x: it.x, y: it.y, text: it.label || "글자", size: 10, color: COLORS.text, anchor: "start" }];
  }
}

/** 플로어 플랜 페이지 위쪽 제목 줄 */
export function planHeaderPrims(scene: Scene, number: string): Prim[] {
  const meta = [scene.time, scene.place, "플로어 플랜"].filter(Boolean).join(" · ");
  return [
    { t: "text", x: M_SIDE, y: M_TOP + 20, text: `S#${number}`, size: 20, color: "#111111", anchor: "start" },
    { t: "text", x: M_SIDE + 62, y: M_TOP + 18, text: scene.location || "장소", size: 12, color: "#111111", anchor: "start", bold: true },
    { t: "text", x: PAGE_W - M_SIDE, y: M_TOP + 18, text: meta, size: 9, color: "#777777", anchor: "end" },
    { t: "path", d: `M${M_SIDE} ${M_TOP + 28} L${PAGE_W - M_SIDE} ${M_TOP + 28}`, stroke: "#111111", width: 1.2 },
  ];
}

export function planLegendPrims(): Prim[] {
  const y = PLAN_BOTTOM + 14;
  const out: Prim[] = [];
  const items: [string, string][] = [
    [COLORS.camera, "카메라"],
    ["#d4472b", "인물 · 동선"],
    [COLORS.light, "조명"],
    [COLORS.furnitureStroke, "가구 · 소품"],
  ];
  let x = M_SIDE;
  for (const [color, label] of items) {
    out.push({ t: "path", d: circlePath(x + 3, y - 3, 3), fill: color });
    out.push({ t: "text", x: x + 10, y, text: label, size: 7.5, color: "#666666", anchor: "start" });
    x += 10 + measureText(label, 7.5) + 14;
  }
  return out;
}
