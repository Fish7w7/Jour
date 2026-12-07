import type { Worker, Line, Word } from "tesseract.js";
import {
  clockCandidate,
  parseSlip,
  multipleSlips,
  serialCandidate,
  serialLabel,
  slipCandidates,
} from "./receipts";
import {
  canvasBlob,
  excerpt,
  filterSlip,
  imageDefaults,
  renderSlip,
  stretchRegion,
  type Region,
} from "./slip-image";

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
  opts: typeof imageDefaults,
  check: () => void,
  stage: (s: string) => void,
) {
  const { PSM } = await import("tesseract.js");
  const defaults = { tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: "" };
  check();
  stage("Preparando a fotografia");
  const raw = await renderSlip(file, opts, 3000);
  check();
  const prepared = filterSlip(raw, opts);
  try {
    await worker.setParameters(defaults);
    check();
    stage("Lendo o comprovante");
    const { data } = await worker.recognize(prepared, {}, { blocks: true });
    check();
    const reading: ProofReading = {
      values: { date: [], time: [], nsr: [] },
      crops: {},
      quality: [],
      uncertain: {},
      multiple: multipleSlips(data.text),
      confidence: data.confidence,
    };
    if (reading.multiple) return reading;
    const add = (key: Field, values: string[], source: string) => {
      for (const value of values)
        if (value && !reading.values[key].some((r) => r.value === value && r.source === source))
          reading.values[key].push({ value, source });
    };
    const all = slipCandidates(data.text);
    const keys = ["date", "time", "nsr"] as const;
    for (const key of keys) add(key, all[key], "Leitura geral");
    const lines = data.blocks?.flatMap((b) => b.paragraphs.flatMap((p) => p.lines)) ?? [];
    const stamp =
      lines.find((l) => /\bP[I1]S\b/i.test(l.text) && parseSlip(l.text).date) ??
      lines.find((l) => parseSlip(l.text).date);
    const serial = lines.find((l) => serialLabel.test(l.text));
    const words = stamp?.words ?? [];
    const dateAt = words.findIndex((w) => !!parseSlip(w.text).date);
    const timeAt = words.findIndex(
      (w, i) => i > dateAt && (dateAt >= 0 || /:/.test(w.text)) && !!clockCandidate(w.text),
    );
    const stampTime = words[timeAt];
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
        ? words.filter((w) => all.time.includes(clockCandidate(w.text)))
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
      const box = targets[key] ?? (key === "nsr" ? serial?.bbox : stamp?.bbox);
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
      reading.uncertain[key] =
        uncertain || contrasted || (key === "time" && !!stampTime && !stampTime.text.includes(":"));
      const value = uniqueValue(reading, key);
      if (
        retries >= 2 ||
        all[key].length > 1 ||
        (value && !reading.uncertain[key] && !(key === "time" && /[68]/.test(value)))
      )
        continue;
      retries++;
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
    if (retries < 2 && (!stamp || !serial) && keys.some((k) => !reading.values[k].length)) {
      stage("Conferindo o enquadramento");
      check();
      await worker.setParameters({ ...defaults, tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      check();
      const sparse = (await worker.recognize(prepared)).data.text;
      check();
      if (multipleSlips(sparse)) {
        reading.multiple = true;
        reading.values = { date: [], time: [], nsr: [] };
        reading.crops = {};
      } else {
        const alternative = slipCandidates(sparse);
        for (const key of keys) add(key, alternative[key], "Leitura por regiões");
      }
    }
    return reading;
  } finally {
    raw.width = prepared.width = 0;
    check();
    await worker.setParameters(defaults);
  }
}
