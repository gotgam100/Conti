import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { usePinchZoom } from "../pinchZoom";
import { DrawLayer } from "../board/DrawLayer";
import { PAGE_H, PAGE_W, confirmedCuts } from "../layout";
import { PLAN_COLORS, uid, type PlanItem, type PlanKind, type Scene } from "../model";
import { cutLabel, useSettings, type AppSettings } from "../settings";
import { beginGesture, draftScene, endGesture, getState, images, setUi, update, updateLive, useApp } from "../store";
import { Icon, type IconName } from "../icons";
import { isTouchDevice } from "../platform";
import { createPortal } from "react-dom";
import {
  GRID,
  PLAN_BOTTOM,
  PLAN_LEFT,
  PLAN_RIGHT,
  PLAN_TOP,
  MOVABLE,
  fadePrims,
  itemColor,
  itemPrims,
  movePathPrims,
  planHeaderPrims,
  stepItem,
  planLegendPrims,
  rectCorners,
  rotate,
  type Prim,
  bendHandle,
} from "./shapes";

type Tool = "select" | PlanKind;

const TOOLS: { tool: Tool; icon: IconName; label: string; key: string; hint: string }[] = [
  { tool: "select", icon: "pointer", label: "선택", key: "V", hint: "누르면 고르고, 끌면 옮깁니다. 꾹 누르면(맥은 우클릭) 색 · 컷 연결 · 무빙 추가 · 삭제 메뉴가 열립니다." },
  { tool: "wall", icon: "wall", label: "벽", key: "W", hint: "끌어서 벽을 그립니다. 끝점끼리 저절로 붙고, ⌥를 누르면 격자를 무시합니다." },
  { tool: "rect", icon: "rect", label: "가구·소품", key: "F", hint: "끌어서 크기를 정하거나 눌러서 기본 크기로 놓습니다." },
  { tool: "door", icon: "door", label: "문", key: "D", hint: "눌러서 문을 놓습니다. 고른 뒤 파란 점을 돌려 방향을 바꿉니다." },
  { tool: "person", icon: "person", label: "인물", key: "P", hint: "눌러서 인물을 놓습니다. 더블클릭해서 이름을 적습니다." },
  { tool: "camera", icon: "camera", label: "카메라", key: "C", hint: "눌러서 카메라를 놓습니다. 컷과 잇고 싶으면 위 막대에서 고르거나 아래 컷을 끌어 놓습니다." },
  { tool: "light", icon: "light", label: "조명", key: "L", hint: "눌러서 조명을 놓습니다." },
  { tool: "path", icon: "path", label: "동선", key: "M", hint: "끌어서 인물이나 카메라의 움직임을 그립니다." },
  { tool: "text", icon: "text", label: "글자", key: "T", hint: "눌러서 글자를 적습니다." },
];

const KIND_LABEL: Record<PlanKind, string> = {
  wall: "벽",
  rect: "가구·소품",
  door: "문",
  person: "인물",
  camera: "카메라",
  light: "조명",
  path: "동선",
  text: "글자",
};

const LENSES = [18, 24, 35, 50, 85, 135];
/** 아이패드에서는 손가락으로 다루기 쉽게 크게 놓는다 */
const BIG = isTouchDevice ? 1.6 : 1;
const SIZE = BIG !== 1 ? { size: BIG } : {};
const PERSON_PALETTE = ["#d4472b", "#2f8f6b", "#7a5bd6", "#c2185b", "#3b6fb6", "#8a6d1e"];
const COLOR_NAMES = ["빨강", "주황", "노랑", "초록", "파랑", "보라", "분홍", "황토", "검정", "회색"];

/** 각도: 1도 단위로 자유롭게, 45도 둘레에서만 살짝 붙는다 (⌥ 누르면 안 붙음) */
function fineAngle(a: number, snapOn: boolean): number {
  let r = Math.round(a);
  if (snapOn) {
    const n = Math.round(r / 45) * 45;
    if (Math.abs(n - r) <= 3) r = n;
  }
  return r;
}

const snap = (v: number, on: boolean) => (on ? Math.round(v / GRID) * GRID : v);
const clampX = (x: number) => Math.max(PLAN_LEFT, Math.min(PLAN_RIGHT, x));
const clampY = (y: number) => Math.max(PLAN_TOP, Math.min(PLAN_BOTTOM, y));

export function cameraLabeler(scene: Scene, project: { scenes: Scene[] }, s: AppSettings) {
  let offset = 0;
  if (!s.cutNumberPerScene) {
    for (const sc of project.scenes) {
      if (sc.id === scene.id) break;
      offset += confirmedCuts(sc).length;
    }
  }
  return (it: PlanItem) => {
    if (it.cutId) {
      const i = confirmedCuts(scene).findIndex((c) => c.id === it.cutId);
      if (i >= 0) return cutLabel(s.cutNumberStyle === "none" ? "C#" : s.cutNumberStyle, offset + i + 1);
    }
    return it.label || "CAM";
  };
}

export function PrimView({ p }: { p: Prim }) {
  if (p.t === "text")
    return (
      <text
        x={p.x}
        y={p.y}
        fontSize={p.size}
        fill={p.color}
        textAnchor={p.anchor}
        fontWeight={p.bold ? 700 : 400}
        fontFamily="Pretendard"
      >
        {p.text}
      </text>
    );
  return (
    <path
      d={p.d}
      fill={p.fill ?? "none"}
      fillOpacity={p.fillOpacity}
      stroke={p.stroke ?? "none"}
      strokeOpacity={p.strokeOpacity}
      strokeWidth={p.width}
      strokeDasharray={p.dash?.join(" ")}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

export function PlanView() {
  const project = useApp((s) => s.project);
  const activeId = useApp((s) => s.activeSceneId);
  const selectedId = useApp((s) => s.selectedPlanId);
  const settings = useSettings();
  const zoom = settings.zoom;
  const sceneIndex = Math.max(0, project.scenes.findIndex((s) => s.id === activeId));
  const scene = project.scenes[sceneIndex];
  const number = scene.numberOverride.trim() || String(sceneIndex + 1);
  const [tool, setTool] = useState<Tool>("select");
  const [draft, setDraft] = useState<PlanItem | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [stripDrag, setStripDrag] = useState<{ cutId: string; x: number; y: number; url?: string } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  usePinchZoom(deskRef);
  const label = useMemo(() => cameraLabeler(scene, project, settings), [scene, project, settings]);
  const selected = scene.plan.find((p) => p.id === selectedId) ?? null;
  // 고른 요소의 무빙 자리 (null = 원래 자리)
  const [selStep, setSelStep] = useState<number | null>(null);
  useEffect(() => setSelStep(null), [selectedId]);
  const step = selected && selStep !== null && selected.moves?.[selStep] ? selStep : null;
  // 꾹 눌러 무빙을 만들었으면 뒤따르는 메뉴(꾹 누르기 = 우클릭)를 띄우지 않는다
  const suppressMenu = useRef(false);
  const [pop, setPop] = useState<{ id: string; step: number | null; x: number; y: number } | null>(null);
  const movingRef = useRef(false);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (movingRef.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, []);

  const toPage = (clientX: number, clientY: number): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    return [(clientX - r.left) / zoom, (clientY - r.top) / zoom];
  };

  const select = (id: string | null) => {
    if (getState().selectedPlanId !== id) setUi({ selectedPlanId: id });
  };

  const mutate = (fn: (items: PlanItem[]) => void, live = false, key?: string) => {
    const recipe = (d: any) => {
      const s = draftScene(d, scene.id);
      if (s) fn(s.plan as PlanItem[]);
    };
    if (live) updateLive(recipe);
    else update(recipe, key);
  };

  const add = (item: PlanItem) => {
    mutate((items) => void items.push(item));
    select(item.id);
    setTool("select");
  };

  // ---------- 그리기 ----------
  const wallEnds = () =>
    scene.plan.filter((p) => p.kind === "wall").flatMap((w) => [
      [w.x, w.y],
      [w.x2 ?? w.x, w.y2 ?? w.y],
    ]) as [number, number][];

  const magnet = (x: number, y: number, grid: boolean): [number, number] => {
    for (const [ex, ey] of wallEnds()) if (Math.hypot(ex - x, ey - y) < 8) return [ex, ey];
    return [clampX(snap(x, grid)), clampY(snap(y, grid))];
  };

  const onCanvasDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const [px, py] = toPage(e.clientX, e.clientY);
    const grid = !e.altKey;
    const target = (e.target as Element).closest<SVGGElement>("[data-item]");
    const el = e.currentTarget;

    if (tool === "select") {
      if (!target) {
        select(null);
        return;
      }
      const id = target.dataset.item!;
      const stepAttr = target.dataset.step;
      const stepIdx = stepAttr !== undefined ? Number(stepAttr) : null;
      select(id);
      setSelStep(stepIdx);
      const item = scene.plan.find((p) => p.id === id);
      if (!item) return;
      el.setPointerCapture(e.pointerId);
      const start = JSON.parse(JSON.stringify(item)) as PlanItem;
      let mode: "wait" | "menu" | "drag" = "wait";
      // 꾹 누르기: 메뉴 (모든 화면에서 같다). 끌면 옮기기
      const sx = e.clientX;
      const sy = e.clientY;
      const timer = window.setTimeout(() => {
        if (mode !== "wait") return;
        mode = "menu";
        suppressMenu.current = true;
        navigator.vibrate?.(10);
        setPop({ id, step: stepIdx, x: sx, y: sy });
      }, 450);
      const move = (ev: PointerEvent) => {
        if (mode === "menu") return;
        const [qx, qy] = toPage(ev.clientX, ev.clientY);
        let dx = qx - px;
        let dy = qy - py;
        if (mode === "wait") {
          if (Math.hypot(dx, dy) < 3) return;
          window.clearTimeout(timer);
          mode = "drag";
          movingRef.current = true;
          beginGesture();
        }
        // 끌어 옮기기: 무빙 자리를 눌렀으면 그 자리만, 아니면 원래 자리만 (무빙 자리는 그대로)
        const base = stepIdx !== null && start.moves?.[stepIdx] ? start.moves[stepIdx] : start;
        if (!ev.altKey && start.kind !== "path") {
          dx = snap(base.x + dx, true) - base.x;
          dy = snap(base.y + dy, true) - base.y;
        }
        mutate((items) => {
          const it = items.find((p) => p.id === id);
          if (!it) return;
          if (stepIdx !== null && it.moves?.[stepIdx]) {
            it.moves[stepIdx] = { ...it.moves[stepIdx], x: base.x + dx, y: base.y + dy };
            return;
          }
          it.x = start.x + dx;
          it.y = start.y + dy;
          if (start.x2 !== undefined) it.x2 = start.x2 + dx;
          if (start.y2 !== undefined) it.y2 = start.y2 + dy;
          if (start.points) it.points = start.points.map(([x, y]) => [x + dx, y + dy]);
        }, true);
      };
      const up = () => {
        window.clearTimeout(timer);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        movingRef.current = false;
        if (mode === "menu") window.setTimeout(() => (suppressMenu.current = false), 600);
        else if (mode === "drag") endGesture();
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
      return;
    }

    if (px < PLAN_LEFT - 4 || px > PLAN_RIGHT + 4 || py < PLAN_TOP - 4 || py > PLAN_BOTTOM + 4) return;
    el.setPointerCapture(e.pointerId);

    if (tool === "wall" || tool === "rect" || tool === "path") {
      const [sx, sy] = tool === "wall" ? magnet(px, py, grid) : tool === "rect" ? [snap(px, grid), snap(py, grid)] : [px, py];
      let item: PlanItem | null = null;
      const move = (ev: PointerEvent) => {
        const [qx0, qy0] = toPage(ev.clientX, ev.clientY);
        const g = !ev.altKey;
        if (tool === "wall") {
          let [qx, qy] = magnet(qx0, qy0, g);
          // 거의 수평·수직이면 반듯하게
          if (Math.abs(qy - sy) < 6) qy = sy;
          if (Math.abs(qx - sx) < 6) qx = sx;
          item = { id: "draft", kind: "wall", x: sx, y: sy, x2: qx, y2: qy };
        } else if (tool === "rect") {
          const qx = clampX(snap(qx0, g));
          const qy = clampY(snap(qy0, g));
          item = { id: "draft", kind: "rect", x: (sx + qx) / 2, y: (sy + qy) / 2, w: Math.abs(qx - sx), h: Math.abs(qy - sy), rot: 0, label: "" };
        } else {
          const pts = (item?.points ?? [[sx, sy]]) as [number, number][];
          const last = pts[pts.length - 1];
          const q: [number, number] = [clampX(qx0), clampY(qy0)];
          if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 5) item = { id: "draft", kind: "path", x: sx, y: sy, points: [...pts, q], color: "#d4472b" };
          else if (!item) item = { id: "draft", kind: "path", x: sx, y: sy, points: pts, color: "#d4472b" };
        }
        setDraft(item);
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        setDraft(null);
        const it = item as PlanItem | null;
        if (tool === "wall" && it && Math.hypot((it.x2 ?? 0) - it.x, (it.y2 ?? 0) - it.y) > 6) {
          mutate((items) => void items.push({ ...it, id: uid("p") }));
        } else if (tool === "rect") {
          if (it && (it.w ?? 0) > 6 && (it.h ?? 0) > 6) add({ ...it, id: uid("p") });
          else add({ id: uid("p"), kind: "rect", x: snap(px, grid), y: snap(py, grid), w: Math.round(60 * BIG), h: Math.round(40 * BIG), rot: 0, label: "", ...SIZE });
        } else if (tool === "path" && it && (it.points?.length ?? 0) > 2) {
          add({ ...it, id: uid("p"), points: simplify(it.points!, 1.5) });
        }
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      return;
    }

    const x = snap(px, grid);
    const y = snap(py, grid);
    const persons = scene.plan.filter((p) => p.kind === "person").length;
    if (tool === "door") add({ id: uid("p"), kind: "door", x, y, w: Math.round(36 * BIG), rot: 0 });
    if (tool === "person")
      add({ id: uid("p"), kind: "person", x, y, rot: -90, label: String.fromCharCode(65 + (persons % 26)), color: PERSON_PALETTE[persons % PERSON_PALETTE.length], ...SIZE });
    if (tool === "light") add({ id: uid("p"), kind: "light", x, y, rot: -90, label: "", ...SIZE });
    if (tool === "text") {
      const id = uid("p");
      add({ id, kind: "text", x, y, label: "" });
      setEditing(id);
    }
    if (tool === "camera") add({ id: uid("p"), kind: "camera", x, y, rot: -90, lens: 35, ...SIZE });
  };

  // ---------- 손잡이 (크기·방향·끝점) ----------
  /** 무빙 점선 휘기: 가운데 손잡이를 옆으로 끈다. 거의 곧으면 곧은 선으로 붙는다 */
  const startBend = (e: RPointerEvent, i: number) => {
    if (!selected) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const id = selected.id;
    const h = bendHandle(selected, i);
    beginGesture();
    const move = (ev: PointerEvent) => {
      const [qx, qy] = toPage(ev.clientX, ev.clientY);
      // 옆으로 = 휘는 정도, 앞뒤로 = 가장 많이 휘는 곳
      let v = (qx - h.ax) * h.nx + (qy - h.ay) * h.ny;
      let at = ((qx - h.ax) * h.ux + (qy - h.ay) * h.uy) / h.len;
      at = Math.max(0.15, Math.min(0.85, at));
      if (!ev.altKey && Math.abs(v) < 5) v = 0;
      if (!ev.altKey && Math.abs(at - 0.5) < 0.04) at = 0.5;
      mutate((items) => {
        const it = items.find((p) => p.id === id);
        if (!it?.moves?.[i]) return;
        const m = { ...it.moves[i] };
        if (v) m.bend = Math.round(v * 10) / 10;
        else delete m.bend;
        if (at !== 0.5) m.bendAt = Math.round(at * 1000) / 1000;
        else delete m.bendAt;
        it.moves[i] = m;
      }, true);
    };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      endGesture();
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const startHandle = (e: RPointerEvent, mode: "rot" | "a" | "b" | number) => {
    if (!selected) return;
    const stepAt = step;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const start = JSON.parse(JSON.stringify(selected)) as PlanItem;
    beginGesture();
    const move = (ev: PointerEvent) => {
      const [qx, qy] = toPage(ev.clientX, ev.clientY);
      const g = !ev.altKey;
      mutate((items) => {
        const it = items.find((p) => p.id === start.id);
        if (!it) return;
        if (mode === "rot") {
          const c = stepAt !== null && start.moves?.[stepAt] ? start.moves[stepAt] : start;
          let a = (Math.atan2(qy - c.y, qx - c.x) * 180) / Math.PI;
          if (start.kind === "rect") a += 90;
          a = fineAngle(a, g);
          if (stepAt !== null && it.moves?.[stepAt]) it.moves[stepAt] = { ...it.moves[stepAt], rot: a };
          else it.rot = a;
        } else if (mode === "a" || mode === "b") {
          const [mx, my] = magnet(qx, qy, g);
          if (mode === "a") {
            it.x = mx;
            it.y = my;
          } else {
            it.x2 = mx;
            it.y2 = my;
          }
        } else {
          const corners = rectCorners(start);
          const opp = corners[(mode + 2) % 4];
          const [vx, vy] = rotate(qx, qy, opp[0], opp[1], -(start.rot ?? 0));
          const lx = vx - opp[0];
          const ly = vy - opp[1];
          const w = Math.max(8, g ? snap(Math.abs(lx), true) : Math.abs(lx));
          const h = Math.max(8, g ? snap(Math.abs(ly), true) : Math.abs(ly));
          const [cx, cy] = rotate(opp[0] + (Math.sign(lx) || 1) * w / 2, opp[1] + (Math.sign(ly) || 1) * h / 2, opp[0], opp[1], start.rot ?? 0);
          it.w = w;
          it.h = h;
          it.x = cx;
          it.y = cy;
        }
      }, true);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      endGesture();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  // ---------- 키보드 ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const hit = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (hit) {
        setTool(hit.tool);
        return;
      }
      if (e.key === "Escape") {
        setTool("select");
        select(null);
      }
      if ((e.key === "Backspace" || e.key === "Delete") && selected) {
        e.preventDefault();
        remove(selected.id);
      }
      if (selected && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        mutate((items) => {
          const it = items.find((p) => p.id === selected.id);
          if (!it) return;
          it.x += dx;
          it.y += dy;
          if (it.x2 !== undefined) it.x2 += dx;
          if (it.y2 !== undefined) it.y2 += dy;
          if (it.points) it.points = it.points.map(([x, y]) => [x + dx, y + dy]);
        }, false, `nudge:${selected.id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const onDup = () => selected && duplicate(selected.id);
    window.addEventListener("conti:duplicate", onDup);
    return () => window.removeEventListener("conti:duplicate", onDup);
  });

  const remove = (id: string) => {
    mutate((items) => {
      const i = items.findIndex((p) => p.id === id);
      if (i >= 0) items.splice(i, 1);
    });
    select(null);
  };

  const duplicate = (id: string) => {
    const src = scene.plan.find((p) => p.id === id);
    if (!src) return;
    const copy: PlanItem = JSON.parse(JSON.stringify(src));
    copy.id = uid("p");
    copy.x += 10;
    copy.y += 10;
    if (copy.x2 !== undefined) copy.x2 += 10;
    if (copy.y2 !== undefined) copy.y2 += 10;
    if (copy.points) copy.points = copy.points.map(([x, y]) => [x + 10, y + 10]);
    if (copy.kind === "camera") copy.cutId = undefined;
    mutate((items) => void items.push(copy));
    select(copy.id);
  };



  /** 무빙 추가: 마지막 자리 옆에 새 자리를 만들고 고른다. 끌어서 옮기면 동선이 된다 */
  const addStep = (id: string) => {
    const it = scene.plan.find((p) => p.id === id);
    if (!it) return;
    const steps = [{ x: it.x, y: it.y, rot: it.rot }, ...(it.moves ?? [])];
    const last = steps[steps.length - 1];
    const prev = steps[steps.length - 2];
    // 앞 무빙과 같은 쪽으로, 처음이면 오른쪽으로 한 칸
    let dx = 40;
    let dy = 0;
    if (prev) {
      const L = Math.hypot(last.x - prev.x, last.y - prev.y) || 1;
      dx = ((last.x - prev.x) / L) * 40;
      dy = ((last.y - prev.y) / L) * 40;
    }
    const next = { x: clampX(snap(last.x + dx, true)), y: clampY(snap(last.y + dy, true)), rot: last.rot };
    mutate((items) => {
      const t = items.find((p) => p.id === id);
      if (t) t.moves = [...(t.moves ?? []), next];
    });
    select(id);
    setSelStep(steps.length - 1);
  };

  const removeStep = (id: string, i: number) => {
    mutate((items) => {
      const it = items.find((p) => p.id === id);
      if (!it?.moves) return;
      it.moves.splice(i, 1);
      if (!it.moves.length) delete it.moves;
    });
    setSelStep(null);
  };

  const setPropOf = (id: string, patch: Partial<PlanItem>) =>
    mutate((items) => {
      const it = items.find((p) => p.id === id);
      if (it) Object.assign(it, patch);
    });

  // ---------- 아래 컷 줄에서 끌어 오기 ----------
  const startStripDrag = (e: RPointerEvent, cutId: string, url?: string) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX;
    const sy = e.clientY;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      dragging = true;
      setStripDrag({ cutId, x: ev.clientX, y: ev.clientY, url });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      setStripDrag(null);
      if (!dragging) {
        const cam = scene.plan.find((p) => p.kind === "camera" && p.cutId === cutId);
        select(cam?.id ?? null);
        return;
      }
      const [px, py] = toPage(ev.clientX, ev.clientY);
      if (px < PLAN_LEFT || px > PLAN_RIGHT || py < PLAN_TOP || py > PLAN_BOTTOM) return;
      const x = snap(px, !ev.altKey);
      const y = snap(py, !ev.altKey);
      const existing = scene.plan.find((p) => p.kind === "camera" && p.cutId === cutId);
      if (existing) {
        setPropOf(existing.id, { x, y });
        select(existing.id);
      } else add({ id: uid("p"), kind: "camera", x, y, rot: -90, lens: 35, cutId, ...SIZE });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  const placed = new Set(scene.plan.filter((p) => p.kind === "camera").map((p) => p.cutId));
  const hint = TOOLS.find((t) => t.tool === tool)!.hint;
  const editItem = editing ? scene.plan.find((p) => p.id === editing) : null;

  return (
    <div className="plan-view">
      <div className="plan-bar">
        <span className="plan-hint">{hint}</span>
      </div>
      <div className="plan-stage">
        <div className="tool-palette">
          {TOOLS.map((t, i) => [
            i === 1 && <div key="sep" className="tool-sep" />,
            <button
              key={t.tool}
              className={tool === t.tool ? "on" : ""}
              title={`${t.label} (${t.key})`}
              onClick={() => setTool(t.tool)}
            >
              <Icon name={t.icon} size={17} />
            </button>,
          ])}
        </div>
        <div className="desk plan" ref={deskRef}>
        <div className="pages">
        <div className="page-wrap" data-kind="plan" style={{ width: PAGE_W * zoom, height: PAGE_H * zoom }}>
          <div className="page" style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${zoom})` }}>
            <svg
              ref={svgRef}
              className={`plan-svg tool-${tool}`}
              width={PAGE_W}
              height={PAGE_H}
              viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
              onPointerDown={onCanvasDown}
              onDoubleClick={(e) => {
                const t = (e.target as Element).closest<SVGGElement>("[data-item]");
                const it = t && scene.plan.find((p) => p.id === t.dataset.item);
                if (it && ["rect", "person", "text", "light", "camera"].includes(it.kind)) setEditing(it.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (suppressMenu.current) return;
                const t = (e.target as Element).closest<SVGGElement>("[data-item]");
                const it = t && scene.plan.find((p) => p.id === t.dataset.item);
                if (!it) return;
                const st = t.dataset.step !== undefined ? Number(t.dataset.step) : null;
                select(it.id);
                setSelStep(st);
                setPop({ id: it.id, step: st, x: e.clientX, y: e.clientY });
              }}
            >
              <defs>
                <pattern id="grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse" x={PLAN_LEFT} y={PLAN_TOP}>
                  <path d={`M${GRID} 0H0V${GRID}`} fill="none" stroke="#ecebe7" strokeWidth="0.6" />
                </pattern>
              </defs>
              <rect
                className="plan-area"
                x={PLAN_LEFT}
                y={PLAN_TOP}
                width={PLAN_RIGHT - PLAN_LEFT}
                height={PLAN_BOTTOM - PLAN_TOP}
                fill="url(#grid)"
              />
              {planHeaderPrims(scene, number).map((p, i) => (
                <PrimView key={`h${i}`} p={p} />
              ))}
              {scene.plan.map((it) =>
                it.moves?.length ? (
                  <g key={`m-${it.id}`} className="plan-moves">
                    {movePathPrims(it).map((p, i) => (
                      <PrimView key={`mp${i}`} p={p} />
                    ))}
                    {it.moves.map((_, si) => (
                      <g
                        key={si}
                        data-item={it.id}
                        data-step={si}
                        className={`plan-item plan-step k-${it.kind}${it.id === selectedId && step === si ? " sel" : ""}`}
                      >
                        {fadePrims(itemPrims(stepItem(it, si), label), si === it.moves!.length - 1 ? 0.75 : 0.45).map((p, i) => (
                          <PrimView key={i} p={p} />
                        ))}
                      </g>
                    ))}
                  </g>
                ) : null,
              )}
              {scene.plan.map((it) => (
                <g key={it.id} data-item={it.id} className={`plan-item k-${it.kind}${it.id === selectedId && step === null ? " sel" : ""}`}>
                  {(it.kind === "wall" || it.kind === "path" || it.kind === "door") && (
                    <path
                      className="hit"
                      d={
                        it.kind === "wall"
                          ? `M${it.x} ${it.y}L${it.x2} ${it.y2}`
                          : it.kind === "door"
                            ? `M${it.x} ${it.y}L${rotate(it.x + (it.w ?? 36), it.y, it.x, it.y, it.rot ?? 0).join(" ")}`
                            : `M${(it.points ?? []).map((p) => p.join(" ")).join("L")}`
                      }
                      stroke="transparent"
                      strokeWidth={12}
                      fill="none"
                    />
                  )}
                  {itemPrims(it, label).map((p, i) => (
                    <PrimView key={i} p={p} />
                  ))}
                </g>
              ))}
              {draft && (
                <g opacity={0.6}>
                  {itemPrims(draft, label).map((p, i) => (
                    <PrimView key={i} p={p} />
                  ))}
                </g>
              )}
              {planLegendPrims().map((p, i) => (
                <PrimView key={`l${i}`} p={p} />
              ))}
              {selected && <Handles item={step !== null ? stepItem(selected, step) : selected} onlyRot={step !== null} onHandle={startHandle} />}
              {selected && tool === "select" &&
                selected.moves?.map((_, i) => {
                  const h = bendHandle(selected, i);
                  return (
                    <circle
                      key={`bend${i}`}
                      className="handle-dot bend"
                      cx={h.x}
                      cy={h.y}
                      r={3.6}
                      onPointerDown={(e) => startBend(e, i)}
                      onDoubleClick={() =>
                        mutate((items) => {
                          const it = items.find((p) => p.id === selected.id);
                          if (it?.moves?.[i]) {
                            const m = { ...it.moves[i] };
                            delete m.bend;
                            delete m.bendAt;
                            it.moves[i] = m;
                          }
                        })
                      }
                    >
                      <title>옆으로 끌면 휘고, 앞뒤로 끌면 굽는 곳이 바뀌어요 (두 번 누르면 곧게)</title>
                    </circle>
                  );
                })}
            </svg>
            {editItem && (
              <input
                className="plan-label-edit"
                autoFocus
                defaultValue={editItem.label ?? ""}
                style={{ left: editItem.x - 50, top: editItem.y + (editItem.kind === "text" ? -12 : 12) }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur();
                }}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (editItem.kind === "text" && !v) remove(editItem.id);
                  else setPropOf(editItem.id, { label: v });
                  setEditing(null);
                }}
              />
            )}
          </div>
        </div>
        </div>
        </div>
      </div>
      {pop && scene.plan.find((p) => p.id === pop.id) && (
        <ItemPopover
          item={scene.plan.find((p) => p.id === pop.id)!}
          step={pop.step}
          at={pop}
          scene={scene}
          label={label}
          onClose={() => setPop(null)}
          onSet={(patch) => setPropOf(pop.id, patch)}
          onRemoveStep={(i) => removeStep(pop.id, i)}
          onAddStep={() => addStep(pop.id)}
          onDuplicate={() => duplicate(pop.id)}
          onEdit={() => setEditing(pop.id)}
          onDelete={() => remove(pop.id)}
        />
      )}
      <div className="cut-strip">
        {confirmedCuts(scene).length === 0 && <span className="plan-hint">이 씬에는 아직 컷이 없습니다.</span>}
        {confirmedCuts(scene).map((c) => {
          const url = c.image ? images.get(c.image.id)?.url : undefined;
          const on = selected?.kind === "camera" && selected.cutId === c.id;
          const cam = scene.plan.find((p) => p.kind === "camera" && p.cutId === c.id);
          return (
            <div
              key={c.id}
              style={cam ? ({ "--cam": itemColor(cam) } as React.CSSProperties) : undefined}
              className={`strip-cut${on ? " on" : ""}${placed.has(c.id) ? " placed" : ""}`}
              onPointerDown={(e) => startStripDrag(e, c.id, url)}
              title={placed.has(c.id) ? "끌어서 카메라 위치 옮기기" : "플로어 플랜으로 끌어 카메라 놓기"}
            >
              <div className="strip-thumb">
                {url ? <img src={url} alt="" draggable={false} /> : !c.strokes.length && <Icon name="photo" size={14} />}
                {c.strokes.length > 0 && <DrawLayer className="strip-draw" strokes={c.strokes} fw={110} fh={110 / c.ratio} zoom={1} />}
              </div>
              <div className="strip-meta">
                <b>{label({ id: "", kind: "camera", x: 0, y: 0, cutId: c.id })}</b>
                <span>{c.shot.size || (placed.has(c.id) ? "" : "미배치")}</span>
              </div>
            </div>
          );
        })}
      </div>
      {stripDrag && (
        <div className="drag-ghost cam" style={{ left: stripDrag.x + 10, top: stripDrag.y + 10 }}>
          <Icon name="camera" size={16} />
        </div>
      )}
    </div>
  );
}

function Handles({ item, onlyRot, onHandle }: { item: PlanItem; onlyRot?: boolean; onHandle: (e: RPointerEvent, mode: "rot" | "a" | "b" | number) => void }) {
  const dot = (x: number, y: number, mode: "rot" | "a" | "b" | number, cls = "") => (
    <circle key={String(mode)} className={`handle-dot ${cls}`} cx={x} cy={y} r={4} onPointerDown={(e) => onHandle(e, mode)} />
  );
  if (item.kind === "wall") return <g>{[dot(item.x, item.y, "a"), dot(item.x2 ?? item.x, item.y2 ?? item.y, "b")]}</g>;
  if (item.kind === "rect") {
    const c = rectCorners(item);
    const top = rotate(item.x, item.y - (item.h ?? 40) / 2 - 28, item.x, item.y, item.rot ?? 0);
    const topMid = rotate(item.x, item.y - (item.h ?? 40) / 2, item.x, item.y, item.rot ?? 0);
    return (
      <g>
        <path d={`M${c.map((p) => p.join(" ")).join("L")}Z`} className="sel-outline" />
        <path d={`M${topMid.join(" ")}L${top.join(" ")}`} className="sel-outline" />
        {!onlyRot && c.map((p, i) => dot(p[0], p[1], i, "sq"))}
        {dot(top[0], top[1], "rot", "rot")}
      </g>
    );
  }
  if (item.kind === "path" || item.kind === "text") {
    return <circle className="sel-ring" cx={item.x} cy={item.y} r={6} />;
  }
  const k = item.size ?? 1;
  const reach = item.kind === "door" ? (item.w ?? 36) + 14 : (item.kind === "person" ? 40 : 52) * k;
  const rot = item.rot ?? (item.kind === "door" ? 0 : -90);
  const [hx, hy] = rotate(item.x + reach, item.y, item.x, item.y, rot);
  return (
    <g>
      <circle className="sel-ring" cx={item.x} cy={item.y} r={(item.kind === "person" ? 13 : 16) * k} />
      <path d={`M${item.x} ${item.y}L${hx} ${hy}`} className="sel-outline" />
      {dot(hx, hy, "rot", "rot")}
    </g>
  );
}

/** 꾹 누르거나 우클릭하면 뜨는 창: 색 · 컷 연결 · 렌즈 · 이름 · 복제 · 삭제 */
function ItemPopover({
  item,
  step,
  at,
  scene,
  label,
  onClose,
  onSet,
  onRemoveStep,
  onAddStep,
  onDuplicate,
  onEdit,
  onDelete,
}: {
  item: PlanItem;
  step: number | null;
  at: { x: number; y: number };
  scene: Scene;
  label: (it: PlanItem) => string;
  onClose: () => void;
  onSet: (p: Partial<PlanItem>) => void;
  onRemoveStep: (i: number) => void;
  onAddStep: () => void;
  onDuplicate: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = at.x + 12;
    let top = at.y + 12;
    if (left + w > window.innerWidth - 8) left = at.x - w - 12;
    if (top + h > window.innerHeight - 8) top = window.innerHeight - h - 8;
    setPos({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [at.x, at.y]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      closeRef.current();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    // 이 창을 연 누르기가 끝난 다음부터 바깥 누르기를 받는다
    const t = window.setTimeout(() => window.addEventListener("pointerdown", down, true), 0);
    window.addEventListener("keydown", key, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const cuts = confirmedCuts(scene);
  const title = item.kind === "camera" ? label(item) : item.label ? `${KIND_LABEL[item.kind]} ${item.label}` : KIND_LABEL[item.kind];
  return createPortal(
    <div ref={ref} className="popover plan-pop" style={pos} onContextMenu={(e) => e.preventDefault()}>
      <div className="plan-pop-title">
        {title}
        {step !== null && <em> · 옮겨 간 자리</em>}
      </div>
      {item.kind !== "wall" && item.kind !== "text" && (
        <section className="pop-group">
          <h4 className="pop-label">색</h4>
          <div className="color-dots">
            {PLAN_COLORS.map((c, i) => (
              <button key={c} className={itemColor(item) === c ? "on" : ""} style={{ background: c }} onClick={() => onSet({ color: c })} title={COLOR_NAMES[i]} aria-label={COLOR_NAMES[i]} />
            ))}
          </div>
        </section>
      )}
      {item.kind === "camera" && (
        <>
          <section className="pop-group">
            <h4 className="pop-label">컷 연결</h4>
            <div className="chips">
              {cuts.length === 0 && <span className="pop-sub">확정된 컷이 아직 없습니다</span>}
              {cuts.map((c) => (
                <button key={c.id} className={item.cutId === c.id ? "chip on" : "chip"} onClick={() => onSet({ cutId: item.cutId === c.id ? undefined : c.id })}>
                  {label({ id: "", kind: "camera", x: 0, y: 0, cutId: c.id })}
                  {c.shot.size ? ` ${c.shot.size}` : ""}
                </button>
              ))}
            </div>
          </section>
          <section className="pop-group">
            <h4 className="pop-label">렌즈</h4>
            <div className="chips">
              {LENSES.map((l) => (
                <button key={l} className={(item.lens ?? 35) === l ? "chip on" : "chip"} onClick={() => onSet({ lens: l })}>
                  {l}mm
                </button>
              ))}
            </div>
          </section>
        </>
      )}
      <div className="plan-pop-actions">
        {["rect", "person", "text", "light", "camera"].includes(item.kind) && step === null && (
          <button className="tp-item" onClick={act(onEdit)}>
            {item.label ? "이름 고치기" : "이름 붙이기"}
          </button>
        )}
        {MOVABLE.includes(item.kind) && (
          <button className="tp-item" onClick={act(onAddStep)}>
            무빙 추가 (다음 자리)
          </button>
        )}
        <button className="tp-item" onClick={act(onDuplicate)}>
          복제
        </button>
        {step !== null && (
          <button className="tp-item" onClick={act(() => onRemoveStep(step))}>
            이 무빙 자리 지우기
          </button>
        )}
        {item.moves?.some((m) => m.bend) && (
          <button className="tp-item" onClick={act(() => onSet({ moves: item.moves!.map(({ bend: _b, bendAt: _t, ...m }) => m) }))}>
            무빙 선 곧게 펴기
          </button>
        )}
        {(item.moves?.length ?? 0) > 0 && (
          <button className="tp-item" onClick={act(() => onSet({ moves: undefined }))}>
            무빙 모두 지우기
          </button>
        )}
        <button className="tp-item danger" onClick={act(onDelete)}>
          삭제
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** 손으로 그린 동선을 덜 울퉁불퉁하게 (Ramer–Douglas–Peucker) */
function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let idx = 0;
  let max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSeg(pts[i], a, b);
    if (d > max) {
      max = d;
      idx = i;
    }
  }
  if (max <= eps) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

function distToSeg(p: [number, number], a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
