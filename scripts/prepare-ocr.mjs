import { mkdir, copyFile } from "node:fs/promises";
const dir = "public/ocr-v1";
await mkdir(dir, { recursive: true });
for (const [src, dst] of [
  ["tesseract.js/LICENSE.md", "tesseract-LICENSE.txt"],
  ["tesseract.js-core/LICENSE", "core-LICENSE.txt"],
  ["tesseract.js/dist/worker.min.js.LICENSE.txt", "worker.min.js.LICENSE.txt"],
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "core.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "core-simd.wasm.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
])
  await copyFile("node_modules/" + src, dir + "/" + dst);
