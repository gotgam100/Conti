/** 그리는 중인 것(획 · 새 프레임 상자 · 새 기호)을 화면에 미리 보여 주기 위한 작은 저장소. 실행 취소 기록에는 남지 않는다. */
import { useSyncExternalStore } from "react";
import type { Stroke, Sym } from "../model";
import type { Rect } from "../layout";

export type Live = {
  sceneId: string;
  part: number;
  /** 페이지 좌표의 획 (지우개 포함) */
  stroke?: Stroke;
  /** 펜 획이 붙을 프레임 (null이면 페이지) */
  target?: string | null;
  /** 프레임 도구로 끄는 상자 */
  rect?: Rect & { ratio: string; width: string; fav: boolean };
  /** 기호 도구로 끄는 기호 */
  sym?: Sym;
} | null;

let live: Live = null;
const listeners = new Set<() => void>();

export function getLive(): Live {
  return live;
}

export function setLive(v: Live) {
  live = v;
  listeners.forEach((l) => l());
}

/** 이 페이지의 미리 보기만 */
export function useLive(sceneId: string, part: number): Live {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (live && live.sceneId === sceneId && live.part === part ? live : null),
  );
}
