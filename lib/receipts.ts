import { brDate, difference, isCivilDate, monday } from "./dates.ts";
import { changeDay, minutes } from "./time-tracking.ts";
import type { Journey, Receipt, Side, Tracker } from "./time-model.ts";

const digits = (s: string) =>
  s
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/S/g, "5")
    .replace(/B/g, "8")
    .replace(/Z/g, "2");
const glyph = "[\\dOIlSBZ]";
const datePattern = new RegExp(
  "(?<![\\w/.-])(" +
    glyph +
    "{1,2})\\s*[/.-]\\s*(" +
    glyph +
    "{1,2})\\s*[/.-]\\s*(" +
    glyph +
    "{4})(?![\\w/.-])",
  "gi",
);
export function clockCandidate(token: string) {
  if (!/\d/.test(token)) return "";
  const match = digits(token.trim()).match(/^(\d{2})\s*[:.;h]?\s*(\d{2})(?::[0-5]\d)?$/i);
  return match && +match[1] < 24 && +match[2] < 60 ? match[1] + ":" + match[2] : "";
}
export const serialLabel = /\bN[. \t]*[S5][. \t]*R\b/i;
export function serialCandidate(token: string) {
  const value = digits(token.trim().replace(/[ \t]/g, ""));
  return /\d/.test(token) && /^\d{1,20}$/.test(value) ? value : "";
}
export function multipleSlips(text: string) {
  return [/\bCOMPROVANTE\s+DE\s+REGISTRO/gi, /\bP[I1]S\b/gi, /\bCNPJ\b/gi].some(
    (re) => (text.match(re)?.length ?? 0) > 1,
  );
}
export function slipCandidates(text: string) {
  const lines = text.split(/\r?\n/).filter((l) => !/autentica|assinatura|hash/i.test(l));
  const stampLines = lines.filter((l) => !/\b(?:CNPJ|NSR|EQUIPAMENTO)\b/i.test(l) || /\bP[I1]S\b/i.test(l));
  const withDates = stampLines.filter((l) => l.match(datePattern));
  const punch = withDates.filter((l) => /\bP[I1]S\b/i.test(l));
  const dates = new Set<string>(),
    times = new Set<string>(),
    serials = new Set<string>();
  const relevant = punch.length ? punch : withDates;
  for (const line of relevant) {
    for (const match of line.matchAll(datePattern)) {
      const value = digits(match[3] + "-" + match[2].padStart(2, "0") + "-" + match[1].padStart(2, "0"));
      if (!isCivilDate(value)) continue;
      dates.add(value);
      // Relax the separator only in the slot immediately following a valid civil date.
      const token = line
        .slice(match.index! + match[0].length)
        .match(/^[ \t|,;-]+([\dOIlSBZ]{2}(?:\s*[:.;h]\s*|[ \t]?)[\dOIlSBZ]{2}(?::[\dOIlSBZ]{2})?)(?![\w./:-])/i);
      if (token && clockCandidate(token[1])) times.add(clockCandidate(token[1]));
    }
  }
  const clockLines = punch.length ? stampLines.filter(line => punch.includes(line) || /^\s*(?:hora|hor[aá]rio)\b/i.test(line)) : stampLines;
  for (const line of clockLines) {
    for (const match of line.matchAll(/(?<![\w:])([\dOIlSBZ]{2}\s*:\s*[\dOIlSBZ]{2}(?::[\dOIlSBZ]{2})?)(?![\w:])/gi)) {
      const v = clockCandidate(match[1]);
      if (v) times.add(v);
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const match = serialLabel.exec(lines[i]);
    if (!match) continue;
    let tail = lines[i]
      .slice(match.index + match[0].length)
      .replace(/^[. \t:º°#=-]+/, "")
      .trim();
    if (!tail) tail = (lines[i + 1] ?? "").trim();
    else if (serialCandidate(tail) && serialCandidate(lines[i + 1] ?? "")) {
      // A bare following identifier is ambiguous. Join only an indented, short continuation.
      if (/^[ \t]+/.test(lines[i + 1]) && tail.length <= 4 && lines[i + 1].trim().length <= 6)
        tail += " " + lines[i + 1].trim();
      else continue;
    }
    tail = tail.split(/\s+(?=CNPJ|P[I1]S|ENDERE|EQUIPAMENTO|DATA\b)/i)[0];
    // A complete number followed by a speck read as one or two characters: the speck is not part of it.
    tail = tail.replace(/^([\dOIlSBZ]{6,20})[ \t]+\S{1,2}$/i, "$1");
    const serial = serialCandidate(tail);
    if (serial) serials.add(serial);
  }
  return { date: [...dates], time: [...times], nsr: [...serials] };
}
export function parseSlip(text: string) {
  if (multipleSlips(text)) return { date: "", time: "", nsr: "" };
  const values = slipCandidates(text);
  const unique = (candidates: string[]) => (candidates.length === 1 ? candidates[0] : "");
  return { date: unique(values.date), time: unique(values.time), nsr: unique(values.nsr) };
}
// A receipt is rarely from the future or more than a year old; such a date is usually a misread digit.
export function dateWarning(date: string, today: string) {
  if (!isCivilDate(date)) return "";
  if (date > today) return "Data no futuro. Confira o dia e o ano na foto.";
  return difference(date, today) > 366 ? "Data de mais de um ano atrás. Confira o ano na foto." : "";
}
// A punch cannot be in the future, and one from years ago is a misread year. Such a date is never filled in.
export function impossibleDate(date: string, today: string) {
  return isCivilDate(date) && (date > today || difference(date, today) > 5 * 366);
}
// In condensed print one reading of a date is not enough. It stands when at least two readings give it, no
// reading gives another date that could be right, and fewer readings point to another day. `pages` are
// readings of the whole sheet and `closeups` of the line alone. Close-ups see nearly the same picture and can
// be wrong together, so at least one reading of the whole sheet has to give the date too.
export function agreedDate(date: string, pages: string[], closeups: string[], today: string) {
  const readings = [...pages, ...closeups];
  const votes = readings.filter((other) => other === date).length;
  const others = readings.filter((other) => other !== date);
  if (!pages.includes(date) || votes < 2 || others.some((other) => !impossibleDate(other, today))) return false;
  // With an impossible year the day may still be right. A day in the future of the right year is just wrong.
  const dissent = others.filter((other) => other.slice(0, 4) !== date.slice(0, 4) && other.slice(5) !== date.slice(5));
  return dissent.length < votes;
}
export function suggestSide(time: string, j: Journey): Side | "" {
  if (!time) return "";
  const n = minutes(time),
    a = Math.abs(n - minutes(j.shift.start)),
    b = Math.abs(n - minutes(j.shift.end));
  if (a === b) return j.entry && !j.exit ? "exit" : j.exit && !j.entry ? "entry" : "";
  return a < b ? "entry" : "exit";
}
export function duplicates(rows: Receipt[], hash: string, date: string, time: string, nsr: string) {
  return rows.filter(
    (r) =>
      r.hash === hash || r.attachedImage?.hash === hash ||
      (!!nsr && r.date === date && r.nsr === nsr) ||
      (!!time && r.date === date && r.time === time && (!nsr || !r.nsr || r.nsr === nsr)),
  );
}
// A Blob is immutable. Share its validated digest across review, backup import and commit.
const digests = new WeakMap<Blob, Promise<string>>();
export function fingerprint(blob: Blob): Promise<string> {
  let digest = digests.get(blob);
  if (!digest) {
    digest = blob.arrayBuffer().then(bytes => crypto.subtle.digest("SHA-256", bytes))
      .then(bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join(""))
      .catch(error => { digests.delete(blob); throw error; });
    digests.set(blob, digest);
  }
  return digest;
}

export function compareReading(first: string, second: string) {
  return {
    value: first && second && first !== second ? "" : first || second,
    conflict: first && second && first !== second ? [first, second] : undefined,
  };
}

export type ReceiptEdits = Pick<Receipt, "date" | "time" | "nsr" | "side">;
export function editReceipt(t: Tracker, original: Receipt, edits: ReceiptEdits, reread = false) {
  const current = t.receipts[original.id];
  if (JSON.stringify(current) !== JSON.stringify(original))
    throw Error("O comprovante mudou. Reabra os detalhes.");
  const changedLink = original.date !== edits.date || original.side !== edits.side || !edits.time;
  const changedTime = original.time !== edits.time;
  const linked = original.linked && !changedLink;
  const receipt = {
    ...original,
    ...edits,
    linked,
    checked: false,
    resolution: linked && !changedTime ? original.resolution : undefined,
  };
  const describe = (r: ReceiptEdits) =>
    [
      brDate(r.date),
      r.side === "entry" ? "Entrada" : r.side === "exit" ? "Saída" : "Arquivo",
      r.time ?? "sem horário",
      "NSR " + (r.nsr ?? "ausente"),
    ].join(" · ");
  const action = "Comprovante corrigido" + (original.linked && !linked ? " e desassociado" : "");
  const reason = (reread ? "Nova leitura confirmada · " : "") + describe(original) + " → " + describe(edits);
  const corrections = [...(original.corrections ?? []), { at: new Date().toISOString(), reason }];
  if (corrections.length > 10000) throw Error("Limite de correções deste comprovante atingido.");
  let next = t;
  for (const d of new Set([original.date, edits.date])) {
    const day = next.days[d];
    if (day)
      next = changeDay(
        next,
        d,
        day.attachment === original.id && d !== edits.date ? { ...day, attachment: undefined } : day,
        action,
        reason,
      );
  }
  const reviews = { ...next.reviews };
  delete reviews[monday(original.date)];
  delete reviews[monday(edits.date)];
  return { ...next, reviews, receipts: { ...next.receipts, [original.id]: { ...receipt, corrections } } };
}
