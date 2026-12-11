/**
 * 우클릭 메뉴. 맥 앱에서는 맥 기본 메뉴(Tauri)를 띄우고, 아이패드와 브라우저에서는 비슷한 모양의 메뉴를 그린다.
 */
import { hasNativeMenu, keyLabel } from "./platform";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

export type MenuEntry =
  | { label: string; action: () => void; enabled?: boolean; checked?: boolean; shortcut?: string }
  | { label: string; submenu: MenuEntry[] }
  | "-";

let fallback: { x: number; y: number; items: MenuEntry[] } | null = null;
const listeners = new Set<() => void>();
const setFallback = (v: typeof fallback) => {
  fallback = v;
  listeners.forEach((l) => l());
};

export async function popupMenu(items: MenuEntry[], at?: { x: number; y: number }): Promise<void> {
  if (hasNativeMenu) {
    try {
      const { Menu, MenuItem, Submenu, PredefinedMenuItem, CheckMenuItem } = await import("@tauri-apps/api/menu");
      const build = async (list: MenuEntry[]): Promise<any[]> => {
        const out: any[] = [];
        for (const e of list) {
          if (e === "-") out.push(await PredefinedMenuItem.new({ item: "Separator" }));
          else if ("submenu" in e) out.push(await Submenu.new({ text: e.label, items: await build(e.submenu) }));
          else if (e.checked !== undefined)
            out.push(await CheckMenuItem.new({ text: e.label, checked: e.checked, enabled: e.enabled ?? true, action: e.action }));
          else
            out.push(await MenuItem.new({ text: e.label, enabled: e.enabled ?? true, action: e.action }));
        }
        return out;
      };
      const menu = await Menu.new({ items: await build(items) });
      await menu.popup();
      return;
    } catch {
      /* 네이티브 메뉴가 안 되면 아래 화면 메뉴로 */
    }
  }
  setFallback({ x: at?.x ?? 100, y: at?.y ?? 100, items });
}

/** 마우스 이벤트 위치에서 메뉴를 띄운다. */
export function contextMenu(e: { preventDefault(): void; stopPropagation(): void; clientX: number; clientY: number }, items: MenuEntry[]) {
  e.preventDefault();
  e.stopPropagation();
  void popupMenu(items, { x: e.clientX, y: e.clientY });
}

/** 요소 아래에 메뉴를 띄운다 (헤더의 낮/밤 같은 고르기 칸). */
export function menuBelow(el: HTMLElement, items: MenuEntry[]) {
  const r = el.getBoundingClientRect();
  void popupMenu(items, { x: r.left, y: r.bottom + 4 });
}

export function FallbackMenu() {
  const m = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => fallback,
  );
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [sub, setSub] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.min(m.x, window.innerWidth - r.width - 8), y: Math.min(m.y, window.innerHeight - r.height - 8) });
    setSub(null);
  }, [m]);

  useEffect(() => {
    if (!m) return;
    const close = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      setFallback(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setFallback(null);
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", close);
    };
  }, [m]);

  if (!m) return null;
  // 하위 메뉴가 화면 오른쪽 밖으로 나가면 왼쪽으로
  const menuW = ref.current?.offsetWidth ?? 250;
  const flip = pos.x + menuW * 2 + 8 > window.innerWidth;
  const render = (items: MenuEntry[], nested: boolean) =>
    items.map((e, i) => {
      if (e === "-") return <div key={i} className="fmenu-sep" />;
      if ("submenu" in e)
        return (
          <div
            key={i}
            className="fmenu-item has-sub"
            onMouseEnter={() => !nested && setSub(i)}
            // 손가락에는 마우스 올리기가 없으므로 눌러서 펼친다
            onClick={() => !nested && setSub((v) => (v === i ? null : i))}
          >
            <span className="fmenu-check" />
            <span>{e.label}</span>
            <span className="fmenu-arrow">›</span>
            {!nested && sub === i && <div className={`fmenu fmenu-sub${flip ? " flip" : ""}`}>{render(e.submenu, true)}</div>}
          </div>
        );
      return (
        <div
          key={i}
          className={`fmenu-item${e.enabled === false ? " disabled" : ""}`}
          onMouseEnter={() => !nested && setSub(null)}
          onClick={() => {
            if (e.enabled === false) return;
            setFallback(null);
            e.action();
          }}
        >
          <span className="fmenu-check">{e.checked ? "✓" : ""}</span>
          <span>{e.label}</span>
          {e.shortcut && <span className="fmenu-key">{keyLabel(e.shortcut.replace("CmdOrCtrl+", "⌘").replace("Shift+", "⇧"))}</span>}
        </div>
      );
    });
  return (
    <div ref={ref} className="fmenu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {render(m.items, false)}
    </div>
  );
}
