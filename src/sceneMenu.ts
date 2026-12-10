import type { MenuEntry } from "./menu";
import { addCut, addPage, addScene, deleteScene, duplicateScene, setUi } from "./store";

export function sceneMenu(sceneId: string, index: number): MenuEntry[] {
  return [
    { label: "콘티 보기", action: () => setUi({ view: "board", activeSceneId: sceneId }) },
    { label: "플로어 플랜 보기", action: () => setUi({ view: "plan", activeSceneId: sceneId }) },
    "-",
    { label: "컷 추가", action: () => addCut(sceneId) },
    { label: "페이지 추가", action: () => addPage(sceneId) },
    { label: "위에 씬 추가", action: () => addScene(index) },
    { label: "아래에 씬 추가", action: () => addScene(index + 1) },
    { label: "씬 복제", action: () => duplicateScene(sceneId) },
    "-",
    { label: "씬 삭제", action: () => deleteScene(sceneId) },
  ];
}
