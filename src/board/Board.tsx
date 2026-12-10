import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as RPointerEvent } from "react";
import { usePinchZoom } from "../pinchZoom";
import { FOOTER_Y, M_SIDE, M_TOP, PAGE_H, PAGE_W, cutLabels, frameRect, nextFrameSpot, paginate, type PageLayout } from "../layout";
import { useSettings, getSettings } from "../settings";
import {
  unconfirmCut,
  confirmCut,
  addCut,
  addDesc,
  addPage,
  addScene,
  deletePage,
  deleteCut,
  draftCut,
  draftScene,
  duplicateCut,
  findCut,
  getState,
  selectOnly,
  setUi,
  update,
  useApp,
} from "../store";
import { ALL_RATIOS, newCut, ratioLabel, type Cut, type Scene, type Stroke } from "../model";
import { importImage, isImageFile } from "../imageAssets";
import { SceneHeader } from "./SceneHeader";
import { FrameView } from "./FrameView";
import { DescView, TextView } from "./NoteBox";
import { SymbolLayer } from "./SymbolLayer";
import { ToolPanel } from "./ToolPanel";
import { DrawLayer } from "./DrawLayer";
import { useLive } from "./live";
import { PAGE_BOX, frameAt, pageUnder, sceneOf, selectAt, startAction, symbolAt, toPage, type Gesture } from "./interact";
import { convertStroke, getDrawTool, useDrawTool } from "../drawing";
import { contextMenu, type MenuEntry } from "../menu";
import { SymPopover, openSymPopover } from "./SymPopover";
import { Icon } from "../icons";
import { projectTitle } from "../io";
import { isTouchDevice } from "../platform";

export function scrollToScene(sceneId: string) {
  const el = document.querySelector<HTMLElement>(`.page-wrap[data-kind='board'][data-scene-id='${sceneId}']`);
  const desk = document.querySelector<HTMLElement>(".desk.board");
  if (el && desk) desk.scrollTo({ top: el.offsetTop - 24, behavior: "smooth" });
}

export async function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function setCutImage(cutId: string, file: Blob) {
  const img = await importImage(file);
  update((d) => {
    const c = draftCut(d, cutId);
    if (c) c.image = img;
  });
}

/** 그림 파일을 새 컷으로 들인다. at이 있으면 그 자리에, 없으면 씬 끝 빈자리에 */
export async function insertImageCuts(sceneId: string, files: File[], at?: { page: number; x: number; y: number }) {
  const s = getSettings();
  let pos = at;
  for (const f of files) {
    const img = await importImage(f);
    if (pos) {
      const cut: Cut = { ...newCut(s.defaultWidth, s.defaultRatio, pos), confirmed: true, image: img };
      update((d) => {
        const sc = draftScene(d, sceneId);
        if (sc) sc.cuts.push(cut);
      });
      setUi({ selectedCutId: cut.id, activeSceneId: sceneId });
      pos = { ...pos, x: pos.x + 14, y: pos.y + 14 };
    } else addCut(sceneId, { image: img });
  }
}

/** 프레임 우클릭(아이패드는 꾹 누르기) 메뉴 */
export function cutMenu(sceneId: string, cut: Cut): MenuEntry[] {
  const settings = getSettings();
  const apply = (all: boolean) =>
    update((d) => {
      for (const s of d.scenes) {
        if (!all && s.id !== sceneId) continue;
        for (const c of s.cuts)
          if (c.confirmed === cut.confirmed) {
            c.width = cut.width;
            c.ratio = cut.ratio;
          }
      }
    });
  return [
    { label: "복제", action: () => duplicateCut(cut.id) },
    cut.confirmed ? { label: "컷 확정 취소", action: () => unconfirmCut(cut.id) } : { label: "컷 확정", action: () => confirmCut(cut.id) },
    { label: "설명창 추가", enabled: cut.confirmed && !cut.desc, action: () => addDesc(cut.id) },
    {
      label: "그림 및 이미지 지우기",
      enabled: cut.strokes.length > 0 || !!cut.image,
      action: () =>
        update((d) => {
          const c = draftCut(d, cut.id);
          if (c) {
            c.strokes = [];
            c.image = null;
          }
        }),
    },
    {
      label: cut.image ? "이미지 바꾸기…" : "이미지 넣기…",
      action: async () => {
        const f = await pickImageFile();
        if (f) await setCutImage(cut.id, f);
      },
    },
    {
      label: "화면비",
      submenu: ALL_RATIOS.filter((r) => settings.snapRatios.includes(r.value) || Math.abs(r.value - cut.ratio) < 0.005).map((r) => ({
        label: ratioLabel(r.value),
        checked: Math.abs(r.value - cut.ratio) < 0.005,
        action: () =>
          update((d) => {
            const c = draftCut(d, cut.id);
            if (c) c.ratio = r.value;
          }),
      })),
    },
    {
      label: "크기 적용",
      submenu: [
        { label: "이 씬의 모든 컷에", action: () => apply(false) },
        { label: "모든 씬의 모든 컷에", action: () => apply(true) },
      ],
    },
    "-",
    { label: "컷 삭제", action: () => deleteCut(cut.id) },
  ];
}

function pageMenu(sceneId: string, part: number, pt: { x: number; y: number }): MenuEntry[] {
  const scene = sceneOf(sceneId);
  return [
    {
      label: "여기에 컷 추가",
      action: () => {
        const s = getSettings();
        const cut: Cut = { ...newCut(s.defaultWidth, s.defaultRatio, { page: part, x: pt.x, y: pt.y }), confirmed: true };
        update((d) => draftScene(d, sceneId)?.cuts.push(cut));
        setUi({ selectedCutId: cut.id, selectedSymId: null, activeSceneId: sceneId });
      },
    },
    "-",
    { label: "아래에 페이지 추가", action: () => addPage(sceneId, part + 1) },
    { label: "이 페이지 삭제", enabled: (scene?.pages.length ?? 1) > 1, action: () => deletePage(sceneId, part) },
  ];
}

export function Board() {
  const project = useApp((s) => s.project);
  const selectedCutId = useApp((s) => s.selectedCutId);
  const selectedSymId = useApp((s) => s.selectedSymId);
  const selectedTextId = useApp((s) => s.selectedTextId);
  const adjustCutId = useApp((s) => s.adjustCutId);
  const path = useApp((s) => s.path);
  const settings = useSettings();
  const tool = useDrawTool();
  const zoom = settings.zoom;
  const deskRef = useRef<HTMLDivElement>(null);
  const [dropFrame, setDropFrame] = useState<string | null>(null);
  usePinchZoom(deskRef);

  const pages = useMemo(() => paginate(project, settings), [project, settings]);
  const labels = useMemo(() => cutLabels(project, settings), [project, settings]);
  const title = projectTitle(path);

  // 스크롤하면 지금 보이는 씬을 사이드바에 표시한다.
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const top = desk.getBoundingClientRect().top + 120;
        const wraps = desk.querySelectorAll<HTMLElement>(".page-wrap[data-kind='board']");
        for (const w of wraps) {
          if (w.getBoundingClientRect().bottom > top) {
            const id = w.dataset.sceneId!;
            if (getState().activeSceneId !== id) setUi({ activeSceneId: id });
            break;
          }
        }
      });
    };
    desk.addEventListener("scroll", onScroll);
    return () => desk.removeEventListener("scroll", onScroll);
  }, []);

  // 처음 열 때와 보기를 바꿨을 때 선택한 씬으로 이동
  useEffect(() => {
    const id = getState().activeSceneId;
    if (id) {
      const el = document.querySelector<HTMLElement>(`.page-wrap[data-kind='board'][data-scene-id='${id}']`);
      if (el && deskRef.current) deskRef.current.scrollTop = el.offsetTop - 24;
    }
  }, []);

  // 그림 파일 끌어 놓기: 프레임 위면 그 프레임의 그림, 빈 곳이면 그 자리에 새 컷
  const onDragOver = (e: DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const under = pageUnder(e.clientX, e.clientY);
    const scene = under && sceneOf(under.sceneId);
    const p = under && toPage(under.el, e.clientX, e.clientY);
    const f = scene && p ? frameAt(scene, under.part, p.x, p.y) : null;
    setDropFrame(f?.id ?? null);
  };
  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDropFrame(null);
    const files = Array.from(e.dataTransfer.files).filter(isImageFile);
    if (!files.length) return;
    const under = pageUnder(e.clientX, e.clientY);
    if (!under) return;
    const scene = sceneOf(under.sceneId)!;
    const p = toPage(under.el, e.clientX, e.clientY);
    const f = frameAt(scene, under.part, p.x, p.y);
    if (f) {
      await setCutImage(f.id, files[0]);
      if (files.length > 1) await insertImageCuts(scene.id, files.slice(1));
    } else await insertImageCuts(scene.id, files, { page: under.part, x: p.x, y: p.y });
  };

  return (
    <div className="board-area">
      <ToolPanel />
      <SymPopover />
      <div
        ref={deskRef}
        className={`desk board mode-${tool.mode}${tool.picking ? " picking" : ""}`}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropFrame(null);
        }}
        onDrop={onDrop}
        onPointerDown={(e) => {
          // 페이지 바깥(회색 책상)을 누르면 고른 것을 푼다
          if ((e.target as HTMLElement).closest(".page, .popover")) return;
          selectOnly(null, null);
        }}
      >
        <div className="pages">
          {pages.map((page, i) => (
            <Page
              key={page.key}
              page={page}
              pageNo={i + 1}
              total={pages.length}
              title={title}
              zoom={zoom}
              textSize={settings.textSize}
              showFooter={settings.showFooter}
              labels={labels}
              selectedCutId={selectedCutId}
              selectedSymId={selectedSymId}
              adjustCutId={adjustCutId}
              selectMode={tool.mode === "select"}
              frameMode={tool.mode === "frame"}
              textMode={tool.mode === "text"}
              selectedTextId={selectedTextId}
              dropFrame={dropFrame}
            />
          ))}
          <button className="add-scene-btn" onClick={() => addScene(project.scenes.length)}>
            <Icon name="plus" size={13} /> 새 씬
          </button>
        </div>
      </div>
    </div>
  );
}

type PageProps = {
  page: PageLayout;
  pageNo: number;
  total: number;
  title: string;
  zoom: number;
  textSize: number;
  showFooter: boolean;
  labels: Map<string, string>;
  selectedCutId: string | null;
  selectedSymId: string | null;
  adjustCutId: string | null;
  selectMode: boolean;
  frameMode: boolean;
  textMode: boolean;
  selectedTextId: string | null;
  dropFrame: string | null;
};

const isStylusTouch = (t: Touch) => (t as Touch & { touchType?: string }).touchType === "stylus";

const Page = memo(function Page({ page, pageNo, total, title, zoom, textSize, showFooter, labels, selectedCutId, selectedSymId, adjustCutId, selectMode, frameMode, textMode, selectedTextId, dropFrame }: PageProps) {
  const scene: Scene = page.scene;
  const part = page.part;
  const sp = scene.pages[part];
  const cuts = scene.cuts.filter((c) => c.page === part);
  const live = useLive(scene.id, part);
  const ref = useRef<HTMLDivElement>(null);

  // 그리는 중인 획: 펜은 붙을 곳 하나에, 지우개는 페이지와 모든 프레임에 미리 보여 준다
  const liveFor = (c: Cut | null): Stroke | null => {
    const s = live?.stroke;
    if (!s) return null;
    const erasing = s.tool === "eraser";
    if (!erasing && (live!.target ?? null) !== (c?.id ?? null)) return null;
    return c ? convertStroke(s, PAGE_BOX, frameRect(c)) : s;
  };

  // ---------- 마우스 · 펜 태블릿 ----------
  const onPointerDown = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-ui], .scene-header, .popover")) return;
    // 아이패드 펜슬은 아래 터치 이벤트로 받는다
    if (isTouchDevice && e.pointerType === "pen") return;
    if (e.pointerType === "touch") {
      // 손가락: 화면 스크롤은 그대로, 가볍게 누르면 고르기만
      const sx = e.clientX;
      const sy = e.clientY;
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointerup", up);
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) return;
        const p = toPage(ref.current!, sx, sy);
        const sym = symbolAt(scene, part, p.x, p.y);
        if (sym && getState().selectedSymId === sym.id) return openSymPopover(sym.id, sx, sy);
        selectAt(scene.id, part, p.x, p.y);
      };
      window.addEventListener("pointerup", up);
      return;
    }
    e.preventDefault();
    const g = startAction(scene.id, part, e.clientX, e.clientY, e.pressure, e.pointerType === "pen");
    if (!g) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const list = ev.getCoalescedEvents?.() ?? [];
      for (const c of list.length ? list : [ev]) g.move(c.clientX, c.clientY, c.pressure);
    };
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

  // ---------- 아이패드 애플 펜슬: 터치 이벤트로 받는다 (포인터 이벤트로 받으면 첫 획이 스크롤로 넘어가 끊긴다) ----------
  const gestures = useRef(new Map<number, Gesture>());
  const sceneId = scene.id;
  useEffect(() => {
    const el = ref.current;
    if (!el || !isTouchDevice) return;
    const start = (e: TouchEvent) => {
      let hit = false;
      for (const t of Array.from(e.changedTouches)) {
        if (!isStylusTouch(t)) continue;
        const target = t.target as HTMLElement;
        if (target.closest?.("[data-ui], .scene-header, .popover")) continue;
        hit = true;
        const g = startAction(sceneId, part, t.clientX, t.clientY, t.force || 0.5, true);
        if (g) gestures.current.set(t.identifier, g);
      }
      if (hit && e.cancelable) e.preventDefault();
    };
    const move = (e: TouchEvent) => {
      let hit = false;
      for (const t of Array.from(e.changedTouches)) {
        const g = gestures.current.get(t.identifier);
        if (!g) continue;
        hit = true;
        g.move(t.clientX, t.clientY, t.force || 0.5);
      }
      if (hit && e.cancelable) e.preventDefault();
    };
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        const g = gestures.current.get(t.identifier);
        if (!g) continue;
        gestures.current.delete(t.identifier);
        g.end();
      }
    };
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [sceneId, part]);

  const onContextMenu = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest(".scene-header, .note-box, input, textarea")) return;
    const p = toPage(ref.current!, e.clientX, e.clientY);
    const sym = symbolAt(scene, part, p.x, p.y);
    if (sym) {
      e.preventDefault();
      selectOnly("sym", sym.id, scene.id);
      return openSymPopover(sym.id, e.clientX, e.clientY);
    }
    const c = frameAt(scene, part, p.x, p.y);
    if (c) {
      setUi({ selectedCutId: c.id, selectedSymId: null, activeSceneId: scene.id });
      return contextMenu(e, cutMenu(scene.id, c));
    }
    contextMenu(e, pageMenu(scene.id, part, p));
  };

  const onDoubleClick = async (e: React.MouseEvent) => {
    if (getDrawTool().mode !== "select") return;
    const p = toPage(ref.current!, e.clientX, e.clientY);
    const c = frameAt(scene, part, p.x, p.y);
    if (!c) return;
    if (c.image) setUi({ adjustCutId: getState().adjustCutId === c.id ? null : c.id, selectedCutId: c.id });
    else {
      const f = await pickImageFile();
      if (f) await setCutImage(c.id, f);
    }
  };

  return (
    <div className={`page-wrap${page.isSceneLast ? " scene-last" : ""}`} data-kind="board" data-key={page.key} data-scene-id={scene.id} style={{ width: PAGE_W * zoom, height: PAGE_H * zoom }}>
      <div
        ref={ref}
        className="page"
        data-scene-id={scene.id}
        data-part={part}
        style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${zoom})` }}
        onPointerDown={onPointerDown}
        onContextMenu={onContextMenu}
        onDoubleClick={onDoubleClick}
      >
        {part === 0 && (
          <div className="page-header-slot" style={{ left: M_SIDE, top: M_TOP }}>
            <SceneHeader scene={scene} sceneIndex={page.sceneIndex} autoNumber={String(page.sceneIndex + 1)} />
          </div>
        )}
        {cuts.map((c) => (
          <FrameView
            key={c.id}
            cut={c}
            sceneId={scene.id}
            label={labels.get(c.id) ?? null}
            zoom={zoom}
            selected={c.id === selectedCutId}
            adjusting={c.id === adjustCutId}
            editable={selectMode || frameMode}
            live={liveFor(c)}
            dropTarget={c.id === dropFrame}
          />
        ))}
        {cuts.map((c) =>
          c.desc && c.confirmed ? <DescView key={`d-${c.id}`} cut={c} sceneId={scene.id} textSize={textSize} zoom={zoom} selected={c.id === selectedCutId} selectMode={selectMode || frameMode || textMode} /> : null,
        )}
        {(sp?.texts ?? []).map((t) => (
          <TextView key={t.id} item={t} sceneId={scene.id} zoom={zoom} selected={t.id === selectedTextId} interactive={selectMode || textMode} />
        ))}
        {((sp?.strokes.length ?? 0) > 0 || liveFor(null)) && <DrawLayer className="page-ink" strokes={sp?.strokes ?? []} fw={PAGE_W} fh={PAGE_H} zoom={zoom} live={liveFor(null)} />}
        <SymbolLayer symbols={sp?.symbols ?? []} live={live?.sym ?? null} selectedId={selectedSymId} zoom={zoom} editable />
        {/* 새 프레임 미리보기: 크기가 변하지 않는 페이지 크기 층에 그려 아이패드에서 잔상이 남지 않게 */}
        <div className={`new-frame-layer${live?.rect ? " on" : ""}`} style={{ width: PAGE_W, height: PAGE_H }}>
          {live?.rect && (
            <>
              <svg width={PAGE_W} height={PAGE_H} viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}>
                <rect className="new-frame-rect" x={live.rect.x} y={live.rect.y} width={live.rect.w} height={live.rect.h} />
              </svg>
              <div
                className={`size-badge${live.rect.fav ? " fav" : ""}`}
                style={{ left: live.rect.x + live.rect.w / 2, top: live.rect.y + live.rect.h / 2 }}
              >
                <b>{live.rect.ratio}</b>
                <span>{live.rect.width}</span>
              </div>
            </>
          )}
        </div>
        {showFooter && (
          <div className="page-footer" style={{ top: FOOTER_Y, left: M_SIDE, right: M_SIDE }}>
            <span>{title}</span>
            <span>
              {pageNo} / {total}
            </span>
          </div>
        )}
      </div>
      {page.isSceneLast && (
        <button className="add-page-btn" onClick={() => addPage(scene.id)}>
          <Icon name="plus" size={11} /> 페이지 추가
        </button>
      )}
    </div>
  );
});

// 다른 파일에서 쓰는 것
export { findCut, nextFrameSpot };
