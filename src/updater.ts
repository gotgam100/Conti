/**
 * 맥 자동 업데이트 (DropKick과 같은 방식, Tauri 업데이트 기능)
 *
 * - 앱을 켜고 5초 뒤 조용히, 그리고 메뉴 "Conti › 업데이트 확인…"에서 새 버전을 확인한다.
 * - 새 버전 정보는 공개 저장소 gotgam100/Conti의 최신 Release(latest.json)에서 받는다.
 * - 받은 파일은 업데이트 서명을 확인한 뒤에만 설치된다.
 * - 설치 전에 작업 중인 콘티를 저장(또는 저장 여부 질문)하고, 설치 후 앱을 다시 시작한다.
 * - 아이패드는 App Store · TestFlight로 업데이트하므로 여기서는 하지 않는다.
 */
import { isTauri } from "@tauri-apps/api/core";
import { isTouchDevice } from "./platform";
import { autoSave, confirmDiscard, isAbsPath } from "./io";
import { getState } from "./store";

let busy = false;

function supported() {
  return isTauri() && !isTouchDevice;
}

/** 설치 전에 작업 저장. 계속해도 되면 true */
async function prepare(): Promise<boolean> {
  const { dirty, path } = getState();
  if (!dirty) return true;
  if (isAbsPath(path)) {
    await autoSave();
    if (!getState().dirty) return true;
  }
  return confirmDiscard();
}

/** 새 버전 확인. quiet면 새 버전이 없거나 확인에 실패해도 아무것도 띄우지 않는다 */
export async function checkForUpdate(quiet: boolean): Promise<void> {
  if (!supported() || busy) return;
  busy = true;
  const { message } = await import("@tauri-apps/plugin-dialog");
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) {
      if (!quiet) {
        const { getVersion } = await import("@tauri-apps/api/app");
        await message(`최신 버전을 쓰고 있습니다.\n(Conti ${await getVersion()})`, { title: "업데이트 확인", kind: "info" });
      }
      return;
    }
    const notes = update.body?.trim() ? `\n\n바뀐 점\n${update.body.trim()}` : "";
    const answer = await message(
      `새 버전 ${update.version}이(가) 나왔습니다. (지금 ${update.currentVersion})${notes}\n\n지금 설치할까요? 설치하면 Conti가 다시 시작됩니다.`,
      { title: "Conti 업데이트", kind: "info", buttons: { ok: "지금 설치", cancel: "나중에" } },
    );
    if (answer !== "지금 설치" && answer !== "Ok") return;
    if (!(await prepare())) return;
    await update.downloadAndInstall();
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (error) {
    if (!quiet) {
      const detail = error instanceof Error ? error.message : String(error);
      await message(`업데이트를 확인하지 못했습니다. 인터넷 연결을 확인해 주세요.\n\n${detail}`, { title: "업데이트 확인", kind: "warning" });
    }
  } finally {
    busy = false;
  }
}

/** 켜고 5초 뒤 조용히 확인 (개발 중에는 하지 않는다) */
export function scheduleStartupUpdateCheck(): () => void {
  if (!supported() || import.meta.env.DEV) return () => {};
  const t = window.setTimeout(() => void checkForUpdate(true), 5000);
  return () => window.clearTimeout(t);
}
