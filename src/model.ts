/**
 * 콘티 프로젝트 데이터 구조.
 * 좌표와 크기는 모두 A4 페이지의 pt 단위(1pt = 1/72인치)다. 화면은 이 값을 확대해서 그리고,
 * PDF는 이 값을 그대로 쓴다. 그래서 화면과 PDF가 같은 모양이 된다.
 */

export type ShotInfo = {
  /** 샷 사이즈: ECU, CU, BS, MS … */
  size: string;
  /** 앵글: Low, High … */
  angle: string;
  /** 카메라 무빙 (여러 개) */
  moves: string[];
  /** 직접 적은 메모 */
  note: string;
};

export type CutImage = {
  /** 이미지 저장소의 키 */
  id: string;
  /** 원본 픽셀 크기 */
  w: number;
  h: number;
  /** cover = 프레임 채우기, contain = 이미지 전체 보기 */
  fit: "cover" | "contain";
  /** 1 = 기본 크기, 클수록 확대 */
  zoom: number;
  /** 남는 부분 중 어디를 보여 줄지 (0 = 왼쪽/위, 1 = 오른쪽/아래) */
  ox: number;
  oy: number;
};

export type StrokeTool = "pencil" | "pen" | "marker" | "eraser";

/**
 * 프레임 안에 직접 그린 획 하나.
 * 좌표는 '프레임 폭 = 1000' 단위이고 원점은 프레임 한가운데다.
 * 그래서 프레임 폭을 바꾸면 그림도 같이 커지고, 화면비를 바꾸면 위아래가 잘리거나 드러난다.
 */
export type Stroke = {
  tool: StrokeTool;
  color: string;
  /** 기본 굵기 (같은 단위) */
  size: number;
  /** x, y, 필압(0~1)을 차례로 이어 붙인 목록 */
  pts: number[];
  /** 마우스처럼 필압이 없는 입력이면 속도로 필압을 흉내 낸다 */
  sim?: boolean;
};

/** 프레임 선 종류 */
export type LineStyle = "solid" | "thick" | "dashed" | "dotted";
export const LINE_STYLES: { value: LineStyle; label: string }[] = [
  { value: "solid", label: "실선" },
  { value: "thick", label: "두꺼운 선" },
  { value: "dashed", label: "점선" },
  { value: "dotted", label: "작은 점선" },
];

/** 설명창: 프레임 왼쪽 위 기준 위치(dx, dy)와 크기. 글은 cut.text */
/** 설명창. attach가 있으면 프레임 그 옆에 붙어서 프레임 높이를 따르고 위쪽을 맞춘다 */
export type DescBox = { dx: number; dy: number; w: number; h: number; attach?: "left" | "right" };

/**
 * 페이지 위 프레임 하나. '컷 확정'을 하면 컷 번호와 샷 · 무빙이 붙는 컷이 된다.
 * x, y는 프레임 왼쪽 위의 페이지 안 위치(pt). 크기는 폭(width)과 화면비(ratio)로 둔다.
 */
export type Cut = {
  id: string;
  /** 씬 안에서 몇 번째 페이지인지 (0부터) */
  page: number;
  x: number;
  y: number;
  width: number;
  /** 화면비 (가로 / 세로) */
  ratio: number;
  line: LineStyle;
  /** 컷 확정 여부 */
  confirmed: boolean;
  shot: ShotInfo;
  /** 설명창의 글 */
  text: string;
  desc: DescBox | null;
  image: CutImage | null;
  /** 프레임 안에 그린 그림 (프레임 좌표). 프레임과 함께 움직인다 */
  strokes: Stroke[];
};

/** 페이지 위 기호 */
export type SymbolKind = "arrow" | "thick" | "arrowZ" | "curve" | "follow" | "zoomIn" | "zoomOut" | "rotate";

/** 화살표류는 (x1,y1) → (x2,y2), 나머지는 두 점이 상자의 맞은편 모서리 */
/** rot: 상자형 기호(줌 · 회전)의 기울기(도). 선형 기호는 두 끝점이 방향이다 */
export type Sym = { id: string; kind: SymbolKind; x1: number; y1: number; x2: number; y2: number; color: string; rot?: number };

/** 페이지 위 글상자 (텍스트 도구). x, y, w, h는 pt, size는 글자 크기 */
export type TextItem = { id: string; x: number; y: number; w: number; h: number; text: string; size: number };

/** 씬의 한 페이지: 프레임 밖에 그린 그림(페이지 좌표), 기호, 글상자 */
export type ScenePage = { id: string; strokes: Stroke[]; symbols: Sym[]; texts: TextItem[] };

export type PlanKind = "wall" | "rect" | "door" | "person" | "camera" | "light" | "path" | "text";

export type PlanItem = {
  id: string;
  kind: PlanKind;
  x: number;
  y: number;
  /** wall: 끝점 */
  x2?: number;
  y2?: number;
  /** rect 크기 */
  w?: number;
  h?: number;
  /** 방향(도). 0 = 오른쪽, 90 = 아래 */
  rot?: number;
  label?: string;
  /** camera: 연결된 컷 */
  cutId?: string;
  /** camera: 렌즈 mm */
  lens?: number;
  /** path: 점 목록 (절대 좌표) */
  points?: [number, number][];
  /** 색 (비우면 종류별 기본색) */
  color?: string;
  /** 크기 배율 (인물 · 카메라 · 조명. 비우면 1) */
  size?: number;
  /** 무빙: 옮겨 가는 자리들. 원래 자리 → moves[0] → moves[1] … 를 점선으로 잇는다 */
  moves?: PlanStep[];
};

/** 무빙의 한 자리 */
export type PlanStep = {
  x: number;
  y: number;
  rot?: number;
  /** 이 자리로 오는 점선의 휨: 선 가운데가 옆으로 비켜난 거리 (+ 왼쪽, 0 · 비움 = 곧은 선) */
  bend?: number;
  /** 휨 손잡이가 놓인 곳: 앞 자리(0) ~ 이 자리(1) 사이. 비우면 가운데(0.5) */
  bendAt?: number;
};

/** 플로어 플랜 요소 색 고르기 */
export const PLAN_COLORS = ["#d4472b", "#e8762c", "#c9a227", "#2f8f6b", "#2f6fde", "#7a5bd6", "#c2185b", "#8a6d1e", "#1d1d1f", "#8a8a8a"];

export type Scene = {
  id: string;
  /** 비워 두면 순서대로 자동 번호 */
  numberOverride: string;
  /** 낮 / 밤 / 새벽 … */
  time: string;
  /** 실내 / 실외 */
  place: string;
  location: string;
  summary: string;
  /** 페이지와 프레임. 프레임의 겹치는 순서는 cuts 순서 (뒤가 위) */
  pages: ScenePage[];
  cuts: Cut[];
  plan: PlanItem[];
};

export type Project = {
  version: 1;
  scenes: Scene[];
};

export const TIMES = ["낮", "밤", "아침", "저녁", "새벽", "황혼"];
export const PLACES = ["실내", "실외", "실내외"];

export const SHOT_SIZES = ["ECU", "CU", "BS", "MS", "KS", "FS", "LS", "ELS", "INS", "OS", "2S", "POV"];
export const ANGLES = ["Eye", "Low", "High", "Top", "Dutch", "Bird"];
export const MOVES = ["Fix", "PAN", "TILT", "Dolly", "Track", "Zoom", "Crane", "Handheld", "Steadi", "f/i", "f/o", "c/u"];

/** 앱에서 고를 수 있는 화면비. 1.33:1과 4:3은 같은 비율이라 하나로 둔다. */
export const ALL_RATIOS: { value: number; label: string }[] = [
  { value: 1, label: "1:1" },
  { value: 1.33, label: "4:3" },
  { value: 1.85, label: "1.85:1" },
  { value: 2, label: "2:1" },
  { value: 2.35, label: "2.35:1" },
];

export const PERSON_COLORS = ["#d4472b", "#2f8f6b", "#7a5bd6", "#c2185b", "#3b6fb6", "#8a6d1e"];

let counter = 0;
export function uid(prefix = ""): string {
  counter += 1;
  return prefix + Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 6);
}

export function emptyShot(): ShotInfo {
  return { size: "", angle: "", moves: [], note: "" };
}

export function newCut(width: number, ratio: number, at?: { page: number; x: number; y: number }): Cut {
  return {
    id: uid("c"),
    page: at?.page ?? 0,
    x: at?.x ?? 34,
    y: at?.y ?? 120,
    width,
    ratio,
    line: "solid",
    confirmed: false,
    shot: emptyShot(),
    text: "",
    desc: null,
    image: null,
    strokes: [],
  };
}

export function newPage(): ScenePage {
  return { id: uid("p"), strokes: [], symbols: [], texts: [] };
}

export function newScene(): Scene {
  return {
    id: uid("s"),
    numberOverride: "",
    time: "낮",
    place: "실내",
    location: "",
    summary: "",
    pages: [newPage()],
    cuts: [],
    plan: [],
  };
}

export function sceneNumber(project: Project, index: number): string {
  const s = project.scenes[index];
  return s.numberOverride.trim() || String(index + 1);
}

export function shotLabel(shot: ShotInfo): string {
  const head = [shot.size, shot.angle].filter(Boolean).join(" / ");
  const tail = [...shot.moves, shot.note.trim()].filter(Boolean).join(" ");
  if (head && tail) return `${head} · ${tail}`;
  return head || tail;
}

/** 렌즈 mm → 수평 화각(도). 슈퍼 35 센서 폭 24.9mm 기준. */
export function lensToFov(mm: number): number {
  return (2 * Math.atan(24.9 / (2 * mm)) * 180) / Math.PI;
}

export function ratioLabel(r: number): string {
  const hit = ALL_RATIOS.find((x) => Math.abs(x.value - r) < 0.005);
  return hit ? hit.label : `${String(Math.round(r * 100) / 100)}:1`;
}

/** 저장된 JSON을 읽을 때 빠진 값을 채운다. 예전(컷이 줄지어 놓이던) 파일은 새 방식으로 바꾼다. */
export function normalizeProject(raw: unknown, legacy?: (scene: any) => Scene): Project {
  const p = (raw ?? {}) as Partial<Project>;
  const scenes = Array.isArray(p.scenes) ? p.scenes : [];
  return {
    version: 1,
    scenes: scenes.map((s0: any) => {
      if (legacy && !Array.isArray(s0.pages)) return legacy(s0);
      const s = { ...newScene(), ...s0 } as Scene;
      const pages = (s.pages?.length ? s.pages : [newPage()]).map((pg) => ({ ...newPage(), ...pg, strokes: pg.strokes ?? [], symbols: pg.symbols ?? [], texts: pg.texts ?? [] }));
      return {
        ...s,
        pages,
        cuts: (s.cuts ?? []).map((c) => ({
          ...newCut(260, 2.35),
          ...c,
          page: Math.max(0, Math.min(pages.length - 1, c.page ?? 0)),
          shot: { ...emptyShot(), ...(c.shot ?? {}) },
          strokes: c.strokes ?? [],
        })),
        plan: s.plan ?? [],
      };
    }),
  };
}
