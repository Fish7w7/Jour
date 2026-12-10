import { PSM, type Page, type Worker } from "tesseract.js";
import { assessSlip, keepsContent } from "./slip-assessment.ts";
import { paperRegion, photoRegion, textAxis, textRegion, type Quad, type QuarterTurn, type Region } from "./slip-crop.ts";
import {
  adaptiveSlip, filterSlip, frameSlip, imageDefaults, luminance, padSlip, rectifySlip, renderSlip, whiteness,
  type SlipOptions,
} from "./slip-image.ts";

export const recognitionDefaults = { tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "" };
type Crop = "papel" | "texto";

// Most likely orientations first, according to the direction of the printed lines.
const upright: QuarterTurn[] = [0, 180, 90, 270];
const sideways: QuarterTurn[] = [90, 270, 0, 180];

// Text read in the wrong orientation yields neither the printed keywords nor a date with its time.
const oriented = (assessment: ReturnType<typeof assessSlip>) => assessment.anchored && assessment.confidence >= 62;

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
  // `flat` is the sheet already cropped and straightened; its margins are then irrelevant.
  const makeRaw = (options: SlipOptions, limit: number, flat?: HTMLCanvasElement) => {
    const framed = track(frameSlip(flat || source, flat ? { ...imageDefaults, rotation: options.rotation } : options, limit));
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
  // Final-resolution image of one framing, read once. In manual mode the photo is already framed.
  const attempt = async (options: SlipOptions, flat?: HTMLCanvasElement) => {
    const raw = automatic ? makeRaw(options, 2750, flat) : source;
    const prepared = track(filterSlip(raw, options));
    return { raw, prepared, options, ...(await read(prepared)) };
  };
  type Attempt = Awaited<ReturnType<typeof attempt>>;
  const discard = (item: Attempt) => release(...[item.raw, item.prepared].filter(canvas => canvas !== source));
  // Low-resolution readings to find which way is up. Stops at the first convincing one.
  const probeOrientations = async (frame: HTMLCanvasElement, rotations: QuarterTurn[], keepBlocks: boolean) => {
    let best: { reading: Awaited<ReturnType<typeof read>>; rotation: QuarterTurn } | undefined;
    for (const rotation of rotations) {
      stage(`Verificando orientação · ${rotation}°`);
      const rotated = track(frameSlip(frame, { ...full, rotation }, 1400));
      const filtered = track(filterSlip(rotated, full));
      const reading = await read(filtered, keepBlocks);
      release(rotated, filtered);
      if (!best || reading.assessment.score > best.reading.assessment.score) best = { reading, rotation };
      if (oriented(reading.assessment)) break;
    }
    return best!;
  };

  try {
    check();
    await worker.setParameters(recognitionDefaults);
    let options = automatic ? full : opts;
    let crop: Crop | undefined;
    let straight: HTMLCanvasElement | undefined;
    // Outline found but not applied: the manual adjustment starts from it.
    let paperMargins: ReturnType<typeof margins> | undefined;
    let rotation: QuarterTurn = 0;
    let probe: Awaited<ReturnType<typeof read>> | undefined;
    let best: Attempt | undefined;
    const variants: ReturnType<typeof assessSlip>[] = [];
    if (automatic) {
      const sample = track(frameSlip(source, full, 480));
      const paper = paperRegion([luminance(sample), whiteness(sample)], sample.width, sample.height);
      if (paper) {
        paperMargins = margins(paper.box, sample.width, sample.height);
        if (paper.sure) {
          options = { ...full, ...paperMargins };
          crop = "papel";
          const sx = source.width / sample.width, sy = source.height / sample.height;
          const flat = paper.quad && rectifySlip(source, paper.quad.map(p => ({ x: p.x * sx, y: p.y * sy })) as Quad);
          if (flat) straight = track(flat);
        }
      }
      release(sample);
      const scout = track(straight ? frameSlip(straight, full, 480) : frameSlip(source, options, 480));
      const order = textAxis(luminance(scout), scout.width, scout.height) === "vertical" ? sideways : upright;
      release(scout);

      // Fast path: read a reliable sheet directly. A convincing reading needs no other attempt.
      let first: Attempt | undefined;
      if (crop) {
        stage("Lendo o comprovante");
        first = await attempt({ ...options, rotation: order[0] }, straight);
      }
      if (first && oriented(first.assessment)) {
        best = first;
        rotation = order[0];
      } else {
        // Keep the padding out of the probes so their bounding boxes map back to the photo.
        let probeFrame = track(straight ? frameSlip(straight, full, 1400) : frameSlip(source, options, 1400));
        let winning = await probeOrientations(probeFrame, first ? order.slice(1) : order, !crop);
        if (first && first.assessment.score >= winning.reading.assessment.score)
          winning = { reading: first, rotation: order[0] };
        if (crop && !winning.reading.assessment.anchored) {
          // A weak reading alone does not reject a good outline; it only does if the whole photo shows more.
          const wholeFrame = track(frameSlip(source, full, 1400));
          const whole = await probeOrientations(wholeFrame, order, true);
          if (keepsContent(winning.reading.assessment, whole.reading.assessment)) release(wholeFrame);
          else {
            release(probeFrame);
            probeFrame = wholeFrame;
            winning = whole;
            options = full;
            crop = straight = undefined;
          }
        }
        probe = winning.reading;
        const { assessment } = probe;
        rotation = assessment.anchored || assessment.confidence >= 65 || assessment.values.date.length ? winning.rotation : 0;
        if (!crop && oriented(assessment) && !assessment.multiple) {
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
        if (first) {
          // The first reading is already the final one when the search ends where it started.
          if (crop === "papel" && rotation === order[0]) best = first;
          else {
            variants.push(first.assessment);
            discard(first);
          }
        }
      }
    }

    if (!best) {
      stage("Lendo o comprovante");
      best = await attempt(options, straight);
    }
    options = best.options;
    const rectified = !!straight;
    if (straight) release(straight);

    const lostFields = probe?.assessment.anchored && (["date", "time", "nsr"] as const).some(key =>
      probe.assessment.values[key].some(value => !best!.assessment.values[key].includes(value)));
    if (best.assessment.multiple || probe?.assessment.multiple) {
      // Two documents: nothing will be filled in, so no further reading is worth its time.
      if (crop) {
        options = { ...full, rotation };
        const raw = makeRaw(options, 2750);
        discard(best);
        best = { ...best, raw, prepared: track(filterSlip(raw, options)), options };
        crop = undefined;
      }
      best.assessment.multiple = true;
    } else if (crop && (!best.assessment.anchored || best.assessment.confidence < 62 || lostFields)) {
      stage("Conferindo a imagem inteira");
      const candidate = await attempt({ ...full, rotation });
      // The paper outline is geometric evidence: undo it only when the whole photo reads something the crop
      // lost. A crop guessed from text is less certain, so a comparable reading of the whole photo wins.
      const cut = !keepsContent(best.assessment, candidate.assessment);
      if (candidate.assessment.multiple || cut ||
          crop === "texto" && candidate.assessment.score >= best.assessment.score - 4) {
        variants.push(best.assessment);
        discard(best);
        best = candidate;
        options = candidate.options;
        crop = undefined;
      } else {
        variants.push(candidate.assessment);
        discard(candidate);
      }
    }
    let { prepared } = best;
    const { raw } = best;
    let result = { data: best.data, assessment: best.assessment };
    if (automatic && !result.assessment.complete && !result.assessment.multiple) {
      stage("Conferindo contraste e iluminação");
      const enhanced = track(filterSlip(raw, { ...imageDefaults, gray: true, contrast: 100 }));
      adaptiveSlip(enhanced);
      const candidate = await read(enhanced);
      if (candidate.assessment.multiple) {
        result.assessment.multiple = true;
        release(enhanced);
      } else if (candidate.assessment.score > result.assessment.score + 5) {
        variants.push(result.assessment);
        release(prepared);
        prepared = enhanced;
        result = candidate;
      } else {
        variants.push(candidate.assessment);
        release(enhanced);
      }
    }
    canvases.delete(raw);
    canvases.delete(prepared);
    if (probe) variants.push(probe.assessment);
    const alternatives = variants.filter(value => value !== result.assessment && value.anchored && value.confidence >= 45);
    return {
      ...result, alternatives,
      // True when only one reading exists, so nothing has cross-checked it yet.
      alone: !variants.length,
      raw, prepared, options, crop, rectified: rectified && crop === "papel",
      suggestion: crop ? undefined : paperMargins,
    };
  } finally {
    release(...canvases);
  }
}
