import { multipleSlips, slipCandidates } from "./receipts.ts";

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

export function assessSlip(data: { text: string; confidence: number }) {
  const values = slipCandidates(data.text);
  const clues = receiptClues(data.text);
  const multiple = multipleSlips(data.text);
  const letters = data.text.match(/\p{L}/gu)?.length ?? 0;
  const confidence = Number.isFinite(data.confidence) ? Math.max(0, Math.min(100, data.confidence)) : 0;
  const score = (values.date.length ? 38 : 0) + (values.time.length ? 32 : 0) + (values.nsr.length ? 14 : 0) +
    clues.keywords * 7 + Math.min(120, letters) / 8 + confidence * 0.55;
  const anchored = clues.keywords >= 2 || (!!values.date.length && !!values.time.length);
  const complete = values.date.length === 1 && values.time.length === 1 && confidence >= 72;
  return { values, clues, multiple, confidence, score, anchored, complete };
}
