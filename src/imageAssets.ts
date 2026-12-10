/**
 * 그림·사진 파일을 콘티용 이미지로 들여온다.
 * 너무 큰 사진은 긴 변 2400px로 줄여서 파일이 무거워지지 않게 한다.
 */
import { images, type ImageAsset } from "./store";
import { uid, type CutImage } from "./model";

const MAX_SIDE = 2400;

export function isImageFile(f: File): boolean {
  return f.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|heic|bmp|tiff?)$/i.test(f.name);
}

export async function importImage(blob: Blob): Promise<CutImage> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  let out: Blob;
  const keep = scale === 1 && (blob.type === "image/jpeg" || blob.type === "image/png");
  if (keep) {
    out = blob;
  } else {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, w, h);
    c.drawImage(bitmap, 0, 0, w, h);
    out = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("이미지를 변환할 수 없습니다."))), "image/jpeg", 0.9),
    );
  }
  bitmap.close();
  const bytes = new Uint8Array(await out.arrayBuffer());
  const id = uid("i");
  registerImage(id, bytes, out.type || "image/jpeg", w, h);
  return { id, w, h, fit: "cover", zoom: 1, ox: 0.5, oy: 0.5 };
}

export function registerImage(id: string, bytes: Uint8Array, mime: string, w: number, h: number): ImageAsset {
  const old = images.get(id);
  if (old) URL.revokeObjectURL(old.url);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const asset = { bytes, mime, url, w, h };
  images.set(id, asset);
  return asset;
}

/** 프레임 안에서 이미지가 놓일 자리(프레임 왼쪽 위 기준). 화면과 PDF가 같이 쓴다. */
export function imagePlacement(img: CutImage, fw: number, fh: number): { x: number; y: number; w: number; h: number } {
  const base = img.fit === "contain" ? Math.min(fw / img.w, fh / img.h) : Math.max(fw / img.w, fh / img.h);
  const s = base * img.zoom;
  const w = img.w * s;
  const h = img.h * s;
  return { x: (fw - w) * img.ox, y: (fh - h) * img.oy, w, h };
}
