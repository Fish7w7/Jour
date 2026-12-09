import { PSM, type Page, type Worker } from "tesseract.js";
import { assessSlip } from "./slip-assessment.ts";
import { paperRegion, photoRegion, textRegion, type Quad, type QuarterTurn, type Region } from "./slip-crop.ts";
import {
  adaptiveSlip, filterSlip, frameSlip, imageDefaults, luminance, padSlip, rectifySlip, renderSlip, type SlipOptions,
} from "./slip-image.ts";

export const recognitionDefaults = { tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "" };
const turns = [0, 90, 180, 270] as const;
type Crop = "papel" | "texto";

function margins(box: Region, width: number, height: number) {
  return {
    left: Math.floor(box.x0 * 100 / width), top: Math.floor(box.y0 * 100 / height),
    right: Math.ceil(box.x1 * 100 / width), bottom: Math.ceil(box.y1 * 100 / height),
  };
}

export function pageLines(data: Page) {
  return data.blocks?.flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines)) ?? [];
}

export async function selectSlipImage(
  worker: Worker, file: Blob, opts: SlipOptions, automatic: boolean,
  check: () => void, stage: (value: string) => void,
) {
  stage("Preparando a fotografia");
  const source = await renderSlip(file, automatic ? imageDefaults : opts, 3000);
  const canvases = new Set([source]);
  const track = (canvas: HTMLCanvasElement) => { canvases.add(canvas); return canvas; };
  const release = (...items: HTMLCanvasElement[]) => {
    for (const canvas of items) { canvas.width = 0; canvases.delete(canvas); }
  };
  const makeRaw = (options: SlipOptions, limit: number, quad?: Quad) => {
    const rectified = quad && rectifySlip(source, quad);
    const framed = track(frameSlip(rectified || source, rectified ? { ...imageDefaults, rotation: options.rotation } : options, limit));
    if (rectified) rectified.width = 0;
    const padded = track(padSlip(framed));
    release(framed);
    return padded;
  };
  const read = async (prepared: HTMLCanvasElement, blocks = true) => {
    check();
    const { data } = await worker.recognize(prepared, {}, { blocks });
    check();
    return { data, assessment: assessSlip(data) };
  };
  const full = { ...imageDefaults, gray: opts.gray };
  const probeOrientations = async (frame: HTMLCanvasElement, keepBlocks: boolean) => {
    let best: { reading: Awaited<ReturnType<typeof read>>; rotation: QuarterTurn } | undefined;
    for (const rotation of turns) {
      stage(`Verificando orientação · ${rotation}°`);
      const rotated = track(frameSlip(frame, { ...full, rotation }, 1400));
      const filtered = track(filterSlip(rotated, full));
      const reading = await read(filtered, keepBlocks);
      release(rotated, filtered);
      if (!best || reading.assessment.score > best.reading.assessment.score) best = { reading, rotation };
    }
    return best!;
  };

  try {
    check();
    await worker.setParameters(recognitionDefaults);
    let options = automatic ? full : opts;
    let crop: Crop | undefined, quad: Quad | undefined;
    let rotation: QuarterTurn = 0;
    let probe: Awaited<ReturnType<typeof read>> | undefined;
    if (automatic) {
      const sample = track(frameSlip(source, full, 420));
      const paper = paperRegion(luminance(sample), sample.width, sample.height);
      if (paper) {
        options = { ...full, ...margins(paper.box, sample.width, sample.height) };
        const sx = source.width / sample.width, sy = source.height / sample.height;
        quad = paper.quad?.map(p => ({ x: p.x * sx, y: p.y * sy })) as Quad | undefined;
        crop = "papel";
      }
      release(sample);

      // Keep the padding out of the probes so their bounding boxes map back to the photo.
      let probeFrame = track(frameSlip(source, options, 1400));
      let winning = await probeOrientations(probeFrame, !crop);
      if (crop && !winning.reading.assessment.anchored) {
        release(probeFrame);
        probeFrame = track(frameSlip(source, full, 1400));
        winning = await probeOrientations(probeFrame, true);
        options = full;
        crop = quad = undefined;
      }
      probe = winning.reading;
      const { assessment } = probe;
      rotation = assessment.anchored || assessment.confidence >= 65 || assessment.values.date.length ? winning.rotation : 0;
      if (crop && assessment.multiple) {
        options = full;
        crop = quad = undefined;
      } else if (!crop && assessment.anchored && assessment.confidence >= 62 && !assessment.multiple) {
        const width = rotation % 180 ? probeFrame.height : probeFrame.width;
        const height = rotation % 180 ? probeFrame.width : probeFrame.height;
        const lines = pageLines(probe.data).filter(line => line.confidence >= 45 && /\p{L}|\d/u.test(line.text));
        const box = textRegion(lines.map(line => line.bbox), width, height);
        if (box) {
          const originalBox = photoRegion(box, probeFrame.width, probeFrame.height, rotation);
          options = { ...full, ...margins(originalBox, probeFrame.width, probeFrame.height) };
          crop = "texto";
        }
      }
      options = { ...options, rotation };
      release(probeFrame);
    }

    stage("Lendo o comprovante");
    let raw = automatic ? makeRaw(options, 2750, quad) : source;
    let prepared = track(filterSlip(raw, options));
    let best = await read(prepared);
    const variants = [best.assessment];
    const lostFields = probe?.assessment.anchored && (["date", "time", "nsr"] as const).some(key =>
      probe.assessment.values[key].some(value => !best.assessment.values[key].includes(value)));
    if (crop && (!best.assessment.anchored || best.assessment.confidence < 62 || lostFields || best.assessment.multiple)) {
      stage("Conferindo a imagem inteira");
      const originalOptions = { ...full, rotation };
      const originalRaw = makeRaw(originalOptions, 2750);
      const original = track(filterSlip(originalRaw, originalOptions));
      const candidate = await read(original);
      variants.push(candidate.assessment);
      if (candidate.assessment.multiple || best.assessment.multiple || probe?.assessment.multiple ||
          !best.assessment.anchored || best.assessment.confidence < 62 || candidate.assessment.score >= best.assessment.score - 4) {
        release(raw, prepared);
        if (best.assessment.multiple || probe?.assessment.multiple) candidate.assessment.multiple = true;
        raw = originalRaw;
        prepared = original;
        best = candidate;
        options = originalOptions;
        crop = quad = undefined;
      } else release(originalRaw, original);
    }
    if (!best.assessment.multiple && probe?.assessment.multiple) best.assessment.multiple = true;
    if (automatic && !best.assessment.complete && !best.assessment.multiple) {
      stage("Conferindo contraste e iluminação");
      const enhanced = track(filterSlip(raw, { ...imageDefaults, gray: true, contrast: 100 }));
      adaptiveSlip(enhanced);
      const candidate = await read(enhanced);
      variants.push(candidate.assessment);
      if (candidate.assessment.multiple) best.assessment.multiple = true;
      else if (candidate.assessment.score > best.assessment.score + 5) {
        release(prepared);
        prepared = enhanced;
        best = candidate;
      } else release(enhanced);
    }
    canvases.delete(raw);
    canvases.delete(prepared);
    const alternatives = variants.filter(value => value !== best.assessment && value.anchored && value.confidence >= 72);
    return { ...best, alternatives, raw, prepared, options, crop, rectified: !!quad };
  } finally {
    release(...canvases);
  }
}
