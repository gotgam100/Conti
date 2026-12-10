import { useEffect, useRef } from "react";
import type { Stroke } from "../model";
import { renderStrokes } from "../drawing";

type Props = {
  strokes: readonly Stroke[];
  /** 프레임 크기(pt) */
  fw: number;
  fh: number;
  /** 화면 배율. 캔버스 해상도를 정하는 데만 쓴다. */
  zoom: number;
  /** 지금 그리고 있는 획 */
  live?: Stroke | null;
  className?: string;
};

/** 직접 그린 그림을 캔버스 한 장에 그린다. 프레임 크기(pt)대로 놓이고, 해상도는 화면 배율에 맞춘다. */
export function DrawLayer({ strokes, fw, fh, zoom, live, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // 아주 큰 캔버스는 아이패드에서 메모리를 많이 먹으므로 4096px로 제한한다
    const k = Math.min(zoom * (window.devicePixelRatio || 1), 4096 / Math.max(fw, fh));
    const w = Math.max(1, Math.round(fw * k));
    const h = Math.max(1, Math.round(fh * k));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!strokes.length && !live) return;
    ctx.scale(w / fw, h / fh);
    renderStrokes(ctx, strokes, fw, fh, live);
  }, [strokes, fw, fh, zoom, live]);
  return <canvas ref={ref} className={`draw-layer${className ? " " + className : ""}`} style={{ width: fw, height: fh }} />;
}
