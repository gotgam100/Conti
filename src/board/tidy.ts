/**
 * 정렬 버튼: 씬의 페이지마다 프레임 · 설명창을 줄 맞춰 다시 놓는다.
 * 페이지에 그린 선 · 기호 · 글상자는 가장 가까운 프레임을 따라 같이 옮긴다.
 */
import { BODY_TOP, CONTENT_W, FULL_TEXT_GAP, GUTTER, LABEL_H, M_SIDE, M_TOP, MIN_TEXT_W, ROW_GAP, descLayout, frameRect, type Rect } from "../layout";
import type { Cut } from "../model";
import { draftScene, update } from "../store";
import { symbolBounds } from "../symbols";

/** 프레임 + 설명창 한 덩어리 */
type Unit = { cut: Cut; w: number; h: number; ox: number };

/** 이만큼 떨어진 그림까지 프레임을 따라간다 */
const FOLLOW = 30;

function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

function dist(r: Rect, x: number, y: number): number {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
  const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** 읽는 순서대로 줄 묶기 (윗변이 앞 프레임 높이의 절반 안이면 같은 줄) */
function readingOrder(cuts: Cut[]): Cut[] {
  const list = cuts.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Cut[] = [];
  let i = 0;
  while (i < list.length) {
    const first = list[i];
    const limit = first.y + (first.width / first.ratio) * 0.5;
    const row: Cut[] = [];
    while (i < list.length && list[i].y < limit) row.push(list[i++]);
    row.sort((a, b) => a.x - b.x);
    out.push(...row);
  }
  return out;
}

export function tidyScene(sceneId: string, textSize: number): void {
  update((d) => {
    const scene = draftScene(d, sceneId);
    if (!scene) return;
    scene.pages.forEach((pg, pi) => {
      const cuts = readingOrder((scene.cuts as Cut[]).filter((c) => c.page === pi));
      if (!cuts.length) return;

      // 1) 옮기기 전 자리 (그림이 따라갈 기준)
      const before = new Map<string, Rect>();
      for (const c of cuts) {
        const L = descLayout(c, textSize);
        before.set(c.id, L ? unionRect(frameRect(c), L) : frameRect(c));
      }

      // 2) 설명창 모양 정리: 옆에 있으면 붙이고, 아니면 프레임 바로 아래 같은 폭으로
      const units: Unit[] = cuts.map((c0) => {
        const c = scene.cuts.find((x) => x.id === c0.id)!;
        const r = frameRect(c as Cut);
        if (c.desc && c.confirmed) {
          const L = descLayout(c as Cut, textSize)!;
          const cx = L.x + L.w / 2;
          const sideBy = L.y < r.y + r.h && L.y + L.h > r.y;
          if (!c.desc.attach && sideBy && cx > r.x + r.w) c.desc.attach = "right";
          else if (!c.desc.attach && sideBy && cx < r.x) c.desc.attach = "left";
          // 붙여도 페이지 폭을 넘으면 설명창 폭을 줄이고, 그래도 안 되면 아래로
          if (c.desc.attach && r.w + GUTTER + MIN_TEXT_W * 0.6 > CONTENT_W) c.desc.attach = undefined;
          if (c.desc.attach) {
            const w = Math.min(CONTENT_W - r.w - GUTTER, Math.max(MIN_TEXT_W * 0.6, c.desc.w));
            c.desc.w = w;
            c.desc.dy = 0;
            c.desc.h = r.h;
            c.desc.dx = c.desc.attach === "right" ? r.w + GUTTER : -GUTTER - w;
          } else {
            c.desc.dx = 0;
            c.desc.dy = r.h + FULL_TEXT_GAP;
            c.desc.w = r.w;
          }
        }
        const F = frameRect(c as Cut);
        const L = descLayout(c as Cut, textSize);
        const box = L ? unionRect(F, L) : F;
        return { cut: c as Cut, w: box.w, h: box.h, ox: F.x - box.x };
      });

      // 3) 줄 맞춰 놓기: 왼쪽부터, 넘치면 다음 줄. 한 줄 안은 위쪽 맞춤
      const top = (pi === 0 ? BODY_TOP : M_TOP) + LABEL_H;
      let y = top;
      let i = 0;
      while (i < units.length) {
        const row: Unit[] = [units[i++]];
        let used = row[0].w;
        while (i < units.length && used + GUTTER + units[i].w <= CONTENT_W + 0.5) {
          used += GUTTER + units[i].w;
          row.push(units[i++]);
        }
        // 한 줄에 하나뿐이면 가운데 말고 왼쪽에, 여럿이면 남는 폭을 고르게 나눈다
        const gap = row.length > 1 ? Math.min(GUTTER * 2, GUTTER + (CONTENT_W - used) / (row.length - 1)) : 0;
        let x = M_SIDE;
        let rowH = 0;
        for (const u of row) {
          const c = scene.cuts.find((k) => k.id === u.cut.id)!;
          c.x = Math.round((x + u.ox) * 10) / 10;
          c.y = Math.round(y * 10) / 10;
          x += u.w + gap;
          rowH = Math.max(rowH, u.h);
        }
        y += rowH + ROW_GAP + LABEL_H;
      }

      // 4) 그림 · 기호 · 글상자는 가장 가까운 프레임을 따라간다
      const shift = new Map<string, { dx: number; dy: number }>();
      for (const c of cuts) {
        const now = scene.cuts.find((k) => k.id === c.id)!;
        const L = descLayout(now as Cut, textSize);
        const after = L ? unionRect(frameRect(now as Cut), L) : frameRect(now as Cut);
        const b = before.get(c.id)!;
        shift.set(c.id, { dx: after.x - b.x, dy: after.y - b.y });
      }
      const follow = (x: number, y: number) => {
        let best: string | null = null;
        let bd = FOLLOW;
        for (const [id, r] of before) {
          const dd = dist(r, x, y);
          if (dd <= bd) {
            bd = dd;
            best = id;
          }
        }
        return best ? shift.get(best)! : null;
      };
      for (const s of pg.strokes) {
        let sx = 0;
        let sy = 0;
        const n = 3; // x, y, 필압
        const cnt = Math.floor(s.pts.length / n);
        for (let k = 0; k < cnt; k++) {
          sx += s.pts[k * n];
          sy += s.pts[k * n + 1];
        }
        const m = cnt ? follow(sx / cnt, sy / cnt) : null;
        if (m) for (let k = 0; k < cnt; k++) {
          s.pts[k * n] += m.dx;
          s.pts[k * n + 1] += m.dy;
        }
      }
      for (const s of pg.symbols) {
        const b = symbolBounds(s);
        const m = follow(b.x + b.w / 2, b.y + b.h / 2);
        if (m) {
          s.x1 += m.dx;
          s.x2 += m.dx;
          s.y1 += m.dy;
          s.y2 += m.dy;
        }
      }
      for (const t of pg.texts) {
        const m = follow(t.x + t.w / 2, t.y + t.h / 2);
        if (m) {
          t.x += m.dx;
          t.y += m.dy;
        }
      }
    });
  });
}
