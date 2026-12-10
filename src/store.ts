/**
 * 앱 상태 한 곳. 프로젝트 데이터는 실행 취소(⌘Z) 기록을 남기고,
 * 선택·보기 같은 화면 상태는 기록하지 않는다.
 */
import { produce, type Draft } from "immer";
import { useSyncExternalStore } from "react";
import { newCut, newPage, newScene, uid, type Cut, type Project, type Scene, type ScenePage, type Sym, type TextItem } from "./model";
import { defaultDesc, frameH, nextFrameSpot } from "./layout";
import { focusWhenReady, primeKeyboard } from "./keyboard";
import { getSettings } from "./settings";

export type ImageAsset = {
  bytes: Uint8Array;
  mime: string;
  url: string;
  w: number;
  h: number;
};

export type View = "board" | "plan";

export type AppState = {
  project: Project;
  /** 문서를 연 뒤 바뀐 적이 있는지 */
  dirty: boolean;
  path: string | null;
  view: View;
  activeSceneId: string | null;
  selectedCutId: string | null;
  /** 이미지 위치를 조정 중인 컷 */
  adjustCutId: string | null;
  /** 고른 기호 */
  selectedSymId: string | null;
  /** 고른 글상자 */
  selectedTextId: string | null;
  selectedPlanId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  /** 마지막으로 저장한(또는 연) 내용. 씬 목록의 수정 점을 여기와 비교한다 */
  savedProject: Project;
  /** 마지막으로 저장한 때 (ms) */
  savedAt: number | null;
  /** 저장 상태: 자동 저장 중 · 자동 저장이 실패함 */
  saving: "idle" | "saving" | "error";
};

function initialProject(): Project {
  return { version: 1, scenes: [newScene()] };
}

const firstProject = initialProject();
let state: AppState = {
  project: firstProject,
  savedProject: firstProject,
  savedAt: null,
  saving: "idle",
  dirty: false,
  path: null,
  view: "board",
  activeSceneId: null,
  selectedCutId: null,
  adjustCutId: null,
  selectedSymId: null,
  selectedTextId: null,
  selectedPlanId: null,
  canUndo: false,
  canRedo: false,
};
state.activeSceneId = state.project.scenes[0].id;

/** 이미지는 바뀌지 않으므로 기록 밖에 둔다. */
export const images = new Map<string, ImageAsset>();

const listeners = new Set<() => void>();
const past: Project[] = [];
const future: Project[] = [];
let lastKey = "";
let lastTime = 0;
let gestureBase: Project | null = null;

function emit() {
  listeners.forEach((l) => l());
}

export function getState(): AppState {
  return state;
}

export function setUi(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  emit();
}

function commitProject(next: Project, record: boolean, key?: string) {
  if (next === state.project) return;
  if (record) {
    const now = Date.now();
    const merge = key && key === lastKey && now - lastTime < 1500;
    if (!merge) {
      past.push(state.project);
      if (past.length > 300) past.shift();
    }
    future.length = 0;
    lastKey = key ?? "";
    lastTime = now;
  }
  state = { ...state, project: next, dirty: true, canUndo: past.length > 0 || gestureBase !== null, canRedo: future.length > 0 };
  emit();
}

/**
 * 프로젝트를 고친다. key가 같은 변경이 잇달아 오면(글자 입력 등) 실행 취소 한 번으로 묶는다.
 */
export function update(recipe: (d: Draft<Project>) => void, key?: string): void {
  commitProject(produce(state.project, recipe), true, key);
}

/** 끌기 같은 연속 동작: 시작할 때 한 번 기록하고, 도중의 변화는 기록하지 않는다. */
export function beginGesture(): void {
  gestureBase = state.project;
}

export function updateLive(recipe: (d: Draft<Project>) => void): void {
  commitProject(produce(state.project, recipe), false);
}

export function endGesture(): void {
  if (gestureBase && gestureBase !== state.project) {
    past.push(gestureBase);
    future.length = 0;
    lastKey = "";
  }
  gestureBase = null;
  state = { ...state, canUndo: past.length > 0, canRedo: future.length > 0 };
  emit();
}

export function undo(): void {
  const prev = past.pop();
  if (!prev) return;
  future.push(state.project);
  lastKey = "";
  state = { ...state, project: prev, dirty: true, canUndo: past.length > 0, canRedo: true };
  fixSelection();
  emit();
}

export function redo(): void {
  const next = future.pop();
  if (!next) return;
  past.push(state.project);
  lastKey = "";
  state = { ...state, project: next, dirty: true, canUndo: true, canRedo: future.length > 0 };
  fixSelection();
  emit();
}

/** 실행 취소로 사라진 컷·씬을 가리키고 있으면 선택을 정리한다. */
function fixSelection() {
  const scenes = state.project.scenes;
  if (!scenes.some((s) => s.id === state.activeSceneId)) state = { ...state, activeSceneId: scenes[0]?.id ?? null };
  if (state.selectedCutId && !findCut(state.selectedCutId)) state = { ...state, selectedCutId: null };
  if (state.adjustCutId && !findCut(state.adjustCutId)) state = { ...state, adjustCutId: null };
  if (state.selectedSymId && !findSym(state.selectedSymId)) state = { ...state, selectedSymId: null };
  if (state.selectedTextId && !findText(state.selectedTextId)) state = { ...state, selectedTextId: null };
}

export function loadProject(project: Project, path: string | null): void {
  past.length = 0;
  future.length = 0;
  state = {
    ...state,
    project,
    path,
    dirty: false,
    savedProject: project,
    savedAt: null,
    saving: "idle",
    activeSceneId: project.scenes[0]?.id ?? null,
    selectedCutId: null,
    adjustCutId: null,
    selectedSymId: null,
  selectedTextId: null,
    selectedPlanId: null,
    canUndo: false,
    canRedo: false,
  };
  emit();
}

export function newProject(): void {
  images.clear();
  loadProject(initialProject(), null);
}

/** 저장 끝. 저장하는 사이에 또 고쳤으면(snapshot과 다르면) 수정됨은 그대로 둔다 */
export function markSaved(path: string, snapshot?: Project): void {
  const same = !snapshot || snapshot === state.project;
  state = { ...state, path, dirty: same ? false : state.dirty, savedProject: snapshot ?? state.project, savedAt: Date.now(), saving: "idle" };
  emit();
}

export function setSaving(saving: AppState["saving"]): void {
  if (state.saving === saving) return;
  state = { ...state, saving };
  emit();
}

/** 프레임을 끄는 중처럼 한 동작이 아직 끝나지 않았는지 */
export function inGesture(): boolean {
  return gestureBase !== null;
}

export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}

// ---------- 찾기 도우미 ----------

export function findCut(cutId: string): { scene: Scene; sceneIndex: number; cut: Cut; index: number } | null {
  const scenes = state.project.scenes;
  for (let si = 0; si < scenes.length; si++) {
    const i = scenes[si].cuts.findIndex((c) => c.id === cutId);
    if (i >= 0) return { scene: scenes[si], sceneIndex: si, cut: scenes[si].cuts[i], index: i };
  }
  return null;
}

export function draftScene(d: Draft<Project>, sceneId: string): Draft<Scene> | undefined {
  return d.scenes.find((s) => s.id === sceneId);
}

export function draftCut(d: Draft<Project>, cutId: string): Draft<Cut> | undefined {
  for (const s of d.scenes) {
    const c = s.cuts.find((x) => x.id === cutId);
    if (c) return c;
  }
  return undefined;
}

export function draftPage(d: Draft<Project>, sceneId: string, page: number): Draft<ScenePage> | undefined {
  return draftScene(d, sceneId)?.pages[page];
}

export function findSym(symId: string): { scene: Scene; page: number; sym: Sym } | null {
  for (const scene of state.project.scenes)
    for (let p = 0; p < scene.pages.length; p++) {
      const sym = scene.pages[p].symbols.find((x) => x.id === symId);
      if (sym) return { scene, page: p, sym };
    }
  return null;
}

export function draftSym(d: Draft<Project>, symId: string): Draft<Sym> | undefined {
  for (const s of d.scenes)
    for (const p of s.pages) {
      const x = p.symbols.find((y) => y.id === symId);
      if (x) return x;
    }
  return undefined;
}

export function findText(id: string): { scene: Scene; page: number; item: TextItem } | null {
  for (const scene of state.project.scenes)
    for (let p = 0; p < scene.pages.length; p++) {
      const item = scene.pages[p].texts.find((x) => x.id === id);
      if (item) return { scene, page: p, item };
    }
  return null;
}

export function draftText(d: Draft<Project>, id: string): Draft<TextItem> | undefined {
  for (const s of d.scenes)
    for (const p of s.pages) {
      const x = p.texts.find((y) => y.id === id);
      if (x) return x;
    }
  return undefined;
}

/** 고른 것 하나만 (컷 · 기호 · 글상자) */
export function selectOnly(kind: "cut" | "sym" | "text" | null, id: string | null, sceneId?: string): void {
  const patch: Partial<AppState> = {
    selectedCutId: kind === "cut" ? id : null,
    selectedSymId: kind === "sym" ? id : null,
    selectedTextId: kind === "text" ? id : null,
    ...(sceneId ? { activeSceneId: sceneId } : {}),
  };
  if (kind !== "cut" || state.adjustCutId !== id) patch.adjustCutId = null;
  if ((Object.keys(patch) as (keyof AppState)[]).some((k) => state[k] !== patch[k])) setUi(patch);
}

export function addText(sceneId: string, page: number, item: TextItem): void {
  update((d) => {
    draftPage(d, sceneId, page)?.texts.push(item);
  });
  selectOnly("text", item.id, sceneId);
}

export function deleteText(id: string): void {
  update((d) => {
    for (const s of d.scenes) for (const p of s.pages) p.texts = p.texts.filter((x) => x.id !== id);
  });
  if (state.selectedTextId === id) setUi({ selectedTextId: null });
}

// ---------- 자주 쓰는 동작 ----------

/** 프레임을 새로 만든다 (맨 위에 겹친다) */
export function addFrame(sceneId: string, cut: Cut): void {
  update((d) => {
    const sc = draftScene(d, sceneId);
    if (!sc) return;
    while (sc.pages.length <= cut.page) sc.pages.push(newPage());
    sc.cuts.push(cut);
  });
  setUi({ selectedCutId: cut.id, selectedSymId: null, activeSceneId: sceneId });
}

/** 씬 끝 빈자리에 기본 크기의 확정된 컷을 놓는다 (메뉴의 '컷 추가', 그림 붙이기) */
export function addCut(sceneId: string, patch?: Partial<Cut>): string {
  const s = getSettings();
  const scene = state.project.scenes.find((x) => x.id === sceneId);
  if (!scene) return "";
  const w = patch?.width ?? s.defaultWidth;
  const ratio = patch?.ratio ?? s.defaultRatio;
  const spot = nextFrameSpot(scene, w / ratio);
  const cut: Cut = { ...newCut(w, ratio, spot), confirmed: true, ...patch };
  cut.desc = defaultDesc(cut);
  addFrame(sceneId, cut);
  return cut.id;
}

export function deleteCut(cutId: string): void {
  const hit = findCut(cutId);
  if (!hit) return;
  update((d) => {
    const sc = draftScene(d, hit.scene.id);
    if (sc) sc.cuts.splice(hit.index, 1);
    // 플로어 플랜에서 이 컷과 연결된 카메라는 연결만 푼다.
    if (sc) for (const it of sc.plan) if (it.cutId === cutId) it.cutId = undefined;
  });
  setUi({ selectedCutId: null, adjustCutId: null });
}

export function duplicateCut(cutId: string): void {
  const hit = findCut(cutId);
  if (!hit) return;
  const copy: Cut = JSON.parse(JSON.stringify(hit.cut));
  copy.id = uid("c");
  copy.x += 14;
  copy.y += 14;
  update((d) => {
    draftScene(d, hit.scene.id)?.cuts.push(copy);
  });
  setUi({ selectedCutId: copy.id, selectedSymId: null });
}

export function confirmCut(cutId: string): void {
  // 확정하면 설명창도 옆에 바로 붙인다 (이미 있으면 그대로)
  update((d) => {
    const c = draftCut(d, cutId);
    if (!c) return;
    c.confirmed = true;
    if (!c.desc) c.desc = defaultDesc(c as Cut);
  });
}

/** 컷 확정 취소: 번호 · 샷 · 설명창이 숨는다 (내용은 남겨 두어 다시 확정하면 돌아온다) */
export function unconfirmCut(cutId: string): void {
  update((d) => {
    const c = draftCut(d, cutId);
    if (c) c.confirmed = false;
  });
}

export function addDesc(cutId: string): void {
  const hit = findCut(cutId);
  if (!hit || !hit.cut.confirmed || hit.cut.desc) return;
  update((d) => {
    const c = draftCut(d, cutId);
    if (c) c.desc = defaultDesc(c as Cut);
  });
  // 바로 글을 쓸 수 있게 (아이패드 키보드)
  primeKeyboard();
  focusWhenReady(() => document.querySelector<HTMLElement>(`.desc-box[data-cut-id='${cutId}'] textarea`));
}

export function deleteDesc(cutId: string): void {
  update((d) => {
    const c = draftCut(d, cutId);
    if (c) c.desc = null;
  });
}

export function addSymbol(sceneId: string, page: number, sym: Sym): void {
  update((d) => {
    draftPage(d, sceneId, page)?.symbols.push(sym);
  });
  setUi({ selectedSymId: sym.id, selectedCutId: null, activeSceneId: sceneId });
}

export function deleteSymbol(symId: string): void {
  update((d) => {
    for (const s of d.scenes) for (const p of s.pages) p.symbols = p.symbols.filter((x) => x.id !== symId);
  });
  setUi({ selectedSymId: null });
}

export function duplicateSymbol(symId: string): void {
  const hit = findSym(symId);
  if (!hit) return;
  const copy: Sym = { ...hit.sym, id: uid("y"), x1: hit.sym.x1 + 14, y1: hit.sym.y1 + 14, x2: hit.sym.x2 + 14, y2: hit.sym.y2 + 14 };
  addSymbol(hit.scene.id, hit.page, copy);
}

export function addPage(sceneId: string, at?: number): void {
  update((d) => {
    const sc = draftScene(d, sceneId);
    if (!sc) return;
    const i = Math.max(0, Math.min(at ?? sc.pages.length, sc.pages.length));
    sc.pages.splice(i, 0, newPage());
    for (const c of sc.cuts) if (c.page >= i) c.page += 1;
  });
}

/** 페이지를 지운다. 그 페이지의 프레임 · 그림 · 기호도 함께 */
export function deletePage(sceneId: string, page: number): void {
  update((d) => {
    const sc = draftScene(d, sceneId);
    if (!sc || sc.pages.length <= 1) return;
    const gone = new Set(sc.cuts.filter((c) => c.page === page).map((c) => c.id));
    sc.pages.splice(page, 1);
    sc.cuts = sc.cuts.filter((c) => !gone.has(c.id));
    for (const c of sc.cuts) if (c.page > page) c.page -= 1;
    for (const it of sc.plan) if (it.cutId && gone.has(it.cutId)) it.cutId = undefined;
  });
  setUi({ selectedCutId: null, selectedSymId: null });
}

export function addScene(atIndex: number): string {
  const scene = newScene();
  update((d) => {
    d.scenes.splice(Math.max(0, Math.min(atIndex, d.scenes.length)), 0, scene);
  });
  setUi({ activeSceneId: scene.id, selectedCutId: null });
  return scene.id;
}

export function deleteScene(sceneId: string): void {
  const scenes = state.project.scenes;
  const i = scenes.findIndex((s) => s.id === sceneId);
  if (i < 0) return;
  const next = scenes[i + 1]?.id ?? scenes[i - 1]?.id ?? null;
  update((d) => {
    d.scenes.splice(i, 1);
    if (d.scenes.length === 0) d.scenes.push(newScene());
  });
  setUi({ activeSceneId: next ?? state.project.scenes[0]?.id ?? null, selectedCutId: null });
}

export function duplicateScene(sceneId: string): void {
  const i = state.project.scenes.findIndex((s) => s.id === sceneId);
  if (i < 0) return;
  const copy: Scene = JSON.parse(JSON.stringify(state.project.scenes[i]));
  copy.id = newScene().id;
  const idMap = new Map<string, string>();
  copy.cuts = copy.cuts.map((c) => {
    const id = uid("c");
    idMap.set(c.id, id);
    return { ...c, id };
  });
  copy.pages = copy.pages.map((p) => ({ ...p, id: uid("p"), symbols: p.symbols.map((y) => ({ ...y, id: uid("y") })), texts: p.texts.map((t) => ({ ...t, id: uid("t") })) }));
  copy.plan = copy.plan.map((p) => ({ ...p, id: uid("p"), cutId: p.cutId ? idMap.get(p.cutId) : undefined }));
  update((d) => {
    d.scenes.splice(i + 1, 0, copy);
  });
  setUi({ activeSceneId: copy.id });
}

export function moveScene(sceneId: string, toIndex: number): void {
  const i = state.project.scenes.findIndex((s) => s.id === sceneId);
  if (i < 0) return;
  const target = toIndex > i ? toIndex - 1 : toIndex;
  if (target === i) return;
  update((d) => {
    const [s] = d.scenes.splice(i, 1);
    d.scenes.splice(target, 0, s);
  });
}

export { frameH };
