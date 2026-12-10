/**
 * 도구 막대 오른쪽 버튼 고르기 (도구 막대 끝 ⋮ → 도구 막대 편집). DropKick src/toolbar/toolbarTools.ts와 같은 방식.
 * 어떤 버튼을 어떤 순서로 보일지 이 기기에 기억한다.
 */
import { useSyncExternalStore } from "react";
import type { IconName } from "./icons";

export type ToolId = "zoom" | "tidy" | "pdf" | "addCut" | "addScene" | "duplicate";

export const TOOL_INFO: Record<ToolId, { label: string; icon: IconName; key?: string }> = {
  zoom: { label: "확대 · 축소", icon: "zoomPlus" },
  tidy: { label: "정렬", icon: "tidy" },
  pdf: { label: "PDF 내보내기", icon: "pdf", key: "⌘E" },
  addCut: { label: "컷 추가", icon: "addCut", key: "⌘↩" },
  addScene: { label: "새 씬", icon: "addScene", key: "⌘⇧N" },
  duplicate: { label: "복제", icon: "duplicate", key: "⌘D" },
};

/** 편집 창에 처음 보이는 순서 */
export const ALL_TOOLS: readonly ToolId[] = ["zoom", "tidy", "pdf", "addCut", "addScene", "duplicate"];
const DEFAULT_ON: ReadonlySet<ToolId> = new Set<ToolId>(["zoom", "tidy"]);
export const MAX_TOOLS = 6;

export type ToolEntry = { id: ToolId; on: boolean };
export const DEFAULT_TOOLBAR: readonly ToolEntry[] = ALL_TOOLS.map((id) => ({ id, on: DEFAULT_ON.has(id) }));

const isTool = (v: unknown): v is ToolId => typeof v === "string" && (ALL_TOOLS as readonly string[]).includes(v);

/** 모르는 도구·겹친 도구는 버리고, 빠진 도구는 꺼진 채 끝에 붙인다 */
export function normalizeToolbar(raw: unknown): ToolEntry[] {
  if (!Array.isArray(raw)) return DEFAULT_TOOLBAR.map((t) => ({ ...t }));
  const out: ToolEntry[] = [];
  const seen = new Set<ToolId>();
  let onCount = 0;
  for (const item of raw) {
    const id = item && typeof item === "object" ? (item as { id?: unknown }).id : undefined;
    if (!isTool(id) || seen.has(id)) continue;
    seen.add(id);
    const on = (item as { on?: unknown }).on === true && onCount < MAX_TOOLS;
    if (on) onCount++;
    out.push({ id, on });
  }
  for (const id of ALL_TOOLS) if (!seen.has(id)) out.push({ id, on: false });
  return out;
}

export const visibleTools = (entries: readonly ToolEntry[]): ToolId[] => entries.filter((t) => t.on).map((t) => t.id);

export function toggleTool(entries: readonly ToolEntry[], id: ToolId): ToolEntry[] {
  const target = entries.find((t) => t.id === id);
  if (!target) return [...entries];
  if (!target.on && visibleTools(entries).length >= MAX_TOOLS) return [...entries];
  return entries.map((t) => (t.id === id ? { ...t, on: !t.on } : t));
}

export function moveTool(entries: readonly ToolEntry[], from: number, to: number): ToolEntry[] {
  const next = [...entries];
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}

// v2: 기본이 확대 · 축소와 정렬만으로 바뀌어 예전 기억은 쓰지 않는다
const KEY = "conti.toolbar.v2";
let current: ToolEntry[] = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    return normalizeToolbar(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeToolbar(null);
  }
})();
const listeners = new Set<() => void>();

export function setToolbar(entries: ToolEntry[]) {
  current = entries;
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    /* 이번 실행 동안만 */
  }
  listeners.forEach((l) => l());
}

export function useToolbar(): ToolEntry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
