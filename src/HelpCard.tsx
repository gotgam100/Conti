/**
 * 처음 켤 때 한 번 보여 주는 세 줄 사용법. 설정 › 화면 › "사용법 다시 보기"로 또 볼 수 있다.
 */
import { useSyncExternalStore } from "react";
import { isTouchDevice } from "./platform";

const KEY = "conti.help.v1";
let open = (() => {
  try {
    return localStorage.getItem(KEY) !== "seen";
  } catch {
    return false;
  }
})();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showHelp() {
  open = true;
  emit();
}
function hide() {
  open = false;
  try {
    localStorage.setItem(KEY, "seen");
  } catch {
    /* 이번만 */
  }
  emit();
}

const LINES = isTouchDevice
  ? [
      ["펜슬", "로 그리고 만들어요. 무엇을 할지는 왼쪽 도구에서 골라요."],
      ["손가락", "으로 누르면 골라요. 고른 것을 끌면 옮겨지고, 모서리 손잡이로 크기를 바꿔요."],
      ["꾹 누르면", " 메뉴가 열려요. 색 · 복제 · 삭제 같은 일은 모두 여기서 해요."],
    ]
  : [
      ["누르면", " 골라요. 고른 것을 끌면 옮겨지고, 모서리 손잡이로 크기와 방향을 바꿔요."],
      ["우클릭", "하면 메뉴가 열려요. 색 · 복제 · 삭제 같은 일은 모두 여기서 해요."],
      ["왼쪽 도구", "로 프레임 · 글상자 · 기호 · 펜을 골라 종이 위에 만들어요."],
    ];

export function HelpCard() {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
  if (!on) return null;
  return (
    <div className="help-card" role="dialog" aria-label="사용법">
      <div className="help-card-title">Conti 쓰는 법</div>
      <ol>
        {LINES.map(([b, rest], i) => (
          <li key={i}>
            <b>{b}</b>
            {rest}
          </li>
        ))}
      </ol>
      <button type="button" className="settings-btn primary" onClick={hide}>
        알겠어요
      </button>
    </div>
  );
}
