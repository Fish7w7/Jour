import { PSM, type Page, type Worker } from "tesseract.js";
import { saoPauloToday } from "./dates.ts";
import { impossibleDate } from "./receipts.ts";
import { assessSlip, keepsContent, printShape } from "./slip-assessment.ts";
import { paperRegion, photoRegion, printBlock, sheetAroundPrint, textAxis, textRegion, type Quad, type QuarterTurn, type Region } from "./slip-crop.ts";
import {
  adaptiveSlip, enlargeSlip, filterSlip, flattenSlip, frameSlip, imageDefaults, luminance, neutrality, padSlip, rectifySlip, renderSlip, sizeSlip, whiteness, widenSlip,
  type SlipOptions,
} from "./slip-image.ts";

export const recognitionDefaults = { tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "" };
type Crop = "papel" | "texto";

// Most likely orientations first, according to the direction of the printed lines.
const upright: QuarterTurn[] = [0, 180, 90, 270];
const sideways: QuarterTurn[] = [90, 270, 0, 180];

// Text read in the wrong orientation yields neither the printed keywords nor a date with its time.
const oriented = (assessment: ReturnType<typeof assessSlip>) => assessment.anchored && assessment.confidence >= 62;
// Two printed keywords only appear when the sheet is upright, even if the digits still read poorly.
const upsideRight = (assessment: ReturnType<typeof assessSlip>) => oriented(assessment) || assessment.clues.keywords >= 2;
const stretch = 1.5;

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
  // A sheet cut from a difficult photo is enlarged when the photo left it too small to read. Sheets on
  // plain backgrounds read well at their own size, and enlarging them would only cost time.
  let patterned = false;
  const enlarged = (canvas: HTMLCanvasElement) => {
    const bigger = enlargeSlip(canvas, 1400);
    if (bigger === canvas) return canvas;
    release(canvas);
    return track(bigger);
  };
  const cut = (options: SlipOptions) => options.left > 0 || options.top > 0 || options.right < 100 || options.bottom < 100;
  const makeRaw = (options: SlipOptions, limit: number, flat?: HTMLCanvasElement) => {
    let framed = track(frameSlip(flat || source, flat ? { ...imageDefaults, rotation: options.rotation } : options, limit));
    if (patterned && (flat || cut(options))) framed = enlarged(framed);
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
  const attempt = async (options: SlipOptions, flat?: HTMLCanvasElement, wide = false) => {
    let raw = automatic ? makeRaw(options, 2750, flat) : source;
    if (wide) {
      const widened = track(widenSlip(raw, stretch));
      if (raw !== source) release(raw);
      raw = widened;
    }
    // Difficult photos come with uneven light, which is evened out before anything is read.
    const flattened = automatic && patterned && cut(options);
    if (flattened) flattenSlip(raw);
    const prepared = track(filterSlip(raw, flattened ? { ...options, contrast: 100 } : options));
    return { raw, prepared, options, wide, ...(await read(prepared)) };
  };
  type Attempt = Awaited<ReturnType<typeof attempt>>;
  const discard = (item: Attempt) => release(...[item.raw, item.prepared].filter(canvas => canvas !== source));
  // Set once the print turns out to be condensed. Only one widened reading is ever made.
  let condensed = false;
  // Reads condensed print again, widened, and keeps whichever reading shows more.
  const widened = async (item: Attempt, flat: HTMLCanvasElement | undefined, others: Attempt["assessment"][]) => {
    const shape = printShape(pageLines(item.data));
    if (condensed || !shape.narrow || item.assessment.multiple || item.assessment.complete) return item;
    condensed = true;
    stage("Ajustando letras estreitas");
    // Level the lines as well: widening a tilted sheet would slant them further.
    const level = automatic && !flat ? { ...item.options, tilt: -shape.tilt } : item.options;
    const candidate = await attempt(level, flat, true);
    const better = candidate.assessment.score > item.assessment.score;
    others.push(better ? item.assessment : candidate.assessment);
    discard(better ? item : candidate);
    return better ? candidate : item;
  };
  // The uncropped photo, when it has to be probed too. It is read as it is.
  let whole: HTMLCanvasElement | undefined;
  // Low-resolution readings to find which way is up. Stops at the first convincing one.
  const probeOrientations = async (frame: HTMLCanvasElement, rotations: QuarterTurn[], keepBlocks: boolean) => {
    let best: { reading: Awaited<ReturnType<typeof read>>; rotation: QuarterTurn } | undefined;
    for (const rotation of rotations) {
      stage(`Verificando orientação · ${rotation}°`);
      const rotated = track(frameSlip(frame, { ...full, rotation }, 1400));
      // The same evening of the light as in the final reading, when probing a sheet cut from a difficult photo.
      const even = patterned && frame !== whole;
      if (even) flattenSlip(rotated);
      const filtered = track(filterSlip(rotated, even ? { ...full, contrast: 100 } : full));
      const reading = await read(filtered, keepBlocks);
      release(rotated, filtered);
      if (!best || reading.assessment.score > best.reading.assessment.score) best = { reading, rotation };
      if (upsideRight(reading.assessment)) break;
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
    let seeded = false;
    let rotation: QuarterTurn = 0;
    let probe: Awaited<ReturnType<typeof read>> | undefined;
    let best: Attempt | undefined;
    const variants: ReturnType<typeof assessSlip>[] = [];
    if (automatic) {
      const sample = track(frameSlip(source, full, 480));
      let paper = paperRegion([luminance(sample), whiteness(sample)], sample.width, sample.height, () => neutrality(sample));
      if (!paper?.sure) {
        // The sheet does not stand out by itself: look for it around the block of print.
        const pixels = sample.getContext("2d")!.getImageData(0, 0, sample.width, sample.height).data;
        const around = sheetAroundPrint(pixels, sample.width, sample.height);
        if (around) {
          paper = { ...around, patterned: true };
          seeded = true;
        }
      }
      if (paper) {
        paperMargins = margins(paper.box, sample.width, sample.height);
        if (paper.sure) {
          options = { ...full, ...paperMargins };
          crop = "papel";
          patterned = !!paper.patterned;
          const sx = source.width / sample.width, sy = source.height / sample.height;
          const flat = paper.quad && rectifySlip(source, paper.quad.map(p => ({ x: p.x * sx, y: p.y * sy })) as Quad);
          if (flat && seeded) {
            straight = track(sizeSlip(flat, 1200));
            flat.width = 0;
          } else if (flat) straight = track(flat);
        }
      }
      release(sample);
      const scout = track(straight ? frameSlip(straight, full, 480) : frameSlip(source, options, 480));
      // Around a cut-out sheet there is still some background, whose pattern says nothing about the print.
      const middle = patterned ? track(frameSlip(scout, { ...full, left: 12, top: 12, right: 88, bottom: 88 }, 480)) : scout;
      // Narrow monospaced type lines up in columns as clearly as in rows. For a sheet found around its print,
      // the guess is only trusted when the sheet itself also lies on its side.
      const turned = textAxis(luminance(middle), middle.width, middle.height) === "vertical" &&
        !(seeded && scout.width < scout.height * 1.25);
      const order = turned ? sideways : upright;
      release(scout, middle);

      // Fast path: read a reliable sheet directly. A convincing reading needs no other attempt.
      let first: Attempt | undefined;
      if (crop) {
        stage("Lendo o comprovante");
        first = await attempt({ ...options, rotation: order[0] }, straight);
        // A printed keyword means the sheet is upright, so condensed print can be dealt with right away.
        if (first.assessment.clues.keywords) first = await widened(first, straight, variants);
      }
      if (first && upsideRight(first.assessment)) {
        best = first;
        rotation = order[0];
      } else {
        // Keep the padding out of the probes so their bounding boxes map back to the photo.
        let probeFrame = track(straight ? frameSlip(straight, full, 1400) : frameSlip(source, options, 1400));
        if (crop && patterned) probeFrame = enlarged(probeFrame);
        let winning = await probeOrientations(probeFrame, first ? order.slice(1) : order, !crop);
        if (first && first.assessment.score >= winning.reading.assessment.score)
          winning = { reading: first, rotation: order[0] };
        if (crop && !winning.reading.assessment.anchored) {
          // A weak reading alone does not reject a good outline; it only does if the whole photo shows more.
          whole = track(frameSlip(source, full, 1400));
          const entire = await probeOrientations(whole, order, true);
          if (keepsContent(winning.reading.assessment, entire.reading.assessment)) release(whole);
          else {
            release(probeFrame);
            probeFrame = whole;
            winning = entire;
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
        // Condensed print reads with low confidence even when upright. If a shadow also hid the outline of the
        // paper, the block of print itself shows where the receipt is.
        if (!crop && upsideRight(assessment) && !assessment.multiple && printShape(pageLines(probe.data)).narrow) {
          const small = track(frameSlip(source, full, 480));
          const box = printBlock(luminance(small), small.width, small.height);
          if (box) {
            options = { ...full, ...margins(box, small.width, small.height) };
            crop = "texto";
            patterned = true;
          }
          release(small);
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
    const rectified = !!straight;
    best = await widened(best, straight, variants);
    options = best.options;
    if (straight) release(straight);
    const narrow = condensed && !best.assessment.multiple;

    const today = saoPauloToday();
    const lostFields = probe?.assessment.anchored && (["date", "time", "nsr"] as const).some(key =>
      probe.assessment.values[key].some(value => !(key === "date" && impossibleDate(value, today)) &&
        !best!.assessment.values[key].includes(value)));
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
    } else if (crop && !(narrow && [best.assessment, ...variants].some(a => a.clues.keywords >= 3 && a.values.time.length)) &&
        (!best.assessment.anchored || best.assessment.confidence < 62 || lostFields)) {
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
    const { raw, wide } = best;
    // What the person is shown: the sheet as read, but never the black and white version.
    const shown = prepared;
    let result = { data: best.data, assessment: best.assessment };
    // Thresholding the whole sheet loses the slash inside this kind of zero; in condensed print found this
    // way, only the line with the date and time is read again, later on.
    if (automatic && !result.assessment.complete && !result.assessment.multiple && !(seeded && crop && narrow)) {
      stage("Conferindo contraste e iluminação");
      const enhanced = track(filterSlip(raw, { ...imageDefaults, gray: true, contrast: 100 }));
      adaptiveSlip(enhanced);
      const candidate = await read(enhanced);
      if (candidate.assessment.multiple) {
        result.assessment.multiple = true;
        release(enhanced);
      } else if (candidate.assessment.score > result.assessment.score + 5) {
        variants.push(result.assessment);
        prepared = enhanced;
        result = candidate;
      } else {
        variants.push(candidate.assessment);
        release(enhanced);
      }
    }
    canvases.delete(raw);
    canvases.delete(prepared);
    canvases.delete(shown);
    if (probe) variants.push(probe.assessment);
    const alternatives = variants.filter(value => value !== result.assessment && value.anchored && value.confidence >= 45);
    return {
      ...result, alternatives,
      // Every other reading, however weak: used to notice that readings contradict each other.
      others: variants.filter(value => value !== result.assessment),
      // True when only one reading exists, so nothing has cross-checked it yet.
      alone: !variants.length,
      // Condensed print: digits need a second opinion. `stretch` is how much the returned images were widened.
      narrow, stretch: wide ? stretch : 1,
      raw, prepared, shown, options, crop, rectified: rectified && crop === "papel",
      suggestion: crop ? undefined : paperMargins,
    };
  } finally {
    release(...canvases);
  }
}
