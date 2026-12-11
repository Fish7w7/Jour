import type { Worker, Line, Word } from "tesseract.js";
import { saoPauloToday } from "./dates";
import {
  agreedDate,
  clockCandidate,
  dateWarning,
  impossibleDate,
  parseSlip,
  multipleSlips,
  serialCandidate,
  serialLabel,
  slipCandidates,
} from "./receipts";
import {
  canvasBlob,
  excerpt,
  lineSlip,
  slipPreview,
  stretchRegion,
  type SlipOptions,
} from "./slip-image";
import type { Region } from "./slip-crop";

// Letter height and width factor of each extra reading of the date and time line in condensed print.
const lineSizes = [[36, 0.85], [36, 1], [48, 0.85], [64, 1]];

export type Field = "date" | "time" | "nsr";
export const fieldTitles = { date: "Data", time: "Horário", nsr: "NSR" };
export type ReadValue = { value: string; source: string };
export type ProofReading = {
  values: Record<Field, ReadValue[]>;
  crops: Partial<Record<Field, { original: Blob; processed?: Blob }>>;
  uncertain: Partial<Record<Field, boolean>>;
  quality: string[];
  multiple: boolean;
  confidence: number;
  inconsistent: boolean;
  // A date that was read but cannot be right, or one that another reading contradicts.
  // It is shown to the person, never filled in.
  rejectedDate?: string;
  contradictedDate?: string;
  organization?: string;
  side?: "entry" | "exit";
  adjustment: {
    preview: Blob; options: SlipOptions; crop?: "papel" | "texto"; rectified: boolean; automatic: boolean;
    suggestion?: Pick<SlipOptions, "left" | "top" | "right" | "bottom">;
  };
};
export function uniqueValue(reading: ProofReading, key: Field) {
  const distinct = [...new Set(reading.values[key].map((r) => r.value))];
  return distinct.length === 1 ? distinct[0] : "";
}
function bounds(words: (Word | Line)[]): Region | undefined {
  if (!words.length) return;
  return {
    x0: Math.min(...words.map((w) => w.bbox.x0)),
    y0: Math.min(...words.map((w) => w.bbox.y0)),
    x1: Math.max(...words.map((w) => w.bbox.x1)),
    y1: Math.max(...words.map((w) => w.bbox.y1)),
  };
}

export async function readThermal(
  worker: Worker,
  file: Blob,
  opts: SlipOptions,
  automatic: boolean,
  check: () => void,
  stage: (s: string) => void,
) {
  const { PSM } = await import("tesseract.js");
  const { selectSlipImage, pageLines, recognitionDefaults } = await import("./slip-pipeline");
  check();
  const selected = await selectSlipImage(worker, file, opts, automatic, check, stage);
  const { data, assessment, raw, prepared, shown } = selected;
  try {
    const reading: ProofReading = {
      values: { date: [], time: [], nsr: [] },
      crops: {},
      quality: [],
      uncertain: {},
      multiple: assessment.multiple,
      confidence: assessment.confidence,
      inconsistent: !assessment.complete,
      organization: assessment.multiple ? undefined : assessment.clues.organization,
      side: assessment.complete && !assessment.multiple ? assessment.clues.side : undefined,
      adjustment: {
        preview: await slipPreview(shown, selected.stretch), options: selected.options, crop: selected.crop,
        rectified: selected.rectified, automatic, suggestion: selected.suggestion,
      },
    };
    check();
    if (reading.multiple) return reading;
    const add = (key: Field, values: string[], source: string) => {
      for (const value of values)
        if (value && !reading.values[key].some((r) => r.value === value && r.source === source))
          reading.values[key].push({ value, source });
    };
    const all = assessment.values;
    const keys = ["date", "time", "nsr"] as const;
    for (const key of keys) add(key, all[key], "Leitura geral");
    for (const alternative of selected.alternatives) {
      const agrees = (key: Field) => all[key].some(value => alternative.values[key].includes(value));
      // A second date for the same punch is surfaced even from a weaker pass: 2026 and 2028 look alike on
      // faded paper, and the person has to choose. Other fields need a confident pass.
      // In condensed print the other fields are rarely read identically twice, and there is only one receipt.
      if (selected.narrow || agrees("time") || agrees("nsr")) add("date", alternative.values.date, "Leitura alternativa");
      // The clock digits survive condensed print well, so another pass may supply a time the main one missed.
      if (selected.narrow && !all.time.length) add("time", alternative.values.time, "Leitura alternativa");
      if (alternative.confidence < 72) continue;
      if (agrees("date")) add("time", alternative.values.time, "Leitura alternativa");
      if (agrees("date") && agrees("time")) add("nsr", alternative.values.nsr, "Leitura alternativa");
    }
    const lines = pageLines(data);
    const stamp =
      lines.find((l) => /\bP[I1]S\b/i.test(l.text) && parseSlip(l.text).date) ??
      lines.find((l) => parseSlip(l.text).date);
    const serial = lines.find((l) => serialLabel.test(l.text));
    const words = stamp?.words ?? [];
    const clockLine = (stamp && slipCandidates(stamp.text).time.length ? stamp : undefined) ??
      lines.find(l => slipCandidates(l.text).time.length);
    const clockWords = clockLine?.words ?? [];
    const dateAt = words.findIndex((w) => !!parseSlip(w.text).date);
    // A date with a misread day or month still marks where to look again.
    const looseDate = /\/\d{2}\/\d{4}/;
    const punchLine = lines.find((l) => /\bP[I1]S\b/i.test(l.text) && looseDate.test(l.text));
    const dateWord = words[dateAt] ?? punchLine?.words.find((w) => looseDate.test(w.text));
    const timeAt = clockWords.findIndex(
      (w, i) => (clockLine === stamp ? i > dateAt : /:/.test(w.text)) && !!clockCandidate(w.text),
    );
    const stampTime = clockWords[timeAt];
    const serialAt = serial?.words.findIndex((w) => serialLabel.test(w.text)) ?? -1;
    const serialWords: Word[] = [];
    if (serial && serialAt >= 0 && !/\d/.test(serial.words[serialAt].text.replace(serialLabel, ""))) {
      for (const word of serial.words.slice(serialAt + 1)) {
        if (/^[:#=-]+$/.test(word.text)) continue;
        if (!serialCandidate(word.text)) break;
        serialWords.push(word);
      }
      if (!serialWords.length) {
        const following = lines[lines.indexOf(serial) + 1];
        if (following && serialCandidate(following.text)) serialWords.push(...following.words);
      }
    }
    const timeWords =
      all.time.length > 1
        ? clockWords.filter((w) => all.time.includes(clockCandidate(w.text)))
        : stampTime
          ? [stampTime]
          : [];
    const targets = {
      date: bounds(dateWord ? [dateWord] : []),
      time: bounds(timeWords),
      nsr: bounds(serialWords),
    };
    if (Math.max(raw.width, raw.height) < 650)
      reading.quality.push("A imagem tem poucos pixels. Aproxime a câmera ou fotografe novamente.");
    if (stamp && stamp.bbox.y1 - stamp.bbox.y0 < 17)
      reading.quality.push("O texto está pequeno. Recorte o fundo para aproveitar a resolução do papel.");
    // Condensed print: the line with the date and time is read again on its own at a few sizes. Each reading
    // costs a small part of a full one, and a digit mistaken at one size often comes out right at another.
    const punch = punchLine ?? stamp ?? lines.find((l) => looseDate.test(l.text));
    const again: string[] = [];
    if (selected.narrow && punch) {
      stage("Conferindo data e horário");
      await worker.setParameters({ ...recognitionDefaults, tessedit_pageseg_mode: PSM.SINGLE_LINE });
      for (const [tall, across] of lineSizes) {
        check();
        // The sizes assume an image already widened for condensed print.
        const line = lineSlip(raw, punch.bbox, tall, selected.stretch === 1 ? across * 1.5 : across);
        const found = slipCandidates((await worker.recognize(line)).data.text);
        line.width = 0;
        again.push(...found.date);
        add("date", found.date, "Leitura da linha");
        if (!all.time.length) add("time", found.time, "Leitura da linha");
      }
      check();
    }
    let retries = 0;
    for (const key of keys) {
      check();
      const box = targets[key] ?? (key === "nsr" ? serial?.bbox : key === "time" ? clockLine?.bbox : stamp?.bbox);
      if (!box) continue;
      const original = excerpt(raw, box),
        crop = excerpt(raw, box);
      const contrasted = stretchRegion(crop);
      const region = (reading.crops[key] = {
        original: await canvasBlob(original),
        processed: undefined as Blob | undefined,
      });
      if (contrasted && !reading.quality.some((s) => s.includes("contraste")))
        reading.quality.push(
          "O trecho impresso tem pouco contraste. Use luz uniforme, sem sombra sobre o papel.",
        );
      const wordScore =
        key === "time"
          ? stampTime?.confidence
          : key === "date"
            ? dateWord?.confidence
            : serialWords.length
              ? Math.min(...serialWords.map((w) => w.confidence))
              : undefined;
      // With condensed print a single pass is not enough for the digits, however confident it claims to be.
      const uncertain = wordScore !== undefined && wordScore < 80 || selected.narrow && key !== "time";
      const value = uniqueValue(reading, key);
      // An implausible date is read again and stays flagged; it is never replaced by another date.
      const implausible = key === "date" && !!dateWarning(value, saoPauloToday());
      reading.uncertain[key] =
        uncertain || contrasted || implausible || (key === "time" && !!stampTime && !stampTime.text.includes(":"));
      // 6 and 8 are easily confused on thermal paper. The time is always read twice; the date too when a
      // single pass produced it. These excerpts are tiny and cost a fraction of a full reading.
      const doubtful = /[68]/.test(value) && (key === "time" || key === "date" && selected.alone);
      const secondLook = key === "date" && doubtful && !reading.uncertain[key];
      if (
        (retries >= (selected.narrow ? 3 : 2) && !secondLook) ||
        all[key].length > 1 ||
        // The date was already read again, line by line.
        key === "date" && selected.narrow && !!punch ||
        // In condensed print the NSR is never filled in (see below), so it is not read again.
        key === "nsr" && selected.narrow ||
        (value && !reading.uncertain[key] && !doubtful)
      )
        continue;
      if (!secondLook) retries++;
      stage("Conferindo " + fieldTitles[key].toLowerCase());
      check();
      const numeric = !!targets[key];
      await worker.setParameters({
        tessedit_pageseg_mode: numeric ? PSM.SINGLE_WORD : PSM.SINGLE_LINE,
        tessedit_char_whitelist: !numeric
          ? ""
          : key === "time"
            ? "0123456789:."
            : key === "date"
              ? "0123456789/.-"
              : "0123456789",
      });
      check();
      const answer = (await worker.recognize(crop)).data.text.trim();
      check();
      const additional =
        numeric && key === "time"
          ? clockCandidate(answer)
          : numeric && key === "nsr"
            ? serialCandidate(answer)
            : parseSlip(answer)[key];
      add(key, [additional], "Leitura do trecho");
      region.processed = await canvasBlob(crop);
    }
    // A receipt without an NSR label has nothing more to find; only a missing date, time or announced NSR does.
    const missing = !reading.values.date.length || !reading.values.time.length ||
      !selected.narrow && !!serial && !reading.values.nsr.length;
    if (retries < 2 && (!stamp || !serial) && missing) {
      stage("Conferindo o enquadramento");
      check();
      await worker.setParameters({ ...recognitionDefaults, tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      check();
      const sparse = (await worker.recognize(prepared)).data.text;
      check();
      if (multipleSlips(sparse)) {
        reading.multiple = true;
        reading.values = { date: [], time: [], nsr: [] };
        reading.crops = {};
        reading.organization = reading.side = undefined;
      } else {
        const alternative = slipCandidates(sparse);
        for (const key of keys) add(key, alternative[key], "Leitura por regiões");
      }
    }
    // The same reading can be listed twice; it only counts once.
    const passes = [...new Set([assessment, ...selected.others])];
    // Readings of the field itself, apart from the full-page passes counted above.
    const closer = (key: Field) => reading.values[key].filter((r) =>
      r.source === "Leitura do trecho" || r.source === "Leitura por regiões").map((r) => r.value);
    // The condensed type of these printers has a slashed zero that often reads as 8, in the same way every
    // time, so even readings that agree can all be wrong about a long number. The person types the NSR.
    if (selected.narrow) reading.values.nsr = [];
    const pages = passes.flatMap((a) => a.values.date);
    const closeups = [...closer("date"), ...again];
    const today = saoPauloToday();
    const impossible = reading.values.date.filter((r) => impossibleDate(r.value, today));
    if (impossible.length) {
      reading.values.date = reading.values.date.filter((r) => !impossible.includes(r));
      if (reading.values.date.length) reading.uncertain.date = true;
      else reading.rejectedDate = impossible[0].value;
    }
    const remaining = uniqueValue(reading, "date");
    // In condensed print a date is only filled in when the readings agree on it.
    if (selected.narrow && remaining && !agreedDate(remaining, pages, closeups, today)) {
      reading.contradictedDate = remaining;
      reading.rejectedDate = undefined;
      reading.values.date = [];
      reading.uncertain.date = true;
    }
    reading.inconsistent ||= !uniqueValue(reading, "date") || !uniqueValue(reading, "time") ||
      reading.values.nsr.length > 0 && !uniqueValue(reading, "nsr") ||
      !!reading.uncertain.date || !!reading.uncertain.time;
    return reading;
  } finally {
    raw.width = prepared.width = shown.width = 0;
    check();
    await worker.setParameters(recognitionDefaults);
  }
}
