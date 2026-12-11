/**
 * 맥과 아이패드의 차이를 한곳에 모은다.
 * 아이패드의 WebView는 스스로를 'Macintosh'라고 소개하므로 터치 점 개수로 구분한다.
 */
import { isTauri } from "@tauri-apps/api/core";

/** 손가락으로 쓰는 기기 (아이패드) */
export const isTouchDevice = typeof navigator !== "undefined" && navigator.maxTouchPoints > 1;

/** 맥 (아이패드도 스스로를 Mac이라 소개하지만 여기선 상관없다: 단축키 표시만 쓴다) */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);

/** 단축키 글: 맥은 ⌘⇧⌥, 윈도우는 Ctrl+Shift+Alt+ ("⌘⇧N" → "Ctrl+Shift+N") */
export function keyLabel(s: string): string {
  if (isMac) return s;
  return s.replace(/⌘/g, "Ctrl+").replace(/⇧/g, "Shift+").replace(/⌥/g, "Alt+").replace(/↩/g, "Enter");
}

/** 맥 메뉴처럼 앱 바깥에 그려지는 메뉴를 쓸 수 있는가 (데스크톱 앱만. 윈도우는 창 안 메뉴 막대) */
export const hasNativeMenu = isTauri() && !isTouchDevice;

const LONG_PRESS_MS = 500;

function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  // 설명창 · 글상자는 글을 쓰는 중에만 글자 선택, 아니면 꾹 누르기 = 메뉴
  const box = el.closest(".note-box");
  if (box) return box.classList.contains("editing");
  return el.closest("input, textarea, .popover, .tool-panel, .fmenu") !== null;
}

/**
 * 손가락으로 꾹 누르면 오른쪽 클릭(contextmenu)을 보낸다.
 * 그래서 화면 곳곳의 우클릭 메뉴가 아이패드에서도 그대로 열린다.
 * 글 칸에서는 아이패드 기본 동작(글자 선택)을 그대로 둔다.
 */
export function installTouchContextMenu(): () => void {
  let timer = 0;
  let start: { x: number; y: number; target: EventTarget | null; id: number } | null = null;
  let swallowClick = false;

  const cancel = () => {
    window.clearTimeout(timer);
    start = null;
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || !e.isPrimary || isEditable(e.target)) return;
    cancel();
    start = { x: e.clientX, y: e.clientY, target: e.target, id: e.pointerId };
    timer = window.setTimeout(() => {
      if (!start) return;
      const { x, y, target } = start;
      start = null;
      swallowClick = true;
      target?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
    }, LONG_PRESS_MS);
  };
  const move = (e: PointerEvent) => {
    if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
  };
  const click = (e: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const up = () => {
    cancel();
    // 꾹 누른 뒤 손을 떼면 click이 한 번 따라오므로 그것만 삼킨다
    window.setTimeout(() => (swallowClick = false), 400);
  };

  window.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("click", click, true);
  return () => {
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("click", click, true);
  };
}

/** 아이패드에서 앱 화면 전체가 확대되는 것을 막는다. 종이 확대는 pinchZoom.ts가 따로 한다. */
export function preventPageZoom(): () => void {
  const stop = (e: Event) => e.preventDefault();
  document.addEventListener("gesturestart", stop, { passive: false });
  document.addEventListener("gesturechange", stop, { passive: false });
  return () => {
    document.removeEventListener("gesturestart", stop);
    document.removeEventListener("gesturechange", stop);
  };
}
