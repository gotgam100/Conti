/**
 * A4 페이지 배치. 화면과 PDF가 이 계산 하나를 같이 쓴다. 단위는 pt.
 */
import { cutLabel, type AppSettings } from "./settings";
import { newCut, newPage, newScene, emptyShot, type Cut, type DescBox, type Project, type Scene } from "./model";

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
export const M_TOP = 34;
export const M_SIDE = 34;
export const M_BOTTOM = 40;
export const CONTENT_W = PAGE_W - M_SIDE * 2;

export const HEADER_H = 50;
export const HEADER_GAP = 18;
/** 프레임 위 컷 번호·샷 줄 높이 */
export const LABEL_H = 15;
export const ROW_GAP = 14;
/** 프레임과 글 칸 사이 */
export const GUTTER = 14;
/** 글 칸이 옆에 남으려면 필요한 최소 폭. 이보다 좁아지면 프레임이 전체 폭이 된다. */
export const MIN_TEXT_W = 110;
export const MIN_FRAME_W = 110;
/** 전체 폭 프레임 아래 글 칸까지 */
export const FULL_TEXT_GAP = 8;
export const FOOTER_Y = PAGE_H - 22;

export const MAX_SIDE_W = CONTENT_W - GUTTER - MIN_TEXT_W;

/** 헤더 칸 폭: 번호 | 시간 | 장소 | 가운데 | 컷 수 */
export const HEADER_COLS = { num: 64, time: 22, place: 22, cut: 48 };
export const HEADER_TOP_ROW = 22;

export const FONT = "Pretendard";

export function lineHeight(size: number): number {
  return Math.round(size * 1.62 * 100) / 100;
}

export function frameH(cut: Cut): number {
  return cut.width / cut.ratio;
}

export type Rect = { x: number; y: number; w: number; h: number };

export function frameRect(cut: Cut): Rect {
  return { x: cut.x, y: cut.y, w: cut.width, h: cut.width / cut.ratio };
}

export function contains(outer: Rect, inner: Rect, tol = 0.5): boolean {
  return inner.x >= outer.x - tol && inner.y >= outer.y - tol && inner.x + inner.w <= outer.x + outer.w + tol && inner.y + inner.h <= outer.y + outer.h + tol;
}

export function hitRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// ---------- 글 줄바꿈 (캔버스로 실제 글꼴 폭을 잰다) ----------

let ctx: CanvasRenderingContext2D | null = null;
function measureCtx(): CanvasRenderingContext2D {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d")!;
  return ctx;
}

const CJK = "\\u1100-\\u11FF\\u3130-\\u318F\\uAC00-\\uD7AF\\u3040-\\u30FF\\u4E00-\\u9FFF";
const TOKEN = new RegExp(`[${CJK}]|[^\\s${CJK}]+|\\s+`, "g");
/** 줄 첫머리에 오면 안 되는 문장부호: 앞 글자에 붙인다. */
const CLOSING = /^[.,!?;:)\]}'"’”…~·」』>%]+$/;

const wrapCache = new Map<string, string[]>();

export function measureText(text: string, size: number, weight = 400): number {
  const c = measureCtx();
  c.font = `${weight} ${size}px ${FONT}`;
  return c.measureText(text).width;
}

export function wrapText(text: string, width: number, size: number, weight = 400): string[] {
  const key = `${size}|${weight}|${width.toFixed(2)}|${text}`;
  const hit = wrapCache.get(key);
  if (hit) return hit;
  const c = measureCtx();
  c.font = `${weight} ${size}px ${FONT}`;
  const w = (s: string) => c.measureText(s).width;
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const raw = para.match(TOKEN) ?? [];
    const tokens: string[] = [];
    for (const t of raw) {
      if (CLOSING.test(t) && tokens.length && !/^\s+$/.test(tokens[tokens.length - 1])) tokens[tokens.length - 1] += t;
      else tokens.push(t);
    }
    let line = "";
    for (const t of tokens) {
      if (/^\s+$/.test(t)) {
        if (line) line += t;
        continue;
      }
      if (w(line + t) <= width) {
        line += t;
        continue;
      }
      if (line.trim()) {
        out.push(line.trimEnd());
        line = "";
      }
      if (w(t) <= width) {
        line = t;
        continue;
      }
      // 한 낱말이 줄보다 길면 글자 단위로 자른다.
      for (const ch of t) {
        if (w(line + ch) > width && line) {
          out.push(line);
          line = ch;
        } else line += ch;
      }
    }
    out.push(line.trimEnd());
  }
  if (wrapCache.size > 4000) wrapCache.clear();
  wrapCache.set(key, out);
  return out;
}

export function clearWrapCache(): void {
  wrapCache.clear();
}

// ---------- 설명창 ----------

export const DESC_PAD = 5;

/** 새 설명창 자리: 프레임이 왼쪽에 있으면 오른쪽에, 오른쪽에 있으면 왼쪽에. 양쪽이 좁으면 아래에 */
export function defaultDesc(cut: Cut): DescBox {
  const r = frameRect(cut);
  const left = M_SIDE;
  const right = PAGE_W - M_SIDE;
  const roomR = right - (r.x + r.w) - GUTTER;
  const roomL = r.x - left - GUTTER;
  const preferRight = r.x + r.w / 2 <= PAGE_W / 2;
  if (preferRight ? roomR >= MIN_TEXT_W : roomL < MIN_TEXT_W && roomR >= MIN_TEXT_W) return { dx: r.w + GUTTER, dy: 0, w: roomR, h: r.h, attach: "right" };
  if (roomL >= MIN_TEXT_W) return { dx: -GUTTER - roomL, dy: 0, w: roomL, h: r.h, attach: "left" };
  return { dx: 0, dy: r.h + FULL_TEXT_GAP, w: Math.max(MIN_TEXT_W, r.w), h: 44 };
}

/** 글상자의 줄과 높이: 글이 길면 아래로 늘어난다 */
export function boxLayout(x: number, y: number, w: number, h: number, text: string, size: number): Rect & { lines: string[] } {
  const lines = wrapText(text, Math.max(10, w - DESC_PAD * 2), size);
  const textH = Math.max(1, lines.length) * lineHeight(size) + DESC_PAD * 2;
  return { x, y, w, h: Math.max(h, textH), lines };
}

/** 설명창의 실제 자리와 줄. 글이 길면 아래로 늘어난다 */
export function descLayout(cut: Cut, textSize: number): (Rect & { lines: string[] }) | null {
  if (!cut.desc || !cut.confirmed) return null;
  const d = cut.desc;
  const lines = wrapText(cut.text, Math.max(10, d.w - DESC_PAD * 2), textSize);
  const textH = Math.max(1, lines.length) * lineHeight(textSize) + DESC_PAD * 2;
  if (d.attach) {
    // 프레임 옆에 붙은 설명창: 위쪽을 맞추고 프레임 높이를 따른다 (글이 더 길면 아래로 늘어남)
    const r = frameRect(cut);
    const x = d.attach === "right" ? r.x + r.w + GUTTER : r.x - GUTTER - d.w;
    return { x, y: r.y, w: d.w, h: Math.max(r.h, textH), lines };
  }
  return { x: cut.x + d.dx, y: cut.y + d.dy, w: d.w, h: Math.max(d.h, textH), lines };
}

/** 설명창을 옮기다 프레임 옆 가까이 오면 달라붙는다 */
export const DESC_SNAP = 12;
export function descSnap(cut: Cut, x: number, y: number, w: number): "left" | "right" | undefined {
  const r = frameRect(cut);
  if (Math.abs(y - r.y) > DESC_SNAP * 2) return undefined;
  if (Math.abs(x - (r.x + r.w + GUTTER)) < DESC_SNAP) return "right";
  if (Math.abs(x + w - (r.x - GUTTER)) < DESC_SNAP) return "left";
  return undefined;
}

// ---------- 컷 번호 ----------

/** 확정된 컷을 읽는 순서(페이지 → 위에서 아래 → 같은 줄이면 왼쪽부터)로 */
export function confirmedCuts(scene: Scene): Cut[] {
  const list = scene.cuts.filter((c) => c.confirmed).slice();
  list.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const out: Cut[] = [];
  let i = 0;
  while (i < list.length) {
    // 윗변이 앞 프레임 높이의 절반 안이면 같은 줄로 본다
    const first = list[i];
    const limit = first.y + frameH(first) * 0.5;
    const row: Cut[] = [];
    while (i < list.length && list[i].page === first.page && list[i].y < limit) row.push(list[i++]);
    row.sort((a, b) => a.x - b.x);
    out.push(...row);
  }
  return out;
}

/** 컷 id → 표시할 번호 글자 */
export function cutLabels(project: Project, s: AppSettings): Map<string, string> {
  const map = new Map<string, string>();
  let running = 0;
  for (const scene of project.scenes) {
    confirmedCuts(scene).forEach((c, i) => {
      running += 1;
      map.set(c.id, cutLabel(s.cutNumberStyle, s.cutNumberPerScene ? i + 1 : running));
    });
  }
  return map;
}

// ---------- 페이지 목록 ----------

export type PageLayout = {
  key: string;
  kind: "board" | "plan";
  scene: Scene;
  sceneIndex: number;
  sceneNumber: string;
  /** 이 씬의 몇 번째 페이지인지 */
  part: number;
  isSceneLast: boolean;
};

export const BODY_TOP = M_TOP + HEADER_H + HEADER_GAP;
export const BODY_BOTTOM = PAGE_H - M_BOTTOM;

export function paginate(project: Project, _s: AppSettings, includePlans: "none" | "after-scene" | "end" = "none"): PageLayout[] {
  const pages: PageLayout[] = [];
  const planPages: PageLayout[] = [];
  project.scenes.forEach((scene, si) => {
    const num = scene.numberOverride.trim() || String(si + 1);
    scene.pages.forEach((pg, part) =>
      pages.push({ key: pg.id, kind: "board", scene, sceneIndex: si, sceneNumber: num, part, isSceneLast: part === scene.pages.length - 1 }),
    );
    const plan: PageLayout = { key: `plan-${scene.id}`, kind: "plan", scene, sceneIndex: si, sceneNumber: num, part: 0, isSceneLast: true };
    if (includePlans === "after-scene" && scene.plan.length) pages.push(plan);
    if (includePlans === "end" && scene.plan.length) planPages.push(plan);
  });
  return [...pages, ...planPages];
}

/** 새 프레임을 놓을 빈자리: 씬 마지막 페이지의 맨 아래 프레임 밑. 자리가 없으면 페이지를 하나 늘린다 */
export function nextFrameSpot(scene: Scene, h: number): { page: number; x: number; y: number; newPage: boolean } {
  const last = scene.pages.length - 1;
  const top = last === 0 ? BODY_TOP : M_TOP;
  let bottom = top;
  for (const c of scene.cuts) {
    if (c.page !== last) continue;
    const d = descLayout(c, 9.5);
    bottom = Math.max(bottom, c.y + frameH(c) + ROW_GAP, d ? d.y + d.h + ROW_GAP : 0);
  }
  const y = bottom + LABEL_H;
  if (y + h <= BODY_BOTTOM) return { page: last, x: M_SIDE, y, newPage: false };
  return { page: last + 1, x: M_SIDE, y: M_TOP + LABEL_H, newPage: true };
}

// ---------- 예전 파일 바꾸기 (컷이 줄지어 놓이던 방식 → 페이지 위 프레임 + 설명창) ----------

const MAX_SIDE_OLD = CONTENT_W - GUTTER - MIN_TEXT_W;

export function legacyScene(old: any, textSize: number): Scene {
  const scene: Scene = { ...newScene(), ...old, pages: [newPage()], cuts: [], plan: old.plan ?? [] };
  const lh = lineHeight(textSize);
  let page = 0;
  let y = BODY_TOP;
  let first = true;
  for (const oc of old.cuts ?? []) {
    const full = oc.width > MAX_SIDE_OLD + 0.5;
    const w = full ? CONTENT_W : Math.max(MIN_FRAME_W, oc.width);
    const h = w / oc.ratio;
    const fx = full ? 0 : Math.max(0, Math.min(1, oc.framePos ?? 0)) * Math.max(0, CONTENT_W - w);
    const fy = Math.max(0, oc.frameY ?? 0);
    const fb = LABEL_H + fy + h;
    const right = CONTENT_W - fx - w - GUTTER;
    const left = fx - GUTTER;
    const side = full ? null : right >= MIN_TEXT_W - 0.5 && right >= left - 0.5 ? "right" : left >= MIN_TEXT_W - 0.5 ? "left" : null;
    const textW = side === "right" ? right : side === "left" ? left : CONTENT_W;
    const textX = side === "right" ? fx + w + GUTTER : 0;
    const textY = side ? LABEL_H - 1 : fb + FULL_TEXT_GAP;
    const textH = Math.max(1, wrapText(oc.text ?? "", textW, textSize).length) * lh;
    const height = side ? Math.max(fb, LABEL_H + textH - 1) : fb + FULL_TEXT_GAP + textH;
    if (!first && y + height > BODY_BOTTOM) {
      page += 1;
      scene.pages.push(newPage());
      y = M_TOP;
    }
    first = false;
    const cut: Cut = {
      ...newCut(w, oc.ratio, { page, x: M_SIDE + fx, y: y + fy + LABEL_H }),
      id: oc.id,
      confirmed: true,
      shot: { ...emptyShot(), ...(oc.shot ?? {}) },
      text: oc.text ?? "",
      image: oc.image ?? null,
      strokes: oc.strokes ?? [],
    };
    cut.desc = { dx: textX - fx, dy: textY - fy - LABEL_H, w: textW, h: side ? h : textH, ...(side ? { attach: textX > fx ? ("right" as const) : ("left" as const) } : {}) };
    scene.cuts.push(cut);
    // 지난번의 '변하는 프레임(A → B)'은 프레임 안 프레임으로
    const cam = oc.camera;
    if (cam?.from && cam?.to) {
      for (const [r, line] of [[cam.from, "dashed"], [cam.to, "solid"]] as const) {
        if (r.s > 0.98) continue;
        scene.cuts.push({ ...newCut(w * r.s, oc.ratio, { page, x: cut.x + r.x * w, y: cut.y + r.y * h }), line });
      }
    }
    y += height + ROW_GAP + (full ? 4 : 0);
  }
  return scene;
}

/** 헤더 가운데 아래 칸의 줄 요약(최대 2줄). */
export function summaryLines(summary: string, width: number): string[] {
  const lines = wrapText(summary, width - 12, 8);
  if (lines.length <= 2) return lines;
  const two = lines.slice(0, 2);
  two[1] = two[1].replace(/.?$/, "…");
  return two;
}

export function headerMidW(): number {
  return CONTENT_W - HEADER_COLS.num - HEADER_COLS.time - HEADER_COLS.place - HEADER_COLS.cut;
}
