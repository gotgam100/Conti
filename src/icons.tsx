/**
 * SF Symbols 느낌의 선 아이콘. DropKick과 같은 규격(16×16, 선 굵기 1.3, 둥근 끝).
 */
import type { ReactNode } from "react";

export type IconName =
  | "sidebar"
  | "board"
  | "plan"
  | "plus"
  | "minus"
  | "settings"
  | "pdf"
  | "link"
  | "photo"
  | "trash"
  | "duplicate"
  | "pointer"
  | "wall"
  | "rect"
  | "door"
  | "person"
  | "camera"
  | "light"
  | "path"
  | "text"
  | "chevron"
  | "grip"
  | "film"
  | "check"
  | "close"
  | "undo"
  | "redo"
  | "folder"
  | "save"
  | "pencil"
  | "pen"
  | "marker"
  | "eraser"
  | "eyedropper"
  | "zoom"
  | "more"
  | "addCut"
  | "addScene"
  | "move"
  | "moveAll"
  | "frame"
  | "desc"
  | "symArrow"
  | "symThick"
  | "symZ"
  | "zoomPlus"
  | "tidy"
  | "symCurve"
  | "symFollow"
  | "symZoomIn"
  | "symZoomOut"
  | "symRotate";

const PATHS: Record<IconName, ReactNode> = {
  frame: (
    <>
      <rect x="2.5" y="4" width="11" height="8" rx=".6" />
      <path d="M1 2.5h2M2 1.5v2M13 13.5h2M14 12.5v2" />
    </>
  ),
  desc: (
    <>
      <rect x="1.5" y="3" width="13" height="10" rx="1.4" />
      <path d="M4 6h8M4 8.5h8M4 11h5" />
    </>
  ),
  symArrow: <path d="M2.5 13.5l10-10M7 3.5h5.5V9" />,
  symThick: <path d="M2 6.3h7V3.5L14 8l-5 4.5V9.7H2z" fill="currentColor" />,
  symZ: (
    <>
      <path d="M2 4.5l7 1.8V4.6L14 8.5l-5 2.8V9.8L2 11z" />
      <path d="M2 11v2l7-1.2v1.3l5-4.6" opacity=".6" />
    </>
  ),
  zoomPlus: (
    <>
      <circle cx="7" cy="7" r="4.6" />
      <path d="M10.4 10.4L14 14M7 4.9v4.2M4.9 7h4.2" />
    </>
  ),
  symCurve: <path d="M2.5 12.5C3 6 7.5 3.5 13 4.5M10 2.2l3 2.3-2.4 2.9" />,
  symFollow: <path d="M2 8h2.2M6 8h2.2M10 8h3.5M11 5.5L13.5 8 11 10.5" />,
  symZoomIn: <path d="M2 2l4 4M14 2l-4 4M2 14l4-4M14 14l-4-4M6 3.8V6H3.8M10 3.8V6h2.2M6 12.2V10H3.8M10 12.2V10h2.2" />,
  symZoomOut: <path d="M6 6L2 2M10 6l4-4M6 10l-4 4M10 10l4 4M2 4.2V2h2.2M14 4.2V2h-2.2M2 11.8V14h2.2M14 11.8V14h-2.2" />,
  symRotate: <path d="M13 8a5 5 0 1 1-1.6-3.7M11.6 1.8l-.1 2.7 2.7.1" />,
  sidebar: (
    <>
      <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
      <path d="M6 2.5v11M3.3 5h1M3.3 7h1" />
    </>
  ),
  board: (
    <>
      <rect x="2" y="1.5" width="12" height="13" rx="1.2" />
      <rect x="4" y="3.8" width="5" height="3" rx=".4" />
      <rect x="4" y="9" width="5" height="3" rx=".4" />
      <path d="M10.6 4.5h1.6M10.6 9.8h1.6" />
    </>
  ),
  plan: (
    <>
      <path d="M2 2.5h12v11H2z" />
      <path d="M8 2.5v5M8 10v3.5M8 7.5h3.5M2 9h3.5" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  settings: (
    <>
      <path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7" />
      <circle cx="10.5" cy="4.5" r="1.5" />
      <circle cx="5.5" cy="11.5" r="1.5" />
    </>
  ),
  pdf: (
    <>
      <path d="M3.5 1.5h6l3 3v10h-9z" />
      <path d="M9.5 1.5v3h3M8 7v5M5.8 10l2.2 2.2 2.2-2.2" />
    </>
  ),
  link: (
    <>
      <path d="M6.8 9.2a2.7 2.7 0 0 0 3.9.2l2.1-2.1a2.7 2.7 0 0 0-3.8-3.8l-.9.9" />
      <path d="M9.2 6.8a2.7 2.7 0 0 0-3.9-.2L3.2 8.7a2.7 2.7 0 0 0 3.8 3.8l.9-.9" />
    </>
  ),
  photo: (
    <>
      <rect x="1.5" y="3" width="13" height="10" rx="1.5" />
      <circle cx="5.5" cy="6.5" r="1.2" />
      <path d="M1.5 11.5l3.8-3.3 2.7 2.4 2.5-2.1 4 3.4" />
    </>
  ),
  trash: (
    <>
      <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4" />
      <path d="M6.8 6.8v4.4M9.2 6.8v4.4" />
    </>
  ),
  duplicate: (
    <>
      <rect x="5" y="5" width="9" height="9" rx="1.5" />
      <path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" />
    </>
  ),
  pointer: <path d="M3.5 2l9 5-3.8 1.2L7.4 12z" />,
  wall: (
    <>
      <path d="M2 13.5V2.5h11.5" />
      <path d="M4.5 13.5V5h9" />
    </>
  ),
  rect: <rect x="2" y="4" width="12" height="8" rx="1.5" />,
  door: (
    <>
      <path d="M2.5 13.5h11M3.5 13.5V3" />
      <path d="M3.5 3a10.5 10.5 0 0 1 10 10.5" strokeDasharray="1.6 1.6" />
    </>
  ),
  person: (
    <>
      <circle cx="8" cy="5" r="2.6" />
      <path d="M3 14a5 5 0 0 1 10 0" />
    </>
  ),
  camera: (
    <>
      <rect x="1.5" y="4.5" width="9" height="7" rx="1.5" />
      <path d="M10.5 7l4-2.2v6.4l-4-2.2" />
    </>
  ),
  light: (
    <>
      <path d="M6 13h4M6.6 14.8h2.8" />
      <path d="M8 1.5a4.3 4.3 0 0 0-2.4 7.9V11h4.8V9.4A4.3 4.3 0 0 0 8 1.5z" />
    </>
  ),
  path: (
    <>
      <path d="M2.5 13c2-6 5-2 7-6.5" strokeDasharray="1.8 1.8" />
      <path d="M9.2 3.2l3.8.8-.9 3.8" />
    </>
  ),
  text: <path d="M3 3.5h10M8 3.5v10M6 13.5h4" />,
  chevron: <path d="M4 6l4 4 4-4" />,
  grip: (
    <>
      <circle cx="6" cy="4" r=".6" />
      <circle cx="10" cy="4" r=".6" />
      <circle cx="6" cy="8" r=".6" />
      <circle cx="10" cy="8" r=".6" />
      <circle cx="6" cy="12" r=".6" />
      <circle cx="10" cy="12" r=".6" />
    </>
  ),
  film: (
    <>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      <path d="M4.5 2.5v11M11.5 2.5v11M1.5 6h3M1.5 10h3M11.5 6h3M11.5 10h3" />
    </>
  ),
  tidy: (
    <>
      <rect x="1.5" y="2" width="6" height="4" rx=".6" />
      <rect x="1.5" y="10" width="6" height="4" rx=".6" />
      <path d="M9.5 2.8h5M9.5 5.2h3.5M9.5 10.8h5M9.5 13.2h3.5" />
    </>
  ),
  check: <path d="M3 8.5l3.2 3L13 4.5" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  undo: <path d="M5.5 4.5L2.5 7.5l3 3M2.5 7.5h7a4 4 0 0 1 0 8h-1" />,
  redo: <path d="M10.5 4.5l3 3-3 3M13.5 7.5h-7a4 4 0 0 0 0 8h1" />,
  folder: <path d="M1.5 3h4L7 4.5h7.5v8h-13z" />,
  pencil: (
    <>
      <path d="M10.8 2.2l3 3L5.5 13.5 1.8 14.2l.7-3.7z" />
      <path d="M9.2 3.8l3 3" />
    </>
  ),
  pen: (
    <>
      <path d="M10.2 2l3.8 3.8-5.6 5.6-3.8-3.8z" />
      <path d="M4.6 7.6L2.4 9.8c-.5.5-.5 1.3 0 1.8l2 2c.5.5 1.3.5 1.8 0l2.2-2.2" />
      <path d="M2.6 14h4" />
    </>
  ),
  marker: (
    <>
      <path d="M9.6 2.2l4.2 4.2-6 6-4.2-4.2z" />
      <path d="M3.6 8.2L2 12.2l1.8 1.8 4-1.6" />
    </>
  ),
  move: <path d="M2 8h12M4.5 5.5L2 8l2.5 2.5M11.5 5.5L14 8l-2.5 2.5" />,
  moveAll: <path d="M8 1.5v13M1.5 8h13M6 3.5l2-2 2 2M6 12.5l2 2 2-2M3.5 6l-2 2 2 2M12.5 6l2 2-2 2" />,
  zoom: (
    <>
      <circle cx="7" cy="7" r="4.6" />
      <path d="M10.4 10.4L14 14" />
    </>
  ),
  more: (
    <>
      <circle cx="8" cy="3.5" r=".6" fill="currentColor" />
      <circle cx="8" cy="8" r=".6" fill="currentColor" />
      <circle cx="8" cy="12.5" r=".6" fill="currentColor" />
    </>
  ),
  addCut: (
    <>
      <rect x="1.5" y="3.5" width="9" height="6" rx="1" />
      <path d="M13 9.5v5M10.5 12h5" />
    </>
  ),
  addScene: (
    <>
      <path d="M2 6h9v7H2z" />
      <path d="M2 6l1.2-3 9 1.6L11 6" />
      <path d="M13.2 9.5v5M10.7 12h5" />
    </>
  ),
  eyedropper: (
    <>
      <path d="M11.2 1.9a1.8 1.8 0 0 1 2.6 2.6l-1.6 1.6.6.6-1.3 1.3-3.5-3.5 1.3-1.3.6.6z" />
      <path d="M8.6 5.8L3 11.4l-.5 2.1 2.1-.5 5.6-5.6" />
    </>
  ),
  eraser: (
    <>
      <path d="M9.4 2.4l4.2 4.2-6.8 6.8H3.6L1.8 11.6z" />
      <path d="M5.6 6.2l4.2 4.2M7.2 13.4h7" />
    </>
  ),
  save: (
    <>
      <path d="M2.5 2.5h9l2 2v9h-11z" />
      <path d="M5 2.5v3.5h5V2.5M5 13.5V9.5h6v4" />
    </>
  ),
};

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
