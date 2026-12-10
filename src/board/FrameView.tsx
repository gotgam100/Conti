import { memo, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { LABEL_H, frameRect } from "../layout";
import { ratioLabel, shotLabel, type Cut, type Stroke } from "../model";
import { getSettings } from "../settings";
import { beginGesture, confirmCut, draftCut, endGesture, getState, images, setUi, update, updateLive } from "../store";
import { imagePlacement } from "../imageAssets";
import { Icon } from "../icons";
import { DrawLayer } from "./DrawLayer";
import { ShotPopover } from "./ShotPopover";
import { moveFrame, snapRatio } from "./interact";

type Props = {
  cut: Cut;
  sceneId: string;
  /** 확정된 컷의 번호 글자 */
  label: string | null;
  zoom: number;
  selected: boolean;
  adjusting: boolean;
  /** 고르기 도구일 때만 크기 손잡이를 보여 준다 */
  editable: boolean;
  /** 이 프레임에 그리는 중인 획 (프레임 좌표) */
  live: Stroke | null;
  dropTarget: boolean;
};

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

export const FrameView = memo(function FrameView({ cut, sceneId, label, zoom, selected, adjusting, editable, live, dropTarget }: Props) {
  const r = frameRect(cut);
  const asset = cut.image ? images.get(cut.image.id) : undefined;
  const place = cut.image ? imagePlacement(cut.image, r.w, r.h) : null;
  const [badge, setBadge] = useState<{ ratio: string; width: string; fav: boolean } | null>(null);
  const [shotOpen, setShotOpen] = useState(false);
  const shotRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const shot = shotLabel(cut.shot);

  const select = () => {
    const st = getState();
    if (st.selectedCutId !== cut.id || st.selectedSymId) setUi({ selectedCutId: cut.id, selectedSymId: null, activeSceneId: sceneId });
  };

  // ---------- 크기 바꾸기 (여덟 방향). 모서리는 자주 쓰는 화면비에 달라붙고, Shift는 비율 유지 ----------
  const startResize = (e: RPointerEvent, edge: Edge) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    select();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX;
    const sy = e.clientY;
    const s0 = frameRect(cut);
    const ratio0 = cut.ratio;
    beginGesture();
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / zoom;
      const dy = (ev.clientY - sy) / zoom;
      let { x, y, w, h } = s0;
      if (edge.includes("e")) w = s0.w + dx;
      if (edge.includes("w")) w = s0.w - dx;
      if (edge.includes("s")) h = s0.h + dy;
      if (edge.includes("n")) h = s0.h - dy;
      w = Math.max(16, w);
      h = Math.max(12, h);
      let snapped = false;
      if (edge.length === 2) {
        if (ev.shiftKey) h = w / ratio0;
        else {
          const sr = snapRatio(w / h);
          if (sr.snapped) {
            h = w / sr.value;
            snapped = true;
          }
        }
      }
      if (edge.includes("w")) x = s0.x + s0.w - w;
      if (edge.includes("n")) y = s0.y + s0.h - h;
      const ratio = Math.round((w / h) * 1000) / 1000;
      updateLive((d) => {
        const c = draftCut(d, cut.id);
        if (c) {
          c.x = Math.round(x * 10) / 10;
          c.y = Math.round(y * 10) / 10;
          c.width = Math.round(w * 10) / 10;
          c.ratio = ratio;
        }
      });
      setBadge({ ratio: ratioLabel(ratio), width: `${Math.round(w)}pt`, fav: snapped || getSettings().snapRatios.some((s) => Math.abs(s - ratio) < 0.005) });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      endGesture();
      setBadge(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  /** 손가락 · 펜슬로 프레임을 옮기는 손잡이 */
  const onMoveHandle = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    select();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const g = moveFrame(sceneId, cut.id, e.clientX, e.clientY);
    const move = (ev: PointerEvent) => g.move(ev.clientX, ev.clientY, ev.pressure);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      g.end();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  // 이미지 위치 조정 중: 휠로 확대
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !adjusting) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c0 = getState().project.scenes.flatMap((s) => s.cuts).find((c) => c.id === cut.id);
      if (!c0?.image) return;
      const next = Math.max(c0.image.fit === "contain" ? 0.3 : 1, Math.min(6, c0.image.zoom * Math.exp(-e.deltaY * 0.003)));
      update((d) => {
        const c = draftCut(d, cut.id);
        if (c?.image) c.image.zoom = Math.round(next * 1000) / 1000;
      }, `zoom:${cut.id}`);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [adjusting, cut.id]);

  const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

  return (
    <>
      {cut.confirmed && (
        <div className="cut-label" data-ui style={{ left: r.x, top: r.y - LABEL_H, width: r.w, height: LABEL_H }} onPointerDown={stop}>
          <span className="cut-no">{label}</span>
          <button
            ref={shotRef}
            className={`shot-btn${shot ? "" : " empty"}${shotOpen ? " open" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              select();
              setShotOpen((v) => !v);
            }}
          >
            {shot
              ? shot.split(" · ").map((part, i) => (
                  <span key={i}>
                    {i > 0 && <span className="shot-sep">·</span>}
                    {part}
                  </span>
                ))
              : "샷 · 무빙"}
            <Icon name="chevron" size={9} className="shot-chev" />
          </button>
        </div>
      )}
      <div
        ref={frameRef}
        className={`frame line-${cut.line}${selected ? " selected" : ""}${adjusting ? " adjusting" : ""}${dropTarget ? " drop-target" : ""}${cut.confirmed ? " confirmed" : ""}`}
        data-frame-cut={cut.id}
        style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
      >
        <div className="frame-clip">
          {asset && place && <img src={asset.url} draggable={false} alt="" style={{ left: place.x, top: place.y, width: place.w, height: place.h }} />}
          {(cut.strokes.length > 0 || live) && <DrawLayer strokes={cut.strokes} fw={r.w} fh={r.h} zoom={zoom} live={live} />}
        </div>
        <div className="frame-border" />
        {adjusting && asset && place && (
          <>
            <img className="frame-ghost" src={asset.url} draggable={false} alt="" style={{ left: place.x, top: place.y, width: place.w, height: place.h }} />
            <div className="adjust-hint">끌어서 위치 · 스크롤로 확대 · Esc 완료</div>
          </>
        )}
        {badge && (
          <div className={`size-badge${badge.fav ? " fav" : ""}`}>
            <b>{badge.ratio}</b>
            <span>{badge.width}</span>
          </div>
        )}
        {selected && editable && !adjusting && (
          <>
            {EDGES.map((ed) => (
              <div key={ed} data-ui className={`fh fh-${ed}`} onPointerDown={(e) => startResize(e, ed)} />
            ))}
            {/* 끝을 잡고 크기를 바꾸는 동안에는 숨긴다 */}
            {!badge && (
              <div data-ui className="h-move" title="끌어서 옮기기" onPointerDown={onMoveHandle}>
                <Icon name="moveAll" size={16} />
              </div>
            )}
          </>
        )}
        {selected && !cut.confirmed && (
          <button
            data-ui
            className="confirm-btn"
            onPointerDown={stop}
            onClick={(e) => {
              e.stopPropagation();
              confirmCut(cut.id);
            }}
          >
            <Icon name="check" size={11} /> 컷 확정
          </button>
        )}
      </div>
      {shotOpen && shotRef.current && <ShotPopover cut={cut} anchor={shotRef.current} onClose={() => setShotOpen(false)} />}
    </>
  );
});
