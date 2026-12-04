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
  brightness: 100,
  contrast: 125,
  gray: true,
  left: 0,
  top: 0,
  right: 100,
  bottom: 100,
};
export async function processedImage(file: Blob, opts: typeof imageDefaults) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const x = (img.naturalWidth * opts.left) / 100,
      y = (img.naturalHeight * opts.top) / 100;
    const w = (img.naturalWidth * (opts.right - opts.left)) / 100,
      h = (img.naturalHeight * (opts.bottom - opts.top)) / 100;
    if (w < 2 || h < 2) throw Error("Ajuste os limites do recorte.");
    const scale = Math.min(1, 1800 / Math.max(w, h)),
      dw = Math.max(1, Math.round(w * scale)),
      dh = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas"),
      swap = opts.rotation % 180 !== 0;
    canvas.width = swap ? dh : dw;
    canvas.height = swap ? dw : dh;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((opts.rotation * Math.PI) / 180);
    ctx.drawImage(img, x, y, w, h, -dw / 2, -dh / 2, dw, dh);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height),
      p = pixels.data;
    for (let i = 0; i < p.length; i += 4) {
      const gray = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      for (let c = 0; c < 3; c++)
        p[i + c] =
          ((((opts.gray ? gray : p[i + c]) * opts.brightness) / 100 - 128) * opts.contrast) / 100 + 128;
    }
    ctx.putImageData(pixels, 0, 0);
    return await new Promise<Blob>((ok, no) =>
      canvas.toBlob((b) => (b ? ok(b) : no(Error("Imagem indisponível."))), "image/jpeg", 0.9),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
