import { memo, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { DESC_PAD, FULL_TEXT_GAP, GUTTER, M_SIDE, PAGE_W, boxLayout, descLayout, descSnap, frameRect, lineHeight } from "../layout";
import type { Cut, TextItem } from "../model";
import { beginGesture, deleteDesc, deleteText, draftCut, draftText, endGesture, getState, selectOnly, update, updateLive } from "../store";
import { openBoardPopover } from "./BoardPopover";
import { isTouchDevice } from "../platform";

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** 가까운 값으로 붙이기 */
const SNAP = 6;
function near(v: number, targets: number[]): number | null {
  let best: number | null = null;
  for (const t of targets) if (Math.abs(v - t) <= SNAP && (best === null || Math.abs(v - t) < Math.abs(v - best))) best = t;
  return best;
}

type BoxProps = {
  kind: "desc" | "text";
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  placeholder: string;
  zoom: number;
  selected: boolean;
  /** 마우스 · 펜슬로도 누를 수 있는 도구인가 (아니면 그 위에 그린다). 손가락은 언제나 */
  interactive: boolean;
  onSelect: () => void;
  /** 옮기기 시작할 때의 위치 → 끄는 동안 새 위치 */
  pos: () => { x: number; y: number };
  setPos: (x: number, y: number) => void;
  /** 손잡이로 크기 바꾸기: pos()와 같은 기준의 새 상자, 움직인 변 */
  setRect: (r: { x: number; y: number; w: number; h: number }, edge: Edge) => void;
  setText: (v: string) => void;
  remove: () => void;
  /** 꾹 누르기 · 우클릭 메뉴 */
  openMenu: (x: number, y: number) => void;
  /** 글을 다 지우고 나가면 없앤다 (글상자) */
  removeIfEmpty?: boolean;
};

/**
 * 페이지 위 글 칸 (설명창 · 글상자).
 * 누르면 바로 글쓰기(아이패드 키보드가 뜨도록 누른 순간에 초점), 꾹 누르면 옮기기 모드, 고른 상태면 오른쪽 위 ×로 지우기.
 */
const NoteBox = memo(function NoteBox(p: BoxProps) {
  const lh = lineHeight(p.fontSize);
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const movingRef = useRef(false);

  const focusNow = () => {
    p.onSelect();
    const a = area.current;
    if (!a) return;
    a.focus({ preventScroll: true });
    a.selectionStart = a.selectionEnd = a.value.length;
  };

  // 다른 것을 고르면 글쓰기를 끝낸다
  useEffect(() => {
    if (!p.selected) area.current?.blur();
  }, [p.selected]);

  // 고른 상자를 손가락으로 끄는 동안은 화면이 스크롤되지 않게
  const grabRef = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if ((grabRef.current || movingRef.current) && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, []);

  // 누르기 → 고르기, 고른 것을 한 번 더 누르기 → 글쓰기, 고른 것을 끌기 → 옮기기, 꾹 누르기 → 메뉴
  const tapRef = useRef<"select" | "edit" | null>(null);
  const menuRef = useRef(false);
  const onPointerDown = (e: RPointerEvent) => {
    if (e.button !== 0 || editing) return;
    // 그리기 · 프레임 · 기호 도구일 때 마우스와 펜슬은 그 위에 그린다 (페이지가 받는다)
    if (!p.interactive && e.pointerType !== "touch") return;
    if (isTouchDevice && e.pointerType === "pen" && !p.interactive) return;
    e.stopPropagation();
    if (e.pointerType === "mouse") e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const sx = e.clientX;
    const sy = e.clientY;
    const id = e.pointerId;
    const wasSelected = p.selected;
    // 손가락은 고른 상자만 끌어 옮긴다 (고르지 않은 상자 위에서 끌면 화면 스크롤). 마우스는 언제나
    const canMove = wasSelected || e.pointerType === "mouse";
    grabRef.current = canMove && e.pointerType === "touch";
    menuRef.current = false;
    tapRef.current = null;
    let start = p.pos();
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (menuRef.current) return;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!movingRef.current) {
        if (Math.hypot(dx, dy) < 5) return;
        moved = true;
        if (!canMove) return;
        movingRef.current = true;
        setMoving(true);
        if (!wasSelected) p.onSelect();
        try {
          el.setPointerCapture(id);
        } catch {
          /* 무시 */
        }
        start = p.pos();
        beginGesture();
      }
      p.setPos(start.x + dx / p.zoom, start.y + dy / p.zoom);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      grabRef.current = false;
      if (movingRef.current) {
        movingRef.current = false;
        setMoving(false);
        endGesture();
        return;
      }
      if (moved || menuRef.current) return;
      if (wasSelected) {
        tapRef.current = "edit";
        focusNow(); // 누른 순간에 초점을 줘야 아이패드 키보드가 뜬다
      } else {
        tapRef.current = "select";
        p.onSelect();
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  /** 사방 손잡이 */
  const startSize = (e: RPointerEvent, edge: Edge) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX;
    const sy = e.clientY;
    const o = p.pos();
    const r0 = { x: o.x, y: o.y, w: p.w, h: p.h };
    const minW = 40;
    const minH = lh + DESC_PAD * 2;
    beginGesture();
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / p.zoom;
      const dy = (ev.clientY - sy) / p.zoom;
      let { x, y, w, h } = r0;
      if (edge.includes("e")) w = Math.max(minW, r0.w + dx);
      if (edge.includes("w")) {
        w = Math.max(minW, r0.w - dx);
        x = r0.x + r0.w - w;
      }
      if (edge.includes("s")) h = Math.max(minH, r0.h + dy);
      if (edge.includes("n")) {
        h = Math.max(minH, r0.h - dy);
        y = r0.y + r0.h - h;
      }
      p.setRect({ x, y, w, h }, edge);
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

  return (
    <div
      ref={ref}
      className={`note-box ${p.kind === "desc" ? "desc-box" : "text-box"}${p.selected ? " selected" : ""}${moving ? " moving" : ""}${editing ? " editing" : ""}`}
      {...{ [p.kind === "desc" ? "data-cut-id" : "data-text-id"]: p.id }}
      {...(p.interactive || editing ? { "data-ui": "" } : {})}
      style={{ left: p.x, top: p.y, width: p.w, height: p.h, fontSize: p.fontSize, lineHeight: `${lh}px`, padding: DESC_PAD }}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        // 손가락으로 누른 뒤 따라오는 click에서도 한 번 더 (아이패드가 키보드를 띄우는 확실한 순간)
        if (tapRef.current === "edit" && !editing) {
          e.stopPropagation();
          focusNow();
        }
        tapRef.current = null;
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (movingRef.current || editing) return;
        menuRef.current = true;
        p.onSelect();
        p.openMenu(e.clientX, e.clientY);
      }}
    >
      <textarea
        ref={area}
        className="note-text"
        spellCheck={false}
        value={p.text}
        placeholder={p.selected || editing ? p.placeholder : ""}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          setEditing(false);
          if (p.removeIfEmpty && !p.text.trim()) p.remove();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") (e.target as HTMLElement).blur();
          e.stopPropagation();
        }}
        onChange={(e) => p.setText(e.target.value)}
      />
      {p.selected && !moving && (
        <>
          {EDGES.map((ed) => (
            <div key={ed} data-ui className={`desc-h desc-h-${ed}`} onPointerDown={(e) => startSize(e, ed)} />
          ))}
        </>
      )}
    </div>
  );
});

/** 설명창: 확정된 컷 옆 글 칸. 고르지 않아도 옅은 바탕색 */
export function DescView({ cut, sceneId, textSize, zoom, selected, selectMode }: { cut: Cut; sceneId: string; textSize: number; zoom: number; selected: boolean; selectMode: boolean }) {
  const L = descLayout(cut, textSize)!;
  return (
    <NoteBox
      kind="desc"
      id={cut.id}
      x={L.x}
      y={L.y}
      w={L.w}
      h={L.h}
      text={cut.text}
      fontSize={textSize}
      placeholder="장면 설명, 대사, 사운드…"
      zoom={zoom}
      selected={selected}
      interactive={selectMode}
      onSelect={() => selectOnly("cut", cut.id, sceneId)}
      pos={() => {
        const c = getState().project.scenes.flatMap((s) => s.cuts).find((x) => x.id === cut.id);
        const L = c && descLayout(c, textSize);
        return c && L ? { x: L.x - c.x, y: L.y - c.y } : { x: 0, y: 0 };
      }}
      setPos={(x, y) =>
        updateLive((d) => {
          const c = draftCut(d, cut.id);
          if (!c?.desc) return;
          const r = frameRect(c as Cut);
          // 프레임 옆 가까이 오면 달라붙고 (위쪽 맞춤, 프레임 높이), 멀어지면 떨어진다
          const side = descSnap(c as Cut, c.x + x, c.y + y, c.desc.w);
          c.desc.attach = side;
          if (side) {
            c.desc.dx = side === "right" ? r.w + GUTTER : -GUTTER - c.desc.w;
            c.desc.dy = 0;
            c.desc.h = r.h;
            return;
          }
          // 떨어져 있어도 가장자리를 프레임 선에 맞춘다
          let ax = c.x + x;
          let ay = c.y + y;
          const w = c.desc.w;
          const h = c.desc.h;
          const xl = near(ax, [r.x, r.x + r.w + GUTTER, r.x + r.w]);
          const xr = near(ax + w, [r.x + r.w, r.x - GUTTER, r.x]);
          if (xl !== null) ax = xl;
          else if (xr !== null) ax = xr - w;
          const yt = near(ay, [r.y, r.y + r.h + FULL_TEXT_GAP, r.y + r.h]);
          const yb = near(ay + h, [r.y + r.h, r.y]);
          if (yt !== null) ay = yt;
          else if (yb !== null) ay = yb - h;
          c.desc.dx = Math.round((ax - c.x) * 10) / 10;
          c.desc.dy = Math.round((ay - c.y) * 10) / 10;
        })
      }
      setRect={(q, edge) =>
        updateLive((d) => {
          const c = draftCut(d, cut.id);
          if (!c?.desc) return;
          const r = frameRect(c as Cut);
          let L = c.x + q.x;
          let T = c.y + q.y;
          let R = L + q.w;
          let B = T + q.h;
          // 움직인 변은 프레임 선 · 옆 칸 자리에 붙는다
          if (edge.includes("w")) L = near(L, [r.x, r.x + r.w + GUTTER, r.x + r.w]) ?? L;
          if (edge.includes("e")) R = near(R, [r.x + r.w, r.x - GUTTER, r.x, PAGE_W - M_SIDE]) ?? R;
          if (edge.includes("n")) T = near(T, [r.y, r.y + r.h + FULL_TEXT_GAP]) ?? T;
          if (edge.includes("s")) B = near(B, [r.y + r.h, r.y]) ?? B;
          // 프레임 옆에 위아래가 맞으면 다시 붙인다 (프레임 높이를 따른다)
          const topOk = Math.abs(T - r.y) < 0.5;
          const vertMoved = edge.includes("n") || edge.includes("s");
          const bottomOk = !vertMoved ? !!c.desc.attach : Math.abs(B - (r.y + r.h)) < 0.5;
          const side = Math.abs(L - (r.x + r.w + GUTTER)) < 0.5 ? "right" : Math.abs(R - (r.x - GUTTER)) < 0.5 ? "left" : undefined;
          if (side && topOk && bottomOk) {
            c.desc.attach = side;
            c.desc.w = Math.round((R - L) * 10) / 10;
            c.desc.dx = side === "right" ? r.w + GUTTER : -GUTTER - c.desc.w;
            c.desc.dy = 0;
            c.desc.h = r.h;
            return;
          }
          c.desc.attach = undefined;
          c.desc.dx = Math.round((L - c.x) * 10) / 10;
          c.desc.dy = Math.round((T - c.y) * 10) / 10;
          c.desc.w = Math.round((R - L) * 10) / 10;
          c.desc.h = Math.round((B - T) * 10) / 10;
        })
      }
      setText={(v) =>
        update((d) => {
          const c = draftCut(d, cut.id);
          if (c) c.text = v;
        }, `text:${cut.id}`)
      }
      remove={() => deleteDesc(cut.id)}
      openMenu={(x, y) => openBoardPopover({ kind: "desc", id: cut.id }, x, y)}
    />
  );
}

/** 글상자 (텍스트 도구) */
export function TextView({ item, sceneId, zoom, selected, interactive }: { item: TextItem; sceneId: string; zoom: number; selected: boolean; interactive: boolean }) {
  const L = boxLayout(item.x, item.y, item.w, item.h, item.text, item.size);
  return (
    <NoteBox
      kind="text"
      id={item.id}
      x={L.x}
      y={L.y}
      w={L.w}
      h={L.h}
      text={item.text}
      fontSize={item.size}
      placeholder="글 쓰기…"
      zoom={zoom}
      selected={selected}
      interactive={interactive}
      removeIfEmpty
      onSelect={() => selectOnly("text", item.id, sceneId)}
      pos={() => {
        for (const s of getState().project.scenes) for (const pg of s.pages) for (const t of pg.texts) if (t.id === item.id) return { x: t.x, y: t.y };
        return { x: item.x, y: item.y };
      }}
      setPos={(x, y) =>
        updateLive((d) => {
          const t = draftText(d, item.id);
          if (t) {
            t.x = Math.round(x * 10) / 10;
            t.y = Math.round(y * 10) / 10;
          }
        })
      }
      setRect={(q) =>
        updateLive((d) => {
          const t = draftText(d, item.id);
          if (!t) return;
          t.x = Math.round(q.x * 10) / 10;
          t.y = Math.round(q.y * 10) / 10;
          t.w = Math.round(q.w);
          t.h = Math.round(q.h);
        })
      }
      setText={(v) =>
        update((d) => {
          const t = draftText(d, item.id);
          if (t) t.text = v;
        }, `ttext:${item.id}`)
      }
      remove={() => deleteText(item.id)}
      openMenu={(x, y) => openBoardPopover({ kind: "text", id: item.id }, x, y)}
    />
  );
}
