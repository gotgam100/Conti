import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ANGLES, MOVES, SHOT_SIZES, emptyShot, type Cut } from "../model";
import { draftCut, update } from "../store";

type Props = { cut: Cut; anchor: HTMLElement; onClose: () => void };

/** 프레임 위 샷 버튼을 누르면 펼쳐지는 작은 창. 고르면 바로 반영된다. */
export function ShotPopover({ cut, anchor, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const w = ref.current?.offsetWidth ?? 300;
      const h = ref.current?.offsetHeight ?? 200;
      let left = a.right - w;
      let top = a.bottom + 6;
      if (top + h > window.innerHeight - 8) top = a.top - h - 6;
      top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      setPos({ left, top });
    };
    place();
    const scroller = anchor.closest(".desk");
    scroller?.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      scroller?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [anchor]);

  // 닫기 함수는 매번 새로 만들어지므로 ref로 들고, 리스너는 한 번만 붙인다.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.contains(t)) return;
      closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.key === "Enter" && !(e.target instanceof HTMLInputElement))) {
        e.stopImmediatePropagation();
        closeRef.current();
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [anchor]);

  const set = (fn: (s: Cut["shot"]) => void) =>
    update((d) => {
      const c = draftCut(d, cut.id);
      if (c) fn(c.shot);
    }, `shot:${cut.id}`);

  const shot = cut.shot;
  // 설명란: 마우스를 올리거나 누른 항목의 뜻
  const [hint, setHint] = useState<string | null>(null);
  const info = (v: string) => ({
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && setHint(v),
    onPointerDown: () => setHint(v),
  });
  const desc = hint ? SHOT_INFO[hint] : null;

  const chip = (v: string, on: boolean, toggle: () => void) => (
    <button key={v} className={on ? "chip on" : "chip"} {...info(v)} onClick={toggle}>
      {v}
    </button>
  );

  return createPortal(
    <div
      ref={ref}
      className="popover shot-pop"
      style={pos}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHint(null)}
    >
      <section className="pop-group">
        <h4 className="pop-label">샷 사이즈</h4>
        <div className="chips">{SHOT_SIZES.map((v) => chip(v, shot.size === v, () => set((s) => void (s.size = s.size === v ? "" : v))))}</div>
      </section>
      <section className="pop-group">
        <h4 className="pop-label">앵글</h4>
        <div className="chips">{ANGLES.map((v) => chip(v, shot.angle === v, () => set((s) => void (s.angle = s.angle === v ? "" : v))))}</div>
      </section>
      <section className="pop-group">
        <h4 className="pop-label">
          무빙 <span className="pop-sub">여러 개 고를 수 있습니다</span>
        </h4>
        <div className="chips">
          {MOVES.map((v) =>
            chip(v, shot.moves.includes(v), () =>
              set((s) => {
                s.moves = s.moves.includes(v) ? s.moves.filter((x) => x !== v) : [...s.moves, v];
              }),
            ),
          )}
        </div>
      </section>
      <section className="pop-group">
        <h4 className="pop-label">직접 입력</h4>
        <div className="pop-row">
          <input
            className="pop-input"
            value={shot.note}
            placeholder="예: → 오른쪽 PAN"
            onChange={(e) => {
              const v = e.target.value;
              set((s) => void (s.note = v));
            }}
            onKeyDown={(e) => e.key === "Enter" && onClose()}
          />
          <button
            className="pop-clear"
            onClick={() =>
              set((s) => {
                Object.assign(s, emptyShot());
              })
            }
          >
            모두 지우기
          </button>
        </div>
      </section>
      <div className={`pop-desc${desc ? "" : " empty"}`}>
        {desc ? (
          <>
            <b>{desc[0]}</b>
            <span>{desc[1]}</span>
          </>
        ) : (
          <span>항목에 마우스를 올리거나 누르면 뜻이 여기에 나옵니다.</span>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** 항목별 이름과 뜻 */
const SHOT_INFO: Record<string, [string, string]> = {
  ECU: ["익스트림 클로즈업", "눈, 입처럼 얼굴의 한 부분만 아주 크게 담습니다."],
  CU: ["클로즈업", "얼굴을 화면 가득 담아 표정과 감정을 보여 줍니다."],
  BS: ["바스트 샷", "가슴 위를 담습니다. 대화 장면에서 자주 씁니다."],
  MS: ["미디엄 샷", "허리 위를 담습니다. 몸짓과 표정을 함께 보여 줍니다."],
  KS: ["니 샷", "무릎 위를 담습니다."],
  FS: ["풀 샷", "인물의 머리부터 발끝까지 온몸을 담습니다."],
  LS: ["롱 샷", "인물과 둘레 공간을 함께 담아 자리와 관계를 보여 줍니다."],
  ELS: ["익스트림 롱 샷", "넓은 풍경 속에 인물이 작게 보입니다. 장소를 알릴 때 씁니다."],
  INS: ["인서트", "손, 물건, 글씨처럼 이야기에 필요한 작은 것을 따로 보여 줍니다."],
  OS: ["오버 더 숄더", "한 인물의 어깨 너머로 상대를 담습니다."],
  "2S": ["투 샷", "두 인물을 한 화면에 함께 담습니다."],
  POV: ["시점 샷", "인물의 눈으로 본 장면을 그대로 보여 줍니다."],
  Eye: ["아이 레벨", "눈높이에서 찍습니다. 가장 자연스럽고 중립적입니다."],
  Low: ["로우 앵글", "아래에서 올려다봅니다. 인물이 크고 강해 보입니다."],
  High: ["하이 앵글", "위에서 내려다봅니다. 인물이 작고 약해 보입니다."],
  Top: ["탑 뷰", "바로 위에서 수직으로 내려다봅니다."],
  Dutch: ["더치 앵글", "화면을 기울여 불안하거나 어긋난 느낌을 줍니다."],
  Bird: ["버즈 아이 뷰", "아주 높은 곳에서 넓게 내려다봅니다."],
  Fix: ["고정", "카메라를 움직이지 않습니다."],
  PAN: ["팬", "카메라 자리는 그대로 두고 좌우로 돌립니다."],
  TILT: ["틸트", "카메라 자리는 그대로 두고 위아래로 돌립니다."],
  Dolly: ["달리", "카메라가 피사체 쪽으로 다가가거나(인) 물러납니다(아웃)."],
  Track: ["트래킹", "움직이는 피사체를 따라 카메라가 옆으로 함께 갑니다."],
  Zoom: ["줌", "카메라는 그대로 두고 렌즈로 당기거나(인) 넓힙니다(아웃)."],
  Crane: ["크레인", "크레인·붐으로 카메라가 위아래로 크게 오르내립니다."],
  Handheld: ["핸드헬드", "손으로 들고 찍어 흔들림으로 현장감을 줍니다."],
  Steadi: ["스테디캠", "흔들림 없이 부드럽게 인물을 따라갑니다."],
  "f/i": ["페이드 인", "검은 화면에서 서서히 밝아지며 장면이 시작됩니다."],
  "f/o": ["페이드 아웃", "장면이 서서히 어두워지며 끝납니다."],
  "c/u": ["클로즈 업", "장면 안에서 피사체 쪽으로 가까이 들어갑니다."],
};
