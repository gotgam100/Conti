/**
 * 페이지 위에서 누르고 끄는 동작을 도구에 따라 나눈다.
 * 마우스 · 펜 태블릿(포인터 이벤트)과 아이패드 애플 펜슬(터치 이벤트)이 같은 길을 쓴다.
 */
import { M_SIDE, PAGE_H, PAGE_W, contains, frameRect, hitRect, lineHeight, type Rect } from "../layout";
import { newCut, ratioLabel, uid, type Cut, type Scene, type Stroke, type Sym, type TextItem } from "../model";
import { focusWhenReady, primeKeyboard } from "../keyboard";
import { chooseColor, convertStroke, getDrawTool, sampleFrameColor, strokeBounds, strokeTool, toDrawPoint } from "../drawing";
import { isLineSymbol, symbolBounds } from "../symbols";
import { addFrame, addSymbol, addText, selectOnly, beginGesture, draftCut, draftScene, endGesture, getState, images, update, updateLive } from "../store";
import { getSettings } from "../settings";
import { imagePlacement } from "../imageAssets";
import { setLive } from "./live";

export type Gesture = { move(clientX: number, clientY: number, pressure: number): void; end(): void };

/** 획 굵기: 예전 프레임(폭 약 262pt) 기준으로 맞춰 둔 값 → 페이지 단위 */
const SIZE_K = 262 / PAGE_W;
export const PAGE_BOX: Rect = { x: 0, y: 0, w: PAGE_W, h: PAGE_H };

export function sceneOf(sceneId: string): Scene | undefined {
  return getState().project.scenes.find((s) => s.id === sceneId);
}

export function pageEl(sceneId: string, part: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.page[data-scene-id='${sceneId}'][data-part='${part}']`);
}

export function toPage(el: HTMLElement, clientX: number, clientY: number) {
  const r = el.getBoundingClientRect();
  const k = r.width / PAGE_W;
  return { x: (clientX - r.left) / k, y: (clientY - r.top) / k, k };
}

/** 화면 위치 아래의 페이지 */
export function pageUnder(clientX: number, clientY: number): { el: HTMLElement; sceneId: string; part: number } | null {
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const p = (el as HTMLElement).closest?.<HTMLElement>(".page[data-scene-id]");
    if (p) return { el: p, sceneId: p.dataset.sceneId!, part: Number(p.dataset.part) };
  }
  return null;
}

/** 누른 곳의 프레임. inner = 가장 작은(안쪽) 프레임, outer = 가장 바깥 프레임 */
export function frameAt(scene: Scene, part: number, x: number, y: number, prefer: "inner" | "outer" = "inner"): Cut | null {
  let best: Cut | null = null;
  let bestA = prefer === "inner" ? Infinity : -Infinity;
  for (const c of scene.cuts) {
    if (c.page !== part) continue;
    const r = frameRect(c);
    if (!hitRect(r, x, y)) continue;
    const a = r.w * r.h;
    if (prefer === "inner" ? a <= bestA : a > bestA) {
      best = c;
      bestA = a;
    }
  }
  return best;
}

function distToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - x1 - dx * t, py - y1 - dy * t);
}

export function symbolAt(scene: Scene, part: number, x: number, y: number): Sym | null {
  const list = scene.pages[part]?.symbols ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (s.kind === "arrow" || s.kind === "follow") {
      if (distToSeg(x, y, s.x1, s.y1, s.x2, s.y2) < 7) return s;
    } else if (hitRect(symbolBounds(s), x, y)) return s;
  }
  return null;
}

/** 자주 쓰는 화면비(설정) 근처면 달라붙는다 */
export function snapRatio(r: number): { value: number; snapped: boolean } {
  for (const s of getSettings().snapRatios) if (Math.abs(r - s) / s < 0.03) return { value: s, snapped: true };
  return { value: Math.round(r * 100) / 100, snapped: false };
}

export function selectAt(sceneId: string, part: number, x: number, y: number) {
  const scene = sceneOf(sceneId);
  if (!scene) return;
  const sym = symbolAt(scene, part, x, y);
  if (sym) return selectOnly("sym", sym.id, sceneId);
  const c = frameAt(scene, part, x, y);
  if (c) return selectOnly("cut", c.id, sceneId);
  selectOnly(null, null);
}

/**
 * 고른 것의 몸통을 누르면 옮기기 (프레임 · 기호). 고른 게 아니면 null.
 * 손가락(아이패드)과 마우스는 어느 도구에서나 이렇게 옮긴다. 펜슬은 도구대로 그린다.
 */
export function grabSelected(sceneId: string, part: number, clientX: number, clientY: number): Gesture | null {
  const el = pageEl(sceneId, part);
  const scene = sceneOf(sceneId);
  if (!el || !scene) return null;
  const p = toPage(el, clientX, clientY);
  const st = getState();
  const sym = symbolAt(scene, part, p.x, p.y);
  if (sym) return st.selectedSymId === sym.id ? moveSymbol(sceneId, sym, clientX, clientY) : null;
  const c = frameAt(scene, part, p.x, p.y);
  if (c && st.selectedCutId === c.id && st.adjustCutId !== c.id) return moveFrame(sceneId, c.id, clientX, clientY);
  return null;
}

/**
 * 페이지 위에서 누르기 시작. 도구에 맞는 동작을 돌려준다 (없으면 null).
 * stylus = 펜슬 · 펜 태블릿처럼 필압이 있는 입력, pencil = 아이패드 애플 펜슬
 */
export function startAction(sceneId: string, part: number, clientX: number, clientY: number, pressure: number, stylus: boolean, pencil = false): Gesture | null | undefined {
  const el = pageEl(sceneId, part);
  const scene = sceneOf(sceneId);
  if (!el || !scene) return null;
  const p0 = toPage(el, clientX, clientY);
  const t = getDrawTool();

  if (t.picking) {
    void pickColor(scene, part, p0.x, p0.y);
    return null;
  }

  // 마우스: 프레임 · 글상자 · 기호 도구에서도 고른 것을 누르면 옮긴다 (그리기 도구는 그 위에 그린다)
  if (!pencil && (t.mode === "frame" || t.mode === "text" || t.mode === "symbol")) {
    const g = grabSelected(sceneId, part, clientX, clientY);
    if (g) return g;
  }

  switch (t.mode) {
    case "select":
      return selectGesture(scene, part, p0.x, p0.y, clientX, clientY);
    case "pen":
    case "eraser":
      return strokeGesture(scene, part, el, p0.x, p0.y, pressure, stylus);
    case "frame":
      return frameGesture(scene, part, el, p0.x, p0.y);
    case "symbol":
      return symbolGesture(scene, part, el, p0.x, p0.y);
    case "text":
      return textGesture(scene, part, el, p0.x, p0.y);
  }
}

// ---------- 글상자 만들기 (누르면 그 자리에, 끌면 그 폭으로) ----------

function textGesture(scene: Scene, part: number, el: HTMLElement, x0: number, y0: number): Gesture {
  let w = 0;
  return {
    move(cx) {
      const p = toPage(el, cx, 0);
      w = Math.abs(p.x - x0);
      if (w >= 20) setLive({ sceneId: scene.id, part, rect: { x: Math.min(x0, p.x), y: y0, w, h: lineHeight(getSettings().textSize) + 10, ratio: "글상자", width: `${Math.round(w)}pt`, fav: false } });
    },
    end() {
      setLive(null);
      const s = getSettings().textSize;
      const width = w >= 40 ? w : 170;
      const item: TextItem = { id: uid("t"), x: Math.round(x0 * 10) / 10, y: Math.round((y0 - lineHeight(s) / 2 - 5) * 10) / 10, w: Math.round(width), h: 0, text: "", size: s };
      // 누른 순간에 키보드를 깨워 두고, 글상자가 그려지면 그리로 옮긴다 (아이패드)
      primeKeyboard();
      addText(scene.id, part, item);
      focusWhenReady(() => document.querySelector<HTMLElement>(`.text-box[data-text-id='${item.id}'] textarea`));
    },
  };
}

// ---------- 고르기 · 옮기기 ----------

function selectGesture(scene: Scene, part: number, x: number, y: number, cx0: number, cy0: number): Gesture | null {
  const st = getState();
  // 이미지 위치 조정 중이면 이미지를 끈다
  const adj = st.adjustCutId ? scene.cuts.find((c) => c.id === st.adjustCutId) : null;
  if (adj && hitRect(frameRect(adj), x, y)) return panImage(adj, cx0, cy0);

  selectAt(scene.id, part, x, y);
  const sym = symbolAt(scene, part, x, y);
  if (sym) return moveSymbol(scene.id, sym, cx0, cy0);
  const c = frameAt(scene, part, x, y);
  if (c) return moveFrame(scene.id, c.id, cx0, cy0);
  return null;
}

function moveSymbol(sceneId: string, sym: Sym, cx0: number, cy0: number): Gesture {
  let started = false;
  return {
    move(cx, cy) {
      const el = document.querySelector<HTMLElement>(`.page[data-scene-id='${sceneId}']`);
      const k = el ? el.getBoundingClientRect().width / PAGE_W : 1;
      const dx = (cx - cx0) / k;
      const dy = (cy - cy0) / k;
      if (!started) {
        if (Math.hypot(dx, dy) < 3) return;
        started = true;
        beginGesture();
      }
      updateLive((d) => {
        for (const s of draftScene(d, sceneId)?.pages ?? []) {
          const y = s.symbols.find((q) => q.id === sym.id);
          if (y) {
            y.x1 = sym.x1 + dx;
            y.y1 = sym.y1 + dy;
            y.x2 = sym.x2 + dx;
            y.y2 = sym.y2 + dy;
          }
        }
      });
    },
    end() {
      if (started) endGesture();
    },
  };
}

/**
 * 프레임 옮기기. 안에 들어 있는 프레임과 기호, 설명창, 프레임에 그린 그림이 함께 움직인다.
 * 다른 페이지 위로 끌면 그 페이지로 넘어간다.
 */
export function moveFrame(sceneId: string, cutId: string, cx0: number, cy0: number): Gesture {
  const scene = sceneOf(sceneId)!;
  const cut = scene.cuts.find((c) => c.id === cutId)!;
  const outer = frameRect(cut);
  const kids = scene.cuts.filter((c) => c.id !== cutId && c.page === cut.page && contains(outer, frameRect(c))).map((c) => ({ id: c.id, dx: c.x - cut.x, dy: c.y - cut.y }));
  const syms = (scene.pages[cut.page]?.symbols ?? [])
    .filter((s) => contains(outer, { x: Math.min(s.x1, s.x2), y: Math.min(s.y1, s.y2), w: Math.abs(s.x2 - s.x1), h: Math.abs(s.y2 - s.y1) }))
    .map((s) => ({ id: s.id, rel: [s.x1 - cut.x, s.y1 - cut.y, s.x2 - cut.x, s.y2 - cut.y] }));
  const texts = (scene.pages[cut.page]?.texts ?? []).filter((t) => contains(outer, { x: t.x, y: t.y, w: t.w, h: Math.max(t.h, 10) })).map((t) => ({ id: t.id, dx: t.x - cut.x, dy: t.y - cut.y }));
  const startEl = pageEl(sceneId, cut.page)!;
  const g0 = toPage(startEl, cx0, cy0);
  const grab = { x: g0.x - cut.x, y: g0.y - cut.y };
  let started = false;
  let part = cut.page;
  const SNAP = 6;
  return {
    move(cx, cy) {
      if (!started) {
        if (Math.hypot(cx - cx0, cy - cy0) < 4) return;
        started = true;
        beginGesture();
      }
      // 같은 씬의 다른 페이지 위면 그 페이지로
      const under = pageUnder(cx, cy);
      if (under && under.sceneId === sceneId) part = under.part;
      const el = pageEl(sceneId, part) ?? startEl;
      const p = toPage(el, cx, cy);
      let x = p.x - grab.x;
      const y = p.y - grab.y;
      // 본문 왼쪽 · 오른쪽 끝에 달라붙는다
      if (Math.abs(x - M_SIDE) < SNAP) x = M_SIDE;
      else if (Math.abs(x + outer.w - (PAGE_W - M_SIDE)) < SNAP) x = PAGE_W - M_SIDE - outer.w;
      updateLive((d) => {
        const sc = draftScene(d, sceneId);
        if (!sc) return;
        const c = sc.cuts.find((q) => q.id === cutId);
        if (!c) return;
        const from = c.page;
        c.x = Math.round(x * 10) / 10;
        c.y = Math.round(y * 10) / 10;
        c.page = part;
        for (const k of kids) {
          const kc = sc.cuts.find((q) => q.id === k.id);
          if (kc) {
            kc.x = c.x + k.dx;
            kc.y = c.y + k.dy;
            kc.page = part;
          }
        }
        for (const t of texts) {
          let item = sc.pages[from]?.texts.find((q) => q.id === t.id);
          if (item && from !== part) {
            sc.pages[from].texts = sc.pages[from].texts.filter((q) => q.id !== t.id);
            sc.pages[part].texts.push(item);
            item = sc.pages[part].texts[sc.pages[part].texts.length - 1];
          }
          if (!item) item = sc.pages[part]?.texts.find((q) => q.id === t.id);
          if (item) {
            item.x = c.x + t.dx;
            item.y = c.y + t.dy;
          }
        }
        for (const s of syms) {
          let sym = sc.pages[from]?.symbols.find((q) => q.id === s.id);
          if (sym && from !== part) {
            sc.pages[from].symbols = sc.pages[from].symbols.filter((q) => q.id !== s.id);
            sc.pages[part].symbols.push(sym);
            sym = sc.pages[part].symbols[sc.pages[part].symbols.length - 1];
          }
          if (!sym) sym = sc.pages[part]?.symbols.find((q) => q.id === s.id);
          if (sym) {
            sym.x1 = c.x + s.rel[0];
            sym.y1 = c.y + s.rel[1];
            sym.x2 = c.x + s.rel[2];
            sym.y2 = c.y + s.rel[3];
          }
        }
      });
    },
    end() {
      if (started) endGesture();
    },
  };
}

function panImage(cut: Cut, cx0: number, cy0: number): Gesture | null {
  const img = cut.image;
  if (!img) return null;
  const r = frameRect(cut);
  const p = imagePlacement(img, r.w, r.h);
  const el = pageEl(getState().activeSceneId ?? "", cut.page) ?? document.querySelector<HTMLElement>(".page")!;
  const k = el.getBoundingClientRect().width / PAGE_W;
  beginGesture();
  return {
    move(cx, cy) {
      const dx = (cx - cx0) / k;
      const dy = (cy - cy0) / k;
      const spanX = r.w - p.w;
      const spanY = r.h - p.h;
      updateLive((d) => {
        const c = draftCut(d, cut.id);
        if (!c?.image) return;
        if (Math.abs(spanX) > 0.5) c.image.ox = Math.max(0, Math.min(1, img.ox + dx / spanX));
        if (Math.abs(spanY) > 0.5) c.image.oy = Math.max(0, Math.min(1, img.oy + dy / spanY));
      });
    },
    end() {
      endGesture();
    },
  };
}

// ---------- 그리기 ----------

function strokeGesture(scene: Scene, part: number, el: HTMLElement, x0: number, y0: number, pressure: number, stylus: boolean): Gesture {
  const t = getDrawTool();
  const tool = strokeTool();
  const erasing = tool === "eraser";
  // 펜: 누른 곳을 감싸는 가장 바깥 프레임에 붙는다 (안쪽 프레임은 그 위에 겹친 표시일 뿐)
  const target = erasing ? null : (frameAt(scene, part, x0, y0, "outer")?.id ?? null);
  const base: Omit<Stroke, "pts"> = { tool, color: t.color, size: t.sizes[tool] * SIZE_K, ...(stylus ? {} : { sim: true }) };
  const pts: number[] = [];
  let raf = 0;
  const flush = () => {
    raf = 0;
    setLive({ sceneId: scene.id, part, stroke: { ...base, pts: pts.slice() }, target });
  };
  const add = (cx: number, cy: number, pr: number) => {
    const p = toPage(el, cx, cy);
    const [ux, uy] = toDrawPoint(p.x, p.y, PAGE_W, PAGE_H);
    // 펜슬이 처음 닿는 순간은 필압이 0으로 올 때가 있다
    pts.push(ux, uy, stylus ? Math.max(0.12, Math.round(pr * 100) / 100) : 0.5);
    if (!raf) raf = requestAnimationFrame(flush);
  };
  const r0 = el.getBoundingClientRect();
  const k = r0.width / PAGE_W;
  add(r0.left + x0 * k, r0.top + y0 * k, pressure);
  return {
    move: add,
    end() {
      cancelAnimationFrame(raf);
      setLive(null);
      if (!pts.length) return;
      const stroke: Stroke = { ...base, pts };
      commitStroke(scene.id, part, stroke, target);
    },
  };
}

/** 페이지 좌표 획을 넣는다. 펜은 붙을 곳 하나에, 지우개는 닿은 곳 모두에 */
function commitStroke(sceneId: string, part: number, stroke: Stroke, target: string | null) {
  update((d) => {
    const sc = draftScene(d, sceneId);
    const pg = sc?.pages[part];
    if (!sc || !pg) return;
    if (stroke.tool !== "eraser") {
      const c = target ? sc.cuts.find((q) => q.id === target) : null;
      if (c) c.strokes.push(convertStroke(stroke, PAGE_BOX, frameRect(c as Cut)));
      else pg.strokes.push(stroke);
      return;
    }
    const b = strokeBounds(stroke, PAGE_BOX);
    if (pg.strokes.length) pg.strokes.push(stroke);
    for (const c of sc.cuts) {
      if (c.page !== part || !c.strokes.length) continue;
      const r = frameRect(c as Cut);
      if (b.x > r.x + r.w || b.x + b.w < r.x || b.y > r.y + r.h || b.y + b.h < r.y) continue;
      c.strokes.push(convertStroke(stroke, PAGE_BOX, r));
    }
  });
}

/** 스포이드: 누른 곳의 색 (프레임이면 이미지 + 그림, 아니면 페이지 그림) */
async function pickColor(scene: Scene, part: number, x: number, y: number) {
  const c = frameAt(scene, part, x, y);
  const pg = scene.pages[part];
  if (pg?.strokes.length) {
    // 페이지 그림이 위에 있으면 그 색
    const col = await sampleFrameColor(pg.strokes, null, PAGE_W, PAGE_H, x, y);
    if (col !== "#ffffff" || !c) return chooseColor(col);
  }
  if (!c) return chooseColor("#ffffff");
  const r = frameRect(c);
  const asset = c.image ? images.get(c.image.id) : undefined;
  const img = c.image && asset ? { url: asset.url, place: imagePlacement(c.image, r.w, r.h) } : null;
  chooseColor(await sampleFrameColor(c.strokes, img, r.w, r.h, x - r.x, y - r.y));
}

// ---------- 프레임 만들기 ----------

function frameGesture(scene: Scene, part: number, el: HTMLElement, x0: number, y0: number): Gesture {
  let rect: Rect | null = null;
  return {
    move(cx, cy) {
      const p = toPage(el, cx, cy);
      let w = Math.abs(p.x - x0);
      let h = Math.abs(p.y - y0);
      if (w < 4 && h < 4) return;
      w = Math.max(8, w);
      h = Math.max(8, h);
      const s = snapRatio(w / h);
      if (s.snapped) h = w / s.value;
      const x = p.x < x0 ? x0 - w : x0;
      const y = p.y < y0 ? y0 - h : y0;
      rect = { x, y, w, h };
      setLive({ sceneId: scene.id, part, rect: { ...rect, ratio: ratioLabel(s.snapped ? s.value : w / h), width: `${Math.round(w)}pt`, fav: s.snapped } });
    },
    end() {
      setLive(null);
      const t = getDrawTool();
      // 끌지 않고 누르기만 했으면 만들지 않고, 누른 곳의 프레임을 고른다
      if (!rect || rect.w < 16 || rect.h < 12) return selectAt(scene.id, part, x0, y0);
      const r = rect;
      const cut: Cut = { ...newCut(Math.round(r.w * 10) / 10, Math.round((r.w / r.h) * 1000) / 1000, { page: part, x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10 }), line: t.frameLine };
      addFrame(scene.id, cut);
    },
  };
}

// ---------- 기호 놓기 ----------

function symbolGesture(scene: Scene, part: number, el: HTMLElement, x0: number, y0: number): Gesture {
  const t = getDrawTool();
  const kind = t.symbol;
  const line = isLineSymbol(kind);
  let sym: Sym | null = null;
  const make = (x2: number, y2: number): Sym => ({ id: uid("y"), kind, x1: x0, y1: y0, x2, y2, color: getDrawTool().color });
  return {
    move(cx, cy) {
      const p = toPage(el, cx, cy);
      if (Math.hypot(p.x - x0, p.y - y0) < 4) return;
      let { x, y } = p;
      if (!line) {
        // 상자 기호는 정사각형으로
        const s = Math.max(Math.abs(x - x0), Math.abs(y - y0));
        x = x0 + Math.sign(x - x0 || 1) * s;
        y = y0 + Math.sign(y - y0 || 1) * s;
      }
      sym = make(x, y);
      setLive({ sceneId: scene.id, part, sym });
    },
    end() {
      setLive(null);
      const s = sym && Math.hypot(sym.x2 - sym.x1, sym.y2 - sym.y1) >= 10 ? sym : line ? make(x0 + 60, y0) : { ...make(x0 + 22, y0 + 22), x1: x0 - 22, y1: y0 - 22 };
      addSymbol(scene.id, part, s);
    },
  };
}

