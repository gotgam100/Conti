import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Board, scrollToScene } from "./board/Board";
import { PlanView } from "./plan/PlanView";
import { Sidebar } from "./Sidebar";
import { SettingsDialog } from "./SettingsDialog";
import { FallbackMenu, menuBelow } from "./menu";
import { Icon } from "./icons";
import { patchSettings, useSettings, getSettings } from "./settings";
import { clearWrapCache } from "./layout";
import {
  addCut,
  addScene,
  deleteCut,
  deleteSymbol,
  deleteText,
  duplicateCut,
  findCut,
  getState,
  redo,
  setUi,
  undo,
  useApp,
} from "./store";
import { autoSave, cmdNew, cmdOpen, cmdSave, confirmDiscard, isAbsPath, projectTitle, saveExport, showError, takePendingOpens } from "./io";
import { insertImageCuts } from "./board/Board";
import { setCutImage } from "./board/Board";
import { hasNativeMenu, installTouchContextMenu, isMac, isTouchDevice, keyLabel, preventPageZoom } from "./platform";
import { pencilDoubleTap, setDrawTool, type Mode } from "./drawing";
import { TOOL_INFO, setToolbar, useToolbar, visibleTools, type ToolId } from "./toolbarTools";
import { ToolbarEditor, ZoomPopover } from "./ToolbarPopovers";
import { ProjectFilesDialog } from "./ProjectFilesDialog";
import { HelpCard } from "./HelpCard";
import { StatusBar } from "./StatusBar";
import { AboutDialog, showAbout } from "./AboutDialog";
import { checkForUpdate, scheduleStartupUpdateCheck } from "./updater";
import { tidyScene } from "./board/tidy";

function runTool(id: ToolId) {
  const cmd: Record<ToolId, string> = {
    zoom: "zoom_reset",
    tidy: "tidy",
    pdf: "export_pdf",
    addCut: "add_cut",
    addScene: "add_scene",
    duplicate: "duplicate",
  };
  void runCommand(cmd[id]);
}

const ZOOMS = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.65, 1.8, 2];

let openSettings: () => void = () => {};
let exporting = false;

async function exportPdf() {
  if (exporting) return;
  exporting = true;
  document.body.classList.add("busy");
  try {
    const { buildPdf } = await import("./pdf");
    const title = projectTitle(getState().path);
    const bytes = await buildPdf(title);
    await saveExport(bytes, title, "pdf", "PDF");
  } catch (e) {
    await showError(`PDF를 만들지 못했습니다.\n${e}`);
  } finally {
    exporting = false;
    document.body.classList.remove("busy");
  }
}

function zoomStep(dir: 1 | -1) {
  const z = getSettings().zoom;
  const i = ZOOMS.findIndex((v) => v >= z - 0.001);
  const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? ZOOMS.length - 1 : i) + dir))];
  patchSettings({ zoom: next });
}

export function runCommand(id: string) {
  const st = getState();
  const scene = st.project.scenes.find((s) => s.id === st.activeSceneId) ?? st.project.scenes[0];
  switch (id) {
    case "new":
      return cmdNew();
    case "open":
      return cmdOpen();
    case "save":
      return cmdSave();
    case "save_as":
      return cmdSave(true);
    case "export_pdf":
      return exportPdf();
    case "about":
      showAbout();
      break;
    case "check_update":
      void checkForUpdate(false);
      break;
    case "settings":
      return openSettings();
    case "tidy":
      if (scene) tidyScene(scene.id, getSettings().textSize);
      if (st.view !== "board") setUi({ view: "board" });
      return;
    case "undo":
      return undo();
    case "redo":
      return redo();
    case "add_cut": {
      const hit = st.selectedCutId ? findCut(st.selectedCutId) : null;
      if (hit) addCut(hit.scene.id);
      else if (scene) addCut(scene.id);
      if (st.view !== "board") setUi({ view: "board" });
      return;
    }
    case "duplicate":
      if (st.view === "plan") window.dispatchEvent(new CustomEvent("conti:duplicate"));
      else if (st.selectedCutId) duplicateCut(st.selectedCutId);
      return;
    case "add_scene": {
      const i = st.project.scenes.findIndex((s) => s.id === st.activeSceneId);
      const sid = addScene(i + 1);
      if (st.view === "board") requestAnimationFrame(() => scrollToScene(sid));
      return;
    }
    case "view_board":
      setUi({ view: "board" });
      return;
    case "view_plan":
      setUi({ view: "plan" });
      return;
    case "toggle_sidebar":
      patchSettings({ sidebar: !getSettings().sidebar });
      return;
    case "zoom_in":
      return zoomStep(1);
    case "zoom_out":
      return zoomStep(-1);
    case "zoom_reset":
      patchSettings({ zoom: 1.3 });
      return;
    case "quit":
      void (async () => {
        if (await confirmDiscard()) {
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("quit_app");
        }
      })();
      return;
  }
}

/** 브라우저에서 개발할 때만 쓰는 단축키. 앱에서는 맥 메뉴가 같은 일을 한다. */
function browserShortcut(e: KeyboardEvent): string | null {
  if (!(e.metaKey || e.ctrlKey)) return null;
  const k = e.key.toLowerCase();
  if (k === "z") return e.shiftKey ? "redo" : "undo";
  if (k === "s") return e.shiftKey ? "save_as" : "save";
  if (k === "o") return "open";
  if (k === "n") return e.shiftKey ? "add_scene" : "new";
  if (k === "e") return "export_pdf";
  if (k === "d") return "duplicate";
  if (k === "enter") return "add_cut";
  if (k === "1") return "view_board";
  if (k === "2") return "view_plan";
  if (k === "=" || k === "+") return "zoom_in";
  if (k === "-") return "zoom_out";
  if (k === "0") return "zoom_reset";
  if (k === ",") return "settings";
  return null;
}

function typingIn(t: EventTarget | null) {
  return t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable='true']");
}

export function App() {
  const settings = useSettings();
  const view = useApp((s) => s.view);

  // 아이패드: 꾹 누르면 우클릭 메뉴
  useEffect(() => (isTouchDevice ? installTouchContextMenu() : undefined), []);
  useEffect(() => (isTouchDevice ? preventPageZoom() : undefined), []);

  // 애플 펜슬 두 번 두드리기 (아이패드 Swift 플러그인이 보내 준다: src-tauri/plugins/tauri-plugin-pencil)
  useEffect(() => {
    const onTap = (e: Event) => pencilDoubleTap((e as CustomEvent<{ action?: string }>).detail?.action ?? "switchEraser");
    window.addEventListener("conti-pencil", onTap);
    return () => window.removeEventListener("conti-pencil", onTap);
  }, []);
  const path = useApp((s) => s.path);
  const dirty = useApp((s) => s.dirty);
  const [showSettings, setShowSettings] = useState(false);
  const toolbar = useToolbar();
  const [editorAt, setEditorAt] = useState<{ right: number; top: number } | null>(null);
  const [zoomAt, setZoomAt] = useState<{ center: number; top: number } | null>(null);
  const closeEditor = useCallback(() => setEditorAt(null), []);
  const closeZoom = useCallback(() => setZoomAt(null), []);
  const [, setFontTick] = useState(0);
  openSettings = () => setShowSettings(true);

  // 테마
  useEffect(() => {
    if (settings.theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", settings.theme);
  }, [settings.theme]);

  // 글꼴이 다 읽히면 줄바꿈을 다시 계산한다.
  useEffect(() => {
    void document.fonts.load("400 10px Pretendard").then(() => {
      clearWrapCache();
      setFontTick((n) => n + 1);
      setUi({});
    });
  }, []);

  // 창 제목
  useEffect(() => {
    const title = `${projectTitle(path)}${dirty ? " (수정됨)" : ""}`;
    document.title = title;
    if (isTauri())
      void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => getCurrentWindow().setTitle(title)).catch(() => {});
  }, [path, dirty]);

  // 맥 메뉴, Finder에서 연 파일, 닫기 확인
  useEffect(() => {
    if (!isTauri()) return;
    const cleanups: (() => void)[] = [];
    void (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      cleanups.push(await listen<string>("menu", (e) => runCommand(e.payload)));
      cleanups.push(
        await listen<string>("open-file", async (e) => {
          await takePendingOpens();
          if (await confirmDiscard()) await cmdOpen(e.payload);
        }),
      );
      const pending = await takePendingOpens();
      if (pending.length) await cmdOpen(pending[pending.length - 1]);
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const win = getCurrentWindow();
      cleanups.push(
        await win.onCloseRequested(async (ev) => {
          if (!getState().dirty) return;
          ev.preventDefault();
          if (await confirmDiscard()) await win.destroy();
        }),
      );
    })();
    return () => cleanups.forEach((c) => c());
  }, []);

  // 맥: 켜고 잠시 뒤 새 버전 확인
  useEffect(() => scheduleStartupUpdateCheck(), []);

  // 자동 저장: 저장한 적 있는 콘티를 고치면, 손을 멈추고 잠시 뒤 저장한다 (DropKick과 같음)
  const project = useApp((s) => s.project);
  const autosaveMs = useSettings().autosaveDelayMs;
  useEffect(() => {
    if (!isTauri() || !dirty || !isAbsPath(path) || autosaveMs <= 0) return;
    const t = window.setTimeout(() => void autoSave(), autosaveMs);
    return () => window.clearTimeout(t);
  }, [dirty, path, project, autosaveMs]);
  // 아이패드에서 앱을 내리거나 창을 가리면 바로 저장
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && getSettings().autosaveDelayMs > 0) void autoSave();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  // 키보드
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isTauri()) {
        const cmd = browserShortcut(e);
        if (cmd) {
          e.preventDefault();
          runCommand(cmd);
          return;
        }
      }
      const st = getState();
      if (st.view !== "board" || e.metaKey || e.ctrlKey) return;
      if (e.key === "Escape") {
        if (typingIn(e.target)) (e.target as HTMLElement).blur();
        const busy = st.adjustCutId;
        setUi({ adjustCutId: null, ...(busy ? {} : { selectedCutId: null, selectedSymId: null, selectedTextId: null }) });
        return;
      }
      if (typingIn(e.target)) return;
      // 도구 단축키 (V 고르기 · P 펜 · E 지우개 · F 프레임 · T 글상자 · S 기호)
      const keyMode: Record<string, Mode> = { v: "select", p: "pen", e: "eraser", f: "frame", t: "text", s: "symbol" };
      const km = keyMode[e.key.toLowerCase()];
      if (km && !e.altKey) {
        setDrawTool({ mode: km, picking: false });
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        if (st.selectedTextId) {
          e.preventDefault();
          deleteText(st.selectedTextId);
        } else if (st.selectedSymId) {
          e.preventDefault();
          deleteSymbol(st.selectedSymId);
        } else if (st.selectedCutId) {
          e.preventDefault();
          deleteCut(st.selectedCutId);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 그림 붙이기 (⌘V): 고른 컷에 넣거나, 없으면 새 컷으로
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (typingIn(e.target) || getState().view !== "board") return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      const st = getState();
      if (st.selectedCutId) void setCutImage(st.selectedCutId, file);
      else {
        const scene = st.project.scenes.find((s) => s.id === st.activeSceneId) ?? st.project.scenes[0];
        void insertImageCuts(scene.id, [file]);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // 창 밖으로 파일을 떨어뜨려 브라우저가 파일을 열어 버리지 않게
  useEffect(() => {
    const stop = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  return (
    <div className={`app${isTouchDevice ? " touch" : ""}${hasNativeMenu && isMac ? " mac" : ""}`}>
      <div className="titlebar" data-tauri-drag-region>
        <span className="titlebar-path" data-tauri-drag-region>
          {projectTitle(path)}
        </span>
        <SaveBadge />
        <span className="app-name" data-tauri-drag-region>
          Conti
        </span>
      </div>

      {/* 도구모음 (DropKick과 같은 배치): 왼쪽 = 사이드바 칸, 가운데 = 보기 전환, 오른쪽 = 도구 */}
      <div className={`toolbar${settings.sidebar ? " with-sidebar" : ""}`}>
        <div className="toolbar-left">
          <button className={`tb-btn icon${settings.sidebar ? " on" : ""}`} title={keyLabel("사이드바 (⌘⇧L)")} onClick={() => runCommand("toggle_sidebar")}>
            <Icon name="sidebar" />
          </button>
          {/* 아이패드·웹: 메뉴 막대가 없어서 설정과 파일을 여기에 둔다 (맥은 메뉴 막대) */}
          {!hasNativeMenu && (
            <>
              <button className="tb-btn icon" title="설정" onClick={() => setShowSettings(true)}>
                <Icon name="settings" />
              </button>
              <button
                className="tb-btn icon"
                title="파일"
                onClick={(e) =>
                  menuBelow(e.currentTarget, [
                    { label: "새 콘티", action: () => runCommand("new") },
                    { label: "열기…", action: () => runCommand("open") },
                    "-",
                    { label: "저장", action: () => runCommand("save") },
                    { label: "다른 이름으로 저장…", action: () => runCommand("save_as") },
                    "-",
                    { label: "PDF로 내보내기…", action: () => runCommand("export_pdf") },
                  ])
                }
              >
                <Icon name="folder" />
              </button>
            </>
          )}
        </div>
        <div className="toolbar-main">
          <span className="toolbar-balance" />
          <div className="toolbar-center">
            <button className={`tb-btn view${view === "board" ? " on" : ""}`} onClick={() => setUi({ view: "board" })} title={keyLabel("콘티 (⌘1)")}>
              <Icon name="board" size={15} /> <span className="tb-label">콘티</span>
            </button>
            <button className={`tb-btn view${view === "plan" ? " on" : ""}`} onClick={() => setUi({ view: "plan" })} title={keyLabel("플로어 플랜 (⌘2)")}>
              <Icon name="plan" size={15} /> <span className="tb-label">플로어 플랜</span>
            </button>
          </div>
          <div className="toolbar-right">
            {visibleTools(toolbar).map((id) => {
              const info = TOOL_INFO[id];
              const title = info.key ? `${info.label} (${keyLabel(info.key)})` : info.label;
              if (id === "zoom")
                return (
                  <button
                    key={id}
                    className={`tb-btn icon toolbar-zoom-button${zoomAt ? " on" : ""}`}
                    title={`${title} · ${Math.round(settings.zoom * 100)}%`}
                    onClick={(e) => {
                      if (zoomAt) return setZoomAt(null);
                      const r = e.currentTarget.getBoundingClientRect();
                      setZoomAt({ center: r.left + r.width / 2, top: r.bottom + 6 });
                    }}
                  >
                    <Icon name="zoomPlus" />
                  </button>
                );
              return (
                <button key={id} className={`tb-btn icon${id === "pdf" ? " accent" : ""}`} title={title} onClick={() => runTool(id)}>
                  <Icon name={info.icon} />
                </button>
              );
            })}
            <button
              className={`tb-btn icon toolbar-more-button${editorAt ? " on" : ""}`}
              title="도구 막대 편집"
              onClick={(e) => {
                if (editorAt) return setEditorAt(null);
                const r = e.currentTarget.getBoundingClientRect();
                setEditorAt({ right: r.right, top: r.bottom + 6 });
              }}
            >
              <Icon name="more" />
            </button>
          </div>
        </div>
      </div>

      <div className={`main${settings.sidebar ? " with-sidebar" : ""}`}>
        {settings.sidebar && <Sidebar />}
        {view === "board" ? <Board /> : <PlanView />}
      </div>
      <StatusBar />

      {/* 도구 막대 바깥에 그린다 (아이패드에서는 도구 막대가 확대돼 있어 위치가 어긋나므로) */}
      {editorAt && <ToolbarEditor entries={toolbar} anchor={editorAt} onChange={setToolbar} onClose={closeEditor} />}
      {zoomAt && (
        <ZoomPopover
          at={zoomAt}
          zoom={settings.zoom}
          onChange={(z) => patchSettings({ zoom: z })}
          onReset={() => runCommand("zoom_reset")}
          onClose={closeZoom}
        />
      )}
      <ProjectFilesDialog />
      <HelpCard />
      <AboutDialog />
      <FallbackMenu />
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
    </div>
  );
}

/** 제목 옆: 고친 뒤 저장 전이면 "수정됨" (DropKick과 같음). 저장되면 사라진다 */
function SaveBadge() {
  const dirty = useApp((s) => s.dirty);
  const saving = useApp((s) => s.saving);
  if (saving === "error") return <span className="doc-dirty error" title={keyLabel("자동 저장하지 못했어요. ⌘S로 다시 저장해 보세요.")}>저장하지 못함</span>;
  if (dirty) return <span className="doc-dirty" title="저장하지 않은 변경 사항">수정됨</span>;
  return null;
}
