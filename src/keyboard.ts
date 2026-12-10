/**
 * 아이패드에서 글 칸을 눌렀을 때 키보드가 뜨게 하기.
 * iOS는 사용자가 누른 그 순간(이벤트 처리 중)에 focus()한 글 칸에만 키보드를 띄운다.
 * 글 칸이 아직 화면에 없으면(새로 만드는 글상자 등) 숨은 칸에 먼저 초점을 주고, 그려진 뒤 진짜 칸으로 옮긴다.
 */
let proxy: HTMLTextAreaElement | null = null;

export function primeKeyboard(): void {
  if (!proxy) {
    proxy = document.createElement("textarea");
    proxy.setAttribute("aria-hidden", "true");
    proxy.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none;";
    document.body.appendChild(proxy);
  }
  proxy.focus({ preventScroll: true });
}

/** 그려진 뒤 글 칸으로 초점을 옮긴다 (몇 번 시도) */
export function focusWhenReady(find: () => HTMLElement | null, tries = 12): void {
  const el = find();
  if (el) {
    el.focus({ preventScroll: true });
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) el.selectionStart = el.selectionEnd = el.value.length;
    return;
  }
  if (tries > 0) requestAnimationFrame(() => focusWhenReady(find, tries - 1));
}
