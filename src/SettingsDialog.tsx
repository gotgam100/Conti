/**
 * 설정 창. DropKick 설정 창과 같은 모양(맥 시스템 설정): 왼쪽 메뉴 + 오른쪽 "묶음 제목 + 둥근 카드".
 * 모양은 settings-kit.css, 부품은 settingsUi.tsx (둘 다 DropKick design/settings-kit에서 가져옴).
 */
import { useEffect, useState } from "react";
import { ALL_RATIOS, ratioLabel } from "./model";
import { CONTENT_W, GUTTER, MAX_SIDE_W } from "./layout";
import { patchSettings, resetSettings, useSettings, type AutosaveInterval, type CutNumberStyle, type PlanExport, type ThemeMode } from "./settings";
import { Group, Popup, Row, SettingsIcon, Switch, type IconName, type IconTone } from "./settingsUi";
import { isTouchDevice, keyLabel } from "./platform";
import { isTauri } from "@tauri-apps/api/core";
import { defaultSaveFolder, type SaveFolder } from "./io";
import { showHelp } from "./HelpCard";
import { showAbout } from "./AboutDialog";

/** 기본 저장 폴더 (맥 · 윈도우). 아이패드는 저장 창에서 iCloud · 이 iPad를 고른다 */
function SaveFolderRow() {
  const s = useSettings();
  const [f, setF] = useState<SaveFolder | null>(null);
  useEffect(() => {
    let live = true;
    void defaultSaveFolder().then((v) => live && setF(v));
    return () => {
      live = false;
    };
  }, [s.saveFolder]);
  const name = !f ? "…" : f.kind === "icloud" ? "iCloud Drive › Conti" : f.kind === "none" ? "정하지 않음" : f.path.split(/[\\/]/).filter(Boolean).slice(-2).join(" › ");
  const pick = async () => {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ directory: true, multiple: false, defaultPath: f?.path || undefined, title: "기본 저장 폴더" });
    if (typeof picked === "string") patchSettings({ saveFolder: picked });
  };
  const isMac = /Mac/i.test(navigator.platform);
  return (
    <Row
      icon="open"
      tone="green"
      label="기본 저장 폴더"
      info={isMac ? "처음에는 iCloud Drive의 Conti 폴더예요. 아이패드와 같은 파일을 볼 수 있어요." : "새로 저장하거나 열 때 이 폴더에서 시작해요. 처음에는 문서 › Conti 폴더예요."}
      sub={<span title={f?.path}>{name}</span>}
    >
      <span style={{ display: "inline-flex", gap: 6 }}>
        {s.saveFolder && (
          <button type="button" className="settings-btn" onClick={() => patchSettings({ saveFolder: "" })}>
            {isMac ? "iCloud로" : "기본으로"}
          </button>
        )}
        <button type="button" className="settings-btn" disabled={!isTauri()} onClick={() => void pick()}>
          바꾸기…
        </button>
      </span>
    </Row>
  );
}

type Tab = "view" | "board" | "export";

const TABS: { id: Tab; label: string; icon: IconName; tone: IconTone }[] = [
  { id: "view", label: "화면", icon: "theme", tone: "blue" },
  { id: "board", label: "콘티", icon: "board", tone: "orange" },
  { id: "export", label: "저장 · 출력", icon: "export", tone: "green" },
];

/** 4:3은 1.33:1과 같은 비율이라 둘 다 적어 준다. */
const ratioName = (r: number) => (r === 1.33 ? "1.33:1 · 4:3" : ratioLabel(r));

/** 화면 테마: 세 칸 미끄럼 스위치 (시스템 · 밝게 · 어둡게) */
function ThemeSlider({ value, onChange }: { value: ThemeMode; onChange: (v: ThemeMode) => void }) {
  const cells: { v: ThemeMode; label: string }[] = [
    { v: "system", label: isTouchDevice ? "아이패드 설정 따르기" : "맥 설정 따르기" },
    { v: "light", label: "밝게" },
    { v: "dark", label: "어둡게" },
  ];
  const i = cells.findIndex((c) => c.v === value);
  return (
    <div className="settings-theme-slider" role="radiogroup" aria-label="화면 테마">
      <span className="settings-theme-knob" style={{ transform: `translateX(${i * 28}px)` }} />
      {cells.map((c) => (
        <button key={c.v} type="button" role="radio" aria-checked={c.v === value} title={c.label} className="settings-theme-cell" onClick={() => onChange(c.v)}>
          <span className={`settings-theme-dot swatch-${c.v}`} />
        </button>
      ))}
    </div>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [tab, setTab] = useState<Tab>("view");
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const half = Math.round((CONTENT_W - GUTTER) / 2);
  const widths = [
    { value: 200, label: "작게" },
    { value: 262, label: "보통" },
    { value: half, label: "절반" },
    { value: Math.round(MAX_SIDE_W), label: "크게" },
    { value: Math.round(CONTENT_W), label: "전체 폭" },
  ];
  const zooms = [0.7, 0.9, 1, 1.1, 1.3, 1.5, 1.8, 2];
  if (!zooms.includes(s.zoom)) zooms.push(s.zoom), zooms.sort((a, b) => a - b);
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <div className="settings-mac" role="dialog" aria-label="설정" onMouseDown={(e) => e.stopPropagation()}>
        <nav className="settings-nav">
          <h1 className="settings-nav-title">설정</h1>
          {TABS.map((t) => (
            <button key={t.id} type="button" className={`settings-nav-item${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>
              <SettingsIcon name={t.icon} tone={t.tone} />
              {t.label}
            </button>
          ))}
        </nav>

        <div className="settings-main">
          <header className="settings-main-head">
            <h2>{current.label}</h2>
            <button type="button" className="settings-close" aria-label="닫기" onClick={onClose}>
              ×
            </button>
          </header>

          <div className="settings-body">
            {tab === "view" && (
              <div className="settings-section">
                <Group title="모양">
                  <Row icon="theme" tone="blue" label="화면 테마" info="앱 화면의 밝기를 골라요. 콘티 종이는 출력물과 같게 늘 흰색이에요.">
                    <ThemeSlider value={s.theme} onChange={(v) => patchSettings({ theme: v })} />
                  </Row>
                  <Row
                    icon="zoom"
                    tone="teal"
                    label="종이 크기"
                    info={isTouchDevice ? "두 손가락으로 벌리거나 오므려도 바뀌어요." : keyLabel("⌘+ / ⌘- / ⌘0 이나 트랙패드 오므리기로도 바꿀 수 있어요.")}
                  >
                    <Popup<number>
                      label="종이 크기"
                      value={s.zoom}
                      onChange={(v) => patchSettings({ zoom: v })}
                      options={zooms.map((z) => ({ value: z, label: `${Math.round(z * 100)}%` }))}
                    />
                  </Row>
                  <Row icon="line" tone="gray" label="사이드바">
                    <Switch label="사이드바" checked={s.sidebar} onChange={(v) => patchSettings({ sidebar: v })} />
                  </Row>
                </Group>
                <Group title="도움말">
                  <Row icon="hint" tone="orange" label="쓰는 법" sub="누르기 · 끌기 · 꾹 누르기 세 가지만 기억하면 돼요.">
                    <button
                      type="button"
                      className="settings-btn"
                      onClick={() => {
                        onClose();
                        showHelp();
                      }}
                    >
                      다시 보기
                    </button>
                  </Row>
                  <Row icon="hint" tone="gray" label="Conti 정보" sub="버전과 프로그램 정보">
                    <button
                      type="button"
                      className="settings-btn"
                      onClick={() => {
                        onClose();
                        showAbout();
                      }}
                    >
                      보기
                    </button>
                  </Row>
                </Group>
              </div>
            )}

            {tab === "board" && (
              <div className="settings-section">
                <Group title="새 컷">
                  <Row icon="ratio" tone="orange" label="기본 화면비" info="새로 만드는 컷의 프레임 비율이에요. 이미 있는 컷은 바뀌지 않아요.">
                    <Popup<number>
                      label="기본 화면비"
                      value={s.defaultRatio}
                      onChange={(v) => patchSettings({ defaultRatio: v })}
                      options={ALL_RATIOS.map((r) => ({ value: r.value, label: ratioName(r.value) }))}
                    />
                  </Row>
                  <Row icon="width" tone="orange" label="프레임 폭" info="‘전체 폭’이면 시나리오 칸이 프레임 아래로 내려가요.">
                    <Popup<number> label="프레임 폭" value={s.defaultWidth} onChange={(v) => patchSettings({ defaultWidth: v })} options={widths} />
                  </Row>
                </Group>

                <Group title="자주 쓰는 화면비" info="프레임 외곽선을 끌 때 켜 둔 비율 근처에 오면 딱 맞춰지고, 크기 표시가 주황색으로 바뀌어요.">
                  {ALL_RATIOS.map((r) => {
                    const on = s.snapRatios.includes(r.value);
                    return (
                      <Row key={r.value} label={ratioName(r.value)}>
                        <Switch
                          label={ratioName(r.value)}
                          checked={on}
                          onChange={(next) =>
                            patchSettings({
                              snapRatios: next ? [...s.snapRatios, r.value].sort((a, b) => a - b) : s.snapRatios.filter((x) => x !== r.value),
                            })
                          }
                        />
                      </Row>
                    );
                  })}
                </Group>

                <Group title="글자와 번호">
                  <Row icon="text" tone="purple" label="시나리오 글자 크기" info="컷 옆(아래) 설명 글자 크기예요. 페이지 나눔이 다시 계산돼요.">
                    <Popup<number>
                      label="시나리오 글자 크기"
                      value={s.textSize}
                      onChange={(v) => patchSettings({ textSize: v })}
                      options={[8.5, 9, 9.5, 10, 11].map((v) => ({ value: v, label: `${v}pt` }))}
                    />
                  </Row>
                  <Row icon="number" tone="purple" label="컷 번호 모양">
                    <Popup<CutNumberStyle>
                      label="컷 번호 모양"
                      value={s.cutNumberStyle}
                      onChange={(v) => patchSettings({ cutNumberStyle: v })}
                      options={[
                        { value: "C#", label: "C#1" },
                        { value: "#", label: "#1" },
                        { value: "none", label: "표시 안 함" },
                      ]}
                    />
                  </Row>
                  <Row icon="number" tone="purple" label="컷 번호 세기">
                    <Popup<string>
                      label="컷 번호 세기"
                      value={s.cutNumberPerScene ? "scene" : "all"}
                      onChange={(v) => patchSettings({ cutNumberPerScene: v === "scene" })}
                      options={[
                        { value: "scene", label: "씬마다 1부터" },
                        { value: "all", label: "처음부터 이어서" },
                      ]}
                    />
                  </Row>
                </Group>
              </div>
            )}

            {tab === "export" && (
              <div className="settings-section">
                <Group title="저장">
                  {!(isTauri() && isTouchDevice) && <SaveFolderRow />}
                  <Row icon="backup" tone="green" label="자동 저장" info="한 번 저장한 콘티를 고치면, 손을 멈추고 이 시간이 지난 뒤 저절로 저장해요. 아이패드에서 앱을 내려도 바로 저장해요.">
                    <Popup<AutosaveInterval>
                      label="자동 저장"
                      value={s.autosaveDelayMs}
                      onChange={(v) => patchSettings({ autosaveDelayMs: v })}
                      options={[
                        { value: 3000, label: "3초 (기본)" },
                        { value: 10000, label: "10초" },
                        { value: 30000, label: "30초" },
                        { value: 0, label: "끄기 (직접 저장)" },
                      ]}
                    />
                  </Row>
                  <Row
                    icon="backup"
                    tone="green"
                    label="백업 보관 개수"
                    info="저장할 때마다 바로 전 파일을 콘티 파일 옆 .conti-backups 폴더에 남겨요. 자동 저장 중에는 10분에 한 번씩요. 이 개수보다 많아지면 오래된 것부터 지워요."
                  >
                    <Popup<number>
                      label="백업 보관 개수"
                      value={s.backupKeepCount}
                      onChange={(v) => patchSettings({ backupKeepCount: v })}
                      options={[...new Set([10, 15, 30, 50, 100, s.backupKeepCount])]
                        .sort((a, b) => a - b)
                        .map((n) => ({ value: n, label: n === 30 ? "30개 (기본)" : `${n}개` }))}
                    />
                  </Row>
                </Group>
                <Group title="PDF">
                  <Row icon="plan" tone="green" label="플로어 플랜" info="플로어 플랜을 그린 씬만 출력해요.">
                    <Popup<PlanExport>
                      label="플로어 플랜"
                      value={s.planExport}
                      onChange={(v) => patchSettings({ planExport: v })}
                      options={[
                        { value: "after-scene", label: "각 씬 뒤에" },
                        { value: "end", label: "맨 뒤에 모아서" },
                        { value: "none", label: "출력 안 함" },
                      ]}
                    />
                  </Row>
                  <Row icon="page" tone="green" label="제목과 쪽 번호" info="페이지 아래에 작품 제목(파일 이름)과 쪽 번호를 넣어요.">
                    <Switch label="제목과 쪽 번호" checked={s.showFooter} onChange={(v) => patchSettings({ showFooter: v })} />
                  </Row>
                </Group>

                <Group title="초기화">
                  <Row icon="undo" tone="red" label="설정 초기화" danger info="모든 설정을 처음 값으로 되돌려요. 콘티 내용은 그대로예요.">
                    {confirmReset ? (
                      <>
                        <button type="button" className="settings-btn" onClick={() => setConfirmReset(false)}>
                          취소
                        </button>
                        <button type="button" className="settings-btn danger-solid" onClick={() => (resetSettings(), setConfirmReset(false))}>
                          초기화
                        </button>
                      </>
                    ) : (
                      <button type="button" className="settings-btn danger" onClick={() => setConfirmReset(true)}>
                        처음 값으로…
                      </button>
                    )}
                  </Row>
                </Group>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
