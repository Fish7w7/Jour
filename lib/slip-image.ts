import type { Quad, Region } from "./slip-crop.ts";

export const ocrRoot = "/ocr-v1";
const ocrCache = "jour-ocr-v1";
const shared = ["worker.min.js", "eng.traineddata.gz"];
const basicCore = "core.wasm.js", simdCore = "core-simd.wasm.js";
// Smallest module using a SIMD instruction: it validates only where the faster engine can run.
const simdProbe = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
function preferredCore() {
  return typeof WebAssembly === "object" && WebAssembly.validate(new Uint8Array(simdProbe)) ? simdCore : basicCore;
}
// Resolves to the engine file that is available offline.
export async function prepareOCR() {
  if (!("caches" in window)) throw Error("Cache offline indisponível.");
  const cache = await caches.open(ocrCache);
  const keep = async (file: string) => {
    const path = ocrRoot + "/" + file;
    if (!(await cache.match(path))) await cache.add(path);
  };
  for (const file of shared) await keep(file);
  const core = preferredCore();
  try {
    await keep(core);
  } catch (error) {
    // Offline right after an update: the engine saved before still works.
    if (core === basicCore || !(await cache.match(ocrRoot + "/" + basicCore))) throw error;
    return basicCore;
  }
  // The engine saved by an earlier version stays, so going back to that version still works offline.
  return core;
}
export async function ocrCached() {
  const has = async (file: string) => !!(await caches.match(ocrRoot + "/" + file, { cacheName: ocrCache }))?.ok;
  const found = await Promise.all(shared.map(has));
  return found.every(Boolean) && (await has(preferredCore()) || await has(basicCore));
}
export async function openOCR(progress: (value: number, status: string) => void) {
  const { createWorker, OEM } = await import("tesseract.js");
  const core = "caches" in window ? await prepareOCR() : preferredCore();
  return new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    void createWorker("eng", OEM.LSTM_ONLY, {
      cacheMethod: "none",
      workerBlobURL: false,
      workerPath: ocrRoot + "/worker.min.js",
      corePath: ocrRoot + "/" + core,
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
export type SlipOptions = typeof imageDefaults;
export async function renderSlip(file: Blob, opts: typeof imageDefaults, limit: number) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    return frameSlip(img, opts, limit);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function frameSlip(source: HTMLCanvasElement | HTMLImageElement, opts: SlipOptions, limit: number) {
    // HTMLImageElement applies EXIF orientation before drawImage.
    const width = "naturalWidth" in source ? source.naturalWidth : source.width;
    const height = "naturalHeight" in source ? source.naturalHeight : source.height;
    const x = (width * opts.left) / 100, y = (height * opts.top) / 100;
    const w = (width * (opts.right - opts.left)) / 100, h = (height * (opts.bottom - opts.top)) / 100;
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
    ctx.drawImage(source, x, y, w, h, (-k * w) / 2, (-k * h) / 2, k * w, k * h);
    return canvas;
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
  const raw = await renderSlip(file, opts, 840);
  const filtered = filterSlip(raw, opts);
  try {
    return await canvasBlob(filtered);
  } finally {
    raw.width = filtered.width = 0;
  }
}
// A sheet cut out of a small photo has letters too small for the OCR, which reads them better enlarged.
export function enlargeSlip(source: HTMLCanvasElement, target: number) {
  const k = Math.min(3, target / Math.max(source.width, source.height));
  if (k <= 1.15) return source;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * k);
  canvas.height = Math.round(source.height * k);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
// Brings a sheet to the size at which its print reads best, whatever the resolution of the camera.
export function sizeSlip(source: HTMLCanvasElement, target: number) {
  const k = Math.min(3, target / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * k);
  canvas.height = Math.round(source.height * k);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
// Widens the picture so condensed characters get closer to the shapes the OCR was trained on.
export function widenSlip(source: HTMLCanvasElement, stretch: number) {
  const wide = source.width * stretch;
  // Small sheets are also enlarged; nothing goes past the size used for the other readings.
  const k = Math.min(Math.max(1, 1400 / wide), 2750 / Math.max(wide, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(wide * k);
  canvas.height = Math.round(source.height * k);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
// `stretch` undoes the widening, so the person sees the receipt in its real proportions.
export function slipPreview(source: HTMLCanvasElement, stretch = 1) {
  const narrowed = stretch === 1 ? undefined : document.createElement("canvas");
  if (narrowed) {
    narrowed.width = Math.round(source.width / stretch);
    narrowed.height = source.height;
    narrowed.getContext("2d")!.drawImage(source, 0, 0, narrowed.width, narrowed.height);
  }
  const preview = frameSlip(narrowed ?? source, imageDefaults, 1040);
  if (narrowed) narrowed.width = 0;
  return canvasBlob(preview).finally(() => { preview.width = 0; });
}

export function luminance(source: HTMLCanvasElement) {
  const { width, height } = source;
  const pixels = source.getContext("2d")!.getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++)
    gray[i] = Math.round(0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]);
  return gray;
}

// The weakest colour channel stays high on white or yellowed paper and drops on coloured backgrounds.
export function whiteness(source: HTMLCanvasElement) {
  const { width, height } = source;
  const pixels = source.getContext("2d")!.getImageData(0, 0, width, height).data;
  const values = new Uint8Array(width * height);
  for (let i = 0; i < values.length; i++)
    values[i] = Math.min(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);
  return values;
}

// Bright and colourless areas stay light; the stronger the colour, the darker it gets.
export function neutrality(source: HTMLCanvasElement) {
  const { width, height } = source;
  const pixels = source.getContext("2d")!.getImageData(0, 0, width, height).data;
  const values = new Uint8Array(width * height);
  for (let i = 0; i < values.length; i++) {
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
    const low = Math.min(r, g, b);
    values[i] = Math.max(0, 2 * low - Math.max(r, g, b));
  }
  return values;
}

export function padSlip(source: HTMLCanvasElement) {
  const padding = Math.max(12, Math.round(Math.min(source.width, source.height) * 0.025));
  const canvas = document.createElement("canvas");
  canvas.width = source.width + padding * 2;
  canvas.height = source.height + padding * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, padding, padding);
  return canvas;
}

export function rectifySlip(source: HTMLCanvasElement, [a, b, c, d]: Quad) {
  const distance = (p: typeof a, q: typeof a) => Math.hypot(p.x - q.x, p.y - q.y);
  const out = document.createElement("canvas");
  out.width = Math.round(Math.max(distance(a, b), distance(c, d)));
  out.height = Math.round(Math.max(distance(a, d), distance(b, c)));
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(determinant) < 1) return;
  // Inverse homography from the output rectangle to the four paper corners.
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  const ax = b.x - a.x + g * b.x, bx = d.x - a.x + h * d.x;
  const ay = b.y - a.y + g * b.y, by = d.y - a.y + h * d.y;
  // Read only the part of the photo around the sheet to spare memory on phones.
  const left = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x, d.x)) - 1);
  const top = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y, d.y)) - 1);
  const wide = Math.min(source.width, Math.ceil(Math.max(a.x, b.x, c.x, d.x)) + 2) - left;
  const tall = Math.min(source.height, Math.ceil(Math.max(a.y, b.y, c.y, d.y)) + 2) - top;
  const input = source.getContext("2d")!.getImageData(left, top, wide, tall).data;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  const image = ctx.createImageData(out.width, out.height);
  for (let y = 0; y < out.height; y++) {
    const v = y / out.height;
    for (let x = 0; x < out.width; x++) {
      const u = x / out.width, scale = 1 + g * u + h * v;
      const sx = (ax * u + bx * v + a.x) / scale - left, sy = (ay * u + by * v + a.y) / scale - top;
      const ix = Math.max(0, Math.min(wide - 2, Math.floor(sx)));
      const iy = Math.max(0, Math.min(tall - 2, Math.floor(sy)));
      const fx = Math.max(0, Math.min(1, sx - ix)), fy = Math.max(0, Math.min(1, sy - iy));
      const start = (iy * wide + ix) * 4, next = start + wide * 4;
      const target = (y * out.width + x) * 4;
      for (let k = 0; k < 3; k++)
        image.data[target + k] = (input[start + k] * (1 - fx) + input[start + k + 4] * fx) * (1 - fy) +
          (input[next + k] * (1 - fx) + input[next + k + 4] * fx) * fy;
      image.data[target + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return out;
}

export function adaptiveSlip(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const gray = luminance(canvas);
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  // Suppress isolated specks and mildly sharpen local edges before thresholding.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x, v = gray[i];
      const a = gray[i - 1], b = gray[i + 1], c = gray[i - width], d = gray[i + width];
      const min = Math.min(a, b, c, d), max = Math.max(a, b, c, d);
      const mean = (a + b + c + d) / 4;
      integral[(y + 1) * stride + x + 1] = max - min < 12 && Math.abs(v - mean) > 40
        ? mean : Math.max(0, Math.min(255, v + (v - mean) * 0.25));
    }
  }
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = (y + 1) * stride + x + 1;
      const v = x === 0 || x === width - 1 || y === 0 || y === height - 1 ? gray[y * width + x] : integral[i];
      image.data[(y * width + x) * 4] = v;
      row += v;
      integral[i] = integral[i - stride] + row;
    }
  }
  const radius = Math.max(12, Math.round(Math.min(width, height) / 32));
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius), bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius), right = Math.min(width, x + radius + 1);
      const sum = integral[bottom * stride + right] - integral[top * stride + right] -
        integral[bottom * stride + left] + integral[top * stride + left];
      const mean = sum / ((bottom - top) * (right - left));
      const i = (y * width + x) * 4;
      const value = image.data[i] < mean - 12 ? 0 : 255;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

// Evens out the light: each pixel is compared with the paper around it, so a shadow across the sheet
// no longer hides the print on one side. Turns the canvas grey.
export function flattenSlip(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const gray = luminance(canvas);
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const radius = Math.round(Math.max(width, height) / 24);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius), bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius), right = Math.min(width, x + radius + 1);
      const mean = (integral[bottom * stride + right] - integral[top * stride + right] -
        integral[bottom * stride + left] + integral[top * stride + left]) / ((bottom - top) * (right - left));
      const i = (y * width + x) * 4;
      const even = gray[y * width + x] / (mean || 1) * 215;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = (even - 128) * 1.2 + 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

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
// One printed line on its own, with letters `tall` pixels high and its width scaled by `across`.
export function lineSlip(source: HTMLCanvasElement, box: Region, tall: number, across: number) {
  const height = box.y1 - box.y0;
  const x = Math.max(0, box.x0 - height), y = Math.max(0, box.y0 - height * 0.15);
  const w = Math.max(1, Math.min(source.width, box.x1 + height) - x);
  const h = Math.max(1, Math.min(source.height, box.y1 + height * 0.15) - y);
  const k = tall / Math.max(1, height), margin = 16;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k * across)) + margin * 2;
  canvas.height = Math.max(1, Math.round(h * k)) + margin * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, x, y, w, h, margin, margin, canvas.width - margin * 2, canvas.height - margin * 2);
  return canvas;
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
