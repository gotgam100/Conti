/**
 * 파일 열기·저장. .conti 파일은 zip 하나에 project.json과 images/ 폴더를 담는다.
 * 맥 앱은 맥 파일 창(처음 위치는 iCloud Drive › Conti), 아이패드는 앱 안 저장·열기 창(ProjectFilesDialog),
 * 브라우저에서 개발할 때는 내려받기/파일 고르기로 대신한다.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { normalizeProject } from "./model";
import { legacyScene } from "./layout";
import { getSettings } from "./settings";
import { getState, images, inGesture, loadProject, markSaved, newProject, setSaving } from "./store";
import { registerImage } from "./imageAssets";
import { isTouchDevice } from "./platform";
import { pickProjectFile, projectFolders } from "./ProjectFilesDialog";

/** 아이패드: 맥 파일 창 대신 앱 안 저장·열기 창 (iCloud Drive › Conti / 나의 iPad › Conti) */
const inAppFiles = () => isTauri() && isTouchDevice;

/** 맥 · 윈도우 · 아이패드 경로 모두: 절대 경로인지 */
export function isAbsPath(p: string | null | undefined): p is string {
  return !!p && (p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\"));
}
function sepOf(folder: string) {
  return folder.includes("\\") && !folder.includes("/") ? "\\" : "/";
}
export function joinPath(folder: string, name: string) {
  const sep = sepOf(folder);
  return folder.endsWith(sep) ? folder + name : folder + sep + name;
}
function dirOf(path: string) {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i > 0 ? path.slice(0, i) : path;
}

export type SaveFolder = { path: string; kind: "custom" | "icloud" | "documents" | "none" };
/** 맥 · 윈도우의 기본 저장 폴더: 설정에서 고른 폴더 → iCloud Drive › Conti(맥) → 문서 › Conti */
export async function defaultSaveFolder(): Promise<SaveFolder> {
  const custom = getSettings().saveFolder;
  if (custom) return { path: custom, kind: "custom" };
  if (!isTauri()) return { path: "", kind: "none" };
  const { cloud } = await projectFolders();
  if (cloud) return { path: cloud, kind: "icloud" };
  const docs = await invoke<string>("documents_folder").catch(() => "");
  return docs ? { path: docs, kind: "documents" } : { path: "", kind: "none" };
}
/** 저장 · 열기 창이 처음 보여 줄 폴더: 지금 파일이 있는 폴더, 없으면 기본 저장 폴더 */
async function startFolder(): Promise<string> {
  const current = getState().path;
  if (isAbsPath(current)) return dirOf(current);
  return (await defaultSaveFolder()).path;
}

export function projectTitle(path: string | null): string {
  if (!path) return "제목 없음";
  const name = path.split(/[\\/]/).pop() ?? path;
  return name.replace(/\.conti$/i, "");
}

function extOf(mime: string) {
  return mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
}

export function packProject(): Uint8Array {
  const { project } = getState();
  const used = new Set<string>();
  project.scenes.forEach((s) => s.cuts.forEach((c) => c.image && used.add(c.image.id)));
  const files: Zippable = {};
  const manifest: Record<string, { file: string; mime: string; w: number; h: number }> = {};
  for (const id of used) {
    const a = images.get(id);
    if (!a) continue;
    const file = `images/${id}.${extOf(a.mime)}`;
    files[file] = [a.bytes, { level: 0 }];
    manifest[id] = { file, mime: a.mime, w: a.w, h: a.h };
  }
  files["project.json"] = strToU8(JSON.stringify({ app: "Conti", ...project, images: manifest }, null, 1));
  return zipSync(files);
}

export function unpackProject(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  const raw = JSON.parse(strFromU8(files["project.json"]));
  images.clear();
  const manifest = (raw.images ?? {}) as Record<string, { file: string; mime: string; w: number; h: number }>;
  for (const [id, m] of Object.entries(manifest)) {
    const data = files[m.file];
    if (data) registerImage(id, data, m.mime, m.w, m.h);
  }
  return normalizeProject(raw, (s) => legacyScene(s, getSettings().textSize));
}

async function writeBytes(path: string, bytes: Uint8Array) {
  await invoke("write_file", bytes, { headers: { path: encodeURIComponent(path) } });
}

async function readBytes(path: string): Promise<Uint8Array> {
  const buf = await invoke<ArrayBuffer>("read_file", { path });
  return new Uint8Array(buf);
}

function download(bytes: Uint8Array, name: string, mime: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function confirmDiscard(): Promise<boolean> {
  if (!getState().dirty) return true;
  if (isTauri()) {
    const { message } = await import("@tauri-apps/plugin-dialog");
    const r = await message("저장하지 않은 변경 사항이 있습니다. 저장할까요?", {
      title: "Conti",
      kind: "warning",
      buttons: { yes: "저장", no: "저장 안 함", cancel: "취소" },
    });
    if (r === "저장" || r === "Yes") return cmdSave();
    return r === "저장 안 함" || r === "No";
  }
  return window.confirm("저장하지 않은 변경 사항이 있습니다. 버리고 계속할까요?");
}

export async function cmdNew() {
  if (await confirmDiscard()) newProject();
}

export async function cmdOpen(path?: string) {
  if (!path && !(await confirmDiscard())) return;
  try {
    if (isTauri()) {
      let target = path;
      if (!target && inAppFiles()) {
        const picked = await pickProjectFile({ mode: "open" });
        if (!picked) return;
        target = picked;
      }
      if (!target) {
        const { open } = await import("@tauri-apps/plugin-dialog");
        const folder = await startFolder();
        const picked = await open({ multiple: false, defaultPath: folder || undefined, filters: [{ name: "Conti 콘티", extensions: ["conti"] }] });
        if (typeof picked !== "string") return;
        target = picked;
      }
      // iCloud에만 있고 아직 이 기기에 없는 파일은 먼저 받아 온다
      await invoke("download_cloud_file", { path: target });
      loadProject(unpackProject(await readBytes(target)), target);
    } else {
      const file = await new Promise<File | null>((res) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".conti";
        input.onchange = () => res(input.files?.[0] ?? null);
        input.click();
      });
      if (!file) return;
      loadProject(unpackProject(new Uint8Array(await file.arrayBuffer())), file.name);
    }
  } catch (e) {
    await showError(`파일을 열 수 없습니다.\n${e}`);
  }
}

/** 자동 저장 중에는 이 간격마다 한 번만 백업 (직접 저장은 매번) */
const AUTO_BACKUP_INTERVAL = 10 * 60 * 1000;
let lastBackup = { path: "", at: 0 };
let writing = false;

/** 백업 이름: 2026-12-10 14-03-22 (이름순 = 시간순) */
function backupStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

/** 파일에 쓰기. 덮어쓰기 전에 원래 파일을 백업 폴더(.conti-backups)에 남긴다 */
async function writeProject(target: string, auto: boolean) {
  const snapshot = getState().project;
  const bytes = packProject();
  const now = Date.now();
  const backup = !auto || lastBackup.path !== target || now - lastBackup.at > AUTO_BACKUP_INTERVAL;
  if (backup) {
    try {
      await invoke("backup_file", { path: target, stamp: backupStamp(new Date(now)), keep: getSettings().backupKeepCount });
      lastBackup = { path: target, at: now };
    } catch {
      /* 백업이 안 돼도 저장은 한다 */
    }
  }
  await writeBytes(target, bytes);
  markSaved(target, snapshot);
}

/** 자동 저장: 저장한 적 있는 콘티만, 오류 창 없이 */
export async function autoSave(): Promise<void> {
  const { path, dirty } = getState();
  if (!isTauri() || !dirty || !isAbsPath(path) || writing || inGesture()) return;
  writing = true;
  setSaving("saving");
  try {
    await writeProject(path, true);
  } catch {
    setSaving("error");
  } finally {
    writing = false;
  }
}

export async function cmdSave(saveAs = false): Promise<boolean> {
  try {
    const bytes = packProject();
    const current = getState().path;
    if (!isTauri()) {
      download(bytes, `${projectTitle(current)}.conti`, "application/zip");
      markSaved(current ?? "제목 없음.conti");
      return true;
    }
    let target = saveAs || !isAbsPath(current) ? null : current;
    if (!target && inAppFiles()) {
      const picked = await pickProjectFile({ mode: "save", name: projectTitle(current), title: saveAs ? "다른 이름으로 저장" : "저장" });
      if (!picked) return false;
      target = picked;
    }
    if (!target) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const folder = await startFolder();
      const picked = await save({
        defaultPath: folder ? joinPath(folder, `${projectTitle(current)}.conti`) : `${projectTitle(current)}.conti`,
        filters: [{ name: "Conti 콘티", extensions: ["conti"] }],
      });
      if (!picked) return false;
      target = picked.endsWith(".conti") ? picked : `${picked}.conti`;
    }
    while (writing) await new Promise((r) => setTimeout(r, 50));
    writing = true;
    try {
      await writeProject(target, false);
    } finally {
      writing = false;
    }
    return true;
  } catch (e) {
    await showError(`저장하지 못했습니다.\n${e}`);
    return false;
  }
}

export async function saveExport(bytes: Uint8Array, name: string, ext: string, label: string) {
  if (!isTauri()) {
    download(bytes, `${name}.${ext}`, ext === "pdf" ? "application/pdf" : "application/octet-stream");
    return true;
  }
  if (inAppFiles()) {
    // 아이패드: 콘티가 있는 폴더(없으면 iCloud Drive › Conti)에 바로 저장하고 알려 준다
    const { cloud, device } = await projectFolders();
    const current = getState().path;
    const folder = isAbsPath(current) ? dirOf(current) : cloud || device;
    await writeBytes(`${folder}/${name}.${ext}`, bytes);
    const where = cloud && folder.startsWith(cloud) ? "iCloud Drive › Conti" : "나의 iPad › Conti";
    const { message } = await import("@tauri-apps/plugin-dialog");
    await message(`파일 앱의 ${where} 폴더에 "${name}.${ext}"로 저장했어요.`, { title: label, kind: "info" });
    return true;
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  const folder = await startFolder();
  const picked = await save({ defaultPath: folder ? joinPath(folder, `${name}.${ext}`) : `${name}.${ext}`, filters: [{ name: label, extensions: [ext] }] });
  if (!picked) return false;
  await writeBytes(picked.endsWith(`.${ext}`) ? picked : `${picked}.${ext}`, bytes);
  return true;
}

export async function showError(message: string) {
  if (isTauri()) {
    const { message: msg } = await import("@tauri-apps/plugin-dialog");
    await msg(message, { title: "Conti", kind: "error" });
  } else window.alert(message);
}

export async function takePendingOpens(): Promise<string[]> {
  if (!isTauri()) return [];
  try {
    return await invoke<string[]>("take_pending_opens");
  } catch {
    return [];
  }
}
