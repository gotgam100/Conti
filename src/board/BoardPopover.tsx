/**
 * 콘티 종이 위 모든 것의 메뉴: 꾹 누르기(아이패드) · 우클릭(맥)으로 연다.
 * 프레임 · 설명창 · 글상자 · 기호 · 빈 종이가 모두 같은 모양의 작은 창(플로어 플랜 팝업과 같은 .plan-pop)을 쓴다.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DRAW_COLORS, getDrawTool, setDrawTool } from "../drawing";
import { ALL_RATIOS, LINE_STYLES, newCut, ratioLabel, type Cut } from "../model";
import { cutLabels, defaultDesc } from "../layout";
import { getSettings } from "../settings";
import {
  addDesc,
  addPage,
  addText,
  confirmCut,
  deleteCut,
  deleteDesc,
  deletePage,
  deleteSymbol,
  deleteText,
  draftCut,
  draftScene,
  draftSym,
  duplicateCut,
  duplicateSymbol,
  findCut,
  findSym,
  findText,
  getState,
  selectOnly,
  setUi,
  unconfirmCut,
  update,
  useApp,
} from "../store";
import { uid } from "../model";
import { SYMBOLS } from "../symbols";
import { pickImageFile, setCutImage } from "./imageActions";

export type PopTarget =
  | { kind: "cut"; id: string }
  | { kind: "sym"; id: string }
  | { kind: "desc"; id: string }
  | { kind: "text"; id: string }
  | { kind: "page"; sceneId: string; part: number; x: number; y: number };

let state: { target: PopTarget; x: number; y: number; n: number } | null = null;
let counter = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openBoardPopover(target: PopTarget, x: number, y: number) {
  state = { target, x, y, n: ++counter };
  emit();
}
export function closeBoardPopover() {
  if (!state) return;
  state = null;
  emit();
}
/** 메뉴가 떠 있는가 (손가락으로 옮기기를 시작하지 않으려고) */
export const isBoardPopoverOpen = () => state !== null;

export function BoardPopover() {
  const at = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  if (!at) return null;
  return <PopShell key={at.n} x={at.x} y={at.y} target={at.target} />;
}

function PopShell({ x, y, target }: { x: number; y: number; target: PopTarget }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let left = x + 12;
    let top = y + 12;
    if (left + el.offsetWidth > window.innerWidth - 8) left = x - el.offsetWidth - 12;
    if (top + el.offsetHeight > window.innerHeight - 8) top = window.innerHeight - el.offsetHeight - 8;
    setPos({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [x, y]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeBoardPopover();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeBoardPopover();
    // 이 창을 연 누르기가 끝난 다음부터 바깥 누르기를 받는다
    const t = window.setTimeout(() => window.addEventListener("pointerdown", down, true), 0);
    window.addEventListener("keydown", key, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  // 고친 내용이 바로 보이게 프로젝트가 바뀌면 다시 그린다
  useApp((s) => s.project);
  const body = renderTarget(target);
  if (!body) {
    window.setTimeout(closeBoardPopover, 0);
    return null;
  }
  return createPortal(
    <div ref={ref} className="popover plan-pop" style={pos} onContextMenu={(e) => e.preventDefault()} onPointerDown={(e) => e.stopPropagation()}>
      {body}
    </div>,
    document.body,
  );
}

// ---------- 공통 조각 ----------

const run = (fn: () => void) => () => {
  closeBoardPopover();
  fn();
};

function Title({ children }: { children: ReactNode }) {
  return <div className="plan-pop-title">{children}</div>;
}

function Colors({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <section className="pop-group">
      <h4 className="pop-label">색</h4>
      <div className="color-dots">
        {DRAW_COLORS.map((c) => (
          <button key={c} className={value.toLowerCase() === c ? "on" : ""} style={{ background: c }} onClick={() => onPick(c)} aria-label={c} />
        ))}
      </div>
    </section>
  );
}

function Chips<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: { value: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <section className="pop-group">
      <h4 className="pop-label">{label}</h4>
      <div className="chips">
        {options.map((o) => (
          <button key={String(o.value)} className={o.value === value ? "chip on" : "chip"} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

type Act = { label: string; onClick: () => void; danger?: boolean; hidden?: boolean };
function Actions({ items }: { items: Act[] }) {
  return (
    <div className="plan-pop-actions">
      {items
        .filter((a) => !a.hidden)
        .map((a) => (
          <button key={a.label} className={`tp-item${a.danger ? " danger" : ""}`} onClick={run(a.onClick)}>
            {a.label}
          </button>
        ))}
    </div>
  );
}

// ---------- 대상별 ----------

function renderTarget(t: PopTarget): ReactNode {
  switch (t.kind) {
    case "cut":
      return cutPop(t.id);
    case "sym":
      return symPop(t.id);
    case "desc":
      return descPop(t.id);
    case "text":
      return textPop(t.id);
    case "page":
      return pagePop(t.sceneId, t.part, t.x, t.y);
  }
}

function setCut(id: string, fn: (c: Cut) => void) {
  update((d) => {
    const c = draftCut(d, id);
    if (c) fn(c as Cut);
  });
}

function cutPop(id: string): ReactNode {
  const hit = findCut(id);
  if (!hit) return null;
  const { cut, scene } = hit;
  const s = getSettings();
  const label = cut.confirmed ? (cutLabels(getState().project, s).get(cut.id) ?? "컷") : "프레임";
  const ratios = ALL_RATIOS.filter((r) => s.snapRatios.includes(r.value) || Math.abs(r.value - cut.ratio) < 0.005);
  const curRatio = ratios.find((r) => Math.abs(r.value - cut.ratio) < 0.005)?.value ?? -1;
  const applySize = (all: boolean) =>
    update((d) => {
      for (const sc of d.scenes) {
        if (!all && sc.id !== scene.id) continue;
        for (const c of sc.cuts)
          if (c.confirmed === cut.confirmed) {
            c.width = cut.width;
            c.ratio = cut.ratio;
          }
      }
    });
  return (
    <>
      <Title>{label}</Title>
      <Chips
        label="화면비"
        value={curRatio}
        options={ratios.map((r) => ({ value: r.value, label: ratioLabel(r.value) }))}
        onPick={(v) => setCut(id, (c) => (c.ratio = v))}
      />
      <Chips
        label="선"
        value={cut.line}
        options={LINE_STYLES}
        onPick={(v) => {
          setCut(id, (c) => (c.line = v));
          setDrawTool({ frameLine: v });
        }}
      />
      <Actions
        items={[
          cut.confirmed ? { label: "컷 확정 취소", onClick: () => unconfirmCut(id) } : { label: "컷 확정", onClick: () => confirmCut(id) },
          { label: "설명창 추가", hidden: !cut.confirmed || !!cut.desc, onClick: () => addDesc(id) },
          {
            label: cut.image ? "이미지 바꾸기…" : "이미지 넣기…",
            onClick: async () => {
              const f = await pickImageFile();
              if (f) await setCutImage(id, f);
            },
          },
          { label: "이미지 위치 조정", hidden: !cut.image, onClick: () => setUi({ adjustCutId: id, selectedCutId: id }) },
          {
            label: "그림 · 이미지 지우기",
            hidden: !cut.strokes.length && !cut.image,
            onClick: () =>
              setCut(id, (c) => {
                c.strokes = [];
                c.image = null;
              }),
          },
          { label: "이 크기를 씬의 모든 컷에", onClick: () => applySize(false) },
          { label: "이 크기를 모든 씬의 컷에", hidden: getState().project.scenes.length < 2, onClick: () => applySize(true) },
          { label: "복제", onClick: () => duplicateCut(id) },
          { label: cut.confirmed ? "컷 삭제" : "프레임 삭제", danger: true, onClick: () => deleteCut(id) },
        ]}
      />
    </>
  );
}

function symPop(id: string): ReactNode {
  const hit = findSym(id);
  if (!hit) return null;
  const sym = hit.sym;
  return (
    <>
      <Title>{SYMBOLS.find((s) => s.kind === sym.kind)?.label ?? "기호"}</Title>
      <Colors
        value={sym.color}
        onPick={(c) =>
          update((d) => {
            const y = draftSym(d, id);
            if (y) y.color = c;
          })
        }
      />
      <Actions
        items={[
          { label: "복제", onClick: () => duplicateSymbol(id) },
          { label: "삭제", danger: true, onClick: () => deleteSymbol(id) },
        ]}
      />
    </>
  );
}

const focusBox = (sel: string) => {
  const a = document.querySelector<HTMLTextAreaElement>(sel);
  if (!a) return;
  a.focus({ preventScroll: true });
  a.selectionStart = a.selectionEnd = a.value.length;
};

function descPop(cutId: string): ReactNode {
  const hit = findCut(cutId);
  if (!hit?.cut.desc) return null;
  const { cut } = hit;
  return (
    <>
      <Title>설명창</Title>
      <Actions
        items={[
          { label: "글 쓰기", onClick: () => focusBox(`.desc-box[data-cut-id='${cutId}'] textarea`) },
          {
            label: "프레임 옆에 붙이기",
            hidden: !!cut.desc?.attach,
            onClick: () =>
              setCut(cutId, (c) => {
                if (!c.desc) return;
                const d = defaultDesc(c);
                c.desc = d.attach ? d : { ...d, w: c.desc.w };
              }),
          },
          { label: "글 지우기", hidden: !cut.text, onClick: () => setCut(cutId, (c) => (c.text = "")) },
          { label: "설명창 삭제", danger: true, onClick: () => deleteDesc(cutId) },
        ]}
      />
    </>
  );
}

function textPop(id: string): ReactNode {
  const hit = findText(id);
  if (!hit) return null;
  const { item, scene, page } = hit;
  return (
    <>
      <Title>글상자</Title>
      <Chips
        label="글자 크기"
        value={item.size}
        options={[8, 9.5, 11, 14, 18, 24].map((v) => ({ value: v, label: `${v}pt` }))}
        onPick={(v) =>
          update((d) => {
            const t = draftScene(d, scene.id)?.pages[page]?.texts.find((q) => q.id === id);
            if (t) t.size = v;
          })
        }
      />
      <Actions
        items={[
          { label: "글 쓰기", onClick: () => focusBox(`.text-box[data-text-id='${id}'] textarea`) },
          {
            label: "복제",
            onClick: () => {
              const copy = { ...item, id: uid("t"), x: item.x + 12, y: item.y + 12 };
              addText(scene.id, page, copy);
              selectOnly("text", copy.id, scene.id);
            },
          },
          { label: "글상자 삭제", danger: true, onClick: () => deleteText(id) },
        ]}
      />
    </>
  );
}

function pagePop(sceneId: string, part: number, x: number, y: number): ReactNode {
  const scene = getState().project.scenes.find((s) => s.id === sceneId);
  if (!scene) return null;
  return (
    <>
      <Title>페이지 {part + 1}</Title>
      <Actions
        items={[
          {
            label: "여기에 프레임 추가",
            onClick: () => {
              const s = getSettings();
              const cut: Cut = { ...newCut(s.defaultWidth, s.defaultRatio, { page: part, x, y }), line: getDrawTool().frameLine };
              update((d) => draftScene(d, sceneId)?.cuts.push(cut));
              setUi({ selectedCutId: cut.id, selectedSymId: null, selectedTextId: null, activeSceneId: sceneId });
            },
          },
          { label: "아래에 페이지 추가", onClick: () => addPage(sceneId, part + 1) },
          { label: "이 페이지 삭제", danger: true, hidden: scene.pages.length < 2, onClick: () => deletePage(sceneId, part) },
        ]}
      />
    </>
  );
}

