export const ocrRoot = "/ocr-v1";
export const ocrFiles = ["worker.min.js", "core.wasm.js", "eng.traineddata.gz"];
export async function prepareOCR() {
  if (!("caches" in window)) throw Error("Cache offline indisponível.");
  const cache = await caches.open("jour-ocr-v1");
  for (const file of ocrFiles) {
    const path = ocrRoot + "/" + file;
    if (!(await cache.match(path))) await cache.add(path);
  }
}
export async function openOCR(progress: (value: number, status: string) => void) {
  const { createWorker, OEM } = await import("tesseract.js");
  if ("caches" in window) await prepareOCR();
  return new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    void createWorker("eng", OEM.LSTM_ONLY, {
      cacheMethod: "none",
      workerBlobURL: false,
      workerPath: ocrRoot + "/worker.min.js",
      corePath: ocrRoot + "/core.wasm.js",
      langPath: ocrRoot,
      logger: (m) => progress(Math.round((m.progress ?? 0) * 100), m.status),
      errorHandler: reject,
    }).then(resolve, reject);
  });
}
export const imageDefaults = {
  rotation: 0,
  tilt: 0,
  brightness: 100,
  contrast: 125,
  gray: true,
  left: 0,
  top: 0,
  right: 100,
  bottom: 100,
};
export async function renderSlip(file: Blob, opts: typeof imageDefaults, limit: number) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    // HTMLImageElement applies the image's EXIF orientation before drawImage.
    const x = (img.naturalWidth * opts.left) / 100,
      y = (img.naturalHeight * opts.top) / 100;
    const w = (img.naturalWidth * (opts.right - opts.left)) / 100,
      h = (img.naturalHeight * (opts.bottom - opts.top)) / 100;
    if (w < 2 || h < 2) throw Error("Confira as margens do recorte.");
    const angle = ((opts.rotation + opts.tilt) * Math.PI) / 180;
    const cw = Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h;
    const ch = Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * h;
    const k = Math.min(1, limit / Math.max(cw, ch));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(k * cw));
    canvas.height = Math.max(1, Math.round(k * ch));
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, x, y, w, h, (-k * w) / 2, (-k * h) / 2, k * w, k * h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function canvasBlob(c: HTMLCanvasElement) {
  return new Promise<Blob>((ok, fail) =>
    c.toBlob((b) => (b ? ok(b) : fail(Error("Imagem indisponível."))), "image/png"),
  );
}
export function filterSlip(raw: HTMLCanvasElement, opts: typeof imageDefaults) {
  const c = document.createElement("canvas");
  c.width = raw.width;
  c.height = raw.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(raw, 0, 0);
  if (opts.gray || opts.contrast !== 100 || opts.brightness !== 100) {
    const image = g.getImageData(0, 0, c.width, c.height),
      p = image.data;
    for (let i = 0; i < p.length; i += 4) {
      const lum = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      for (let k = 0; k < 3; k++)
        p[i + k] =
          ((((opts.gray ? lum : p[i + k]) * opts.brightness) / 100 - 128) * opts.contrast) / 100 + 128;
    }
    g.putImageData(image, 0, 0);
  }
  return c;
}
export async function processedImage(file: Blob, opts: typeof imageDefaults) {
  return canvasBlob(filterSlip(await renderSlip(file, opts, 840), opts));
}
export type Region = { x0: number; y0: number; x1: number; y1: number };
export function excerpt(source: HTMLCanvasElement, box: Region) {
  const pad = Math.max(4, Math.round((box.y1 - box.y0) * 0.25));
  const x = Math.max(0, box.x0 - pad),
    y = Math.max(0, box.y0 - pad);
  const w = Math.max(1, Math.min(source.width, box.x1 + pad) - x),
    h = Math.max(1, Math.min(source.height, box.y1 + pad) - y);
  const c = document.createElement("canvas"),
    scale = Math.min(3, 1600 / w, 160 / h);
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}
// Stretch the measured tonal range only for low-contrast field crops.
export function stretchRegion(c: HTMLCanvasElement) {
  const ctx = c.getContext("2d")!,
    img = ctx.getImageData(0, 0, c.width, c.height),
    p = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4)
    hist[Math.round(0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2])]++;
  const n = p.length / 4;
  function percentile(q: number) {
    let sum = 0;
    for (let i = 0; i < 256; i++) {
      sum += hist[i];
      if (sum >= n * q) return i;
    }
    return 255;
  }
  const low = percentile(0.04),
    high = percentile(0.94);
  if (high - low >= 105 || high - low < 8) return false;
  for (let i = 0; i < p.length; i += 4) {
    const v = ((0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2] - low) * 220) / (high - low) + 18;
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return true;
}
