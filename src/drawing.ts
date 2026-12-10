/**
 * 프레임 안 그리기: 획 모양 계산, 캔버스에 그리기, 지금 고른 도구.
 * 화면과 PDF가 같은 renderStrokes를 쓴다.
 */
import { useSyncExternalStore } from "react";
import { getStroke } from "perfect-freehand";
import type { LineStyle, Stroke, StrokeTool, SymbolKind } from "./model";

/** 획 좌표에서 프레임 폭에 해당하는 값 */
export const DRAW_UNIT = 1000;

type ToolSpec = {
  label: string;
  /** 굵기 슬라이더 범위와 처음 값 */
  min: number;
  max: number;
  def: number;
  thinning: number;
  smoothing: number;
  streamline: number;
  opacity: number;
  /** 끝을 가늘게 */
  taper: boolean;
};

export const TOOLS: Record<StrokeTool, ToolSpec> = {
  pencil: { label: "연필", min: 1, max: 14, def: 3.6, thinning: 0.6, smoothing: 0.5, streamline: 0.35, opacity: 0.9, taper: true },
  // 굵은 펜: 마커처럼 넓적하지만 불투명해서 겹쳐 칠해도 진해지지 않는다 (명암 덩어리 칠하기)
  pen: { label: "굵은 펜", min: 4, max: 70, def: 16, thinning: 0, smoothing: 0.7, streamline: 0.55, opacity: 1, taper: false },
  marker: { label: "마커", min: 6, max: 90, def: 26, thinning: 0, smoothing: 0.7, streamline: 0.55, opacity: 0.32, taper: false },
  eraser: { label: "지우개", min: 6, max: 120, def: 30, thinning: 0, smoothing: 0.5, streamline: 0.4, opacity: 1, taper: false },
};

/** 기본 팔레트 */
export const DRAW_COLORS = [
  "#1d1d1f",
  "#4a4a4e",
  "#8a8a8e",
  "#c7c7cc",
  "#ffffff",
  "#d4472b",
  "#e8902a",
  "#f2c94c",
  "#3a9a5b",
  "#2f6fde",
  "#7a5bd6",
  "#8a5a3c",
];

// ---------- 획 모양 ----------

const pathCache = new WeakMap<Stroke, Path2D>();

function outline(s: Stroke): number[][] {
  const spec = TOOLS[s.tool];
  const pts: number[][] = [];
  for (let i = 0; i + 2 < s.pts.length; i += 3) pts.push([s.pts[i], s.pts[i + 1], s.pts[i + 2]]);
  return getStroke(pts, {
    size: s.size,
    thinning: spec.thinning,
    smoothing: spec.smoothing,
    streamline: spec.streamline,
    simulatePressure: !!s.sim,
    start: { taper: spec.taper ? s.size * 2 : 0, cap: true },
    end: { taper: spec.taper ? s.size * 2 : 0, cap: true },
    last: true,
  });
}

/** perfect-freehand가 준 외곽 점들을 부드러운 SVG 경로로 바꾼다. */
export function outlineToSvg(points: number[][]): string {
  const n = points.length;
  if (n < 2) return "";
  const avg = (a: number, b: number) => ((a + b) / 2).toFixed(2);
  let d = `M${points[0][0].toFixed(2)},${points[0][1].toFixed(2)} Q`;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % n];
    d += `${x0.toFixed(2)},${y0.toFixed(2)} ${avg(x0, x1)},${avg(y0, y1)} `;
  }
  return d + "Z";
}

export function strokePath(s: Stroke): Path2D {
  let p = pathCache.get(s);
  if (!p) {
    p = new Path2D(outlineToSvg(outline(s)));
    pathCache.set(s, p);
  }
  return p;
}

/**
 * 획들을 그린다. ctx는 pt 단위로 맞춰져 있어야 하고, (0,0)~(fw,fh)가 프레임이다.
 * 지우개는 이 캔버스의 그림만 지우므로, 이미지와는 다른 캔버스에 그려야 한다.
 */
export function renderStrokes(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], fw: number, fh: number, live?: Stroke | null) {
  ctx.save();
  ctx.translate(fw / 2, fh / 2);
  const k = fw / DRAW_UNIT;
  ctx.scale(k, k);
  const all = live ? [...strokes, live] : strokes;
  for (const s of all) {
    const spec = TOOLS[s.tool];
    ctx.globalCompositeOperation = s.tool === "eraser" ? "destination-out" : "source-over";
    ctx.globalAlpha = spec.opacity;
    ctx.fillStyle = s.tool === "eraser" ? "#000" : s.color;
    // 그리는 중인 획은 매번 새로 계산한다
    ctx.fill(s === live ? new Path2D(outlineToSvg(outline(s))) : strokePath(s));
  }
  ctx.restore();
}

/** 프레임 안 위치(pt) → 획 좌표 */
export function toDrawPoint(x: number, y: number, fw: number, fh: number): [number, number] {
  const k = DRAW_UNIT / fw;
  return [Math.round((x - fw / 2) * k * 10) / 10, Math.round((y - fh / 2) * k * 10) / 10];
}

// ---------- 지금 고른 도구 (앱 전체에서 하나) ----------

/** 왼쪽 도구창의 도구 */
export type Mode = "select" | "pen" | "eraser" | "frame" | "text" | "symbol";
export type PenKind = "pencil" | "pen" | "marker";
export const PEN_KINDS: PenKind[] = ["pencil", "pen", "marker"];

export type DrawTool = {
  mode: Mode;
  /** 펜 도구의 종류 (펜 버튼을 꾹 누르면 고른다) */
  pen: PenKind;
  /** 기호 도구로 놓을 기호 */
  symbol: SymbolKind;
  /** 새 프레임의 선 종류 */
  frameLine: LineStyle;
  color: string;
  /** 도구마다 따로 기억하는 굵기 */
  sizes: Record<StrokeTool, number>;
  /** 펜슬 두 번 두드리기로 돌아갈 도구 */
  prevMode: Mode;
  /** 직접 고른 색 (최근 것부터) */
  recent: string[];
  /** 스포이드로 색을 집는 중 */
  picking: boolean;
};

const KEY = "conti.drawtool.v3";
const defaults = (): DrawTool => ({
  mode: "frame",
  pen: "pencil",
  symbol: "arrow",
  frameLine: "solid",
  color: DRAW_COLORS[0],
  sizes: { pencil: TOOLS.pencil.def, pen: TOOLS.pen.def, marker: TOOLS.marker.def, eraser: TOOLS.eraser.def },
  prevMode: "pen",
  recent: [],
  picking: false,
});
let tool: DrawTool = (() => {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem("conti.drawtool.v2");
    if (raw) {
      const d = defaults();
      const v = JSON.parse(raw);
      const sizes = { ...d.sizes, ...(v.sizes ?? {}) };
      // 도구 굵기 범위가 바뀌었으면 처음 값으로
      for (const k of Object.keys(TOOLS) as StrokeTool[]) if (!(sizes[k] >= TOOLS[k].min && sizes[k] <= TOOLS[k].max)) sizes[k] = TOOLS[k].def;
      const pen = PEN_KINDS.includes(v.pen) ? v.pen : PEN_KINDS.includes(v.tool) ? v.tool : d.pen;
      return { ...d, ...v, pen, sizes, mode: d.mode, picking: false };
    }
  } catch {
    /* 무시 */
  }
  return defaults();
})();
const listeners = new Set<() => void>();

export function getDrawTool(): DrawTool {
  return tool;
}

export function setDrawTool(patch: Partial<DrawTool>) {
  const next = { ...tool, ...patch };
  // 도구가 바뀌면 직전 도구를 기억해 둔다 (펜슬 두 번 두드리기용)
  if (patch.mode && patch.mode !== tool.mode && !patch.prevMode) next.prevMode = tool.mode;
  tool = next;
  try {
    const { picking: _p, mode: _m, ...save } = tool;
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* 무시 */
  }
  listeners.forEach((l) => l());
}

export function useDrawTool(): DrawTool {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => tool,
  );
}

/** 지금 그리는 획의 종류 (지우개 또는 펜 종류) */
export function strokeTool(): StrokeTool {
  return tool.mode === "eraser" ? "eraser" : tool.pen;
}

export function currentStrokeSize(): number {
  return tool.sizes[strokeTool()];
}

/** 색을 고른다. 팔레트에 없는 색이면 최근 색에 넣는다. 지우개였으면 펜으로 돌아간다. */
export function chooseColor(color: string) {
  const c = color.toLowerCase();
  const recent = DRAW_COLORS.includes(c) ? tool.recent : [c, ...tool.recent.filter((x) => x !== c)].slice(0, 8);
  setDrawTool({ color: c, recent, picking: false, ...(tool.mode === "eraser" ? { mode: "pen" } : {}) });
}

/**
 * 애플 펜슬 두 번 두드리기.
 * 기본(아이패드 설정 '현재 도구와 지우개 간 전환'): 지우개 ↔ 직전 도구
 * '현재 도구와 마지막 사용 도구 간 전환'으로 설정했으면 직전 도구와 맞바꾼다.
 */
export function pencilDoubleTap(action: string) {
  if (action === "ignore") return;
  if (action === "switchPrevious") {
    setDrawTool({ mode: tool.prevMode, prevMode: tool.mode });
    return;
  }
  if (action === "showColorPalette") {
    window.dispatchEvent(new CustomEvent("conti-open-palette"));
    return;
  }
  if (tool.mode === "eraser") setDrawTool({ mode: tool.prevMode === "eraser" ? "pen" : tool.prevMode, prevMode: "eraser" });
  else setDrawTool({ mode: "eraser", prevMode: tool.mode });
}

// ---------- 좌표 바꾸기 ----------

/**
 * 획 좌표는 '상자 폭 = 1000' 단위이고 원점은 상자 한가운데다 (프레임이면 프레임, 페이지 그림이면 페이지 전체).
 * 한 상자의 획을 다른 상자 좌표로 옮긴다 (페이지에서 그린 획을 프레임에 붙일 때 등).
 */
export function convertStroke(s: Stroke, from: { x: number; y: number; w: number; h: number }, to: { x: number; y: number; w: number; h: number }): Stroke {
  const kf = from.w / DRAW_UNIT;
  const kt = DRAW_UNIT / to.w;
  const fcx = from.x + from.w / 2;
  const fcy = from.y + from.h / 2;
  const tcx = to.x + to.w / 2;
  const tcy = to.y + to.h / 2;
  const pts = s.pts.slice();
  for (let i = 0; i + 2 < pts.length; i += 3) {
    pts[i] = Math.round((fcx + s.pts[i] * kf - tcx) * kt * 10) / 10;
    pts[i + 1] = Math.round((fcy + s.pts[i + 1] * kf - tcy) * kt * 10) / 10;
  }
  return { ...s, pts, size: s.size * kf * kt };
}

/** 획이 차지하는 영역 (상자 좌표 → pt) */
export function strokeBounds(s: Stroke, box: { x: number; y: number; w: number; h: number }) {
  const k = box.w / DRAW_UNIT;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i + 2 < s.pts.length; i += 3) {
    const x = cx + s.pts[i] * k;
    const y = cy + s.pts[i + 1] * k;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const r = (s.size * k) / 2;
  return { x: x0 - r, y: y0 - r, w: x1 - x0 + r * 2, h: y1 - y0 + r * 2 };
}

// ---------- 스포이드 ----------

const toHex = (n: number) => n.toString(16).padStart(2, "0");

/**
 * 프레임 안 한 점의 색을 읽는다 (이미지 + 그린 그림을 PDF와 같은 방식으로 겹쳐서).
 * x, y는 프레임 안 위치(pt).
 */
export async function sampleFrameColor(
  strokes: readonly Stroke[],
  image: { url: string; place: { x: number; y: number; w: number; h: number } } | null,
  fw: number,
  fh: number,
  x: number,
  y: number,
): Promise<string> {
  const S = 4; // 확대해서 읽어야 가는 선도 집힌다
  const make = () => {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.setTransform(S, 0, 0, S, -x * S, -y * S);
    return { c, ctx };
  };
  const base = make();
  base.ctx.fillStyle = "#ffffff";
  base.ctx.fillRect(0, 0, fw, fh);
  if (image) {
    const img = new Image();
    img.src = image.url;
    await img.decode().catch(() => {});
    base.ctx.drawImage(img, image.place.x, image.place.y, image.place.w, image.place.h);
  }
  if (strokes.length) {
    const layer = make();
    renderStrokes(layer.ctx, strokes, fw, fh);
    base.ctx.setTransform(1, 0, 0, 1, 0, 0);
    base.ctx.drawImage(layer.c, 0, 0);
  }
  const [r, g, b] = base.ctx.getImageData(0, 0, 1, 1).data;
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
