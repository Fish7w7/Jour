import type { Worker, Line, Word } from "tesseract.js";
import { saoPauloToday } from "./dates";
import {
  clockCandidate,
  dateWarning,
  parseSlip,
  multipleSlips,
  serialCandidate,
  serialLabel,
  slipCandidates,
} from "./receipts";
import {
  canvasBlob,
  excerpt,
  slipPreview,
  stretchRegion,
  type SlipOptions,
} from "./slip-image";
import type { Region } from "./slip-crop";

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
  const { data, assessment, raw, prepared } = selected;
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
        preview: await slipPreview(prepared), options: selected.options, crop: selected.crop,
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
      if (agrees("time") || agrees("nsr")) add("date", alternative.values.date, "Leitura alternativa");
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
      date: bounds(words[dateAt] ? [words[dateAt]] : []),
      time: bounds(timeWords),
      nsr: bounds(serialWords),
    };
    if (Math.max(raw.width, raw.height) < 650)
      reading.quality.push("A imagem tem poucos pixels. Aproxime a câmera ou fotografe novamente.");
    if (stamp && stamp.bbox.y1 - stamp.bbox.y0 < 17)
      reading.quality.push("O texto está pequeno. Recorte o fundo para aproveitar a resolução do papel.");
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
            ? words[dateAt]?.confidence
            : serialWords.length
              ? Math.min(...serialWords.map((w) => w.confidence))
              : undefined;
      const uncertain = wordScore !== undefined && wordScore < 80;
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
        (retries >= 2 && !secondLook) ||
        all[key].length > 1 ||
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
    const missing = !reading.values.date.length || !reading.values.time.length || !!serial && !reading.values.nsr.length;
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
    reading.inconsistent ||= !uniqueValue(reading, "date") || !uniqueValue(reading, "time") ||
      reading.values.nsr.length > 0 && !uniqueValue(reading, "nsr") ||
      !!reading.uncertain.date || !!reading.uncertain.time;
    return reading;
  } finally {
    raw.width = prepared.width = 0;
    check();
    await worker.setParameters(recognitionDefaults);
  }
}
