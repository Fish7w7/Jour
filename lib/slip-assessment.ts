import { saoPauloToday } from "./dates.ts";
import { impossibleDate, multipleSlips, slipCandidates } from "./receipts.ts";

export function receiptClues(text: string) {
  const normalized = text.normalize("NFD").replace(/\p{M}/gu, "");
  const keywords = [
    /\bcomprovante\b/i, /\bregistro\s+de\s+ponto\b/i, /\b(?:empregador|empresa|cnpj)\b/i,
    /\b(?:entrada|saida)\b/i, /\b(?:nsr|p[i1]s|autenticacao)\b/i,
  ].filter(pattern => pattern.test(normalized)).length;
  const organization = text.split(/\r?\n/).map(line =>
    line.match(/^\s*(?:empregador|empresa|raz[aã]o social|local(?: de trabalho)?|unidade)(?:\s*[:–-]\s*|\s+)(.+)$/i)?.[1]?.trim(),
  ).find(value => value && value.length <= 100 && /\p{L}{3}/u.test(value) && !/^(?:cnpj|p[i1]s|nsr)\b/i.test(value));
  const kinds = [...normalized.matchAll(/^\s*(?:(?:tipo(?:\s+de\s+(?:registro|marcacao))?|(?:registro|marcacao)(?:\s+de)?)\s*[:–-]?\s+)?(entrada|saida)(?=\s*(?:$|[:–-]|\d))/gim)];
  const sides = new Set(kinds.map(match => match[1].toLowerCase()));
  const side = sides.size !== 1 ? undefined : sides.has("entrada") ? "entry" : "exit";
  return { keywords, organization, side } as const;
}

type Assessment = ReturnType<typeof assessSlip>;

// Whether `kept` still shows everything `other` could read. Used so a crop is only undone when it lost something.
export function keepsContent(kept: Assessment, other: Assessment) {
  const missing = (["date", "time", "nsr"] as const).some(key => other.values[key].length > 0 && !kept.values[key].length);
  return !missing && !(other.anchored && !kept.anchored) && other.clues.keywords <= kept.clues.keywords + 1;
}

type Word = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
type Line = { confidence: number; words: Word[]; baseline?: { x0: number; y0: number; x1: number; y1: number } };

// How the print looks: the tilt of its lines, and whether its characters are much narrower than usual.
// Some point-clock printers use such a condensed type that the OCR confuses 0, 2, 6, 8 and 9.
export function printShape(lines: Line[]) {
  const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;
  const tilt = median(lines.flatMap(({ confidence, baseline: b }) =>
    confidence >= 30 && b && b.x1 - b.x0 > 100 ? [Math.atan2(b.y1 - b.y0, b.x1 - b.x0) * 180 / Math.PI] : []));
  const slope = Math.abs(Math.tan(tilt * Math.PI / 180));
  const ratios = lines.flatMap(line => line.words).flatMap(({ text, confidence, bbox }) => {
    if (confidence < 30 || text.replace(/[^\p{L}\p{N}]/gu, "").length < 4) return [];
    const width = bbox.x1 - bbox.x0, height = bbox.y1 - bbox.y0;
    // A tilted word has a taller box than its characters.
    return [width / text.length / Math.max(height * 0.5, height - width * slope)];
  });
  return { tilt: Math.abs(tilt) <= 15 ? tilt : 0, narrow: ratios.length >= 5 && median(ratios) < 0.56 };
}

export function assessSlip(data: { text: string; confidence: number }) {
  const values = slipCandidates(data.text);
  const clues = receiptClues(data.text);
  const multiple = multipleSlips(data.text);
  const letters = data.text.match(/\p{L}/gu)?.length ?? 0;
  const confidence = Number.isFinite(data.confidence) ? Math.max(0, Math.min(100, data.confidence)) : 0;
  const today = saoPauloToday();
  const dated = values.date.some(date => !impossibleDate(date, today));
  const score = (dated ? 38 : 0) + (values.time.length ? 32 : 0) + (values.nsr.length ? 14 : 0) +
    clues.keywords * 7 + Math.min(120, letters) / 8 + confidence * 0.55;
  const anchored = clues.keywords >= 2 || (!!values.date.length && !!values.time.length);
  const complete = dated && values.date.length === 1 && values.time.length === 1 && confidence >= 72;
  return { values, clues, multiple, confidence, score, anchored, complete };
}
