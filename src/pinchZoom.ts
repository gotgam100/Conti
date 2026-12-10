/**
 * 두 손가락 확대·축소 (아이패드) / 트랙패드 오므리기 (맥).
 * 앱 화면 전체가 아니라 종이(.pages)만 확대한다. 손가락 사이 지점이 그 자리에 머물도록 스크롤을 맞춘다.
 * 움직이는 동안은 CSS 변환으로만 보여 주고, 손을 떼면 실제 배율을 바꿔 다시 그린다.
 */
import { useEffect, type RefObject } from "react";
import { getSettings, patchSettings } from "./settings";

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;

const clamp = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
const round = (z: number) => Math.round(z * 100) / 100;

/** 화면 위치 아래의 페이지와, 그 페이지 안의 비율 위치 */
type Anchor = { index: number; u: number; v: number };

function anchorAt(desk: HTMLElement, cx: number, cy: number): Anchor | null {
  const wraps = Array.from(desk.querySelectorAll<HTMLElement>(".page-wrap"));
  let best: Anchor | null = null;
  let bestD = Infinity;
  wraps.forEach((w, index) => {
    const r = w.getBoundingClientRect();
    const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
    if (d < bestD) {
      bestD = d;
      best = { index, u: (cx - r.left) / r.width, v: (cy - r.top) / r.height };
    }
  });
  return best;
}

/** 배율이 바뀌어 다시 그려진 뒤, 기억해 둔 지점이 (cx, cy)에 오도록 스크롤한다. */
function restore(desk: HTMLElement, a: Anchor, cx: number, cy: number) {
  const w = desk.querySelectorAll<HTMLElement>(".page-wrap")[a.index];
  if (!w) return;
  const r = w.getBoundingClientRect();
  desk.scrollLeft += r.left + a.u * r.width - cx;
  desk.scrollTop += r.top + a.v * r.height - cy;
}

const afterRender = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

export function usePinchZoom(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const desk = ref.current;
    if (!desk) return;

    type Pinch = { d0: number; z0: number; mx0: number; my0: number; anchor: Anchor | null; pages: HTMLElement; s: number; dx: number; dy: number };
    let pinch: Pinch | null = null;
    const isStylus = (t: Touch) => (t as Touch & { touchType?: string }).touchType === "stylus";
    const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const [a, b] = [e.touches[0], e.touches[1]];
      if (isStylus(a) || isStylus(b)) return;
      const pages = desk.querySelector<HTMLElement>(".pages");
      if (!pages) return;
      e.preventDefault();
      const mx = (a.clientX + b.clientX) / 2;
      const my = (a.clientY + b.clientY) / 2;
      const pr = pages.getBoundingClientRect();
      pages.style.transformOrigin = `${mx - pr.left}px ${my - pr.top}px`;
      pages.style.willChange = "transform";
      pinch = { d0: Math.max(1, dist(a, b)), z0: getSettings().zoom, mx0: mx, my0: my, anchor: anchorAt(desk, mx, my), pages, s: 1, dx: 0, dy: 0 };
    };

    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length < 2) return;
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      const z = clamp(pinch.z0 * (dist(a, b) / pinch.d0));
      pinch.s = z / pinch.z0;
      pinch.dx = (a.clientX + b.clientX) / 2 - pinch.mx0;
      pinch.dy = (a.clientY + b.clientY) / 2 - pinch.my0;
      pinch.pages.style.transform = `translate(${pinch.dx}px, ${pinch.dy}px) scale(${pinch.s})`;
    };

    const onEnd = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      const p = pinch;
      pinch = null;
      p.pages.style.transform = "";
      p.pages.style.transformOrigin = "";
      p.pages.style.willChange = "";
      const zoom = round(p.z0 * p.s);
      const cx = p.mx0 + p.dx;
      const cy = p.my0 + p.dy;
      if (zoom !== p.z0) patchSettings({ zoom });
      if (p.anchor) {
        const anchor = p.anchor;
        afterRender(() => restore(desk, anchor, cx, cy));
      }
    };

    // 맥 트랙패드 오므리기는 ctrl + 휠로 들어온다
    let wheelTarget: number | null = null;
    let wheelPoint = { x: 0, y: 0 };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const first = wheelTarget === null;
      wheelTarget = clamp((wheelTarget ?? getSettings().zoom) * Math.exp(-e.deltaY * 0.01));
      wheelPoint = { x: e.clientX, y: e.clientY };
      if (!first) return;
      requestAnimationFrame(() => {
        const z = round(wheelTarget!);
        wheelTarget = null;
        const a = anchorAt(desk, wheelPoint.x, wheelPoint.y);
        const { x, y } = wheelPoint;
        patchSettings({ zoom: z });
        if (a) afterRender(() => restore(desk, a, x, y));
      });
    };

    desk.addEventListener("touchstart", onStart, { passive: false });
    desk.addEventListener("touchmove", onMove, { passive: false });
    desk.addEventListener("touchend", onEnd);
    desk.addEventListener("touchcancel", onEnd);
    desk.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      desk.removeEventListener("touchstart", onStart);
      desk.removeEventListener("touchmove", onMove);
      desk.removeEventListener("touchend", onEnd);
      desk.removeEventListener("touchcancel", onEnd);
      desk.removeEventListener("wheel", onWheel);
    };
  }, [ref]);
}
