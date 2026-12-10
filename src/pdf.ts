/**
 * A4 PDF 만들기. 화면과 같은 배치 계산(layout.ts)과 같은 도형(plan/shapes.ts)을 쓴다.
 */
import { LineCapStyle, PDFDocument, degrees, rgb, type PDFFont, type PDFPage, type Color } from "pdf-lib";
import { renderStrokes } from "./drawing";
import fontkit from "@pdf-lib/fontkit";
import {
  CONTENT_W,
  FOOTER_Y,
  HEADER_COLS,
  HEADER_H,
  HEADER_TOP_ROW,
  LABEL_H,
  M_SIDE,
  M_TOP,
  PAGE_H,
  PAGE_W,
  headerMidW,
  lineHeight,
  paginate,
  summaryLines,
  cutLabels,
  confirmedCuts,
  descLayout,
  boxLayout,
  frameRect,
  DESC_PAD,
  type PageLayout,
} from "./layout";
import { shotLabel, type Cut, type Stroke, type Sym } from "./model";
import { symbolShape } from "./symbols";
import { getSettings } from "./settings";
import { getState, images } from "./store";
import { imagePlacement } from "./imageAssets";
import { itemAllPrims, planHeaderPrims, planLegendPrims, type Prim } from "./plan/shapes";
import { cameraLabeler } from "./plan/PlanView";

function hex(c: string): Color {
  const n = parseInt(c.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const BLACK = rgb(0.07, 0.07, 0.07);
const GRAY = hex("#bdbdbd");

type Fonts = { regular: PDFFont; bold: PDFFont };

/** 위가 0인 좌표로 글을 쓴다. y는 글자 바탕선. */
function text(page: PDFPage, s: string, x: number, y: number, size: number, font: PDFFont, color: Color = BLACK, anchor: "start" | "middle" | "end" = "start") {
  if (!s) return;
  const w = font.widthOfTextAtSize(s, size);
  const dx = anchor === "middle" ? -w / 2 : anchor === "end" ? -w : 0;
  page.drawText(s, { x: x + dx, y: PAGE_H - y, size, font, color });
}

function rect(page: PDFPage, x: number, y: number, w: number, h: number, opts: { fill?: Color; border?: Color; bw?: number }) {
  page.drawRectangle({
    x,
    y: PAGE_H - y - h,
    width: w,
    height: h,
    color: opts.fill,
    borderColor: opts.border,
    borderWidth: opts.border ? (opts.bw ?? 1) : 0,
  });
}

/** 프레임 선 (선 종류대로) */
function frameBorder(page: PDFPage, cut: Cut) {
  const r = frameRect(cut);
  const thick = cut.line === "thick";
  const bw = thick ? 2.2 : 1;
  const dash = cut.line === "dashed" ? [5, 3] : cut.line === "dotted" ? [0.1, 2.6] : undefined;
  page.drawRectangle({
    x: r.x + bw / 2,
    y: PAGE_H - r.y - r.h + bw / 2,
    width: r.w - bw,
    height: r.h - bw,
    borderColor: BLACK,
    borderWidth: bw,
    borderDashArray: dash,
    borderLineCap: cut.line === "dotted" ? LineCapStyle.Round : undefined,
  });
}

/** 기호: 화면과 같은 SVG 경로 */
function drawSymbol(page: PDFPage, s: Sym, fonts: Fonts) {
  const sh = symbolShape(s);
  const col = hex(s.color);
  for (const p of sh.paths)
    page.drawSvgPath(p.d, {
      x: 0,
      y: PAGE_H,
      ...(p.fill ? { color: p.fillColor ? hex(p.fillColor) : col, opacity: p.fill } : {}),
      ...(p.width ? { borderColor: col, borderWidth: p.width, borderDashArray: p.dash, borderLineCap: LineCapStyle.Round } : {}),
    });
  if (sh.label) {
    const size = 7.5;
    const w = fonts.bold.widthOfTextAtSize(sh.label.text, size);
    const a = (sh.label.angle * Math.PI) / 180;
    // 글 가운데가 (x, y)에 오도록, 화면과 같은 각도로
    const x = sh.label.x - (Math.cos(a) * w) / 2 + Math.sin(a) * size * 0.35;
    const y = sh.label.y - (Math.sin(a) * w) / 2 - Math.cos(a) * size * 0.35;
    page.drawText(sh.label.text, { x, y: PAGE_H - y, size, font: fonts.bold, color: col, rotate: degrees(-sh.label.angle) });
  }
}

/** 페이지에 바로 그린 그림 (프레임 밖) → 투명 PNG */
async function pageInk(strokes: readonly Stroke[]): Promise<Uint8Array | null> {
  if (!strokes.length) return null;
  const scale = 3;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(PAGE_W * scale);
  canvas.height = Math.round(PAGE_H * scale);
  const c = canvas.getContext("2d")!;
  c.scale(scale, scale);
  renderStrokes(c, strokes, PAGE_W, PAGE_H);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

function line(page: PDFPage, x1: number, y1: number, x2: number, y2: number, w = 0.75) {
  page.drawLine({ start: { x: x1, y: PAGE_H - y1 }, end: { x: x2, y: PAGE_H - y2 }, thickness: w, color: BLACK });
}

/** 프레임 모양 그대로 잘라 낸 그림 (300dpi 정도). 이미지 위에 직접 그린 그림을 겹친다. */
async function croppedImage(cut: Cut, fw: number, fh: number): Promise<Uint8Array | null> {
  const img = cut.image;
  const asset = img && images.get(img.id);
  if (!asset && !cut.strokes.length) return null;
  const scale = 4;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(fw * scale);
  canvas.height = Math.round(fh * scale);
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  if (img && asset) {
    const bmp = await createImageBitmap(new Blob([asset.bytes as BlobPart], { type: asset.mime }));
    const p = imagePlacement(img, fw, fh);
    c.imageSmoothingQuality = "high";
    c.drawImage(bmp, p.x * scale, p.y * scale, p.w * scale, p.h * scale);
    bmp.close();
  }
  if (cut.strokes.length) {
    // 지우개가 이미지까지 지우지 않도록 그림은 따로 그린 뒤 겹친다
    const layer = document.createElement("canvas");
    layer.width = canvas.width;
    layer.height = canvas.height;
    const lc = layer.getContext("2d")!;
    lc.scale(scale, scale);
    renderStrokes(lc, cut.strokes, fw, fh);
    c.drawImage(layer, 0, 0);
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

function drawHeader(page: PDFPage, layout: PageLayout, f: Fonts) {
  const { scene, sceneNumber } = layout;
  const x0 = M_SIDE;
  const y0 = M_TOP;
  const { num, time, place, cut } = HEADER_COLS;
  const mid = headerMidW();
  rect(page, x0, y0, num, HEADER_H, { fill: BLACK });
  rect(page, x0 + num, y0, time + place, HEADER_H, { fill: GRAY });
  rect(page, x0 + CONTENT_W - cut, y0, cut, HEADER_H, { fill: BLACK });
  rect(page, x0, y0, CONTENT_W, HEADER_H, { border: BLACK, bw: 1.2 });
  line(page, x0 + num + time, y0, x0 + num + time, y0 + HEADER_H);
  line(page, x0 + num + time + place, y0, x0 + num + time + place, y0 + HEADER_H);
  line(page, x0 + num + time + place, y0 + HEADER_TOP_ROW, x0 + num + time + place + mid, y0 + HEADER_TOP_ROW);

  const white = rgb(1, 1, 1);
  const numSize = sceneNumber.length > 3 ? 16 : 24;
  text(page, sceneNumber, x0 + num / 2, y0 + HEADER_H / 2 + numSize * 0.36, numSize, f.regular, white, "middle");
  const stack = (s: string, cx: number) => {
    const chars = Array.from(s.replace(/\s/g, ""));
    const lh = 11;
    const top = y0 + HEADER_H / 2 - ((chars.length - 1) * lh) / 2 + 3.3;
    chars.forEach((ch, i) => text(page, ch, cx, top + i * lh, 9, f.regular, BLACK, "middle"));
  };
  stack(scene.time, x0 + num + time / 2);
  stack(scene.place, x0 + num + time + place / 2);
  const mx = x0 + num + time + place;
  text(page, scene.location, mx + mid / 2, y0 + HEADER_TOP_ROW / 2 + 4, 11, f.bold, BLACK, "middle");
  const lines = summaryLines(scene.summary, mid);
  const sh = HEADER_H - HEADER_TOP_ROW;
  const st = y0 + HEADER_TOP_ROW + sh / 2 - ((lines.length - 1) * 11) / 2 + 2.8;
  lines.forEach((l, i) => text(page, l, mx + mid / 2, st + i * 11, 8, f.regular, BLACK, "middle"));
  const cx = x0 + CONTENT_W - cut / 2;
  text(page, "CUT", cx, y0 + 20, 9, f.bold, white, "middle");
  text(page, String(confirmedCuts(scene).length), cx, y0 + 37, 15, f.regular, white, "middle");
}

function drawPrims(page: PDFPage, prims: Prim[], f: Fonts) {
  for (const p of prims) {
    if (p.t === "text") {
      text(page, p.text, p.x, p.y, p.size, p.bold ? f.bold : f.regular, hex(p.color), p.anchor);
      continue;
    }
    page.drawSvgPath(p.d, {
      x: 0,
      y: PAGE_H,
      color: p.fill ? hex(p.fill) : undefined,
      opacity: p.fill ? (p.fillOpacity ?? 1) : undefined,
      borderColor: p.stroke ? hex(p.stroke) : undefined,
      borderOpacity: p.stroke ? (p.strokeOpacity ?? 1) : undefined,
      borderWidth: p.stroke ? (p.width ?? 1) : undefined,
      borderDashArray: p.dash,
      borderLineCap: 1,
    });
  }
}

export async function buildPdf(title: string): Promise<Uint8Array> {
  const settings = getSettings();
  const { project } = getState();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(title);
  doc.setCreator("Conti");
  const load = async (name: string) => new Uint8Array(await (await fetch(`/fonts/${name}`)).arrayBuffer());
  const fonts: Fonts = {
    // fontkit의 서브셋은 Pretendard 글리프를 빠뜨리므로 글꼴 전체를 넣는다(압축되어 저장됨).
    regular: await doc.embedFont(await load("Pretendard-Regular.ttf")),
    bold: await doc.embedFont(await load("Pretendard-Bold.ttf")),
  };
  const pages = paginate(project, settings, settings.planExport);
  const lh = lineHeight(settings.textSize);
  const labels = cutLabels(project, settings);

  for (let pi = 0; pi < pages.length; pi++) {
    const layout = pages[pi];
    const page = doc.addPage([PAGE_W, PAGE_H]);
    if (layout.kind === "plan") {
      const label = cameraLabeler(layout.scene, project, settings);
      drawPrims(page, planHeaderPrims(layout.scene, layout.sceneNumber), fonts);
      drawPrims(page, layout.scene.plan.flatMap((it) => itemAllPrims(it, label)), fonts);
      drawPrims(page, planLegendPrims(), fonts);
    } else {
      if (layout.part === 0) drawHeader(page, layout, fonts);
      const scene = layout.scene;
      const sp = scene.pages[layout.part];
      for (const cut of scene.cuts) {
        if (cut.page !== layout.part) continue;
        const r = frameRect(cut);
        if (cut.confirmed) {
          const label = labels.get(cut.id);
          if (label) text(page, label, r.x, r.y - LABEL_H + 10.5, 10.5, fonts.bold);
          const shot = shotLabel(cut.shot);
          if (shot) text(page, shot, r.x + r.w, r.y - LABEL_H + 10, 8.5, fonts.regular, hex("#333333"), "end");
        }
        const jpg = await croppedImage(cut, r.w, r.h);
        if (jpg) {
          const img = await doc.embedJpg(jpg);
          page.drawImage(img, { x: r.x, y: PAGE_H - r.y - r.h, width: r.w, height: r.h });
        }
        frameBorder(page, cut);
      }
      for (const cut of scene.cuts) {
        if (cut.page !== layout.part) continue;
        const d = descLayout(cut, settings.textSize);
        if (!d) continue;
        d.lines.forEach((l, i) => {
          text(page, l, d.x + DESC_PAD, d.y + DESC_PAD + i * lh + lh * 0.5 + settings.textSize * 0.35, settings.textSize, fonts.regular, hex("#222222"));
        });
      }
      for (const t of sp?.texts ?? []) {
        const b = boxLayout(t.x, t.y, t.w, t.h, t.text, t.size);
        const tlh = lineHeight(t.size);
        b.lines.forEach((l, i) => {
          text(page, l, b.x + DESC_PAD, b.y + DESC_PAD + i * tlh + tlh * 0.5 + t.size * 0.35, t.size, fonts.regular, hex("#222222"));
        });
      }
      const ink = await pageInk(sp?.strokes ?? []);
      if (ink) page.drawImage(await doc.embedPng(ink), { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
      for (const sym of sp?.symbols ?? []) drawSymbol(page, sym, fonts);
    }
    if (settings.showFooter) {
      const grayText = hex("#999999");
      text(page, title, M_SIDE, FOOTER_Y + 8, 7.5, fonts.regular, grayText);
      text(page, `${pi + 1} / ${pages.length}`, PAGE_W - M_SIDE, FOOTER_Y + 8, 7.5, fonts.regular, grayText, "end");
    }
  }
  return doc.save();
}
