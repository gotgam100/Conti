import { HEADER_COLS, HEADER_TOP_ROW, confirmedCuts } from "../layout";
import { PLACES, TIMES, type Scene } from "../model";
import { draftScene, update } from "../store";
import { menuBelow, contextMenu } from "../menu";
import { sceneMenu } from "../sceneMenu";

type Props = { scene: Scene; sceneIndex: number; autoNumber: string };

function Stack({ text }: { text: string }) {
  return (
    <span className="stack">
      {Array.from(text.replace(/\s/g, "")).map((ch, i) => (
        <span key={i}>{ch}</span>
      ))}
    </span>
  );
}

/** 페이지 위 씬 헤딩. 모든 칸을 바로 고칠 수 있다. */
export function SceneHeader({ scene, sceneIndex, autoNumber }: Props) {
  const set = (fn: (s: Scene) => void, key: string) =>
    update((d) => {
      const s = draftScene(d, scene.id);
      if (s) fn(s as Scene);
    }, `${key}:${scene.id}`);

  return (
    <div
      className="scene-header"
      style={{ gridTemplateColumns: `${HEADER_COLS.num}px ${HEADER_COLS.time}px ${HEADER_COLS.place}px 1fr ${HEADER_COLS.cut}px` }}
      onContextMenu={(e) => contextMenu(e, sceneMenu(scene.id, sceneIndex))}
    >
      <div className="hd-num">
        <input
          value={scene.numberOverride}
          placeholder={autoNumber}
          onChange={(e) => {
            const v = e.target.value;
            set((s) => void (s.numberOverride = v), "num");
          }}
          title="비워 두면 순서대로 번호가 붙습니다"
        />
      </div>
      <button
        className="hd-pick"
        onClick={(e) =>
          menuBelow(
            e.currentTarget,
            TIMES.map((t) => ({ label: t, checked: scene.time === t, action: () => set((s) => void (s.time = t), "time") })),
          )
        }
      >
        <Stack text={scene.time} />
      </button>
      <button
        className="hd-pick"
        onClick={(e) =>
          menuBelow(
            e.currentTarget,
            PLACES.map((t) => ({ label: t, checked: scene.place === t, action: () => set((s) => void (s.place = t), "place") })),
          )
        }
      >
        <Stack text={scene.place} />
      </button>
      <div className="hd-mid">
        <input
          className="hd-loc"
          style={{ height: HEADER_TOP_ROW }}
          value={scene.location}
          placeholder="장소"
          onChange={(e) => {
            const v = e.target.value;
            set((s) => void (s.location = v), "loc");
          }}
        />
        <textarea
          className="hd-sum"
          rows={2}
          value={scene.summary}
          placeholder="씬 내용 요약"
          spellCheck={false}
          onChange={(e) => {
            const v = e.target.value.replace(/\n/g, " ");
            set((s) => void (s.summary = v), "sum");
          }}
        />
      </div>
      <div className="hd-cut">
        <span className="hd-cut-label">CUT</span>
        <span className="hd-cut-n">{confirmedCuts(scene).length}</span>
      </div>
    </div>
  );
}
