/** 프레임에 이미지 넣기 (Board 우클릭 · 메뉴에서 같이 쓴다) */
import { importImage } from "../imageAssets";
import { draftCut, update } from "../store";

export async function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function setCutImage(cutId: string, file: Blob) {
  const img = await importImage(file);
  update((d) => {
    const c = draftCut(d, cutId);
    if (c) c.image = img;
  });
}
