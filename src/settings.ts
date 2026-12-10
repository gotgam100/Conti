import { useSyncExternalStore } from "react";
import { ALL_RATIOS } from "./model";

export type ThemeMode = "system" | "light" | "dark";
export type CutNumberStyle = "C#" | "#" | "none";
export type PlanExport = "none" | "after-scene" | "end";
/** 자동 저장 간격 (ms, 0 = 끄기) */
export type AutosaveInterval = 3000 | 10000 | 30000 | 0;

export type AppSettings = {
  theme: ThemeMode;
  /** 새 컷의 화면비 */
  defaultRatio: number;
  /** 새 컷의 프레임 폭(pt) */
  defaultWidth: number;
  /** 외곽선을 끌 때 달라붙는 화면비 */
  snapRatios: number[];
  /** 시나리오 글자 크기(pt) */
  textSize: number;
  cutNumberStyle: CutNumberStyle;
  /** 컷 번호를 씬마다 1부터 다시 셀지 */
  cutNumberPerScene: boolean;
  planExport: PlanExport;
  showFooter: boolean;
  zoom: number;
  sidebar: boolean;
  /** 맥 · 윈도우의 기본 저장 폴더. 빈 글이면 맥은 iCloud Drive › Conti, 윈도우는 문서 › Conti */
  saveFolder: string;
  /** 저장한 적 있는 콘티를 고치면, 손을 멈추고 이만큼 뒤 자동 저장 (0 = 끄기) */
  autosaveDelayMs: AutosaveInterval;
  /** 남겨 둘 백업 개수 (1–100) */
  backupKeepCount: number;
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  defaultRatio: 2.35,
  defaultWidth: 262,
  snapRatios: [1, 1.33, 1.85, 2, 2.35],
  textSize: 9.5,
  cutNumberStyle: "C#",
  cutNumberPerScene: true,
  planExport: "after-scene",
  showFooter: true,
  zoom: 1.3,
  sidebar: true,
  saveFolder: "",
  autosaveDelayMs: 3000,
  backupKeepCount: 30,
};

const KEY = "conti.settings.v1";

function load(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
  } catch {
    /* 깨진 설정은 무시 */
  }
  return { ...DEFAULT_SETTINGS };
}

/** 예전 버전에서 저장된, 지금은 없는 화면비를 걸러 낸다. */
function normalize(s: AppSettings): AppSettings {
  const known = (r: number) => ALL_RATIOS.some((x) => Math.abs(x.value - r) < 0.005);
  return {
    ...s,
    snapRatios: (s.snapRatios ?? []).filter(known),
    defaultRatio: known(s.defaultRatio) ? s.defaultRatio : DEFAULT_SETTINGS.defaultRatio,
    autosaveDelayMs: ([3000, 10000, 30000, 0] as number[]).includes(s.autosaveDelayMs) ? s.autosaveDelayMs : DEFAULT_SETTINGS.autosaveDelayMs,
    backupKeepCount: Math.max(1, Math.min(100, Math.round(Number(s.backupKeepCount) || 30))),
  };
}

let current = load();
const listeners = new Set<() => void>();

export function getSettings(): AppSettings {
  return current;
}

export function patchSettings(patch: Partial<AppSettings>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* 저장 공간이 없으면 이번 실행에서만 유지 */
  }
  listeners.forEach((l) => l());
}

export function resetSettings(): void {
  patchSettings({ ...DEFAULT_SETTINGS, zoom: current.zoom, sidebar: current.sidebar });
}

export function useSettings(): AppSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function cutLabel(style: CutNumberStyle, n: number): string {
  if (style === "none") return "";
  return `${style}${n}`;
}
