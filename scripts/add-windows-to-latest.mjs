// 맥 배포 때 만든 latest.json에 윈도우 항목을 더한다 (GitHub Actions 윈도우 빌드에서 씀)
// node scripts/add-windows-to-latest.mjs <latest.json> <버전> <서명 파일> <설치 파일 이름>
import { readFileSync, writeFileSync } from "node:fs";

const [file, version, sigFile, assetName] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(file, "utf8"));
if (manifest.version !== version) throw new Error(`latest.json 버전(${manifest.version})이 ${version}과 다릅니다`);
manifest.platforms["windows-x86_64"] = {
  signature: readFileSync(sigFile, "utf8").trim(),
  url: `https://github.com/gotgam100/Conti/releases/download/v${version}/${assetName}`,
};
writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json: windows-x86_64 → ${assetName}`);
