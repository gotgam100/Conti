/**
 * 아이패드의 콘티 저장·열기 창 (맥은 맥 기본 파일 창을 쓴다). DropKick src/mobile/ProjectFilesDialog.tsx와 같은 방식.
 * - 열기: iCloud Drive › Conti와 이 iPad(나의 iPad › Conti)의 콘티 목록. 누르면 연다.
 * - 저장: 이름과 저장할 곳(iCloud / 이 iPad). 같은 이름이 있으면 뒤에 숫자를 붙인다.
 * io.ts가 pickProjectFile()로 부르면 뜬다.
 */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { Group, Row, SettingsIcon, type IconName, type IconTone } from "./settingsUi";

export type FileEntry = { name: string; path: string; modified: number; remote: boolean };
type Request = { mode: "open" } | { mode: "save"; name: string; title: string };
type Place = "cloud" | "device";

const DEVICE_LABEL = "나의 iPad › Conti";
const PLACE_KEY = "conti.savePlace";

let opener: ((r: Request) => Promise<string | null>) | null = null;

/** 저장할 경로나 열 파일을 고르게 한다. 취소하면 null */
export function pickProjectFile(r: Request): Promise<string | null> {
  return opener ? opener(r) : Promise.resolve(null);
}

let folderCache: Promise<{ cloud: string; device: string }> | null = null;
/** iCloud Drive › Conti 폴더와 이 기기 폴더. iCloud를 못 쓰면 cloud는 빈 글 */
export function projectFolders(): Promise<{ cloud: string; device: string }> {
  folderCache ??= Promise.all([invoke<string>("cloud_folder").catch(() => ""), invoke<string>("device_folder").catch(() => "")]).then(
    ([cloud, device]) => ({ cloud, device }),
  );
  return folderCache;
}

/** 파일 이름에 못 쓰는 글자를 빼고, 같은 이름이 있으면 " 2", " 3"… */
export function uniqueName(existing: string[], wanted: string): string {
  const base = wanted.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim() || "제목 없음";
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

function when(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const time = d.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `오늘 ${time}` : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${time}`;
}

const join = (folder: string, name: string) => `${folder.replace(/\/+$/, "")}/${name}`;

export function ProjectFilesDialog() {
  const [request, setRequest] = useState<Request | null>(null);
  const resolveRef = useRef<((path: string | null) => void) | null>(null);
  const [folders, setFolders] = useState({ cloud: "", device: "" });
  const [lists, setLists] = useState<{ cloud: FileEntry[]; device: FileEntry[] } | null>(null);
  const [name, setName] = useState("");
  const [place, setPlace] = useState<Place>("cloud");

  useEffect(() => {
    opener = (next) =>
      new Promise((resolve) => {
        resolveRef.current?.(null);
        resolveRef.current = resolve;
        setRequest(next);
      });
    return () => {
      opener = null;
    };
  }, []);

  // 창이 뜰 때마다 목록을 새로 읽는다 (맥이나 다른 기기에서 저장한 콘티도 보이게)
  useEffect(() => {
    if (!request) return;
    let alive = true;
    setLists(null);
    if (request.mode === "save") setName(request.name);
    void (async () => {
      const f = await projectFolders();
      const read = (folder: string) => (folder ? invoke<FileEntry[]>("list_projects", { folder }).catch(() => []) : Promise.resolve([]));
      const [cloud, device] = await Promise.all([read(f.cloud), read(f.device)]);
      if (!alive) return;
      setFolders(f);
      setPlace(f.cloud && localStorage.getItem(PLACE_KEY) !== "device" ? "cloud" : "device");
      setLists({ cloud, device });
    })();
    return () => {
      alive = false;
    };
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!request) return null;

  function finish(path: string | null) {
    resolveRef.current?.(path);
    resolveRef.current = null;
    setRequest(null);
  }

  const save = () => {
    const folder = place === "cloud" ? folders.cloud : folders.device;
    if (!folder || !lists) return;
    localStorage.setItem(PLACE_KEY, place);
    const existing = (place === "cloud" ? lists.cloud : lists.device).map((e) => e.name);
    finish(join(folder, `${uniqueName(existing, name)}.conti`));
  };

  const fileRows = (entries: FileEntry[]) =>
    entries.length === 0 ? (
      <Row label="저장된 콘티가 없어요" />
    ) : (
      entries.map((e) => (
        <button
          key={e.path}
          type="button"
          className="settings-row project-pick-row"
          // 열기: 누르면 연다 / 저장: 그 이름을 가져온다 (같은 이름이면 뒤에 숫자가 붙는다)
          onClick={() => (request.mode === "open" ? finish(e.path) : setName(e.name))}
        >
          <span className="settings-row-main">
            <span className="settings-row-text">
              <span className="settings-row-label">{e.name}</span>
              <span className="settings-row-sub">
                {when(e.modified)}
                {e.remote ? " · iCloud에서 받아 와요" : ""}
              </span>
            </span>
            {request.mode === "open" && (
              <span className="project-pick-chevron" aria-hidden="true">
                ›
              </span>
            )}
          </span>
        </button>
      ))
    );

  const title = request.mode === "open" ? "콘티 열기" : request.title;
  const places: { id: Place; label: string; icon: IconName; tone: IconTone }[] = [
    ...(folders.cloud ? [{ id: "cloud" as Place, label: "iCloud Drive", icon: "backup" as IconName, tone: "blue" as IconTone }] : []),
    { id: "device", label: "이 iPad", icon: "page", tone: "gray" },
  ];
  const placeTitle = place === "cloud" ? "iCloud Drive › Conti" : DEVICE_LABEL;
  const entries = lists ? (place === "cloud" ? lists.cloud : lists.device) : [];
  return (
    <div className="dialog-backdrop" onMouseDown={() => finish(null)}>
      <form
        className="settings-mac project-files"
        role="dialog"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <nav className="settings-nav">
          <h1 className="settings-nav-title">{title}</h1>
          {places.map((p) => (
            <button key={p.id} type="button" className={`settings-nav-item${place === p.id ? " active" : ""}`} onClick={() => setPlace(p.id)}>
              <SettingsIcon name={p.icon} tone={p.tone} />
              {p.label}
            </button>
          ))}
        </nav>
        <div className="settings-main">
          <header className="settings-main-head">
            <h2>{placeTitle}</h2>
            <button type="button" className="settings-close" aria-label="닫기" onClick={() => finish(null)}>
              ×
            </button>
          </header>
          <div className="settings-body">
            <div className="settings-section">
              {!lists ? (
                <p className="project-files-hint">불러오는 중…</p>
              ) : (
                <>
                  {!folders.cloud && (
                    <p className="project-files-hint">
                      iCloud Drive를 쓸 수 없어서 이 iPad만 보여요. 맥과 함께 쓰려면 설정 앱 › Apple 계정 › iCloud에서 iCloud Drive를 켜 주세요.
                    </p>
                  )}
                  {request.mode === "save" && (
                    <Group title="이름">
                      <Row label="콘티 이름">
                        <input className="settings-input dialog-row-input" aria-label="콘티 이름" value={name} onChange={(e) => setName(e.target.value)} />
                      </Row>
                    </Group>
                  )}
                  <Group title={request.mode === "save" ? "이 폴더의 콘티" : "콘티"}>{fileRows(entries)}</Group>
                </>
              )}
            </div>
          </div>
          {request.mode === "save" && (
            <div className="project-files-actions">
              <button type="button" className="settings-btn" onClick={() => finish(null)}>
                취소
              </button>
              <button type="submit" className="settings-btn primary" disabled={!lists}>
                {place === "cloud" ? "iCloud에 저장" : "이 iPad에 저장"}
              </button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
